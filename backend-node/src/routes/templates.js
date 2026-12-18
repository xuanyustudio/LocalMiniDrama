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

    /**
     * 模板提示词 AI 生成：根据现有提示词重写/扩写为约 200 字的高质量提示词。
     * body: { text, type }，返回 { prompt_text }
     */
    polishPrompt: async (req, res) => {
      try {
        const body = req.body || {};
        const text = String(body.text || '').trim();
        const type = String(body.type || 'image').trim();
        if (!text) return response.badRequest(res, '请先填写提示词，AI 会在此基础上改写');

        const typeHint =
          type === 'drama'
            ? '短剧故事梗概（用于生成分镜与剧本）'
            : type === 'short_video'
              ? '创意短片梗概（单条 30-90 秒竖屏短视频）'
              : type === 'video'
                ? 'AI 视频生成提示词（含主体、动作、运镜、光线、氛围）'
                : 'AI 图片生成提示词（含主体、场景、构图、光线、材质、风格）';

        const systemPrompt = [
          '你是短剧与 AI 影像平台的专业提示词工程师。',
          '任务：把用户提供的原始提示词改写成一条更完整、更具画面感、可直接用于生成的高质量中文提示词。',
          '要求：',
          '1. 保留原始意图与关键信息（人物、场景、动作、风格），不得改成完全不同的内容；',
          '2. 篇幅约 200 字（180-240 字之间），中文，一段话，不用列表、不加标题、不加解释；',
          '3. 按「主体 → 动作/情节 → 场景环境 → 构图与镜头 → 光线氛围 → 画质与风格」的顺序组织语言；',
          '4. 用具体、可视化的词（避免“很好看”“高级感”这类空话），必要时补充细节但不臆造与原文矛盾的内容；',
          '5. 只输出提示词正文，不要引号、不要“提示词：”前缀、不要任何说明。',
        ].join('\n');

        const userPrompt = `模板类型：${typeHint}\n原始提示词：${text}\n\n请据此生成约 200 字的提示词。`;

        const aiClient = require('../services/aiClient');
        const raw = await aiClient.generateText(db, log, 'text', userPrompt, systemPrompt, {
          temperature: 0.2,
          min_max_tokens: 1200,
        });
        const out = String(raw || '')
          .replace(/^```[a-z]*\s*/i, '')
          .replace(/```\s*$/i, '')
          .trim();
        if (!out) return response.internalError(res, 'AI 未返回内容，请稍后重试');
        response.success(res, { prompt_text: out, length: out.length });
      } catch (err) {
        log.error('templates polish-prompt', { error: err.message });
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
