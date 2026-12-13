const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const {
  DEFAULT_APP_TITLE,
  DEFAULT_HTTP_REFERER,
  isOpenRouterUrl,
  isOpenRouterConfig,
  getOpenRouterAttributionHeaders,
} = require('../src/services/openrouterHeaders');
const imageClient = require('../src/services/imageClient');
const videoClient = require('../src/services/videoClient');
const ttsService = require('../src/services/ttsService');

describe('OpenRouter integration', () => {
  it('emits attribution headers only for OpenRouter configs and rejects lookalike URLs', () => {
    assert.equal(isOpenRouterUrl('https://openrouter.ai/api/v1'), true);
    assert.equal(isOpenRouterUrl('https://eu.openrouter.ai/api/v1'), true);
    assert.equal(isOpenRouterUrl('https://openrouter.ai.evil.com/api/v1'), false);
    assert.equal(isOpenRouterUrl('https://openrouter.ai@evil.com/api/v1'), false);
    assert.equal(isOpenRouterUrl('http://openrouter.ai/api/v1'), false);
    assert.equal(isOpenRouterUrl('https://openrouter.ai:8443/api/v1'), false);

    assert.deepEqual(
      getOpenRouterAttributionHeaders({ provider: 'openrouter', base_url: 'https://openrouter.ai/api/v1' }),
      { 'HTTP-Referer': DEFAULT_HTTP_REFERER, 'X-Title': DEFAULT_APP_TITLE }
    );
    assert.deepEqual(
      getOpenRouterAttributionHeaders({
        provider: 'openrouter',
        settings: JSON.stringify({ http_referer: 'https://custom.example', app_title: 'CustomApp' }),
      }),
      { 'HTTP-Referer': 'https://custom.example', 'X-Title': 'CustomApp' }
    );
    assert.deepEqual(
      getOpenRouterAttributionHeaders({ provider: 'openai', base_url: 'https://api.openai.com/v1' }),
      {}
    );
    assert.equal(
      isOpenRouterConfig({ provider: 'openai', base_url: 'https://openrouter.ai.evil.com/api/v1' }),
      false
    );
  });

  it('builds OpenRouter image payloads with aspect_ratio mapping, output_format png, and input_references', () => {
    assert.equal(imageClient.mapOpenRouterImageAspectRatio('1024x1792'), '9:16');
    assert.equal(imageClient.mapOpenRouterImageAspectRatio('1792x1024'), '16:9');
    assert.equal(imageClient.mapOpenRouterImageAspectRatio('1024x1024'), '1:1');
    assert.equal(imageClient.mapOpenRouterImageAspectRatio('4:3'), '4:3');

    const body = imageClient.buildOpenRouterImageBody({
      model: 'black-forest-labs/flux-3-image-klein',
      prompt: 'hero portrait',
      size: '1024x1792',
      referenceUrls: ['data:image/png;base64,AAA='],
    });
    assert.deepEqual(body, {
      model: 'black-forest-labs/flux-3-image-klein',
      prompt: 'hero portrait',
      n: 1,
      output_format: 'png',
      aspect_ratio: '9:16',
      input_references: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAA=' } }],
    });
  });

  it('builds OpenRouter video payloads and routes openrouter configs to openrouter protocol', () => {
    const proto = videoClient.resolveVideoProtocol(
      { provider: 'openrouter', base_url: 'https://openrouter.ai/api/v1' },
      'x-ai/grok-imagine-video-1.5-lite'
    );
    assert.equal(proto, 'openrouter');
    assert.equal(
      videoClient.buildQueryUrl({ provider: 'openrouter', base_url: 'https://openrouter.ai/api/v1' }, 'vid_123'),
      'https://openrouter.ai/api/v1/videos/vid_123'
    );

    const body = videoClient.buildOpenRouterVideoBody({
      model: 'x-ai/grok-imagine-video-1.5-lite',
      prompt: 'camera dolly in',
      duration: 4,
      aspect_ratio: '16:9',
      resolution: '480p',
      firstFrameUrl: 'data:image/png;base64,BBB=',
    });
    assert.deepEqual(body, {
      model: 'x-ai/grok-imagine-video-1.5-lite',
      prompt: 'camera dolly in',
      duration: 4,
      aspect_ratio: '16:9',
      resolution: '480p',
      frame_images: [
        { type: 'image_url', image_url: { url: 'data:image/png;base64,BBB=' }, frame_type: 'first_frame' },
      ],
    });
  });

  it('requires authenticated download for OpenRouter /videos/{id}/content and skips auth for signed CDN URLs', () => {
    const cfg = { provider: 'openrouter', api_protocol: 'openrouter', base_url: 'https://openrouter.ai/api/v1' };
    assert.equal(
      videoClient.needsAuthenticatedVideoDownload(
        cfg,
        'openrouter',
        'https://openrouter.ai/api/v1/videos/vid_123/content'
      ),
      true
    );
    assert.equal(
      videoClient.needsAuthenticatedVideoDownload(
        cfg,
        'openrouter',
        'https://storage.googleapis.com/openrouter-generated/vid_123.mp4?Signature=abc'
      ),
      false
    );
  });

  it('forwards OpenRouter attribution headers on TTS requests', async () => {
    const captured = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        captured.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
        res.writeHead(200, { 'Content-Type': 'audio/mpeg' });
        res.end(Buffer.from('ID3mock-mp3'));
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-or-tts-'));
    try {
      const result = await ttsService.synthesize(
        null,
        { info: () => {} },
        {
          text: '你好，世界',
          storyboard_id: 1,
          storage_base: tmpDir,
          config: {
            provider: 'openrouter',
            base_url: `http://127.0.0.1:${port}/api/v1`,
            api_key: 'sk-or-test',
            default_model: 'hexgrad/kokoro-82m',
            settings: JSON.stringify({ voice_id: 'zf_xiaoxiao' }),
          },
        }
      );
      assert.ok(result.local_path.startsWith('audio/tts_sb1_'));
      assert.equal(captured.length, 1);
      assert.equal(captured[0].url, '/api/v1/audio/speech');
      assert.equal(captured[0].headers.authorization, 'Bearer sk-or-test');
      assert.equal(captured[0].headers['http-referer'], DEFAULT_HTTP_REFERER);
      assert.equal(captured[0].headers['x-title'], DEFAULT_APP_TITLE);
      assert.deepEqual(captured[0].body, {
        model: 'hexgrad/kokoro-82m',
        input: '你好，世界',
        voice: 'zf_xiaoxiao',
        response_format: 'mp3',
        speed: 1,
      });
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('ships a sanitized OpenRouter preset covering all 5 service types', () => {
    const presetPath = path.resolve(__dirname, '..', '..', '各大平台中转站配置', 'OpenRouter-海外.json');
    const items = JSON.parse(fs.readFileSync(presetPath, 'utf-8'));
    assert.equal(Array.isArray(items), true);
    assert.deepEqual(
      items.map((x) => x.service_type),
      ['text', 'image', 'storyboard_image', 'video', 'tts']
    );
    for (const item of items) {
      assert.equal(item.provider, 'openrouter');
      assert.equal(item.base_url, 'https://openrouter.ai/api/v1');
      assert.equal(item.api_key, '');
      assert.equal(item.is_default, false);
      assert.equal(item.is_active, true);
      assert.ok(Array.isArray(item.model) && item.model.length > 0);
    }
  });
});
