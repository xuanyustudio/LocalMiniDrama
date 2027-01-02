const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const {
  callVideoApi,
  loadViduReferenceImageBuffer,
  resolveVolcClassicImage,
} = require('../src/services/videoClient');

const fakeLog = { info: () => {}, warn: () => {}, error: () => {} };
const LOCAL_BASE = 'http://127.0.0.1:5679';

/**
 * 创建临时目录，并在其中放一个 FIFO（ref.png），
 * 用子进程模拟"读取缓慢的本地图"：子进程先打开 FIFO 写端（与读取端会合）、
 * 静默保持 holdMs、再写入 payload 并关闭（EOF）。
 * 若实现用同步读取，事件循环会被阻塞到子进程写入并关闭为止；
 * 异步读取则事件循环始终可用。
 */
function makeSlowLocalImage(dir, filename, payload, holdMs) {
  const fifoPath = path.join(dir, filename);
  const mk = spawnSync('mkfifo', [fifoPath]);
  if (mk.status !== 0) return null;
  const child = spawn(
    'sh',
    ['-c', `exec 3>'${fifoPath}'; sleep ${holdMs / 1000}; printf '${payload}' >&3; exec 3>&-`],
    { stdio: 'ignore' }
  );
  return { fifoPath, child };
}

/**
 * 断言 readFn 在本地文件读取 pending 期间不阻塞事件循环：
 * 50ms 定时器必须在读取完成（子进程 ~250ms 后才写入并关闭写端）之前触发。
 */
async function assertEventLoopResponsiveWhileReading(t, dir, filename, readFn) {
  const ctx = makeSlowLocalImage(dir, filename, 'hello', 250);
  if (!ctx) {
    t.skip('mkfifo unavailable');
    return null;
  }

  let timerFiredAt = 0;
  setTimeout(() => {
    timerFiredAt = Date.now();
  }, 50);

  const pending = readFn(ctx.fifoPath);
  const result = await pending;
  const doneAt = Date.now();

  ctx.child.kill('SIGKILL');
  assert.ok(
    timerFiredAt > 0 && timerFiredAt < doneAt,
    `event loop must stay responsive while the local image read is pending (timerFiredAt=${timerFiredAt}, doneAt=${doneAt})`
  );
  return result;
}

