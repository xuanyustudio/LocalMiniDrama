const { currentUserId } = require('../context/userContext');

function list(db, query) {
  let sql = 'FROM assets WHERE deleted_at IS NULL';
  const params = [];
  {
    const uidRaw = query.user_id != null && query.user_id !== '' ? Number(query.user_id) : currentUserId();
    // global=1（资源中心/片库）：自己的素材 + 公共素材（user_id IS NULL，如影视原片）
    const wantGlobal = query.global === 1 || query.global === '1' || query.global === true;
    if (Number.isFinite(uidRaw) && uidRaw > 0) {
      sql += wantGlobal ? ' AND (user_id = ? OR user_id IS NULL)' : ' AND user_id = ?';
      params.push(uidRaw);
    } else if (wantGlobal) {
      // 无登录上下文时只能看到公共素材
      sql += ' AND user_id IS NULL';
    }
  }
  if (query.drama_id) {
    sql += ' AND drama_id = ?';
    params.push(query.drama_id);
  }
  if (query.type) {
    sql += ' AND type = ?';
    params.push(query.type);
  }
  const countRow = db.prepare('SELECT COUNT(*) as total ' + sql).get(...params);
  const total = countRow.total || 0;
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(query.page_size, 10) || 20));
  const offset = (page - 1) * pageSize;
  const rows = db.prepare('SELECT * ' + sql + ' ORDER BY created_at DESC LIMIT ? OFFSET ?').all(...params, pageSize, offset);
  return { items: rows.map(rowToItem), total, page, pageSize };
}

function rowToItem(r) {
  return {
    id: r.id,
    drama_id: r.drama_id,
    name: r.name,
    type: r.type,
    category: r.category,
    url: r.url,
    local_path: r.local_path,
    duration: r.duration,
    image_gen_id: r.image_gen_id,
    video_gen_id: r.video_gen_id,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

function getById(db, id) {
  const r = db.prepare('SELECT * FROM assets WHERE id = ? AND deleted_at IS NULL').get(Number(id));
  return r ? rowToItem(r) : null;
}

function create(db, log, req) {
  const now = new Date().toISOString();
  const info = db.prepare(
    `INSERT INTO assets (drama_id, name, type, category, url, local_path, file_size, mime_type, width, height, duration, image_gen_id, video_gen_id, user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    req.drama_id ?? null,
    req.name || '未命名',
    req.type || 'image',
    req.category ?? null,
    req.url || '',
    req.local_path ?? null,
    req.file_size ?? null,
    req.mime_type ?? null,
    req.width ?? null,
    req.height ?? null,
    req.duration ?? null,
    req.image_gen_id ?? null,
    req.video_gen_id ?? null,
    req.user_id ?? currentUserId(),
    now,
    now
  );
  return getById(db, info.lastInsertRowid);
}

function update(db, log, id, req) {
  const row = db.prepare('SELECT id FROM assets WHERE id = ? AND deleted_at IS NULL').get(Number(id));
  if (!row) return null;
  const updates = [];
  const params = [];
  ['name', 'description', 'type', 'category', 'url', 'local_path', 'thumbnail_url', 'file_size', 'mime_type', 'width', 'height', 'duration', 'is_favorite'].forEach((key) => {
    if (req[key] !== undefined) {
      updates.push(key + ' = ?');
      params.push(req[key]);
    }
  });
  if (updates.length === 0) return getById(db, id);
  params.push(new Date().toISOString(), id);
  db.prepare('UPDATE assets SET ' + updates.join(', ') + ', updated_at = ? WHERE id = ?').run(...params);
  return getById(db, id);
}

function deleteById(db, log, id) {
  const now = new Date().toISOString();
  const result = db.prepare('UPDATE assets SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now, Number(id));
  return result.changes > 0;
}

/**
 * 场景图同步进素材库：按 URL 幂等（同一张图重复生成/重试不会重复插入）。
 * 名字优先用场景地点，没有则退化为「场景 N 场景图」，避免资源中心出现「未命名」。
 */
function syncSceneImage(db, log, { scene, dramaId, url, localPath, userId }) {
  if (!scene) return null;
  // scenes.image_url 常常是 base64 data URI（几 MB），素材库必须存静态地址，
  // 否则列表接口会把整段 base64 吐给前端。
  const rel = localPath ? String(localPath).replace(/^\//, '') : '';
  const finalUrl = rel ? '/static/' + rel : String(url || '');
  if (!finalUrl || finalUrl.startsWith('data:')) return null;
  const exist = db
    .prepare("SELECT id FROM assets WHERE deleted_at IS NULL AND url = ? AND type = 'image' LIMIT 1")
    .get(finalUrl);
  if (exist) return null;
  const place = String(scene.location || '').trim() || String(scene.time || '').trim();
  const name = place ? `${place} · 场景图` : `场景 ${scene.id} 场景图`;
  return create(db, log, {
    drama_id: dramaId ?? null,
    name,
    type: 'image',
    category: '场景',
    url: finalUrl,
    local_path: rel || null,
    user_id: userId ?? currentUserId(),
  });
}

function importFromImage(db, log, imageGenId) {
  const img = db.prepare('SELECT * FROM image_generations WHERE id = ? AND deleted_at IS NULL').get(Number(imageGenId));
  if (!img) return null;
  return create(db, log, {
    drama_id: img.drama_id,
    name: `图片 ${imageGenId}`,
    type: 'image',
    url: img.image_url || '',
    local_path: img.local_path,
    image_gen_id: img.id,
    user_id: img.user_id ?? currentUserId(),
  });
}

function importFromVideo(db, log, videoGenId) {
  const vid = db.prepare('SELECT * FROM video_generations WHERE id = ? AND deleted_at IS NULL').get(Number(videoGenId));
  if (!vid) return null;
  return create(db, log, {
    drama_id: vid.drama_id,
    name: `视频 ${videoGenId}`,
    type: 'video',
    url: vid.video_url || '',
    local_path: vid.local_path,
    video_gen_id: vid.id,
    user_id: vid.user_id ?? currentUserId(),
  });
}

module.exports = {
  list,
  getById,
  create,
  update,
  deleteById,
  syncSceneImage,
  importFromImage,
  importFromVideo,
};
