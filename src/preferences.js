(() => {
  'use strict';

  const root = document.documentElement;
  const scheme = document.querySelector('meta[name="color-scheme"]');
  const themeKey = 'tsuzuri-color-theme-v1';

  function readTheme() {
    try { return localStorage.getItem(themeKey); } catch { return null; }
  }

  function applyTheme(value) {
    const theme = value === 'dark' ? 'dark' : 'light';
    root.dataset.colorTheme = theme;
    scheme.content = theme;
  }

  applyTheme(readTheme());

  document.addEventListener('DOMContentLoaded', () => {
    const theme = document.querySelector('#color-theme-toggle');
    const release = document.querySelector('#release-notes-button');
    const notes = document.querySelector('#release-notes-dialog');
    const { text: t } = window.editorI18n;

    function updateThemeButton() {
      const dark = root.dataset.colorTheme === 'dark';
      theme.title = dark ? t('ダーク。ライトに切り替える', 'Dark. Switch to Light')
        : t('ライト。ダークに切り替える', 'Light. Switch to Dark');
      theme.setAttribute('aria-label', theme.title);
      theme.querySelector('use').setAttribute('href', dark ? '#icon-moon' : '#icon-sun');
    }

    theme.addEventListener('click', () => {
      const selected = root.dataset.colorTheme === 'light' ? 'dark' : 'light';
      applyTheme(selected);
      try {
        localStorage.setItem(themeKey, selected);
      } catch {
        window.markdownEditor.announce(t('設定を次回用に保存できませんでした。', 'Could not save the setting for next time.'));
      }
      updateThemeButton();
    });
    window.addEventListener('storage', (event) => {
      if (event.key !== null && event.key !== themeKey) return;
      applyTheme(readTheme());
      updateThemeButton();
    });
    document.addEventListener('editor:language', updateThemeButton);
    release.addEventListener('click', () => {
      release.focus({ preventScroll: true });
      notes.showModal();
    });
    notes.querySelector('#release-notes-version').textContent = document.querySelector('#app-version').textContent;
    updateThemeButton();
  });
})();
