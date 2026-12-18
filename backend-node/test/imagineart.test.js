const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const {
  isImagineArtUrl,
  isImagineArtConfig,
  mapImagineArtAspectRatio,
  resolveImagineArtImageModel,
  buildImagineArtImageBody,
  buildImagineArtVideoBody,
  imagineArtBase,
  pollImagineArtGeneration,
  uploadImagineArtReference,
} = require('../src/services/imagineartConfig');
const imageClient = require('../src/services/imageClient');
const videoClient = require('../src/services/videoClient');
const aiConfigService = require('../src/services/aiConfigService');

const log = { info: () => {}, warn: () => {}, error: () => {} };

function startMockServer(handler) {
  const captured = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks);
      let body = null;
      try { body = JSON.parse(raw.toString('utf-8')); } catch (_) {}
      captured.push({ method: req.method, url: req.url, headers: req.headers, body, raw });
      handler(req, res, body);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, captured, base: `http://127.0.0.1:${server.address().port}/v1` });
    });
  });
}

function jsonRes(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

describe('ImagineArt integration', () => {
  it('detects ImagineArt configs and rejects lookalike URLs', () => {
    assert.equal(isImagineArtUrl('https://api.imagine.art/v1'), true);
    assert.equal(isImagineArtUrl('https://api.imagine.art.evil.com/v1'), false);
    assert.equal(isImagineArtUrl('https://api.imagine.art@evil.com/v1'), false);
    assert.equal(isImagineArtUrl('http://api.imagine.art/v1'), false);
    assert.equal(isImagineArtConfig({ provider: 'imagineart' }), true);
    assert.equal(isImagineArtConfig({ api_protocol: 'imagineart' }), true);
    assert.equal(isImagineArtConfig({ provider: 'openai', base_url: 'https://api.imagine.art.evil.com/v1' }), false);
  });

  it('builds image bodies with aspect_ratio mapping and edit-model switching', () => {
    assert.equal(mapImagineArtAspectRatio('1024x1792'), '9:16');
    assert.equal(mapImagineArtAspectRatio('1792x1024'), '16:9');
    assert.equal(mapImagineArtAspectRatio('4:5'), '4:5');
    assert.equal(resolveImagineArtImageModel('imagineart-2.0', false), 'imagineart-2.0');
    assert.equal(resolveImagineArtImageModel('imagineart-2.0', true), 'imagineart-2.0-edit');
    assert.equal(resolveImagineArtImageModel('imagineart-2.0-edit', true), 'imagineart-2.0-edit');
    assert.equal(resolveImagineArtImageModel('imagineart-1.5', true), null);

    assert.deepEqual(
      buildImagineArtImageBody({ model: 'imagineart-2.0', prompt: 'hero portrait', size: '1024x1792' }),
      { model: 'imagineart-2.0', input: { prompt: 'hero portrait', aspect_ratio: '9:16' } }
    );
    assert.deepEqual(
      buildImagineArtImageBody({
        model: 'imagineart-2.0-edit',
        prompt: 'same character, new scene',
        size: '16:9',
        imageUrls: ['https://asset.imagine.art/processed/abc'],
      }),
      {
        model: 'imagineart-2.0-edit',
        input: {
          prompt: 'same character, new scene',
          image_urls: ['https://asset.imagine.art/processed/abc'],
          aspect_ratio: '16:9',
        },
      }
    );
  });

  it('builds video bodies with frames/references variants and clamps duration and resolution', () => {
    assert.deepEqual(
      buildImagineArtVideoBody({
        model: 'seedance-2.0',
        prompt: 'camera dolly in',
        duration: 30,
        aspect_ratio: '9:16',
        resolution: '1080p',
      }),
      {
        model: 'seedance-2.0',
        input: { prompt: 'camera dolly in', resolution: '1080P', duration: 15, aspect_ratio: '9:16' },
      }
    );
    const frames = buildImagineArtVideoBody({
      model: 'seedance-2.0-fast',
      prompt: 'walk forward',
      duration: 5,
      aspect_ratio: '16:9',
      resolution: '1080p',
      firstFrameUrl: 'https://asset.imagine.art/processed/first',
      lastFrameUrl: 'https://asset.imagine.art/processed/last',
    });
    assert.equal(frames.model, 'seedance-2.0-fast-frames');
    assert.equal(frames.input.resolution, '720P');
    assert.equal(frames.input.image_url, 'https://asset.imagine.art/processed/first');
    assert.equal(frames.input.end_image_url, 'https://asset.imagine.art/processed/last');

    const refs = buildImagineArtVideoBody({
      model: 'seedance-2.0',
      prompt: 'group scene',
      duration: 8,
      aspect_ratio: '16:9',
      referenceUrls: ['https://example.com/a.png', 'https://example.com/b.png'],
    });
    assert.equal(refs.model, 'seedance-2.0-references');
    assert.deepEqual(refs.input.reference_image_urls, ['https://example.com/a.png', 'https://example.com/b.png']);
  });

  it('routes imagineart configs to the imagineart video protocol and poll URL', () => {
    const cfg = { provider: 'imagineart', base_url: 'https://api.imagine.art/v1' };
    assert.equal(videoClient.resolveVideoProtocol(cfg, 'seedance-2.0'), 'imagineart');
    assert.equal(
      videoClient.buildQueryUrl(cfg, 'gen_123'),
      'https://api.imagine.art/v1/generations/gen_123/status'
    );
  });

  it('polls a generation until completed and surfaces failures', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      const status = calls < 3 ? 'processing' : 'completed';
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify({
          status: 'success',
          data: { id: 'gen_1', status, images: [{ url: 'https://cdn.example.com/a.png' }] },
        }),
      };
    };
    const done = await pollImagineArtGeneration(
      { base_url: 'https://api.imagine.art/v1', api_key: 'k' },
      'gen_1',
      { kind: 'image', intervalMs: 1, fetchImpl }
    );
    assert.equal(done.status, 'completed');
    assert.equal(done.images[0].url, 'https://cdn.example.com/a.png');

    const failFetch = async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () => JSON.stringify({ status: 'success', data: { id: 'gen_2', status: 'failed' } }),
    });
    await assert.rejects(
      pollImagineArtGeneration(
        { base_url: 'https://api.imagine.art/v1', api_key: 'k' },
        'gen_2',
        { kind: 'image', intervalMs: 1, fetchImpl: failFetch }
      ),
      /生成失败/
    );
  });

  it('uploads a local reference image and returns its asset URL', async () => {
    const { server, captured, base } = await startMockServer((req, res) => {
      if (req.url === '/v1/assets/files/uploads') {
        return jsonRes(res, 200, { status: 'success', data: { id: 'up_1', upload_url: `${base.replace(/\/v1$/, '')}/put/up_1` } });
      }
      if (req.url === '/put/up_1') {
        res.writeHead(200);
        return res.end('ok');
      }
      if (req.url === '/v1/assets/files/up_1/status') {
        return jsonRes(res, 200, { status: 'success', data: { id: 'up_1', status: 'finished' } });
      }
      return jsonRes(res, 404, { status: 'error', message: 'not found' });
    });
    try {
      const url = await uploadImagineArtReference(
        { base_url: base, api_key: 'test-key' },
        'data:image/png;base64,iVBORw0KGgo=',
        { intervalMs: 1 }
      );
      assert.equal(url, 'https://asset.imagine.art/processed/up_1');
      const create = captured.find((c) => c.url === '/v1/assets/files/uploads');
      assert.equal(create.headers.authorization, 'Bearer test-key');
      assert.equal(create.body.content_type, 'image/png');
      const put = captured.find((c) => c.url === '/put/up_1');
      assert.equal(put.headers.authorization, undefined);
    } finally {
      server.close();
    }
  });

  it('submits an image generation and returns the finished image URL', async () => {
    const { server, captured, base } = await startMockServer((req, res) => {
      if (req.url === '/v1/image/generate') {
        return jsonRes(res, 202, {
          status: 'success',
          data: { id: 'gen_img', status: 'completed', images: [{ url: 'https://cdn.example.com/hero.png' }] },
        });
      }
      return jsonRes(res, 404, { status: 'error', message: 'not found' });
    });
    try {
      const result = await imageClient.callImagineArtImageApi(
        { provider: 'imagineart', api_protocol: 'imagineart', base_url: base, api_key: 'test-key' },
        log,
        { prompt: 'hero portrait', model: 'imagineart-2.0', size: '1024x1792', image_gen_id: 1 }
      );
      assert.equal(result.image_url, 'https://cdn.example.com/hero.png');
      assert.equal(captured.length, 1);
      assert.equal(captured[0].headers.authorization, 'Bearer test-key');
      assert.deepEqual(captured[0].body, {
        model: 'imagineart-2.0',
        input: { prompt: 'hero portrait', aspect_ratio: '9:16' },
      });
    } finally {
      server.close();
    }
  });

  it('submits a video generation with an uploaded first frame via the frames variant', async () => {
    const { server, captured, base } = await startMockServer((req, res) => {
      if (req.url === '/v1/assets/files/uploads') {
        return jsonRes(res, 200, { status: 'success', data: { id: 'up_f', upload_url: `${base.replace(/\/v1$/, '')}/put/up_f` } });
      }
      if (req.url === '/put/up_f') {
        res.writeHead(200);
        return res.end('ok');
      }
      if (req.url === '/v1/assets/files/up_f/status') {
        return jsonRes(res, 200, { status: 'success', data: { id: 'up_f', status: 'finished' } });
      }
      if (req.url === '/v1/video/generate') {
        return jsonRes(res, 202, { status: 'success', data: { id: 'gen_vid', status: 'pending' } });
      }
      return jsonRes(res, 404, { status: 'error', message: 'not found' });
    });
    try {
      const result = await videoClient.callImagineArtVideoApi(
        { provider: 'imagineart', api_protocol: 'imagineart', base_url: base, api_key: 'test-key' },
        log,
        {
          prompt: 'walk forward',
          model: 'seedance-2.0',
          duration: 5,
          aspect_ratio: '16:9',
          resolution: '720p',
          image_url: 'data:image/png;base64,iVBORw0KGgo=',
          video_gen_id: 2,
        }
      );
      assert.equal(result.task_id, 'gen_vid');
      const submit = captured.find((c) => c.url === '/v1/video/generate');
      assert.equal(submit.headers.authorization, 'Bearer test-key');
      assert.equal(submit.body.model, 'seedance-2.0-frames');
      assert.equal(submit.body.input.image_url, 'https://asset.imagine.art/processed/up_f');
      assert.equal(submit.body.input.duration, 5);
      assert.equal(submit.body.input.resolution, '720P');
    } finally {
      server.close();
    }
  });

  it('validates the key and lists models by type through aiConfigService', async () => {
    const { server, base } = await startMockServer((req, res) => {
      if (req.url.startsWith('/v1/models')) {
        if (req.headers.authorization !== 'Bearer good-key') {
          return jsonRes(res, 401, { status: 'error', message: 'invalid key' });
        }
        return jsonRes(res, 200, {
          status: 'success',
          data: [
            { id: 'imagineart-2.0', type: 'image' },
            { id: 'seedance-2.0', type: 'video' },
            { id: 'old-model', type: 'image', deprecated_at: '2026-01-01T00:00:00Z' },
          ],
        });
      }
      return jsonRes(res, 404, { status: 'error', message: 'not found' });
    });
    try {
      await aiConfigService.testConnection({
        provider: 'imagineart',
        service_type: 'image',
        base_url: base,
        api_key: 'good-key',
        model: ['imagineart-2.0'],
      });
      await assert.rejects(
        aiConfigService.testConnection({
          provider: 'imagineart',
          service_type: 'image',
          base_url: base,
          api_key: 'bad-key',
          model: ['imagineart-2.0'],
        }),
        /invalid key/
      );
      const images = await aiConfigService.fetchRemoteModels({
        provider: 'imagineart',
        service_type: 'image',
        base_url: base,
        api_key: 'good-key',
      });
      assert.deepEqual(images.models, ['imagineart-2.0']);
      const videos = await aiConfigService.fetchRemoteModels({
        provider: 'imagineart',
        service_type: 'video',
        base_url: base,
        api_key: 'good-key',
      });
      assert.deepEqual(videos.models, ['seedance-2.0']);
    } finally {
      server.close();
    }
  });

  it('ships a sanitized ImagineArt preset for image, storyboard image, and video', () => {
    const presetPath = path.resolve(__dirname, '..', '..', '各大平台中转站配置', 'ImagineArt.json');
    const items = JSON.parse(fs.readFileSync(presetPath, 'utf-8'));
    assert.equal(Array.isArray(items), true);
    assert.deepEqual(
      items.map((x) => x.service_type),
      ['image', 'storyboard_image', 'video']
    );
    for (const item of items) {
      assert.equal(item.provider, 'imagineart');
      assert.equal(item.api_protocol, 'imagineart');
      assert.equal(item.base_url, 'https://api.imagine.art/v1');
      assert.equal(item.api_key, '');
      assert.equal(item.is_default, false);
      assert.equal(item.is_active, true);
      assert.ok(Array.isArray(item.model) && item.model.length > 0);
      assert.ok(item.model.includes(item.default_model));
    }
    assert.equal(items[0].default_model, 'imagineart-2.0');
    assert.equal(items[2].default_model, 'seedance-2.0');
  });
  it('rejects unsupported video combinations instead of dropping inputs', () => {
    assert.throws(
      () => buildImagineArtVideoBody({ model: 'seedance-2.0', prompt: 'x', lastFrameUrl: 'https://example.com/last.png' }),
      /尾帧需要同时提供首帧/
    );
    assert.throws(
      () => buildImagineArtVideoBody({
        model: 'seedance-2.0', prompt: 'x',
        referenceUrls: Array.from({ length: 10 }, (_, i) => `https://example.com/${i}.png`),
      }),
      /参考图最多 9 张/
    );
    assert.throws(
      () => buildImagineArtVideoBody({
        model: 'kling-2.6-pro', prompt: 'x',
        firstFrameUrl: 'https://example.com/first.png',
        lastFrameUrl: 'https://example.com/last.png',
      }),
      /不支持尾帧/
    );
    // 生图比例 4:5 不是 Seedance 视频比例，映射到最接近的 3:4 而不是原样发送。
    assert.equal(
      buildImagineArtVideoBody({ model: 'seedance-2.0', prompt: 'x', aspect_ratio: '4:5' }).input.aspect_ratio,
      '3:4'
    );
    assert.equal(
      buildImagineArtVideoBody({
        model: 'seedance-2.5', prompt: 'x', aspect_ratio: '16:9',
        firstFrameUrl: 'https://example.com/first.png',
      }).input.aspect_ratio,
      'adaptive'
    );
    // provider 名对但域名是仿冒的，key 也不能发过去。
    assert.equal(
      imagineArtBase({ provider: 'imagineart', base_url: 'https://api.imagine.art.evil.com/v1' }),
      'https://api.imagine.art/v1'
    );
  });

});
