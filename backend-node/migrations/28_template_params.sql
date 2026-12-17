-- 模板生成参数：时长（视频）与画幅（图片/视频），详情弹窗展示并随「制作同款」填充
ALTER TABLE templates ADD COLUMN duration REAL DEFAULT 5;
ALTER TABLE templates ADD COLUMN aspect_ratio TEXT DEFAULT '';
