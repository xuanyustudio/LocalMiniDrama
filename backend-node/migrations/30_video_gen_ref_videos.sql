-- 视频生成：参考视频（R2V 全能参考 ref_videos）
ALTER TABLE video_generations ADD COLUMN reference_video_urls TEXT;
