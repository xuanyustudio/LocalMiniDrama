import request from '@/utils/request'

/** 首页推荐模板 */
export const templateAPI = {
  /** params: { type: 'image'|'video', category } */
  list(params = {}) {
    return request.get('/templates', { params })
  },
  /** 管理员：创建 */
  create(payload) {
    return request.post('/admin/templates', payload)
  },
  /** 管理员：更新 */
  update(id, payload) {
    return request.put(`/admin/templates/${id}`, payload)
  },
  /** 管理员：删除 */
  remove(id) {
    return request.delete(`/admin/templates/${id}`)
  },
  /** 管理员：根据现有提示词用 AI 重写为约 200 字（返回 { prompt_text }） */
  polishPrompt(payload) {
    return request.post('/admin/templates/polish-prompt', payload)
  },
  /** 管理员：上传模板素材（图片/视频/音频），返回 { url, local_path } */
  upload(file) {
    const fd = new FormData()
    fd.append('file', file)
    return request.post('/admin/templates/upload', fd, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
  },
}
