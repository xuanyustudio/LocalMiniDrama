/**
 * 用户认证服务：登录委托给 hai-v2b 认证中心（多租户：平台登录 / 企业登录）。
 *
 * - 本系统不管理用户与密码：账号、企业、角色全部在认证中心维护（系统间数据隔离）
 * - 首次登录自动落地「影子账号」（users 表仅存 映射+显示信息，用于本系统数据隔离的 user_id 归属）
 * - 会话：本系统自签 JWT（12 小时，与认证中心会话时长一致）；角色映射 platform/admin→admin，maker/viewer→user
 * - 平台管理员登录时，历史无主数据自动划归该账号（幂等）
 * - 认证中心地址：config.yaml auth.base_url，可用环境变量 AUTH_CENTER_URL 覆盖
 */
const jwt = require('jsonwebtoken');

let cachedSecret = null;

// v2b 角色 → 平台角色（v2.1.0 起：platform/admin/maker/viewer/source_creator）
const ROLE_MAP = { platform: 'admin', admin: 'admin', maker: 'user', viewer: 'user', source_creator: 'user' };

// 认证中心会话缓存（uid → { value, expires }）：白模工作台同源代理注入用，仅内存
const v2bSessionStore = new Map();

function getStoredV2bSession(db, uid) {
  // 内存优先，未命中查数据库（后端重启不丢）
  const s = v2bSessionStore.get(Number(uid));
  if (s && s.expires > Date.now()) return s.value;
  try {
    const row = db.prepare('SELECT v2b_session, v2b_session_expires FROM users WHERE id = ?').get(Number(uid));
    if (row && row.v2b_session && row.v2b_session_expires > Date.now()) {
      v2bSessionStore.set(Number(uid), { value: row.v2b_session, expires: row.v2b_session_expires });
      return row.v2b_session;
    }
  } catch (_) {}
  return null;
}

/**
 * 白模会话剩余有效期（秒）；无会话或已过期返回 0。
 * 前端据此在临期/过期时提示并弹窗重新登录，而不是让用户在 iframe 里手动登录
 * （v2b 的登录会把平台注入的会话作废）。
 */
function getV2bSessionRemainingSeconds(db, uid) {
  const id = Number(uid);
  let expires = 0;
  const s = v2bSessionStore.get(id);
  if (s && s.expires) expires = s.expires;
  if (!expires) {
    try {
      const row = db.prepare('SELECT v2b_session, v2b_session_expires FROM users WHERE id = ?').get(id);
      if (row && row.v2b_session && row.v2b_session_expires) expires = row.v2b_session_expires;
    } catch (_) {}
  }
  const left = (Number(expires) || 0) - Date.now();
  return left > 0 ? Math.floor(left / 1000) : 0;
}

const BACKFILL_TABLES = [
  'dramas',
  'short_films',
  'character_libraries',
  'scene_libraries',
  'prop_libraries',
  'image_generations',
  'video_generations',
  'assets',
];

function resolveDataDir(cfg) {
  const dbPath = cfg?.database?.path || './data/drama_generator.db';
  const dir = require('path').isAbsolute(dbPath)
    ? require('path').dirname(dbPath)
    : require('path').join(process.cwd(), require('path').dirname(dbPath));
  return dir;
}

function initSecret(cfg) {
  if (cachedSecret) return cachedSecret;
  const fs = require('fs');
  const dir = resolveDataDir(cfg);
  fs.mkdirSync(dir, { recursive: true });
  const file = require('path').join(dir, 'auth_secret.key');
  if (fs.existsSync(file)) {
    cachedSecret = fs.readFileSync(file, 'utf8').trim();
  } else {
    cachedSecret = require('crypto').randomBytes(48).toString('hex');
    fs.writeFileSync(file, cachedSecret, { mode: 0o600 });
  }
  return cachedSecret;
}

function authBaseUrl(cfg) {
  return String(process.env.AUTH_CENTER_URL || cfg?.auth?.base_url || 'https://v2b.imar.xin').replace(/\/+$/, '');
}

function publicUser(row) {
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name || row.username,
    role: row.role || 'user',
    org_code: row.org_code || '',
  };
}

