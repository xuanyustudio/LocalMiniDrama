const { randomUUID } = require('node:crypto');

const endpoint = 'https://pixelrouter.ai/v1/generations';
const validId = id => typeof id === 'string' && /^live_[a-f0-9-]{36}$/.test(id);
const cap = type => type === 'video' ? 0.8 : 0.1;

function reference(value) {
  if (typeof value !== 'string' || !value.startsWith('https://')) {
    throw new Error('Pixel Router 仅支持 HTTPS 素材链接，不会自动上传本地文件');
  }
  return value;
}

async function request(config, path, body, token) {
  const key = config.api_key?.trim();
  if (!key?.startsWith('pr_live_')) throw Error('请配置 Pixel Router 正式密钥');
  const headers = { Authorization: 'Bearer ' + key };
  if (body) {
    headers['Content-Type'] = 'application/json';
    headers['Idempotency-Key'] = token;
  }
  const response = await fetch(endpoint + path, {
    method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body),
    redirect: 'error', signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw Error('HTTP ' + response.status);
  const job = await response.json();
  if (job.sandbox !== false || !validId(job.id)) throw Error('任务信息无效');
  return job;
}

function completed(job, type) {
  if (job.status !== 'completed' || job.type !== type || !job.model ||
      !job.output?.startsWith('https://') || typeof job.cost_usd !== 'number' ||
      job.cost_usd < 0 || job.cost_usd > cap(type)) {
    return { error: 'Pixel Router 任务失败或返回异常 ' + job.id };
  }
  return { [type + '_url']: job.output };
}

async function poll(config, type, id, maxAttempts = 180, intervalMs = 5000) {
  if (!validId(id)) return { error: 'Pixel Router 任务 ID 无效' };
  try {
    for (let i = 0; i < maxAttempts; i++) {
      const job = await request(config, '/' + id);
      if (job.id !== id) break;
      if (!['pending', 'unknown'].includes(job.status)) return completed(job, type);
      if (i + 1 < maxAttempts) {
        const delay = Math.max(1000, intervalMs, Number(job.retry_after_seconds || 0) * 1000);
        if (!Number.isFinite(delay) || delay > 60000) break;
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  } catch {
    // Keep the existing task ID for recovery, never submit from the poll path.
  }
  return { error: '请先核对 Pixel Router 任务状态再重试 ' + id };
}

async function generate(config, type, model, prompt, opts) {
  const body = { type, model, prompt, aspect_ratio: opts.aspect_ratio, max_cost: cap(type) };
  try {
    if (type === 'image' && opts.reference_image_urls?.length) {
      body.reference_images = opts.reference_image_urls.map(reference);
    }
    if (type === 'video') {
      body.duration = Number(opts.duration || 5);
      if (opts.resolution) body.resolution = opts.resolution;
      const start = opts.first_frame_url || opts.image_url || opts.first_frame_local_path;
      const end = opts.last_frame_url || opts.last_frame_local_path;
      if (start) body.first_frame = reference(start);
      if (end) body.last_frame = reference(end);
      if (opts.reference_urls?.length) body.reference_images = opts.reference_urls.map(reference);
    }
  } catch (e) {
    return { error: e.message };
  }
  const token = randomUUID();
  try {
    const job = await request(config, '', body, token);
    if (!['pending', 'unknown'].includes(job.status)) return completed(job, type);
    if (type === 'video') return { task_id: job.id, status: 'pending' };
    return poll(config, type, job.id);
  } catch {
    return { error: '请检查 Pixel Router 正式密钥与请求状态，避免重复计费 ' + token };
  }
}

module.exports = { generate, poll };
