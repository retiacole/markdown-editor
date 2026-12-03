(() => {
  'use strict';

  const integrity = window.historyIntegrity;
  const language = document.querySelector('#history-proof').lang;
  const t = (ja, en) => language === 'en' ? en : ja;
  const file = document.querySelector('#history-self-file');
  const expected = document.querySelector('#history-self-expected');
  const check = document.querySelector('#history-self-check');
  const result = document.querySelector('#history-self-result');
  const fingerprint = document.querySelector('#history-self-fingerprint');
  const digest = fingerprint.parentElement;

  function showResult(state, ...messages) {
    result.dataset.state = state;
    result.replaceChildren(...messages.map((message) => {
      const line = document.createElement('p');
      line.textContent = message;
      return line;
    }));
  }

  function clearResult() {
    showResult('');
    fingerprint.value = '';
    digest.hidden = true;
    expected.removeAttribute('aria-invalid');
  }

  function displayVerification(verification) {
    const messages = [];
    let state = 'invalid';
    if (verification.integrity === 'match' && verification.chain === 'match') {
      state = 'valid';
      messages.push(t('内部検証に合格しました。ファイル本体と変更履歴は内部の検証値と一致しています。',
        'Internal verification passed. The file and revision history match the embedded checks.'));
    } else if (verification.format === 'unknown') {
      messages.push(t('履歴付きHTMLの検証情報が見つかりませんでした。', 'No verification data for HTML with history was found.'));
    } else {
      messages.push(t('内部検証に失敗しました。ファイル本体または変更履歴が変わっている可能性があります。',
        'Internal verification failed. The file or revision history may have changed.'));
    }

    if (verification.reference === 'match') {
      messages.push(t('選択したファイルは、別に保存したSHA-256と一致しました。',
        'The selected file matches the separately saved SHA-256.'));
    } else if (verification.reference === 'mismatch') {
      state = 'invalid';
      messages.push(t('選択したファイルは、別に保存したSHA-256と一致しません。',
        'The selected file differs from the separately saved SHA-256.'));
    }

    showResult(state, ...messages);
    fingerprint.value = verification.fingerprint;
    digest.hidden = false;
  }

  file.addEventListener('change', clearResult);
  expected.addEventListener('input', clearResult);
  check.addEventListener('click', async () => {
    clearResult();
    const selectedFile = file.files[0];
    if (!selectedFile) {
      showResult('invalid', t('検証するHTMLファイルを選択してください。', 'Choose the HTML file to verify.'));
      file.focus();
      return;
    }

    const savedFingerprint = expected.value.trim();
    if (savedFingerprint && !integrity.isFingerprint(savedFingerprint)) {
      showResult('invalid', t('SHA-256は16進数64文字で入力してください。', 'Enter the SHA-256 as 64 hexadecimal characters.'));
      expected.setAttribute('aria-invalid', 'true');
      expected.focus();
      return;
    }

    if (selectedFile.size > integrity.maxFileBytes) {
      showResult('invalid', t('32 MiB以下のファイルを選択してください。', 'Select a file no larger than 32 MiB.'));
      return;
    }

    if (!window.crypto?.subtle) {
      showResult('invalid', t('このブラウザではSHA-256による検証を利用できません。', 'SHA-256 verification is unavailable in this browser.'));
      return;
    }

    file.disabled = expected.disabled = check.disabled = true;
    showResult('pending', t('検証中…', 'Verifying…'));
    try {
      const bytes = await selectedFile.arrayBuffer();
      displayVerification(await integrity.verify(bytes, savedFingerprint));
    } catch {
      showResult('invalid', t('ファイルを読み取れなかったか、検証を完了できませんでした。',
        'Could not read the file or complete verification.'));
    } finally {
      file.disabled = expected.disabled = check.disabled = false;
    }
  });
})();
