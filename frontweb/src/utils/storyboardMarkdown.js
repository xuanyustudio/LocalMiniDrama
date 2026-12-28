// 仅接受明确的四列表格。按纯文本读取，不渲染 Markdown 或 HTML。
const fields = ['镜号', '景别', '画面', '时长']

function cells(line) {
  return line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/).map(value => value.replace(/\\\|/g, '|').trim())
}

function fail(index, message) {
  throw new Error(`第 ${index + 1} 行：${message}`)
}

export function parseStoryboardMarkdown(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const rows = []
  const seen = new Set()
  let found = false
  let fence = ''
  for (let i = 0; i < lines.length; i++) {
    // 不把文档里代码块中的示例当成待导入数据。
    const marker = /^\s*(```+|~~~+)/.exec(lines[i])?.[1]
    if (marker) {
      if (!fence) fence = marker
      else if (marker.startsWith(fence)) fence = ''
      continue
    }
    if (fence || !lines[i].includes('|')) continue
    const columns = cells(lines[i])
    if (!columns.includes('镜号') && !(columns.includes('景别') && columns.includes('画面'))) continue
    if (found) fail(i, '检测到多个分镜表，请每次导入一张表')
    found = true
    const missing = fields.filter(key => !columns.includes(key))
    if (missing.length) fail(i, '缺少列：' + missing.join('、'))
    if (columns.length !== fields.length) fail(i, '仅支持镜号、景别、画面、时长四列')
    const separator = cells(lines[i + 1] || '')
    if (separator.length !== fields.length || !separator.every(cell => /^:?-{3,}:?$/.test(cell))) {
      fail(i + 1, '请在表头下方添加 Markdown 分隔行')
    }
    const positions = fields.map(key => columns.indexOf(key))
    i += 2
    for (; i < lines.length && lines[i].trim() && !/^\s*#/.test(lines[i]); i++) {
      const values = cells(lines[i])
      if (values.length !== fields.length) fail(i, '列数与表头不符，画面中的竖线请写为 \\|')
      const [source, shotType, description, time] = positions.map(index => values[index])
      if (!source || source.length > 64) fail(i, '镜号须为 1–64 个字符')
      if (seen.has(source)) fail(i, '镜号重复：' + source)
      seen.add(source)
      if (!shotType || shotType.length > 32) fail(i, '景别须为 1–32 个字符')
      if (!description || description.length > 4000) fail(i, '画面须为 1–4000 个字符')
      const duration = Number(/^(\d+(?:\.\d+)?)\s*(?:秒|s)?$/i.exec(time)?.[1])
      if (!(duration >= 1 && duration <= 60)) fail(i, '时长须为 1–60 秒，例如 2.5 秒')
      if (rows.length >= 200) fail(i, '单次最多导入 200 个分镜')
      rows.push({ line: i + 1, source, shot_type: shotType, description, duration })
    }
    if (!rows.length) fail(i, '分镜表没有数据行')
  }
  if (!found) throw new Error('没有找到分镜表，请参照模板使用镜号、景别、画面、时长四列')
  return rows
}
