/**
 * 用户认证服务：平台登录（账号+密码）/ 企业登录（企业编码+账号+密码）。
 * - 密码：crypto.scrypt + 随机盐，存 `salt:hash`
 * - 会话：JWT（HS256，30 天），密钥持久化在 data/auth_secret.key（重启不失效）
 * - 内置管理员：admin / admin123（平台登录，role=admin），首次启动自动播种
 * - 历史数据回填：播种时把无主资源划归管理员
 */
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');

let cachedSecret = null;

function resolveDataDir(cfg) {
  const dbPath = cfg?.database?.path || './data/drama_generator.db';
  return path.isAbsolute(dbPath) ? path.dirname(dbPath) : path.join(process.cwd(), path.dirname(dbPath));
}

function initSecret(cfg) {
  if (cachedSecret) return cachedSecret;
  const dir = resolveDataDir(cfg);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'auth_secret.key');
  if (fs.existsSync(file)) {
    cachedSecret = fs.readFileSync(file, 'utf8').trim();
  } else {
    cachedSecret = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(file, cachedSecret, { mode: 0o600 });
  }
  return cachedSecret;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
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

/** 首次启动播种内置管理员，并把历史无主数据划归管理员（幂等） */
function ensureSeedAdmin(db) {
  const row = db
    .prepare(`SELECT id FROM users WHERE username = 'admin' AND org_code = '' AND deleted_at IS NULL LIMIT 1`)
    .get();
  let adminId = row ? row.id : null;
  if (!adminId) {
    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO users (username, password_hash, display_name, role, org_code, created_at, updated_at)
         VALUES ('admin', ?, '管理员', 'admin', '', ?, ?)`
      )
      .run(hashPassword('admin123'), now, now);
    adminId = info.lastInsertRowid;
  }
  for (const t of BACKFILL_TABLES) {
    try {
      db.prepare(`UPDATE ${t} SET user_id = ? WHERE user_id IS NULL`).run(adminId);
    } catch (_) {
      /* 表可能不存在（按迁移顺序兜底），忽略 */
    }
  }
  return adminId;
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

function login(db, log, { mode, org_code, username, password }) {
  const uname = String(username || '').trim();
  const org = String(org_code || '').trim();
  if (!uname || !password) return { ok: false, status: 400, error: '请输入账号和密码' };
  if (mode === 'enterprise' && !org) return { ok: false, status: 400, error: '请输入企业编码' };
  const row = db
    .prepare(`SELECT * FROM users WHERE username = ? AND org_code = ? AND deleted_at IS NULL`)
    .get(uname, mode === 'enterprise' ? org : '');
  if (!row || !verifyPassword(password, row.password_hash)) {
    return {
      ok: false,
      status: 401,
      error: mode === 'enterprise' ? '企业编码、账号或密码错误' : '账号或密码错误',
    };
  }
  const token = jwt.sign({ uid: row.id, role: row.role || 'user' }, cachedSecret, { expiresIn: '30d' });
  log.info('user login', { uid: row.id, username: uname, mode: mode || 'platform' });
  return { ok: true, token, user: publicUser(row) };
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

function createUser(db, log, { username, password, display_name, role, org_code }) {
  const uname = String(username || '').trim();
  const org = String(org_code || '').trim();
  if (!uname || !password) return { ok: false, error: '账号和密码必填' };
  if (String(password).length < 6) return { ok: false, error: '密码至少 6 位' };
  if (role && !['admin', 'user'].includes(role)) return { ok: false, error: 'role 只能是 admin 或 user' };
  const dup = db
    .prepare(`SELECT id FROM users WHERE username = ? AND org_code = ? AND deleted_at IS NULL`)
    .get(uname, org);
  if (dup) {
    return { ok: false, error: org ? `企业「${org}」下账号已存在` : '账号已存在' };
  }
  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO users (username, password_hash, display_name, role, org_code, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(uname, hashPassword(password), String(display_name || '').trim(), role === 'admin' ? 'admin' : 'user', org, now, now);
  const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(info.lastInsertRowid);
  log.info('user created', { uid: row.id, username: uname, org_code: org, role: row.role });
  return { ok: true, user: publicUser(row) };
}

function listUsers(db) {
  return db
    .prepare(`SELECT id, username, display_name, role, org_code, created_at FROM users WHERE deleted_at IS NULL ORDER BY id ASC`)
    .all();
}

module.exports = { initSecret, ensureSeedAdmin, hashPassword, verifyPassword, login, verifyToken, getUserById, createUser, listUsers };
