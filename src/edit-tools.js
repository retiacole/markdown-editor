(() => {
  'use strict';

  const { source, editRange, showEditor, announce, workspace } = window.markdownEditor;
  const { text: t } = window.editorI18n;
  const searchButton = document.querySelector('#search-button');
  const panel = document.querySelector('#search-panel');
  const query = document.querySelector('#search-query');
  const replacement = document.querySelector('#replace-query');
  const matchCase = document.querySelector('#search-case');
  const count = document.querySelector('#search-count');
  const previous = document.querySelector('#search-prev');
  const next = document.querySelector('#search-next');
  const replaceOne = document.querySelector('#replace-one');
  const replaceAll = document.querySelector('#replace-all');
  let numbers = new Intl.NumberFormat(window.editorI18n.language);
  let matches = [];

  function matchAtOrAfter(offset) {
    let low = 0;
    let high = matches.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (matches[middle].start < offset) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  function currentMatch() {
    const index = matchAtOrAfter(source.selectionStart);
    const match = matches[index];
    return match?.start === source.selectionStart && match.end === source.selectionEnd ? index : -1;
  }

  function updateControls() {
    const enabled = matches.length > 0;
    previous.disabled = next.disabled = replaceOne.disabled = replaceAll.disabled = !enabled;
    const current = currentMatch();
    const total = numbers.format(matches.length);
    const countLabel = t('件', matches.length === 1 ? 'match' : 'matches');
    const message = query.value
      ? (current >= 0 ? `${numbers.format(current + 1)} / ${total} ${countLabel}` : `${total} ${countLabel}`)
      : '';
    if (count.textContent !== message) count.textContent = message;
  }

  function findMatches() {
    const text = query.value;
    if (!text) {
      matches = [];
    } else {
      // Search syntax is literal, including punctuation and backslashes.
      const literal = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(literal, matchCase.checked ? 'gu' : 'giu');
      matches = Array.from(source.value.matchAll(pattern), match => ({
        start: match.index,
        end: match.index + match[0].length,
      }));
    }
    updateControls();
  }

  function selectMatch(index, focus) {
    if (!matches.length) return;
    const match = matches[(index + matches.length) % matches.length];
    if (focus) {
      source.focus({ preventScroll: true });
      source.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    source.setSelectionRange(match.start, match.end);
    window.markdownNavigation?.revealSource(match.start);
    updateControls();
  }

  function navigate(direction) {
    const current = currentMatch();
    if (current >= 0) {
      selectMatch(current + direction, true);
      return;
    }
    const nextIndex = matchAtOrAfter(direction > 0 ? source.selectionEnd : source.selectionStart);
    selectMatch(direction > 0 ? nextIndex : nextIndex - 1, true);
  }

  function selectNearCaret() {
    findMatches();
    if (currentMatch() === -1) selectMatch(matchAtOrAfter(source.selectionStart), false);
  }

  function openSearch(focusReplacement = false) {
    showEditor();
    if (panel.hidden) {
      const selected = source.value.slice(source.selectionStart, source.selectionEnd);
      if (selected && !selected.includes('\n')) query.value = selected;
      panel.hidden = false;
      searchButton.setAttribute('aria-expanded', 'true');
      selectNearCaret();
    }
    const field = focusReplacement ? replacement : query;
    field.focus();
    field.select();
  }

  function closeSearch(focusSource = true) {
    panel.hidden = true;
    searchButton.setAttribute('aria-expanded', 'false');
    if (focusSource) source.focus({ preventScroll: true });
  }

  function replaceCurrent() {
    if (!matches.length) return;
    const current = currentMatch();
    const match = matches[(current < 0 ? matchAtOrAfter(source.selectionStart) : current) % matches.length];
    const end = match.start + replacement.value.length;
    editRange(match.start, match.end, replacement.value, end);
    findMatches();
    selectMatch(matchAtOrAfter(end), false);
    announce(t('1 件を置換しました。', 'Replaced 1 match.'));
  }

  function replaceEveryMatch() {
    if (!matches.length) return;
    const matchesBeforeEdit = matches;
    const last = matchesBeforeEdit.at(-1);
    const first = matchesBeforeEdit[0];
    const text = source.value;
    const parts = [];
    let start = first.start;
    for (const match of matchesBeforeEdit) {
      parts.push(text.slice(start, match.start), replacement.value);
      start = match.end;
    }
    editRange(first.start, last.end, parts.join(''), first.start + replacement.value.length);
    findMatches();
    const total = numbers.format(matchesBeforeEdit.length);
    announce(t(`${total} 件を置換しました。`, `Replaced ${total} ${matchesBeforeEdit.length === 1 ? 'match' : 'matches'}.`));
  }

  searchButton.setAttribute('aria-expanded', 'false');
  searchButton.addEventListener('click', () => panel.hidden ? openSearch() : closeSearch());
  document.querySelector('#search-close').addEventListener('click', () => closeSearch());
  query.addEventListener('input', selectNearCaret);
  matchCase.addEventListener('change', selectNearCaret);
  previous.addEventListener('click', () => navigate(-1));
  next.addEventListener('click', () => navigate(1));
  replaceOne.addEventListener('click', replaceCurrent);
  replaceAll.addEventListener('click', replaceEveryMatch);
  source.addEventListener('input', () => { if (!panel.hidden) findMatches(); });
  source.addEventListener('select', () => { if (!panel.hidden) updateControls(); });
  document.addEventListener('editor:document', () => { if (!panel.hidden) selectNearCaret(); });
  document.addEventListener('editor:language', () => {
    numbers = new Intl.NumberFormat(window.editorI18n.language);
    updateControls();
  });
  document.addEventListener('editor:mode', () => {
    if (workspace.dataset.mode === 'preview' && !panel.hidden) closeSearch(false);
  });

  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]')) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      openSearch(event.shiftKey);
      return;
    }
    if (panel.hidden) return;
    if (event.key === 'Escape' && (panel.contains(event.target) || event.target === source)) {
      event.preventDefault();
      closeSearch();
    } else if (event.key === 'F3') {
      event.preventDefault();
      navigate(event.shiftKey ? -1 : 1);
    } else if (event.key === 'Enter' && event.target === query) {
      event.preventDefault();
      const current = currentMatch();
      if (current >= 0 && !event.shiftKey) selectMatch(current, true);
      else navigate(event.shiftKey ? -1 : 1);
    } else if (event.key === 'Enter' && event.target === replacement) {
      event.preventDefault();
      replaceCurrent();
    }
  });
})();

