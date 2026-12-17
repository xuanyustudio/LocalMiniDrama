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

    /** 白模工作台代理嵌入地址 + 端口存活状态（独立端口模式；上云时可用 env V2B_PROXY_PORT + 网关暴露该端口） */
    v2bEmbedUrl: async (req, res) => {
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
      response.success(res, { url: proto + '://' + (req.hostname || 'localhost') + ':' + port, ready, port });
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
        response.success(res, { ready: true, user: r.user });
      } catch (err) {
        log.error('v2b login', { error: err.message });
        response.internalError(res, err.message);
      }
    },
  };
}

module.exports = routes;
