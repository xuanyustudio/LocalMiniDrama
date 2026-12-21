import axios from 'axios'
import { ElMessage } from 'element-plus'
import { getToken, clearAuth } from './auth'

// API 前缀跟随部署 base（本地 '/'、子路径 '/drama/' → '/drama/api/v1'）
const API_BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '') + '/api/v1'

const request = axios.create({
  baseURL: API_BASE,
  timeout: 600000,
  headers: { 'Content-Type': 'application/json' }
})

// 所有请求自动携带登录态
request.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

request.interceptors.response.use(
  (response) => {
    // blob 类型直接返回原始数据，不做 JSON 解包
    if (response.config?.responseType === 'blob') {
      return response.data
    }
    const res = response.data
    if (res.success !== false) {
      return res.data !== undefined ? res.data : res
    }
    return Promise.reject(new Error(res.error?.message || '请求失败'))
  },
  (error) => {
    // 提取后端实际错误信息（优先 API 返回的 message，而非 axios 通用 "status code 500"）
    const backendMsg = error.response?.data?.error?.message
    // 登录态失效：清除并跳回登录页（登录接口本身的 401 不跳转）
    if (
      error.response?.status === 401 &&
      !String(error.config?.url || '').includes('/auth/login') &&
      window.location.pathname !== '/login'
    ) {
      clearAuth()
      window.location.href = '/login'
    }
    const msg = backendMsg || error.message || '网络错误'
    ElMessage.error(msg)
    // 标记已弹过，组件用 toastError(e) 时不会重复弹（见 utils/error.js）
    error.__shown = true
    // 将真实错误信息写回 message，使组件 catch 块可直接用 e.message 获取可读内容
    if (backendMsg) error.message = backendMsg
    return Promise.reject(error)
  }
)

export default request
