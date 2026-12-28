import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseStoryboardMarkdown } from '../src/utils/storyboardMarkdown.js'

const header = '| 镜号 | 景别 | 画面 | 时长 |\n| --- | :--- | --- | ---: |'
const row = '| 01 | 全景 | 电车入站 | 3 秒 |'

test('只读取分镜表，保留文件顺序、原始镜号和行号', () => {
  const text = ['# 剧本', '## 人物', '| 名字 | 简介 |', '|---|---|', '| 小满 | 站务员 |',
    '## 分镜', header, row, '| 02 | 特写 | 站牌 \\| 出口 | 2.5s |', '', '## 剧情', '天亮了'].join('\n')
  const shots = parseStoryboardMarkdown('\uFEFF' + text.replaceAll('\n', '\r\n'))
  assert.deepEqual(shots, [
    { line: 9, source: '01', shot_type: '全景', description: '电车入站', duration: 3 },
    { line: 10, source: '02', shot_type: '特写', description: '站牌 | 出口', duration: 2.5 },
  ])
})

test('允许无外侧竖线、不同列序和秒数边界', () => {
  const shots = parseStoryboardMarkdown('画面|时长|镜号|景别\n---|---|---|---\n窗外|1|A1|中景\n落雨|60秒|A2|近景')
  assert.deepEqual(shots.map(s => s.duration), [1, 60])
})

test('缺列、空表和格式错误必须阻止导入并定位错误行', () => {
  assert.throws(() => parseStoryboardMarkdown('没有表格'), /分镜表/)
  assert.throws(() => parseStoryboardMarkdown(header.replace('时长', '长度')), /第 1 行.*时长/)
  assert.throws(() => parseStoryboardMarkdown(header), /第 3 行/)
  assert.throws(() => parseStoryboardMarkdown(header + '\n' + row + '\n' + row), /第 4 行.*重复/)
  for (const bad of ['0', '61', '-1', '3秒左右', '']) {
    assert.throws(() => parseStoryboardMarkdown(header + '\n' + row.replace('3 秒', bad)), /第 3 行.*时长/)
  }
  assert.throws(() => parseStoryboardMarkdown(header + '\n' + row.replace('电车入站', '')), /第 3 行.*画面/)
  assert.throws(() => parseStoryboardMarkdown(header + '\n' + row + '\n|2|远景|'), /第 4 行/)
})

test('跳过示例代码块，多张分镜表不静默合并', () => {
  const table = header + '\n' + row
  const example = ['~~~md', table, '~~~', '', table].join('\n')
  assert.equal(parseStoryboardMarkdown(example).length, 1)
  assert.throws(() => parseStoryboardMarkdown(table + '\n\n' + table), /多个分镜表/)
})

test('单次最多 200 镜', () => {
  const lines = Array.from({ length: 200 }, (_, i) => row.replace('01', String(i + 1)))
  const text = [header, ...lines].join('\n')
  assert.equal(parseStoryboardMarkdown(text).length, 200)
  assert.throws(() => parseStoryboardMarkdown(text + '\n' + row.replace('01', '201')), /第 203 行.*200/)
})
