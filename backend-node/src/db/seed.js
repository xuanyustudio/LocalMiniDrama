/**
 * 首次启动播种默认 AI 厂商配置：
 *   - 图片 / 分镜图 / 视频：私有化 H3（HAI 网关）
 *   - 文本对话：私有化 qwen（OpenAI 兼容的 strata 接口）
 *   - 视频：HappyWan（千问AI平台，DashScope 异步协议；Base/Key/模型可用环境变量覆盖）
 *
 * 幂等：某 service_type 已存在任何未删除配置时跳过，不覆盖用户自己的选择；
 *       HappyWan 按「名称」判重，已存在则不重复插入。
 * Key / BaseURL 可用环境变量覆盖（云部署换 Key 不用改代码）：
 *   HAI_API_KEY / HAI_API_BASE        图片、分镜图、视频（H3）
 *   TEXT_API_KEY / TEXT_API_BASE / TEXT_MODEL   文本对话
 *   HAPPYWAN_API_KEY / HAPPYWAN_API_BASE / HAPPYWAN_MODEL   视频（HappyWan）
 */
const DEFAULT_HAI_BASE = 'http://36.138.206.92:60788/mgpu-node3-prod/hai/api/v1';
const DEFAULT_HAI_KEY = 'hai_EtajHJDeADfM2B-SoQJYd3Xs07auL9a901rWgIsrrY4';

const DEFAULT_TEXT_BASE = 'http://36.138.206.92:60788/strata/v1';
const DEFAULT_TEXT_KEY = 'sk-strata-zNtY-FbRGsHklsqVUGbkE5YseqLk5Stq';
const DEFAULT_TEXT_MODEL = 'qwen3.8-flash-next-iq3_s';

const H3_TARGETS = [
  { service_type: 'image', models: ['MinimaxH3ImageEdit'] },
  { service_type: 'storyboard_image', models: ['MinimaxH3ImageEdit'] },
  { service_type: 'video', models: ['VideoMinimaxH3I2v'] },
];

const DISPLAY_NAME = 'H3 私有化';
const TEXT_DISPLAY_NAME = 'qwen';

// HappyWan（千问AI平台）：DashScope 异步视频协议，Base 不能带 /api/v1
const DEFAULT_HAPPYWAN_BASE = 'https://cn-beijing.maas.qianwenaiapi.com';
const DEFAULT_HAPPYWAN_MODEL = 'happywan';
const HAPPYWAN_NAME = 'HappyWan';
const HAPPYWAN_VIDEO_ENDPOINT = '/api/v1/services/aigc/video-generation/video-synthesis';
const HAPPYWAN_TASK_ENDPOINT = '/api/v1/tasks/{taskId}';

function seedDefaultAiConfigs(db, log) {
  const base = String(process.env.HAI_API_BASE || DEFAULT_HAI_BASE).replace(/\/$/, '');
  const key = String(process.env.HAI_API_KEY || DEFAULT_HAI_KEY);
  const now = new Date().toISOString();

  let seeded = 0;

  // ── 图片 / 分镜图 / 视频：私有化 H3 ──────────────────
  for (const t of H3_TARGETS) {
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

  // ── 文本对话：私有化 qwen（OpenAI 兼容）─────────────────
  const hasText = db
    .prepare("SELECT id FROM ai_service_configs WHERE service_type = 'text' AND deleted_at IS NULL LIMIT 1")
    .get();
  if (!hasText) {
    const textBase = String(process.env.TEXT_API_BASE || DEFAULT_TEXT_BASE).replace(/\/$/, '');
    const textKey = String(process.env.TEXT_API_KEY || DEFAULT_TEXT_KEY);
    const textModel = String(process.env.TEXT_MODEL || DEFAULT_TEXT_MODEL);
    db.prepare(
      `INSERT INTO ai_service_configs
         (service_type, provider, api_protocol, name, base_url, api_key, model, default_model,
          endpoint, query_endpoint, priority, is_default, is_active, settings, created_at, updated_at)
       VALUES ('text', '私有化', '', ?, ?, ?, ?, ?, '', '', 100, 1, 1, NULL, ?, ?)`
    ).run(TEXT_DISPLAY_NAME, textBase, textKey, JSON.stringify([textModel]), textModel, now, now);
    seeded += 1;
    if (log) log.info('Seeded default text AI config', { provider: '私有化', model: textModel });
  }

  // ── 视频：HappyWan（千问AI平台，DashScope 异步任务协议）─────────
  // 不抢默认（is_default=0），只有用户在「AI 配置 / 制作页」显式选择时才用它。
  const hasHappyWan = db
    .prepare("SELECT id FROM ai_service_configs WHERE service_type = 'video' AND name = ? AND deleted_at IS NULL LIMIT 1")
    .get(HAPPYWAN_NAME);
  if (!hasHappyWan) {
    const hwBase = String(process.env.HAPPYWAN_API_BASE || DEFAULT_HAPPYWAN_BASE).replace(/\/$/, '');
    const hwKey = String(process.env.HAPPYWAN_API_KEY || '');
    const hwModel = String(process.env.HAPPYWAN_MODEL || DEFAULT_HAPPYWAN_MODEL);
    db.prepare(
      `INSERT INTO ai_service_configs
         (service_type, provider, api_protocol, name, base_url, api_key, model, default_model,
          endpoint, query_endpoint, priority, is_default, is_active, settings, created_at, updated_at)
       VALUES ('video', 'dashscope', 'dashscope', ?, ?, ?, ?, ?, ?, ?, 90, 0, 1, NULL, ?, ?)`
    ).run(
      HAPPYWAN_NAME,
      hwBase,
      hwKey,
      JSON.stringify([hwModel]),
      hwModel,
      HAPPYWAN_VIDEO_ENDPOINT,
      HAPPYWAN_TASK_ENDPOINT,
      now,
      now
    );
    seeded += 1;
    if (log) log.info('Seeded HappyWan video config', { base: hwBase, model: hwModel, has_key: !!hwKey });
  }

  if (seeded > 0) {
    console.log(`[seed] 已播种默认厂商配置 x ${seeded}`);
  }
  return seeded;
}

module.exports = { seedDefaultAiConfigs };
