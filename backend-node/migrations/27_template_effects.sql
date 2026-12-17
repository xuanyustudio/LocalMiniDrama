-- 模板效果配置：用该模板提示词生成的示例产物（图片模板→效果图；视频模板→效果视频）
ALTER TABLE templates ADD COLUMN effect_images TEXT DEFAULT '[]';
ALTER TABLE templates ADD COLUMN effect_videos TEXT DEFAULT '[]';
