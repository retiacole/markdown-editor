(() => {
  'use strict';

  const editor = window.markdownEditor;
  const { text: t } = window.editorI18n;
  const byId = (id) => document.getElementById(id);
  const templatesDialog = byId('templates-dialog');
  const templateLibrary = byId('template-library');
  const templateForm = byId('template-editor');
  const templateName = byId('template-name');
  const templateText = byId('template-text');
  const templateMessage = byId('template-message');
  const createTemplateButton = byId('template-create');
  const fromDocumentButton = byId('template-from-document');
  const searchDialog = byId('tab-search-dialog');
  const searchField = byId('tab-search-field');
  const searchResults = byId('tab-search-results');
  const searchStatus = byId('tab-search-status');
  const storageKey = 'tsuzuri-templates-v1';
  const markdownSuffix = /\.(?:md|markdown|mdown|mkd|mkdn|mdwn)$/i;
  const resultLimit = 100;

  const builtIns = [
    {
      name: ['議事録', 'Meeting notes'],
      text: [
        '# 議事録\n\n日付：{{date}}\n参加者：\n\n## 議題\n\n- \n\n## 決まったこと\n\n- \n\n## 次のアクション\n\n- [ ] \n',
        '# Meeting notes\n\nDate: {{date}}\nAttendees:\n\n## Agenda\n\n- \n\n## Decisions\n\n- \n\n## Action items\n\n- [ ] \n',
      ],
    },
    {
      name: ['調査メモ', 'Research notes'],
      text: [
        '# 調査メモ\n\n日付：{{date}}\n\n## 調べたいこと\n\n## わかったこと\n\n## 出典\n\n- \n',
        '# Research notes\n\nDate: {{date}}\n\n## Questions\n\n## Findings\n\n## Sources\n\n- \n',
      ],
    },
    {
      name: ['週次レビュー', 'Weekly review'],
      text: [
        '# 週次レビュー\n\n日付：{{date}}\n\n## 進んだこと\n\n- \n\n## 残っている課題\n\n- \n\n## 来週やること\n\n- [ ] \n',
        '# Weekly review\n\nDate: {{date}}\n\n## Progress\n\n- \n\n## Open issues\n\n- \n\n## Next week\n\n- [ ] \n',
      ],
    },
  ];

  let previousTemplate = null;
  let formTrigger = null;

  function makeButton(label, className, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.addEventListener('click', onClick);
    return button;
  }

  function readTemplates() {
    const raw = localStorage.getItem(storageKey);
    const templates = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(templates) || templates.some((item) =>
      typeof item?.id !== 'string' || typeof item.name !== 'string' || typeof item.text !== 'string')) {
      throw new Error('Invalid template storage');
    }
    return templates;
  }

  function updateTemplates(previous, next) {
    try {
      const templates = readTemplates();
      if (!previous) {
        templates.push(next);
      } else {
        const index = templates.findIndex((item) => item.id === previous.id);
        if (index === -1 || templates[index].name !== previous.name || templates[index].text !== previous.text) {
          templateMessage.textContent = t(
            '別の画面でこのテンプレートが変更されました。テンプレート一覧を開き直してください。',
            'This template has changed in another window. Reopen the template list.',
          );
          return false;
        }
        if (next) templates[index] = next;
        else templates.splice(index, 1);
      }
      localStorage.setItem(storageKey, JSON.stringify(templates));
      return true;
    } catch {
      templateMessage.textContent = t(
        'テンプレートの変更をブラウザーに保存できませんでした。',
        'Could not save template changes in this browser.',
      );
      return false;
    }
  }

  function openTemplate(name, text) {
    const now = new Date();
    const pad = (part) => String(part).padStart(2, '0');
    const date = [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
    const title = name.replaceAll('{{date}}', date);
    const filename = markdownSuffix.test(title) ? title : title + '.md';
    templatesDialog.close();
    editor.openTemplateDocument(filename, text.replaceAll('{{date}}', date));
  }

  function templateListItem(name, text) {
    const item = document.createElement('li');
    item.append(makeButton(name, 'workspace-result', () => openTemplate(name, text)));
    return item;
  }

  function renderTemplateLibrary() {
    byId('template-built-ins').replaceChildren(...builtIns.map(({ name, text }) =>
      templateListItem(t(...name), t(...text))));
    const customList = byId('template-custom');
    const empty = byId('template-empty');
    try {
      const templates = readTemplates();
      customList.replaceChildren(...templates.map((template) => {
        const item = templateListItem(template.name, template.text);
        const edit = makeButton(t('編集', 'Edit'), 'tool-button', () => showTemplateEditor(edit, template, template));
        edit.setAttribute('aria-label', t(template.name + 'を編集', 'Edit ' + template.name));
        const remove = makeButton(t('削除', 'Delete'), 'tool-button', () => {
          if (!window.confirm(t(
            '「' + template.name + '」を削除しますか？',
            'Delete “' + template.name + '”?',
          ))) return;
          if (!updateTemplates(template, null)) return;
          templateMessage.textContent = t('テンプレートを削除しました。', 'Template deleted.');
          renderTemplateLibrary();
          createTemplateButton.focus();
        });
        remove.setAttribute('aria-label', t(template.name + 'を削除', 'Delete ' + template.name));
        item.append(edit, remove);
        return item;
      }));
      empty.hidden = templates.length !== 0;
    } catch {
      customList.replaceChildren();
      empty.hidden = true;
      templateMessage.textContent = t(
        'ブラウザーに保存したテンプレートを読み込めませんでした。',
        'Could not load templates saved in this browser.',
      );
    }
  }

  function showTemplateEditor(trigger, values, previous = null) {
    formTrigger = trigger;
    previousTemplate = previous;
    templateName.setCustomValidity('');
    templateName.value = values?.name || '';
    templateText.value = values?.text || '';
    templateMessage.textContent = '';
    templateLibrary.hidden = true;
    templateForm.hidden = false;
    templateName.focus();
  }

  function showTemplateLibrary() {
    templateForm.hidden = true;
    templateLibrary.hidden = false;
  }

  byId('templates-button').addEventListener('click', () => {
    templateMessage.textContent = '';
    showTemplateLibrary();
    renderTemplateLibrary();
    templatesDialog.showModal();
  });
  createTemplateButton.addEventListener('click', () => showTemplateEditor(createTemplateButton));
  fromDocumentButton.addEventListener('click', () => {
    const { name, text } = editor.getActiveDocument();
    showTemplateEditor(fromDocumentButton, {
      name: name.replace(markdownSuffix, '').replace(/\.txt$/i, '').trim().slice(0, 120),
      text,
    });
  });
  byId('template-cancel').addEventListener('click', () => {
    templateMessage.textContent = '';
    showTemplateLibrary();
    formTrigger?.focus();
  });
  templateName.addEventListener('input', () => templateName.setCustomValidity(''));
  templateForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = templateName.value.trim();
    if (!name) {
      templateName.setCustomValidity(t('テンプレート名を入力してください。', 'Enter a template name.'));
      templateName.reportValidity();
      return;
    }
    const id = previousTemplate?.id || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    if (!updateTemplates(previousTemplate, { id, name, text: templateText.value })) return;
    templateMessage.textContent = t('テンプレートを保存しました。', 'Template saved.');
    showTemplateLibrary();
    renderTemplateLibrary();
    createTemplateButton.focus();
  });

  function* searchTabs(query) {
    const literal = query.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
    const pattern = query ? new RegExp(literal, 'giu') : null;
    const openTabs = editor.getOpenDocuments().map((doc) => ({ doc, title: doc.name || t('無題', 'Untitled') }));
    for (const { doc, title } of openTabs) {
      const titleHit = pattern && title.matchAll(pattern).next().value;
      if (!pattern || titleHit) yield { doc, title, titleHit };
    }
    if (!pattern) return;
    for (const { doc, title } of openTabs) {
      for (const match of doc.text.matchAll(pattern)) yield { doc, title, match };
    }
  }

  function appendMatch(target, before, matched, after) {
    const mark = document.createElement('mark');
    mark.textContent = matched;
    target.append(before, mark, after);
  }

  function appendSnippet(target, text, index, length) {
    const snippet = document.createElement('span');
    snippet.className = 'workspace-result-snippet';
    const end = index + length;
    const startLine = index === 0 ? 0 : text.lastIndexOf('\n', index - 1) + 1;
    const nextLine = text.indexOf('\n', end);
    const endLine = nextLine === -1 ? text.length : nextLine;
    const startEdge = Math.max(startLine, index - 42);
    const endEdge = Math.min(endLine, end + 54);
    appendMatch(
      snippet,
      (startEdge > startLine ? '…' : '') + text.slice(startEdge, index),
      text.slice(index, end),
      text.slice(end, endEdge) + (endEdge < endLine ? '…' : ''),
    );
    target.append(snippet);
  }

  function renderSearch() {
    const items = [];
    let truncated = false;
    for (const { doc, title, titleHit, match } of searchTabs(searchField.value)) {
      if (items.length === resultLimit) {
        truncated = true;
        break;
      }
      const item = document.createElement('li');
      const button = makeButton('', 'workspace-result', () => {
        searchDialog.close();
        editor.revealSearchResult(doc.id, match?.index, match ? match.index + match[0].length : undefined);
      });
      const label = document.createElement('strong');
      if (titleHit) {
        const end = titleHit.index + titleHit[0].length;
        appendMatch(label, title.slice(0, titleHit.index), titleHit[0], title.slice(end));
      } else {
        label.textContent = title;
      }
      button.append(label);
      if (match) appendSnippet(button, doc.text, match.index, match[0].length);
      item.append(button);
      items.push(item);
    }
    searchResults.replaceChildren(...items);
    searchResults.scrollTop = 0;
    if (truncated) searchStatus.textContent = t('最初の100件を表示しています。', 'Showing the first 100 results.');
    else if (!items.length) searchStatus.textContent = t('該当するタブや本文がありません。', 'No matching tabs or text.');
    else if (!searchField.value) searchStatus.textContent = t('開いているタブ', 'Open tabs');
    else searchStatus.textContent = t(items.length + ' 件', items.length + (items.length === 1 ? ' result' : ' results'));
  }

  byId('tab-search-button').addEventListener('click', () => {
    searchField.value = '';
    renderSearch();
    searchDialog.showModal();
  });
  searchField.addEventListener('input', renderSearch);
  searchField.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    const first = searchResults.querySelector('button');
    if (!first) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      first.click();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      first.focus();
    }
  });
  searchResults.addEventListener('keydown', (event) => {
    if (event.isComposing || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    const row = event.target.closest('li');
    const next = event.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
    const target = next?.querySelector('button') || (event.key === 'ArrowUp' ? searchField : null);
    if (!target) return;
    event.preventDefault();
    target.focus();
  });

  document.addEventListener('editor:language', () => {
    if (templatesDialog.open && !templateLibrary.hidden) renderTemplateLibrary();
    if (searchDialog.open) renderSearch();
  });
})();
