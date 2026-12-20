// @ts-check
import { compute, priceTable } from './calc.js';
import { formatDate, formatKr, formatNumber, formatPercent, parseNumber, toInputValue } from './format.js';
import { buildExport, mergeImport, parseImport, safeFilename, splitConflicts, summaryText } from './io.js';
import { LABOR_LABELS, MODE_LABELS, cloneEstimate, newEstimate, newId } from './model.js';
import { MAX_URL_LENGTH, buildShareUrl, decodeEstimate, encodeEstimate, readHash } from './share.js';
import { loadEstimates, loadSettings, saveEstimates, saveSettings, storageAvailable } from './storage.js';
import { validateEstimate } from './validate.js';

/** @typedef {import('./model.js').Estimate} Estimate */

const DRAFT_KEY = '3dp.draft';

/** @param {string} sel @param {ParentNode} [root] @returns {any} */
const $ = (sel, root = document) => root.querySelector(sel);
/** @param {string} sel @param {ParentNode} [root] @returns {any[]} */
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const form = $('#form');
const settingsForm = $('#settings-form');

const state = {
  settings: loadSettings(),
  saved: loadEstimates(),
  /** @type {Estimate} */
  est: newEstimate(loadSettings()),
  /** Åpnet fra delingslenke og ikke lagret ennå. */
  shared: false,
  /** Sammenligningsgrunnlag for et estimat som ikke er lagret. */
  baseline: '',
};

/* ---------- hjelpere ---------- */

/** @param {any} obj @param {string} path */
function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}

/** @param {any} obj @param {string} path @param {any} value */
function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = /** @type {string} */ (keys.pop());
  const target = keys.reduce((o, k) => o[k], obj);
  target[last] = value;
}

/** @param {Estimate} e */
const stable = (e) => JSON.stringify({ ...e, updatedAt: '' });

const savedEntry = () => state.saved.find((e) => e.id === state.est.id);

function isDirty() {
  const entry = savedEntry();
  return entry ? stable(entry) !== stable(state.est) : stable(state.est) !== state.baseline;
}

/** @param {HTMLElement} input @param {string|null} msg */
function setError(input, msg) {
  const field = input.closest('.field');
  const el = field?.querySelector('.field-error');
  if (msg) {
    input.setAttribute('aria-invalid', 'true');
    if (el) {
      if (!el.id) el.id = 'err-' + newId();
      el.textContent = msg;
      const ids = new Set((input.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
      ids.add(el.id);
      input.setAttribute('aria-describedby', [...ids].join(' '));
    }
  } else {
    input.removeAttribute('aria-invalid');
    if (el) el.textContent = '';
  }
}

/** @param {string} filename @param {unknown} data */
function download(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Lokal dato som ÅÅÅÅ-MM-DD (ikke toISOString, som bruker UTC). */
function localDateStamp(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** @param {string} text */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

let toastTimer = 0;
/** Kort statusmelding ved verktøylinjen. @param {string} msg */
function toast(msg) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('p');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), 2500);
}

/**
 * Inline bekreftelse i stedet for dialogboks: første klikk ber om bekreftelse,
 * andre klikk utfører. Hopper over bekreftelsen når `needed` er usann.
 * @param {HTMLButtonElement} btn @param {string} question @param {boolean} needed @param {() => void} action
 */
function confirmClick(btn, question, needed, action) {
  if (!needed || btn.dataset.confirming === '1') {
    resetConfirm(btn);
    action();
    return;
  }
  btn.dataset.confirming = '1';
  btn.dataset.label = btn.textContent || '';
  btn.textContent = question;
  btn.classList.add('btn-danger');
  setTimeout(() => resetConfirm(btn), 4000);
}

/** @param {HTMLButtonElement} btn */
function resetConfirm(btn) {
  if (btn.dataset.confirming !== '1') return;
  btn.dataset.confirming = '';
  btn.textContent = btn.dataset.label || btn.textContent;
  btn.classList.remove('btn-danger');
}

/* ---------- utkast ---------- */

function saveDraft() {
  if (state.shared) return;
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ est: state.est, baseline: state.baseline }));
  } catch { /* ignorer */ }
}

function loadDraft() {
  try {
    const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (!raw?.est) return null;
    return { est: validateEstimate(raw.est), baseline: typeof raw.baseline === 'string' ? raw.baseline : '' };
  } catch {
    return null;
  }
}

