-- 用户：认证中心会话缓存（白模工作台免登录；随登录刷新，12 小时有效）
ALTER TABLE users ADD COLUMN v2b_session TEXT;
ALTER TABLE users ADD COLUMN v2b_session_expires INTEGER;
