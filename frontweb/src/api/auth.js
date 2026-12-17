import request from '@/utils/request'

export const authAPI = {
  /** mode: 'platform'（账号+密码）| 'enterprise'（企业编码+账号+密码） */
  login(payload) {
    return request.post('/auth/login', payload)
  },
  me() {
    return request.get('/auth/me')
  },
  /** 管理员：用户管理 */
  listUsers() {
    return request.get('/admin/users')
  },
  createUser(payload) {
    return request.post('/admin/users', payload)
  },
}
