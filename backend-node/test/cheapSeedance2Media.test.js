const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const workbench = require('../src/services/workbenchOhmybb');
const imageClient = require('../src/services/imageClient');
const aiConfigService = require('../src/services/aiConfigService');

describe('workbench ohmybb text/image helpers', () => {
  it('detects cheap_seedance2 and workbench host', () => {
    assert.equal(workbench.isWorkbenchOhmybbConfig({ provider: 'cheap_seedance2' }), true);
    assert.equal(workbench.isWorkbenchOhmybbConfig({ base_url: 'https://workbench.ohmybb.xyz/api/v1' }), true);
    assert.equal(workbench.isWorkbenchOhmybbConfig({ provider: 'openai', base_url: 'https://api.openai.com/v1' }), false);
  });

  it('rewrites openai video base to native /api/v1 for image calls', () => {
    assert.equal(
      workbench.workbenchNativeBase({ base_url: 'https://workbench.ohmybb.xyz/api/openai' }),
      'https://workbench.ohmybb.xyz/api/v1'
    );
    assert.equal(
      workbench.workbenchNativeBase({ base_url: 'https://workbench.ohmybb.xyz/api/v1' }),
      'https://workbench.ohmybb.xyz/api/v1'
    );
  });

  it('maps project pixel sizes to workbench resolution and aspect_ratio', () => {
    assert.deepEqual(
      workbench.resolveWorkbenchImageSpec('gpt-image-2.6-count-fd-1', '1440x2560'),
      { resolution: '1k', aspect_ratio: '9:16', max_references: 9 }
    );
    assert.deepEqual(
      workbench.resolveWorkbenchImageSpec('gpt-image-2.6-count-fd-1', '2560x1440'),
      { resolution: '1k', aspect_ratio: '16:9', max_references: 9 }
    );
    assert.deepEqual(
      workbench.buildWorkbenchImageBody('seedream5.5-count-fd-1', 'a cat', '1920x1920'),
      {
        model: 'seedream5.5-count-fd-1',
        prompt: 'a cat',
        n: 1,
        resolution: '2k',
        aspect_ratio: '1:1',
        response_format: 'url',
      }
    );
  });

  it('caps workbench chat max_tokens at 1024', () => {
    const capped = workbench.applyWorkbenchChatOptions(
      { provider: 'cheap_seedance2' },
      { model: 'glm5.3-token-bt-2', max_tokens: 8192 }
    );
    assert.equal(capped.max_tokens, 1024);
    const untouched = workbench.applyWorkbenchChatOptions(
      { provider: 'openai' },
      { model: 'gpt-4o', max_tokens: 8192 }
    );
    assert.equal(untouched.max_tokens, 8192);
  });

  it('does not infer seedream/kling protocols for cheap_seedance2 image models', () => {
    assert.equal(imageClient.inferProtocol('cheap_seedance2', 'seedream5.5-count-fd-1'), 'openai');
    assert.equal(imageClient.inferProtocol('cheap_seedance2', 'kling-image-count-mf-1'), 'openai');
  });

  it('fills text and image endpoints when creating cheap_seedance2 configs', () => {
    const db = new (require('better-sqlite3'))(':memory:');
    try {
      db.exec(`CREATE TABLE ai_service_configs (
        id INTEGER PRIMARY KEY, service_type, provider, api_protocol, name, base_url, api_key, model,
        default_model, endpoint, query_endpoint, priority, is_default, is_active, settings,
        created_at, updated_at, deleted_at
      )`);
      const text = aiConfigService.createConfig(db, { info() {} }, {
        service_type: 'text',
        provider: 'cheap_seedance2',
        name: '低价 Seedance2 文本',
        base_url: 'https://workbench.ohmybb.xyz/api/v1',
        api_key: 'vw_test',
        model: ['glm5.3-token-bt-2'],
        default_model: 'glm5.3-token-bt-2',
      });
      const image = aiConfigService.createConfig(db, { info() {} }, {
        service_type: 'image',
        provider: 'cheap_seedance2',
        name: '低价 Seedance2 文本生图',
        base_url: 'https://workbench.ohmybb.xyz/api/v1',
        api_key: 'vw_test',
        model: ['gpt-image-2.6-count-fd-1'],
        default_model: 'gpt-image-2.6-count-fd-1',
      });
      const video = aiConfigService.createConfig(db, { info() {} }, {
        service_type: 'video',
        provider: 'cheap_seedance2',
        name: '低价 Seedance2 视频',
        base_url: 'https://workbench.ohmybb.xyz/api/openai',
        api_key: 'vw_test',
        model: ['wb-seedance-2-fast'],
        default_model: 'wb-seedance-2-fast',
      });
      assert.equal(text.endpoint, '/chat/completions');
      assert.equal(image.endpoint, '/images/generations');
      assert.equal(video.endpoint, '/v1/videos');
      assert.equal(video.query_endpoint, '/v1/videos/{taskId}');
    } finally {
      db.close();
    }
  });
});

describe('workbench image generation requests', () => {
  it('posts resolution/aspect_ratio without pixel size', async (t) => {
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      calls.push({ url: String(url), body: opts.body, headers: opts.headers });
      return new Response(JSON.stringify({ created: 1, data: [{ url: 'https://cdn.example/a.png' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'X-Task-ID': 'task_1' },
      });
    });
    const result = await workbench.generateWorkbenchImage(
      { provider: 'cheap_seedance2', base_url: 'https://workbench.ohmybb.xyz/api/v1', api_key: 'vw_test' },
      { info() {}, error() {}, warn() {} },
      { prompt: '一只猫', model: 'gpt-image-2.6-count-fd-1', size: '1440x2560', image_gen_id: 7 }
    );
    assert.equal(result.image_url, 'https://cdn.example/a.png');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://workbench.ohmybb.xyz/api/v1/images/generations');
    const body = JSON.parse(calls[0].body);
    assert.equal(body.resolution, '1k');
    assert.equal(body.aspect_ratio, '9:16');
    assert.equal(body.size, undefined);
    assert.ok(calls[0].headers['Idempotency-Key']);
  });

  it('uses multipart edits when reference images are present', async (t) => {
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      calls.push({ url: String(url), body: opts.body });
      return new Response(JSON.stringify({ created: 1, data: [{ url: 'https://cdn.example/b.png' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const result = await workbench.generateWorkbenchImage(
      { provider: 'cheap_seedance2', base_url: 'https://workbench.ohmybb.xyz/api/v1', api_key: 'vw_test' },
      { info() {}, error() {}, warn() {} },
      {
        prompt: '保持人物一致',
        model: 'gpt-image-2.6-count-fd-1',
        size: '2560x1440',
        image_gen_id: 8,
        referenceParts: [{ buffer: Buffer.from('png'), mime: 'image/png', filename: 'ref.png' }],
      }
    );
    assert.equal(result.image_url, 'https://cdn.example/b.png');
    assert.equal(calls[0].url, 'https://workbench.ohmybb.xyz/api/v1/images/edits');
    assert.equal(typeof calls[0].body.append, 'function');
    assert.equal(calls[0].body.get('resolution'), '1k');
    assert.equal(calls[0].body.get('aspect_ratio'), '16:9');
    assert.equal(calls[0].body.get('size'), null);
  });
});
