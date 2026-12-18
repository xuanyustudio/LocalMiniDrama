'use strict';

/**
 * 采集 Runow / RunningHub 灵感模板（图片 + 视频按标签），输出标准 JSON 供 import-runow-templates.js 导入。
 *
 * 用法（在 backend-node 目录，先设置 token）：
 *   PowerShell: $env:RUNOW_TOKEN='eyJ...'; node scripts/fetch-runow-templates.js --out=runow-all.json
 *   bash:       RUNOW_TOKEN='eyJ...' node scripts/fetch-runow-templates.js --out=runow-all.json
 *
 * 参数：
 *   --image=10        图片模板条数（categoryId=IMAGE）
 *   --video-per-tag=5 每个标签的视频条数
 *   --out=FILE        输出 JSON 路径
 *
 * 采集内容：标题、封面、预览视频、完整提示词（promptAi）、参考图。
 * 分类使用原站标签名（商业广告/人像摄影/动作舞蹈/趣味玩法），图片统一「灵感图」。
 */
const fs = require('fs');

const args = process.argv.slice(2);
const argOf = (k, d) => {
  const hit = args.find((a) => a.startsWith('--' + k + '='));
  return hit ? hit.split('=').slice(1).join('=') : d;
};

const TOKEN = String(process.env.RUNOW_TOKEN || '').trim();
if (!TOKEN) {
  console.error('✗ 需要环境变量 RUNOW_TOKEN（浏览器 F12 里 authorization: Bearer 后面那串）');
  process.exit(1);
}
const IMAGE_COUNT = Number(argOf('image', 10)) || 10;
const VIDEO_PER_TAG = Number(argOf('video-per-tag', 5)) || 5;
const OUT = argOf('out', 'runow-all.json');

// 原站标签（顺序即优先级：具体分类优先于「热门精选」，避免全被归到精选）
const TAGS = [
  { tagId: '2067074743405920258', name: '商业广告' },
  { tagId: '2067074715530575873', name: '人像摄影' },
  { tagId: '2067074773135147009', name: '动作舞蹈' },
  { tagId: '2067074917305958401', name: '趣味玩法' },
  { tagId: '2066402971090190338', name: '热门精选' },
];

const BASE = 'https://www.runninghub.cn/qc-service';
const H = {
  accept: 'application/json, text/plain, */*',
  'content-type': 'application/json',
  authorization: 'Bearer ' + TOKEN,
  cookie: 'Rh-Accesstoken=' + TOKEN,
  origin: 'https://www.runninghub.cn',
  referer: 'https://www.runninghub.cn/explore?tab=inspiration',
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/158.0.0.0 Safari/537.36',
  'x-rh-lang': 'zh',
};

async function post(path, body) {
  const r = await fetch(BASE + path, { method: 'POST', headers: H, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!j || j.code !== 0) {
    console.log('  ! 接口返回异常', path, j?.code, j?.msg);
    return null;
  }
  return j.data;
}

function pickList(data) {
  if (Array.isArray(data)) return data;
  return (data && data.records) || [];
}

(async () => {
  const out = [];
  const seen = new Set();

  // ── 图片模板 ─────────────────────────────
  console.log(`[图片] 取 ${IMAGE_COUNT} 条…`);
  const imgData = await post('/task/quick-creation/inspiration/templates', {
    page: 1,
    size: IMAGE_COUNT,
    categoryId: 'IMAGE',
  });
  for (const rec of pickList(imgData)) {
    const tid = String(rec.templateId || '');
    if (!tid || seen.has(tid)) continue;
    seen.add(tid);
    out.push({
      templateId: tid,
      type: 'image',
      category: '灵感图',
      title: rec.nameCn || '',
      description: rec.description || '',
      coverUrl: rec.coverUrl || '',
      videoUrl: '',
      prompt: '',
      refImages: [],
    });
  }
  console.log('  图片条数:', out.filter((x) => x.type === 'image').length);

  // ── 视频模板：按标签 ─────────────────────
  for (const tag of TAGS) {
    console.log(`[视频/${tag.name}] 取 ${VIDEO_PER_TAG} 条…`);
    const data = await post('/task/quick-creation/inspiration/templates', {
      page: 1,
      size: VIDEO_PER_TAG,
      categoryId: 'VIDEO',
      tagId: tag.tagId,
    });
    let added = 0;
    for (const rec of pickList(data)) {
      const tid = String(rec.templateId || '');
      if (!tid || seen.has(tid)) continue;
      seen.add(tid);
      out.push({
        templateId: tid,
        type: 'video',
        category: tag.name,
        title: rec.nameCn || '',
        description: rec.description || '',
        coverUrl: rec.coverUrl || '',
        videoUrl: rec.videoUrl || '',
        prompt: '',
        refImages: [],
      });
      added += 1;
    }
    console.log(`  新增 ${added} 条`);
  }

  // ── 逐条取详情（提示词 + 参考图）────────
  console.log(`\n抓详情（共 ${out.length} 条）…`);
  for (let i = 0; i < out.length; i++) {
    const t = out[i];
    const d = await post('/task/quick-creation/inspiration/template/detail', { templateId: t.templateId });
    const snap = (d && d.snapshot) || {};
    const preset = snap.presetParams || {};
    // 视频模板用 promptAi（导演稿），图片模板用 prompt
    t.prompt = preset.promptAi || preset.prompt || '';
    t.refImages = Array.isArray(preset.imageUrls) ? preset.imageUrls : [];
    if (d && d.nameCn && !t.title) t.title = d.nameCn;
    const refs = t.refImages.length;
    console.log(`  ${i + 1}/${out.length} ${t.title} | 提示词 ${t.prompt.length} 字 | 参考图 ${refs} | ${t.type}`);
  }

  fs.writeFileSync(OUT, JSON.stringify(out, null, 2), 'utf8');
  const imgN = out.filter((x) => x.type === 'image').length;
  const vidN = out.filter((x) => x.type === 'video').length;
  console.log(`\n=== 采集完成：图片 ${imgN} 条，视频 ${vidN} 条，共 ${out.length} 条 ===`);
  console.log('输出:', OUT);
  console.log('分类分布:', out.reduce((m, x) => ((m[x.category] = (m[x.category] || 0) + 1), m), {}));
})();
