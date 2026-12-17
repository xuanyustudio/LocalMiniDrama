/**
 * 短片项目：文本 + 参考图 → 直接生成视频。
 *
 * 设计：项目壳（输入）存 short_films，生成任务复用 video_generations 全链路
 * （videoService.processVideoGeneration 负责配置选择/HAI 提交/轮询/下载/归一化），
 * 通过 video_generations.short_film_id 关联；项目状态实时从最新任务派生，不冗余同步。
 * 视频厂商走 AI 配置里 is_default 的视频配置（当前为「私有化 HAI 网关」）：
 *   有参考图 → R2V 多模态参考；纯文本 → I2V 文生视频。
 */
const MAX_REF_IMAGES = 9;
const { currentUserId } = require('../context/userContext');

function parseJsonArray(text) {
  try {
    const v = JSON.parse(text || '[]');
    return Array.isArray(v) ? v : [];
  } catch (_) {
    return [];
  }
}

function taskToItem(r) {
  return {
    id: r.id,
    status: r.status,
    prompt: r.prompt,
    duration: r.duration,
    aspect_ratio: r.aspect_ratio,
    provider_task_id: r.provider_task_id || '',
    video_url: r.video_url,
    local_path: r.local_path,
    error_msg: r.error_msg,
    created_at: r.created_at,
    updated_at: r.updated_at,
    completed_at: r.completed_at,
  };
}

function latestTask(db, filmId) {
  return db
    .prepare(
      `SELECT * FROM video_generations WHERE short_film_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`
    )
    .get(Number(filmId));
}

function filmWithStatus(db, r) {
  if (!r) return null;
  const t = latestTask(db, r.id);
  return {
    id: r.id,
    title: r.title || '',
    prompt: r.prompt || '',
    ref_images: parseJsonArray(r.ref_images),
    ref_videos: parseJsonArray(r.ref_videos),
    ref_audios: parseJsonArray(r.ref_audios),
    duration: r.duration,
    aspect_ratio: r.aspect_ratio,
    status: t ? t.status : 'draft',
    created_at: r.created_at,
    updated_at: r.updated_at,
    latest_task: t ? taskToItem(t) : null,
  };
}

function createFilm(db, log, { title, prompt, refImages, refVideos, refAudios, refMeta, duration, aspectRatio, model, userId }) {
  const now = new Date().toISOString();
  const refs = (Array.isArray(refImages) ? refImages : []).slice(0, MAX_REF_IMAGES);
  const videos = (Array.isArray(refVideos) ? refVideos : []).slice(0, 3);
  const audios = (Array.isArray(refAudios) ? refAudios : []).slice(0, 3);
  // userId 由路由显式传入（multipart 上传会破坏 AsyncLocalStorage 上下文，不能只依赖 currentUserId）
  const uid = Number(userId) || currentUserId();
  let refMetaJson = null;
  if (refMeta && typeof refMeta === 'object') {
    try {
      refMetaJson = JSON.stringify(refMeta);
    } catch (_) {}
  }
  const info = db
    .prepare(
      `INSERT INTO short_films (title, prompt, ref_images, ref_videos, ref_audios, ref_meta, model, status, duration, aspect_ratio, user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'processing', ?, ?, ?, ?, ?)`
    )
    .run(
      String(title || '').trim(),
      String(prompt || ''),
      JSON.stringify(refs),
      JSON.stringify(videos),
      JSON.stringify(audios),
      refMetaJson,
      model ? String(model).trim() : null,
      Number(duration) || 5,
      String(aspectRatio || '16:9'),
      uid,
      now,
      now
    );
  const id = info.lastInsertRowid;
  log.info('short film created', { id, ref_count: refs.length, videos: videos.length, audios: audios.length, user_id: uid });
  return db.prepare('SELECT * FROM short_films WHERE id = ?').get(id);
}

