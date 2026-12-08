import { loadState, normalizeState, saveState } from './data.js?v=24';
import { BoardSyncManager } from './sync.js?v=24';

// Legacy abbreviation expansion — items already written with full names on the
// Order Board pass through untouched.
const LEGACY_NAME_MAP = {
  'mult': 'Multigrain',
  'multigrain': 'Multigrain',
  'foc ½': 'Focaccia 1/2',
  'foc 1/2': 'Focaccia 1/2',
  'focaccia 1/2': 'Focaccia 1/2',
  'sourdo': 'Sourdough',
  'pullman': 'Sourdough Pullman',
  'homestyle': 'Homestyle Sourdough',
  'tono': 'Tono Focaccia',
  'thick cut': 'Thick Cut',
  'marble': 'Marble Rye',
  '2# brioche': '2# Brioche Loaf',
  'brownie': 'Crave Brownie',
  'coconut': 'Crave Coconut',
  'tower': 'Crave Tower',
  '6" almond': '6" Almond Cake',
  'chzcake': 'Cheesecake',
  'ind. chzcake': 'Ind. Cheesecake',
  'ind chzcake': 'Ind. Cheesecake',
  'tiramisu': 'Tiramisu',
  'sub': 'Sub Roll 6"',
  'willy': "Willy's",
  'muddy': 'Muddy Cow',
  'sesame': 'Muddy Cow Sesame',
  'wh. dinner': 'White Dinner Roll',
  'wh dinner': 'White Dinner Roll',
  'par hogi': 'Par Hoagie',
  'par hogie': 'Par Hoagie',
  'parker': 'Parkerhouse',
};

const PRINT_PREFS_PREFIX = 'bakery-order-board:pallet-print:v1:';
const CASE_TOGGLE_KEY = 'bakery-order-board:pallet-print:show-cases:v1';

const VALID_SLOTS = ['order1', 'order2', 'pfg'];

function getInitialOrderSlot() {
  const params = new URLSearchParams(window.location.search);
  const raw = (params.get('order') || '').trim().toLowerCase();
  if (VALID_SLOTS.includes(raw)) return raw;
  return 'order2';
}

function expandItemName(rawName) {
  const clean = String(rawName || '').trim();
  const key = clean.replace(/\s+/g, ' ').toLowerCase();
  return LEGACY_NAME_MAP[key] || clean;
}

function parseMixedPalletCount(rawValue) {
  const cleaned = String(rawValue ?? '').trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const n = parseInt(cleaned, 10);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function getOrderedCategories(boardState) {
  const cats = Array.isArray(boardState.categories) ? boardState.categories : [];
  // Match Order Board visual column order: Left column (Breads, Cakes, ...) then Right column (Buns, Rolls, ...)
  const left = cats.filter((c) => c.column !== 'right');
  const right = cats.filter((c) => c.column === 'right');
  return [...left, ...right];
}

function getOrderMeta(boardState, slot) {
  const orders = boardState.orders || {};
  if (slot === 'order1') {
    const o = orders.order1 || {};
    return {
      slot,
      shortLabel: 'WED',
      customer: 'US FOODS',
      subtitle: 'Wednesday Order',
      shipDate: (o.shipDate || '').trim(),
      boardPo: (o.poNumber || '').trim(),
    };
  }
  if (slot === 'pfg') {
    const o = orders.pfg || {};
    const pfgCat = (boardState.categories || []).find((c) => c.isPfg);
    const name = (pfgCat?.title || o.label || 'PFG').trim() || 'PFG';
    const shipDate = (o.shipDate || pfgCat?.shipDate || '').trim();
    return {
      slot,
      shortLabel: name,
      customer: name.toUpperCase(),
      subtitle: '',
      shipDate,
      boardPo: (o.poNumber || '').trim(),
    };
  }
  const o = orders.order2 || {};
  return {
    slot: 'order2',
    shortLabel: 'THURS',
    customer: 'US FOODS',
    subtitle: 'Thursday Order',
    shipDate: (o.shipDate || '').trim(),
    boardPo: (o.poNumber || '').trim(),
  };
}

function getDraftStorageKey(slot, shipDate) {
  const datePart = (shipDate || 'nodate').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `${PRINT_PREFS_PREFIX}${slot}:${datePart}`;
}

function loadPrintDraft(slot, shipDate) {
  try {
    const raw = localStorage.getItem(getDraftStorageKey(slot, shipDate));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          mixedPallet: parsed.mixedPallet ?? '',
          orderNum: parsed.orderNum ?? null, // null means "use board PO default"
        };
      }
    }
  } catch {}
  return { mixedPallet: '', orderNum: null };
}