/** 影子账号：存在则同步显示信息与角色，不存在则创建（无本地密码） */
function upsertShadowUser(db, { username, org_code, display_name, role }, log) {
  const now = new Date().toISOString();
  // 查询不排除软删记录：users 上有 (username, org_code) 唯一索引，先查软删行并恢复，避免 INSERT 撞索引导致登录失败
  let row = db
    .prepare("SELECT * FROM users WHERE username = ? AND org_code IS ? ORDER BY deleted_at IS NOT NULL ASC, id ASC LIMIT 1")
    .get(username, org_code);
  if (!row) {
    try {
      const info = db
        .prepare(
          `INSERT INTO users (username, password_hash, display_name, role, org_code, created_at, updated_at)
           VALUES (?, '', ?, ?, ?, ?, ?)`
        )
        .run(username, display_name, role, org_code, now, now);
      row = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    } catch (e) {
      // 并发或历史数据导致唯一约束冲突：回查一次并复用该账号
      row = db
        .prepare('SELECT * FROM users WHERE username = ? AND org_code IS ? ORDER BY id ASC LIMIT 1')
        .get(username, org_code);
      if (!row) throw e;
      log && log.warn && log.warn('shadow user insert conflict, reused existing row', { uid: row.id, username, org_code });
    }
  }
  if (row && row.deleted_at) {
    db.prepare('UPDATE users SET deleted_at = NULL, updated_at = ? WHERE id = ?').run(now, row.id);
    row = db.prepare('SELECT * FROM users WHERE id = ?').get(row.id);
  }
  if (row && (row.display_name !== display_name || row.role !== role)) {
    db.prepare('UPDATE users SET display_name = ?, role = ?, updated_at = ? WHERE id = ?').run(display_name, role, now, row.id);
    row = db.prepare('SELECT * FROM users WHERE id = ?').get(row.id);
  }
  // 平台管理员登录时，历史无主数据划归该账号（幂等）
  if (!org_code && role === 'admin') {
    for (const t of BACKFILL_TABLES) {
      try {
        db.prepare(`UPDATE ${t} SET user_id = ? WHERE user_id IS NULL`).run(row.id);
      } catch (_) {}
    }
  }
  return row;
}

/** v2b POST 必须带的头（check_origin 中间件要求 x-v2b: studio） */
const V2B_JSON_HEADERS = { 'Content-Type': 'application/json', 'x-v2b': 'studio' };

function readSetCookies(res) {
  return typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie') || ''];
}

/** 把 Set-Cookie 数组拼成请求头用的 Cookie 串（服务端后续调用 /api/me、/api/auth/switch） */
function cookieHeaderFrom(setCookies) {
  return (setCookies || [])
    .map((c) => String(c || '').split(';')[0])
    .filter((c) => c && c.includes('='))
    .join('; ');
}

/**
 * 认证中心登录（v2b v2.1.0+：Casdoor 统一登录）
 *
 * 旧接口 POST /api/login 已删除，新流程：
 *   1. POST /api/auth/login {username,password} → 建立会话（可能返回 choose：双身份）
 *   2. 双身份时优先切到企业身份：POST /api/auth/switch {code,role}
 *   3. GET /api/me 取用户信息（企业与角色）
 *
 * 企业编码不再由调用方传入，Casdoor 组织名即企业编码。
 */
