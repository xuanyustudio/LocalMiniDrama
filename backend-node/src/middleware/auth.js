/**
 * 认证中间件：
 * - authRequired：所有业务接口必须携带 Bearer Token（兼容 ?token= 供 <a> 下载链接使用）
 * - requireAdmin：管理员接口（用户管理等）
 * - checkOwnership(table)：单资源所有权校验（user_id 不符一律 404，不泄露存在性）
 */
const response = require('../response');
const authService = require('../services/authService');
const { runWithUser } = require('../context/userContext');

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  if (req.query && req.query.token) return String(req.query.token).trim();
  // Cookie（白模工作台 iframe 子资源请求无法带 Authorization/查询参数，登录态经 lmd_token Cookie 传递）
  const cookie = req.headers.cookie || '';
  const m = cookie.match(/(?:^|;\s*)lmd_token=([^;]+)/);
  if (m) return decodeURIComponent(m[1]).trim();
  return '';
}

function create(db, cfg, log) {
  authService.initSecret(cfg);

  function authRequired(req, res, next) {
    const token = extractToken(req);
    if (!token) return response.error(res, 401, 'UNAUTHORIZED', '请先登录');
    const payload = authService.verifyToken(token);
    if (!payload || !payload.uid) return response.error(res, 401, 'UNAUTHORIZED', '登录已过期，请重新登录');
    const user = authService.getUserById(db, payload.uid);
    if (!user) return response.error(res, 401, 'UNAUTHORIZED', '账号不存在');
    req.user = user;
    // 注入用户上下文：服务层/通用写入库通过 currentUserId() 读取，自动完成数据归属
    runWithUser(user.id, () => next());
  }

  function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') return response.error(res, 403, 'FORBIDDEN', '需要管理员权限');
    next();
  }

  /** 校验 req.params[idParam] 指向的资源属于当前用户（含 episode 间接归属） */
  function checkOwnership(table, idParam = 'id') {
    return (req, res, next) => {
      const id = Number(req.params[idParam]);
      if (!Number.isFinite(id)) return response.notFound(res, '资源不存在');
      let row = null;
      if (table === 'episodes') {
        row = db
          .prepare(
            `SELECT d.user_id AS user_id FROM episodes e JOIN dramas d ON d.id = e.drama_id
             WHERE e.id = ? AND e.deleted_at IS NULL AND d.deleted_at IS NULL`
          )
          .get(id);
      } else {
        row = db.prepare(`SELECT user_id FROM ${table} WHERE id = ? AND deleted_at IS NULL`).get(id);
      }
      if (!row || Number(row.user_id) !== Number(req.user.id)) return response.notFound(res, '资源不存在');
      next();
    };
  }

  return { authRequired, requireAdmin, checkOwnership };
}

module.exports = { create };
