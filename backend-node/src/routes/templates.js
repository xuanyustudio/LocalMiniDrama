const multer = require('multer');
const path = require('path');
const response = require('../response');
const templateService = require('../services/templateService');
const uploadService = require('../services/uploadService');

const allowedTypes = [
  'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp',
  'video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/webm',
  'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/m4a',
];
const maxSize = 300 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxSize },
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
  const singleUpload = upload.single('file');
  return {
    upload: (req, res) => {
      singleUpload(req, res, () => {
        if (res.headersSent) return; // multer 文件校验失败时已响应
        if (!req.file || !req.file.buffer) {
          return response.badRequest(res, '请选择文件');
        }
        try {
          const result = uploadService.uploadFile(
            resolveStoragePath(cfg),
            cfg?.storage?.base_url || '',
            log,
            req.file.buffer,
            req.file.originalname || 'asset',
            req.file.mimetype,
            'templates',
            null
          );
          response.success(res, { url: result.url, local_path: result.local_path });
        } catch (err) {
          log.error('template upload', { error: err.message });
          response.internalError(res, err.message || '上传失败');
        }
      });
    },

    list: (req, res) => {
      try {
        response.success(res, templateService.listTemplates(db, req.query || {}));
      } catch (err) {
        log.error('templates list', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    create: (req, res) => {
      try {
        const result = templateService.createTemplate(db, log, req.body || {});
        if (!result.ok) return response.badRequest(res, result.error);
        response.created(res, result.template);
      } catch (err) {
        log.error('templates create', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    update: (req, res) => {
      try {
        const result = templateService.updateTemplate(db, log, req.params.id, req.body || {});
        if (!result.ok) return response.badRequest(res, result.error);
        response.success(res, result.template);
      } catch (err) {
        log.error('templates update', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    delete: (req, res) => {
      try {
        const ok = templateService.deleteTemplate(db, log, req.params.id);
        if (!ok) return response.notFound(res, '模板不存在');
        response.success(res, { message: '删除成功' });
      } catch (err) {
        log.error('templates delete', { error: err.message });
        response.internalError(res, err.message);
      }
    },
  };
}

module.exports = routes;
