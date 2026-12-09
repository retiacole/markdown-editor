import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/random-string.js', import.meta.url), 'utf8');

function loadGenerator(crypto) {
  const window = { crypto };
  runInNewContext(source, { window });
  return window.tsuzuriRandomString.generate;
}

test('secure generation meets every supported length and character combination', () => {
  const generate = loadGenerator(webcrypto);
  const configurations = [
    ['lower', /^[a-z0-9]+$/],
    ['mixed', /^[A-Za-z0-9]+$/],
    ['symbols', /^[!-~]+$/],
  ];
  for (const [type, alphabet] of configurations) {
    for (const length of [8, 12, 16, 20, 32]) {
      const result = generate(type, length);
      assert.equal(result.length, length);
      assert.match(result, alphabet);
      assert.match(result, /[a-z]/);
      assert.match(result, /[0-9]/);
      if (type !== 'lower') assert.match(result, /[A-Z]/);
      if (type === 'symbols') assert.match(result, /[^A-Za-z0-9]/);
    }
  }
});

test('biased bytes and candidates missing a required character class are discarded', () => {
  const batches = [
    [0, 1, 2, 3, 4, 5, 6, 7],
    [255, 0, 1, 2, 3, 4, 5, 6],
    [10, 1, 2, 3, 4, 5, 6, 7],
  ];
  const generate = loadGenerator({ getRandomValues: (bytes) => bytes.set(batches.shift()) });
  assert.equal(generate('lower', 8), '0123456a');
  assert.equal(batches.length, 0);
});

test('unsupported options and unavailable secure randomness fail explicitly', () => {
  const generate = loadGenerator(webcrypto);
  assert.throws(() => generate('__proto__', 8), /Invalid random string type/);
  assert.throws(() => generate('mixed', 10), /Invalid random string length/);
  assert.throws(() => generate('mixed', '8'), /Invalid random string length/);
  assert.throws(() => loadGenerator()('symbols', 8), /Secure random number generation is unavailable/);
});
