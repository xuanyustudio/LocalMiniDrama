'use strict';

/**
 * 采集 RunningHub Canvas 社区「创意短片」模板 → 下载成片/封面 → 写入 templates（type='short_video'）。
 *
 * 用法（在 backend-node 目录）：
 *   $env:RUNOW_TOKEN='eyJ...'; node scripts/import-canvas-templates.js --ids=2059080616894697473
 *   node scripts/import-canvas-templates.js --ids=id1,id2,id3 --max-total-mb=500
 *
 * 参数：
 *   --ids=a,b,c         compositionId 列表（必填）
 *   --max-total-mb=500  单个作品预估体积上限（MB），超出直接剔除
 *   --dry-run           只看信息不下载
 *
 * 数据来源：POST https://www.runninghub.cn/canvas/community/composition/detail
 * 能拿到：名称、描述、成片 mp4、封面、分类（如「口播探店」）、时长、作者、播放/克隆数。
 * 拿不到：工作流提示词（接口只给成片与工程 mp4，无脚本内容），所以 prompt_text 用作品描述。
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
const IDS = String(argOf('ids', '')).split(',').map((s) => s.trim()).filter(Boolean);
const MAX_TOTAL_MB = Number(argOf('max-total-mb', 500)) || 500;
const TOKEN = String(argOf('token', '') || process.env.RUNOW_TOKEN || '').trim();

if (!TOKEN) {
  console.error('✗ 需要 --token=<Bearer> 或环境变量 RUNOW_TOKEN');
  process.exit(1);
}
if (!IDS.length) {
  console.error('✗ 需要 --ids=<compositionId>[,<compositionId>]');
  process.exit(1);
}

const backendRoot = path.join(__dirname, '..');
const storageRoot = path.join(backendRoot, 'data', 'storage');
const relDir = 'library/shortvideo';
const absDir = path.join(storageRoot, relDir);
fs.mkdirSync(absDir, { recursive: true });

const H = {
  accept: 'application/json, text/plain, */*',
  'content-type': 'application/json',
  authorization: 'Bearer ' + TOKEN,
  cookie: 'Rh-Accesstoken=' + TOKEN + '; Rh-Identify=49f9ab8cfe10b7a2141b8fb45d8aedc1; userId=2047266200341454849',
  origin: 'https://rhtv.runninghub.cn',
  referer: 'https://rhtv.runninghub.cn/',
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/158.0.0.0 Safari/537.36',
  'user-language': 'zh_CN',
  'x-rh-lang': 'zh',
};

/** 调用方显式给的题材名 → 本项目 style_preset 枚举 */
function categoryToPreset(cat) {
  const c = String(cat || '').trim();
  if (!c) return '';
  if (/电视广告|广告|TVC/i.test(c)) return 'tv_ad';
  if (/动画|动漫|二次元/.test(c)) return 'anime';
  if (/奇思|脑洞|超现实|创意/.test(c)) return 'imagination';
  if (/音乐|MV|歌曲/i.test(c)) return 'music_mv';
  if (/探店|美食/.test(c)) return 'shop_visit';
  if (/口播|讲解/.test(c)) return 'oral';
  if (/种草|产品/.test(c)) return 'product_seed';
  if (/教育|科普/.test(c)) return 'education';
  if (/校园/.test(c)) return 'campus';
  if (/招聘/.test(c)) return 'recruit';
  if (/活动/.test(c)) return 'event';
  if (/品牌|宣传/.test(c)) return 'promo';
  return '';
}

/** 原站分类/标题 → 本项目 style_preset 枚举（前端 shortVideoKinds） */
function mapPreset(t) {
  const s = `${t.name || ''} ${t.description || ''} ${t.categoryName || ''}`;
  if (/动画|动漫|二次元|赛博|机甲/.test(s)) return 'anime';
  if (/MV|音乐|歌曲|卡点|舞蹈/.test(s)) return 'music_mv';
  if (/超现实|脑洞|奇思|魔法|科幻|奇幻/.test(s)) return 'imagination';
  if (/探店|美食|餐厅|试吃|咖啡|奶茶|火锅|吃/.test(s)) return 'shop_visit';
  if (/种草|好物|推荐|产品|开箱|试用/.test(s)) return 'product_seed';
  if (/招聘|招募|实习|招聘会/.test(s)) return 'recruit';
  if (/校园|毕业|学生|青春/.test(s)) return 'campus';
  if (/科普|知识|教育|教程|干货|教学/.test(s)) return 'education';
  if (/活动|开业|婚礼|快剪|现场/.test(s)) return 'event';
  if (/口播|讲解|分享|访谈|讲述/.test(s)) return 'oral';
  return 'tv_ad';
}

