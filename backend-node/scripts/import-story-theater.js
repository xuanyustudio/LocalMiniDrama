'use strict';

/**
 * 采集 Runow 剧场短剧作品 → 下载封面/分集视频 → 写入 templates（type='drama'）。
 *
 * 用法（在 backend-node 目录）：
 *   PowerShell: $env:STORY_TOKEN='eyJ...'; node scripts/import-story-theater.js --ids=2133116206661971969
 *   bash:       STORY_TOKEN='eyJ...' node scripts/import-story-theater.js --ids=id1,id2,id3
 *
 * 参数：
 *   --ids=a,b,c      作品 ID（页面 /ai-comic/theater/<workId> 里的那串数字），必填
 *   --category=都市情感  统一分类（不传则用「剧场精选」）
 *   --skip-media     只写数据库、不下载视频（快速测试）
 *   --dry-run        只看会做什么
 *
 * 说明：该接口不返回剧本/分镜（canViewCreationProcess=false 时），
 *      所以模板里 storyboard/剧本 留空，只保留标题、简介、封面、分集视频。
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const D = require('better-sqlite3');

const args = process.argv.slice(2);
const argOf = (k, d) => {
  const hit = args.find((a) => a.startsWith('--' + k + '='));
  return hit ? hit.split('=').slice(1).join('=') : d;
};
const DRY = args.includes('--dry-run');
const SKIP_MEDIA = args.includes('--skip-media');
const IDS = String(argOf('ids', '')).split(',').map((s) => s.trim()).filter(Boolean);
const CATEGORY = String(argOf('category', '剧场精选')).trim();
const AUTHOR = String(argOf('author', 'Runow 剧场')).trim();
const TOKEN = String(argOf('token', '') || process.env.STORY_TOKEN || '').trim();
// 体积上限（MB）：预估超过该值直接剔除，不下载。默认 2048 MB（2GB）
const MAX_TOTAL_MB = Number(argOf('max-total-mb', 2048)) || 2048;

if (!TOKEN) {
  console.error('✗ 需要 --token=< Bearer> 或环境变量 STORY_TOKEN');
  process.exit(1);
}
if (!IDS.length) {
  console.error('✗ 需要 --ids=<workId>[:分类][,<workId>[:分类]]');
  process.exit(1);
}

const backendRoot = path.join(__dirname, '..');
const storageRoot = path.join(backendRoot, 'data', 'storage');
const relDir = 'library/drama';
const absDir = path.join(storageRoot, relDir);
fs.mkdirSync(absDir, { recursive: true });

const H = {
  accept: 'application/json, text/plain, */*',
  'content-type': 'application/json',
  authorization: 'Bearer ' + TOKEN,
  cookie: 'Rh-Accesstoken=' + TOKEN,
  origin: 'https://story.runninghub.cn',
  referer: 'https://story.runninghub.cn/ai-comic/theater',
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/158.0.0.0 Safari/537.36',
  'user-language': 'zh_CN',
};

/** HEAD 拿文件体积（拿不到按 0 处理，避免误判） */
function headSize(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(0);
    let req;
    try {
      req = https.request(url, { method: 'HEAD', headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://story.runninghub.cn/' } }, (res) => {
        const len = parseInt(res.headers['content-length'] || '0', 10) || 0;
        res.resume();
        resolve(len);
      });
    } catch (_) {
      return resolve(0);
    }
    req.on('error', () => resolve(0));
    req.setTimeout(25000, () => {
      req.destroy();
      resolve(0);
    });
    req.end();
  });
}

function download(url, dest) {
  return new Promise((resolve) => {
    if (!url) return resolve(false);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 10240) return resolve(true);
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://story.runninghub.cn/' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return download(res.headers.location, dest).then(resolve);
      }
      if (res.statusCode !== 200) {
        res.resume();
        console.log('    ✗', res.statusCode, url.slice(0, 70));
        return resolve(false);
      }
      const tmp = dest + '.part';
      const ws = fs.createWriteStream(tmp);
      res.pipe(ws);
      ws.on('finish', () => ws.close(() => {
        fs.renameSync(tmp, dest);
        resolve(true);
      }));
      ws.on('error', () => resolve(false));
    });
    req.on('error', (e) => {
      console.log('    ✗ 网络', e.message);
      resolve(false);
    });
    req.setTimeout(300000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function fetchWork(workId) {
  const r = await fetch('https://story.runninghub.cn/aivideo/theater/works/detail', {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ workId, contentLanguage: 'zh', fromShare: true }),
  });
  const j = await r.json().catch(() => null);
  if (!j || j.code !== 0 || !j.data) {
    console.log('  ! 接口失败', workId, j?.code, j?.msg);
    return null;
  }
  return j.data;
}

const dbPath = process.env.DB_PATH || path.join(backendRoot, 'data', 'drama_generator.db');
const db = new D(dbPath);
const now = new Date().toISOString();
const findSql = db.prepare("SELECT id FROM templates WHERE type='drama' AND title = ? AND deleted_at IS NULL LIMIT 1");
const insertSql = db.prepare(
  `INSERT INTO templates (type, category, title, prompt_text, prompt_images, display_image, display_video,
     effect_images, effect_videos, duration, aspect_ratio, sort_order, author, intro, episodes_json,
     user_id, created_at, updated_at)
   VALUES ('drama', ?, ?, ?, ?, ?, '', ?, ?, ?, '9:16', ?, ?, ?, ?, NULL, ?, ?)`
);
const updateSql = db.prepare(
  `UPDATE templates SET category = ?, prompt_text = ?, prompt_images = ?, display_image = ?, effect_images = ?,
     effect_videos = ?, duration = ?, sort_order = ?, author = ?, intro = ?, episodes_json = ?, updated_at = ?
   WHERE id = ?`
);

