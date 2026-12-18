'use strict';

/**
 * 导入模板（含媒体文件），与 export-templates.js 配套。
 *
 * 用法（容器内）：
 *   node scripts/import-templates.js --dir=/tmp/tpl-export
 *   node scripts/import-templates.js --dir=/tmp/tpl-export --dry-run
 *
 * 行为：
 *   1. 把 files/ 下的媒体复制到 data/storage/（已存在则跳过）
 *   2. 模板按 (type, title) 幂等 upsert：已存在则更新字段，不存在则插入
 *   3. user_id 置空（或指定 --user=<id>）
 */
const fs = require('fs');
const path = require('path');
const D = require('better-sqlite3');

const args = process.argv.slice(2);
const argOf = (k, d) => {
  const hit = args.find((a) => a.startsWith('--' + k + '='));
  return hit ? hit.split('=').slice(1).join('=') : d;
};
const DRY = args.includes('--dry-run');
const backendRoot = path.join(__dirname, '..');
const dbPath = process.env.DB_PATH || path.join(backendRoot, 'data', 'drama_generator.db');
const storageRoot = path.join(backendRoot, 'data', 'storage');
const srcDir = path.resolve(argOf('dir', 'tpl-export'));
const filesDir = path.join(srcDir, 'files');
const userId = Number(argOf('user', '0')) || null;

const jsonPath = path.join(srcDir, 'templates.json');
if (!fs.existsSync(jsonPath)) {
  console.error('✗ 找不到', jsonPath, '（先执行 export-templates.js 并把 tpl-export 目录传到容器）');
  process.exit(1);
}
const list = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const db = new D(dbPath);
const now = new Date().toISOString();
const arr = (v) => (Array.isArray(v) ? v.filter((x) => String(x || '').trim()) : []);

// ── 1. 复制媒体文件 ─────────────────────────────────────
let copied = 0;
let skipped = 0;
if (fs.existsSync(filesDir)) {
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const src = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(src);
        continue;
      }
      const rel = path.relative(filesDir, src).split(path.sep).join('/');
      const dst = path.join(storageRoot, rel);
      if (fs.existsSync(dst)) {
        skipped += 1;
        continue;
      }
      if (DRY) {
        console.log('[dry] copy', rel);
        copied += 1;
        continue;
      }
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
      copied += 1;
    }
  };
  walk(filesDir);
}

// ── 2. 幂等 upsert ──────────────────────────────────────
let inserted = 0;
let updated = 0;
const findSql = db.prepare(
  'SELECT id FROM templates WHERE type = ? AND title = ? AND deleted_at IS NULL ORDER BY id ASC LIMIT 1'
);
const insertSql = db.prepare(
  `INSERT INTO templates (type, category, title, prompt_text, prompt_images, prompt_videos, prompt_audios,
     display_image, display_video, effect_images, effect_videos, duration, aspect_ratio, sort_order,
     author, intro, episodes_json, user_id, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const updateSql = db.prepare(
  `UPDATE templates SET category = ?, prompt_text = ?, prompt_images = ?, prompt_videos = ?, prompt_audios = ?,
     display_image = ?, display_video = ?, effect_images = ?, effect_videos = ?, duration = ?, aspect_ratio = ?,
     sort_order = ?, author = ?, intro = ?, episodes_json = ?, updated_at = ?
   WHERE id = ?`
);

const tx = db.transaction((items) => {
  for (const t of items) {
    const type = String(t.type || '').trim();
    const title = String(t.title || '').trim();
    if (!type || !title) continue;
    const common = [
      String(t.category || '').trim(),
      String(t.prompt_text || ''),
      JSON.stringify(arr(t.prompt_images)),
      JSON.stringify(arr(t.prompt_videos)),
      JSON.stringify(arr(t.prompt_audios)),
      String(t.display_image || ''),
      String(t.display_video || ''),
      JSON.stringify(arr(t.effect_images)),
      JSON.stringify(arr(t.effect_videos)),
      Number(t.duration) || 5,
      String(t.aspect_ratio || '').trim(),
      Number(t.sort_order) || 0,
      String(t.author || '').trim(),
      String(t.intro || ''),
      JSON.stringify(Array.isArray(t.episodes) ? t.episodes : []),
    ];
    const exist = findSql.get(type, title);
    if (DRY) {
      console.log('[dry]', exist ? 'update' : 'insert', type, '|', title);
      continue;
    }
    if (exist) {
      updateSql.run(...common, now, exist.id);
      updated += 1;
    } else {
      // 插入列比更新多 type/title/user_id/created_at：type + category + title + 其余字段 + user_id + 时间
      insertSql.run(type, common[0], title, ...common.slice(1), userId, now, now);
      inserted += 1;
    }
  }
});
if (!DRY) tx(list);

console.log('\n=== 导入完成 ===');
console.log('媒体文件：复制', copied, '个，已存在跳过', skipped, '个 →', storageRoot);
console.log('模板：新增', inserted, '条，更新', updated, '条（共', list.length, '条）');
if (DRY) console.log('（dry-run，未写入数据库与磁盘）');
db.close();
