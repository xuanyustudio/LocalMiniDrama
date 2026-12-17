/**
 * HAI 私有网关客户端（MIGU 厂商底层实现，生图 MinimaxH3ImageEdit / 生视频 VideoMinimaxH3I2v 共用）。
 *
 * 契约（内化自 shuohao-skills/novel-images、novel-video 的 hai-gateway.md，含实测坑位）：
 *   ① 上传参考图/首帧  POST {base}/upload/image   multipart 字段 file → { filename }
 *   ② 提交任务        POST {base}/generate       { input: { request_id, modifier, modifications } }
 *   ③ 轮询            GET  {base}/result/{request_id} → { status, message, output: [{ media_type, download_url }] }
 *   ④ 下载产物        GET  {scheme://host:port}{download_url}，带 x-api-key
 *
 * 配置注入（不落盘，全部走环境变量；AI 配置里的 Key/BaseURL 作为兜底）：
 *   HAI_API_BASE                网关地址（默认内置 mv-director-ai 地址，换部署时覆盖）
 *   HAI_API_KEY                 鉴权 key（请求头 x-api-key）
 *   HAI_IMAGE_POLL_SECONDS      生图轮询间隔，默认 6
 *   HAI_IMAGE_TIMEOUT_SECONDS   生图超时，默认 600
 *   HAI_IMAGE_MEGAPIXELS        纯文生图画布，默认 4（≈4K）
 *   HAI_IMAGE_STEPS             采样步数，默认 6
 *   HAI_IMAGE_REF_PROMPT        有参考图时的一致性前缀；置空字符串关闭
 *   HAI_IMAGE_CROP_WATERMARK_PX 裁底部水印像素，默认 0（不裁）
 *   HAI_POLL_SECONDS            生视频轮询间隔，默认 8
 *   HAI_TIMEOUT_SECONDS         生视频超时下限，默认 1200
 *   HAI_ASPECT                  生视频画幅，默认 LANDSCAPE_16_9
 *   HAI_LIGHTNING_LORA          加速档，默认 1
 *   HAI_WATERMARK               视频水印，默认 0
 *   HAI_VIDEO_EST_BASE          视频耗时预估基数（秒），默认 105
 *   HAI_VIDEO_EST_PER_SECOND    视频耗时预估每秒增量，默认 68
 *   FFMPEG_PATH                 裁水印用（也可走内置查找逻辑）
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { getFfmpegPath } = require('./ffmpegPath');

const DEFAULT_HAI_API_BASE = 'http://36.138.206.92:60788/mgpu-node3-prod/hai/api/v1';
const HAI_IMAGE_MODIFIER = 'MinimaxH3ImageEdit';
const HAI_VIDEO_MODIFIER = 'VideoMinimaxH3I2v';
const HAI_VIDEO_MODIFIER_R2V = 'VideoMinimaxH3R2v';

/** 参考图一致性前缀（与 novel-images 相同：设定图是多分区版式，必须禁止模型抄版式） */
const DEFAULT_IMAGE_REF_PROMPT =
  '输出必须是一张单一的电影剧照：整幅只允许一个画面，禁止拼版、多格、分屏、边框线条与细节小图；参考图只用于人物长相服饰、道具外观与环境色调，绝不复制参考图的分区版式、排版与文字；画面内不得出现字幕、水印或提示词文字，屏幕与纸张上只出现符合剧情的合理内容；';

function haiRootOf(base) {
  return String(base || '').split('/').slice(0, 3).join('/');
}

/** base：环境变量优先（换部署覆盖），其次 AI 配置里的 BaseURL，最后内置默认 */
function resolveHaiBase(config) {
  const fromEnv = String(process.env.HAI_API_BASE || '').trim();
  const fromCfg = String((config && config.base_url) || '').trim();
  return (fromEnv || fromCfg || DEFAULT_HAI_API_BASE).replace(/\/+$/, '');
}

