(() => {
  'use strict';

  const editor = window.markdownEditor;
  const integrity = window.historyIntegrity;
  const markdownExport = window.markdownExport;
  const exportStyle = document.querySelector('#history-export-style').textContent;
  const scriptSources = [
    document.querySelector('#history-integrity-source').textContent,
    document.querySelector('#history-self-source').textContent,
  ];
  const revisionLabels = {
    sample: ['サンプル', 'Sample'],
    new: ['新規', 'New document'],
    opened: ['読み込み時', 'Opened'],
    draft: ['自動記録', 'Autosaved draft'],
    saved: ['保存時', 'Saved'],
    before: ['復元前', 'Before restore'],
    restored: ['復元後', 'After restore'],
    exported: ['書き出し時', 'At export'],
  };

  function element(output, tag, text, className) {
    const node = output.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function revisionList(output, revisions, language) {
    const list = element(output, 'ol', undefined, 'history-proof-revisions');
    const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'medium' });
    for (const revision of revisions) {
      const entry = element(output, 'li');
      const details = element(output, 'details');
      const summary = element(output, 'summary');
      const time = element(output, 'time', dateFormat.format(revision.at));
      time.dateTime = new Date(revision.at).toISOString();
      const labels = Object.hasOwn(revisionLabels, revision.reason) ? revisionLabels[revision.reason] : ['記録', 'Revision'];
      const reason = language === 'en' ? labels[1] : labels[0];
      summary.append(time, element(output, 'span', ' · ' + reason + ' · ' + revision.name));
      const snapshot = element(output, 'pre');
      const code = element(output, 'code', revision.text);
      code.lang = '';
      snapshot.append(code);
      details.append(summary, snapshot);
      entry.append(details);
      list.append(entry);
    }
    return list;
  }

  function labeledInput(output, labelText, id, type) {
    const label = element(output, 'label', labelText);
    label.htmlFor = id;
    const input = element(output, 'input');
    input.id = id;
    input.type = type;
    return { label, input };
  }

  function appendHistory(output, revisions, language) {
    const t = (ja, en) => language === 'en' ? en : ja;
    const jump = element(output, 'div', undefined, 'history-proof history-proof-link');
    jump.lang = language;
    const link = element(output, 'a', t('変更履歴と検証へ', 'View revision history and verification'));
    link.href = '#history-proof';
    jump.append(link);
    output.body.prepend(jump);

    const panel = element(output, 'aside', undefined, 'history-proof history-proof-panel');
    panel.id = 'history-proof';
    panel.lang = language;
    panel.setAttribute('aria-labelledby', 'history-proof-heading');
    const heading = element(output, 'h2', t('変更履歴と検証', 'Revision history and verification'));
    heading.id = 'history-proof-heading';
    const versions = element(output, 'details', undefined, 'history-proof-versions');
    const count = new Intl.NumberFormat(language).format(revisions.length);
    versions.append(
      element(output, 'summary', t('Markdownの変更履歴（' + count + ' 件）', 'Markdown revisions (' + count + ')')),
      revisionList(output, revisions, language),
    );

    const verifyHeading = element(output, 'h3', t('ファイルを検証', 'Verify a file'));
    const instructions = element(output, 'p', t(
      '保存した履歴付きHTMLを選択してください。検証はこのブラウザ内で行われます。',
      'Select the saved HTML with history. Verification runs in this browser.',
    ));
    const referenceHelp = element(output, 'p', t(
      '書き出し時に別に保存したSHA-256があれば、元のファイルと照合できます。出所が不明なファイルの検証にはエディタの検証画面を使ってください。',
      'Use the SHA-256 you saved separately at export to compare with the original file. For files from an unknown source, use the verifier in the editor.',
    ));
    referenceHelp.id = 'history-self-reference-help';
    const controls = element(output, 'div', undefined, 'history-proof-controls');
    const file = labeledInput(output, t('履歴付きHTML', 'HTML with history'), 'history-self-file', 'file');
    file.input.accept = '.html,.htm,text/html';
    const expected = labeledInput(output, t('別に保存したSHA-256（任意）', 'Separately saved SHA-256 (optional)'), 'history-self-expected', 'text');
    expected.input.autocomplete = 'off';
    expected.input.spellcheck = false;
    expected.input.dir = 'ltr';
    expected.input.setAttribute('aria-describedby', referenceHelp.id);
    const check = element(output, 'button', t('検証する', 'Verify'));
    check.id = 'history-self-check';
    check.type = 'button';
    controls.append(file.label, file.input, expected.label, expected.input, check);
    const status = element(output, 'div', undefined, 'history-proof-status');
    status.id = 'history-self-result';
    status.setAttribute('role', 'status');
    const digest = element(output, 'div', undefined, 'history-proof-digest');
    digest.hidden = true;
    const fingerprint = labeledInput(output, t('選択したファイルのSHA-256', 'SHA-256 of the selected file'), 'history-self-fingerprint', 'text');
    fingerprint.input.readOnly = true;
    fingerprint.input.dir = 'ltr';
    digest.append(fingerprint.label, fingerprint.input);
    const noscript = element(output, 'noscript', t(
      'このページで検証するにはJavaScriptを有効にしてください。エディタからも検証できます。',
      'Enable JavaScript to verify here, or use the verifier in the editor.',
    ));

    panel.append(heading, versions, verifyHeading, instructions, referenceHelp, controls, status, digest, noscript);
    output.body.append(panel);
  }

  async function attachVerifier(output) {
    const scriptHashes = await Promise.all(scriptSources.map(async (source) => {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
      return "'sha256-" + btoa(String.fromCharCode(...new Uint8Array(digest))) + "'";
    }));
    const policy = output.head.querySelector('meta[http-equiv="Content-Security-Policy"]');
    policy.content += '; script-src ' + scriptHashes.join(' ');
    for (const source of scriptSources) {
      output.body.append(element(output, 'script', source));
    }
  }

  window.createHistoryExport = async () => {
    const { name, text, revisions } = editor.getHistoryForExport();
    const title = markdownExport.documentName(name);
    const language = window.editorI18n.language;
    const output = markdownExport.standaloneDocument(title, text, name);
    const manifest = await integrity.makeManifest(revisions);
    output.head.append(element(output, 'style', exportStyle));
    appendHistory(output, revisions, language);
    await attachVerifier(output);

    const metadata = integrity.checksumPlaceholderMarkup + '\n' + integrity.manifestMarkup(manifest) + '\n';
    const htmlWithPlaceholder = markdownExport.serializeDocument(output)
      .replace('</head>', () => metadata + '</head>');
    const { html, fingerprint } = await integrity.seal(htmlWithPlaceholder);
    return { name: title + '-history.html', html, fingerprint, revisionCount: revisions.length };
  };
})();
