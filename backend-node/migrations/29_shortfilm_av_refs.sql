-- 短片项目：参考视频 / 参考音频（视频创作模式上传，模板同款可复用）
ALTER TABLE short_films ADD COLUMN ref_videos TEXT DEFAULT '[]';
ALTER TABLE short_films ADD COLUMN ref_audios TEXT DEFAULT '[]';
-- 音频参考直达生成链路（HAI R2V 音频驱动口型同步）
ALTER TABLE video_generations ADD COLUMN voice_reference_url TEXT;
