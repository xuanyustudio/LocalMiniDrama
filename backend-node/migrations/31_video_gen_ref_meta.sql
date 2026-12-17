-- 视频生成：素材指代元数据（首页短片用户填写的用途；结构 { images:[{note}], videos:[{note}], audios:[{note}] }）
ALTER TABLE video_generations ADD COLUMN reference_meta TEXT;
-- 短片项目：随创建提交的素材用途（生成时透传到 video_generations.reference_meta）
ALTER TABLE short_films ADD COLUMN ref_meta TEXT;
