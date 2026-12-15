/**
 * Panneau pédagogique « Voir le code » — VoiceKit Studio v0.7.1.
 *
 * - Coloration syntaxique C++ locale (zéro CDN externe)
 * - Reflète les paramètres actuels sélectionnés par l'utilisateur
 * - Boutons Copier le code, Télécharger l'exemple, Télécharger secrets.example.h
 * - Lien réel vers le dépôt GitHub VoiceKit
 * - Zéro secret personnel
 */

import { buildExampleCodeBundle } from '../apps/exampleCodeGenerator.js';
import { tExample } from '../apps/examplesI18n.js';

const CPP_KEYWORDS = new Set([
  'auto', 'bool', 'break', 'case', 'char', 'class', 'const', 'constexpr',
  'continue', 'default', 'do', 'else', 'enum', 'false', 'for', 'if', 'int',
  'namespace', 'nullptr', 'private', 'public', 'return', 'static', 'struct',
  'switch', 'true', 'uint8_t', 'uint16_t', 'uint32_t', 'int32_t', 'size_t',
  'using', 'void', 'while',
]);

const CPP_TYPES = new Set([
  'VoiceKit', 'VoiceKitConfig', 'VoiceProviderType', 'WiFiMode',
  'ToolRegistry', 'ToolArgs', 'ToolResult', 'ToolParam', 'ToolParamType',
  'ToolSecurityPolicy', 'String', 'QuizQuestion', 'M5', 'Serial',
]);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

/**
 * Coloration syntaxique C++ locale sécurisée (construit des nœuds DOM sans innerHTML).
 */
export function highlightCppToFragment(source) {
  const frag = document.createDocumentFragment();
  const lines = String(source || '').split('\n');

  const tokenRegex =
    /(\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#\s*[a-zA-Z_]+|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  lines.forEach((line, idx) => {
    let lastIdx = 0;
    tokenRegex.lastIndex = 0;
    let m;
    while ((m = tokenRegex.exec(line)) !== null) {
      if (m.index > lastIdx) {
        frag.appendChild(document.createTextNode(line.slice(lastIdx, m.index)));
      }
      const tok = m[0];
      let cls = '';
      if (tok.startsWith('//')) {
        cls = 'vk-tok-comment';
      } else if (tok.startsWith('"') || tok.startsWith("'")) {
        cls = 'vk-tok-string';
      } else if (tok.startsWith('#')) {
        cls = 'vk-tok-preproc';
      } else if (/^\d/.test(tok)) {
        cls = 'vk-tok-number';
      } else if (CPP_KEYWORDS.has(tok)) {
        cls = 'vk-tok-keyword';
      } else if (CPP_TYPES.has(tok)) {
        cls = 'vk-tok-type';
      }

      if (cls) {
        const span = document.createElement('span');
        span.className = cls;
        span.textContent = tok;
        frag.appendChild(span);
      } else {
        frag.appendChild(document.createTextNode(tok));
      }
      lastIdx = m.index + tok.length;
    }
    if (lastIdx < line.length) {
      frag.appendChild(document.createTextNode(line.slice(lastIdx)));
    }
    if (idx < lines.length - 1) {
      frag.appendChild(document.createTextNode('\n'));
    }
  });

  return frag;
}