describe('videoClient local image reads do not block the event loop', () => {
  it('resolveVolcClassicImage: slow local image does not block the loop', { skip: process.platform === 'win32' }, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-storage-'));
    try {
      const result = await assertEventLoopResponsiveWhileReading(t, dir, 'ref.png', (fifoPath) =>
        resolveVolcClassicImage(`${LOCAL_BASE}/static/ref.png`, LOCAL_BASE, dir, fakeLog, 1, 'first_frame')
      );
      assert.equal(result, 'data:image/png;base64,' + Buffer.from('hello').toString('base64'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loadViduReferenceImageBuffer: slow local image does not block the loop', { skip: process.platform === 'win32' }, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-storage-'));
    try {
      const result = await assertEventLoopResponsiveWhileReading(t, dir, 'ref.png', (fifoPath) =>
        loadViduReferenceImageBuffer(`${LOCAL_BASE}/static/ref.png`, null, dir, fakeLog, 1)
      );
      assert.ok(Buffer.isBuffer(result));
      assert.equal(result.toString(), 'hello');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolveVolcClassicImage: regular local file still resolves to base64 data URL', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-storage-'));
    try {
      fs.writeFileSync(path.join(dir, 'ok.png'), 'hello');
      const result = await resolveVolcClassicImage(`${LOCAL_BASE}/static/ok.png`, LOCAL_BASE, dir, fakeLog, 1, 'first_frame');
      assert.equal(result, 'data:image/png;base64,' + Buffer.from('hello').toString('base64'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolveVolcClassicImage: missing local file falls back to the original URL', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-storage-'));
    try {
      const result = await resolveVolcClassicImage(`${LOCAL_BASE}/static/missing.png`, LOCAL_BASE, dir, fakeLog, 1, 'first_frame');
      assert.equal(result, `${LOCAL_BASE}/static/missing.png`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loadViduReferenceImageBuffer: missing local file falls back to fetch (returns null without server)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-storage-'));
    const origFetch = global.fetch;
    const fetchedUrls = [];
    // 不依赖 5679 端口空闲：本机若已有服务占用该端口，真实 fetch 会拿到 HTML 而不是失败。
    global.fetch = async (url) => {
      fetchedUrls.push(String(url));
      throw new Error('connect ECONNREFUSED 127.0.0.1:5679');
    };
    try {
      const result = await loadViduReferenceImageBuffer(`${LOCAL_BASE}/static/missing.png`, null, dir, fakeLog, 1);
      assert.equal(result, null);
      assert.deepEqual(fetchedUrls, [`${LOCAL_BASE}/static/missing.png`]);
    } finally {
      global.fetch = origFetch;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

function makeGeminiFakeDb() {
  const row = {
    id: 1,
    service_type: 'video',
    name: 'Gemini Veo',
    provider: 'gemini',
    api_protocol: 'gemini',
    base_url: 'https://generativelanguage.googleapis.com',
    api_key: 'test-key',
    model: JSON.stringify(['veo-3.0-generate-preview']),
    default_model: 'veo-3.0-generate-preview',
    is_default: 1,
    is_active: 1,
    priority: 1,
  };
  return {
    prepare() {
      return {
        all(serviceType) {
          return serviceType === 'video' ? [row] : [];
        },
        run() {},
      };
    },
  };
}

describe('callGeminiVideoApi reference image resolution', () => {
  it('fetches external image_url under default localhost files_base_url config', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-gemini-'));
    const origFetch = global.fetch;
    const imgBytes = Buffer.from('remote-png-bytes');
    const fetchedUrls = [];
    let geminiBody = null;
    const warns = [];
    const log = { info: () => {}, warn: (...a) => warns.push(a), error: () => {} };

    global.fetch = async (url, init = {}) => {
      fetchedUrls.push({ url: String(url), method: init.method || 'GET' });
      if (String(url) === 'https://example.com/ref.png') {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'image/png; charset=utf-8' }),
          arrayBuffer: async () => imgBytes.buffer.slice(imgBytes.byteOffset, imgBytes.byteOffset + imgBytes.byteLength),
        };
      }
      if (String(url).includes(':predictLongRunning')) {
        geminiBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ name: 'operations/gemini-ext-1' }),
        };
      }
      throw new Error(`unexpected fetch: ${url}`);
    };

    try {
      const res = await callVideoApi(makeGeminiFakeDb(), log, {
        prompt: 'a red fox in snow',
        image_url: 'https://example.com/ref.png',
        files_base_url: 'http://localhost:5679/static',
        storage_local_path: dir,
        video_gen_id: 101,
      });

      assert.equal(res.task_id, 'operations/gemini-ext-1');
      assert.equal(
        fetchedUrls.some((r) => r.url === 'https://example.com/ref.png' && r.method === 'GET'),
        true,
        'expected fetch() to download the external reference image'
      );
      assert.deepEqual(geminiBody.instances[0].image, {
        bytesBase64Encoded: imgBytes.toString('base64'),
        mimeType: 'image/png',
      });
      assert.equal(warns.length, 0);
    } finally {
      global.fetch = origFetch;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fetches external image_url containing /static/ when files_base_url is 127.0.0.1', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-gemini-'));
    const origFetch = global.fetch;
    const imgBytes = Buffer.from('cdn-static-bytes');
    let imageFetched = false;
    let geminiBody = null;

    global.fetch = async (url, init = {}) => {
      if (String(url) === 'https://cdn.example.com/static/ref.png') {
        imageFetched = true;
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'image/webp' }),
          arrayBuffer: async () => imgBytes.buffer.slice(imgBytes.byteOffset, imgBytes.byteOffset + imgBytes.byteLength),
        };
      }
      if (String(url).includes(':predictLongRunning')) {
        geminiBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ name: 'operations/gemini-ext-2' }),
        };
      }
      throw new Error(`unexpected fetch: ${url}`);
    };

    try {
      const res = await callVideoApi(makeGeminiFakeDb(), fakeLog, {
        prompt: 'a city skyline',
        image_url: 'https://cdn.example.com/static/ref.png',
        files_base_url: LOCAL_BASE,
        storage_local_path: dir,
        video_gen_id: 102,
      });

      assert.equal(res.task_id, 'operations/gemini-ext-2');
      assert.equal(imageFetched, true);
      assert.deepEqual(geminiBody.instances[0].image, {
        bytesBase64Encoded: imgBytes.toString('base64'),
        mimeType: 'image/webp',
      });
    } finally {
      global.fetch = origFetch;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads local localhost image_url from storage_local_path without fetching', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-gemini-'));
    const origFetch = global.fetch;
    const localBytes = Buffer.from('local-disk-png');
    fs.writeFileSync(path.join(dir, 'ok.png'), localBytes);
    const fetchedUrls = [];
    let geminiBody = null;

    global.fetch = async (url, init = {}) => {
      fetchedUrls.push(String(url));
      if (String(url).includes(':predictLongRunning')) {
        geminiBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ name: 'operations/gemini-local-1' }),
        };
      }
      throw new Error(`unexpected fetch: ${url}`);
    };

    try {
      const res = await callVideoApi(makeGeminiFakeDb(), fakeLog, {
        prompt: 'local ref',
        image_url: 'http://localhost:5679/static/ok.png',
        files_base_url: 'http://localhost:5679/static',
        storage_local_path: dir,
        video_gen_id: 103,
      });

      assert.equal(res.task_id, 'operations/gemini-local-1');
      assert.equal(fetchedUrls.length, 1);
      assert.deepEqual(geminiBody.instances[0].image, {
        bytesBase64Encoded: localBytes.toString('base64'),
        mimeType: 'image/png',
      });
    } finally {
      global.fetch = origFetch;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('falls back to fetch when local file is missing and logs a warning if fetch also fails', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-gemini-'));
    const origFetch = global.fetch;
    const fetchedUrls = [];
    const warns = [];
    let geminiBody = null;
    const log = { info: () => {}, warn: (...a) => warns.push(a), error: () => {} };

    global.fetch = async (url, init = {}) => {
      fetchedUrls.push(String(url));
      if (String(url) === 'http://localhost:5679/static/missing.png') {
        return { ok: false, status: 404, headers: new Headers() };
      }
      if (String(url).includes(':predictLongRunning')) {
        geminiBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ name: 'operations/gemini-miss-1' }),
        };
      }
      throw new Error(`unexpected fetch: ${url}`);
    };

    try {
      const res = await callVideoApi(makeGeminiFakeDb(), log, {
        prompt: 'missing local ref',
        image_url: 'http://localhost:5679/static/missing.png',
        files_base_url: 'http://localhost:5679/static',
        storage_local_path: dir,
        video_gen_id: 104,
      });

      assert.equal(res.task_id, 'operations/gemini-miss-1');
      assert.equal(
        fetchedUrls.includes('http://localhost:5679/static/missing.png'),
        true,
        'expected fallback fetch() when local file read fails'
      );
      assert.equal(geminiBody.instances[0].image, undefined);
      assert.equal(warns.length, 1, 'expected a warning log when reference image cannot be loaded');
    } finally {
      global.fetch = origFetch;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles data URLs, empty image_url, and missing storage_local_path / files_base_url', async () => {
    const origFetch = global.fetch;
    const imgBytes = Buffer.from('no-storage-bytes');
    const bodies = [];
    const fetchedUrls = [];

    global.fetch = async (url, init = {}) => {
      fetchedUrls.push(String(url));
      if (String(url) === 'https://example.com/no-storage.jpg') {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'image/jpeg' }),
          arrayBuffer: async () => imgBytes.buffer.slice(imgBytes.byteOffset, imgBytes.byteOffset + imgBytes.byteLength),
        };
      }
      if (String(url).includes(':predictLongRunning')) {
        bodies.push(JSON.parse(init.body));
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ name: 'operations/gemini-edge' }),
        };
      }
      throw new Error(`unexpected fetch: ${url}`);
    };

    try {
      // 1) data: URL
      await callVideoApi(makeGeminiFakeDb(), fakeLog, {
        prompt: 'data url',
        image_url: 'data:image/png;base64,QUJDRA==',
        files_base_url: 'http://localhost:5679/static',
        storage_local_path: null,
        video_gen_id: 105,
      });
      assert.deepEqual(bodies[0].instances[0].image, {
        bytesBase64Encoded: 'QUJDRA==',
        mimeType: 'image/png',
      });

      // 2) empty image_url
      await callVideoApi(makeGeminiFakeDb(), fakeLog, {
        prompt: 't2v only',
        image_url: '   ',
        files_base_url: undefined,
        storage_local_path: null,
        video_gen_id: 106,
      });
      assert.equal(bodies[1].instances[0].image, undefined);

      // 3) missing files_base_url and null storage_local_path with external URL
      await callVideoApi(makeGeminiFakeDb(), fakeLog, {
        prompt: 'external without local config',
        image_url: 'https://example.com/no-storage.jpg',
        files_base_url: undefined,
        storage_local_path: null,
        video_gen_id: 107,
      });
      assert.deepEqual(bodies[2].instances[0].image, {
        bytesBase64Encoded: imgBytes.toString('base64'),
        mimeType: 'image/jpeg',
      });
      assert.equal(fetchedUrls.filter((u) => u.startsWith('data:')).length, 0);
    } finally {
      global.fetch = origFetch;
    }
  });
});
