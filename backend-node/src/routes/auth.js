const response = require('../response');
const authService = require('../services/authService');

function routes(db, cfg, log) {
  return {
    /** 登录：委托 hai-v2b 认证中心。mode = 'platform'（账号+密码）| 'enterprise'（企业编码+账号+密码） */
    login: async (req, res) => {
      try {
        const body = req.body || {};
        const result = await authService.login(db, log, cfg, {
          mode: body.mode,
          org_code: body.org_code,
          username: body.username,
          password: body.password,
        });
        if (!result.ok) {
          return response.error(res, result.status || 401, result.status === 401 ? 'UNAUTHORIZED' : 'BAD_REQUEST', result.error);
        }
        // 同域部署（如平台在 v2b.imar.xin/drama）：把认证中心会话下发给浏览器，
        // 之后 iframe 请求白模会自动带上 Cookie，无需反向代理
        if (result.v2bSession) {
          res.cookie('v2b_session', result.v2bSession, {
            path: '/',
            maxAge: 12 * 3600 * 1000,
            sameSite: 'lax',
            secure: req.protocol === 'https',
            httpOnly: true,
          });
        }
        response.success(res, { token: result.token, user: result.user });
      } catch (err) {
        log.error('auth login', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    me: (req, res) => {
      response.success(res, req.user);
    },

    /** 白模工作台（hai-v2b 认证中心）地址 */
    v2bUrl: (req, res) => {
      response.success(res, { url: authService.authBaseUrl(cfg) });
    },

    /**
     * 白模工作台嵌入地址：
     * ① V2B_EMBED_PUBLIC_URL 直接指定（同域部署推荐，如 https://v2b.imar.xin）→ 无需代理端口
     * ② 未配置时退回独立端口代理（本地开发默认 5678，附带端口存活探测）
     */
    v2bEmbedUrl: async (req, res) => {
      const publicUrl = String(process.env.V2B_EMBED_PUBLIC_URL || '').trim().replace(/\/+$/, '');
      if (publicUrl) {
        return response.success(res, { url: publicUrl, ready: true, mode: 'direct' });
      }
      const port = Number(process.env.V2B_PROXY_PORT) || 5678;
      const proto = req.protocol === 'https' ? 'https' : 'http';
      // 端口探测：5678 未监听时前端给出明确提示，避免 iframe 直接显示破图/连接失败页
      const ready = await new Promise((resolve) => {
        const sock = require('net').connect({ host: '127.0.0.1', port }, () => {
          sock.end();
          resolve(true);
        });
        sock.on('error', () => resolve(false));
        sock.setTimeout(1500, () => {
          sock.destroy();
          resolve(false);
        });
      });
      response.success(res, { url: proto + '://' + (req.hostname || 'localhost') + ':' + port, ready, port, mode: 'proxy' });
    },

    /** 当前用户是否已有缓存的认证中心会话（白模工作台免登录） */
    v2bSessionStatus: (req, res) => {
      response.success(res, { ready: !!authService.getStoredV2bSession(db, req.user.id) });
    },

    /** 白模工作台会话重建：输入认证中心账号密码，静默缓存会话（不改平台登录态） */
    v2bLogin: async (req, res) => {
      try {
        const body = req.body || {};
        const r = await authService.v2bSessionLogin(db, log, cfg, req.user.id, {
          mode: body.org_code ? 'enterprise' : 'platform',
          org_code: body.org_code,
          username: body.username,
          password: body.password,
        });
        if (!r.ok) {
          return response.error(res, r.status || 401, r.status === 401 ? 'UNAUTHORIZED' : 'BAD_REQUEST', r.error);
        }
        // 同域部署：会话同时下发给浏览器（iframe 免登录）
        if (r.v2bSession) {
          res.cookie('v2b_session', r.v2bSession, {
            path: '/',
            maxAge: 12 * 3600 * 1000,
            sameSite: 'lax',
            secure: req.protocol === 'https',
            httpOnly: true,
          });
        }
        response.success(res, { ready: true, user: r.user });
      } catch (err) {
        log.error('v2b login', { error: err.message });
        response.internalError(res, err.message);
      }
    },
  };
}

module.exports = routes;
