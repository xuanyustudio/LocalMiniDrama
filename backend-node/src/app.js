require('./utils/preferIpv4Dns');
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { getDb } = require('./db/index.js');
const { loadConfig } = require('./config/index.js');
const logger = require('./logger.js');
const { setupRouter } = require('./routes/index.js');

function createApp() {
  const config = loadConfig();
  const db = getDb(config.database);
  const { runMigrationsAndEnsure } = require('./db/migrate.js');
  runMigrationsAndEnsure(db);

  // 首次启动播种默认厂商配置（私有化 HAI 网关：图片/分镜图/视频，幂等）
  const { seedDefaultAiConfigs } = require('./db/seed.js');
  seedDefaultAiConfigs(db, logger);

  // 厂商锁定模式：在迁移完成后同步 vendor_lock 配置
  const { applyVendorLock } = require('./services/aiConfigService');
  applyVendorLock(db, logger, config);
  const log = logger;

  const taskService = require('./services/taskService');
  taskService.failOrphanedAsyncTasksOnStartup(db, log);

  const { resumeProcessingVideoGenerations } = require('./services/videoService');
  resumeProcessingVideoGenerations(db, log);

  // 图片生成可重放：重启后把 pending 的图片任务重新调度（并把被标记失败的 task 翻回 processing）
  const { resumePendingImageGenerations } = require('./services/imageService');
  resumePendingImageGenerations(db, log);

  const app = express();
  // 反向代理（Nginx）之后需要信任 X-Forwarded-Proto，否则 req.protocol 恒为 http，
  // 会导致 Secure Cookie / 白模嵌入地址判断错误
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use(
    cors({
      origin: config.server.cors_origins && config.server.cors_origins.length
        ? config.server.cors_origins
        : '*',
    })
  );

  app.use((req, res, next) => {
    log.info(req.method, req.path);
    next();
  });

  // 静态资源目录：统一转为绝对路径（打包 exe 下相对路径可能解析异常）
  const storageRoot = config.storage?.local_path
    ? (path.isAbsolute(config.storage.local_path)
        ? config.storage.local_path
        : path.join(process.cwd(), config.storage.local_path))
    : path.join(process.cwd(), 'data', 'storage');
  try {
    if (!fs.existsSync(storageRoot)) fs.mkdirSync(storageRoot, { recursive: true });
    app.use('/static', express.static(storageRoot));
  } catch (e) {
    console.warn('Static storage mount skipped:', e.message);
  }

  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      app: config.app.name,
      version: config.app.version,
    });
  });

  // 白模工作台反向代理：
  // ① 独立端口模式（默认 5678，env V2B_PROXY_PORT）：iframe 直连根路径，SPA 零改写原生运行（首选）
  // ② 路径模式 /v2b（同源，带改写补丁）：备用/兼容
  // 会话：平台登录时缓存的认证中心 Cookie 自动注入，免登录
  const { authRequired: v2bAuthRequired } = require('./middleware/auth').create(db, config, log);
  app.use('/v2b', v2bAuthRequired, require('./routes/v2bProxy.js')(config, db, { basePath: '/v2b' }));
  const v2bPort = Number(process.env.V2B_PROXY_PORT) || 5678;
  const v2bApp = express();
  v2bApp.use(v2bAuthRequired);
  v2bApp.use(require('./routes/v2bProxy.js')(config, db, { basePath: '' }));
  // 端口可能被上一次进程/热重启残留占用：失败后退避重试，避免白模工作台长期 5678 不可用
  let v2bServer = null;
  let v2bRetry = 0;
  const startV2bServer = () => {
    v2bServer = v2bApp.listen(v2bPort);
    v2bServer.on('listening', () => {
      v2bRetry = 0;
      log.info('白模工作台代理已启动', { port: v2bPort });
    });
    v2bServer.on('error', (e) => {
      if (e && e.code === 'EADDRINUSE' && v2bRetry < 30) {
        v2bRetry += 1;
        log.warn('白模工作台代理端口被占用，1 秒后重试', { port: v2bPort, attempt: v2bRetry });
        setTimeout(startV2bServer, 1000);
        return;
      }
      log.warn('白模工作台代理端口未启动', { port: v2bPort, error: e.message });
    });
  };
  startV2bServer();
  const closeV2b = () => {
    try {
      if (v2bServer) v2bServer.close();
    } catch (_) {}
  };
  process.once('SIGINT', closeV2b);
  process.once('SIGTERM', closeV2b);
  process.once('exit', closeV2b);

  app.use('/api/v1', setupRouter(config, db, log));

  // 前端静态资源（sxy：web/dist）；Electron 打包时可设 WEB_DIST_PATH
  const webDist = process.env.WEB_DIST_PATH || path.join(process.cwd(), '..', 'frontweb', 'dist');
  console.log('webDist', webDist);
  if (fs.existsSync(webDist)) {
    app.use('/assets', express.static(path.join(webDist, 'assets')));
    // 服务 dist 根目录的静态文件（如 wx.jpg、favicon.ico 等）
    app.use(express.static(webDist, { index: false }));
    app.get('/favicon.ico', (req, res) => {
      const fav = path.join(webDist, 'favicon.ico');
      if (fs.existsSync(fav)) res.sendFile(fav);
      else res.status(404).end();
    });
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      const indexHtml = path.join(webDist, 'index.html');
      if (fs.existsSync(indexHtml)) {
        // index.html 禁缓存：重新构建后浏览器必须拿到新入口（否则引用旧 hash 的 chunk 会 404/白屏）
        res.set('Cache-Control', 'no-store');
        res.sendFile(indexHtml);
      } else next();
    });
  } else {
    app.get('/', (req, res) => {
      res.send(
        '<!DOCTYPE html><html><head><meta charset="utf-8"><title>LocalMiniDrama</title></head><body>' +
          '<h1>LocalMiniDrama API</h1><p>后端已启动。请先构建前端：</p>' +
          '<pre>cd web &amp;&amp; pnpm install &amp;&amp; pnpm build</pre>' +
          '<p>然后将 <code>web/dist</code> 放到与 backend-node 同级的 <code>web/dist</code>，或访问 <a href="/health">/health</a> 检查接口。</p></body></html>'
      );
    });
  }

  app.use((req, res) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ error: 'API endpoint not found' });
    }
    res.status(404).send('Not Found');
  });

  app.use((err, req, res, next) => {
    log.errorw('Unhandled error', { error: err.message, path: req.path });
    if (!res.headersSent) {
      const isFileTooLarge = err.code === 'LIMIT_FILE_SIZE' || (err.message && err.message.includes('File too large'));
      const status = isFileTooLarge ? 413 : 500;
      const message = isFileTooLarge ? '图片大小不能超过 16MB，请压缩后重试' : (err.message || '服务器错误');
      res.status(status).json({ success: false, error: { code: isFileTooLarge ? 'FILE_TOO_LARGE' : 'INTERNAL_ERROR', message }, timestamp: new Date().toISOString() });
    }
  });

  return { app, config, db };
}

module.exports = { createApp };