/** key：环境变量优先（不落盘），其次 AI 配置里的 Key */
function resolveHaiApiKey(config) {
  const fromEnv = String(process.env.HAI_API_KEY || '').trim();
  const fromCfg = String((config && config.api_key) || '').trim();
  return fromEnv || fromCfg;
}

function numEnv(name, dft) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : dft;
}

function boolEnv(name, dft) {
  const v = process.env[name];
  if (v === undefined) return dft;
  return v === '1' || v === 'true';
}

/** 生图配置（minimaxH3ImageEdit） */
function haiImageConf(config) {
  return {
    base: resolveHaiBase(config),
    key: resolveHaiApiKey(config),
    modifier: String(process.env.HAI_IMAGE_MODIFIER || HAI_IMAGE_MODIFIER),
    megapixels: numEnv('HAI_IMAGE_MEGAPIXELS', 4),
    steps: numEnv('HAI_IMAGE_STEPS', 6),
    pollSeconds: numEnv('HAI_IMAGE_POLL_SECONDS', 6),
    timeoutSeconds: numEnv('HAI_IMAGE_TIMEOUT_SECONDS', 600),
    cropWatermarkPx: Math.max(0, Math.round(Number(process.env.HAI_IMAGE_CROP_WATERMARK_PX) || 0)),
    refPrefix: process.env.HAI_IMAGE_REF_PROMPT !== undefined
      ? String(process.env.HAI_IMAGE_REF_PROMPT)
      : DEFAULT_IMAGE_REF_PROMPT,
  };
}

/**
 * 组装视频生成的 modifier + modifications（含 I2V / R2V 路由）。
 * 路由规则：
 *   - 环境变量 HAI_VIDEO_MODIFIER 显式指定（VideoMinimaxH3R2v / VideoMinimaxH3I2v）时强制
 *   - 有参考图（分镜多模态参考）→ R2V：首帧并入 ref_images[0]（<Picture 1>），参考图从 <Picture 2> 起
 *   - 仅首帧 / 纯文生视频 → I2V（首帧精确控制、尾帧可选；无首帧即文生视频）
 * @returns {{ modifier: string, modifications: object }}
 */
/** 素材指代标签归一：Seedance 风格 @图片N/@视频N/@音频N → HAI 的 <Picture N>/<Video N>/<Audio N> */
function normalizeHaiRefTags(prompt) {
  return String(prompt || '')
    .replace(/@图片\s*(\d+)/g, '<Picture $1>')
    .replace(/@视频\s*(\d+)/g, '<Video $1>')
    .replace(/@音频\s*(\d+)/g, '<Audio $1>');
}

