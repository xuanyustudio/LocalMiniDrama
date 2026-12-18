const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const configPaths = [
  path.join(process.cwd(), 'configs', 'config.yaml'),
  path.join(process.cwd(), 'config.yaml'),
  path.join(__dirname, '..', '..', 'configs', 'config.yaml'),
];

/**
 * 环境变量覆盖（部署时改 .env 重启容器即可，无需重建镜像）：
 *   STORAGE_BASE_URL    媒体外链前缀（如 http://192.168.110.121:5679/static 或 https://域名/static）
 *   STORAGE_LOCAL_PATH  媒体本地目录
 *   AUTH_CENTER_URL     认证中心 / 白模工作台地址
 *   PORT                服务端口
 */
function applyEnvOverrides(cfg) {
  const env = process.env || {};
  if (env.STORAGE_BASE_URL || env.STORAGE_LOCAL_PATH) {
    cfg.storage = cfg.storage || {};
    if (env.STORAGE_BASE_URL) cfg.storage.base_url = String(env.STORAGE_BASE_URL).trim();
    if (env.STORAGE_LOCAL_PATH) cfg.storage.local_path = String(env.STORAGE_LOCAL_PATH).trim();
  }
  if (env.AUTH_CENTER_URL) {
    cfg.auth = cfg.auth || {};
    cfg.auth.base_url = String(env.AUTH_CENTER_URL).trim();
  }
  if (env.PORT) {
    cfg.app = cfg.app || {};
    cfg.app.port = Number(env.PORT) || cfg.app.port;
  }
  return cfg;
}

function loadConfig() {
  let raw = null;
  for (const p of configPaths) {
    if (fs.existsSync(p)) {
      raw = fs.readFileSync(p, 'utf8');
      break;
    }
  }
  if (!raw) {
    throw new Error('Config file not found: configs/config.yaml');
  }
  const parsed = yaml.load(raw);
  if (!parsed?.app?.name) {
    throw new Error('Invalid config: missing app section');
  }
  return applyEnvOverrides(parsed);
}

module.exports = { loadConfig };