function startGeneration(db, log, filmId) {
  const film = db
    .prepare('SELECT * FROM short_films WHERE id = ? AND deleted_at IS NULL')
    .get(Number(filmId));
  if (!film) return { ok: false, status: 404, error: '短片项目不存在' };
  const prompt = String(film.prompt || '').trim();
  if (!prompt) return { ok: false, status: 400, error: '创作描述不能为空' };
  const refs = parseJsonArray(film.ref_images);
  const refVideos = parseJsonArray(film.ref_videos);
  const refAudios = parseJsonArray(film.ref_audios);
  const taskService = require('./taskService');
  const videoService = require('./videoService');
  const task = taskService.createTask(db, log, 'video_generation', String(film.id));
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO video_generations
       (drama_id, storyboard_id, provider, prompt, model, duration, aspect_ratio,
        reference_image_urls, reference_video_urls, reference_meta, voice_reference_url, status, task_id, short_film_id, user_id, created_at, updated_at)
     VALUES (0, NULL, '', ?, ?, ?, ?, ?, ?, ?, ?, 'processing', ?, ?, ?, ?, ?)`
  ).run(
    prompt,
    film.model ? String(film.model).trim() : null,
    Number(film.duration) || 5,
    film.aspect_ratio || '16:9',
    refs.length ? JSON.stringify(refs) : null,
    refVideos.length ? JSON.stringify(refVideos) : null,
    film.ref_meta || null,
    refAudios[0] || null,
    task.id,
    film.id,
    film.user_id ?? currentUserId(),
    now,
    now
  );
  const videoGenId = db.prepare('SELECT last_insert_rowid() AS id').get().id;
  db.prepare('UPDATE short_films SET status = ?, updated_at = ? WHERE id = ?').run('processing', now, film.id);
  log.info('short film generation started', { film_id: film.id, video_gen_id: videoGenId, ref_count: refs.length });
  setImmediate(() => videoService.processVideoGeneration(db, log, videoGenId));
  return { ok: true, video_gen_id: videoGenId };
}

function getFilm(db, id) {
  const r = db
    .prepare('SELECT * FROM short_films WHERE id = ? AND deleted_at IS NULL')
    .get(Number(id));
  if (!r) return null;
  const film = filmWithStatus(db, r);
  film.tasks = db
    .prepare(
      `SELECT * FROM video_generations WHERE short_film_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 20`
    )
    .all(Number(id))
    .map(taskToItem);
  return film;
}

function listFilms(db, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 50));
  const uid = currentUserId();
  const where = uid ? 'WHERE deleted_at IS NULL AND user_id = ?' : 'WHERE deleted_at IS NULL';
  const total = db.prepare(`SELECT COUNT(*) AS c FROM short_films ${where}`).get(...(uid ? [uid] : [])).c;
  const rows = db
    .prepare(`SELECT * FROM short_films ${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...(uid ? [uid] : []), pageSize, (page - 1) * pageSize);
  const items = rows.map((r) => filmWithStatus(db, r));
  return { items, total, page, pageSize };
}

function regenerate(db, log, filmId) {
  const film = db
    .prepare('SELECT * FROM short_films WHERE id = ? AND deleted_at IS NULL')
    .get(Number(filmId));
  if (!film) return { ok: false, status: 404, error: '短片项目不存在' };
  const t = latestTask(db, film.id);
  if (t && (t.status === 'processing' || t.status === 'queued')) {
    return { ok: false, status: 400, error: '当前任务仍在生成中，请等待完成后再重新生成' };
  }
  return startGeneration(db, log, film.id);
}

function deleteFilm(db, log, id) {
  const now = new Date().toISOString();
  const result = db
    .prepare('UPDATE short_films SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
    .run(now, now, Number(id));
  if (result.changes === 0) return false;
  log.info('short film deleted', { id: Number(id) });
  return true;
}

module.exports = { createFilm, startGeneration, getFilm, listFilms, regenerate, deleteFilm, MAX_REF_IMAGES };