/* ---------- skjema ---------- */

/** @param {HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement} input @param {any} value */
function setInputValue(input, value) {
  if (input instanceof HTMLInputElement && (input.type === 'radio' || input.type === 'checkbox')) {
    input.checked = input.type === 'radio' ? input.value === value : !!value;
  } else {
    input.value = typeof value === 'number' ? toInputValue(value) : (value ?? '');
  }
  setError(input, null);
}

function fillForm() {
  for (const input of $$('[data-path]', form)) setInputValue(input, getPath(state.est, input.dataset.path));
  for (const name of ['filaments', 'components', 'otherCosts', 'oneTime.other', 'labor']) renderList(name);
}

const TEMPLATE = { filaments: 'tpl-filament', components: 'tpl-components', otherCosts: 'tpl-otherCosts', 'oneTime.other': 'tpl-otherCosts', labor: 'tpl-labor' };

/** @param {string} name */
function renderList(name) {
  const container = $(`[data-list="${name}"]`, form);
  const tpl = /** @type {HTMLTemplateElement} */ (document.getElementById(TEMPLATE[name]));
  container.replaceChildren();
  /** @type {any[]} */
  const items = getPath(state.est, name);
  items.forEach((item, i) => {
    const frag = /** @type {DocumentFragment} */ (tpl.content.cloneNode(true));
    const row = /** @type {HTMLElement} */ (frag.firstElementChild);
    row.dataset.rowId = item.id;
    for (const label of $$('label[data-for]', row)) {
      const field = label.dataset.for;
      const input = $(`[data-field="${field}"]`, row);
      input.id = `${name.replace('.', '-')}-${item.id}-${field}`;
      label.htmlFor = input.id;
      setInputValue(input, item[field]);
    }
    const title = $('[data-title]', row);
    if (title) {
      title.textContent = LABOR_LABELS[item.category];
      title.id = `${name.replace('.', '-')}-${item.id}-title`;
      for (const input of $$('input', row)) input.setAttribute('aria-describedby', title.id);
    }
    const remove = $('[data-remove]', row);
    if (remove) remove.setAttribute('aria-label', `Fjern linje ${i + 1}${item.name ? ` (${item.name})` : ''}`);
    container.append(row);
  });
}

/** @param {HTMLInputElement} input */
function parseInput(input) {
  const type = input.dataset.type;
  if (!type) return { value: input.value, error: null };
  const res = parseNumber(input.value, { integer: type === 'int' });
  if (!res.error && type === 'int' && res.value < 1 && input.value.trim() !== '') {
    return { value: 1, error: 'Må være minst 1.' };
  }
  if (type === 'int' && input.value.trim() === '') return { value: 1, error: null };
  return res;
}

form.addEventListener('input', (e) => {
  const input = /** @type {HTMLInputElement} */ (e.target);
  if (input.dataset.path) {
    let value;
    if (input.type === 'checkbox') value = input.checked;
    else if (input.type === 'radio') {
      if (!input.checked) return;
      value = input.value;
    } else {
      const res = parseInput(input);
      setError(input, res.error);
      value = res.value;
    }
    setPath(state.est, input.dataset.path, value);
    if (input.dataset.path === 'name' && String(value).trim()) setError(input, null);
  } else if (input.dataset.field) {
    const row = input.closest('[data-row]');
    const list = row?.parentElement?.dataset.list;
    const item = getPath(state.est, list)?.find((x) => x.id === row.dataset.rowId);
    if (!item) return;
    const res = parseInput(input);
    setError(input, res.error);
    item[input.dataset.field] = res.value;
  } else {
    return;
  }
  update();
});

form.addEventListener('click', (e) => {
  const target = /** @type {HTMLElement} */ (e.target);
  const add = target.closest('[data-add]');
  if (add) {
    const name = add.dataset.add;
    const id = newId();
    const firstFilament = state.est.filaments[0];
    const item =
      name === 'filaments'
        ? { id, name: '', pricePerKg: firstFilament?.pricePerKg ?? state.settings.filamentPricePerKg, grams: 0 }
        : name === 'components'
          ? { id, name: '', qty: 1, unitPrice: 0 }
          : { id, description: '', amount: 0 };
    getPath(state.est, name).push(item);
    renderList(name);
    $(`[data-row-id="${id}"] input`, form)?.focus();
    update();
    return;
  }
  const remove = target.closest('[data-remove]');
  if (remove) {
    const row = remove.closest('[data-row]');
    const name = row.parentElement.dataset.list;
    setPath(state.est, name, getPath(state.est, name).filter((x) => x.id !== row.dataset.rowId));
    renderList(name);
    $(`[data-add="${name}"]`, form)?.focus();
    update();
  }
});

