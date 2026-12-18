'use strict';

/**
 * 导出模板（含图片/视频文件）到 ./tpl-export/，用于迁移到其它环境。
 *
 * 用法（在 backend-node 目录）：
 *   node scripts/export-templates.js
 *   node scripts/export-templates.js --out=../tpl-export
 *
 * 产出：
 *   tpl-export/templates.json      模板记录（去掉 id/user_id，保持幂等导入）
 *   tpl-export/files/<相对路径>    模板引用到的本地媒体文件（保留 storage 内相对路径）
 *
 * 打包：tar -czf tpl-export.tar.gz tpl-export
 */
const fs = require('fs');
const path = require('path');
const D = require('better-sqlite3');

const args = process.argv.slice(2);
const argOf = (k, d) => {
  const hit = args.find((a) => a.startsWith('--' + k + '='));
  return hit ? hit.split('=').slice(1).join('=') : d;
};

const backendRoot = path.join(__dirname, '..');
const dbPath = process.env.DB_PATH || path.join(backendRoot, 'data', 'drama_generator.db');
const storageRoot = path.join(backendRoot, 'data', 'storage');
const outDir = path.resolve(backendRoot, argOf('out', 'tpl-export'));
const filesDir = path.join(outDir, 'files');

function parseArr(v) {
  try {
    const a = JSON.parse(v || '[]');
    return Array.isArray(a) ? a : [];
  } catch (_) {
    return [];
  }
}

/** 把 /static/... 或 http(s)://host/static/... 还原为 storage 内相对路径 */
function toStorageRel(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  const i = s.indexOf('/static/');
  if (i >= 0) return s.slice(i + '/static/'.length).replace(/^\/+/, '');
  if (s.startsWith('/')) return '';
  return '';
}

const db = new D(dbPath, { readonly: true });
const rows = db.prepare('SELECT * FROM templates WHERE deleted_at IS NULL ORDER BY id ASC').all();
db.close();

fs.mkdirSync(filesDir, { recursive: true });

const out = [];
const collected = new Set();
let copied = 0;
let missing = 0;

function collect(url) {
  const rel = toStorageRel(url);
  if (!rel) return;
  const src = path.join(storageRoot, rel);
  if (!fs.existsSync(src)) {
    missing += 1;
    console.warn('  ✗ 文件缺失:', rel);
    return;
  }
  if (collected.has(rel)) return;
  collected.add(rel);
  const dst = path.join(filesDir, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  copied += 1;
}

for (const r of rows) {
  const episodes = parseArr(r.episodes_json);
  out.push({
    type: r.type,
    category: r.category || '',
    title: r.title || '',
    prompt_text: r.prompt_text || '',
    prompt_images: parseArr(r.prompt_images),
    prompt_videos: parseArr(r.prompt_videos),
    prompt_audios: parseArr(r.prompt_audios),
    display_image: r.display_image || '',
    display_video: r.display_video || '',
    effect_images: parseArr(r.effect_images),
    effect_videos: parseArr(r.effect_videos),
    duration: r.duration || 5,
    aspect_ratio: r.aspect_ratio || '',
    sort_order: r.sort_order || 0,
    author: r.author || '',
    intro: r.intro || '',
    episodes,
  });

  console.log(`#${r.id} ${r.type} | ${r.title}`);
  for (const u of [
    r.display_image,
    r.display_video,
    ...parseArr(r.effect_images),
    ...parseArr(r.effect_videos),
    ...parseArr(r.prompt_images),
    ...parseArr(r.prompt_videos),
    ...parseArr(r.prompt_audios),
    ...episodes.flatMap((e) => [e && e.cover_url, e && e.video_url]),
  ]) {
    collect(u);
  }
}

fs.writeFileSync(path.join(outDir, 'templates.json'), JSON.stringify(out, null, 2), 'utf8');

console.log('\n=== 导出完成 ===');
console.log('模板记录:', out.length, '条 →', path.join(outDir, 'templates.json'));
console.log('媒体文件: 复制', copied, '个，缺失', missing, '个 →', filesDir);
console.log('\n打包上传：');
console.log('  tar -czf tpl-export.tar.gz tpl-export');
console.log('  scp tpl-export.tar.gz xyq@<目标机>:~/');
