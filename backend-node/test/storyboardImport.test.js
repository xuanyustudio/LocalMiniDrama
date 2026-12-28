const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');
const { appendStoryboards } = require('../src/services/storyboardService');

function fixture(t) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  db.exec(fs.readFileSync(path.join(__dirname, '../migrations/01_init.sql'), 'utf8'));
  db.exec(`
    INSERT INTO dramas (id) VALUES (1);
    INSERT INTO episodes (id, drama_id) VALUES (1, 1), (2, 1);
    INSERT INTO storyboards (episode_id, storyboard_number, characters, video_url)
      VALUES (1, 3, '[42]', 'old.mp4'), (2, 8, '[]', NULL);
  `);
  return db;
}

const shot = { shot_type: '特写', description: '车门打开', duration: 2.5 };

test('只追加到目标集，续号并保护已有数据，重复请求不重复写入', t => {
  const db = fixture(t);
  const before = db.prepare('SELECT * FROM storyboards ORDER BY id').all();
  const result = appendStoryboards(db, 1, 3, [shot, { ...shot, description: '小满下车' }]);
  assert.deepEqual(result.map(s => s.storyboard_number), [4, 5]);
  assert.throws(() => appendStoryboards(db, 1, 3, [shot]), /刷新/);
  const after = db.prepare('SELECT * FROM storyboards ORDER BY id').all();
  assert.deepEqual(after.slice(0, 2), before);
  assert.equal(after.length, 4);
  assert.deepEqual(after.slice(2).map(s => [s.episode_id, s.shot_type, s.duration, s.description]),
    [[1, '特写', 2.5, '车门打开'], [1, '特写', 2.5, '小满下车']]);
});

test('拒绝无效目标、无效行和超限批次', t => {
  const db = fixture(t);
  db.exec("UPDATE episodes SET deleted_at = 'gone' WHERE id = 2");
  for (const id of [2, 999]) assert.throws(() => appendStoryboards(db, id, 0, [shot]), /剧集/);
  for (const rows of [[], Array(201).fill(shot), [null], [shot, { ...shot, duration: 0 }], [{ ...shot, description: ' ' }]]) {
    assert.throws(() => appendStoryboards(db, 1, 3, rows), /分镜/);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM storyboards').get().n, 2);
});

test('第二条写入失败时整批回滚', t => {
  const db = fixture(t);
  db.exec("CREATE TRIGGER reject_row BEFORE INSERT ON storyboards WHEN NEW.storyboard_number = 5 BEGIN SELECT RAISE(ABORT, 'reject row'); END");
  assert.throws(() => appendStoryboards(db, 1, 3, [shot, shot]), /reject row/);
  assert.equal(db.prepare('SELECT count(*) n FROM storyboards').get().n, 2);
});

test('空集从 1 开始，忽略已删除镜头及客户端传入的覆盖字段', t => {
  const db = fixture(t);
  db.exec("UPDATE storyboards SET deleted_at = 'gone' WHERE episode_id = 1");
  const [added] = appendStoryboards(db, 1, 0, [{
    ...shot, id: 1, episode_id: 2, storyboard_number: 99, video_url: 'ignored.mp4',
  }]);
  assert.equal(added.episode_id, 1);
  assert.equal(added.storyboard_number, 1);
  assert.equal(added.video_url, null);
  assert.equal(added.image_prompt, shot.description);
  assert.equal(added.video_prompt, shot.description);
  assert.equal(db.prepare('SELECT video_url FROM storyboards WHERE id = 1').get().video_url, 'old.mp4');
});
