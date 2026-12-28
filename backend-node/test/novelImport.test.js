const { it } = require('node:test');
const assert = require('node:assert/strict');
const { importNovel } = require('../src/services/novelImportService');

it('keeps short chapters between long chapters and at the end of a novel', async () => {
  const long = 'A traveler returns to the empty station.';
  const text = ['Chapter 1', long, 'Chapter 2', 'Run!', 'Chapter 3', long, 'Chapter 4', 'End.'].join('\r\n');
  const { chapters, total } = await importNovel(null, null, { text, aiSummarize: false });
  assert.equal(total, 4);
  assert.deepEqual(chapters.map(c => c.script), [long, 'Run!', long, 'End.']);
});

it('skips empty chapters and applies the limit after identifying short chapters', async () => {
  const text = '第一章\n\n第二章\n风停了。\n第三章\n再见。';
  const { chapters, total } = await importNovel(null, null, { text, maxChapters: 1 });
  assert.equal(total, 2);
  assert.deepEqual(chapters.map(c => [c.title, c.script]), [['第二章', '风停了。']]);
});
