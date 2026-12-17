-- 用户系统：平台/企业登录 + 数据隔离
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT DEFAULT '',
  role TEXT DEFAULT 'user',
  org_code TEXT DEFAULT '',
  created_at TEXT,
  updated_at TEXT,
  deleted_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_org ON users(username, org_code);

-- 一级资源打 user_id（子资源经由所属剧/短片间接归属）
ALTER TABLE dramas ADD COLUMN user_id INTEGER;
ALTER TABLE short_films ADD COLUMN user_id INTEGER;
ALTER TABLE character_libraries ADD COLUMN user_id INTEGER;
ALTER TABLE scene_libraries ADD COLUMN user_id INTEGER;
ALTER TABLE prop_libraries ADD COLUMN user_id INTEGER;
ALTER TABLE image_generations ADD COLUMN user_id INTEGER;
ALTER TABLE video_generations ADD COLUMN user_id INTEGER;
ALTER TABLE assets ADD COLUMN user_id INTEGER;
