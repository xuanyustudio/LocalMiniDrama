'use strict';

/**
 * 内置模板种子（幂等）：按 (type, title) 判重，已存在则跳过。
 * 用法：node scripts/seed-templates.js
 *   - image / video：首页创作模板
 *   - short_video：创意短片模板（category = 内容类型 value）
 *   - drama：短剧模板（author / intro / episodes_json）
 * 说明：未内置示例图/视频，模板卡会显示占位图标；可在「模板管理」里补封面与效果产物。
 */
const path = require('path');
const D = require('better-sqlite3');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'drama_generator.db');
const db = new D(dbPath);
const now = new Date().toISOString();
const J = (arr) => JSON.stringify(arr);

const TEMPLATES = [
  // ===== 首页 · 图片模板 =====
  {
    type: 'image',
    category: '人像写真',
    title: '日系胶片人像',
    prompt_text:
      '一张日系胶片风格人像特写：柔和侧逆光，浅景深，背景是虚化的街道光斑，人物自然微笑看向镜头，皮肤质感细腻，轻微颗粒感，色调偏暖青，35mm 胶片质感',
    aspect_ratio: '3:4',
    sort_order: 100,
  },
  {
    type: 'image',
    category: '创意海报',
    title: '3D 质感产品海报',
    prompt_text:
      '一张极简 3D 渲染产品海报：中央悬浮产品，柔和渐变背景，柔光棚拍打光，地面细长投影，色彩克制高级，留白充足，右侧预留标题区，商业广告质感',
    aspect_ratio: '1:1',
    sort_order: 90,
  },
  {
    type: 'image',
    category: '电商主图',
    title: '电商白底主图',
    prompt_text:
      '电商白底主图：产品居中正视摆放，纯白背景，均匀棚拍光，边缘清晰的柔和阴影，细节锐利，无任何文字与水印，横构图留出促销信息区',
    aspect_ratio: '1:1',
    sort_order: 80,
  },
  {
    type: 'image',
    category: '国风插画',
    title: '水墨国风少女',
    prompt_text:
      '一幅国风水墨插画：古装少女执伞立于烟雨石桥，水墨晕染的远山与柳枝，淡青与赭石配色，留白构图，纸本质感，工笔与写意结合，意境悠远',
    aspect_ratio: '3:4',
    sort_order: 70,
  },

  // ===== 首页 · 视频模板 =====
  {
    type: 'video',
    category: '运镜转场',
    title: '环绕推进运镜',
    prompt_text:
      '镜头围绕人物缓慢环绕并逐渐推进，背景虚化光斑流动，人物保持目视前方，最后定格在面部特写，稳定顺滑的电影感运镜',
    aspect_ratio: '16:9',
    duration: 5,
    sort_order: 100,
  },
  {
    type: 'video',
    category: '产品展示',
    title: '产品旋转展示',
    prompt_text:
      '产品置于纯色影棚中央缓慢自转，顶部柔光与侧逆光勾勒材质轮廓，地面细腻反射，镜头轻微俯拍推进，商业广告质感，无水印',
    aspect_ratio: '1:1',
    duration: 5,
    sort_order: 90,
  },
  {
    type: 'video',
    category: '氛围空镜',
    title: '雨夜霓虹空镜',
    prompt_text:
      '雨夜城市街道空镜：霓虹招牌倒映在湿滑路面，雨滴落下形成涟漪，镜头低角度缓慢平移，浅景深，冷蓝与暖橙对比，电影胶片颗粒',
    aspect_ratio: '16:9',
    duration: 5,
    sort_order: 80,
  },
  {
    type: 'video',
    category: '品牌短片',
    title: '品牌质感开场',
    prompt_text:
      '品牌开场：黑场渐亮，光束掠过金属质感 logo 轮廓，微粒飘浮，镜头缓慢推近后轻微仰拍，最后定格 logo 正面，克制的商业大片质感',
    aspect_ratio: '16:9',
    duration: 5,
    sort_order: 70,
  },

  // ===== 创意短片模板（category = 内容类型 value） =====
  {
    type: 'short_video',
    category: 'shop_visit',
    title: '小吃街探店 45 秒',
    prompt_text:
      '一条 45 秒探店短片：镜头从街口招牌推入店内环境，快切展示招牌菜的出锅特写与拉丝/冒气细节，中景拍店主介绍，穿插顾客试吃的满足反应，结尾落到店铺位置与营业时间，生活化口语旁白，节奏明快',
    aspect_ratio: '9:16',
    duration: 45,
    sort_order: 100,
  },
  {
    type: 'short_video',
    category: 'product_seed',
    title: '护肤品种草 30 秒',
    prompt_text:
      '一条 30 秒产品种草短片：先拍痛点场景（干燥起皮的手背特写），产品以柔光特写出场并展示质地，使用演示（涂抹推开、吸收后的光泽），前后效果对比，结尾一句购买引导，专业但亲切的语气',
    aspect_ratio: '9:16',
    duration: 30,
    sort_order: 90,
  },
  {
    type: 'short_video',
    category: 'brand_promo',
    title: '品牌宣传片 60 秒',
    prompt_text:
      '一条 60 秒品牌宣传短片：开场用一句品牌主张配合大气空镜，中段展示团队协作与产品细节的交叉剪辑，穿插两段用户证言（正面半身口播），结尾品牌 logo 与主张字句定格，音乐渐强，商务克制',
    aspect_ratio: '16:9',
    duration: 60,
    sort_order: 80,
  },
  {
    type: 'short_video',
    category: 'education',
    title: '知识科普 45 秒',
    prompt_text:
      '一条 45 秒科普短片：开头用反常识问题做钩子，中段用三个要点逐一解释，每点配示意画面或文字卡片，语速平稳清晰，结尾一句总结与实践建议，画面干净、信息层级明确',
    aspect_ratio: '9:16',
    duration: 45,
    sort_order: 70,
  },
  {
    type: 'short_video',
    category: 'campus',
    title: '校园纪实 30 秒',
    prompt_text:
      '一条 30 秒校园纪实短片：清晨校园的走廊与操场自然光，学生三两走过与笑闹，教室内专注的侧脸特写，课后社团活动的手部细节，结尾一个背影走入夕阳，氛围温暖真实，无旁白仅环境声',
    aspect_ratio: '9:16',
    duration: 30,
    sort_order: 60,
  },
  {
    type: 'short_video',
    category: 'recruit',
    title: '雇主招聘 45 秒',
    prompt_text:
      '一条 45 秒雇主招聘短片：公司前台与办公区环境镜头，团队讨论与白板头脑风暴的中近景，员工面对镜头一句真实感受，福利与成长空间用文字卡片点出，结尾投递方式与二维码位置，专业有活力',
    aspect_ratio: '9:16',
    duration: 45,
    sort_order: 50,
  },
  {
    type: 'short_video',
    category: 'event',
    title: '活动快剪 30 秒',
    prompt_text:
      '一条 30 秒活动快剪：开场高光瞬间（欢呼/剪彩/烟花），随后按节奏卡点快速切换人群笑脸、舞台、细节特写与集体合影，画面动感、转场利落，结尾品牌与活动名定格',
    aspect_ratio: '9:16',
    duration: 30,
    sort_order: 40,
  },
  {
    type: 'short_video',
    category: 'talking_head',
    title: '口播讲解 60 秒',
    prompt_text:
      '一条 60 秒口播短片：半身固定机位正面拍摄，开头一句强钩子（提问或断言），随后分三点讲解，每点配关键词字幕，语速自然有停顿，手势克制，结尾一句行动号召，浅景深书房背景',
    aspect_ratio: '9:16',
    duration: 60,
    sort_order: 30,
  },

  // ===== 短剧模板（含作者、作品介绍、选集） =====
  {
    type: 'drama',
    category: '都市情感',
    title: '深夜便利店的常客',
    author: '平台精选',
    intro:
      '一家 24 小时便利店，夜班店员与一位每晚同一时间出现的女生。她从不说话，只买同一瓶牛奶。直到某个雨夜，她第一次开口——' +
      '一段关于错过与重逢的都市情感短剧，共 6 集，每集约 90 秒。',
    prompt_text: '都市情感短剧：雨夜便利店，夜班店员与神秘常客女生的重逢故事，克制的情绪、留白的台词',
    aspect_ratio: '9:16',
    sort_order: 100,
    episodes: [
      { title: '第 1 集 每晚同一瓶牛奶', desc: '夜班店员注意到她总在 23:40 出现', duration: 90 },
      { title: '第 2 集 便利贴', desc: '牛奶盒上留了一张便利贴', duration: 88 },
      { title: '第 3 集 雨夜', desc: '暴雨夜她没有出现', duration: 92 },
      { title: '第 4 集 那声抱歉', desc: '她终于开口说话', duration: 90 },
    ],
  },
  {
    type: 'drama',
    category: '古风权谋',
    title: '尚书府的小账房',
    author: '平台精选',
    intro:
      '尚书府新来的小账房，一人一算盘，三日查出假账十万两。她以为是在查账，其实是在查人——' +
      '古风权谋短剧，共 8 集，权谋与情义并重。',
    prompt_text: '古风权谋短剧：尚书府小账房查假账牵出旧案，机锋对话与朝堂暗涌，冷色调夜色与烛火',
    aspect_ratio: '9:16',
    sort_order: 90,
    episodes: [
      { title: '第 1 集 一册旧账', desc: '账房发现三年前的账簿对不上', duration: 95 },
      { title: '第 2 集 算珠声', desc: '深夜的算盘声引来了不速之客', duration: 90 },
      { title: '第 3 集 假账十万两', desc: '她把结论摊在桌面上', duration: 92 },
      { title: '第 4 集 查的是人', desc: '查到的不只是账，还有人', duration: 94 },
    ],
  },
  {
    type: 'drama',
    category: '悬疑',
    title: '第七通电话',
    author: '平台精选',
    intro:
      '凌晨三点，手机响了六次，每次接通都只有雨声。第七次，对方终于说话了——说的是她自己的名字。' +
      '悬疑短剧，共 5 集，每集结尾留一个反转钩子。',
    prompt_text: '悬疑短剧：深夜接到陌生来电，六次无声第七次说出自己名字，潮湿街道与压迫感特写',
    aspect_ratio: '9:16',
    sort_order: 80,
    episodes: [
      { title: '第 1 集 六通无声来电', desc: '凌晨三点的雨声', duration: 85 },
      { title: '第 2 集 她自己的名字', desc: '第七通电话开口了', duration: 88 },
      { title: '第 3 集 楼下有人', desc: '门铃与脚步声同时响起', duration: 90 },
    ],
  },
  {
    type: 'drama',
    category: '青春校园',
    title: '阁楼里的一朵白云',
    author: '平台精选',
    intro:
      '高三那年，她在阁楼写作业，窗外的云走得很慢。很旧的、很近的故事，关于一声没说出口的再见。' +
      '青春校园短剧，共 6 集，干净克制的镜头语言。',
    prompt_text: '青春校园短剧：高三少女在阁楼写作业的夏天，克制的暗恋与告别，自然光暖调',
    aspect_ratio: '9:16',
    sort_order: 70,
    episodes: [
      { title: '第 1 集 阁楼写作业', desc: '夏日的风扇与蝉鸣', duration: 90 },
      { title: '第 2 集 厨房对话', desc: '母亲问起她的志愿', duration: 88 },
      { title: '第 3 集 那年的云', desc: '窗外的云走得很慢', duration: 90 },
    ],
  },
  // ===== 第二批：让每个分类至少 2 条，避免筛选后只剩一张卡 =====
  {
    type: 'image',
    category: '人像写真',
    title: '90 年代港风人像',
    prompt_text:
      '一张 90 年代港风人像：暖黄路灯打在侧脸，浓眉红唇，皮夹克，背景是夜晚街边霓虹与旧招牌，胶片颗粒与轻微色偏，手持特写，眼神坚定看向镜头',
    aspect_ratio: '3:4',
    sort_order: 60,
  },
  {
    type: 'image',
    category: '创意海报',
    title: '新中式节气海报',
    prompt_text:
      '一张新中式节气海报：宣纸质感背景，中央一枝折枝花与淡淡水墨晕染，右侧竖排留白用于书法标题，配色克制冷淡，印章点缀，文人雅致',
    aspect_ratio: '3:4',
    sort_order: 55,
  },
  {
    type: 'image',
    category: '电商主图',
    title: '食品包装主图',
    prompt_text:
      '食品包装电商主图：产品正面摆放于木质桌面，散落原料点缀，顶部柔和窗光，浅景深，色彩饱满食欲感强，右上角留出促销贴纸位，纯色背景便于抠图',
    aspect_ratio: '1:1',
    sort_order: 50,
  },
  {
    type: 'image',
    category: '国风插画',
    title: '敦煌飞天插画',
    prompt_text:
      '一幅敦煌飞天风格插画：飘带飞舞的飞天人物，矿蓝与土红配色，壁画斑驳质感与金色描边，背景是祥云与窟顶纹样，工笔细节丰富，庄重华美',
    aspect_ratio: '3:4',
    sort_order: 45,
  },
  {
    type: 'video',
    category: '运镜转场',
    title: '手持跟拍转场',
    prompt_text:
      '手持跟拍人物穿过走廊，镜头随脚步轻微晃动，到门口瞬间甩镜转场到室内近景，动作连贯自然，真实纪录感，轻微呼吸感抖动',
    aspect_ratio: '16:9',
    duration: 5,
    sort_order: 60,
  },
  {
    type: 'video',
    category: '产品展示',
    title: '液体慢动作特写',
    prompt_text:
      '液体倒入透明容器的超慢动作特写，飞溅的水花与气泡细节清晰，背逆光勾勒轮廓，纯深色背景，镜头固定微微仰角，质感通透高级',
    aspect_ratio: '1:1',
    duration: 5,
    sort_order: 55,
  },
  {
    type: 'video',
    category: '氛围空镜',
    title: '清晨窗边光斑',
    prompt_text:
      '清晨窗边空镜：薄纱窗帘被微风轻拂，阳光在地板上形成流动光斑，灰尘颗粒在光束中漂浮，镜头极慢横移，暖调柔光，安静治愈',
    aspect_ratio: '16:9',
    duration: 5,
    sort_order: 50,
  },
  {
    type: 'video',
    category: '品牌短片',
    title: '团队协作纪实',
    prompt_text:
      '团队协作纪实片段：会议室白板前的手势讨论、键盘敲击特写、击掌与笑声的自然抓拍，手持镜头与浅景深交替，暖色室内光，真实有活力',
    aspect_ratio: '16:9',
    duration: 10,
    sort_order: 45,
  },
  {
    type: 'short_video',
    category: 'shop_visit',
    title: '深夜食堂探店 30 秒',
    prompt_text:
      '一条 30 秒深夜食堂探店：夜色门头灯箱特写起，推门进入暖光小店，快切热气腾腾的招牌菜出锅与食客满足表情，老板一句招呼作为同期声，结尾落店铺地址与营业时间，暖色调、节奏轻快',
    aspect_ratio: '9:16',
    duration: 30,
    sort_order: 25,
  },
  {
    type: 'short_video',
    category: 'product_seed',
    title: '数码配件种草 45 秒',
    prompt_text:
      '一条 45 秒数码配件种草：桌面凌乱痛点开场，产品开箱特写展示质感，三个使用场景快切（办公/出行/居家），细节特写与手感描述，结尾一句购买引导，专业理性的语气',
    aspect_ratio: '9:16',
    duration: 45,
    sort_order: 24,
  },
  {
    type: 'short_video',
    category: 'brand_promo',
    title: '企业形象片 90 秒',
    prompt_text:
      '一条 90 秒企业形象片：公司大楼与城市天际线开场空镜，中段工厂/研发/服务一线的真实工作片段交叉剪辑，穿插两位员工简短证言，结尾品牌 logo 与一句主张，大气稳重，配乐渐强',
    aspect_ratio: '16:9',
    duration: 90,
    sort_order: 23,
  },
  {
    type: 'short_video',
    category: 'education',
    title: '职场技能科普 60 秒',
    prompt_text:
      '一条 60 秒职场技能科普：开头抛出常见错误做法制造反差，中段分三步演示正确流程（每步配文字卡片与手部特写），结尾一句口诀总结，讲解清晰有条理，桌面俯拍与正面口播交替',
    aspect_ratio: '9:16',
    duration: 60,
    sort_order: 22,
  },
  {
    type: 'short_video',
    category: 'campus',
    title: '毕业季纪实 45 秒',
    prompt_text:
      '一条 45 秒毕业季纪实：清晨宿舍走廊的空镜起，同学们整理行李与合影的抓拍，操场抛帽子的慢动作，最后是空荡教室与黑板留言特写，环境声为主，情绪克制温暖',
    aspect_ratio: '9:16',
    duration: 45,
    sort_order: 21,
  },
  {
    type: 'short_video',
    category: 'recruit',
    title: '实习生招募 30 秒',
    prompt_text:
      '一条 30 秒实习生招募短片：办公区环境快闪，导师带教的近景与实习生面对镜头一句真实感受，福利与成长路径用文字卡片点出，结尾投递渠道，轻快有朝气',
    aspect_ratio: '9:16',
    duration: 30,
    sort_order: 20,
  },
  {
    type: 'short_video',
    category: 'event',
    title: '开业活动快剪 45 秒',
    prompt_text:
      '一条 45 秒开业活动快剪：剪彩瞬间与人群欢呼的开场高光，快切店内环境、产品陈列、顾客笑脸与互动游戏细节，节奏卡点剪辑，结尾门店招牌与优惠信息定格',
    aspect_ratio: '9:16',
    duration: 45,
    sort_order: 19,
  },
  {
    type: 'short_video',
    category: 'talking_head',
    title: '经验分享口播 45 秒',
    prompt_text:
      '一条 45 秒经验分享口播：半身固定机位，开头一句反常识断言吸引注意，随后讲三点经验，每点配关键词字幕与简单示意图，语速自然有停顿，结尾一句行动号召，书房浅景深背景',
    aspect_ratio: '9:16',
    duration: 45,
    sort_order: 18,
  },
  {
    type: 'drama',
    category: '都市情感',
    title: '加班到凌晨的她',
    author: '平台精选',
    intro:
      '凌晨一点的写字楼只剩她这一层亮着灯。电梯里遇到同样加班的他，两个人一句话没说，却都按下了同一个楼层。都市情感短剧，共 5 集。',
    prompt_text: '都市情感短剧：深夜写字楼的偶遇与加班日常，克制的暧昧与默契，冷白灯光与城市夜景',
    aspect_ratio: '9:16',
    sort_order: 60,
    episodes: [
      { title: '第 1 集 最后一盏灯', desc: '凌晨一点的办公室', duration: 90 },
      { title: '第 2 集 同一个楼层', desc: '电梯里的沉默', duration: 88 },
      { title: '第 3 集 便利店的关东煮', desc: '第一次说话', duration: 92 },
    ],
  },
  {
    type: 'drama',
    category: '悬疑',
    title: '隔壁的声音',
    author: '平台精选',
    intro:
      '搬进新家第一晚，她听见隔壁传来与自己一模一样的说话声。第二天她敲开隔壁的门，屋里空无一人，只有一台还在录音的机器。悬疑短剧，共 6 集。',
    prompt_text: '悬疑短剧：新居隔壁传来自己的声音，录音机与空房间的诡异线索，冷调走廊与手持镜头',
    aspect_ratio: '9:16',
    sort_order: 55,
    episodes: [
      { title: '第 1 集 第一晚', desc: '墙那边有人说话', duration: 88 },
      { title: '第 2 集 空房间', desc: '录音机还在转', duration: 90 },
      { title: '第 3 集 第二段录音', desc: '说的是明天的对话', duration: 92 },
    ],
  },
];

