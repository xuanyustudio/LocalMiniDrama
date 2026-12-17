-- 项目类型：drama（短剧，多集）/ short_video（创意短片，单集）
ALTER TABLE dramas ADD COLUMN kind TEXT DEFAULT 'drama';
