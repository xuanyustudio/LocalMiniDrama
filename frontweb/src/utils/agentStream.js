// 在拼接后的缓冲区匹配，兼容 CR 和 LF 分属不同网络包的情况。
export const SSE_BOUNDARY = /\r?\n\r?\n/

export function parseSseBlock(block) {
  const events = []
  const chunks = String(block || '').split(SSE_BOUNDARY)
  for (const chunk of chunks) {
    const line = chunk.split('\n').find((row) => row.startsWith('data:'))
    if (!line) continue
    const raw = line.slice(5).trim()
    if (!raw || raw === '[DONE]') continue
    try {
      events.push(JSON.parse(raw))
    } catch (_) {
      /* 半包留给下一次拼接 */
    }
  }
  return events
}
