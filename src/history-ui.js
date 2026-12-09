(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const t = window.editorI18n.text;
  const integrity = window.historyIntegrity;
  const exportMenu = byId('export-menu');
  const exportDialog = byId('history-export-dialog');
  const exportStatus = byId('history-export-status');
  const exportDetails = byId('history-export-details');
  const exportFingerprint = byId('history-export-fingerprint');
  const diffDialog = byId('history-diff-dialog');
  const diffScroll = byId('history-diff-scroll');
  const diffRows = byId('history-diff-rows');
  const verifyDialog = byId('history-verify-dialog');
  const verifyFile = byId('history-verify-file');
  const verifyReference = byId('history-verify-reference');
  const verifyKnown = byId('history-verify-known');
  const verifyRun = byId('history-verify-run');
  const verifyResult = byId('history-verify-result');
  const receiptKey = 'tsuzuri-history-receipts-v1';
  let receipts = loadReceipts();
  let exportRequest = 0;
  let verifyRequest = 0;
  let preparedExport;
  let verification;

  function loadReceipts() {
    try {
      const stored = JSON.parse(localStorage.getItem(receiptKey));
      if (Array.isArray(stored)) return stored.filter((entry) => entry && typeof entry.name === 'string'
        && typeof entry.fingerprint === 'string' && integrity.isFingerprint(entry.fingerprint)
        && Number.isFinite(entry.at) && entry.at >= 0 && entry.at <= 8.64e15).slice(0, 20);
    } catch {}
    return [];
  }

  function rememberExport({ name, fingerprint }) {
    const latest = { name, fingerprint, at: Date.now() };
    const recent = [...loadReceipts(), ...receipts].sort((a, b) => a.at - b.at);
    const distinct = new Map(recent.map((entry) => [entry.fingerprint, entry]));
    distinct.delete(fingerprint);
    receipts = [latest, ...[...distinct.values()].sort((a, b) => b.at - a.at)].slice(0, 20);
    try { localStorage.setItem(receiptKey, JSON.stringify(receipts)); } catch {}
  }

  function showDialog(dialog) {
    byId('export-toggle').focus({ preventScroll: true });
    exportMenu.open = false;
    dialog.showModal();
  }

  function diffRow(entry) {
    const row = document.createElement('tr');
    row.dataset.kind = entry.kind;
    if (entry.kind === 'gap') {
      const cell = row.insertCell();
      cell.colSpan = 3;
      cell.textContent = t(`… 変更のない ${entry.count} 行を省略`, `… ${entry.count} unchanged lines omitted`);
      return row;
    }
    row.insertCell().textContent = entry.previous ?? '';
    row.insertCell().textContent = entry.current ?? '';
    const cell = row.insertCell();
    const line = document.createElement('div');
    line.className = 'history-diff-line';
    const sign = document.createElement('span');
    sign.setAttribute('aria-hidden', 'true');
    sign.className = 'history-diff-sign';
    sign.textContent = entry.kind === 'add' ? '+' : entry.kind === 'remove' ? '−' : '';
    const text = document.createElement('code');
    if (entry.kind !== 'same') {
      const label = document.createElement('span');
      label.className = 'sr-only';
      label.textContent = entry.kind === 'add' ? t('追加行 ', 'Added line ') : t('削除行 ', 'Removed line ');
      text.append(label);
    }
    text.append(entry.text);
    line.append(sign, text);
    cell.append(line);
    return row;
  }

  function diffSummary(result) {
    if (result.tooLarge) {
      return t('文書が長いか変更が多いため、この版の差分は表示できません。',
        'The document is too long or the edits are too extensive to display this comparison.');
    }
    const notes = [];
    if (result.added || result.removed) notes.push(t(`追加 ${result.added} 行、削除 ${result.removed} 行。`,
      `Lines added ${result.added}, lines removed ${result.removed}.`));
    if (result.newline === 'added') notes.push(t('末尾に改行が追加されています。', 'A newline was added at the end.'));
    if (result.newline === 'removed') notes.push(t('末尾の改行が削除されています。', 'The newline at the end was removed.'));
    if (result.truncated) notes.push(t('差分が長いため、一部を省略しています。', 'Some changes were omitted because the comparison is large.'));
    return notes.join(' ') || t('本文に差分はありません。', 'There are no changes to the text.');
  }

  window.openHistoryDiff = ({ before, after, when }) => {
    if (diffDialog.open) return;
    const result = window.tsuzuriHistoryDiff.compare(before, after);
    byId('history-diff-revision').textContent = t(`${when} の版と現在の本文を比較`, `Comparing the revision from ${when} with the current text`);
    byId('history-diff-summary').textContent = diffSummary(result);
    diffScroll.hidden = !result.rows?.length;
    diffRows.replaceChildren(...(result.rows || []).map(diffRow));
    diffDialog.showModal();
    diffScroll.scrollTop = 0;
  };

  diffDialog.addEventListener('close', () => {
    if (!diffDialog.open) diffRows.replaceChildren();
  });

  function describeError(error, exporting) {
    switch (error?.code) {
      case 'crypto-unavailable':
        return t('このブラウザの環境ではSHA-256を計算できません。', 'SHA-256 is unavailable in this browser context.');
      case 'file-too-large': {
        const mib = integrity.maxFileBytes / (1024 * 1024);
        return t(`履歴付きHTMLは最大${mib} MiBまで扱えます。`, `This tool supports HTML files up to ${mib} MiB.`);
      }
      case 'invalid-fingerprint':
        return t('照合値にはSHA-256の16進数64桁を入力してください。', 'Enter a SHA-256 fingerprint with 64 hexadecimal digits.');
      default:
        return exporting
          ? t('履歴付きHTMLを作成できませんでした。', 'Could not create the HTML with history.')
          : t('選んだファイルを読み取れませんでした。', 'Could not read the selected file.');
    }
  }

  function setExportStatus(state, message) {
    exportStatus.dataset.state = state;
    exportStatus.textContent = message;
  }

  byId('export-history').addEventListener('click', async () => {
    const request = ++exportRequest;
    preparedExport = undefined;
    exportDetails.hidden = true;
    setExportStatus('preparing', t('履歴付きHTMLを作成中…', 'Preparing HTML with history…'));
    showDialog(exportDialog);
    try {
      const prepared = await window.createHistoryExport();
      if (request !== exportRequest || !exportDialog.open) return;
      preparedExport = prepared;
      exportFingerprint.value = prepared.fingerprint;
      exportDetails.hidden = false;
      setExportStatus('ready', t(`${prepared.revisionCount} 件の版を含みます。`, `Revisions included: ${prepared.revisionCount}.`));
    } catch (error) {
      if (request === exportRequest && exportDialog.open) setExportStatus('error', describeError(error, true));
    }
  });

  exportDialog.addEventListener('close', () => {
    if (exportDialog.open) return;
    exportRequest++;
    preparedExport = undefined;
  });

  byId('history-download').addEventListener('click', () => {
    if (!preparedExport) return;
    const { name, html } = preparedExport;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    rememberExport(preparedExport);
  });

  byId('history-copy-fingerprint').addEventListener('click', async () => {
    const request = exportRequest;
    let copied = false;
    try {
      await navigator.clipboard.writeText(exportFingerprint.value);
      copied = true;
    } catch {
      if (request !== exportRequest || !exportDialog.open) return;
      exportFingerprint.focus();
      exportFingerprint.select();
      try { copied = document.execCommand('copy'); } catch {}
    }
    if (request !== exportRequest || !exportDialog.open) return;
    setExportStatus('ready', copied
      ? t('照合値をコピーしました。', 'Copied the fingerprint.')
      : t('選択した照合値を手動でコピーしてください。', 'Copy the selected fingerprint manually.'));
  });

  function fillSavedFingerprints() {
    const dateFormat = new Intl.DateTimeFormat(window.editorI18n.language, { dateStyle: 'short', timeStyle: 'short' });
    verifyKnown.length = 1;
    for (const { name, fingerprint, at } of receipts) {
      verifyKnown.add(new Option(`${name} · ${dateFormat.format(at)} · ${fingerprint.slice(0, 8)}`, fingerprint));
    }
    byId('history-verify-known-field').hidden = !receipts.length;
  }

  function clearVerification() {
    verifyRequest++;
    verification = undefined;
    verifyResult.hidden = true;
    delete verifyResult.dataset.outcome;
    byId('history-verify-announcement').textContent = '';
    verifyReference.removeAttribute('aria-invalid');
    verifyRun.disabled = false;
  }

  byId('verify-history').addEventListener('click', () => {
    byId('history-verify-form').reset();
    fillSavedFingerprints();
    clearVerification();
    showDialog(verifyDialog);
  });
  verifyDialog.addEventListener('close', () => {
    if (!verifyDialog.open) clearVerification();
  });
  verifyFile.addEventListener('change', clearVerification);
  verifyKnown.addEventListener('change', () => {
    verifyReference.value = verifyKnown.value;
    clearVerification();
  });
  verifyReference.addEventListener('input', () => {
    verifyKnown.value = '';
    clearVerification();
  });

  function setResult(outcome, title, description, checks = false) {
    verifyResult.dataset.outcome = outcome;
    byId('history-verify-summary').textContent = title;
    byId('history-verify-explanation').textContent = description;
    byId('history-verify-checks').hidden = !checks;
    verifyResult.hidden = false;
    byId('history-verify-announcement').textContent = [title, description].filter(Boolean).join(' ');
  }

  function checkLabel(state) {
    switch (state) {
      case 'match': return t('一致', 'Match');
      case 'mismatch': return t('不一致', 'Mismatch');
      case 'none': return t('照合値なし', 'No fingerprint provided');
      default: return t('確認できず', 'Unavailable');
    }
  }

  function showVerification(result) {
    const { format, integrity: checksum, chain, reference, revisionCount } = result;
    byId('history-verify-integrity').textContent = checkLabel(checksum);
    byId('history-verify-chain').textContent = checkLabel(chain);
    byId('history-verify-original').textContent = checkLabel(reference);
    if (reference === 'mismatch' || format === 'damaged' || checksum === 'mismatch' || chain === 'mismatch') {
      setResult('mismatch', t('不一致が見つかりました', 'A mismatch was found'),
        t('ファイルや履歴が変更されたか、別のファイルが選ばれています。', 'The file or its history may have changed, or you may have selected a different file.'), true);
    } else if (format !== 'history' || checksum !== 'match' || chain !== 'match') {
      setResult('invalid-file', t('履歴付きHTMLとして検証できません', 'Cannot verify as HTML with history'),
        t('このエディタで書き出した履歴付きHTMLを選んでください。', 'Choose an HTML file exported with history from this editor.'), true);
    } else if (reference === 'match') {
      setResult('original-match', t('元ファイルと一致しました', 'Matches the original file'),
        t(`ファイル全体と ${revisionCount} 件の版を確認しました。`, `Verified the entire file and its revision history (${revisionCount} revisions).`), true);
    } else {
      setResult('internal-match', t('ファイル内の検証に合格しました', 'Internal checks passed'),
        t(`履歴の ${revisionCount} 件の版を確認しました。ファイル全体が元と同じか確かめるには、別に保管した照合値を入力してください。`,
          `Checked the revision history (${revisionCount} revisions). Enter a separately saved fingerprint to confirm the entire file matches the original.`), true);
    }
  }

  byId('history-verify-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = verifyFile.files[0];
    if (!file) return;
    const request = ++verifyRequest;
    const expected = verifyReference.value.trim();
    const errorTitle = t('検証を完了できませんでした', 'Verification could not be completed');
    if (expected && !integrity.isFingerprint(expected)) {
      verifyReference.setAttribute('aria-invalid', 'true');
      setResult('error', errorTitle, describeError({ code: 'invalid-fingerprint' }, false));
      verifyReference.focus();
      return;
    }
    if (file.size > integrity.maxFileBytes) {
      setResult('error', errorTitle, describeError({ code: 'file-too-large' }, false));
      return;
    }
    verification = undefined;
    verifyRun.disabled = true;
    setResult('busy', t('確認中…', 'Verifying…'), '');
    try {
      const result = await integrity.verify(await file.arrayBuffer(), expected);
      if (request !== verifyRequest || !verifyDialog.open) return;
      verification = result;
      showVerification(result);
    } catch (error) {
      if (request !== verifyRequest || !verifyDialog.open) return;
      setResult('error', errorTitle, describeError(error, false));
    } finally {
      if (request === verifyRequest) verifyRun.disabled = false;
    }
  });

  document.addEventListener('editor:language', () => {
    if (!verifyDialog.open) return;
    const selected = verifyKnown.value;
    fillSavedFingerprints();
    verifyKnown.value = selected;
    if (verification) showVerification(verification);
  });
})();