form.addEventListener('submit', (e) => e.preventDefault());

/* ---------- oppsummering ---------- */

/** @param {string} id @param {string} text */
const setText = (id, text) => {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
};

function update() {
  const est = state.est;
  const r = compute(est);

  // Modusavhengige paneler
  for (const p of $$('.mode-panel', form)) p.hidden = p.dataset.mode !== est.pricingMode;
  const isMargin = est.profit.method === 'margin';
  const isFixed = est.profit.method === 'fixed';
  $('#f-profit-field').hidden = isFixed;
  $('#f-profit-fixed-field').hidden = !isFixed;
  setText('f-profit-label', isMargin ? 'Fortjenestemargin' : 'Påslag');
  setText('f-profit-hint', isMargin ? 'Andel av salgsprisen. Må være under 100 %.' : 'Legges på kostprisen.');
  const profitInput = $(isFixed ? '#f-profit-fixed' : '#f-profit');
  if (est.pricingMode === 'normal' && r.error) setError(profitInput, r.error);
  else if (!parseNumber(profitInput.value).error) setError(profitInput, null);
  const perSet = est.costScope === 'perUnit';
  setText(
    'f-scope-note',
    perSet
      ? `Maskintid, filament, komponenter, andre kostnader, svinn og egen arbeidstid regnes for ett sett og ganges med ${r.quantity}. Engangskostnader kommer i tillegg, én gang.`
      : 'Alle tall under gjelder hele oppdraget, uansett antall. Dette er slik kalkulatoren alltid har fungert.',
  );

  // Radbeløp
  for (const row of $$('[data-row]', form)) {
    const list = row.parentElement.dataset.list;
    const item = getPath(est, list)?.find((x) => x.id === row.dataset.rowId);
    const out = $('[data-amount]', row);
    if (!item || !out) continue;
    const amount =
      list === 'filaments' ? (item.grams / 1000) * item.pricePerKg
        : list === 'components' ? item.qty * item.unitPrice
          : list === 'labor' ? item.hours * item.rate : 0;
    out.textContent = formatKr(amount);
  }

  // Beløp i sammenleggbare overskrifter
  const sums = { labor: r.labor - r.design, components: r.components, other: r.other, waste: r.waste, oneTime: r.oneTime };
  for (const el of $$('[data-sum]', form)) {
    const v = sums[el.dataset.sum];
    el.textContent = v ? formatKr(v) : '';
  }

  // Prisoversikt
  setText('s-mode', MODE_LABELS[est.pricingMode]);
  setText('s-total', formatKr(r.total));
  setText('m-total', formatKr(r.total));
  const showUnit = r.quantity > 1 || r.perUnitScope;
  $('#s-unit-box').hidden = !showUnit;
  setText('s-unit-price', formatKr(r.perUnit));
  setText('s-per-unit', showUnit ? `per sett × ${r.quantity}` : '');
  renderPriceTable(est);
  const errEl = $('#s-error');
  errEl.hidden = !r.error;
  errEl.textContent = r.error || '';

  setText('s-materials', formatKr(r.materials));
  setText('s-other', formatKr(r.other));
  $('#s-onetime-row').hidden = !r.oneTimeDirect;
  setText('s-onetime', formatKr(r.oneTimeDirect));
  setText(
    's-onetime-detail',
    [r.testMachine + r.testFilament ? 'testprint' : '', r.oneTimeOther ? 'andre' : ''].filter(Boolean).join(', '),
  );
  $('#s-design-row').hidden = !r.design;
  setText('s-design', formatKr(r.design));
  setText('s-design-detail', `${formatNumber(est.oneTime.designHours)} t`);
  setText('s-machine', formatKr(r.machine));
  setText(
    's-machine-detail',
    `${formatNumber(r.printHours)} t × ${formatKr(est.machine.ratePerHour)}${est.machine.jobs !== 1 ? ` × ${formatNumber(est.machine.jobs)}` : ''}`,
  );
  setText('s-waste', formatKr(r.waste));
  setText('s-labor', formatKr(r.labor - r.design));
  setText(
    's-labor-detail',
    [r.laborHours - est.oneTime.designHours > 0 ? `${formatNumber(r.laborHours - est.oneTime.designHours)} t` : '', r.labor - r.design > 0 && !r.laborIncluded ? 'ikke med i prisen' : '']
      .filter(Boolean)
      .join(', '),
  );
  $('#s-labor-row').classList.toggle('excluded', r.labor - r.design > 0 && !r.laborIncluded);
  setText('s-profit', formatKr(r.profit));
  setText(
    's-profit-detail',
    est.pricingMode === 'normal'
      ? isFixed ? `${formatKr(est.profit.perUnit)} × ${r.quantity}` : `${formatPercent(est.profit.percent)} ${isMargin ? 'margin' : 'påslag'}`
      : '',
  );
  $('#s-profit').classList.toggle('negative', r.profit < -0.005);
  setText('s-total-row', formatKr(r.total));

  setText('k-per-unit', formatKr(r.perUnit));
  setText('k-total', formatKr(r.total));
  setText('k-cost-excl', formatKr(r.costExclLabor));
  setText('k-cost-incl', formatKr(r.costInclLabor));
  setText('k-profit', formatKr(r.profit));
  setText('k-margin', formatPercent(r.marginPercent));
  $('#k-diff-wrap').hidden = est.pricingMode !== 'custom';
  setText('k-diff', formatKr(r.diffVsCostInclLabor));

  // Utskrift
  setText('p-title', est.name || 'Prisoverslag');
  setText('p-description', est.description);
  setText('p-customer', est.customer ? `Kunde/mottaker: ${est.customer}` : '');
  setText('p-date', `Dato: ${formatDate(new Date().toISOString())}`);

  renderStatus();
  saveDraft();
}

