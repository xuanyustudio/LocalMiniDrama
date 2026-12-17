/**
 * 当前用户上下文（AsyncLocalStorage）：
 * 认证中间件把 userId 注入异步上下文，服务层/通用写入库函数直接读取，
 * 避免层层传参。setImmediate/await 等异步链路自动继承。
 */
const { AsyncLocalStorage } = require('async_hooks');

const als = new AsyncLocalStorage();

function runWithUser(userId, fn) {
  return als.run({ userId }, fn);
}

function currentUserId() {
  const store = als.getStore();
  const uid = store && store.userId;
  return uid == null ? null : Number(uid);
}

module.exports = { runWithUser, currentUserId };
