(() => {
  'use strict';

  const maxFileBytes = 32 * 1024 * 1024;
  const maxManifestBytes = 24 * 1024 * 1024;
  const maxManifestLength = maxManifestBytes * 4 / 3;
  const maxRevisions = 50;
  const maxTextLength = 8 * 1024 * 1024;
  const digestLength = 64;
  const zeroDigest = '0'.repeat(digestLength);
  const digestPattern = /^[0-9a-f]{64}$/;
  const revisionDomain = 'tsuzuri-history-revision-v1';
  const lineEndings = new Set(['\n', '\r\n', '\r']);
  const encoder = new TextEncoder();
  const manifestDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  // The markers are ASCII. Decoding one character per byte preserves their exact offsets.
  const markerDecoder = new TextDecoder('windows-1252');

  // Keep literal marker declarations out of the copy of this script embedded in exports.
  const checksumDeclaration = '<' + 'meta name="tsuzuri-history-integrity-v1"';
  const checksumStart = checksumDeclaration + ' content="';
  const checksumEnd = '">';
  const manifestDeclaration = '<' + 'template id="tsuzuri-history-manifest-v1"';
  const manifestStart = manifestDeclaration + '>';
  const manifestEnd = '<' + '/template>';
  const checksumPlaceholderMarkup = checksumStart + zeroDigest + checksumEnd;

  function integrityError(code) {
    return Object.assign(new Error(code), { code });
  }

  function isFingerprint(value) {
    return typeof value === 'string' && isDigest(value.trim().toLowerCase());
  }

  function isDigest(value) {
    return typeof value === 'string' && value.length === digestLength && digestPattern.test(value);
  }

  async function hashBytes(bytes) {
    const subtle = window.crypto?.subtle;
    if (typeof subtle?.digest !== 'function') throw integrityError('crypto-unavailable');
    const hash = new Uint8Array(await subtle.digest('SHA-256', bytes));
    return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function validRevision(revision) {
    return revision && Number.isFinite(revision.at) && Math.abs(revision.at) <= 8.64e15
      && typeof revision.reason === 'string' && revision.reason.length > 0 && revision.reason.length <= 64
      && typeof revision.name === 'string' && revision.name.length <= 4096
      && typeof revision.text === 'string' && revision.text.length <= maxTextLength
      && lineEndings.has(revision.lineEnding) && typeof revision.hasBom === 'boolean';
  }

  function canonicalRevision({ at, reason, name, text, lineEnding, hasBom }, previous, hash) {
    return { at, reason, name, text, lineEnding, hasBom, previous, hash };
  }

  function validRevisionList(revisions) {
    return Array.isArray(revisions) && revisions.length > 0 && revisions.length <= maxRevisions;
  }

  function revisionBytes({ at, reason, name, text, lineEnding, hasBom }, index, previous) {
    return encoder.encode(JSON.stringify([revisionDomain, index, at, reason, name, text, lineEnding, hasBom, previous]));
  }

  async function makeManifest(revisions) {
    if (!validRevisionList(revisions)) throw integrityError('invalid-format');
    const manifest = { version: 1, revisions: [], head: zeroDigest };
    let bytesUsed = 0;
    for (const [index, revision] of revisions.entries()) {
      if (typeof revision?.text === 'string' && revision.text.length > maxTextLength) {
        throw integrityError('file-too-large');
      }
      if (!validRevision(revision)) throw integrityError('invalid-format');
      const previous = manifest.head;
      const canonical = canonicalRevision(revision, previous, '');
      const bytes = revisionBytes(canonical, index, previous);
      bytesUsed += bytes.byteLength;
      if (bytesUsed > maxManifestBytes) throw integrityError('file-too-large');
      canonical.hash = await hashBytes(bytes);
      manifest.revisions.push(canonical);
      manifest.head = canonical.hash;
    }
    return manifest;
  }

  function canonicalManifest(manifest) {
    if (!manifest || manifest.version !== 1 || !isDigest(manifest.head) || !validRevisionList(manifest.revisions)) return null;
    const revisions = [];
    for (const revision of manifest.revisions) {
      if (!validRevision(revision) || !isDigest(revision.previous) || !isDigest(revision.hash)) return null;
      revisions.push(canonicalRevision(revision, revision.previous, revision.hash));
    }
    return { version: 1, revisions, head: manifest.head };
  }

  function encodeBase64Url(bytes) {
    const chunks = [];
    const chunkSize = 16 * 1024;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)));
    }
    return btoa(chunks.join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function manifestMarkup(manifest) {
    const canonical = canonicalManifest(manifest);
    if (!canonical) throw integrityError('invalid-format');
    const bytes = encoder.encode(JSON.stringify(canonical));
    if (bytes.byteLength > maxManifestBytes) throw integrityError('file-too-large');
    return manifestStart + encodeBase64Url(bytes) + manifestEnd;
  }

  function parseManifest(value) {
    if (!value || value.length % 4 === 1 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
    try {
      const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
      if (binary.length > maxManifestBytes) return null;
      const bytes = new Uint8Array(binary.length);
      for (let offset = 0; offset < binary.length; offset += 1) bytes[offset] = binary.charCodeAt(offset);
      if (encodeBase64Url(bytes) !== value) return null;
      const json = manifestDecoder.decode(bytes);
      const manifest = canonicalManifest(JSON.parse(json));
      return manifest && JSON.stringify(manifest) === json ? manifest : null;
    } catch {
      return null;
    }
  }

  async function matchesChain(manifest) {
    let previous = zeroDigest;
    for (const [index, revision] of manifest.revisions.entries()) {
      if (revision.previous !== previous) return false;
      const hash = await hashBytes(revisionBytes(revision, index, previous));
      if (revision.hash !== hash) return false;
      previous = hash;
    }
    return manifest.head === previous;
  }

  function readMarker(html, declaration, opening, closing, maxLength) {
    const markerStart = html.indexOf(declaration);
    if (markerStart === -1) return { status: 'missing' };
    if (!html.startsWith(opening, markerStart) || html.indexOf(declaration, markerStart + declaration.length) !== -1) {
      return { status: 'invalid' };
    }
    const start = markerStart + opening.length;
    const end = html.indexOf(closing, start);
    if (end < start || end - start > maxLength) return { status: 'invalid' };
    return { status: 'present', value: html.slice(start, end), start, end };
  }

  function readChecksum(html) {
    const marker = readMarker(html, checksumDeclaration, checksumStart, checksumEnd, digestLength);
    if (marker.status === 'present' && !isDigest(marker.value)) return { status: 'invalid' };
    return marker;
  }

  function readManifest(html) {
    return readMarker(html, manifestDeclaration, manifestStart, manifestEnd, maxManifestLength);
  }

  async function seal(html) {
    if (html.length > maxFileBytes) throw integrityError('file-too-large');
    const checksum = readChecksum(html);
    if (checksum.value !== zeroDigest || readManifest(html).status !== 'present') throw integrityError('invalid-format');
    const bytes = encoder.encode(html);
    if (bytes.byteLength > maxFileBytes) throw integrityError('file-too-large');
    const embedded = await hashBytes(bytes);
    const sealed = html.slice(0, checksum.start) + embedded + html.slice(checksum.end);
    return { html: sealed, fingerprint: await hashBytes(encoder.encode(sealed)) };
  }

  async function verify(input, expected = '') {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.byteLength > maxFileBytes) throw integrityError('file-too-large');
    if (typeof expected !== 'string' || (expected.trim() && !isFingerprint(expected))) {
      throw integrityError('invalid-fingerprint');
    }
    const reference = expected.trim().toLowerCase();
    const html = markerDecoder.decode(bytes);
    const checksum = readChecksum(html);
    const manifestMarker = readManifest(html);
    const manifest = parseManifest(manifestMarker.value);
    const hasMarkers = checksum.status !== 'missing' || manifestMarker.status !== 'missing';
    const format = checksum.status === 'present' && manifest ? 'history' : hasMarkers ? 'damaged' : 'unknown';
    let integrityHash;
    if (checksum.status === 'present') {
      const normalized = new Uint8Array(bytes);
      normalized.fill(0x30, checksum.start, checksum.end);
      integrityHash = hashBytes(normalized);
    }
    const [fingerprint, normalizedDigest, chainMatches] = await Promise.all([
      hashBytes(bytes), integrityHash, manifest ? matchesChain(manifest) : undefined,
    ]);
    return {
      format,
      integrity: checksum.status === 'present' ? normalizedDigest === checksum.value ? 'match' : 'mismatch' : 'unavailable',
      chain: manifest ? chainMatches ? 'match' : 'mismatch' : 'unavailable',
      reference: reference ? fingerprint === reference ? 'match' : 'mismatch' : 'none',
      fingerprint,
      revisionCount: manifest?.revisions.length ?? 0,
    };
  }

  window.historyIntegrity = Object.freeze({
    makeManifest, manifestMarkup, checksumPlaceholderMarkup, seal, verify, isFingerprint, maxFileBytes,
  });
})();
