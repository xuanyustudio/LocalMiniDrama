'use strict';

/**
 * 导入外部模板 JSON（含视频/封面地址与提示词）到本平台模板库。
 *
 * 用法（在 backend-node 目录）：
 *   node scripts/import-runow-templates.js --file=/path/runow-10.json
 *   node scripts/import-runow-templates.js --file=... --dry-run      # 只看不写
 *   node scripts/import-runow-templates.js --file=... --category=商业广告
 *
 * JSON 结构（数组）：
 *   [{ templateId, title, prompt, coverUrl, videoUrl, categoryId, description }]
 *
 * 行为：
 *   1. 下载视频 → data/storage/library/templates/runow_<id>.mp4
 *   2. 下载封面 → data/storage/library/templates/runow_<id>.jpg
 *   3. 写入 templates（type=video，按 title 幂等：已存在则更新提示词与媒体）
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const D = require('better-sqlite3');

const args = process.argv.slice(2);
const argOf = (k, def) => {
  const hit = args.find((a) => a.startsWith('--' + k + '='));
  return hit ? hit.split('=').slice(1).join('=') : def;
};
const DRY = args.includes('--dry-run');
const jsonPath = argOf('file', '');
if (!jsonPath || !fs.existsSync(jsonPath)) {
  console.error('✗ 需要 --file=<templates.json>');
  process.exit(1);
}
// 强制分类（传 --category=xxx 时全部归到该分类）；不传则按内容自动判断
const forceCategory = argOf('category', '');
const author = argOf('author', 'Runow 灵感模板');

/**
 * 推断分类：以标题为准（提示词里常有“刹车盘旋转”这类干扰词），标题看不出时才用提示词辅助。
 * 优先级：产品/广告 → 趣味 → 动作 → 人像 → 默认商业广告
 */
function inferCategory(t) {
  const title = String(t.title || '');
  const s = String(t.prompt || '').slice(0, 400);
  if (/产品|商品|广告|TVC|宣传|包装|快递|开箱|家具|电器/.test(title)) return '商业广告';
  if (/飞车|趣味|脑洞|创意玩法|魔法|特效/.test(title)) return '趣味玩法';
  if (/变装|追逐|舞蹈|跳舞|旋转|跑酷|运动/.test(title)) return '动作舞蹈';
  if (/模特|人像|写真|试穿|穿搭|服装|妆造/.test(title)) return '人像摄影';
  if (/飞车|趣味|脑洞/.test(s)) return '趣味玩法';
  if (/变装|追逐|舞蹈/.test(s)) return '动作舞蹈';
  if (/产品|广告|TVC|商品/.test(s)) return '商业广告';
  if (/模特|人像|试穿|穿搭/.test(s)) return '人像摄影';
  return '商业广告';
}
const list = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

const backendRoot = path.join(__dirname, '..');
const storageRoot = path.join(backendRoot, 'data', 'storage');
const relDir = 'library/templates';
const absDir = path.join(storageRoot, relDir);
fs.mkdirSync(absDir, { recursive: true });