function savePrintDraft(slot, shipDate, draft) {
  try {
    localStorage.setItem(getDraftStorageKey(slot, shipDate), JSON.stringify(draft));
  } catch {}
}

function loadShowCaseNotes() {
  try {
    return localStorage.getItem(CASE_TOGGLE_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveShowCaseNotes(val) {
  try {
    localStorage.setItem(CASE_TOGGLE_KEY, val ? 'true' : 'false');
  } catch {}
}

// ---------- State ----------
let state = loadState();
let activeSlot = getInitialOrderSlot();
let showCaseNotes = loadShowCaseNotes();
let currentWholeSubtotal = 0;

// ---------- DOM ----------
const sheetEl = document.querySelector('.sheet');
const palletTableEl = document.getElementById('palletTable');
const itemsBodyEl = document.getElementById('itemsBody');
const customerNameEl = document.getElementById('customerName');
const orderSubtitleEl = document.getElementById('orderSubtitle');
const shipDateDisplayEl = document.getElementById('shipDateDisplay');
const orderNumInput = document.getElementById('orderNumInput');
const mixedPalletInput = document.getElementById('mixedPalletInput');
const wholeSubtotalCell = document.getElementById('wholeSubtotalCell');
const totalCountCell = document.getElementById('totalCountCell');
const totalHintEl = document.getElementById('totalHint');
const skuCountFooterEl = document.getElementById('skuCountFooter');
const sourceFooterEl = document.getElementById('sourceFooter');
const toggleCaseNotesBtn = document.getElementById('toggleCaseNotesBtn');
const printBtn = document.getElementById('printBtn');
const syncDotEl = document.getElementById('syncDot');
const syncTextEl = document.getElementById('syncText');
const tabDateOrder1El = document.getElementById('tabDateOrder1');
const tabDateOrder2El = document.getElementById('tabDateOrder2');
const tabDatePfgEl = document.getElementById('tabDatePfg');
const tabLabelPfgEl = document.getElementById('tabLabelPfg');
const orderTabBtns = Array.from(document.querySelectorAll('[data-order-tab]'));

function updateTotalsDisplay() {
  wholeSubtotalCell.textContent = String(currentWholeSubtotal);
  const mixed = parseMixedPalletCount(mixedPalletInput.value);
  if (mixed !== null) {
    totalCountCell.textContent = String(currentWholeSubtotal + mixed);
    totalHintEl.textContent = `${currentWholeSubtotal} whole + ${mixed} mixed`;
  } else {
    totalCountCell.textContent = '';
    totalHintEl.textContent = `Enter Mixed Pallets to auto-total (${currentWholeSubtotal} whole)`;
  }
}

function buildCaseNote(item) {
  const parts = [];
  if (item.useStandardPallets && item.standardPallets > 0 && item.useCaseCounts && item.caseCounts.length > 0) {
    parts.push(`${item.standardPallets} std`);
  }
  if (item.useCaseCounts && Array.isArray(item.caseCounts) && item.caseCounts.length > 0) {
    parts.push(`${item.caseCounts.map((c) => c.cases).join(' + ')} cs`);
  }
  return parts.join(' + ');
}

function renderTabs() {
  const m1 = getOrderMeta(state, 'order1');
  const m2 = getOrderMeta(state, 'order2');
  const mp = getOrderMeta(state, 'pfg');

  if (tabDateOrder1El) tabDateOrder1El.textContent = m1.shipDate ? ` ${m1.shipDate}` : '';
  if (tabDateOrder2El) tabDateOrder2El.textContent = m2.shipDate ? ` ${m2.shipDate}` : '';
  if (tabLabelPfgEl) tabLabelPfgEl.textContent = mp.shortLabel;
  if (tabDatePfgEl) tabDatePfgEl.textContent = mp.shipDate ? ` ${mp.shipDate}` : '';

  for (const btn of orderTabBtns) {
    const isAct = btn.dataset.orderTab === activeSlot;
    btn.classList.toggle('is-active', isAct);
    btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
  }
}

function renderSheet({ preserveInputs = false } = {}) {
  renderTabs();
  if (sheetEl) sheetEl.dataset.orderTheme = activeSlot;

  const meta = getOrderMeta(state, activeSlot);
  const draft = loadPrintDraft(activeSlot, meta.shipDate);

  document.title = `AGBS Freezer List — ${meta.shortLabel}${meta.shipDate ? ` (${meta.shipDate})` : ''}`;
  customerNameEl.textContent = meta.customer;
  orderSubtitleEl.textContent = meta.subtitle ? `• ${meta.subtitle}` : '';
  shipDateDisplayEl.textContent = meta.shipDate || '—';

  if (!preserveInputs || document.activeElement !== orderNumInput) {
    orderNumInput.value = draft.orderNum !== null ? draft.orderNum : meta.boardPo;
  }
  if (!preserveInputs || document.activeElement !== mixedPalletInput) {
    mixedPalletInput.value = draft.mixedPallet ?? '';
  }

  toggleCaseNotesBtn.classList.toggle('is-active', showCaseNotes);
  toggleCaseNotesBtn.textContent = showCaseNotes ? 'Hide Case Counts' : 'Show Case Counts';

  // Collect matching groups in Order Board order
  const orderedCats = getOrderedCategories(state);
  const groups = [];
  let totalWhole = 0;
  let totalSkus = 0;

  for (const cat of orderedCats) {
    const catItems = [];
    for (const item of state.items?.[cat.id] || []) {
      if (item.orderSlot !== activeSlot) continue;
      const stdCount = item.useStandardPallets ? Math.max(0, parseInt(item.standardPallets, 10) || 0) : 0;
      const ccCount = item.useCaseCounts && Array.isArray(item.caseCounts) ? item.caseCounts.length : 0;
      const palletCount = stdCount + ccCount;
      if (palletCount <= 0) continue;

      catItems.push({
        displayName: expandItemName(item.name),
        pallets: palletCount,
        caseNote: buildCaseNote(item),
      });
      totalWhole += palletCount;
      totalSkus += 1;
    }
    if (catItems.length > 0) {
      groups.push({ title: cat.title, items: catItems });
    }
  }

  currentWholeSubtotal = totalWhole;
  itemsBodyEl.innerHTML = '';

  const showCategoryHeaders = groups.length > 1;
  const visualRowCount = totalSkus + (showCategoryHeaders ? groups.length : 0);
  palletTableEl.classList.toggle('is-compact', visualRowCount > 22 && visualRowCount <= 26);
  palletTableEl.classList.toggle('is-dense', visualRowCount > 26);

  if (groups.length === 0) {
    const tr = document.createElement('tr');
    tr.className = 'empty-row';
    const td = document.createElement('td');
    td.colSpan = 3;
    td.textContent = `No whole-pallet items assigned to ${meta.shortLabel} on the Order Board yet.`;
    tr.appendChild(td);
    itemsBodyEl.appendChild(tr);
  } else {
    for (const group of groups) {
      if (showCategoryHeaders) {
        const divTr = document.createElement('tr');
        divTr.className = 'cat-divider-row';
        const divTd = document.createElement('td');
        divTd.colSpan = 3;
        divTd.textContent = group.title;
        divTr.appendChild(divTd);
        itemsBodyEl.appendChild(divTr);
      }

      for (const row of group.items) {
        const tr = document.createElement('tr');

        const tdName = document.createElement('td');
        const nameSpan = document.createElement('span');
        nameSpan.className = 'item-name-text';
        nameSpan.textContent = row.displayName;
        tdName.appendChild(nameSpan);

        const tdQty = document.createElement('td');
        tdQty.className = 'qty-cell';
        tdQty.textContent = String(row.pallets);

        const tdChk = document.createElement('td');
        const chkWrap = document.createElement('div');
        chkWrap.className = 'check-cell';

        const box = document.createElement('span');
        box.className = 'check-box';
        box.setAttribute('aria-hidden', 'true');
        chkWrap.appendChild(box);

        if (showCaseNotes && row.caseNote) {
          const noteSpan = document.createElement('span');
          noteSpan.className = 'case-note-text';
          noteSpan.textContent = row.caseNote;
          chkWrap.appendChild(noteSpan);
        }

        tdChk.appendChild(chkWrap);

        tr.appendChild(tdName);
        tr.appendChild(tdQty);
        tr.appendChild(tdChk);
        itemsBodyEl.appendChild(tr);
      }
    }
  }

  skuCountFooterEl.textContent = `${totalSkus} whole-pallet SKU${totalSkus === 1 ? '' : 's'}`;
  sourceFooterEl.textContent = `Order Board • ${meta.shortLabel}${meta.shipDate ? ` (${meta.shipDate})` : ''}`;

  updateTotalsDisplay();
}

// ---------- Events ----------
for (const btn of orderTabBtns) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.orderTab;
    if (!VALID_SLOTS.includes(next) || next === activeSlot) return;
    activeSlot = next;
    if (window.history?.replaceState) {
      const url = new URL(window.location.href);
      url.searchParams.set('order', activeSlot);
      window.history.replaceState({}, document.title, url.pathname + url.search);
    }
    renderSheet({ preserveInputs: false });
  });
}

