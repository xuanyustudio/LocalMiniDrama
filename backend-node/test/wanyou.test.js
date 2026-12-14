const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const {
  isWanyouUrl,
  isWanyouConfig,
  filterWanyouCatalogModels,
  ensureSeedancePromptTags,
  resolveWanyouVideoEndpoint,
  buildWanyouVideoBody,
} = require('../src/services/wanyouConfig');
const aiConfigService = require('../src/services/aiConfigService');
const imageClient = require('../src/services/imageClient');
const videoClient = require('../src/services/videoClient');

describe('WanYou API (lxmone.xyz) integration & live model sync', () => {
  it('validates lxmone.xyz URLs strictly and rejects lookalike domains', () => {
    assert.equal(isWanyouUrl('https://lxmone.xyz/v1'), true);
    assert.equal(isWanyouUrl('https://api.lxmone.xyz/v1'), true);
    assert.equal(isWanyouUrl('https://lxmone.xyz.evil.com/v1'), false);
    assert.equal(isWanyouUrl('https://lxmone.xyz@evil.com/v1'), false);
    assert.equal(isWanyouUrl('http://lxmone.xyz/v1'), false);
    assert.equal(isWanyouUrl('https://lxmone.xyz:8443/v1'), false);
    assert.equal(isWanyouConfig({ provider: 'wanyou', base_url: 'http://127.0.0.1:9999/v1' }), true);
    assert.equal(isWanyouConfig({ provider: 'openai', base_url: 'https://lxmone.xyz/v1' }), true);
    assert.equal(isWanyouConfig({ provider: 'openai', base_url: 'https://lxmone.xyz.evil.com/v1' }), false);
  });

  it('filters live catalog strictly by available===true and service_type so retired/new models sync automatically', () => {
    const sampleCatalog = [
      { name: 'kling-4.0', purpose: 'video', available: false },
      { name: 'future-video-9.0', purpose: 'video', available: true },
      { name: 'wan3.0-video', purpose: 'video', available: true },
      { name: 'seedance2.5-720s', purpose: 'video', available: true },
      { name: 'minimax-h3-8s', purpose: 'video', available: true },
      { name: 'gpt-image-2', purpose: 'image', available: true },
      { name: 'new-image-next', purpose: 'image', available: true },
      { name: 'deepseek-v4.1-flash', purpose: 'language', available: true },
    ];

    const videos = filterWanyouCatalogModels(sampleCatalog, 'video');
    assert.deepEqual(videos, ['seedance2.5-720s', 'wan3.0-video', 'minimax-h3-8s', 'future-video-9.0']);
    assert.equal(videos.includes('kling-4.0'), false);

    const images = filterWanyouCatalogModels(sampleCatalog, 'storyboard_image');
    assert.deepEqual(images, ['gpt-image-2', 'new-image-next']);

    const texts = filterWanyouCatalogModels(sampleCatalog, 'text');
    assert.deepEqual(texts, ['deepseek-v4.1-flash']);
  });

  it('fetches live models for both wanyou catalog (zero-auth) and generic OpenAI /v1/models', async () => {
    const server = http.createServer((req, res) => {
      if (req.url === '/api/v1/docs/model-catalog') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            data: {
              models: [
                { name: 'seedance2.5-720s', purpose: 'video', available: true },
                { name: 'wan3.0-video', purpose: 'video', available: true },
                { name: 'kling-4.0', purpose: 'video', available: false },
                { name: 'brand-new-model-2027', purpose: 'video', available: true },
              ],
            },
          })
        );
        return;
      }
      if (req.url === '/v1/models') {
        if (req.headers.authorization !== 'Bearer sk-valid-key') {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'Invalid API key' } }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [{ id: 'gpt-6.2-sol' }, { id: 'deepseek-v4.1-flash' }] }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    try {
      const wyRes = await aiConfigService.fetchRemoteModels({
        provider: 'wanyou',
        base_url: `http://127.0.0.1:${port}/v1`,
        service_type: 'video',
      });
      assert.equal(wyRes.source, 'wanyou_catalog');
      assert.deepEqual(wyRes.models, ['seedance2.5-720s', 'wan3.0-video', 'brand-new-model-2027']);

      const oaiRes = await aiConfigService.fetchRemoteModels({
        provider: 'openai',
        base_url: `http://127.0.0.1:${port}/v1`,
        api_key: 'sk-valid-key',
        service_type: 'text',
      });
      assert.equal(oaiRes.source, 'openai_models');
      assert.deepEqual(oaiRes.models, ['gpt-6.2-sol', 'deepseek-v4.1-flash']);

      await aiConfigService.testConnection({
        provider: 'wanyou',
        base_url: `http://127.0.0.1:${port}/v1`,
        api_key: 'sk-valid-key',
        service_type: 'video',
      });
      await assert.rejects(
        () =>
          aiConfigService.testConnection({
            provider: 'wanyou',
            base_url: `http://127.0.0.1:${port}/v1`,
            api_key: 'sk-wrong-key',
            service_type: 'video',
          }),
        /Invalid API key/
      );
    } finally {
      server.close();
    }
  });

  it('builds Seedance 2.5 assets, MiniMax H3 first/last frame, and Wan 3.0 video payloads cleanly', () => {
    assert.equal(ensureSeedancePromptTags('slow dolly in', 1), 'Using @image1 as reference, slow dolly in');
    assert.equal(ensureSeedancePromptTags('保持 @图1 人物服装一致', 1), '保持 @图1 人物服装一致');

    const sdBody = buildWanyouVideoBody({
      model: 'seedance2.5-720s',
      prompt: 'rainy neo-noir alley walk',
      duration: 8,
      aspect_ratio: '9:16',
      firstFrameUrl: 'data:image/jpeg;base64,AAAA1111',
    });
    assert.deepEqual(sdBody, {
      model: 'seedance2.5-720s',
      prompt: 'Using @image1 as reference, rainy neo-noir alley walk',
      duration: 8,
      size: '9:16',
      assets: [{ category: 'image', data_base64: 'AAAA1111' }],
    });

    const h3Body = buildWanyouVideoBody({
      model: 'minimax-h3-8s',
      prompt: 'dialogue shot with rain foley',
      duration: 8,
      aspect_ratio: '16:9',
      resolution: '1080p',
      firstFrameUrl: 'data:image/png;base64,FIRST',
      lastFrameUrl: 'data:image/png;base64,LAST',
    });
    assert.deepEqual(h3Body, {
      model: 'minimax-h3-8s',
      prompt: 'dialogue shot with rain foley',
      seconds: 8,
      aspect_ratio: '16:9',
      generate_audio: true,
      resolution: '1080p',
      first_frame: 'data:image/png;base64,FIRST',
      last_frame: 'data:image/png;base64,LAST',
    });

    const wanBody = buildWanyouVideoBody({
      model: 'wan3.0-video',
      prompt: 'alpine mountain bike jump',
      duration: 8,
      aspect_ratio: '16:9',
      resolution: '720p',
      imageRefs: ['data:image/jpeg;base64,WANREF'],
    });
    assert.deepEqual(wanBody, {
      model: 'wan3.0-video',
      prompt: 'alpine mountain bike jump',
      duration: 8,
      aspect_ratio: '16:9',
      resolution: '720p',
      reference_images: ['data:image/jpeg;base64,WANREF'],
    });

    assert.equal(resolveWanyouVideoEndpoint('seedance-2.0', '/videos'), '/videos');
    assert.equal(resolveWanyouVideoEndpoint('seedance-2-0-fast-hc', '/videos'), '/videos/generations');
    assert.equal(resolveWanyouVideoEndpoint('minimax-h3-b', ''), '/videos/generations');

    const sd20Body = buildWanyouVideoBody({
      model: 'seedance-2.0-fast',
      prompt: 'vertical short drama shot',
      duration: 20,
      aspect_ratio: '9:16',
      resolution: '720p',
      firstFrameUrl: 'data:image/png;base64,F1',
      lastFrameUrl: 'data:image/png;base64,F2',
    });
    assert.deepEqual(sd20Body, {
      model: 'seedance-2.0-fast',
      prompt: 'vertical short drama shot',
      duration: 15,
      aspect_ratio: '9:16',
      resolution: '720p',
      first_frame: 'data:image/png;base64,F1',
      last_frame: 'data:image/png;base64,F2',
    });
  });

  it('routes wanyou video configs safely and flags /videos/{id}/content for authenticated download', () => {
    const cfg = { provider: 'wanyou', base_url: 'https://lxmone.xyz/v1' };
    assert.equal(videoClient.resolveVideoProtocol(cfg, 'minimax-h3-8s'), 'wanyou');
    assert.equal(videoClient.buildQueryUrl(cfg, 'vid_abc'), 'https://lxmone.xyz/v1/videos/vid_abc');
    assert.equal(
      videoClient.needsAuthenticatedVideoDownload(cfg, 'wanyou', 'https://lxmone.xyz/v1/videos/vid_abc/content'),
      true
    );
    assert.equal(
      videoClient.needsAuthenticatedVideoDownload(cfg, 'wanyou', 'https://cdn.example.com/signed/vid_abc.mp4'),
      false
    );
  });

  it('dispatches JSON /images/generations and multipart /images/edits for storyboard reference images', async () => {
    const seen = [];
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const bodyBuf = Buffer.concat(chunks);
        seen.push({
          url: req.url,
          contentType: req.headers['content-type'] || '',
          auth: req.headers.authorization,
          bodyText: bodyBuf.toString('utf-8'),
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [{ url: 'https://cdn.example.com/out.png' }] }));
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const log = { info: () => {}, warn: () => {}, error: () => {} };
    try {
      const genRes = await imageClient.callWanyouImageApi(
        { provider: 'wanyou', base_url: `http://127.0.0.1:${port}/v1`, api_key: 'sk-wy' },
        log,
        { model: 'gpt-image-2', prompt: 'hero portrait', size: '1024x1024', reference_image_urls: [] }
      );
      assert.equal(genRes.image_url, 'https://cdn.example.com/out.png');
      assert.equal(seen[0].url, '/v1/images/generations');
      assert.ok(seen[0].contentType.includes('application/json'));

      const editRes = await imageClient.callWanyouImageApi(
        { provider: 'wanyou', base_url: `http://127.0.0.1:${port}/v1`, api_key: 'sk-wy' },
        log,
        {
          model: 'gpt-image-2',
          prompt: 'same character in a rainy street',
          size: '1024x1536',
          reference_image_urls: ['data:image/png;base64,iVBORw0KGgo='],
        }
      );
      assert.equal(editRes.image_url, 'https://cdn.example.com/out.png');
      assert.equal(seen[1].url, '/v1/images/edits');
      assert.ok(seen[1].contentType.includes('multipart/form-data'));
      assert.ok(seen[1].bodyText.includes('name="image[]"'));
    } finally {
      server.close();
    }
  });

  it('ships a clean sanitized WanYou preset covering text, image, storyboard_image, and video without retired models', () => {
    const presetPath = path.resolve(__dirname, '..', '..', '各大平台中转站配置', '万有引力-lxmone.json');
    const raw = fs.readFileSync(presetPath, 'utf-8');
    assert.equal(/kling/i.test(raw), false);
    assert.equal(raw.includes('"seedance-2.0"'), true);
    assert.equal(raw.includes('"seedance-2.0-fast"'), true);
    const items = JSON.parse(raw);
    assert.deepEqual(
      items.map((x) => x.service_type),
      ['text', 'image', 'storyboard_image', 'video']
    );
    for (const item of items) {
      assert.equal(item.provider, 'wanyou');
      assert.equal(item.base_url, 'https://lxmone.xyz/v1');
      assert.equal(item.api_key, '');
      assert.equal(item.is_default, false);
      assert.equal(item.is_active, true);
      assert.ok(Array.isArray(item.model) && item.model.length > 0);
    }
  });
});
