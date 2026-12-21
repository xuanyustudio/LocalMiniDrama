const path = require('path');
const multer = require('multer');
const response = require('../response');
const uploadService = require('../services/uploadService');
const shortFilmService = require('../services/shortFilmService');
const videoClient = require('../services/videoClient');

// 短片创作上传：参考图 / 参考视频 / 参考音频混合（单文件上限 200MB）
const allowedTypes = [
  'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp',
  'video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/webm',
  'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/m4a',
];
const shortFilmUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ct = file.mimetype || 'application/octet-stream';
    if (!allowedTypes.includes(ct)) {
      return cb(new Error('只支持图片 / 视频 / 音频文件'));
    }
    cb(null, true);
  },
});

function resolveStoragePath(cfg) {
  const raw = cfg?.storage?.local_path || './data/storage';
  return path.isAbsolute(raw) ? raw : path.join(process.cwd(), raw);
}

function routes(db, cfg, log) {
  return {
    list: (req, res) => {
      try {
        const { items, total, page, pageSize } = shortFilmService.listFilms(db, req.query || {});
        response.successWithPagination(res, items, total, page, pageSize);
      } catch (err) {
        log.error('short-films list', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    create: async (req, res) => {
      try {
        const body = req.body || {};
        const prompt = String(body.prompt || '').trim();
        if (!prompt) return response.badRequest(res, '请输入创作描述');
        const groups = req.files || {};
        const imgFiles = (groups.files || []).filter((f) => f && f.buffer);
        const videoFiles = (groups.videos || []).filter((f) => f && f.buffer);
        const audioFiles = (groups.audios || []).filter((f) => f && f.buffer);
        if (imgFiles.length > shortFilmService.MAX_REF_IMAGES) {
          return response.badRequest(res, `参考图最多 ${shortFilmService.MAX_REF_IMAGES} 张`);
        }
        if (videoFiles.length > 3) return response.badRequest(res, '参考视频最多 3 个');
        if (audioFiles.length > 3) return response.badRequest(res, '参考音频最多 3 个');
        const storagePath = resolveStoragePath(cfg);
        const baseUrl = cfg?.storage?.base_url || '';
        const uploadOne = (f) => {
          const result = uploadService.uploadFile(
            storagePath,
            baseUrl,
            log,
            f.buffer,
            f.originalname || 'asset',
            f.mimetype,
            'short-films',
            null
          );
          return result && result.url ? result.url : null;
        };
        const refs = imgFiles.map(uploadOne).filter(Boolean);
        const refVideos = videoFiles.map(uploadOne).filter(Boolean);
        const refAudios = audioFiles.map(uploadOne).filter(Boolean);
        // 模板「制作同款」等场景：直接传入已可访问的 URL（与上传文件合并）
        const mergeUrls = (raw, list, cap) => {
          if (!raw) return list;
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              for (const u of parsed) {
                const s = String(u || '').trim();
                if (s && list.length < cap && !list.includes(s)) list.push(s);
              }
            }
          } catch (_) {}
          return list;
        };
        mergeUrls(body.ref_urls, refs, shortFilmService.MAX_REF_IMAGES);
        mergeUrls(body.ref_video_urls, refVideos, 3);
        mergeUrls(body.ref_audio_urls, refAudios, 3);
        const shouldGenerate = String(body.generate == null ? '1' : body.generate) !== '0';
        // 预检放在建记录之前：Key 无效 / 端点不可达这类必然失败直接返回错误，让首页弹提示，
        // 也避免留下一条永远停在「生成中」的脏记录。
        if (shouldGenerate) {
          const probe = await videoClient.probeVideoConfig(db, log, body.model);
          if (!probe.ok) {
            return response.error(res, 502, 'VIDEO_CONFIG_INVALID', probe.error);
          }
        }
        const filmRow = shortFilmService.createFilm(db, log, {
          title: body.title,
          prompt,
          refImages: refs,
          refVideos,
          refAudios,
          refMeta: body.ref_meta,
          model: body.model,
          duration: body.duration != null && body.duration !== '' ? Number(body.duration) : 5,
          aspectRatio: body.aspect_ratio || '16:9',
          userId: req.user?.id ?? null,
        });
        if (shouldGenerate) {
          const started = shortFilmService.startGeneration(db, log, filmRow.id);
          if (!started.ok) {
            return response.error(res, started.status || 500, 'GENERATE_FAILED', started.error);
          }
        }
        response.created(res, shortFilmService.getFilm(db, filmRow.id));
      } catch (err) {
        log.error('short-films create', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    get: (req, res) => {
      try {
        const film = shortFilmService.getFilm(db, req.params.id);
        if (!film) return response.notFound(res, '短片项目不存在');
        response.success(res, film);
      } catch (err) {
        log.error('short-films get', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    /** 重新生成（上一个任务完成或失败后可用） */
    generate: (req, res) => {
      try {
        const started = shortFilmService.regenerate(db, log, req.params.id);
        if (!started.ok) {
          if (started.status === 404) return response.notFound(res, started.error);
          return response.badRequest(res, started.error);
        }
        response.success(res, shortFilmService.getFilm(db, Number(req.params.id)));
      } catch (err) {
        log.error('short-films generate', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    delete: (req, res) => {
      try {
        const ok = shortFilmService.deleteFilm(db, log, req.params.id);
        if (!ok) return response.notFound(res, '短片项目不存在');
        response.success(res, { message: '删除成功' });
      } catch (err) {
        log.error('short-films delete', { error: err.message });
        response.internalError(res, err.message);
      }
    },
  };
}

routes.uploadMiddleware = shortFilmUpload;

module.exports = routes;
