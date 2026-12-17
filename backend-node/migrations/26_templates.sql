-- 首页推荐模板：管理员创建，用户在首页推荐区浏览并「制作同款」
CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL DEFAULT 'image',
  category TEXT DEFAULT '',
  title TEXT DEFAULT '',
  prompt_text TEXT DEFAULT '',
  prompt_images TEXT DEFAULT '[]',
  prompt_videos TEXT DEFAULT '[]',
  prompt_audios TEXT DEFAULT '[]',
  display_image TEXT DEFAULT '',
  display_video TEXT DEFAULT '',
  sort_order INTEGER DEFAULT 0,
  user_id INTEGER,
  created_at TEXT,
  updated_at TEXT,
  deleted_at TEXT
);
