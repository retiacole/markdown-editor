import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const window = {};
const script = readFileSync(new URL('../src/history-diff.js', import.meta.url), 'utf8');
runInNewContext(script, { window });
const compare = (before, after) => structuredClone(window.tsuzuriHistoryDiff.compare(before, after));

test('history comparison aligns repeated lines and numbers both revisions', () => {
  const result = compare('章\n本文\n章\n終わり', '本文\n章\n終わり\n章');
  assert.equal(result.removed, 1);
  assert.equal(result.added, 1);
  assert.deepEqual(result.rows, [
    { kind: 'remove', previous: 1, text: '章' },
    { kind: 'same', previous: 2, current: 1, text: '本文' },
    { kind: 'same', previous: 3, current: 2, text: '章' },
    { kind: 'same', previous: 4, current: 3, text: '終わり' },
    { kind: 'add', current: 4, text: '章' },
  ]);
});

test('history comparison distinguishes EOF newlines from added blank lines', () => {
  assert.deepEqual(compare('本文', '本文\n'), { rows: [], added: 0, removed: 0, newline: 'added' });
  assert.deepEqual(compare('本文\n', '本文'), { rows: [], added: 0, removed: 0, newline: 'removed' });
  const blank = compare('本文\n', '本文\n\n');
  assert.equal(blank.newline, 'same');
  assert.equal(blank.added, 1);
  assert.deepEqual(blank.rows.at(-1), { kind: 'add', current: 2, text: '' });
});

test('history comparison preserves far-apart edits while hiding unchanged runs', () => {
  const lines = Array.from({ length: 10_000 }, (_, index) => `Line ${index + 1}`);
  const changed = lines.slice();
  changed[2] = 'Edited near start';
  changed[9_995] = 'Edited near end';
  const result = compare(lines.join('\n'), changed.join('\n'));
  assert.equal(result.truncated, false);
  assert.ok(result.rows.some((row) => row.kind === 'gap' && row.count > 9_000));
  assert.deepEqual(result.rows.filter((row) => row.kind === 'add').map((row) => row.current), [3, 9_996]);
});

test('history comparison detects costly diffs and bounds long lines without cutting a surrogate pair', () => {
  const before = Array.from({ length: 2_000 }, (_, index) => `Previous ${index}`).join('\n');
  const after = Array.from({ length: 2_000 }, (_, index) => `Current ${index}`).join('\n');
  assert.deepEqual(compare(before, after), { tooLarge: true });
  const result = compare('', 'a'.repeat(7_999) + '🙂');
  assert.equal(result.truncated, true);
  assert.equal(result.rows[0].text, 'a'.repeat(7_999) + '…');
});
