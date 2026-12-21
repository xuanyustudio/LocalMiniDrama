/**
 * 视频模型能力表：按模型名匹配（顺序优先），决定可选分辨率 / 时长 / 画幅。
 *
 * 约定：
 *   - 'auto'     不传该参数（沿用上游默认）
 *   - 'adaptive' 画幅跟随参考图/首帧比例（HappyWan 支持）
 *
 * 首页（FilmList）与制作页（FilmCreate）共用此表，新增厂商时只改这里。
 */
export const VIDEO_MODEL_CAPS = [
  {
    re: /happywan-prime/i,
    autoLabel: '默认 1080P',
    resolutions: ['auto', '720P', '1080P', '4K'],
    durations: ['auto', 5, 10, 15, 30],
    ratios: ['adaptive', '16:9', '9:16', '4:3', '1:1', '3:4', '21:9'],
  },
  {
    re: /happywan/i,
    autoLabel: '默认 1080P',
    resolutions: ['auto', '480P', '720P', '1080P'],
    durations: ['auto', 5, 10, 15, 30],
    ratios: ['adaptive', '16:9', '9:16', '4:3', '1:1', '3:4', '21:9'],
  },
  {
    re: /kling/i,
    resolutions: ['auto', '720P', '1080P'],
    durations: [5, 10],
    ratios: ['16:9', '9:16', '1:1'],
  },
  {
    re: /seedance|doubao|volc/i,
    resolutions: ['auto', '480P', '720P', '1080P'],
    durations: [5, 10],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
  },
  {
    re: /vidu/i,
    resolutions: ['auto', '720P', '1080P'],
    durations: [4, 8],
    ratios: ['16:9', '9:16', '1:1'],
  },
  {
    re: /wan2|wanx/i,
    resolutions: ['auto', '480P', '720P', '1080P'],
    durations: [5, 10],
    ratios: ['16:9', '9:16', '1:1'],
  },
  {
    // MiniMax H3（默认）：768P / 2K 两档，时长 4-15 秒
    re: /h3/i,
    resolutions: ['auto', '768P', '2K'],
    durations: ['auto', 4, 5, 8, 10, 15],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
  },
]

export const VIDEO_CAPS_DEFAULT = {
  resolutions: ['auto', '720P', '1080P'],
  durations: [5, 10],
  ratios: ['16:9', '9:16', '1:1'],
}

/** 按模型名解析能力；未知模型回落通用默认 */
export function resolveVideoCaps(modelName) {
  const m = String(modelName || '')
  return VIDEO_MODEL_CAPS.find((c) => c.re.test(m)) || VIDEO_CAPS_DEFAULT
}

/** 选项里没有该值就回退到第一个（切换模型时校正已选参数） */
export function pickSupported(list, current) {
  const arr = Array.isArray(list) && list.length ? list : [current]
  return arr.includes(current) ? current : arr[0]
}

/** 提交前归一：'auto' / 空值不传 */
export function resolutionForApi(value) {
  const s = String(value || '').trim()
  return s && s !== 'auto' ? s : ''
}