function buildHaiVideoRequest({ prompt, duration, aspectRatio, firstFrame, lastFrame, refImages, refVideos, refAudios, referenceMeta, conf }) {
  const durationSeconds = normalizeHaiVideoDuration(duration);
  const aspect = haiVideoAspect(aspectRatio);
  const refs = (Array.isArray(refImages) ? refImages.filter(Boolean) : []).slice(0, 9);
  // H3 R2V 全能参考：图/视频/音频三素材可同时驱动（prompt 里用 <Picture N>/<Video N>/<Audio N> 指代）；
  // I2V 不支持 ref_audios/ref_videos，任一存在即强制走 R2V
  const audios = (Array.isArray(refAudios) ? refAudios.filter(Boolean) : []).slice(0, 3);
  const videos = (Array.isArray(refVideos) ? refVideos.filter(Boolean) : []).slice(0, 3);
  const envModifier = String(process.env.HAI_VIDEO_MODIFIER || process.env.HAI_MODIFIER || '').trim().toLowerCase();
  const forceR2v = envModifier === 'videominimaxh3r2v';
  const forceI2v = envModifier === 'videominimaxh3i2v';
  const useR2v = forceR2v || (!forceI2v && (refs.length > 0 || videos.length > 0 || audios.length > 0));
  // Seedance 风格 @图片N → HAI <Picture N>（短剧全能段落提示词按 @图片N 生成，提交 HAI 前归一化）
  const finalPrompt = normalizeHaiRefTags(prompt);

  if (useR2v) {
    const lines = [];
    // 编号规则（与 H3 转义侧的素材编排一致）：首帧 → <Picture 1>，尾帧 → <Picture 2>，参考图 → 其后
    let picNo = 1;
    if (firstFrame) {
      lines.push(`<Picture ${picNo}> 为视频首帧画面，整段视频必须从 <Picture ${picNo}> 这一帧开始运动，保持其中人物长相、服饰与场景光线一致。`);
      picNo += 1;
    }
    // R2V 协议没有独立的 last_frame 字段：尾帧作为关键帧参考图传入，并用说明行锁定结尾画面
    if (lastFrame) {
      lines.push(`<Picture ${picNo}> 为视频尾帧画面，整段视频必须在结束时收敛到 <Picture ${picNo}> 这一帧的画面状态、构图与光线。`);
      picNo += 1;
    }
    // 精确映射行：有 referenceMeta（用户填写的用途/素材名称）时逐条指代；否则退回通用说明
    const imgStart = picNo;
    const metaImages = (referenceMeta && Array.isArray(referenceMeta.images) ? referenceMeta.images : []);
    const metaVideos = (referenceMeta && Array.isArray(referenceMeta.videos) ? referenceMeta.videos : []);
    const metaAudios = (referenceMeta && Array.isArray(referenceMeta.audios) ? referenceMeta.audios : []);
    const hasMetaNote = (arr, i) => arr[i] && String(arr[i].note || '').trim();
    if (refs.length > 0 && refs.some((_, i) => hasMetaNote(metaImages, i))) {
      const parts = refs
        .map((_, i) => (hasMetaNote(metaImages, i) ? `<Picture ${imgStart + i}>：${String(metaImages[i].note).trim()}` : null))
        .filter(Boolean);
      lines.push(`素材指代：${parts.join('；')}。`);
    } else if (refs.length > 0) {
      const tags = refs.map((_, i) => `<Picture ${imgStart + i}>`).join('、');
      lines.push(`${tags} 为角色/场景一致性参考，只用于人物长相服饰、道具外观与环境色调，不复制参考图的版式、排版与文字。`);
    }
    if (videos.length > 0 && videos.some((_, i) => hasMetaNote(metaVideos, i))) {
      const parts = videos
        .map((_, i) => (hasMetaNote(metaVideos, i) ? `<Video ${i + 1}>：${String(metaVideos[i].note).trim()}` : null))
        .filter(Boolean);
      lines.push(`素材指代：${parts.join('；')}。`);
    } else if (videos.length > 0) {
      const tags = videos.map((_, i) => `<Video ${i + 1}>`).join('、');
      lines.push(`${tags} 为参考视频：借鉴其运镜方式、节奏与画面风格，不照抄其具体内容。`);
    }
    if (audios.length > 0 && audios.some((_, i) => hasMetaNote(metaAudios, i))) {
      const parts = audios
        .map((_, i) => (hasMetaNote(metaAudios, i) ? `<Audio ${i + 1}>：${String(metaAudios[i].note).trim()}` : null))
        .filter(Boolean);
      lines.push(`素材指代：${parts.join('；')}。`);
    } else if (audios.length > 0) {
      const tags = audios.map((_, i) => `<Audio ${i + 1}>`).join('、');
      lines.push(`${tags} 为说话角色的音色参考：画面中角色以该音色开口说出台词（提示词中「」内的对白），口型与语音严格同步，声音情绪贴合台词。`);
    }
    const modifications = {
      prompt: (lines.join(' ') + ' ' + finalPrompt).trim(),
      // 首帧、尾帧都进入 ref_images（R2V 无独立尾帧字段），顺序与提示词编号严格对应
      ref_images: [firstFrame, lastFrame, ...refs].filter(Boolean).slice(0, 9),
      ref_audios: audios,
      duration_seconds: durationSeconds,
      aspect_ratio: aspect,
      megapixels: conf.megapixels,
      enable_lightning_lora: conf.lightning,
    };
    if (videos.length > 0) modifications.ref_videos = videos;
    return {
      modifier: HAI_VIDEO_MODIFIER_R2V,
      modifications,
    };
  }

  // I2V：first_frame/last_frame 单字符串，传空串合法（表示不用该帧）；无首帧即纯文生视频
  const modifications = {
    prompt: String(prompt || ''),
    duration_seconds: durationSeconds,
    aspect_ratio: aspect,
    megapixels: conf.megapixels,
    enable_lightning_lora: conf.lightning,
    watermark: conf.watermark,
  };
  if (firstFrame) modifications.first_frame = firstFrame;
  if (lastFrame) modifications.last_frame = lastFrame;
  return { modifier: HAI_VIDEO_MODIFIER, modifications };
}

