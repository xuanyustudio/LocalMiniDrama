/**
 * 推荐模板服务：管理员创建，所有登录用户可见（首页推荐区浏览 + 制作同款）。
 * type = 'image' | 'video'
 * 提示词载荷按大模型能力可配：文本 + 多图（图片/视频模板通用），视频模板另支持多参考视频、音频。
 */
const { currentUserId } = require('../context/userContext');

const TYPES = ['image', 'video'];

function parseJsonArray(text) {
  try {
    const v = JSON.parse(text || '[]');
    return Array.isArray(v) ? v : [];
  } catch (_) {
    return [];
  }
}

function rowToTemplate(r) {
  if (!r) return null;
  return {
    id: r.id,
    type: r.type,
    category: r.category || '',
    title: r.title || '',
    prompt_text: r.prompt_text || '',
    prompt_images: parseJsonArray(r.prompt_images),
    prompt_videos: parseJsonArray(r.prompt_videos),
    prompt_audios: parseJsonArray(r.prompt_audios),
    display_image: r.display_image || '',
    display_video: r.display_video || '',
    effect_images: parseJsonArray(r.effect_images),
    effect_videos: parseJsonArray(r.effect_videos),
    sort_order: r.sort_order || 0,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

function listTemplates(db, query = {}) {
  let sql = 'FROM templates WHERE deleted_at IS NULL';
  const params = [];
  if (query.type && TYPES.includes(query.type)) {
    sql += ' AND type = ?';
    params.push(query.type);
  }
  if (query.category && query.category !== 'all') {
    sql += ' AND category = ?';
    params.push(query.category);
  }
  const rows = db
    .prepare(`SELECT * ${sql} ORDER BY sort_order DESC, id DESC LIMIT 200`)
    .all(...params);
  return rows.map(rowToTemplate);
}

function createTemplate(db, log, req) {
  const type = String(req.type || '').trim();
  if (!TYPES.includes(type)) return { ok: false, error: 'type 必须是 image 或 video' };
  if (!String(req.title || '').trim()) return { ok: false, error: '标题必填' };
  const now = new Date().toISOString();
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => String(x || '').trim()).slice(0, 10) : []);
  const info = db
    .prepare(
      `INSERT INTO templates (type, category, title, prompt_text, prompt_images, prompt_videos, prompt_audios,
         display_image, display_video, effect_images, effect_videos, sort_order, user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      type,
      String(req.category || '').trim(),
      String(req.title || '').trim(),
      String(req.prompt_text || ''),
      JSON.stringify(arr(req.prompt_images)),
      JSON.stringify(type === 'video' ? arr(req.prompt_videos) : []),
      JSON.stringify(type === 'video' ? arr(req.prompt_audios) : []),
      String(req.display_image || ''),
      String(req.display_video || ''),
      JSON.stringify(type === 'image' ? arr(req.effect_images) : []),
      JSON.stringify(type === 'video' ? arr(req.effect_videos) : []),
      Number(req.sort_order) || 0,
      currentUserId(),
      now,
      now
    );
  log.info('template created', { id: info.lastInsertRowid, type });
  return { ok: true, template: rowToTemplate(db.prepare('SELECT * FROM templates WHERE id = ?').get(info.lastInsertRowid)) };
}

function updateTemplate(db, log, id, req) {
  const row = db.prepare('SELECT * FROM templates WHERE id = ? AND deleted_at IS NULL').get(Number(id));
  if (!row) return { ok: false, error: '模板不存在' };
  const updates = [];
  const params = [];
  const fields = {
    category: () => [String(req.category ?? row.category).trim()],
    title: () => [String(req.title ?? row.title).trim()],
    prompt_text: () => [req.prompt_text ?? row.prompt_text],
    display_image: () => [req.display_image ?? row.display_image],
    display_video: () => [req.display_video ?? row.display_video],
    sort_order: () => [req.sort_order != null ? Number(req.sort_order) : row.sort_order],
  };
  for (const [key, val] of Object.entries(fields)) {
    if (req[key] !== undefined) {
      updates.push(`${key} = ?`);
      params.push(...val());
    }
  }
  for (const key of ['prompt_images', 'prompt_videos', 'prompt_audios', 'effect_images', 'effect_videos']) {
    if (req[key] !== undefined && Array.isArray(req[key])) {
      updates.push(`${key} = ?`);
      params.push(JSON.stringify(req[key].filter((x) => String(x || '').trim()).slice(0, 30)));
    }
  }
  if (updates.length === 0) return { ok: true, template: rowToTemplate(row) };
  params.push(new Date().toISOString(), Number(id));
  db.prepare(`UPDATE templates SET ${updates.join(', ')}, updated_at = ? WHERE id = ?`).run(...params);
  log.info('template updated', { id: Number(id) });
  return { ok: true, template: rowToTemplate(db.prepare('SELECT * FROM templates WHERE id = ?').get(Number(id))) };
}

function deleteTemplate(db, log, id) {
  const now = new Date().toISOString();
  const result = db
    .prepare('UPDATE templates SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
    .run(now, now, Number(id));
  if (result.changes === 0) return false;
  log.info('template deleted', { id: Number(id) });
  return true;
}

module.exports = { listTemplates, createTemplate, updateTemplate, deleteTemplate, TYPES };