(() => {
  'use strict';

  const editor = window.markdownEditor;
  const { source, preview, workspace, editRange, showEditor, announce } = editor;
  const { text: t } = window.editorI18n;
  const launch = document.querySelector('#table-button');
  const dialog = document.querySelector('#table-dialog');
  const title = document.querySelector('#table-heading');
  const confirm = document.querySelector('#table-confirm');
  const grid = document.querySelector('#table-editor-grid');
  const head = grid.tHead;
  const body = grid.tBodies[0];
  const alignments = [
    ['', '---', '標準', 'Default'],
    ['left', ':---', '左揃え', 'Left'],
    ['center', ':---:', '中央揃え', 'Center'],
    ['right', '---:', '右揃え', 'Right'],
  ];
  let cellRows;
  let columnAlignments;
  let range;

  function blockContentEnd(text, block) {
    return block.start + text.slice(block.start, block.end).replace(/\n+$/, '').length;
  }

  function findTableRange(text) {
    const { selectionStart, selectionEnd } = source;
    const position = selectionEnd > selectionStart && text[selectionEnd - 1] === '\n'
      ? selectionEnd - 1 : selectionEnd;
    const { blocks } = window.markdownSourceMap(text);
    const hit = blocks.find(block => block.type === 'table' && block.start <= selectionStart
      && position >= block.start && position <= blockContentEnd(text, block));
    if (hit) {
      return { text, start: hit.start, end: blockContentEnd(text, hit), token: hit.token };
    }
    // Add after the current Markdown block so existing prose, lists, and code fences stay intact.
    const block = blocks.find(block => block.start <= position && position < block.end);
    const offset = block && block.type !== 'space' ? blockContentEnd(text, block) : position;
    return { text, start: offset, end: offset };
  }

  function makeButton(label, style, id, itemIndex, disabled = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = style;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.dataset[id] = itemIndex;
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(icon.namespaceURI, 'use');
    icon.classList.add('icon');
    icon.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', '#icon-close');
    icon.append(use);
    button.append(icon);
    button.disabled = disabled;
    return button;
  }

  function makeColumnTools(column) {
    const heading = document.createElement('th');
    heading.scope = 'col';
    const tools = document.createElement('div');
    tools.className = 'table-column-tools';
    const number = document.createElement('span');
    number.textContent = t(`${column + 1}列`, `Col. ${column + 1}`);
    const align = document.createElement('select');
    align.className = 'table-align';
    align.dataset.alignColumn = column;
    align.setAttribute('aria-label', t(`${column + 1}列目の配置`, `Column ${column + 1} alignment`));
    for (const [value, , ja, en] of alignments) {
      const choice = document.createElement('option');
      choice.value = value;
      choice.textContent = t(ja, en);
      align.append(choice);
    }
    align.value = columnAlignments[column];
    const remove = makeButton(t(`${column + 1}列目を削除`, `Remove column ${column + 1}`),
      'tool-button table-delete', 'deleteColumn', column, columnAlignments.length === 1);
    tools.append(number, align, remove);
    heading.append(tools);
    return heading;
  }

  function addRowToGrid(parent, index) {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    const tools = document.createElement('div');
    tools.className = 'table-row-tools';
    const label = document.createElement('span');
    label.textContent = index === 0 ? t('見出し', 'Header') : t(`${index}行`, `Row ${index}`);
    tools.append(label);
    if (index) tools.append(makeButton(t(`${index}行目を削除`, `Remove row ${index}`),
      'tool-button table-delete', 'deleteRow', index));
    heading.append(tools);
    row.append(heading);
    for (const [column, value] of cellRows[index].entries()) {
      const cell = document.createElement('td');
      const field = document.createElement('input');
      field.className = 'table-cell';
      field.type = 'text';
      field.value = value;
      field.autocomplete = 'off';
      field.autofocus = index === 0 && column === 0;
      field.dataset.cellRow = index;
      field.dataset.cellColumn = column;
      field.setAttribute('aria-label', index === 0
        ? t(`${column + 1}列目の見出し`, `Column ${column + 1} heading`)
        : t(`${index}行目、${column + 1}列目`, `Row ${index}, column ${column + 1}`));
      cell.append(field);
      row.append(cell);
    }
    parent.append(row);
  }

  function renderGrid() {
    const columns = document.createElement('tr');
    const corner = document.createElement('th');
    corner.scope = 'col';
    corner.textContent = t('行', 'Row');
    columns.append(corner, ...columnAlignments.map((_, column) => makeColumnTools(column)));
    head.replaceChildren(columns);
    body.replaceChildren();
    addRowToGrid(head, 0);
    for (let row = 1; row < cellRows.length; row += 1) addRowToGrid(body, row);
  }

  function focusCell(row, column) {
    grid.querySelector(`[data-cell-row="${row}"][data-cell-column="${column}"]`).focus();
  }

  function updateTableLabels() {
    const editing = Boolean(range?.token);
    title.textContent = editing ? t('表を編集', 'Edit table') : t('表を挿入', 'Insert table');
    confirm.textContent = editing ? t('表を更新', 'Update table') : t('挿入', 'Insert');
  }

  function unusedBodyCells(line, width) {
    const cells = [];
    const firstContent = line.search(/\S/);
    let start = 0;
    for (const marker of line.matchAll(/(\\*)\|/g)) {
      if (marker[1].length % 2 === 1) continue;
      const end = marker.index + marker[0].length - 1;
      if (end !== firstContent) cells.push(line.slice(start, end).trim());
      start = end + 1;
    }
    if (start < line.trimEnd().length || !line.includes('|')) cells.push(line.slice(start).trim());
    return cells.slice(width).map(cell => cell.replace(/\\\|/g, '|'));
  }

  function loadExistingTable(token) {
    columnAlignments = token.align.map(value => value ?? '');
    cellRows = [token.header, ...token.rows].map(row => row.map(cell => cell.text));
    const rawRows = token.raw.trimEnd().split('\n').slice(2);
    for (const [index, row] of rawRows.entries()) {
      cellRows[index + 1]?.push(...unusedBodyCells(row, token.header.length));
    }
    // GFM ignores overflow cells. Show them during editing so updating a table preserves the text.
    const width = cellRows.reduce((maximum, row) => Math.max(maximum, row.length), token.header.length);
    while (columnAlignments.length < width) columnAlignments.push('');
    for (const row of cellRows) while (row.length < width) row.push('');
  }

  function openTable() {
    showEditor();
    range = findTableRange(source.value);
    const token = range.token;
    if (token) {
      loadExistingTable(token);
    } else {
      columnAlignments = ['', ''];
      cellRows = [['', ''], ['', ''], ['', '']];
    }
    updateTableLabels();
    renderGrid();
    dialog.showModal();
  }

  function cellMarkdown(value) {
    return value.trim().replace(/[\r\n]+/g, ' ').replace(/(\\*)\|/g, (_, backslashes) =>
      backslashes.length % 2 ? `${backslashes}|` : `${backslashes}\\|`
    );
  }

  function tableMarkdown() {
    const wrap = cells => `| ${cells.join(' | ')} |`;
    const [header, ...data] = cellRows;
    const markup = columnAlignments.map(current => alignments.find(([value]) => value === current)[1]);
    return [wrap(header.map(cellMarkdown)), wrap(markup), ...data.map(row => wrap(row.map(cellMarkdown)))].join('\n');
  }

  function insertTable() {
    if (source.value !== range.text) {
      dialog.close();
      announce(t('文書が変更されたため、表をもう一度開いてください。', 'The document changed. Open the table editor again.'));
      return;
    }
    const { text, start, end, token } = range;
    const markdown = tableMarkdown();
    const before = text.slice(0, start);
    const after = text.slice(end);
    const prefix = token || !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const suffix = token || after.startsWith('\n\n') ? '' : !after || after.startsWith('\n') ? '\n' : '\n\n';
    dialog.close();
    editRange(start, end, prefix + markdown + suffix, start + prefix.length, start + prefix.length + markdown.length);
    announce(token ? t('表を更新しました。', 'Table updated.') : t('表を挿入しました。', 'Table inserted.'));
  }

  launch.addEventListener('click', openTable);
  document.querySelector('#table-close').addEventListener('click', () => dialog.close());
  document.querySelector('#table-cancel').addEventListener('click', () => dialog.close());
  confirm.addEventListener('click', insertTable);
  document.querySelector('#table-add-row').addEventListener('click', () => {
    cellRows.push(columnAlignments.map(() => ''));
    renderGrid();
    focusCell(cellRows.length - 1, 0);
  });
  document.querySelector('#table-add-column').addEventListener('click', () => {
    columnAlignments.push('');
    cellRows.forEach(row => row.push(''));
    renderGrid();
    focusCell(0, columnAlignments.length - 1);
  });
  grid.addEventListener('click', event => {
    const remove = event.target.closest('button[data-delete-row], button[data-delete-column]');
    if (!remove || remove.disabled) return;
    if (remove.dataset.deleteRow !== undefined) {
      const row = Number(remove.dataset.deleteRow);
      cellRows.splice(row, 1);
      renderGrid();
      focusCell(Math.min(row, cellRows.length - 1), 0);
    } else {
      const column = Number(remove.dataset.deleteColumn);
      columnAlignments.splice(column, 1);
      cellRows.forEach(row => row.splice(column, 1));
      renderGrid();
      focusCell(0, Math.min(column, columnAlignments.length - 1));
    }
  });
  grid.addEventListener('input', event => {
    const { cellRow, cellColumn, alignColumn } = event.target.dataset;
    if (cellRow !== undefined) cellRows[cellRow][cellColumn] = event.target.value;
    if (alignColumn !== undefined) columnAlignments[alignColumn] = event.target.value;
  });
  grid.addEventListener('paste', event => {
    const field = event.target.closest('.table-cell');
    const text = event.clipboardData?.getData('text/plain');
    if (!field || !text || !/[\r\n]/.test(text)) return;
    event.preventDefault();
    field.setRangeText(text.replace(/\r\n|[\r\n]/g, ' '), field.selectionStart, field.selectionEnd, 'end');
    cellRows[field.dataset.cellRow][field.dataset.cellColumn] = field.value;
  });
  document.addEventListener('editor:document', () => {
    if (dialog.open) dialog.close();
  });
  document.addEventListener('editor:language', () => {
    updateTableLabels();
    if (dialog.open) renderGrid();
  });
  updateTableLabels();

  const blockSelector = ':is(p,h1,h2,h3,h4,h5,h6)[data-source-offset]';
  const tableSelector = '.table-scroll[data-source-offset]';
  let previewSource;
  let previewDocument;
  let activeEdit;

  function previewIsCurrent() {
    return workspace.dataset.mode !== 'edit' && previewSource === source.value
      && previewDocument === editor.activeDocumentId;
  }

  function localizePreviewControls() {
    for (const control of preview.querySelectorAll('.preview-editable')) {
      control.title = t('ダブルクリックまたは Enter で編集', 'Double-click or press Enter to edit');
    }
    for (const checkbox of preview.querySelectorAll('input[type="checkbox"]:enabled')) {
      checkbox.title = t('原文のチェックを切り替える', 'Toggle this task in the source');
    }
  }

  function wirePreview() {
    previewSource = source.value;
    previewDocument = editor.activeDocumentId;
    if (activeEdit && !preview.contains(activeEdit)) activeEdit = null;
    for (const checkbox of preview.querySelectorAll('input[type="checkbox"]')) {
      checkbox.disabled = window.markdownTaskOffset(checkbox) === undefined;
    }
    const editable = preview.querySelectorAll(`:scope > ${blockSelector}, :scope > ${tableSelector} :is(th,td)`);
    if (editable.length) {
      const { blocks } = window.markdownSourceMap(previewSource);
      const editableOffsets = new Set(blocks.filter(({ type }) => type === 'paragraph' || type === 'heading').map(({ start }) => start));
      for (const element of editable) {
        if (element.hasAttribute('data-source-offset') && !editableOffsets.has(Number(element.dataset.sourceOffset))) continue;
        element.classList.add('preview-editable');
        element.tabIndex = 0;
      }
    }
    localizePreviewControls();
  }

  function tableCellRanges(row) {
    const ranges = [];
    let start = 0;
    let escapes = 0;
    for (let index = 0; index < row.length; index += 1) {
      const char = row[index];
      if (char === '|' && escapes % 2 === 0) {
        ranges.push([start, index]);
        start = index + 1;
      }
      escapes = char === '\\' ? escapes + 1 : 0;
    }
    ranges.push([start, row.length]);
    if (ranges.length > 1 && !row.slice(...ranges[0]).trim()) ranges.shift();
    if (ranges.length > 1 && !row.slice(...ranges.at(-1)).trim()) ranges.pop();
    return ranges;
  }

  function tableCellEditRange(cell, block) {
    const lineIndex = cell.localName === 'th' ? 0 : cell.parentElement.sectionRowIndex + 2;
    const lines = previewSource.slice(block.start, block.end).split('\n');
    const line = lines[lineIndex];
    if (line === undefined) return null;
    const lineStart = block.start + lines.slice(0, lineIndex).reduce((offset, text) => offset + text.length + 1, 0);
    const ranges = tableCellRanges(line);
    const bounds = ranges[cell.cellIndex];
    if (!bounds) {
      // GFM displays absent trailing cells as empty. Materialize only the
      // missing cells up to the one being edited, preserving the rest of the row.
      const end = line.trimEnd().length;
      const trailingPipe = ranges.at(-1)[1] < end;
      const missingColumns = cell.cellIndex - ranges.length;
      return {
        start: lineStart + end, end: lineStart + end,
        replace: (text) => {
          const value = cellMarkdown(text);
          if (!value) return '';
          const prefix = (trailingPipe ? '' : ' |') + '  |'.repeat(missingColumns);
          return `${prefix} ${value}${trailingPipe ? ' |' : ''}`;
        },
      };
    }

    const [start, end] = bounds;
    const raw = line.slice(start, end);
    const empty = !raw.trim();
    const from = start + (empty ? Math.floor(raw.length / 2) : raw.length - raw.trimStart().length);
    const to = empty ? from : start + raw.trimEnd().length;
    return {
      start: lineStart + from, end: lineStart + to,
      replace: (text) => {
        const value = cellMarkdown(text);
        const escapes = value.match(/\\+$/)?.[0].length ?? 0;
        return to === end && line[end] === '|' && escapes % 2 ? value + ' ' : value;
      },
    };
  }

  function editPreview(element) {
    if (activeEdit || !previewIsCurrent()) return;
    const table = element.closest(tableSelector);
    const blockStart = Number((table || element).dataset.sourceOffset);
    const snapshot = previewSource;
    const owner = previewDocument;
    const { blocks } = window.markdownSourceMap(snapshot);
    const block = blocks.find((entry) => entry.start === blockStart);
    const type = table ? 'table' : element.localName === 'p' ? 'paragraph' : 'heading';
    if (block?.type !== type) return;
    const range = table ? tableCellEditRange(element, block) : {
      start: block.start, end: blockContentEnd(snapshot, block), replace: (value) => value.replace(/\n+$/, ''),
    };
    if (!range) return;
    const original = snapshot.slice(range.start, range.end);
    const field = document.createElement('textarea');
    field.className = 'preview-edit-field';
    field.value = original;
    field.rows = Math.min(12, original.split('\n').length + 1);
    field.setAttribute('aria-label', table
      ? t('表のセルの Markdown', 'Table cell Markdown') : t('本文の Markdown', 'Block Markdown'));
    field.setAttribute('aria-description', t('Ctrl／⌘ + Enter で反映、Esc で取り消し', 'Ctrl/Command+Enter to apply, Esc to cancel'));
    const saved = table ? [...element.childNodes] : [];
    activeEdit = field;
    if (table) element.replaceChildren(field);
    else {
      field.dataset.sourceOffset = blockStart;
      element.replaceWith(field);
    }
    document.dispatchEvent(new Event('editor:preview-layout'));
    field.focus();
    field.select();

    function finish(commit, restoreFocus = false) {
      if (activeEdit !== field) return;
      activeEdit = null;
      if (!preview.contains(field)) return;
      if (table) element.replaceChildren(...saved);
      else field.replaceWith(element);
      document.dispatchEvent(new Event('editor:preview-layout'));
      if (restoreFocus) element.focus();
      if (!commit || field.value === original) return;
      if (source.value !== snapshot || editor.activeDocumentId !== owner) {
        announce(t('文書が変更されたため、編集を中止しました。', 'The document changed, so the edit was cancelled.'));
        return;
      }
      const replacement = range.replace(field.value);
      if (replacement === original) return;
      showEditor();
      editRange(range.start, range.end, replacement, range.start + replacement.length);
      announce(table ? t('表のセルを更新しました。', 'Updated the table cell.')
        : t('プレビューから本文を更新しました。', 'Updated the document from the preview.'));
    }

    field.addEventListener('blur', () => finish(true));
    field.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(false, true);
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        finish(true);
      }
    });
  }

  preview.addEventListener('change', (event) => {
    if (!event.target.matches('input[type="checkbox"]')) return;
    const checkbox = event.target;
    const offset = window.markdownTaskOffset(checkbox);
    if (offset === undefined) return;
    const marker = previewSource[offset];
    if (!previewIsCurrent() || ![' ', 'x', 'X'].includes(marker)) {
      checkbox.checked = marker !== ' ';
      return;
    }
    const checked = checkbox.checked;
    // Keep this DOM in sync with the snapshot it represents. A quick Undo
    // can restore that snapshot before the debounced preview redraws.
    checkbox.checked = marker !== ' ';
    showEditor();
    editRange(offset, offset + 1, checked ? 'x' : ' ', offset + 1);
    announce(checked ? t('タスクを完了にしました。', 'Marked the task as complete.')
      : t('タスクを未完了に戻しました。', 'Marked the task as incomplete.'));
  });
  preview.addEventListener('dblclick', (event) => {
    if (!(event.target instanceof Element) || event.target.closest('a,button,input,textarea')) return;
    const element = event.target.closest('.preview-editable');
    if (element) editPreview(element);
  });
  preview.addEventListener('keydown', (event) => {
    if (event.isComposing || event.key !== 'Enter' || !event.target.matches('.preview-editable')) return;
    event.preventDefault();
    editPreview(event.target);
  });
  document.addEventListener('editor:preview', wirePreview);
  document.addEventListener('editor:language', localizePreviewControls);
  wirePreview();
})();