/** Tabell over stykkpris ved ulike antall sett. @param {Estimate} est */
function renderPriceTable(est) {
  const rows = priceTable(est);
  const box = $('#s-table-box');
  box.hidden = rows.length === 0;
  const body = $('#s-table-body');
  body.replaceChildren();
  for (const row of rows) {
    const tr = document.createElement('tr');
    if (row.current) tr.className = 'current';
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = `${row.quantity} sett${row.current ? ' (valgt)' : ''}`;
    const unit = document.createElement('td');
    unit.textContent = formatKr(row.perUnit);
    const total = document.createElement('td');
    total.textContent = formatKr(row.total);
    tr.append(th, unit, total);
    body.append(tr);
  }
}

function renderStatus() {
  const entry = savedEntry();
  const dirty = isDirty();
  let text;
  if (state.shared) text = 'Delt estimat, ikke lagret';
  else if (!entry) text = dirty ? 'Ikke lagret' : 'Nytt estimat';
  else text = dirty ? 'Endringer er ikke lagret' : `Lagret ${formatDate(entry.updatedAt)}`;
  setText('save-status', text);
  $('#save-status').classList.toggle('unsaved', state.shared || dirty);
  $('#btn-save').textContent = state.shared ? 'Lagre kopi' : entry ? 'Lagre endringer' : 'Lagre';
}

/* ---------- varsler ---------- */

/** @param {string} id @param {string} kind @param {string} html */
function showNotice(id, kind, html) {
  removeNotice(id);
  const el = document.createElement('div');
  el.id = id;
  el.className = `notice notice-${kind}`;
  el.innerHTML = html;
  $('#notices').append(el);
  return el;
}

/** @param {string} id */
const removeNotice = (id) => document.getElementById(id)?.remove();

function showSharedBanner() {
  const el = showNotice(
    'n-shared',
    'info',
    '<p><strong>Delt estimat – lagre en kopi for å beholde det.</strong> Endringer du gjør her påvirker ikke originalen.</p><button type="button" class="btn btn-primary btn-small">Lagre kopi</button>',
  );
  el.querySelector('button')?.addEventListener('click', save);
}