function headSize(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(0);
    let req;
    try {
      req = https.request(url, { method: 'HEAD', headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://rhtv.runninghub.cn/' } }, (res) => {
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
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://rhtv.runninghub.cn/' } }, (res) => {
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

async function fetchDetail(id) {
  const r = await fetch('https://www.runninghub.cn/canvas/community/composition/detail', {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ compositionId: id }),
  });
  const j = await r.json().catch(() => null);
  if (!j || j.code !== 0 || !j.data) {
    console.log('  ! 接口失败', id, j?.code, j?.msg);
    return null;
  }
  return j.data;
}

const dbPath = process.env.DB_PATH || path.join(backendRoot, 'data', 'drama_generator.db');
const db = new D(dbPath);
const now = new Date().toISOString();
const findSql = db.prepare("SELECT id FROM templates WHERE type='short_video' AND title = ? AND deleted_at IS NULL LIMIT 1");
const insertSql = db.prepare(
  `INSERT INTO templates (type, category, title, prompt_text, prompt_images, display_image, display_video,
     effect_images, effect_videos, duration, aspect_ratio, sort_order, author, intro, user_id, created_at, updated_at)
   VALUES ('short_video', ?, ?, ?, '[]', ?, ?, ?, ?, ?, '9:16', ?, ?, ?, NULL, ?, ?)`
);
const updateSql = db.prepare(
  `UPDATE templates SET category = ?, prompt_text = ?, display_image = ?, display_video = ?, effect_images = ?,
     effect_videos = ?, duration = ?, sort_order = ?, author = ?, intro = ?, updated_at = ?
   WHERE id = ?`
);

(async () => {
  let ok = 0;
  const skipped = [];
  for (let i = 0; i < IDS.length; i++) {
    // 支持 "compositionId:题材"，题材优先于自动推断
    const [id, catArg] = IDS[i].split(':');
    console.log(`\n[${i + 1}/${IDS.length}] compositionId=${id}${catArg ? ' | 题材=' + catArg : ''}`);
    const d = await fetchDetail(id);
    if (!d) continue;

    const title = String(d.name || '').trim() || `创意短片 ${id}`;
    const preset = categoryToPreset(catArg) || mapPreset(d);
    const duration = Number(d.compositionDuration) || 30;
    console.log(`   ${title} | ${d.categoryName || '-'} → ${preset} | ${duration}s | 作者 ${d.authorName || '-'}`);

    if (DRY) {
      console.log('     [dry] 视频:', String(d.playbackUrl || '').slice(0, 70));
      continue;
    }

    // 体积预检
    let estBytes = 0;
    estBytes += await headSize(d.playbackUrl);
    estBytes += await headSize(d.thumbnail || d.staticThumbnail);
    const estMb = Math.round(estBytes / 1024 / 1024);
    if (estMb > MAX_TOTAL_MB) {
      console.log(`   ⚠ 预估 ${estMb} MB > 上限 ${MAX_TOTAL_MB} MB → 已剔除`);
      skipped.push({ title, id, estMb });
      continue;
    }

    const videoAbs = path.join(absDir, `canvas_${id}.mp4`);
    const coverAbs = path.join(absDir, `canvas_${id}.jpg`);
    const vOk = await download(d.playbackUrl, videoAbs);
    const cOk = await download(d.thumbnail || d.staticThumbnail, coverAbs);
    const videoUrl = vOk ? '/static/' + relDir + `/canvas_${id}.mp4` : '';
    const coverUrl = cOk ? '/static/' + relDir + `/canvas_${id}.jpg` : '';
    console.log(`   视频: ${vOk ? '✓ ' + (fs.statSync(videoAbs).size / 1024 / 1024).toFixed(1) + 'MB' : '✗'} | 封面: ${cOk ? '✓' : '✗'}`);
    if (!vOk && !cOk) continue;

    const desc = String(d.description || '').trim();
    const vals = [
      preset,
      desc || title,
      coverUrl,
      videoUrl,
      JSON.stringify(cOk ? [coverUrl] : []),
      JSON.stringify(vOk ? [videoUrl] : []),
      duration,
      100 - i,
      String(d.authorName || 'RH Canvas 社区'),
      desc,
    ];
    const exist = findSql.get(title);
    if (exist) {
      updateSql.run(...vals, now, exist.id);
      console.log('   → 已更新模板 #' + exist.id);
    } else {
      insertSql.run(vals[0], title, ...vals.slice(1), now, now);
      console.log('   → 已新增模板');
    }
    ok += 1;
  }

  console.log(`\n=== 完成：成功 ${ok} / ${IDS.length} 条 ===`);
  if (skipped.length) {
    console.log(`已剔除（超过 ${MAX_TOTAL_MB} MB）：${skipped.length} 条`);
    for (const s of skipped) console.log(`   ✗ ${s.title} (${s.id}) 预估 ${s.estMb} MB`);
  }
  const n = db.prepare("SELECT COUNT(*) n FROM templates WHERE type='short_video' AND deleted_at IS NULL").get().n;
  console.log('当前创意短片模板数:', n);
  db.close();
})();
