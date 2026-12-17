const response = require('../response');
const authService = require('../services/authService');

function routes(db, log) {
  return {
    /** 登录：mode = 'platform'（账号+密码）| 'enterprise'（企业编码+账号+密码） */
    login: (req, res) => {
      try {
        const body = req.body || {};
        const result = authService.login(db, log, {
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

    /** 管理员：用户列表 */
    listUsers: (req, res) => {
      try {
        response.success(res, authService.listUsers(db));
      } catch (err) {
        log.error('admin listUsers', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    /** 管理员：创建用户（企业用户带 org_code） */
    createUser: (req, res) => {
      try {
        const result = authService.createUser(db, log, req.body || {});
        if (!result.ok) return response.badRequest(res, result.error);
        response.created(res, result.user);
      } catch (err) {
        log.error('admin createUser', { error: err.message });
        response.internalError(res, err.message);
      }
    },
  };
}

module.exports = routes;
