-- 模板扩展：创意短片模板 / 短剧模板
-- author：作者/来源；intro：作品介绍；episodes_json：短剧选集 [{title, desc, duration, video_url, cover_url}]
ALTER TABLE templates ADD COLUMN author TEXT;
ALTER TABLE templates ADD COLUMN intro TEXT;
ALTER TABLE templates ADD COLUMN episodes_json TEXT;
