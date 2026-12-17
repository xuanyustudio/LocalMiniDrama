-- 首页视频创作：允许指定生成模型（AI 配置中的视频模型列表）
ALTER TABLE short_films ADD COLUMN model TEXT;
