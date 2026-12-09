(() => {
  'use strict';

  const { source, editRange, showEditor, announce } = window.markdownEditor;
  const { text: t } = window.editorI18n;
  const outlineButton = document.querySelector('#outline-button');
  const button = document.querySelector('#wordplay-button');
  const panel = document.querySelector('#wordplay-panel');
  const closeButton = document.querySelector('#wordplay-close');
  const haikuList = document.querySelector('#haiku-list');
  const haikuEmpty = document.querySelector('#haiku-empty');
  const headsBox = document.querySelector('#tateyomi-heads');
  const headsEmpty = document.querySelector('#tateyomi-empty');
  const copyButton = document.querySelector('#tateyomi-copy');
  const messageInput = document.querySelector('#tateyomi-message');
  const insertButton = document.querySelector('#tateyomi-insert');
  const scanStatus = document.querySelector('#wordplay-status');
  const hitLimit = 100;
  const headLimit = 200;
  const scanLimit = 200_000;
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ja') : null;

  let timer;
  let scannedText;
  let scannedLanguage;
  let haikuHits = [];
  let headEntries = [];

  function scanLines(text) {
    const lines = [];
    let start = 0;
    for (const newline of text.matchAll(/\r\n?|\n/g)) {
      lines.push({ start, text: text.slice(start, newline.index), code: false });
      start = newline.index + newline[0].length;
    }
    lines.push({ start, text: text.slice(start), code: false });

    // Reuse the editor's Markdown lexer for nested fences and code indentation.
    function markCode(token, line) {
      const first = line;
      for (let newline = token.raw.indexOf('\n'); newline !== -1; newline = token.raw.indexOf('\n', newline + 1)) {
        line++;
      }
      if (token.type === 'code') {
        const end = line + Number(!token.raw.endsWith('\n'));
        for (let index = first; index < end && index < lines.length; index++) lines[index].code = true;
      } else if (token.type === 'list' || token.type === 'list_item' || token.type === 'blockquote') {
        let childLine = first;
        for (const child of token.items ?? token.tokens) childLine = markCode(child, childLine);
      }
      return line;
    }

    for (const { token, line } of window.markdownSourceMap(text).blocks) markCode(token, line - 1);
    return lines;
  }

  // This counts kana morae as an approximation. Combining marks and small
  // kana stay in the same source slice as the preceding kana.
  const smallKana = new Set([...'ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ']);
  const kana = /^(?:\p{Script=Hiragana}|\p{Script=Katakana}|ー)$/u;
  const combiningMark = /^[\u3099\u309a]$/;

  function* kanaRuns(text) {
    let run = [];
    let start = 0;
    for (const char of text) {
      const end = start + char.length;
      const normalized = char >= 'ｦ' && char <= 'ﾟ' ? char.normalize('NFKC') : char;
      if (combiningMark.test(normalized)) {
        if (run.length) run.at(-1).end = end;
      } else if (kana.test(normalized)) {
        if (smallKana.has(normalized) && run.length) run.at(-1).end = end;
        else run.push({ start, end });
      } else if (run.length) {
        yield run;
        run = [];
      }
      start = end;
    }
    if (run.length) yield run;
  }

  function findHaiku(lines, limit = hitLimit) {
    const hits = [];
    for (const line of lines) {
      if (line.code) continue;
      for (const run of kanaRuns(line.text)) {
        for (let start = 0; start + 16 < run.length && hits.length < limit; start++) {
          const first = run[start].start;
          const second = run[start + 5].start;
          const third = run[start + 12].start;
          const end = run[start + 16].end;
          hits.push({
            start: line.start + first,
            end: line.start + end,
            phrases: [
              line.text.slice(first, second),
              line.text.slice(second, third),
              line.text.slice(third, end),
            ],
          });
        }
        if (hits.length >= limit) return hits;
      }
    }
    return hits;
  }

  // --- Vertical reading (tateyomi) ---
  // The head of a line is its first character after stripping, repeatedly,
  // any of: leading spaces/tabs, a heading marker (# …), a blockquote
  // marker (>), a bullet marker (-, *, +), a task marker ([ ] / [x]) that
  // follows a bullet, and an ordered-list marker (1. / 1)).
  const linePrefix = /(?:[^\S\r\n]+|#{1,6}(?:[ \t]+|$)|>[ \t]?|[-*+][ \t]+\[[ xX]\](?:[ \t]+|$)|[-*+](?:[ \t]+|$)|\d{1,9}[.)](?:[ \t]+|$))/y;

  function lineHead(line) {
    let start = 0;
    linePrefix.lastIndex = 0;
    while (linePrefix.exec(line)) start = linePrefix.lastIndex;
    let rest = line.slice(start);
    if (!rest || /^(?:\*(?:[ \t]*\*){2,}|-(?:[ \t]*-){2,}|_(?:[ \t]*_){2,})[ \t]*$/.test(rest)) return null;
    // The scaffold escapes a leading quote marker or backslash.
    if (/^\\[>\\]/.test(rest)) rest = rest.slice(1);
    const char = segmenter?.segment(rest).containing(0)?.segment ?? String.fromCodePoint(rest.codePointAt(0));
    return { char, offsetInLine: line.length - rest.length };
  }

  function findHeads(lines, limit = Infinity) {
    const entries = [];
    for (const line of lines) {
      if (entries.length >= limit) break;
      if (line.code) continue;
      const head = lineHead(line.text);
      if (head) entries.push({ char: head.char, offset: line.start + head.offsetInLine });
    }
    return entries;
  }

  function jumpTo(offset, end = offset) {
    showEditor();
    source.focus({ preventScroll: true });
    source.setSelectionRange(offset, end);
    window.markdownNavigation?.revealSource(offset);
  }

  function renderHaiku() {
    haikuEmpty.hidden = haikuHits.length > 0;
    haikuList.hidden = !haikuHits.length;
    const items = haikuHits.map((hit, index) => {
      const item = document.createElement('li');
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'wordplay-link';
      link.dataset.index = index;
      link.textContent = hit.phrases.join(' ');
      item.append(link);
      return item;
    });
    haikuList.replaceChildren(...items);
  }

  function renderHeads() {
    headsEmpty.hidden = headEntries.length > 0;
    headsBox.hidden = !headEntries.length;
    copyButton.disabled = !headEntries.length;
    const chars = headEntries.map((entry, index) => {
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'tateyomi-char';
      link.dataset.index = index;
      link.textContent = entry.char;
      return link;
    });
    headsBox.replaceChildren(...chars);
  }

  function refresh() {
    window.clearTimeout(timer);
    if (panel.hidden) return;
    const text = source.value;
    const language = document.documentElement.lang;
    if (scannedText === text && scannedLanguage === language) return;
    scannedText = text;
    scannedLanguage = language;
    let status = '';
    try {
      const sample = text.length > scanLimit ? text.slice(0, scanLimit).replace(/[\uD800-\uDBFF]$/, '') : text;
      const lines = scanLines(sample);
      haikuHits = findHaiku(lines, hitLimit + 1);
      headEntries = findHeads(lines, headLimit + 1);
      if (text.length > scanLimit || haikuHits.length > hitLimit || headEntries.length > headLimit) {
        status = t('長い文書では、先頭20万文字から候補100件、行頭200件までを表示します。',
          'For long documents, up to 100 candidates and 200 line heads from the first 200,000 characters are shown.');
      }
      haikuHits.length = Math.min(haikuHits.length, hitLimit);
      headEntries.length = Math.min(headEntries.length, headLimit);
    } catch {
      haikuHits = [];
      headEntries = [];
      status = t('この文書を調べられませんでした。', 'Could not scan this document.');
    }
    scanStatus.textContent = status;
    scanStatus.hidden = !status;
    renderHaiku();
    renderHeads();
  }

  function schedule() {
    window.clearTimeout(timer);
    timer = window.setTimeout(refresh, 120);
  }

  function setPanel(open, restoreFocus = false) {
    if (open && outlineButton.getAttribute('aria-expanded') === 'true') outlineButton.click();
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) refresh();
    else if (restoreFocus) button.focus();
  }

  function insertAcrostic() {
    const characters = segmenter ? Array.from(segmenter.segment(messageInput.value), ({ segment }) => segment) : [...messageInput.value];
    const message = characters.filter((char) => !/\s/u.test(char));
    if (!message.length) {
      announce(t('隠す言葉を入力してください。', 'Enter a message to hide first.'));
      messageInput.focus();
      return;
    }
    // One carrier line per character: the character itself followed by a
    // placeholder the user replaces with their own words. This scaffolds
    // the acrostic; it does not write the carrier sentences.
    const block = message.map((char) => (char === '>' || char === '\\' ? '\\' + char : char) + '…').join('\n');
    showEditor();
    const start = source.selectionStart;
    const end = source.selectionEnd;
    const before = source.value.slice(0, start);
    const after = source.value.slice(end);
    const prefix = before && !before.endsWith('\n') ? '\n' : '';
    const suffix = after && !after.startsWith('\n') ? '\n' : '';
    editRange(start, end, prefix + block + suffix,
      start + prefix.length, start + prefix.length + block.length);
    messageInput.value = '';
    refresh();
    announce(t(
      `縦読みを${message.length}行挿入しました。`,
      `Inserted a ${message.length}-line vertical message.`,
    ));
  }

  async function copyHeads() {
    refresh();
    const text = headEntries.map((entry) => entry.char).join('');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      announce(t('行頭の文字列をコピーしました。', 'Copied the line heads.'));
    } catch {
      announce(t('コピーできませんでした。', 'Could not copy the line heads.'));
    }
  }

  button.addEventListener('click', () => setPanel(panel.hidden));
  outlineButton.addEventListener('click', () => {
    if (outlineButton.getAttribute('aria-expanded') === 'true') setPanel(false);
  });
  closeButton.addEventListener('click', () => setPanel(false, true));
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setPanel(false, true);
  });
  haikuList.addEventListener('click', (event) => {
    const link = event.target.closest('button[data-index]');
    if (!link) return;
    if (scannedText !== source.value) return refresh();
    const hit = haikuHits[Number(link.dataset.index)];
    if (hit) jumpTo(hit.start, hit.end);
  });
  headsBox.addEventListener('click', (event) => {
    const link = event.target.closest('button[data-index]');
    if (!link) return;
    if (scannedText !== source.value) return refresh();
    const entry = headEntries[Number(link.dataset.index)];
    if (entry) jumpTo(entry.offset);
  });
  copyButton.addEventListener('click', copyHeads);
  insertButton.addEventListener('click', insertAcrostic);
  messageInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      insertAcrostic();
    }
  });

  source.addEventListener('input', () => {
    if (!panel.hidden) schedule();
  });
  document.addEventListener('editor:preview', refresh);
  document.addEventListener('editor:document', refresh);
  document.addEventListener('editor:mode', refresh);
  document.addEventListener('editor:language', () => {
    scannedText = undefined;
    refresh();
  });

  // Exposed for the same kind of external checks the other panels allow.
  window.markdownWordplay = { scanLines, findHaiku, findHeads };
})();
