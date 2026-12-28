const { it } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeUniversalSegmentShotDurations: normalize } = require('../src/services/universalSegmentDurationNormalize');

function split(weights, total) {
  const lines = weights.map((weight, i) => '分镜' + (i + 1) + '： ' + weight + '秒: shot ' + i);
  const output = normalize(lines.join('\n'), String(total), total);
  return output.split('\n').map((line, i) => {
    assert.ok(line.endsWith('shot ' + i));
    return Math.round(Number(line.match(/([\d.]+)秒/)[1]) * 10);
  });
}

it('keeps a short last shot without redistributing a long take equally', () => {
  assert.deepEqual(split([100, 1], 4), [39, 1]);
  assert.deepEqual(split([1, 2, 3], 6), [10, 20, 30]);
});

it('keeps every beat positive and the sum equal to the displayed tenths', () => {
  for (const total of [1.2, 1.3, 5.5, 10, 15]) {
    const ticks = split(Array(8).fill(1), total);
    assert.equal(ticks.reduce((a, b) => a + b, 0), Math.round(total * 10));
    assert.ok(ticks.every(n => n > 0));
    assert.ok(Math.max(...ticks) - Math.min(...ticks) <= 1);
  }
});