function clearHash() {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

/* ---------- handlinger ---------- */

/** @param {Estimate} est @param {{ shared?: boolean, baseline?: string }} [opts] */
function load(est, opts = {}) {
  state.est = est;
  state.shared = !!opts.shared;
  state.baseline = opts.baseline ?? stable(est);
  if (state.shared) showSharedBanner();
  else removeNotice('n-shared');
  fillForm();
  update();
  renderSaved();
}

function save() {
  const nameInput = $('#f-name');
  if (!state.est.name.trim()) {
    setError(nameInput, 'Gi prosjektet et navn før du lagrer.');
    nameInput.focus();
    return;
  }
  state.est.updatedAt = new Date().toISOString();
  const copy = structuredClone(state.est);
  const i = state.saved.findIndex((e) => e.id === copy.id);
  if (i >= 0) state.saved[i] = copy;
  else state.saved.push(copy);
  if (!saveEstimates(state.saved)) {
    showNotice('n-storage', 'error', '<p>Kunne ikke lagre i nettleseren. Lagringen kan være full eller blokkert. Eksporter til JSON for å ta vare på estimatet.</p>');
    return;
  }
  const wasShared = state.shared;
  state.shared = false;
  state.baseline = stable(state.est);
  removeNotice('n-shared');
  clearHash();
  update();
  renderSaved();
  toast(wasShared ? 'Kopien er lagret.' : 'Lagret.');
}

$('#btn-save').addEventListener('click', save);

$('#btn-new').addEventListener('click', (e) =>
  confirmClick(e.currentTarget, 'Forkast endringer?', isDirty() || state.shared, () => {
    clearHash();
    const est = newEstimate(state.settings);
    load(est);
    $('#f-name').focus();
  }),
);

/** @param {Estimate} source */
function duplicate(source) {
  const copy = cloneEstimate(source, { nameSuffix: ' (kopi)' });
  state.saved.push(copy);
  saveEstimates(state.saved);
  load(structuredClone(copy));
  toast('Kopi laget og åpnet.');
}

$('#btn-duplicate').addEventListener('click', () => {
  closeMenu();
  duplicate(state.est);
});

$('#btn-copy-text').addEventListener('click', async () => {
  closeMenu();
  toast((await copyText(summaryText(state.est))) ? 'Prisoverslaget er kopiert.' : 'Kunne ikke kopiere.');
});

$('#btn-print').addEventListener('click', () => {
  closeMenu();
  window.print();
});

$('#btn-export-one').addEventListener('click', () => {
  closeMenu();
  download(`${safeFilename(state.est.name)}.json`, buildExport([state.est]));
});

function closeMenu() {
  $('.menu')?.removeAttribute('open');
}

document.addEventListener('click', (e) => {
  const menu = $('.menu');
  if (menu?.open && !menu.contains(/** @type {Node} */ (e.target))) menu.removeAttribute('open');
});
document.addEventListener('keydown', (e) => {
  const menu = $('.menu');
  if (e.key === 'Escape' && menu?.open) {
    menu.removeAttribute('open');
    $('summary', menu).focus();
  }
});

/* ---------- lagrede estimater ---------- */

function renderSaved() {
  const q = $('#saved-search').value.trim().toLowerCase();
  const sort = $('#saved-sort').value;
  const list = state.saved
    .filter((e) => !q || e.name.toLowerCase().includes(q))
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name, 'nb')
        : sort === 'created'
          ? b.createdAt.localeCompare(a.createdAt)
          : b.updatedAt.localeCompare(a.updatedAt),
    );
  const ul = $('#saved-list');
  ul.replaceChildren();
  for (const e of list) {
    const li = document.createElement('li');
    li.className = 'saved-item';
    li.dataset.id = e.id;
    if (e.id === state.est.id && !state.shared) li.setAttribute('aria-current', 'true');
    const info = document.createElement('div');
    info.className = 'saved-info';
    const name = document.createElement('strong');
    name.textContent = e.name || 'Uten navn';
    const meta = document.createElement('span');
    meta.className = 'saved-meta';
    meta.textContent = `${formatKr(compute(e).total)} · ${MODE_LABELS[e.pricingMode]} · endret ${formatDate(e.updatedAt)}`;
    info.append(name, meta);
    const actions = document.createElement('div');
    actions.className = 'saved-actions';
    for (const [action, label] of [['open', 'Åpne'], ['duplicate', 'Dupliser'], ['delete', 'Slett']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-small';
      b.dataset.action = action;
      b.textContent = label;
      b.setAttribute('aria-label', `${label} ${e.name || 'Uten navn'}`);
      actions.append(b);
    }
    li.append(info, actions);
    ul.append(li);
  }
  $('#saved-empty').hidden = state.saved.length > 0;
  if (state.saved.length > 0 && list.length === 0) {
    const li = document.createElement('li');
    li.className = 'hint';
    li.textContent = 'Ingen treff.';
    ul.append(li);
  }
}