(() => {
  'use strict';

  const editor = window.markdownEditor;
  const { source, editRange, showEditor, announce, captureDraftHistory } = editor;
  const { text: t } = window.editorI18n;
  const button = document.querySelector('#fixup-button');
  const dialog = document.querySelector('#notation-dialog');
  const options = document.querySelector('#notation-options');
  const description = document.querySelector('#notation-description');
  const more = document.querySelector('#notation-more');
  const apply = document.querySelector('#notation-apply');
  const reviewLimit = 100;
  let review;

  function buildChoice(value, fix, line) {
    const item = document.createElement('li');
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    const samples = document.createElement('span');
    const position = document.createElement('span');
    position.className = 'notation-line';
    const closingFence = fix.kind === 'closing-fence';
    position.textContent = closingFence ? t('文書の末尾にコードブロックの閉じ記号を追加',
      'Add an explicit closing fence at the end of the document') : t(line + '行目', 'Line ' + line);
    const sample = (prefix, text) => {
      const caption = document.createElement('span');
      caption.className = 'sr-only';
      caption.textContent = prefix;
      const code = document.createElement('code');
      code.textContent = text;
      return [caption, code];
    };
    const arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = ' → ';
    samples.append(position);
    if (!closingFence) samples.append(...sample(t('修正前 ', 'Before '), value.slice(fix.from, fix.to)), arrow);
    samples.append(...sample(t('修正後 ', 'After '), closingFence ? fix.replacement.trim() : fix.replacement));
    label.append(checkbox, samples);
    item.append(label);
    options.append(item);
    return { fix, checkbox };
  }

  button.addEventListener('click', () => {
    const { value, selectionStart, selectionEnd } = source;
    const fixes = window.findMarkdownNotationFixes(value, selectionStart, selectionEnd, reviewLimit + 1);
    if (!fixes.length) {
      announce(t('修正候補はありませんでした。', 'No notation fixes found.'));
      return;
    }
    description.textContent = selectionStart < selectionEnd
      ? t('選択範囲の修正候補です。適用するものを選んでください。', 'Choose which suggestions to apply to the selected text.')
      : t('文書の修正候補です。適用するものを選んでください。', 'Choose which suggestions to apply to the document.');
    more.hidden = fixes.length <= reviewLimit;
    apply.disabled = true;
    options.replaceChildren();
    let line = 1;
    let nextBreak = value.indexOf('\n');
    const choices = fixes.slice(0, reviewLimit).map((fix) => {
      while (nextBreak !== -1 && nextBreak < fix.from) {
        line += 1;
        nextBreak = value.indexOf('\n', nextBreak + 1);
      }
      return buildChoice(value, fix, line);
    });
    review = { value, documentId: editor.activeDocumentId, choices };
    dialog.returnValue = '';
    dialog.showModal();
  });

  options.addEventListener('change', () => {
    apply.disabled = !options.querySelector('input:checked');
  });

  dialog.addEventListener('close', () => {
    const accepted = dialog.returnValue === 'apply';
    dialog.returnValue = '';
    const currentReview = review;
    review = undefined;
    if (!accepted || !currentReview) return;
    const { value, documentId, choices } = currentReview;
    if (editor.activeDocumentId !== documentId || source.value !== value) {
      announce(t('文書が変わりました。修正候補を開き直してください。', 'The document changed. Review the suggestions again.'));
      return;
    }
    const selected = choices.filter(({ checkbox }) => checkbox.checked).map(({ fix }) => fix);
    if (!selected.length) return;
    const from = selected[0].from;
    let last = from;
    const parts = [];
    for (const fix of selected) {
      parts.push(value.slice(last, fix.from), fix.replacement);
      last = fix.to;
    }
    const replacement = parts.join('');
    showEditor();
    captureDraftHistory();
    editRange(from, last, replacement, from, from + replacement.length);
    const count = new Intl.NumberFormat(window.editorI18n.language).format(selected.length);
    announce(t(count + '件を修正しました。', 'Applied ' + count + (selected.length === 1 ? ' fix.' : ' fixes.')));
  });
})();
