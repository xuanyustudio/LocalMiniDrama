/**
 * 片库检查（只出报告，不删除、不改库）。
 *
 * 规则（按当前口径）：
 *   1. 分辨率：长边 ≥ 3840（横版 3840×2160、竖版 2160×3840 都算 4K）
 *   2. 字幕：禁止「焊在画面上的字幕」。ffprobe 只能识别字幕轨（软字幕），
 *      软字幕不算违规（可关闭）；画面硬字幕无法用 ffprobe 判定，标记为“需人工确认”。
 *
 * 返回结构（每条）：
 *   { id, path, ok, width, height, longSide, is4k, subtitleStreams, verdict, reasons }
 *   verdict: 'pass' | 'fail' | 'manual'
 */
const path = require('path');
const { spawn } = require('child_process');
const { getFfprobePath, getFfmpegPath } = require('../utils/ffmpegPath');

const MIN_LONG_SIDE = 3840;

/** 跑一个命令并收集输出（不抛异常，超时 kill） */
function runCapture(bin, args, timeout = 20000) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { windowsHide: true });
    } catch (_) {
      return resolve({ code: -1, stdout: '', stderr: '', failed: true });
    }
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('error', () => resolve({ code: -1, stdout, stderr, failed: true }));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    setTimeout(() => {
      try {
        child.kill();
      } catch (_) {}
    }, timeout);
  });
}

/**
 * 读取视频分辨率与字幕轨数量。
 * 优先 ffprobe（信息最准）；没有 ffprobe 时（如本地只放了 ffmpeg.exe）用
 * `ffmpeg -i` 的 stderr 兜底解析 —— 容器里两个都有，本地常见只有 ffmpeg。
 */
async function probeVideo(absPath) {
  // ① ffprobe
  const p = await runCapture(getFfprobePath(), [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type,width,height,codec_name',
    '-of',
    'json',
    absPath,
  ]);
  if (p.code === 0 && String(p.stdout || '').trim()) {
    try {
      const j = JSON.parse(p.stdout);
      const streams = Array.isArray(j.streams) ? j.streams : [];
      const video = streams.find((s) => s.codec_type === 'video') || null;
      const subs = streams.filter((s) => s.codec_type === 'subtitle').length;
      if (video && video.width && video.height) {
        return { width: Number(video.width), height: Number(video.height), subtitleStreams: subs, via: 'ffprobe' };
      }
    } catch (_) {}
  }

  // ② ffmpeg -i 兜底（注意：无输出文件时退出码为 1，不能据此判失败）
  const f = await runCapture(getFfmpegPath(), ['-hide_banner', '-i', absPath]);
  const text = String(f.stderr || '') + String(f.stdout || '');
  const m = text.match(/Stream #\d+:\d+.*?: Video:.*?(\d{2,5})x(\d{2,5})/);
  if (m) {
    const subs = (text.match(/Stream #\d+:\d+.*?: Subtitle:/g) || []).length;
    return { width: Number(m[1]), height: Number(m[2]), subtitleStreams: subs, via: 'ffmpeg' };
  }
  return null;
}

/** 检查单个视频文件 */
async function checkVideoFile(absPath, meta = {}) {
  const info = await probeVideo(absPath);
  if (!info) {
    return {
      ...meta,
      ok: false,
      error: '无法读取视频信息（文件缺失或不是有效视频）',
      verdict: 'manual',
      reasons: ['无法解析分辨率，需人工确认'],
    };
  }

  const width = info.width || 0;
  const height = info.height || 0;
  const longSide = Math.max(width, height);
  const is4k = longSide >= MIN_LONG_SIDE;
  const subtitleStreams = info.subtitleStreams || 0;

  const reasons = [];
  if (!is4k) reasons.push(`分辨率 ${width}×${height}（长边 ${longSide} < ${MIN_LONG_SIDE}）`);

  // 判定：分辨率不过 → fail；分辨率过 → 仍需人工确认是否有画面硬字幕
  const verdict = is4k ? 'manual' : 'fail';

  return {
    ...meta,
    ok: true,
    width,
    height,
    longSide,
    is4k,
    subtitleStreams,
    probeVia: info.via,
    verdict,
    reasons: is4k
      ? [
          '分辨率达标',
          subtitleStreams > 0 ? `含 ${subtitleStreams} 条字幕轨（软字幕，可关闭）` : '无字幕轨',
          '需人工确认画面内是否有烧录字幕',
        ]
      : reasons,
  };
}

/** 批量检查：items = [{ id, local_path, name }] */
async function checkMany(db, log, items, storageRoot) {
  const results = [];
  for (const it of items) {
    const rel = String(it.local_path || '').replace(/^\//, '');
    if (!rel) {
      results.push({ ...it, ok: false, error: '缺少本地文件路径', verdict: 'manual', reasons: ['缺少本地文件路径'] });
      continue;
    }
    const abs = path.join(storageRoot, rel);
    try {
      const r = await checkVideoFile(abs, { id: it.id, name: it.name || '', local_path: rel });
      results.push(r);
    } catch (e) {
      log && log.warn && log.warn('media check failed', { id: it.id, error: e.message });
      results.push({ ...it, ok: false, error: e.message, verdict: 'manual', reasons: ['检查异常：' + e.message] });
    }
  }
  const summary = {
    total: results.length,
    pass: results.filter((r) => r.verdict === 'pass').length,
    fail: results.filter((r) => r.verdict === 'fail').length,
    manual: results.filter((r) => r.verdict === 'manual').length,
  };
  return { items: results, summary, rule: { minLongSide: MIN_LONG_SIDE } };
}

module.exports = { checkVideoFile, checkMany, MIN_LONG_SIDE };