orderNumInput.addEventListener('input', () => {
  const meta = getOrderMeta(state, activeSlot);
  const draft = loadPrintDraft(activeSlot, meta.shipDate);
  draft.orderNum = orderNumInput.value;
  savePrintDraft(activeSlot, meta.shipDate, draft);
});

mixedPalletInput.addEventListener('input', () => {
  const sanitized = mixedPalletInput.value.replace(/[^\d]/g, '');
  if (mixedPalletInput.value !== sanitized) {
    mixedPalletInput.value = sanitized;
  }
  const meta = getOrderMeta(state, activeSlot);
  const draft = loadPrintDraft(activeSlot, meta.shipDate);
  draft.mixedPallet = sanitized;
  savePrintDraft(activeSlot, meta.shipDate, draft);
  updateTotalsDisplay();
});

toggleCaseNotesBtn.addEventListener('click', () => {
  showCaseNotes = !showCaseNotes;
  saveShowCaseNotes(showCaseNotes);
  renderSheet({ preserveInputs: true });
});

printBtn.addEventListener('click', () => {
  window.print();
});

// Live read-only sync with Firebase Order Board
const syncManager = new BoardSyncManager({
  getLocalSharedState: () => null, // Strictly read-only: never overwrite the shared board from the print page
  onRemoteState: (remoteData) => {
    state = normalizeState(remoteData);
    saveState(state);
    renderSheet({ preserveInputs: true });
  },
  onStatusChange: (info) => {
    syncDotEl.className = 'sync-dot';
    if (info.status === 'live') {
      syncDotEl.classList.add('is-live');
      syncTextEl.textContent = 'Live';
    } else if (info.status === 'connecting') {
      syncDotEl.classList.add('is-connecting');
      syncTextEl.textContent = 'Syncing…';
    } else if (info.status === 'local') {
      syncTextEl.textContent = 'Local';
    } else {
      syncDotEl.classList.add('is-error');
      syncTextEl.textContent = info.message || 'Offline';
    }
  },
});

window.addEventListener('pagehide', () => {
  syncManager.disconnect();
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

syncManager.connect();
renderSheet({ preserveInputs: false });