/** 生视频耗时预估（秒）：机器时间随段长非线性增长，5s≈173s / 13s≈925s，宁大勿小 */
function haiVideoEstimateSeconds(durationSeconds) {
  const base = Number(process.env.HAI_VIDEO_EST_BASE);
  const per = Number(process.env.HAI_VIDEO_EST_PER_SECOND);
  const b = Number.isFinite(base) ? base : 105;
  const p = Number.isFinite(per) ? per : 68;
  return Math.round(b + p * Math.max(1, Number(durationSeconds) || 5));
}

/** 生视频配置（VideoMinimaxH3I2v / VideoMinimaxH3R2v） */
function haiVideoConf(config, durationSeconds) {
  const timeoutFloor = numEnv('HAI_TIMEOUT_SECONDS', 1200);
  const estimateSeconds = haiVideoEstimateSeconds(durationSeconds);
  return {
    base: resolveHaiBase(config),
    key: resolveHaiApiKey(config),
    modifier: String(process.env.HAI_MODIFIER || HAI_VIDEO_MODIFIER),
    aspect: String(process.env.HAI_ASPECT || ''),
    pollSeconds: numEnv('HAI_POLL_SECONDS', 8),
    // 耗时预估可能超过默认超时（13s 段实测 925s 机器时间），取两者较大值再加余量
    timeoutSeconds: Math.max(timeoutFloor, estimateSeconds + 120),
    estimateSeconds,
    lightning: boolEnv('HAI_LIGHTNING_LORA', true),
    watermark: boolEnv('HAI_WATERMARK', false),
    megapixels: numEnv('HAI_VIDEO_MEGAPIXELS', 1),
  };
}

/** 宽高向下取整到 32 的倍数（VAE 下采样要求，720 → 704） */
function floor32(v) {
  return Math.max(32, Math.floor(Number(v) / 32) * 32);
}

/** 解析 "WxH" 尺寸为 32 取整画布；非该格式返回 null（走 megapixels） */
function normalizeHaiImageSize(size) {
  const m = String(size || '').trim().match(/^(\d+)\s*[xX*×]\s*(\d+)$/);
  if (!m) return null;
  const w = parseInt(m[1], 10);
  const h = parseInt(m[2], 10);
  if (!(w > 0 && h > 0)) return null;
  return { width: floor32(w), height: floor32(h) };
}

/** 纯文生图兜底画布：按 megapixels 算 16:9（32 的倍数） */
function haiMegapixelCanvas(megapixels) {
  const mp = Number(megapixels) > 0 ? Number(megapixels) : 4;
  const canvas = Math.sqrt(mp * 1000000 * 16 / 9);
  return { width: floor32(Math.round(canvas)), height: floor32(Math.round(canvas * 9 / 16)) };
}

/** 生视频时长：整数秒、宁长勿短，下限 5（太短被服务端拒），上限 15 */
function normalizeHaiVideoDuration(duration) {
  const n = Math.ceil(Number(duration));
  const safe = Number.isFinite(n) && n > 0 ? n : 5;
  return Math.min(15, Math.max(5, safe));
}

