import test from 'node:test'
import assert from 'node:assert/strict'
import { hasStoryboardVideo, resolveSbVideoRecord, videoRecordUrl } from '../src/utils/storyboardMedia.js'

test('a storyboard image alone must not skip canvas video generation', () => {
  const sb = { id: 2, local_path: 'images/first.png' }
  assert.equal(hasStoryboardVideo(sb, {}), false)
  assert.equal(resolveSbVideoRecord(sb, {}), null)
})

test('an image path cannot shadow a playable video URL', () => {
  const sb = { id: 2, local_path: 'images/first.png', video_url: 'https://example.org/clip.mp4' }
  assert.equal(videoRecordUrl(resolveSbVideoRecord(sb, {})), sb.video_url)
})

test('keeps legacy local video paths and completed video history', () => {
  const sb = { id: 2, local_path: 'videos/clip.MP4' }
  assert.equal(videoRecordUrl(resolveSbVideoRecord(sb, {})), '/static/videos/clip.MP4')
  const record = { status: 'completed', local_path: 'videos/latest.webm' }
  assert.equal(resolveSbVideoRecord(sb, { 2: [record] }), record)
})
