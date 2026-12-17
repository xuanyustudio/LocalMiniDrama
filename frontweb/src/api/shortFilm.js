import request from '@/utils/request'

/** 短片项目：文本 + 参考图直接生成视频 */
export const shortFilmAPI = {
  list(params = {}) {
    return request.get('/short-films', { params })
  },
  get(id) {
    return request.get(`/short-films/${id}`)
  },
  /** multipart：prompt/title/duration/aspect_ratio/generate + files[] */
  create(formData) {
    return request.post('/short-films', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
  },
  generate(id) {
    return request.post(`/short-films/${id}/generate`)
  },
  remove(id) {
    return request.delete(`/short-films/${id}`)
  },
}
