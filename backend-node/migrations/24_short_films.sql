-- 短片项目：文本 + 参考图直接生成视频（首页创作入口）
CREATE TABLE IF NOT EXISTS short_films (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT DEFAULT '',
  prompt TEXT DEFAULT '',
  ref_images TEXT DEFAULT '[]',
  status TEXT DEFAULT 'draft',
  duration REAL DEFAULT 5,
  aspect_ratio TEXT DEFAULT '16:9',
  created_at TEXT,
  updated_at TEXT,
  deleted_at TEXT
);

-- 短片项目的生成任务复用 video_generations 全链路，加一列做关联
ALTER TABLE video_generations ADD COLUMN short_film_id INTEGER;