async function remoteLogin(cfg, { uname, password }, log) {
  if (!uname || !password) return { ok: false, status: 400, error: '请输入账号和密码' };
  const base = authBaseUrl(cfg);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: V2B_JSON_HEADERS,
      body: JSON.stringify({ username: uname, password }),
      signal: controller.signal,
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      log && log.warn && log.warn('auth center login rejected', {
        status: res.status,
        detail: body?.detail || body?.message || body,
        username: uname,
      });
      const msg =
        body?.detail ||
        (res.status === 401
          ? '账号或密码有误，或账号已停用'
          : res.status === 429
            ? '登录请求过于频繁，请稍后再试'
            : '认证中心登录失败，请稍后重试');
      return { ok: false, status: res.status === 401 ? 401 : res.status === 429 ? 429 : 502, error: msg };
    }

    let setCookies = readSetCookies(res);

    // 双身份（平台管理员 + 企业管理员）：优先用企业身份，白模工作台需要企业上下文
    const choices = Array.isArray(body?.choose) ? body.choose : [];
    if (choices.length > 1) {
      const target = choices.find((c) => c && c.side === 'enterprise') || choices[0];
      if (target) {
        try {
          const sw = await fetch(base + '/api/auth/switch', {
            method: 'POST',
            headers: { ...V2B_JSON_HEADERS, Cookie: cookieHeaderFrom(setCookies) },
            body: JSON.stringify({ code: String(target.code || ''), role: String(target.role || '') }),
            signal: controller.signal,
          });
          if (sw.ok) {
            const fresh = readSetCookies(sw);
            if (cookieHeaderFrom(fresh)) setCookies = fresh;
            log && log.info && log.info('auth center switched identity', {
              username: uname,
              code: target.code,
              role: target.role,
            });
          }
        } catch (e) {
          log && log.warn && log.warn('auth center switch identity failed', { error: e.message });
        }
      }
    }

    // 取用户信息（企业编码 / 用户名 / 角色）
    const cookie = cookieHeaderFrom(setCookies);
    const meRes = await fetch(base + '/api/me', { headers: cookie ? { Cookie: cookie } : {}, signal: controller.signal });
    const me = await meRes.json().catch(() => null);
    if (!meRes.ok || !me) {
      log && log.warn && log.warn('auth center /api/me failed', {
        status: meRes.status,
        detail: me?.detail || me,
      });
      return { ok: false, status: 502, error: '认证中心未返回用户信息，请稍后重试' };
    }

    return { ok: true, user: me, setCookies };
  } catch (e) {
    if (e.name === 'AbortError') return { ok: false, status: 504, error: '认证中心响应超时，请稍后重试' };
    log.error('auth center unreachable', { base, error: e.message });
    return { ok: false, status: 502, error: '认证中心不可达，请稍后重试' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 捕获认证中心会话 Cookie（内存 + 数据库双写，12 小时与认证中心一致）
 * @returns {string|null} 会话值（供路由层下发给浏览器，同源部署时 iframe 免登录用）
 */
function captureV2bSession(db, uid, setCookies) {
  try {
    for (const c of setCookies || []) {
      const m = String(c).match(/v2b_session=([^;\s]+)/i);
      if (m) {
        const expires = Date.now() + 12 * 3600 * 1000;
        v2bSessionStore.set(uid, { value: m[1], expires });
        db.prepare('UPDATE users SET v2b_session = ?, v2b_session_expires = ? WHERE id = ?').run(m[1], expires, uid);
        return m[1];
      }
    }
  } catch (_) {}
  return null;
}

async function login(db, log, cfg, { mode, org_code, username, password }) {
  const uname = String(username || '').trim();

  // Casdoor 统一登录后，企业编码由认证中心按组织自动判定，不再需要前端传
  const remote = await remoteLogin(cfg, { uname, password: String(password || '') }, log);
  if (!remote.ok) return remote;
  const body = remote.user;

  const extRole = String(body?.role || 'viewer');
  const role = ROLE_MAP[extRole] || 'user';
  const user = upsertShadowUser(db, {
    username: String(body?.username || uname),
    org_code: String(body?.code ?? ''),
    display_name: String(body?.displayName || body?.name || uname),
    role,
  }, log);
  const v2bSession = captureV2bSession(db, user.id, remote.setCookies);
  const token = jwt.sign({ uid: user.id, role: user.role }, cachedSecret, { expiresIn: '12h' });
  log.info('user login via auth center', { uid: user.id, username: uname, org_code: user.org_code, ext_role: extRole });
  return { ok: true, token, user: publicUser(user), v2bSession };
}

/** 白模工作台会话重建：当前平台用户输入认证中心账号密码，重建并缓存会话（不改平台登录态） */
async function v2bSessionLogin(db, log, cfg, uid, { mode, org_code, username, password }) {
  const uname = String(username || '').trim();
  const remote = await remoteLogin(cfg, { uname, password: String(password || '') }, log);
  if (!remote.ok) return remote;
  const v2bSession = captureV2bSession(db, uid, remote.setCookies);
  log.info('v2b session captured for platform user', { uid, username: uname, ext_role: remote.user?.role });
  return { ok: true, user: remote.user, v2bSession };
}

/** 清掉本地缓存的认证中心会话（内存 + 数据库） */
function clearV2bSession(db, uid) {
  const id = Number(uid);
  try {
    v2bSessionStore.delete(id);
  } catch (_) {}
  try {
    db.prepare('UPDATE users SET v2b_session = NULL, v2b_session_expires = NULL WHERE id = ?').run(id);
  } catch (_) {}
}

/**
 * 调认证中心 /api/logout 注销服务端会话（v2b 会返回可选 Casdoor 全局退出地址）。
 * 失败不影响平台退出流程。
 */
async function remoteLogout(cfg, sessionToken, log) {
  if (!sessionToken) return { ok: true, logoutUrl: '' };
  const base = authBaseUrl(cfg);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(base + '/api/logout', {
      method: 'POST',
      headers: { ...V2B_JSON_HEADERS, Cookie: 'v2b_session=' + encodeURIComponent(sessionToken) },
      signal: controller.signal,
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      log && log.warn && log.warn('auth center logout rejected', { status: res.status, detail: body?.detail || body });
      return { ok: false, logoutUrl: '' };
    }
    return { ok: true, logoutUrl: String(body?.logout_url || '') };
  } catch (e) {
    log && log.warn && log.warn('auth center logout failed', { base, error: e.message });
    return { ok: false, logoutUrl: '' };
  } finally {
    clearTimeout(timer);
  }
}

/** 平台退出：注销认证中心会话 → 清本地缓存（无论认证中心是否成功都清） */
async function logout(db, log, cfg, uid) {
  const token = getStoredV2bSession(db, uid);
  let logoutUrl = '';
  if (token) {
    const r = await remoteLogout(cfg, token, log);
    if (r.logoutUrl) logoutUrl = r.logoutUrl;
  }
  clearV2bSession(db, uid);
  log && log.info && log.info('user logout', { uid: Number(uid), v2b_logout: !!token });
  return { ok: true, logoutUrl };
}

function verifyToken(token) {
  if (!cachedSecret || !token) return null;
  try {
    return jwt.verify(String(token), cachedSecret);
  } catch (_) {
    return null;
  }
}

function getUserById(db, id) {
  const row = db.prepare(`SELECT * FROM users WHERE id = ? AND deleted_at IS NULL`).get(Number(id));
  return row ? publicUser(row) : null;
}

module.exports = { initSecret, login, logout, verifyToken, getUserById, authBaseUrl, getStoredV2bSession, getV2bSessionRemainingSeconds, v2bSessionLogin };
