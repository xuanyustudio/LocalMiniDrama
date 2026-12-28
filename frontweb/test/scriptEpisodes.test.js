import test from 'node:test'
import assert from 'node:assert/strict'
import { parseScriptIntoEpisodes } from '../src/utils/scriptEpisodes.js'

test('paired brackets around an episode label and caption do not leak into the script', () => {
  const { split, episodes } = parseScriptIntoEpisodes('【第一集 夜站】\n雨落下。\n[第２集 归途] 车开了。')
  assert.equal(split, true)
  assert.deepEqual(episodes, [
    { title: '第一集', script_content: '夜站\n雨落下。' },
    { title: '第２集', script_content: '归途 车开了。' },
  ])
})

test('keeps dialogue brackets, incomplete headings and unwrapped text', () => {
  const { episodes } = parseScriptIntoEpisodes('【第1集】 【远景】\n[第2集 未闭合\n第3集 结束')
  assert.deepEqual(episodes.map(e => e.script_content), ['【远景】', '未闭合', '结束'])
  const text = '《第一集的故事》'
  assert.equal(parseScriptIntoEpisodes(text).episodes[0].script_content, text)
})
