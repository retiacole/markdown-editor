(() => {
  'use strict';

  const open = document.querySelector('#random-string-button');
  const dialog = document.querySelector('#random-string-dialog');
  const type = document.querySelector('#random-string-type');
  const length = document.querySelector('#random-string-length');
  const result = document.querySelector('#random-string-result');
  const regenerate = document.querySelector('#random-string-regenerate');
  const copy = document.querySelector('#random-string-copy');
  const status = document.querySelector('#random-string-status');
  const { text: t } = window.editorI18n;
  let feedbackTimer;

  function clearFeedback() {
    window.clearTimeout(feedbackTimer);
    status.textContent = '';
  }

  function generate(announce = false) {
    clearFeedback();
    try {
      result.value = window.tsuzuriRandomString.generate(type.value, Number(length.value));
      copy.disabled = false;
      if (announce) status.textContent = t('新しい文字列を生成しました。', 'Generated a new string.');
    } catch {
      result.value = '';
      copy.disabled = true;
      status.textContent = t('このブラウザで文字列を生成できませんでした。', 'Could not generate a string in this browser.');
    }
  }

  async function copyResult() {
    const value = result.value;
    if (!value) return;
    clearFeedback();
    try {
      await navigator.clipboard.writeText(value);
      if (dialog.open && result.value === value) {
        clearFeedback();
        status.textContent = t('コピーしました。', 'Copied.');
        feedbackTimer = window.setTimeout(clearFeedback, 2_200);
      }
    } catch {
      if (dialog.open && result.value === value) {
        result.focus();
        result.select();
        status.textContent = t('コピーできませんでした。選択された文字列を手動でコピーしてください。',
          'Could not copy automatically. Copy the selected string manually.');
      }
    }
  }

  open.addEventListener('click', () => {
    open.focus({ preventScroll: true });
    dialog.showModal();
    generate();
  });
  for (const field of [type, length]) field.addEventListener('change', () => generate(true));
  regenerate.addEventListener('click', () => generate(true));
  if ('CommandEvent' in window) {
    result.addEventListener('command', (event) => {
      if (event.source === copy && event.command === '--copy') copyResult();
    });
  } else {
    copy.addEventListener('click', copyResult);
  }
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    result.value = '';
    clearFeedback();
  });
})();
