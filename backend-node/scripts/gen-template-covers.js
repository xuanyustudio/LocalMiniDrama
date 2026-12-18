'use strict';

/**
 * 模板封面自动生成脚本：用模板的 prompt_text 提交图片生成，完成后写回 templates.effect_images。
 *
 * 用法：
 *   node scripts/gen-template-covers.js                 # 为所有"无效果图"的图片模板生成 1 张
 *   node scripts/gen-template-covers.js --limit=2       # 只处理 2 条
 *   node scripts/gen-template-covers.js --dry-run       # 只列出待处理模板
 *   node scripts/gen-template-covers.js --type=video    # 视频模板（走 shortFilm 不在本脚本，仅提示）
 *   node scripts/gen-template-covers.js --timeout=300   # 单条超时秒数（默认 240）
 *
 * 说明：依赖 AI 配置中「文本生成图片」的默认配置（image / 私有化 H3 等）。
 */
const path = require('path');
const D = require('better-sqlite3');

const args = process.argv.slice(2);
const getArg = (k, d) => {
  const hit = args.find((a) => a.startsWith('--' + k + '='));
  return hit ? hit.split('=').slice(1).join('=') : d;
};
const LIMIT = Number(getArg('limit', 999)) || 999;
const TIMEOUT_S = Number(getArg('timeout', 240)) || 240;
const DRY = args.includes('--dry-run');
const TYPE = getArg('type', 'image');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'drama_generator.db');
const db = new D(dbPath);
const { loadConfig } = require('../src/config');
const { runWithUser } = require('../src/context/userContext');
const imageService = require('../src/services/imageService');

const cfg = loadConfig();
const log = {
  info: (m, meta) => console.log('[info]', m, meta ? JSON.stringify(meta).slice(0, 200) : ''),
  warn: (m, meta) => console.warn('[warn]', m, meta ? JSON.stringify(meta).slice(0, 200) : ''),
  error: (m, meta) => console.error('[error]', m, meta ? JSON.stringify(meta).slice(0, 300) : ''),
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArr(v) {
  try {
    const a = JSON.parse(v || '[]');
    return Array.isArray(a) ? a : [];
  } catch (_) {
    return [];
  }
}

async function waitImageDone(id, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const row = db.prepare('SELECT id, status, error_msg, local_path, image_url FROM image_generations WHERE id = ?').get(Number(id));
    if (!row) return { ok: false, error: '记录丢失' };
    if (row.status === 'completed') {
      const lp = String(row.local_path || '').trim();
      const url = lp ? '/static/' + lp.replace(/^\/+/, '') : row.image_url || '';
      return { ok: !!url, url, raw: row };
    }
    if (row.status === 'failed') return { ok: false, error: row.error_msg || '生成失败' };
    await sleep(3000);
  }
  return { ok: false, error: '超时' };
}

(async () => {
  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' AND deleted_at IS NULL ORDER BY id ASC LIMIT 1").get();
  const uid = admin ? admin.id : 1;

  const rows = db
    .prepare("SELECT * FROM templates WHERE type = ? AND deleted_at IS NULL ORDER BY sort_order DESC, id ASC")
    .all(TYPE);

  const todo = rows.filter((t) => parseArr(t.effect_images).length === 0 && String(t.prompt_text || '').trim());
  console.log(`图片模板共 ${rows.length} 条，待生成效果图 ${todo.length} 条（limit=${LIMIT}）`);
  if (DRY) {
    todo.slice(0, LIMIT).forEach((t) => console.log(' - #' + t.id, t.title, '|', String(t.prompt_text).slice(0, 40) + '…'));
    db.close();
    return;
  }

  let ok = 0;
  let fail = 0;
  for (const t of todo.slice(0, LIMIT)) {
    console.log(`\n=== #${t.id} ${t.title} ===`);
    try {
      const rec = await runWithUser(uid, async () =>
        imageService.create(db, log, {
          prompt: t.prompt_text,
          aspect_ratio: t.aspect_ratio || '1:1',
          drama_id: 0,
        })
      );
      console.log('  已提交，image_gen_id =', rec.id, '| task =', rec.task_id);
      const res = await waitImageDone(rec.id, TIMEOUT_S * 1000);
      if (!res.ok) {
        fail += 1;
        console.log('  ✗ 失败：', res.error);
        continue;
      }
      const prev = parseArr(t.effect_images);
      const next = [...prev, res.url].slice(0, 10);
      db.prepare('UPDATE templates SET effect_images = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(next), new Date().toISOString(), t.id);
      ok += 1;
      console.log('  ✓ 完成：', res.url, '→ 已写入 effect_images');
    } catch (e) {
      fail += 1;
      console.log('  ✗ 异常：', e.message);
    }
  }

  console.log(`\n完成：成功 ${ok} 条，失败 ${fail} 条`);
  const left = db
    .prepare("SELECT COUNT(*) n FROM templates WHERE type = ? AND deleted_at IS NULL")
    .get(TYPE).n;
  console.log('当前该类型模板数：', left);
  db.close();
})();