function download(url, dest) {
  return new Promise((resolve) => {
    if (!url) return resolve(false);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1024) return resolve(true);
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return download(res.headers.location, dest).then(resolve);
      }
      if (res.statusCode !== 200) {
        res.resume();
        console.log('  ✗ 下载失败', res.statusCode, url.slice(0, 70));
        return resolve(false);
      }
      const tmp = dest + '.part';
      const ws = fs.createWriteStream(tmp);
      res.pipe(ws);
      ws.on('finish', () => {
        ws.close(() => {
          fs.renameSync(tmp, dest);
          resolve(true);
        });
      });
      ws.on('error', () => resolve(false));
    });
    req.on('error', (e) => {
      console.log('  ✗ 网络错误', e.message);
      resolve(false);
    });
    req.setTimeout(120000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

const dbPath = process.env.DB_PATH || path.join(backendRoot, 'data', 'drama_generator.db');
const db = new D(dbPath);
const now = new Date().toISOString();
const findSql = db.prepare('SELECT id FROM templates WHERE type = ? AND title = ? AND deleted_at IS NULL LIMIT 1');
const insertSql = db.prepare(
  `INSERT INTO templates (type, category, title, prompt_text, prompt_images, display_image, display_video,
     effect_images, effect_videos, duration, aspect_ratio, sort_order, author, intro, user_id, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
);
const updateSql = db.prepare(
  `UPDATE templates SET category = ?, prompt_text = ?, prompt_images = ?, display_image = ?, display_video = ?,
     effect_images = ?, effect_videos = ?, duration = ?, aspect_ratio = ?, sort_order = ?, author = ?, intro = ?,
     updated_at = ?
   WHERE id = ?`
);

const SKIP = Number(argOf('skip', 0)) || 0;
const LIMIT = Number(argOf('limit', 0)) || 0;
const WORK = LIMIT > 0 ? list.slice(SKIP, SKIP + LIMIT) : list.slice(SKIP);

(async () => {
  let ok = 0;
  let fail = 0;
  for (let i = 0; i < WORK.length; i++) {
    const t = WORK[i];
    const id = String(t.templateId || i + 1);
    const isImage = t.type === 'image';
    const typeLabel = isImage ? '图片' : '视频';
    const title = String(t.title || '').trim() || `${typeLabel}模板 ${i + 1}`;
    console.log(`\n[${SKIP + i + 1}/${list.length}] ${title} (${typeLabel})`);

    const relVideo = `${relDir}/runow_${id}.mp4`;
    const relCover = `${relDir}/runow_${id}.jpg`;
    const absVideo = path.join(absDir, `runow_${id}.mp4`);
    const absCover = path.join(absDir, `runow_${id}.jpg`);

    if (DRY) {
      console.log(`  [dry] 将下载${typeLabel}素材，写入模板：`, title);
      continue;
    }
    // 图片模板没有视频：封面即主图；视频模板两者都下
    const vOk = isImage ? false : await download(t.videoUrl, absVideo);
    const cOk = await download(t.coverUrl, absCover);
    console.log('  视频:', vOk ? '✓' : '✗', '| 封面:', cOk ? '✓' : '✗', '| 提示词:', String(t.prompt || '').length, '字');
    if (!vOk && !cOk) {
      fail += 1;
      continue;
    }

    const videoUrl = vOk ? '/static/' + relVideo : '';
    const coverUrl = cOk ? '/static/' + relCover : '';

    // 参考图：逐张下载并写入 prompt_images（"制作同款"时会一起带上）
    const refUrls = [];
    const refs = Array.isArray(t.refImages) ? t.refImages : [];
    for (let r = 0; r < refs.length; r++) {
      const src = String(refs[r] || '');
      if (!src) continue;
      const ext = (src.split('?')[0].match(/\.(png|jpe?g|webp)$/i) || [, 'jpg'])[1].toLowerCase();
      const rel = `${relDir}/refs/runow_${id}_${r}.${ext}`;
      const abs = path.join(storageRoot, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      const rOk = await download(src, abs);
      if (rOk) refUrls.push('/static/' + rel);
    }
    console.log('  参考图:', refUrls.length + '/' + refs.length, '张已保存');

    const rowType = isImage ? 'image' : 'video';
    // 分类：优先原站标签（t.category），其次强制参数，最后按内容推断
    const tplCategory = String(t.category || '').trim() || forceCategory || inferCategory(t);
    const vals = [
      tplCategory,
      String(t.prompt || ''),
      JSON.stringify(refUrls),
      coverUrl,
      videoUrl,
      JSON.stringify(cOk ? [coverUrl] : []),
      JSON.stringify(vOk ? [videoUrl] : []),
      isImage ? 0 : 5,
      isImage ? '1:1' : '9:16',
      200 - i,
      author,
      String(t.description || ''),
    ];
    const exist = findSql.get(rowType, title);
    if (exist) {
      updateSql.run(...vals, now, exist.id);
      console.log('  → 已更新模板 #' + exist.id);
    } else {
      // 插入列比更新多 type/title/user_id/created_at
      insertSql.run(rowType, vals[0], title, ...vals.slice(1), now, now);
      console.log('  → 已新增模板');
    }
    ok += 1;
  }
  console.log(`\n=== 完成：成功 ${ok} 条，失败 ${fail} 条 ===`);
  if (!DRY) {
    const n = db.prepare("SELECT COUNT(*) n FROM templates WHERE type='video' AND deleted_at IS NULL").get().n;
    console.log('当前视频模板总数:', n);
  }
  db.close();
})();
