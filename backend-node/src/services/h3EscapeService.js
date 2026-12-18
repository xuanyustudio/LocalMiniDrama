'use strict';

/**
 * H3 转义：按 MiniMax 官方 skill（h3-prompt-writing）的流程与格式规范改写提示词。
 *
 * 技能文件位置：backend-node/src/skills/h3-prompt-writing/（SKILL.md + references/*.txt）
 * 流程（对应 SKILL.md 的 Workflow）：
 *   1. 判定输入模式：T2VA / I2VA / FL2VA / L2VA / Ref2VA
 *   2. 基础/关键帧模式 → 用 references/base-en.txt 的最终提示词结构
 *   3. 全参考模式 → 用 references/ref-en.txt 的六段改写格式
 *   4. 严格沿用所选指南的字段名、段序、标签与时序写法
 *
 * 保持输出纯文本；对白/歌词/画面文字保留原语种（<d>[Language] ...</d>）。
 */
const fs = require('fs');
const path = require('path');
const aiClient = require('./aiClient');

const HAS_CJK = /[\u4e00-\u9fa5]/;
const REF_TAG = /<Picture\s*\d+>|<Video\s*\d+>|<Audio\s*\d+>|@图片\s*\d+|@视频\s*\d+|@音频\s*\d+/i;
const FIRST_FRAME_HINT = /首帧|第一帧|开场帧|起始帧|first\s*frame|opening\s*frame/i;
const LAST_FRAME_HINT = /尾帧|最后一帧|结束帧|末帧|last\s*frame|ending\s*frame/i;

const SKILL_DIR = path.join(__dirname, '..', 'skills', 'h3-prompt-writing');
const guideCache = { ref: null, base: null, skill: null };

function readGuide(kind) {
  if (guideCache[kind] != null) return guideCache[kind];
  const file = kind === 'ref' ? 'ref-en.txt' : 'base-en.txt';
  try {
    guideCache[kind] = fs.readFileSync(path.join(SKILL_DIR, 'references', file), 'utf8');
  } catch (e) {
    guideCache[kind] = '';
  }
  return guideCache[kind];
}

function readSkillDoc() {
  if (guideCache.skill != null) return guideCache.skill;
  try {
    guideCache.skill = fs.readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8');
  } catch (_) {
    guideCache.skill = '';
  }
  return guideCache.skill;
}

/**
 * 按 SKILL.md 的 Workflow 第 1 步判定输入模式。
 * opts 携带真实素材事实（首帧/尾帧/参考图/视频/音频），优先于文本关键词。
 */
function detectMode(text, opts = {}) {
  const t = String(text || '');
  const refImageCount = Number(opts.refImageCount) || 0;
  const hasRefMaterial =
    REF_TAG.test(t) || refImageCount > 0 || !!opts.hasVideoRef || !!opts.hasAudioRef;
  if (hasRefMaterial) return 'ref2va';
  const hasFirst = !!opts.hasFirstFrame || FIRST_FRAME_HINT.test(t);
  const hasLast = !!opts.hasLastFrame || LAST_FRAME_HINT.test(t);
  if (hasFirst && hasLast) return 'fl2va';
  if (hasFirst) return 'i2va';
  if (hasLast) return 'l2va';
  return 't2va';
}

/**
 * 素材编排事实：按提交侧固定编号（首帧 → 尾帧 → 参考图）写出标签语义，
 * 让转义结果在 subject_definitions 中正确定义 <Picture N>，避免与提交通道错位。
 * ref2va 用标签；base 模式（I2VA/FL2VA）用自然语言（官方 base 指南不使用全参考标签）。
 */
function buildMaterialFacts({ mode, hasFirstFrame, hasLastFrame, refImageCount }) {
  const useTags = mode === 'ref2va';
  const lines = [];
  if (useTags) {
    let n = 1;
    if (hasFirstFrame) {
      lines.push(`<Picture ${n}> 为本镜首帧画面（来自上一镜末帧）：视频必须从该帧开始运动，并保持其中人物长相、服饰与场景光线一致。`);
      n += 1;
    }
    if (hasLastFrame) {
      lines.push(`<Picture ${n}> 为本镜尾帧画面：视频必须在结束时收敛到该帧的画面状态与构图。`);
      n += 1;
    }
    if (refImageCount > 0) {
      const tags = Array.from({ length: refImageCount }, (_, i) => `<Picture ${n + i}>`).join('、');
      lines.push(`${tags} 为角色/场景/道具一致性参考：只用于人物长相服饰、道具外观与环境色调，不复制参考图的版式、文字与构图。`);
    }
    if ((hasFirstFrame || hasLastFrame) && refImageCount > 0) {
      lines.push('注意：首帧/尾帧是画面起点与终点（关键帧锚点），不得写成人物或场景的外观来源；人物外观与服饰一致性只能引用参考图。');
    }
  } else {
    if (hasFirstFrame && hasLastFrame) {
      lines.push('本镜提供首帧与尾帧两张关键帧：视频必须从首帧开始运动，并在结束时收敛到尾帧的画面状态。');
    } else if (hasFirstFrame) {
      lines.push('本镜提供首帧关键帧（来自上一镜末帧）：视频必须从该帧开始运动，保持人物长相、服饰与场景光线一致。');
    } else if (hasLastFrame) {
      lines.push('本镜提供尾帧关键帧：视频必须在结束时收敛到该帧的画面状态与构图。');
    }
  }
  if (!lines.length) return '';
  return '【素材编排（编号与提交顺序已固定，请严格沿用）】\n' + lines.join('\n');
}

function guideForMode(mode) {
  return mode === 'ref2va' ? 'ref' : 'base';
}

