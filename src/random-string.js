(() => {
  'use strict';

  const digits = '0123456789';
  const lowercase = 'abcdefghijklmnopqrstuvwxyz';
  const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const symbols = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
  const characterGroups = {
    lower: [digits, lowercase],
    mixed: [digits, lowercase, uppercase],
    symbols: [digits, lowercase, uppercase, symbols],
  };
  const lengths = new Set([8, 12, 16, 20, 32]);

  function generate(type, length) {
    if (typeof type !== 'string' || !Object.hasOwn(characterGroups, type)) {
      throw new RangeError('Invalid random string type.');
    }
    if (!lengths.has(length)) throw new RangeError('Invalid random string length.');
    const random = window.crypto;
    if (typeof random?.getRandomValues !== 'function') {
      throw new Error('Secure random number generation is unavailable.');
    }

    const groups = characterGroups[type];
    const alphabet = groups.join('');
    const bytes = new Uint8Array(length);
    // Use only a whole number of repetitions of the alphabet to avoid modulo bias.
    const cutoff = 256 - (256 % alphabet.length);
    while (true) {
      const candidate = [];
      while (candidate.length < length) {
        random.getRandomValues(bytes);
        for (const byte of bytes) {
          if (byte >= cutoff) continue;
          candidate.push(alphabet[byte % alphabet.length]);
          if (candidate.length === length) break;
        }
      }
      // Reject the whole candidate so every permitted result remains equally likely.
      if (groups.every((group) => candidate.some((character) => group.includes(character)))) {
        return candidate.join('');
      }
    }
  }

  window.tsuzuriRandomString = { generate };
})();
