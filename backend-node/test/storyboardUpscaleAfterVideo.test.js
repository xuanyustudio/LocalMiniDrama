const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const sharp = require('sharp');

const storyboardRoutes = require('../src/routes/storyboards');
const configModule = require('../src/config');

const noopLog = { info() {}, warn() {}, error() {}, debug() {} };

let storageRoot;
let realLoadConfig;

function makeRes() {
  return {
    statusCode: null,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.payload = body;
      return this;
    },
  };
}

function createDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE storyboards (
      id INTEGER PRIMARY KEY,
      image_url TEXT,
      local_path TEXT,
      updated_at TEXT,
      deleted_at TEXT
    );
    CREATE TABLE image_generations (
      id INTEGER PRIMARY KEY,
      storyboard_id INTEGER,
      status TEXT,
      local_path TEXT,
      deleted_at TEXT
    );
  `);
  return db;
}

/** 写入一张真实的 jpg 分镜图（storage 相对路径 images/ig_main.jpg） */
async function writeRealImage(relPath, w, h) {
  const abs = path.join(storageRoot, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  await sharp({ create: { width: w, height: h, channels: 3, background: '#204060' } })
    .jpeg()
    .toFile(abs);
  return abs;
}

function seedVideoThenImageState(db) {
  // 视频管线（videoService）生成视频后会回写 storyboards.local_path = 视频相对路径
  const videoAbs = path.join(storageRoot, 'videos', 'v_1.mp4');
  fs.mkdirSync(path.dirname(videoAbs), { recursive: true });
  fs.writeFileSync(videoAbs, Buffer.from('not-a-real-video'));
  db.prepare(
    `INSERT INTO storyboards (id, image_url, local_path, updated_at, deleted_at)
     VALUES (1, '/static/images/ig_main.jpg', 'videos/v_1.mp4', '2026-01-01T00:00:00.000Z', NULL)`
  ).run();
  // 真实的分镜图仍在 image_generations（completed、未删除）
  db.prepare(
    `INSERT INTO image_generations (id, storyboard_id, status, local_path, deleted_at)
     VALUES (11, 1, 'completed', 'images/ig_main.jpg', NULL)`
  ).run();
}

async function callUpscale(db, storyboardId) {
  const routes = storyboardRoutes(db, noopLog);
  const res = makeRes();
  await routes.upscale({ params: { id: String(storyboardId) } }, res);
  return res;
}

describe('POST /storyboards/:id/upscale 在视频回写 local_path 后仍可超分（字段语义污染）', () => {
  before(async () => {
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-upscale-'));
    realLoadConfig = configModule.loadConfig;
    // 复用 P-LMD-011 的 stub 手法：handler 内部惰性 require('../config')，测试进程内替换 loadConfig
    configModule.loadConfig = () => ({ storage: { local_path: storageRoot, base_url: '' } });
  });

  after(() => {
    configModule.loadConfig = realLoadConfig;
    try {
      fs.rmSync(storageRoot, { recursive: true, force: true });
    } catch (_) {}
  });

  it('视频生成后 local_path 指向视频文件，仍能回退 image_generations 找到图片并完成 2x 超分', async () => {
    const db = createDb();
    await writeRealImage('images/ig_main.jpg', 4, 4);
    seedVideoThenImageState(db);

    const res = await callUpscale(db, 1);

    assert.equal(res.statusCode, 200, `期望超分成功，实际 ${res.statusCode}: ${JSON.stringify(res.payload)}`);
    assert.equal(res.payload.data.local_path, 'images/ig_main_2x.jpg');
    const upscaledAbs = path.join(storageRoot, 'images/ig_main_2x.jpg');
    assert.ok(fs.existsSync(upscaledAbs), '超分输出文件应已落盘');
    const meta = await sharp(upscaledAbs).metadata();
    assert.equal(meta.width, 8);
    assert.equal(meta.height, 8);
    // 库内主图字段应更新为超分结果
    const row = db.prepare('SELECT local_path FROM storyboards WHERE id = 1').get();
    assert.equal(row.local_path, 'images/ig_main_2x.jpg');
  });

  it('local_path 直接是图片时行为不变（正常 2x 超分）', async () => {
    const db = createDb();
    await writeRealImage('images/ig_main2.jpg', 4, 4);
    db.prepare(
      `INSERT INTO storyboards (id, image_url, local_path, updated_at, deleted_at)
       VALUES (2, '/static/images/ig_main2.jpg', 'images/ig_main2.jpg', '2026-01-01T00:00:00.000Z', NULL)`
    ).run();

    const res = await callUpscale(db, 2);

    assert.equal(res.statusCode, 200, `期望超分成功，实际 ${res.statusCode}: ${JSON.stringify(res.payload)}`);
    assert.equal(res.payload.data.local_path, 'images/ig_main2_2x.jpg');
    assert.ok(fs.existsSync(path.join(storageRoot, 'images/ig_main2_2x.jpg')));
  });

  it('视频污染且无任何图片记录时返回明确的业务错误（而非 sharp 内部报错）', async () => {
    const db = createDb();
    const videoAbs = path.join(storageRoot, 'videos', 'v_2.mp4');
    fs.mkdirSync(path.dirname(videoAbs), { recursive: true });
    fs.writeFileSync(videoAbs, Buffer.from('not-a-real-video'));
    db.prepare(
      `INSERT INTO storyboards (id, image_url, local_path, updated_at, deleted_at)
       VALUES (3, NULL, 'videos/v_2.mp4', '2026-01-01T00:00:00.000Z', NULL)`
    ).run();

    const res = await callUpscale(db, 3);

    assert.equal(res.statusCode, 400);
    assert.equal(res.payload.error.message, '分镜没有本地图片，无法超分');
  });
});
