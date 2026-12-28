import test from 'node:test'
import assert from 'node:assert/strict'
import { buildStoryboardSheetRows } from '../src/utils/exportStoryboardSheet.js'

test('an explicitly cleared draft stays empty in a storyboard export', () => {
  const storyboards = [{ id: 1, dialogue: 'old line', narration: 'old voice', action: 'turn', duration: 3 }]
  const draft = { dialogue: '', narration: '', action: 'leave' }
  const [row] = buildStoryboardSheetRows({ storyboards, getField: (_, key) => draft[key] })
  assert.deepEqual(row.slice(13, 16), ['', '', 'leave'])
  assert.equal(row[4], '3')
})

test('without a draft the saved text is exported', () => {
  const [row] = buildStoryboardSheetRows({ storyboards: [{ dialogue: 'hello', narration: 'intro' }] })
  assert.deepEqual(row.slice(13, 15), ['hello', 'intro'])
})
