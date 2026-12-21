import { ElMessage } from 'element-plus'

/**
 * 统一错误提示（防重复弹窗）。
 *
 * 背景：axios 响应拦截器（utils/request.js）在请求失败时已经弹过一次提示，
 * 组件里的 catch 若再 ElMessage.error(e.message) 就会弹两次。
 * 拦截器会给 error 打 `__shown = true` 标记，这里据此去重。
 *
 * 用法：catch (e) { toastError(e, '创建失败') }
 */
export function toastError(e, fallback = '操作失败') {
  if (e && e.__shown) return
  const msg = (e && e.message) || fallback
  if (!msg) return
  // 兜底去重：同一文案 800ms 内只弹一次（应对多请求并发失败）
  const now = Date.now()
  if (msg === toastError._last && now - toastError._at < 800) return
  toastError._last = msg
  toastError._at = now
  ElMessage.error(msg)
}