(async () => {
  let ok = 0;
  const skipped = [];
  for (let i = 0; i < IDS.length; i++) {
    // 支持 "workId:分类"，逐部指定分类
    const [workId, catArg] = IDS[i].split(':');
    const categoryForWork = String(catArg || CATEGORY).trim();
    console.log(`\n[${i + 1}/${IDS.length}] workId=${workId} | 分类=${categoryForWork}`);
    const w = await fetchWork(workId);
    if (!w) continue;

    const title = String(w.title || '').trim() || `短剧 ${workId}`;
    const eps = Array.isArray(w.episodes) ? w.episodes : [];
    const totalSec = Math.round((Number(w.durationMs) || 0) / 1000);
    console.log(`   ${title} | 作者 ${w.authorName || '-'} | ${eps.length} 集 | 总时长 ${totalSec}s`);

    if (DRY) {
      for (const e of eps) console.log(`     [dry] EP${e.episodeNo} ${e.title}`);
      continue;
    }

    // ── 体积预检：超过上限直接剔除（不下载）─────────────────
    if (!SKIP_MEDIA) {
      let estBytes = 0;
      for (const e of eps) estBytes += await headSize(e.videoUrl);
      estBytes += await headSize(w.coverUrl);
      const estMb = Math.round(estBytes / 1024 / 1024);
      if (estMb > MAX_TOTAL_MB) {
        console.log(`   ⚠ 预估 ${estMb} MB > 上限 ${MAX_TOTAL_MB} MB → 已剔除（不下载）`);
        skipped.push({ title, workId, estMb });
        continue;
      }
      console.log(`   预估体积 ${estMb} MB（上限 ${MAX_TOTAL_MB} MB）`);
    }

    // 封面
    let coverUrl = '';
    if (!SKIP_MEDIA) {
      const coverAbs = path.join(absDir, `story_${workId}_cover.jpg`);
      const cOk = await download(w.coverUrl, coverAbs);
      if (cOk) coverUrl = '/static/' + relDir + `/story_${workId}_cover.jpg`;
      console.log('   封面:', cOk ? '✓' : '✗');
    }

    // 分集视频
    const episodes = [];
    for (const e of eps) {
      const no = Number(e.episodeNo) || episodes.length + 1;
      let videoRel = '';
      if (!SKIP_MEDIA && e.videoUrl) {
        const abs = path.join(absDir, `story_${workId}_ep${no}.mp4`);
        const vOk = await download(e.videoUrl, abs);
        if (vOk) videoRel = '/static/' + relDir + `/story_${workId}_ep${no}.mp4`;
        const sizeMb = vOk ? (fs.statSync(abs).size / 1024 / 1024).toFixed(1) + 'MB' : '-';
        console.log(`   EP${no} ${e.title || ''} → 视频 ${vOk ? '✓ ' + sizeMb : '✗'}`);
      }
      let epCover = '';
      if (!SKIP_MEDIA && e.coverUrl) {
        const absC = path.join(absDir, `story_${workId}_ep${no}.jpg`);
        if (await download(e.coverUrl, absC)) epCover = '/static/' + relDir + `/story_${workId}_ep${no}.jpg`;
      }
      episodes.push({
        title: String(e.title || `第${no}集`),
        desc: String(e.description || ''),
        duration: Math.round((Number(e.durationMs) || 0) / 1000),
        video_url: videoRel,
        cover_url: epCover,
      });
    }

    // 顺序必须与 UPDATE 的 SET 列表一致（category → episodes_json），title 单独作为插入参数
    const vals = [
      categoryForWork,                            // category
      String(w.description || ''),                // prompt_text = 作品简介（制作同款时作为故事梗概）
      '[]',                                       // prompt_images
      coverUrl,                                   // display_image
      JSON.stringify(coverUrl ? [coverUrl] : []), // effect_images
      '[]',                                       // effect_videos（短剧走 episodes_json，不重复存）
      totalSec || 0,                              // duration
      300 - i,                                    // sort_order
      String(w.authorName || AUTHOR),             // author
      String(w.description || ''),                // intro
      JSON.stringify(episodes),                   // episodes_json
    ];
    const exist = findSql.get(title);
    if (exist) {
      updateSql.run(...vals, now, exist.id);
      console.log('   → 已更新模板 #' + exist.id);
    } else {
      // INSERT 列比 UPDATE 多 type/title/user_id/created_at
      insertSql.run(vals[0], title, ...vals.slice(1), now, now);
      console.log('   → 已新增模板');
    }
    ok += 1;
  }

  console.log(`\n=== 完成：成功 ${ok} / ${IDS.length} 条 ===`);
  if (skipped.length) {
    console.log(`已剔除（超过 ${MAX_TOTAL_MB} MB）：${skipped.length} 条`);
    for (const s of skipped) console.log(`   ✗ ${s.title} (${s.workId}) 预估 ${s.estMb} MB`);
  }
  const n = db.prepare("SELECT COUNT(*) n FROM templates WHERE type='drama' AND deleted_at IS NULL").get().n;
  console.log('当前短剧模板数:', n);
  db.close();
})();
