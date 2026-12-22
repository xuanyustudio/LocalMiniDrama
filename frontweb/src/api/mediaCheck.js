import request from '@/utils/request'

/**
 * 片库检查（只出报告，不删除素材）。
 * payload: { source?: 'assets' | 'videos', ids?: number[], limit?: number }
 * 返回: { items: [{ id, verdict: 'pass'|'fail'|'manual', width, height, longSide, is4k, subtitleStreams, reasons }], summary, rule }
 */
export const mediaCheckAPI = {
  check(payload = {}) {
    return request.post('/media/check', payload)
  },
}