/**
 * 组装 system prompt：官方指南全文 + 交付约束（字段名、段序、时长、纯文本、语言规则）
 */
function buildSystemPrompt({ mode, duration }) {
  const kind = guideForMode(mode);
  const guide = readGuide(kind);
  const skillDoc = readSkillDoc();
  const dur = Math.max(4, Math.min(15, Number(duration) || 5));

  const sections =
    kind === 'ref'
      ? 'subject_definitions, summary, retention_analysis, detailed_description, overall_soundscape, non_diegetic_music'
      : 'integrated_multimodal_description, overall_soundscape, non_diegetic_music';

  const header = [
    'You are executing the MiniMax H3 "h3-prompt-writing" skill.',
    `Detected input mode: ${mode.toUpperCase()}.`,
    `Follow the guide below EXACTLY: field names, section order, label rules, timing notation and language rules.`,
    '',
  ].join('\n');

  const footer = [
    '',
    '## Delivery requirements',
    `- Output exactly these sections, in this order, each introduced by its bare field name followed by a colon on its own line: ${sections}.`,
    `- Total described duration must match the requested ${dur} seconds (H3 accepts 4-15 seconds).`,
    '- Write all sections in English; keep dialogue, lyrics and on-screen text in their original language inside <d>[Language] ...</d>.',
    '- Keep reference labels (<Picture N> / <Video N> / <Audio N> / <Subject N>) consistent across every section.',
    '- KEEP ALL SOURCE STYLE ELEMENTS: if the input contains a style statement (e.g. "风格：traditional Chinese ink wash painting, sumi-e ..." or "画面风格和类型: 真人写实, 电影风格, 午后暖光, 水墨写意光影"), every element of it must appear in the output style sentence. If the style statement is already English, copy it word-for-word; if it is Chinese, TRANSLATE it element by element (真人写实→live-action realism, 电影风格→cinematic film look, 高清画质→high definition, 都市情感剧→urban emotional drama, 午后暖光→warm afternoon light, 水墨写意光影→ink-wash painterly light and shadow). Never leave Chinese style words inside the English description and never drop an element.',
    '- DO NOT CHANGE THE DECLARED MEDIUM: if the source declares a non-realistic medium (ink wash / guohua / illustration / anime / 3D render / cartoon / pixel art) WITHOUT asking for live-action, the output must not introduce "photorealistic", "live-action", "real footage" or "cinematic realism".',
    '- HYBRID STYLES MUST ALL SURVIVE: when the source lists BOTH live-action realism and a painterly element (e.g. "真人写实, 电影风格, 午后暖光, 水墨写意光影"), keep every element: use live-action cinematography as the base and render the painterly part as lighting / tonality / atmosphere (e.g. "live-action film look with ink-wash light and shadow"). Never drop one side and never turn one into the other.',
    '- If the user did not explicitly declare an image as a frame anchor (first/keyframe/last frame), do NOT present it as a frame; treat that image as appearance/content reference inside the matching <Subject N> line instead.',
    '- Output plain text only: no markdown, no code fences, no commentary before or after the sections.',
  ].join('\n');

  // 默认只注入「格式指南」（真正约束输出结构的部分）；SKILL.md 是流程说明，体积大且对本步产出帮助有限，
  // 全量注入会显著拖慢文本模型（实测转义阶段卡住的主因）。需要完整全文时设 H3_ESCAPE_FULL_SKILL=1。
  const includeFullSkill = String(process.env.H3_ESCAPE_FULL_SKILL || '') === '1';
  return [
    header,
    includeFullSkill && skillDoc ? '# SKILL.md\n' + skillDoc.trim() : '',
    guide ? '# Format guide\n' + guide.trim() : '',
    footer,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function cleanup(raw) {
  return String(raw || '')
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

/**
 * @param {object} db
 * @param {object} log
 * @param {string} prompt 原始（通常中文）提示词
 * @param {object} [opts]
 *   duration?: number      成片时长（4-15 秒）
 *   mode?: string          强制模式
 *   hasFirstFrame?: boolean 本镜有首帧（上一镜末帧或分镜首帧图）
 *   hasLastFrame?: boolean  本镜有尾帧
 *   refImageCount?: number  角色/场景/道具参考图数量
 *   hasVideoRef?/hasAudioRef?: boolean
 * @returns {Promise<{ prompt: string, mode: string }>}
 */
async function escapeToH3(db, log, prompt, opts = {}) {
  const text = String(prompt || '').trim();
  if (!text) return { prompt: text, mode: 'passthrough' };
  if (!HAS_CJK.test(text)) return { prompt: text, mode: 'passthrough' };
  const mode = opts.mode || detectMode(text, opts);
  const facts = buildMaterialFacts({
    mode,
    hasFirstFrame: !!opts.hasFirstFrame,
    hasLastFrame: !!opts.hasLastFrame,
    refImageCount: Number(opts.refImageCount) || 0,
  });
  const userPrompt = facts ? facts + '\n\n' + text : text;
  const systemPrompt = buildSystemPrompt({ mode, duration: opts.duration });
  try {
    const raw = await aiClient.generateText(db, log, 'text', userPrompt, systemPrompt, {
      scene_key: 'video_prompt_h3_escape',
      temperature: 0.2,
      // 六段结构 + detailed_description 350-500 词，3000 token 会被截断
      min_max_tokens: 6000,
    });
    const out = cleanup(raw);
    return { prompt: out || text, mode };
  } catch (e) {
    log && log.warn && log.warn('H3 escape failed, fallback to original prompt', { error: e.message });
    return { prompt: text, mode: 'passthrough' };
  }
}

module.exports = { escapeToH3, detectMode, buildSystemPrompt, buildMaterialFacts, HAS_CJK, REF_TAG };