$('#saved-search').addEventListener('input', renderSaved);
$('#saved-sort').addEventListener('change', renderSaved);

$('#saved-list').addEventListener('click', (e) => {
  const btn = /** @type {HTMLButtonElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('button[data-action]'));
  if (!btn) return;
  const id = btn.closest('li').dataset.id;
  const entry = state.saved.find((x) => x.id === id);
  if (!entry) return;
  const action = btn.dataset.action;
  if (action === 'open') {
    const needs = (isDirty() || state.shared) && entry.id !== state.est.id;
    confirmClick(btn, 'Forkast endringer?', needs, () => {
      clearHash();
      load(structuredClone(entry));
      $('#h-project').scrollIntoView({ block: 'start' });
      $('#f-name').focus({ preventScroll: true });
    });
  } else if (action === 'duplicate') {
    confirmClick(btn, 'Forkast endringer?', isDirty() || state.shared, () => duplicate(entry));
  } else if (action === 'delete') {
    confirmClick(btn, 'Bekreft sletting', true, () => {
      state.saved = state.saved.filter((x) => x.id !== id);
      saveEstimates(state.saved);
      if (state.est.id === id) state.baseline = '';
      renderSaved();
      update();
      toast(`«${entry.name || 'Uten navn'}» er slettet.`);
    });
  }
});

$('#btn-export-all').addEventListener('click', () => {
  if (state.saved.length === 0) {
    toast('Ingen lagrede estimater å eksportere.');
    return;
  }
  download(`3dp-estimater-${localDateStamp()}.json`, buildExport(state.saved));
});

$('#import-file').addEventListener('change', async (e) => {
  const input = /** @type {HTMLInputElement} */ (e.target);
  const file = input.files?.[0];
  input.value = '';
  const status = $('#import-status');
  status.replaceChildren();
  if (!file) return;
  /** @param {string} cls @param {string} text */
  const msg = (cls, text) => {
    const p = document.createElement('p');
    p.className = `notice notice-${cls}`;
    p.textContent = text;
    status.replaceChildren(p);
    return p;
  };
  let parsed;
  try {
    parsed = parseImport(await file.text());
  } catch (err) {
    msg('error', err instanceof Error ? err.message : 'Kunne ikke lese filen.');
    return;
  }
  const { fresh, conflicts } = splitConflicts(state.saved, parsed.estimates);
  const skippedText = parsed.skipped ? ` ${parsed.skipped} ugyldige ble hoppet over.` : '';
  /** @param {'replace'|'keep-both'} resolution */
  const finish = (resolution) => {
    state.saved = mergeImport(state.saved, parsed.estimates, resolution);
    saveEstimates(state.saved);
    renderSaved();
    if (conflicts.some((c) => c.id === state.est.id) && resolution === 'replace' && !isDirty()) {
      load(structuredClone(/** @type {Estimate} */ (savedEntry())));
    } else {
      update();
    }
    msg('info', `Importerte ${parsed.estimates.length} estimat${parsed.estimates.length === 1 ? '' : 'er'}.${skippedText}`);
  };
  if (conflicts.length === 0) {
    finish('keep-both');
    return;
  }
  const p = msg(
    'info',
    `${conflicts.length} av estimatene i filen finnes allerede (${conflicts.map((c) => c.name || 'Uten navn').join(', ')}). ${fresh.length} er nye. Hva vil du gjøre med de som finnes?${skippedText}`,
  );
  const row = document.createElement('div');
  row.className = 'dialog-actions';
  for (const [label, fn] of [
    ['Erstatt eksisterende', () => finish('replace')],
    ['Behold begge', () => finish('keep-both')],
    ['Avbryt', () => status.replaceChildren()],
  ]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-small';
    b.textContent = /** @type {string} */ (label);
    b.addEventListener('click', /** @type {() => void} */ (fn));
    row.append(b);
  }
  p.append(row);
  /** @type {HTMLButtonElement} */ (row.firstElementChild).focus();
});

