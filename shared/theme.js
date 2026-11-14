// @ts-check
/**
 * Temabryter som på dagfrode.com: auto → lys → mørk. Samme localStorage-nøkkel
 * («mode») som resten av nettstedet, så valget følger med på tvers av sider.
 */
const MODES = ['auto', 'light-mode', 'dark-mode'];
const LABELS = {
  auto: 'Tema: automatisk (følger systemet)',
  'light-mode': 'Tema: lyst',
  'dark-mode': 'Tema: mørkt',
};
const ICONS = {
  auto: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
  'light-mode': '<circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="2" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
  'dark-mode': '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
};

function getMode() {
  try {
    const m = localStorage.getItem('mode');
    return m && MODES.includes(m) ? m : 'auto';
  } catch {
    return 'auto';
  }
}

/** @param {string} mode */
function apply(mode, button) {
  const root = document.documentElement;
  root.classList.remove(...MODES);
  root.classList.add(mode);
  try { localStorage.setItem('mode', mode); } catch { /* ignorer */ }
  if (button) {
    button.title = LABELS[mode];
    button.setAttribute('aria-label', LABELS[mode]);
    button.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[mode]}</svg>`;
  }
}

const button = document.querySelector('.theme-toggle');
let mode = getMode();
apply(mode, button);
button?.addEventListener('click', () => {
  mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
  apply(mode, button);
});
