const path = require('path');
const response = require('../response');
const uploadService = require('../services/uploadService');
const shortFilmService = require('../services/shortFilmService');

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
        const files = Array.isArray(req.files) ? req.files.filter((f) => f && f.buffer) : [];
        if (files.length > shortFilmService.MAX_REF_IMAGES) {
          return response.badRequest(res, `参考图最多 ${shortFilmService.MAX_REF_IMAGES} 张`);
        }
        const storagePath = resolveStoragePath(cfg);
        const baseUrl = cfg?.storage?.base_url || '';
        const refs = [];
        for (const f of files) {
          const result = uploadService.uploadFile(
            storagePath,
            baseUrl,
            log,
            f.buffer,
            f.originalname || 'ref.png',
            f.mimetype,
            'short-films',
            null
          );
          if (result && result.url) refs.push(result.url);
        }
        // 模板「制作同款」等场景：直接传入已可访问的参考图 URL（与上传文件合并）
        if (body.ref_urls) {
          try {
            const parsed = JSON.parse(body.ref_urls);
            if (Array.isArray(parsed)) {
              for (const u of parsed) {
                const s = String(u || '').trim();
                if (s && refs.length < shortFilmService.MAX_REF_IMAGES) refs.push(s);
              }
            }
          } catch (_) {}
        }
        const filmRow = shortFilmService.createFilm(db, log, {
          title: body.title,
          prompt,
          refImages: refs,
          duration: body.duration != null && body.duration !== '' ? Number(body.duration) : 5,
          aspectRatio: body.aspect_ratio || '16:9',
        });
        if (String(body.generate == null ? '1' : body.generate) !== '0') {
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

module.exports = routes;
