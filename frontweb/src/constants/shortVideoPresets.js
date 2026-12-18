/**
 * 创意短片：内容类型预设（style_preset）
 * 每个预设含：梗概结构、分镜节奏、默认时长与画幅，用于驱动 AI 生成梗概/脚本
 */
export const shortVideoKinds = [
  {
    value: 'promo',
    label: '品牌宣传片',
    desc: '品牌主张 / 实力展示 / 用户证言',
    duration: 60,
    structure: '开场钩子（3秒抓住注意力）→ 品牌主张 → 实力/产品展示 → 用户证言或数据 → 结尾 CTA',
    shotRhythm: '大气运镜与慢镜结合，产品特写 2-3 秒/镜',
  },
  {
    value: 'shop_visit',
    label: '探店美食',
    desc: '店面氛围 / 招牌菜 / 试吃体验',
    duration: 45,
    structure: '到店镜头（门头/环境）→ 招牌菜制作特写 → 试吃真实反应 → 价格/位置信息 → 推荐 CTA',
    shotRhythm: '快切节奏，食物近景特写 2 秒/镜，暖色调',
  },
  {
    value: 'product_seed',
    label: '产品种草',
    desc: '痛点 / 产品出场 / 使用效果',
    duration: 30,
    structure: '痛点场景 → 产品出场（高光特写）→ 使用演示 → 效果对比 → 购买引导',
    shotRhythm: '特写 + 对比镜头，产品细节 2-3 秒/镜',
  },
  {
    value: 'education',
    label: '教育科普',
    desc: '问题引入 / 知识拆解 / 总结',
    duration: 60,
    structure: '抛出问题（钩子）→ 知识要点 1 → 要点 2 → 要点 3 → 一句话总结 + 关注引导',
    shotRhythm: '稳定构图，信息图/字幕配合，每镜 3-4 秒',
  },
  {
    value: 'campus',
    label: '校园纪实',
    desc: '校园氛围 / 人物活动 / 青春感',
    duration: 45,
    structure: '校园空镜开场 → 人物活动抓拍 → 师生互动 → 校园精神落点',
    shotRhythm: '自然光抓拍感，人物中近景 2-3 秒/镜',
  },
  {
    value: 'recruit',
    label: '招聘雇主',
    desc: '办公环境 / 团队氛围 / 岗位亮点',
    duration: 45,
    structure: '公司环境空镜 → 团队日常氛围 → 岗位亮点与福利 → 投递方式 CTA',
    shotRhythm: '环境全景 + 人物群像，2-3 秒/镜',
  },
  {
    value: 'event',
    label: '活动快剪',
    desc: '高光时刻串烧 / 卡点节奏',
    duration: 30,
    structure: '开场高光画面 → 活动流程快切 → 情绪高点 → 结尾合影/主题落版',
    shotRhythm: '强卡点剪辑，每镜 1-2 秒，动感运镜',
  },
  {
    value: 'oral',
    label: '口播讲解',
    desc: '半身出镜 / 要点输出 / 字幕辅助',
    duration: 45,
    structure: '开头钩子（一句话点题）→ 要点 1/2/3 展开 → 结尾互动引导',
    shotRhythm: '半身固定景别为主，穿插关键信息特写，3-4 秒/镜',
  },
  {
    value: 'tv_ad',
    label: '电视广告',
    desc: '商业大片感 / 产品高光 / 情绪渲染',
    duration: 30,
    structure: '震撼开场（视觉钩子）→ 产品/场景高光 → 情绪递进 → 品牌落版 slogan',
    shotRhythm: '电影级运镜，慢动作与特写交替，3-5 秒/镜，强光影质感',
  },
  {
    value: 'anime',
    label: '动画动漫',
    desc: '二次元画风 / 分镜叙事 / 角色表演',
    duration: 45,
    structure: '场景建立 → 角色出场与情绪 → 冲突或转折 → 定格收尾',
    shotRhythm: '动画分镜节奏，动作镜头 1-2 秒，情绪镜头 3-4 秒',
  },
  {
    value: 'imagination',
    label: '奇思妙想',
    desc: '超现实脑洞 / 视觉反转 / 创意特效',
    duration: 30,
    structure: '日常开场 → 超现实转折（意料之外）→ 视觉奇观展开 → 反转收尾',
    shotRhythm: '创意转场与视效为主，每镜 2-3 秒，节奏轻快',
  },
  {
    value: 'music_mv',
    label: '音乐MV',
    desc: '卡点剪辑 / 氛围画面 / 情绪流动',
    duration: 60,
    structure: '前奏氛围铺垫 → 主歌叙事画面 → 副歌卡点爆发 → 收尾留白',
    shotRhythm: '严格卡在音乐节拍上，副歌每镜 0.5-1.5 秒，运镜与旋律同步',
  },
]

export function getShortVideoKind(value) {
  return shortVideoKinds.find((k) => k.value === value) || null
}

/** 创意短片默认画幅（短视频竖屏） */
export const SHORT_VIDEO_DEFAULT_ASPECT = '9:16'

/** 术语表：短剧 vs 创意短片（同一套工程，不同文案） */
export const projectTerms = {
  drama: {
    project: '短剧',
    story: '故事梗概',
    script: '剧本',
    episode: '分集',
    episodeUnit: '集',
  },
  short_video: {
    project: '创意短片',
    story: '短片梗概',
    script: '短片脚本',
    episode: '条',
    episodeUnit: '条',
    episodePrefix: '第',
  },
}

export function getProjectTerms(kind) {
  return projectTerms[kind === 'short_video' ? 'short_video' : 'drama']
}