/** 画幅映射（只收网关枚举，大小写敏感）：1:1 / 2:3 / 3:4 / 9:16 / 3:2 / 4:3 / 16:9 */
function haiVideoAspect(aspectRatio) {
  if (process.env.HAI_ASPECT) return String(process.env.HAI_ASPECT);
  const map = {
    '1:1': 'SQUARE',
    '2:3': 'PORTRAIT_2_3',
    '3:4': 'PORTRAIT_3_4',
    '9:16': 'PORTRAIT_9_16',
    '3:2': 'LANDSCAPE_3_2',
    '4:3': 'LANDSCAPE_4_3',
    '16:9': 'LANDSCAPE_16_9',
  };
  return map[String(aspectRatio || '').trim()] || 'LANDSCAPE_16_9';
}

/**
 * 参考图/首帧解析为 Buffer：
 * data:URL → 解码；公网 URL → 下载；localhost URL / 相对路径 → 读本地 storage 文件
 * @returns {Promise<{ buffer: Buffer, mime: string } | null>}
 */
async function resolveRefToBuffer(value, filesBaseUrl, storageLocalPath) {
  const s = String(value || '').trim();
  if (!s) return null;
  if (s.startsWith('data:')) {
    const idx = s.indexOf(',');
    if (idx < 0) return null;
    const mime = (s.slice(5, idx).split(';')[0] || 'image/png').trim();
    try {
      return { buffer: Buffer.from(s.slice(idx + 1), 'base64'), mime: mime || 'image/png' };
    } catch (_) {
      return null;
    }
  }
  const isHttp = /^https?:\/\//i.test(s);
  const isLocalUrl = /localhost|127\.0\.0\.1/i.test(s);
  if (isHttp && !isLocalUrl) {
    const r = await fetch(s, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error('参考图下载失败 HTTP ' + r.status);
    const mime = (r.headers.get('content-type') || 'image/png').split(';')[0];
    return { buffer: Buffer.from(await r.arrayBuffer()), mime: mime || 'image/png' };
  }
  // 本地：URL 取 /static/ 之后的相对路径（或去掉 filesBaseUrl 前缀），否则按相对路径
  let rel = null;
  if (isHttp) {
    rel = s.split('/static/')[1] || null;
    const baseUrl = String(filesBaseUrl || '').replace(/\/$/, '');
    if (!rel && baseUrl && s.startsWith(baseUrl + '/')) rel = s.slice(baseUrl.length + 1);
    if (!rel) return null;
  } else {
    rel = s.replace(/^\//, '');
  }
  if (storageLocalPath) {
    const fp = path.isAbsolute(rel) ? rel : path.join(storageLocalPath, rel);
    if (fs.existsSync(fp)) {
      const mimeMap = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.bmp': 'image/bmp' };
      const mime = mimeMap[path.extname(fp).toLowerCase()] || 'image/png';
      return { buffer: fs.readFileSync(fp), mime };
    }
  }
  return null;
}

/** 鉴权头：统一 x-api-key（key 来自环境变量 HAI_API_KEY 或 AI 配置） */
function haiAuthHeaders(conf) {
  return { 'x-api-key': (conf && conf.key) || '' };
}

/** ① 上传参考图/首帧 → filename */
async function uploadHaiImage(conf, buffer, filename, log) {
  const fd = new FormData();
  const mime = 'image/png';
  fd.append('file', new Blob([buffer], { type: mime }), filename || 'ref.png');
  const r = await fetch(conf.base + '/upload/image', {
    method: 'POST',
    headers: haiAuthHeaders(conf),
    body: fd,
  });
  const text = await r.text();
  if (r.status !== 200 && r.status !== 201) {
    throw new Error('上传失败 HTTP ' + r.status + ': ' + text.slice(0, 300));
  }
  let j;
  try {
    j = JSON.parse(text);
  } catch (_) {
    throw new Error('上传响应非 JSON: ' + text.slice(0, 300));
  }
  if (!j.filename) throw new Error('上传响应缺少 filename: ' + JSON.stringify(j).slice(0, 300));
  if (log) log.info('[HAI] 参考图已上传', { filename: j.filename, bytes: buffer.length });
  return j.filename;
}

/** 上传音频/视频素材（POST /upload/file）→ filename；ref_audios 等用 */
async function uploadHaiFile(conf, buffer, filename, log) {
  const ext = String(filename || '').match(/\.([a-z0-9]+)$/i);
  const mimeMap = {
    mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac',
    ogg: 'audio/ogg', flac: 'audio/flac', mp4: 'video/mp4', mov: 'video/quicktime',
  };
  const mime = (ext && mimeMap[ext[1].toLowerCase()]) || 'application/octet-stream';
  const fd = new FormData();
  fd.append('file', new Blob([buffer], { type: mime }), filename || 'audio.mp3');
  const r = await fetch(conf.base + '/upload/file', {
    method: 'POST',
    headers: haiAuthHeaders(conf),
    body: fd,
  });
  const text = await r.text();
  if (r.status !== 200 && r.status !== 201) {
    throw new Error('素材上传失败 HTTP ' + r.status + ': ' + text.slice(0, 300));
  }
  let j;
  try {
    j = JSON.parse(text);
  } catch (_) {
    throw new Error('素材上传响应非 JSON: ' + text.slice(0, 300));
  }
  if (!j.filename) throw new Error('素材上传响应缺少 filename: ' + JSON.stringify(j).slice(0, 300));
  if (log) log.info('[HAI] 音频素材已上传', { filename: j.filename, bytes: buffer.length });
  return j.filename;
}

/**
 * ②③ 提交任务并轮询到终态。
 * @returns {Promise<{ status: string, message?: string, output?: Array, request_id?: string }>}
 */
async function submitAndPollHaiTask(conf, { modifier, modifications, requestId, log, label, videoGenId }) {
  const id = requestId || ('hai-' + Date.now().toString(36) + '-' + Math.random().toString(16).slice(2, 12));
  const payload = {
    input: {
      request_id: id,
      modifier: modifier || HAI_IMAGE_MODIFIER,
      modifications,
      return_outputs_as_base64: false,
    },
  };
  const r = await fetch(conf.base + '/generate', {
    method: 'POST',
    headers: { ...haiAuthHeaders(conf), 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const text = await r.text();
  if (r.status !== 200 && r.status !== 201 && r.status !== 202) {
    throw new Error('提交失败 HTTP ' + r.status + ': ' + text.slice(0, 300));
  }
  if (log) log.info('[HAI] 任务已提交', { request_id: id, label: label || '', video_gen_id: videoGenId });

  const deadline = Date.now() + conf.timeoutSeconds * 1000;
  let task = null;
  while (Date.now() < deadline) {
    await new Promise((res) => setTimeout(res, conf.pollSeconds * 1000));
    const tr = await fetch(conf.base + '/result/' + encodeURIComponent(id), {
      headers: haiAuthHeaders(conf),
    });
    if (!tr.ok) {
      if (log) log.warn('[HAI] 轮询非 2xx，继续', { request_id: id, status: tr.status, label: label || '' });
      continue;
    }
    task = await tr.json();
    if (log) {
      log.info('[HAI] 轮询状态', {
        request_id: id,
        label: label || '',
        video_gen_id: videoGenId,
        status: task && task.status,
        message: task && task.message ? String(task.message).slice(0, 200) : undefined,
      });
    }
    const st = String((task && task.status) || '').toLowerCase();
    // 终态：completed / failed / error / cancelled；generated 只是产物落盘，未到 completed
    if (st === 'completed' || st === 'failed' || st === 'error' || st === 'cancelled') break;
  }
  if (!task) throw new Error('任务轮询无响应 ' + id);
  const st = String(task.status || '').toLowerCase();
  if (st !== 'completed' && st !== 'failed' && st !== 'error' && st !== 'cancelled') {
    throw new Error('任务轮询超时 ' + id + '（超时 ' + conf.timeoutSeconds + 's，可用 HAI_TIMEOUT_SECONDS / HAI_IMAGE_TIMEOUT_SECONDS 调大）');
  }
  return { ...task, status: st, request_id: id };
}

/** 从终态响应里取第一个 image 输出的 download_url（相对路径原样返回） */
function extractHaiImageUrl(task) {
  const outputs = task && Array.isArray(task.output) ? task.output : [];
  const img = outputs.find((o) => String((o && o.media_type) || '').toLowerCase() === 'image' && o.download_url);
  return img ? String(img.download_url) : null;
}

/** 从终态响应里取第一个 video 输出的 download_url（相对路径原样返回） */
function extractHaiVideoUrl(task) {
  const outputs = task && Array.isArray(task.output) ? task.output : [];
  const vid = outputs.find((o) => String((o && o.media_type) || '').toLowerCase() === 'video' && o.download_url);
  return vid ? String(vid.download_url) : null;
}

/** 轮询（videoClient.pollVideoTask）响应解析：状态 */
function extractHaiPollStatus(data) {
  return String((data && data.status) || '').toLowerCase();
}

/** 轮询响应解析：download_url（相对路径拼网关源站） */
function extractHaiPollVideoUrl(data, base) {
  const rel = extractHaiVideoUrl(data);
  if (!rel) return null;
  if (/^https?:\/\//i.test(rel)) return rel;
  return haiRootOf(base) + rel;
}

/** ④ 下载产物（download_url 相对路径拼 scheme://host:port） */
async function downloadHaiFile(conf, downloadUrl) {
  const url = /^https?:\/\//i.test(downloadUrl) ? downloadUrl : haiRootOf(conf.base) + downloadUrl;
  const r = await fetch(url, { headers: haiAuthHeaders(conf), signal: AbortSignal.timeout(300000) });
  if (!r.ok) throw new Error('下载失败 HTTP ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}

/** 用 ffmpeg 裁掉图片底部水印（失败返回 null，调用方保留原图） */
function cropImageBottomPx(buffer, cropPx, log) {
  const px = Math.max(1, Math.round(Number(cropPx) || 0));
  if (!px || !Buffer.isBuffer(buffer)) return null;
  const tmpIn = path.join(process.env.TEMP || process.env.TMP || '.', 'hai-crop-' + Date.now() + '-in.png');
  const tmpOut = tmpIn.replace('-in.png', '-out.png');
  try {
    fs.writeFileSync(tmpIn, buffer);
    const r = spawnSync(
      getFfmpegPath(),
      ['-y', '-i', tmpIn, '-vf', 'crop=iw:ih-' + px + ':0:0', '-frames:v', '1', '-q:v', '2', tmpOut],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );
    if (r.status !== 0) {
      if (log) log.warn('[HAI] 裁水印失败（保留原图）', { stderr: r.stderr ? r.stderr.toString().slice(0, 300) : 'exit ' + r.status });
      return null;
    }
    const out = fs.readFileSync(tmpOut);
    if (log) log.info('[HAI] 已裁底部水印', { crop_px: px, bytes_before: buffer.length, bytes_after: out.length });
    return out;
  } catch (e) {
    if (log) log.warn('[HAI] 裁水印异常（保留原图）', { error: e.message });
    return null;
  } finally {
    try { fs.unlinkSync(tmpIn); } catch (_) {}
    try { fs.unlinkSync(tmpOut); } catch (_) {}
  }
}

module.exports = {
  DEFAULT_HAI_API_BASE,
  HAI_IMAGE_MODIFIER,
  HAI_VIDEO_MODIFIER,
  haiRootOf,
  resolveHaiBase,
  resolveHaiApiKey,
  haiImageConf,
  haiVideoConf,
  uploadHaiFile,
  haiVideoEstimateSeconds,
  normalizeHaiImageSize,
  haiMegapixelCanvas,
  normalizeHaiVideoDuration,
  haiVideoAspect,
  buildHaiVideoRequest,
  resolveRefToBuffer,
  uploadHaiImage,
  submitAndPollHaiTask,
  extractHaiImageUrl,
  extractHaiVideoUrl,
  extractHaiPollStatus,
  extractHaiPollVideoUrl,
  downloadHaiFile,
  cropImageBottomPx,
};
