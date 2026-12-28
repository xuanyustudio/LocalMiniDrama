import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSseBlock, SSE_BOUNDARY } from '../src/utils/agentStream.js'

test('parses assistant stream events', () => {
  const events = parseSseBlock('data: {"type":"text-delta","text":"你"}\n\ndata: {"type":"done"}\n\n')
  assert.equal(events.length, 2)
  assert.equal(events[0].text, '你')
  assert.equal(events[1].type, 'done')
})

test('ignores a partial json line', () => {
  assert.deepEqual(parseSseBlock('data: {"type":"text-delta"'), [])
})

test('a boundary split between packets waits for the final newline', () => {
  const part = 'data: {"type":"done"}\r\n\r'
  assert.deepEqual(part.split(SSE_BOUNDARY), [part])
  assert.deepEqual((part + '\nnext').split(SSE_BOUNDARY), ['data: {"type":"done"}', 'next'])
})

test('keeps each CRLF-delimited assistant event in order', () => {
  const events = parseSseBlock('data: {"type":"text-delta","text":"夜"}\r\n\r\ndata: {"type":"done"}\r\n\r\n')
  assert.deepEqual(events, [{ type: 'text-delta', text: '夜' }, { type: 'done' }])
})