function triggerFileDownload(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createCodeViewerDialog({ dialogEl, onToast }) {
  let currentAppId = null;
  let currentParams = {};

  function isEnglish() {
    return document.documentElement.lang === 'en';
  }

  function render() {
    if (!dialogEl || !currentAppId) return;
    const en = isEnglish();
    const bundle = buildExampleCodeBundle(currentAppId, currentParams, en);

    dialogEl.innerHTML = '';
    dialogEl.setAttribute('translate', 'no');

    const wrap = el('div', 'vk-code-dialog-body');

    // Header
    const header = el('div', 'vk-code-dialog-header');
    const titleBox = el('div', 'vk-code-dialog-title-box');
    titleBox.appendChild(el('h2', 'vk-code-dialog-title', bundle.title));
    titleBox.appendChild(el('p', 'vk-code-dialog-desc', bundle.description));
    header.appendChild(titleBox);

    const closeBtn = el('button', 'vk-btn vk-btn-ghost vk-btn-sm', tExample('code.close', en));
    closeBtn.type = 'button';
    closeBtn.id = 'btn-code-close';
    closeBtn.addEventListener('click', () => dialogEl.close());
    header.appendChild(closeBtn);
    wrap.appendChild(header);

    // Meta badges
    const metaRow = el('div', 'vk-code-meta-row');
    metaRow.appendChild(
      el(
        'span',
        'vk-code-meta-pill',
        bundle.adaptedForStudio
          ? `${tExample('code.sourceOrigin.adapted', en)} · ${bundle.officialPath} (VoiceKit v${bundle.voiceKitVersion})`
          : `${tExample('code.sourceOrigin.official', en)} · ${bundle.officialPath} (v${bundle.voiceKitVersion})`
      )
    );
    metaRow.appendChild(el('span', 'vk-code-meta-pill is-accent', tExample('code.liveParamsBadge', en)));
    wrap.appendChild(metaRow);

    // Action bar
    const actions = el('div', 'vk-code-actions');
    const copyBtn = el('button', 'vk-btn vk-btn-primary vk-btn-sm', tExample('code.copy', en));
    copyBtn.type = 'button';
    copyBtn.id = 'btn-code-copy';
    copyBtn.addEventListener('click', async () => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(bundle.code);
        }
        copyBtn.textContent = tExample('code.copied', en);
        onToast?.('success', tExample('code.copied', en));
        setTimeout(() => {
          copyBtn.textContent = tExample('code.copy', en);
        }, 1800);
      } catch {
        onToast?.('warning', en ? 'Copy failed.' : 'Impossible de copier le code.');
      }
    });
    actions.appendChild(copyBtn);

    const dlBtn = el('button', 'vk-btn vk-btn-ghost vk-btn-sm', tExample('code.download', en));
    dlBtn.type = 'button';
    dlBtn.id = 'btn-code-download';
    dlBtn.addEventListener('click', () => {
      triggerFileDownload(bundle.filename, bundle.code);
    });
    actions.appendChild(dlBtn);

    const dlSecretsBtn = el(
      'button',
      'vk-btn vk-btn-ghost vk-btn-sm',
      tExample('code.downloadSecrets', en)
    );
    dlSecretsBtn.type = 'button';
    dlSecretsBtn.id = 'btn-code-download-secrets';
    dlSecretsBtn.addEventListener('click', () => {
      triggerFileDownload('secrets.example.h', bundle.secretsHeader);
    });
    actions.appendChild(dlSecretsBtn);

    const ghLink = el('a', 'vk-btn vk-btn-ghost vk-btn-sm', tExample('code.github', en));
    ghLink.id = 'link-code-github';
    ghLink.href = bundle.githubUrl;
    ghLink.target = '_blank';
    ghLink.rel = 'noopener noreferrer';
    actions.appendChild(ghLink);

    wrap.appendChild(actions);

    // Code block with local syntax highlighting
    const pre = el('pre', 'vk-code-pre');
    const codeEl = el('code', 'vk-code-block');
    codeEl.id = 'vk-code-viewer-source';
    codeEl.appendChild(highlightCppToFragment(bundle.code));
    pre.appendChild(codeEl);
    wrap.appendChild(pre);

    // Security note
    wrap.appendChild(el('p', 'vk-code-security-note', tExample('code.securityNote', en)));

    // Collapsible details: prerequisites, libraries, functions
    const detailsGrid = el('div', 'vk-code-details-grid');

    const fnDetails = el('details', 'vk-code-details');
    fnDetails.open = true;
    fnDetails.appendChild(el('summary', 'vk-code-summary', tExample('code.functions', en)));
    const fnList = el('ul', 'vk-code-fn-list');
    for (const fn of bundle.functions) {
      const li = el('li', 'vk-code-fn-item');
      li.appendChild(el('code', 'vk-code-inline', fn.name));
      li.appendChild(el('span', 'vk-code-fn-desc', ` — ${fn.detail}`));
      fnList.appendChild(li);
    }
    fnDetails.appendChild(fnList);
    detailsGrid.appendChild(fnDetails);

    const reqDetails = el('details', 'vk-code-details');
    reqDetails.appendChild(
      el(
        'summary',
        'vk-code-summary',
        `${tExample('code.prerequisites', en)} & ${tExample('code.libraries', en)}`
      )
    );
    const reqList = el('ul', 'vk-code-fn-list');
    for (const p of bundle.prerequisites) {
      reqList.appendChild(el('li', 'vk-code-fn-item', p));
    }
    for (const lib of bundle.libraries) {
      const li = el('li', 'vk-code-fn-item');
      li.appendChild(el('code', 'vk-code-inline', lib));
      reqList.appendChild(li);
    }
    reqDetails.appendChild(reqList);
    detailsGrid.appendChild(reqDetails);

    wrap.appendChild(detailsGrid);
    dialogEl.appendChild(wrap);
  }

  return {
    open(appId, params = {}) {
      currentAppId = appId;
      currentParams = { ...(params || {}) };
      render();
      if (dialogEl && typeof dialogEl.showModal === 'function' && !dialogEl.open) {
        dialogEl.showModal();
      }
    },
    refresh(params) {
      if (params) currentParams = { ...params };
      if (dialogEl?.open) render();
    },
    close() {
      if (dialogEl?.open) dialogEl.close();
    },
  };
}
