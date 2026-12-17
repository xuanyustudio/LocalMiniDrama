/**
 * 首次启动播种默认 AI 厂商配置：私有化 HAI 网关（图片 / 分镜图 / 视频）。
 *
 * 幂等：某 service_type 已存在任何未删除配置时跳过，不覆盖用户自己的选择。
 * Key / BaseURL 可用环境变量覆盖（云部署换 Key 不用改代码）：
 *   HAI_API_KEY、HAI_API_BASE
 */
const DEFAULT_HAI_BASE = 'http://36.138.206.92:60788/mgpu-node3-prod/hai/api/v1';
const DEFAULT_HAI_KEY = 'hai_EtajHJDeADfM2B-SoQJYd3Xs07auL9a901rWgIsrrY4';

const SEED_TARGETS = [
  { service_type: 'image', models: ['MinimaxH3ImageEdit'] },
  { service_type: 'storyboard_image', models: ['MinimaxH3ImageEdit'] },
  { service_type: 'video', models: ['VideoMinimaxH3I2v'] },
];

const DISPLAY_NAME = '私有化 HAI 网关';

function seedDefaultAiConfigs(db, log) {
  const base = String(process.env.HAI_API_BASE || DEFAULT_HAI_BASE).replace(/\/$/, '');
  const key = String(process.env.HAI_API_KEY || DEFAULT_HAI_KEY);
  const now = new Date().toISOString();

  let seeded = 0;
  for (const t of SEED_TARGETS) {
    const existing = db
      .prepare('SELECT id FROM ai_service_configs WHERE service_type = ? AND deleted_at IS NULL LIMIT 1')
      .get(t.service_type);
    if (existing) continue;

    db.prepare(
      `INSERT INTO ai_service_configs
         (service_type, provider, api_protocol, name, base_url, api_key, model, default_model,
          endpoint, query_endpoint, priority, is_default, is_active, settings, created_at, updated_at)
       VALUES (?, 'migu', 'hai', ?, ?, ?, ?, ?, '', '', 100, 1, 1, NULL, ?, ?)`
    ).run(t.service_type, DISPLAY_NAME, base, key, JSON.stringify(t.models), t.models[0], now, now);
    seeded += 1;
    if (log) log.info('Seeded default AI config', { service_type: t.service_type, provider: 'migu' });
  }
  if (seeded > 0) {
    console.log(`[seed] 已播种默认厂商配置（私有化 HAI 网关）x ${seeded}`);
  }
  return seeded;
}

module.exports = { seedDefaultAiConfigs };
