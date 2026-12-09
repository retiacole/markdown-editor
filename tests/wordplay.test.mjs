import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInContext } from 'node:vm';
import { loadMarkdown } from './dom-shim.mjs';

const sandbox = loadMarkdown();
sandbox.markdownEditor = { source: { addEventListener() {} } };
sandbox.editorI18n = { text: (_ja, en) => en };
sandbox.document.querySelector = () => ({ addEventListener() {} });
sandbox.document.addEventListener = () => {};
runInContext(readFileSync(new URL('../src/wordplay.js', import.meta.url), 'utf8'), sandbox);
const { findHaiku, findHeads, scanLines } = sandbox.markdownWordplay;
const plain = value => JSON.parse(JSON.stringify(value));

test('5–7–5 windows keep joined kana, halfwidth voicing and source positions', () => {
  const phrases = ['あいうえきゃ', 'かきくけこｼﾞｬし', 'か\u3099っこうー'];
  const kana = phrases.join('');
  const text = '漢字\r\n「' + kana + '」';
  assert.deepEqual(plain(findHaiku(scanLines(text))), [
    { start: text.indexOf(kana), end: text.indexOf('」'), phrases },
  ]);
});

test('code blocks, nested fences and invalid fence closers use Markdown parsing', () => {
  const text = '前\r\n\r\n> ~~~\r\n> あいうえおかきくけこさしすせそたち\r\n> ~~~ not a closer\r\n> 隠\r\n> ~~~\r\n\r\n    コード\r\n\r\n後';
  const lines = scanLines(text);
  assert.deepEqual(plain(lines.filter(line => line.code).map(line => line.text)), [
    '> ~~~', '> あいうえおかきくけこさしすせそたち', '> ~~~ not a closer', '> 隠', '> ~~~', '    コード',
  ]);
  assert.equal(findHaiku(lines).length, 0);
  assert.deepEqual(plain(findHeads(lines).map(entry => entry.char)), ['前', '後']);
});

test('vertical reading handles marker-only lines, emoji and escaped punctuation', () => {
  const text = '# あ\r > - [x] い\r　う\r***\r- [ ]\r1)\r\\>…\r👩‍💻を書く';
  const heads = plain(findHeads(scanLines(text)));
  assert.deepEqual(heads.map(entry => entry.char), ['あ', 'い', 'う', '>', '👩‍💻']);
  for (const { char, offset } of heads) assert.equal(text.slice(offset, offset + char.length), char);
});

test('candidate and line-head limits stop assembling results', () => {
  assert.equal(findHaiku(scanLines('あ'.repeat(20_000)), 2).length, 2);
  assert.equal(findHeads(scanLines('一\n二\n三'), 2).length, 2);
});