function insertOne(t, userId) {
  const exists = db
    .prepare('SELECT id FROM templates WHERE type = ? AND title = ? AND deleted_at IS NULL')
    .get(t.type, t.title);
  if (exists) return { skipped: true, id: exists.id, title: t.title };
  const info = db
    .prepare(
      `INSERT INTO templates (type, category, title, prompt_text, prompt_images, prompt_videos, prompt_audios,
         display_image, display_video, effect_images, effect_videos, duration, aspect_ratio, sort_order,
         author, intro, episodes_json, user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      t.type,
      t.category || '',
      t.title,
      t.prompt_text || '',
      J([]),
      J([]),
      J([]),
      '',
      '',
      J([]),
      J([]),
      Number(t.duration) || 5,
      t.aspect_ratio || '',
      Number(t.sort_order) || 0,
      t.author || '',
      t.intro || '',
      J(t.episodes || []),
      userId,
      now,
      now
    );
  return { skipped: false, id: info.lastInsertRowid, title: t.title };
}

const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' AND deleted_at IS NULL ORDER BY id ASC LIMIT 1").get();
const uid = admin ? admin.id : 1;
let added = 0;
let skipped = 0;
for (const t of TEMPLATES) {
  const r = insertOne(t, uid);
  if (r.skipped) skipped += 1;
  else added += 1;
  console.log((r.skipped ? '[skip]' : '[add ]') + ' ' + t.type.padEnd(12) + ' ' + r.title);
}
console.log(`\n完成：新增 ${added} 条，跳过 ${skipped} 条（已存在）｜用户 id=${uid}`);
const summary = db.prepare('SELECT type, COUNT(*) AS n FROM templates WHERE deleted_at IS NULL GROUP BY type').all();
console.log('当前模板总数：', summary.map((s) => s.type + '=' + s.n).join(' | '));
db.close();
