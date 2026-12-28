// loopling 视频接口（只有视频）：https://loopling.ai/developers/docs
const { randomUUID } = require('node:crypto');
const { normalizeBearerApiKey } = require('./openaiCompat');

const BASE = 'https://loopling.ai/v1';
const VIDEOS = '/video/generations';
/**
 * 任务受理前，provider_task_id 里存的是「提交单」：幂等键 + 请求体。
 * 断线、重启后或点「继续查询」时按原样重发，接口会返回同一个任务，不会重复计费。
 */
const SLIP = 'loopling-submit:';

function isLoopling(config) {
  return String(config?.api_protocol || config?.provider || '').trim().toLowerCase() === 'loopling';
}

/** 这次请求明确未受理、未计费。409、500、网关页面和断线不在此列，结果未知 */
class Refusal extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function api(config, path, init = {}) {
  // 密钥只发往 loopling.ai
  if (String(config.base_url || '').trim().replace(/\/+$/, '') !== BASE) {
    throw new Refusal(`loopling 的 Base URL 须为 ${BASE}`);
  }
  const res = await fetch(BASE + path, {
    ...init,
    headers: { Authorization: 'Bearer ' + normalizeBearerApiKey(config.api_key), ...init.headers },
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch (_) {}
  if (res.ok && data) return data;
  const { type, message } = data?.error || {};
  if (type && message && ![409, 500].includes(res.status)) {
    throw new Refusal(`loopling 拒绝了请求（HTTP ${res.status}）：${String(message).slice(0, 400)}`, res.status);
  }
  throw new Error(`HTTP ${res.status}`);
}

/** 当前在售的视频模型及各自的限制 */
async function videoModels(config) {
  const { data } = await api(config, '/models');
  return data.filter((m) => m.type === 'video' && m.available !== false);
}

/** 上传排队：接口限制同一密钥同时上传的数量，批量生成时各分镜的图片逐张传 */
let uploads = Promise.resolve();
function upload(config, form) {
  const done = uploads.then(() => api(config, '/files', { method: 'POST', body: form }));
  uploads = done.catch(() => {});
  return done;
}

/** 公网图片直接传链接；本地图片先上传，换成 file_… id */
async function toInput(config, raw, readImage) {
  const image = String((await readImage(raw)) || '');
  if (/^https?:\/\//i.test(image)) return image;
  const inline = /^data:([^;,]+);base64,/.exec(image);
  if (!inline) throw new Error(`读取不到图片 ${raw}`);
  const form = new FormData();
  form.append('file', new Blob([Buffer.from(image.slice(inline[0].length), 'base64')], { type: inline[1] }), 'image');
  const { id } = await upload(config, form);
  // 没有文件 ID 就不提交：少了图的请求会变成付费的文生视频
  if (!id) throw new Error('上传图片后没有收到文件 ID');
  return id;
}

/** 准备请求体，返回提交单；真正提交在 poll 里，此时提交单已由 videoService 存入数据库 */
async function generate(config, log, model, prompt, opts, readImage) {
  try {
    const card = (await videoModels(config)).find((m) => m.id === model);
    if (!card) throw new Error(`当前没有在售的视频模型 ${model}，请在 AI 配置里「拉取在线模型」`);
    const { min, max } = card.constraints.duration_seconds;
    const wanted = Number(opts.duration) || 5;
    const duration = Math.min(max, Math.max(min, Math.round(wanted)));
    if (duration !== wanted) log.info('[loopling] 时长按模型范围调整', { model, wanted, duration });
    const body = {
      model,
      prompt,
      duration,
      resolution: opts.resolution || undefined,
      aspect_ratio: opts.aspect_ratio || undefined,
      seed: opts.seed ?? undefined,
      metadata: { client: 'LocalMiniDrama' },
    };
    const first = opts.first_frame_url || opts.image_url;
    const last = opts.last_frame_url;
    const refs = (opts.reference_urls || []).filter(Boolean);
    // 首尾帧和参考图只能二选一。批量全能和自由画布会把第一张参考图同时填进首帧，这时按参考图提交
    if (refs.length && (!first || (!last && refs.length > 1 && refs[0] === first))) {
      body.reference_image_urls = [];
      for (const ref of refs) body.reference_image_urls.push(await toInput(config, ref, readImage));
    } else {
      if (first) body.first_frame_url = await toInput(config, first, readImage);
      if (last) body.last_frame_url = await toInput(config, last, readImage);
    }
    return { task_id: SLIP + JSON.stringify({ key: randomUUID(), body }) };
  } catch (e) {
    return { error: `loopling 任务未提交，未计费。${e.message}` };
  }
}

async function poll(db, log, config, videoGenId, taskId, maxAttempts, intervalMs) {
  const remember = (value) =>
    db?.prepare('UPDATE video_generations SET provider_task_id = ? WHERE id = ?').run(value, videoGenId);
  let slip = taskId.startsWith(SLIP) ? JSON.parse(taskId.slice(SLIP.length)) : null;
  let until = Date.now() + maxAttempts * intervalMs;
  for (;;) {
    let wait = intervalMs;
    // 发出过一次的提交单可能已被受理，之后再被拒绝也不能当作未受理
    const resent = Boolean(slip?.sent);
    try {
      let job;
      if (slip) {
        slip.sent = true;
        remember(SLIP + JSON.stringify(slip));
        job = await api(config, VIDEOS, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': slip.key },
          body: JSON.stringify(slip.body),
        });
        if (!job.id) throw new Error('返回内容没有任务 ID');
        taskId = job.id;
        slip = null;
        remember(taskId);
      } else {
        job = await api(config, `${VIDEOS}/${encodeURIComponent(taskId)}`);
      }
      if (job.status === 'succeeded') {
        log.info('[loopling] 完成', { video_gen_id: videoGenId, task_id: taskId, usd_payg_charged: job.usd_payg_charged });
        return job.video?.url ? { video_url: job.video.url } : { error: `loopling 任务 ${taskId} 的成片已不可用` };
      }
      if (job.status === 'failed') {
        return { error: `loopling 生成失败，未计费：${String(job.error?.message || '').slice(0, 400)}` };
      }
      if (job.status === 'cancelled') return { error: 'loopling 任务已取消，未计费' };
      // 接口给出的最晚结束时间，可能晚于本项目的轮询上限
      until = Math.max(until, Date.parse(job.deadline_at) + 60000 || 0);
      wait = Math.max(intervalMs, (job.estimated_seconds || 0) * 100);
    } catch (e) {
      const busy = [429, 502, 503].includes(e.status) && (resent || !slip);
      if (e instanceof Refusal && !busy) {
        if (slip && !resent) remember(null);
        return { error: e.message };
      }
      log.warn('[loopling] 暂无结果，稍后再查', { video_gen_id: videoGenId, error: e.message });
    }
    const left = until - Date.now();
    if (left <= 0) {
      const state = slip ? '提交结果未确认，可能已受理' : `任务 ${taskId} 还没有结束`;
      return { error: `loopling ${state}。请稍后点「继续查询」，不要重新生成，以免重复计费` };
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(wait, left)));
  }
}

module.exports = { isLoopling, videoModels, generate, poll, checkKey: (config) => api(config, '/me') };
