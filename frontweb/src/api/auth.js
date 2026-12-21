import request from '@/utils/request'

/** 登录委托 hai-v2b 认证中心；本系统不管理用户 */
export const authAPI = {
  /** 统一登录（Casdoor）：{ username, password } */
  login(payload) {
    return request.post('/auth/login', payload)
  },
  /** 退出：同步注销认证中心会话，返回 { ok, logout_url }（Casdoor 全局退出地址，可选） */
  logout() {
    return request.post('/auth/logout')
  },
  me() {
    return request.get('/auth/me')
  },
  /** 白模工作台（认证中心）地址 */
  v2bUrl() {
    return request.get('/auth/v2b-url')
  },
  /** 当前用户是否已缓存认证中心会话 → { ready } */
  v2bSessionStatus() {
    return request.get('/auth/v2b-session-status')
  },
  /** 白模工作台会话重建（输入认证中心账号密码） */
  v2bLogin(payload) {
    return request.post('/auth/v2b-login', payload)
  },
  /** 白模工作台代理嵌入地址（独立端口）→ { url } */
  v2bEmbedUrl() {
    return request.get('/auth/v2b-embed-url')
  },
}
