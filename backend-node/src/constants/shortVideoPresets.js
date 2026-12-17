'use strict';

/**
 * 创意短片：内容类型预设（与 frontweb/src/constants/shortVideoPresets.js 保持一致）
 * 用于在故事/脚本生成时注入结构、节奏与时长要求
 */
const SHORT_VIDEO_KINDS = {
  promo: {
    label: '品牌宣传片',
    desc: '品牌主张 / 实力展示 / 用户证言',
    duration: 60,
    structure: '开场钩子（3秒抓住注意力）→ 品牌主张 → 实力/产品展示 → 用户证言或数据 → 结尾 CTA',
    shotRhythm: '大气运镜与慢镜结合，产品特写 2-3 秒/镜',
  },
  shop_visit: {
    label: '探店美食',
    desc: '店面氛围 / 招牌菜 / 试吃体验',
    duration: 45,
    structure: '到店镜头（门头/环境）→ 招牌菜制作特写 → 试吃真实反应 → 价格/位置信息 → 推荐 CTA',
    shotRhythm: '快切节奏，食物近景特写 2 秒/镜，暖色调',
  },
  product_seed: {
    label: '产品种草',
    desc: '痛点 / 产品出场 / 使用效果',
    duration: 30,
    structure: '痛点场景 → 产品出场（高光特写）→ 使用演示 → 效果对比 → 购买引导',
    shotRhythm: '特写 + 对比镜头，产品细节 2-3 秒/镜',
  },
  education: {
    label: '教育科普',
    desc: '问题引入 / 知识拆解 / 总结',
    duration: 60,
    structure: '抛出问题（钩子）→ 知识要点 1 → 要点 2 → 要点 3 → 一句话总结 + 关注引导',
    shotRhythm: '稳定构图，信息图/字幕配合，每镜 3-4 秒',
  },
  campus: {
    label: '校园纪实',
    desc: '校园氛围 / 人物活动 / 青春感',
    duration: 45,
    structure: '校园空镜开场 → 人物活动抓拍 → 师生互动 → 校园精神落点',
    shotRhythm: '自然光抓拍感，人物中近景 2-3 秒/镜',
  },
  recruit: {
    label: '招聘雇主',
    desc: '办公环境 / 团队氛围 / 岗位亮点',
    duration: 45,
    structure: '公司环境空镜 → 团队日常氛围 → 岗位亮点与福利 → 投递方式 CTA',
    shotRhythm: '环境全景 + 人物群像，2-3 秒/镜',
  },
  event: {
    label: '活动快剪',
    desc: '高光时刻串烧 / 卡点节奏',
    duration: 30,
    structure: '开场高光画面 → 活动流程快切 → 情绪高点 → 结尾合影/主题落版',
    shotRhythm: '强卡点剪辑，每镜 1-2 秒，动感运镜',
  },
  oral: {
    label: '口播讲解',
    desc: '半身出镜 / 要点输出 / 字幕辅助',
    duration: 45,
    structure: '开头钩子（一句话点题）→ 要点 1/2/3 展开 → 结尾互动引导',
    shotRhythm: '半身固定景别为主，穿插关键信息特写，3-4 秒/镜',
  },
};

function resolveShortVideoKind(value) {
  const k = String(value || '').trim();
  return SHORT_VIDEO_KINDS[k] || null;
}

/** 生成「创意短片要求」提示词片段（注入到系统提示词尾部） */
function buildShortVideoPromptSuffix({ kindPreset, visualStyleZh, duration, aspectRatio, count }) {
  const n = Math.max(1, Number(count) || 1);
  const lines = [
    '',
    '【创意短片要求（必须严格遵守）】',
    `- 这是创意短片项目，必须输出 ${n} 条相互独立的成片脚本（每条都要完整：钩子→主体分段→CTA），不允许合并成 1 条`,
    '- 多条之间应围绕同一主题/同一主体展开的不同短片（如不同场景/不同卖点），不要写成连续剧剧情（不要「上集回顾/下集预告」）',
  ];
  if (kindPreset) {
    lines.push(`- 内容类型：${kindPreset.label}（${kindPreset.desc}）`);
    lines.push(`- 梗概结构：${kindPreset.structure}`);
    lines.push(`- 分镜节奏：${kindPreset.shotRhythm}`);
  }
  if (duration) lines.push(`- 目标时长：约 ${duration} 秒（严格控制段落数量，避免超时）`);
  lines.push(`- 画幅：${aspectRatio || '9:16'}（竖屏短视频）`);
  if (visualStyleZh) lines.push(`- 视觉风格：${visualStyleZh}（画面与分镜提示词需体现该风格）`);
  lines.push('- 脚本需包含：画面描述、台词/口播、字幕文案、运镜方式、每段预估秒数');
  lines.push('- 结尾必须有明确的行动号召（CTA）');
  return lines.join('\n');
}

module.exports = { SHORT_VIDEO_KINDS, resolveShortVideoKind, buildShortVideoPromptSuffix };