/* ---------- innstillinger ---------- */

function fillSettings() {
  for (const input of $$('[data-setting]', settingsForm)) {
    const v = getPath(state.settings, input.dataset.setting);
    input.value = typeof v === 'number' ? toInputValue(v) : v;
    setError(input, null);
  }
}

settingsForm.addEventListener('input', (e) => {
  const input = /** @type {HTMLInputElement} */ (e.target);
  const path = input.dataset.setting;
  if (!path) return;
  let value = input.value;
  if (input.tagName === 'INPUT') {
    const res = parseNumber(input.value);
    setError(input, res.error);
    if (res.error) return;
    value = /** @type {any} */ (res.value);
  }
  setPath(state.settings, path, value);
  setText('settings-status', saveSettings(state.settings) ? 'Innstillingene er lagret. De brukes på nye estimater.' : 'Kunne ikke lagre innstillingene.');
});
settingsForm.addEventListener('submit', (e) => e.preventDefault());

/* ---------- deling ---------- */

const dialog = /** @type {HTMLDialogElement} */ ($('#share-dialog'));

async function refreshShareUrl() {
  const urlInput = $('#share-url');
  try {
    const encoded = await encodeEstimate(state.est, { includeCustomer: $('#share-customer').checked });
    const url = buildShareUrl(location.origin + location.pathname, encoded);
    urlInput.value = url;
    const tooLong = url.length > MAX_URL_LENGTH;
    $('#share-long').hidden = !tooLong;
    $('#share-export').hidden = !tooLong;
  } catch {
    urlInput.value = '';
    setText('share-status', 'Nettleseren din støtter ikke deling med lenke. Bruk JSON-eksport i stedet.');
    $('#share-export').hidden = false;
  }
}

$('#btn-share').addEventListener('click', async () => {
  $('#share-customer').checked = false;
  setText('share-status', '');
  await refreshShareUrl();
  dialog.showModal();
  $('#share-copy').focus();
});

$('#share-customer').addEventListener('change', refreshShareUrl);
$('#share-url').addEventListener('focus', (e) => e.target.select());
$('#share-copy').addEventListener('click', async () => {
  const ok = await copyText($('#share-url').value);
  setText('share-status', ok ? 'Lenken er kopiert.' : 'Kunne ikke kopiere. Marker lenken og kopier manuelt.');
});
$('#share-export').addEventListener('click', () => {
  download(`${safeFilename(state.est.name)}.json`, buildExport([state.est]));
});

/* ---------- mobil totalsum ---------- */

const mobileTotal = $('#mobile-total');
if ('IntersectionObserver' in window) {
  new IntersectionObserver(
    ([entry]) => mobileTotal.classList.toggle('hide', entry.isIntersecting),
    { threshold: 0.15 },
  ).observe($('#oversikt'));
}

/* ---------- oppstart ---------- */

async function openFromHash() {
  const encoded = readHash(location.hash);
  if (encoded === null) return false;
  try {
    const est = await decodeEstimate(encoded);
    removeNotice('n-invalid');
    load(est, { shared: true, baseline: '' });
    return true;
  } catch {
    clearHash();
    showNotice('n-invalid', 'error', '<p>Delingslenken er ugyldig eller ufullstendig, så estimatet kunne ikke åpnes. Be avsenderen sende lenken på nytt, eller sende en JSON-fil.</p>');
    return false;
  }
}

async function init() {
  if (!storageAvailable()) {
    showNotice('n-storage', 'error', '<p>Nettleseren tillater ikke lokal lagring her (for eksempel i privat modus). Du kan regne og dele, men estimater blir ikke lagret.</p>');
  }
  fillSettings();
  if (window.matchMedia('(max-width: 959px)').matches) $('#d-breakdown').open = false;
  const opened = await openFromHash();
  if (!opened) {
    const draft = loadDraft();
    if (draft) load(draft.est, { baseline: draft.baseline });
    else load(newEstimate(state.settings));
  }
}

window.addEventListener('hashchange', () => {
  if (readHash(location.hash) !== null) openFromHash();
});

init();
