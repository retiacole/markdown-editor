(() => {
  'use strict';

  const preview = document.querySelector('#preview');
  const { text: t } = window.editorI18n;
  const rendered = new Map();
  let nextId = 0;
  let pending = Promise.resolve();

  function defaultLabel() {
    return t('Mermaid の図', 'Mermaid diagram');
  }

  function errorMessage() {
    return t('この図を表示できませんでした。Mermaid の記法と図の種類を確認してください。',
      'Could not display this diagram. Check the Mermaid syntax and diagram type.');
  }

  function engine() {
    const mermaid = window.mermaid;
    const { secure } = mermaid.mermaidAPI.getConfig();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      htmlLabels: false,
      suppressErrorRendering: true,
      secure: [...secure, 'htmlLabels', 'themeCSS'],
    });
    return mermaid;
  }

  let renderer;
  async function draw(source) {
    if (rendered.has(source)) return rendered.get(source);
    let diagram = null;
    try {
      renderer ??= engine();
      const { svg } = await renderer.render(`tsuzuri-mermaid-${++nextId}`, source);
      const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
      if (root.localName === 'svg') {
        diagram = {
          url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
          title: root.querySelector('title')?.textContent.trim(),
        };
      }
    } catch {
      // Keep the fenced source available when Mermaid cannot render a block.
    }
    if (rendered.size >= 16) rendered.delete(rendered.keys().next().value);
    rendered.set(source, diagram);
    return diagram;
  }

  async function showDiagram(block) {
    const diagram = await draw(block.firstChild.textContent);
    if (!preview.contains(block)) return;

    const figure = document.createElement('figure');
    figure.className = 'mermaid-diagram';
    const offset = block.getAttribute('data-source-offset');
    if (offset !== null) figure.dataset.sourceOffset = offset;

    if (diagram) {
      const image = document.createElement('img');
      image.src = diagram.url;
      try {
        await image.decode();
        if (preview.contains(block)) {
          image.alt = diagram.title || defaultLabel();
          if (!diagram.title) image.dataset.mermaidDefaultLabel = '';
          figure.append(image);
          block.replaceWith(figure);
          document.dispatchEvent(new Event('editor:preview-layout'));
        }
        return;
      } catch {
        // If this browser cannot decode the SVG, leave its source visible.
      }
    }

    if (!preview.contains(block)) return;
    const message = document.createElement('p');
    message.className = 'mermaid-preview-error';
    message.textContent = errorMessage();
    block.removeAttribute('data-source-offset');
    block.replaceWith(figure);
    figure.append(message, block);
    document.dispatchEvent(new Event('editor:preview-layout'));
  }

  window.renderMermaidPreview = () => {
    const blocks = [...preview.querySelectorAll('pre')].filter(window.isMermaidCodeBlock);
    if (!blocks.length) return;
    pending = pending.then(async () => {
      for (const block of blocks) {
        if (!preview.contains(block)) return;
        await showDiagram(block);
      }
    });
  };

  document.addEventListener('editor:language', () => {
    for (const image of preview.querySelectorAll('[data-mermaid-default-label]')) image.alt = defaultLabel();
    for (const message of preview.querySelectorAll('.mermaid-preview-error')) message.textContent = errorMessage();
  });
})();
