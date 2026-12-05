import {
  DEFAULT_CATEGORIES,
  DEFAULT_EDIT_PIN,
  createDefaultState,
  loadState,
  normalizeCategory,
  normalizeItem,
  normalizeState,
  saveState,
  uid,
} from './data.js?v=14';
import {
  BoardSyncManager,
  DEFAULT_BOARD_ID,
  DEFAULT_FIREBASE_URL,
} from './sync.js?v=14';

// ---------- Application State ----------
const THEME_STORAGE_KEY = 'bakery-order-board:theme';
const EDIT_UNLOCKED_KEY = 'bakery-order-board:edit-unlocked:v1';
const VALID_THEMES = ['tokyo-night', 'nord', 'catppuccin-latte', 'white'];
const THEME_META_COLORS = {
  'tokyo-night': '#13141c',
  nord: '#222730',
  'catppuccin-latte': '#e3e4e8',
  white: '#f5f5f5',
};

let state = loadState();
let activeFilter = 'all'; // 'all' | 'order1' | 'order2' | 'pfg' | 'open'
let activeTheme = (() => {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return VALID_THEMES.includes(saved) ? saved : 'nord';
  } catch {
    return 'nord';
  }
})();
let isEditUnlocked = (() => {
  try {
    return localStorage.getItem(EDIT_UNLOCKED_KEY) === 'true';
  } catch {
    return false;
  }
})();
let historyStack = [];
let editingNameKey = null; // `${catId}:${itemId}`
let editingCategoryId = null; // catId when inline-renaming a category title
let openPopoverCtx = null; // { type: 'freezer' | 'item' | 'category' | 'clear-order' | 'sync', ... }
let toastTimer = null;
let pendingRemoteState = null;
let isDraggingNow = false;
let syncManager = null;

// ---------- DOM References ----------
const leftColEl = document.getElementById('leftColumn');
const rightColEl = document.getElementById('rightColumn');
const order1ShipInput = document.getElementById('order1Ship');
const order1PoInput = document.getElementById('order1Po');
const order2ShipInput = document.getElementById('order2Ship');
const order2PoInput = document.getElementById('order2Po');
const pfgShipInput = document.getElementById('pfgShip');

const filterPillsEl = document.getElementById('filterPills');
const orderChip1El = document.getElementById('orderChip1');
const orderChip2El = document.getElementById('orderChip2');
const orderChipPfgEl = document.getElementById('orderChipPfg');
const pfgChipLabelEl = document.getElementById('pfgChipLabel');
const themeSwitcherEl = document.getElementById('themeSwitcher');
const themeColorMeta = document.getElementById('themeColorMeta');
const syncPillBtn = document.getElementById('syncPillBtn');
const syncLabelEl = document.getElementById('syncLabel');
const lockPillBtn = document.getElementById('lockPillBtn');
const lockIconEl = document.getElementById('lockIcon');
const lockLabelEl = document.getElementById('lockLabel');
const installAppBtn = document.getElementById('installAppBtn');

const popoverBackdrop = document.getElementById('popoverBackdrop');
const popoverEl = document.getElementById('popover');
const toastEl = document.getElementById('toast');

// ---------- History & Persistence ----------
function cloneState(s) {
  return JSON.parse(JSON.stringify(s));
}

function pushUndoSnapshot() {
  historyStack.push(cloneState(state));
  if (historyStack.length > 40) historyStack.shift();
  updateUndoBtn();
}

function commitState(skipUndo = false) {
  if (!skipUndo) {
    // Caller calls pushUndoSnapshot() before mutating when appropriate
  }
  saveState(state);
  render();
}

function mutate(fn, toastMessage = null) {
  if (!isEditUnlocked) return;
  pushUndoSnapshot();
  fn();
  saveState(state);
  if (syncManager) syncManager.schedulePush();
  render();
  if (toastMessage) {
    showToast(toastMessage, true);
  }
}

function undo() {
  if (!isEditUnlocked) return;
  if (!historyStack.length) return;
  closePopover();
  state = historyStack.pop();
  saveState(state);
  if (syncManager) syncManager.schedulePush();
  updateUndoBtn();
  render();
  showToast('Undid last change', false);
}

function setEditUnlocked(unlocked) {
  isEditUnlocked = Boolean(unlocked);
  try {
    localStorage.setItem(EDIT_UNLOCKED_KEY, isEditUnlocked ? 'true' : 'false');
  } catch {}
  applyEditLockUI();
  if (!isEditUnlocked) {
    editingNameKey = null;
    editingCategoryId = null;
    closePopover();
    render();
  }
}

function applyEditLockUI() {
  document.body.classList.toggle('is-readonly', !isEditUnlocked);

  for (const inp of [order1ShipInput, order1PoInput, order2ShipInput, order2PoInput, pfgShipInput]) {
    if (inp) inp.readOnly = !isEditUnlocked;
  }

  if (lockPillBtn && lockIconEl && lockLabelEl) {
    lockPillBtn.classList.toggle('is-unlocked', isEditUnlocked);
    lockLabelEl.textContent = isEditUnlocked ? 'Editing' : 'View only';
    lockPillBtn.title = isEditUnlocked
      ? 'Editing unlocked — click to lock or change PIN'
      : 'Read-only mode — click to unlock editing';
    lockIconEl.innerHTML = isEditUnlocked
      ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>'
      : '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
  }
}

function canApplyRemoteNow() {
  if (isDraggingNow) return false;
  if (!popoverEl.hidden) return false;
  if (editingNameKey || editingCategoryId) return false;
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return false;
  return true;
}

function applyPendingRemoteIfSafe() {
  if (!pendingRemoteState || !canApplyRemoteNow()) return;
  const incoming = pendingRemoteState;
  pendingRemoteState = null;
  state = normalizeState(incoming);
  saveState(state);
  render();
}

function updateUndoBtn() {
  // Keyboard Ctrl+Z & toast undo remain available without a topbar button
}

function showToast(message, showUndo = false) {
  clearTimeout(toastTimer);
  toastEl.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = message;
  toastEl.appendChild(span);

  if (showUndo && historyStack.length > 0) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo';
    btn.textContent = 'Undo';
    btn.addEventListener('click', () => {
      toastEl.hidden = true;
      undo();
    });
    toastEl.appendChild(btn);
  }

  toastEl.hidden = false;
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 4200);
}

// ---------- SVG Helpers ----------
function createTallySvg(count) {
  const safeCount = Math.max(0, Math.min(count, 60));
  const fullGroups = Math.floor(safeCount / 5);
  const rem = safeCount % 5;

  const groupWidth = 22;
  const groupGap = 9;
  const strokeStep = 5.2;

  let totalWidth = 0;
  if (fullGroups > 0) {
    totalWidth += fullGroups * groupWidth + (fullGroups - 1) * groupGap;
  }
  if (rem > 0) {
    if (fullGroups > 0) totalWidth += groupGap;
    totalWidth += (rem - 1) * strokeStep + 4;
  }
  totalWidth = Math.max(totalWidth + 4, 10);

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'tally-svg');
  svg.setAttribute('viewBox', `0 0 ${totalWidth} 22`);
  svg.setAttribute('aria-hidden', 'true');

  let x = 2;
  for (let g = 0; g < fullGroups; g++) {
    for (let i = 0; i < 4; i++) {
      const line = document.createElementNS(svgNS, 'line');
      const lx = x + i * strokeStep;
      line.setAttribute('x1', String(lx + 0.6));
      line.setAttribute('y1', '2.5');
      line.setAttribute('x2', String(lx));
      line.setAttribute('y2', '19.5');
      line.setAttribute('stroke', 'currentColor');
      line.setAttribute('stroke-width', '2.1');
      line.setAttribute('stroke-linecap', 'round');
      svg.appendChild(line);
    }
    // Diagonal slash through the 4 strokes
    const slash = document.createElementNS(svgNS, 'line');
    slash.setAttribute('x1', String(x - 2));
    slash.setAttribute('y1', '17.5');
    slash.setAttribute('x2', String(x + 3 * strokeStep + 2.5));
    slash.setAttribute('y2', '4.2');
    slash.setAttribute('stroke', 'currentColor');
    slash.setAttribute('stroke-width', '2.2');
    slash.setAttribute('stroke-linecap', 'round');
    svg.appendChild(slash);

    x += groupWidth + groupGap;
  }

  for (let i = 0; i < rem; i++) {
    const line = document.createElementNS(svgNS, 'line');
    const lx = x + i * strokeStep;
    line.setAttribute('x1', String(lx + 0.5));
    line.setAttribute('y1', '2.5');
    line.setAttribute('x2', String(lx));
    line.setAttribute('y2', '19.5');
    line.setAttribute('stroke', 'currentColor');
    line.setAttribute('stroke-width', '2.1');
    line.setAttribute('stroke-linecap', 'round');
    svg.appendChild(line);
  }

  return svg;
}

function createCheckSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '21');
  svg.setAttribute('height', '21');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(svgNS, 'path');
  path.setAttribute('d', 'M4.5 13.5L9.5 18.8L19.8 5.2');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2.8');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);
  return svg;
}

function createDragSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '13');
  svg.setAttribute('height', '16');
  svg.setAttribute('viewBox', '0 0 12 16');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const coords = [
    [3.5, 3.5], [8.5, 3.5],
    [3.5, 8], [8.5, 8],
    [3.5, 12.5], [8.5, 12.5],
  ];
  for (const [cx, cy] of coords) {
    const c = document.createElementNS(svgNS, 'circle');
    c.setAttribute('cx', String(cx));
    c.setAttribute('cy', String(cy));
    c.setAttribute('r', '1.3');
    svg.appendChild(c);
  }
  return svg;
}

function createSlidersSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML =
    '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/>';
  return svg;
}

// ---------- Helpers ----------
function getOrderColorClass(orderSlot) {
  if (orderSlot === 'order1') return 'ink-orange';
  if (orderSlot === 'order2') return 'ink-green';
  if (orderSlot === 'pfg') return 'ink-blue';
  return '';
}

function getCategory(catId) {
  return (state.categories || []).find((c) => c.id === catId) || null;
}

function getItem(catId, itemId) {
  return (state.items[catId] || []).find((i) => i.id === itemId) || null;
}

function itemHasOrderSpec(item) {
  if (!item.orderSlot) return false;
  return item.useStandardPallets || (item.useCaseCounts && item.caseCounts.length > 0);
}

function isItemComplete(item) {
  if (!itemHasOrderSpec(item)) return false;
  const stdOk = !item.useStandardPallets || item.completedTallies >= item.standardPallets;
  const hasCases = item.useCaseCounts && item.caseCounts.length > 0;
  const casesOk = !hasCases || item.caseCounts.every((c) => c.done);
  return stdOk && casesOk;
}

function matchesFilter(item) {
  if (activeFilter === 'all') return true;
  if (activeFilter === 'open') {
    return itemHasOrderSpec(item) && !isItemComplete(item);
  }
  return item.orderSlot === activeFilter && itemHasOrderSpec(item);
}

function computeOrderStats(slot) {
  let total = 0;
  let done = 0;
  for (const cat of state.categories) {
    for (const item of state.items[cat.id] || []) {
      if (item.orderSlot === slot && itemHasOrderSpec(item)) {
        total += 1;
        if (isItemComplete(item)) done += 1;
      }
    }
  }
  return { total, done };
}

// ---------- Rendering ----------
function renderHeaderAndControls() {
  if (document.activeElement !== order1ShipInput) {
    order1ShipInput.value = state.orders.order1.shipDate;
  }
  if (document.activeElement !== order1PoInput) {
    order1PoInput.value = state.orders.order1.poNumber;
  }
  if (document.activeElement !== order2ShipInput) {
    order2ShipInput.value = state.orders.order2.shipDate;
  }
  if (document.activeElement !== order2PoInput) {
    order2PoInput.value = state.orders.order2.poNumber;
  }

  const pfgCat = state.categories.find((c) => c.isPfg);
  const pfgLabel = pfgCat ? pfgCat.title : 'PFG';
  const pfgDateText = pfgCat?.shipDate ?? state.orders.pfg.shipDate;

  pfgChipLabelEl.textContent = pfgLabel;
  if (document.activeElement !== pfgShipInput) {
    pfgShipInput.value = pfgDateText || '';
  }

  for (const pill of filterPillsEl.querySelectorAll('.pill')) {
    pill.classList.toggle('active', pill.dataset.filter === activeFilter);
  }
  orderChip1El.classList.toggle('is-active', activeFilter === 'order1');
  orderChip2El.classList.toggle('is-active', activeFilter === 'order2');
  orderChipPfgEl.classList.toggle('is-active', activeFilter === 'pfg');
}

function renderCategory(cat) {
  const section = document.createElement('section');
  section.className = 'category-section';
  section.dataset.category = cat.id;

  // Category Header
  const header = document.createElement('div');
  header.className = 'category-header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'category-title-wrap';

  // Category Drag Handle (supports up/down AND left <-> right column dragging!)
  const catHandle = document.createElement('button');
  catHandle.type = 'button';
  catHandle.className = 'cat-drag-handle';
  catHandle.title = 'Drag category to reposition or move between columns (or Alt+Arrows)';
  catHandle.setAttribute('aria-label', `Move ${cat.title} category`);
  catHandle.appendChild(createDragSvg());
  catHandle.addEventListener('pointerdown', (e) => startCategoryDrag(e, cat.id, section));
  catHandle.addEventListener('keydown', (e) => {
    if (!e.altKey) return;
    if (e.key === 'ArrowLeft' && cat.column !== 'left') {
      e.preventDefault();
      moveCategoryToColumn(cat.id, 'left');
    } else if (e.key === 'ArrowRight' && cat.column !== 'right') {
      e.preventDefault();
      moveCategoryToColumn(cat.id, 'right');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      nudgeCategoryInColumn(cat.id, -1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      nudgeCategoryInColumn(cat.id, 1);
    }
  });
  titleWrap.appendChild(catHandle);

  if (editingCategoryId === cat.id) {
    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'category-title-input';
    titleInput.value = cat.title;
    titleInput.placeholder = 'Category name…';
    let finished = false;
    const finishCatRename = (save) => {
      if (finished) return;
      finished = true;
      editingCategoryId = null;
      const trimmed = titleInput.value.trim();
      if (save && trimmed && trimmed !== cat.title) {
        mutate(() => {
          const target = getCategory(cat.id);
          if (target) target.title = trimmed;
        });
      } else {
        render();
      }
    };
    titleInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finishCatRename(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishCatRename(false);
      }
    });
    titleInput.addEventListener('blur', () => finishCatRename(true));
    titleWrap.appendChild(titleInput);
    queueMicrotask(() => {
      titleInput.focus();
      titleInput.select();
    });
  } else {
    const titleBtn = document.createElement('button');
    titleBtn.type = 'button';
    titleBtn.className = 'category-title-btn';
    titleBtn.title = 'Click to rename category';
    titleBtn.textContent = cat.title;
    titleBtn.addEventListener('click', () => {
      closePopover();
      editingCategoryId = cat.id;
      render();
    });
    titleWrap.appendChild(titleBtn);
  }

  if (cat.isPfg) {
    const pfgDate = document.createElement('input');
    pfgDate.type = 'text';
    pfgDate.className = 'pfg-date-input';
    pfgDate.value = cat.shipDate || (cat.id === 'pfg' ? state.orders.pfg.shipDate : '');
    pfgDate.placeholder = 'Date';
    pfgDate.readOnly = !isEditUnlocked;
    pfgDate.setAttribute('aria-label', `${cat.title} Shipping Date`);
    pfgDate.autocomplete = 'off';
    pfgDate.spellcheck = false;

    let beforeVal = pfgDate.value;
    pfgDate.addEventListener('focus', () => {
      beforeVal = pfgDate.value;
    });
    pfgDate.addEventListener('change', () => {
      const next = pfgDate.value.trim();
      if (next !== beforeVal) {
        mutate(() => {
          const target = getCategory(cat.id);
          if (target) target.shipDate = next;
          if (cat.id === 'pfg') state.orders.pfg.shipDate = next;
        });
      }
    });
    pfgDate.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') pfgDate.blur();
    });
    titleWrap.appendChild(pfgDate);
  }

  header.appendChild(titleWrap);

  // Right side of category header: quick move/edit actions
  const headerActions = document.createElement('div');
  headerActions.className = 'category-header-actions';

  const items = state.items[cat.id] || [];

  const swapColBtn = document.createElement('button');
  swapColBtn.type = 'button';
  swapColBtn.className = 'cat-action-btn';
  swapColBtn.title = cat.column === 'left' ? 'Move category to right column' : 'Move category to left column';
  swapColBtn.setAttribute('aria-label', swapColBtn.title);
  swapColBtn.innerHTML = cat.column === 'left' ? '→' : '←';
  swapColBtn.addEventListener('click', () => {
    moveCategoryToColumn(cat.id, cat.column === 'left' ? 'right' : 'left');
  });
  headerActions.appendChild(swapColBtn);

  const editCatBtn = document.createElement('button');
  editCatBtn.type = 'button';
  editCatBtn.className = 'cat-action-btn';
  editCatBtn.title = 'Edit or delete category';
  editCatBtn.setAttribute('aria-label', `Edit ${cat.title} category`);
  editCatBtn.appendChild(createSlidersSvg());
  editCatBtn.addEventListener('click', () => openCategoryPopover(cat.id, editCatBtn));
  headerActions.appendChild(editCatBtn);

  header.appendChild(headerActions);
  section.appendChild(header);

  // Item List
  const listEl = document.createElement('div');
  listEl.className = 'item-list';
  listEl.dataset.category = cat.id;

  for (let idx = 0; idx < items.length; idx++) {
    listEl.appendChild(renderItemRow(cat, items[idx], idx));
  }

  section.appendChild(listEl);

  // Add Item Button
  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'add-item-btn';
  addBtn.innerHTML = '<span>+</span><span>Add item</span>';
  addBtn.addEventListener('click', () => {
    const newItem = normalizeItem(
      {
        id: uid(cat.id),
        name: '',
        freezerCases: null,
        freezerPartial: false,
        orderSlot: cat.isPfg ? 'pfg' : null,
        useStandardPallets: cat.isPfg,
        standardPallets: 1,
        useCaseCounts: false,
        caseCounts: [],
      },
      cat.id,
      cat.isPfg
    );
    editingNameKey = `${cat.id}:${newItem.id}`;
    mutate(() => {
      if (!state.items[cat.id]) state.items[cat.id] = [];
      state.items[cat.id].push(newItem);
    });
  });

  section.appendChild(addBtn);
  return section;
}

function renderItemRow(cat, item, index) {
  const row = document.createElement('div');
  row.className = 'item-row';
  row.dataset.category = cat.id;
  row.dataset.itemId = item.id;
  row.dataset.index = String(index);

  if (!matchesFilter(item)) {
    row.classList.add('is-dimmed');
  }

  // 1. Drag Handle
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'drag-handle';
  handle.title = 'Drag up or down to reorder (or Alt+↑/↓)';
  handle.setAttribute('aria-label', `Reorder ${item.name || 'item'}`);
  handle.appendChild(createDragSvg());
  handle.addEventListener('pointerdown', (e) => startPointerDrag(e, cat.id, item.id, row));
  handle.addEventListener('keydown', (e) => {
    if (!e.altKey) return;
    if (e.key === 'ArrowUp' && index > 0) {
      e.preventDefault();
      reorderItem(cat.id, index, index - 1);
    } else if (e.key === 'ArrowDown' && index < state.items[cat.id].length - 1) {
      e.preventDefault();
      reorderItem(cat.id, index, index + 1);
    }
  });
  row.appendChild(handle);

  // 2. Freezer WIP Count (Pink, left of product name)
  const freezerBtn = document.createElement('button');
  freezerBtn.type = 'button';
  freezerBtn.className = 'freezer-btn';
  freezerBtn.title = 'Edit freezer cases & partial case (.)';

  if (item.freezerCases === null && !item.freezerPartial) {
    freezerBtn.classList.add('is-empty');
    freezerBtn.textContent = '—';
  } else {
    const numSpan = document.createElement('span');
    numSpan.textContent =
      item.freezerCases === 0 || item.freezerCases === null ? '0' : String(item.freezerCases);
    freezerBtn.appendChild(numSpan);
    if (item.freezerPartial) {
      const dotSpan = document.createElement('span');
      dotSpan.className = 'freezer-partial-dot';
      dotSpan.textContent = '.';
      freezerBtn.appendChild(dotSpan);
    }
  }
  freezerBtn.addEventListener('click', () => openFreezerPopover(cat.id, item.id, freezerBtn));
  row.appendChild(freezerBtn);

  // 3. Product Name (click to inline-rename)
  const nameWrap = document.createElement('div');
  nameWrap.className = 'product-name-wrap';
  const rowKey = `${cat.id}:${item.id}`;

  if (editingNameKey === rowKey) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'product-name-input';
    input.value = item.name;
    input.placeholder = 'Product name…';

    let finished = false;
    const finishRename = (save) => {
      if (finished) return;
      finished = true;
      editingNameKey = null;
      const trimmed = input.value.trim();
      if (save && trimmed && trimmed !== item.name) {
        mutate(() => {
          const target = getItem(cat.id, item.id);
          if (target) target.name = trimmed;
        });
      } else if (save && !trimmed && !item.name) {
        // Remove empty brand-new item if user leaves it blank
        state.items[cat.id] = state.items[cat.id].filter((i) => i.id !== item.id);
        saveState(state);
        render();
      } else {
        render();
      }
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finishRename(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishRename(false);
      }
    });
    input.addEventListener('blur', () => finishRename(true));
    nameWrap.appendChild(input);

    queueMicrotask(() => {
      input.focus();
      input.select();
    });
  } else {
    const nameBtn = document.createElement('button');
    nameBtn.type = 'button';
    nameBtn.className = 'product-name-btn';
    if (itemHasOrderSpec(item) && item.orderSlot) {
      nameBtn.classList.add(`slot-${item.orderSlot}`);
    } else {
      nameBtn.classList.add('is-unassigned');
    }
    nameBtn.textContent = item.name || 'Untitled';
    nameBtn.title = 'Click to rename product';
    nameBtn.addEventListener('click', () => {
      closePopover();
      editingNameKey = rowKey;
      render();
    });
    nameWrap.appendChild(nameBtn);
  }
  row.appendChild(nameWrap);

  // 4. Right-side Order Marks
  const marks = document.createElement('div');
  marks.className = 'order-marks';
  const inkClass = getOrderColorClass(item.orderSlot);
  const hasSpec = itemHasOrderSpec(item);

  if (hasSpec) {
    // 4a. Circled Standard Pallet Count
    if (item.useStandardPallets) {
      const circleBtn = document.createElement('button');
      circleBtn.type = 'button';
      circleBtn.className = `circled-num-btn ${inkClass}`;
      circleBtn.title = `${item.standardPallets} standard pallet${item.standardPallets === 1 ? '' : 's'} needed — click to edit order`;
      const circleSpan = document.createElement('span');
      circleSpan.className = 'circled-num';
      circleSpan.textContent = String(item.standardPallets);
      circleBtn.appendChild(circleSpan);
      circleBtn.addEventListener('click', () => openItemPopover(cat.id, item.id, circleBtn));
      marks.appendChild(circleBtn);

      // 4b. Standard Pallet Progress:
      // - For 1 pallet needed: no tick marks before ✓; direct ✓ toggle (locked while working ahead)
      // - For 2+ pallets needed: tick marks count up to target and auto-issue a locked ✓ badge
      const stdDone = item.completedTallies >= item.standardPallets;

      if (item.standardPallets === 1) {
        const singleCheckBtn = document.createElement('button');
        singleCheckBtn.type = 'button';
        singleCheckBtn.className = `check-btn ${stdDone ? 'is-checked' : 'is-unchecked'}`;
        singleCheckBtn.title = stdDone
          ? '1 pallet complete (click to uncheck)'
          : 'Mark 1 pallet complete';
        singleCheckBtn.setAttribute('aria-pressed', String(stdDone));
        singleCheckBtn.appendChild(createCheckSvg());
        singleCheckBtn.addEventListener('click', () => {
          mutate(() => {
            const target = getItem(cat.id, item.id);
            if (!target) return;
            if (target.completedTallies >= 1) {
              target.completedTallies = 0;
              target.completed = false;
            } else {
              target.completedTallies = 1;
              target.completed = true;
            }
          });
        });
        marks.appendChild(singleCheckBtn);
      } else {
        const tallyWrap = document.createElement('div');
        tallyWrap.className = 'tally-group-wrap';

        if (item.completedTallies > 0) {
          const tallyBtn = document.createElement('button');
          tallyBtn.type = 'button';
          tallyBtn.className = 'tally-btn';
          tallyBtn.title = stdDone
            ? `${item.completedTallies} of ${item.standardPallets} standard pallets completed (click to add working-ahead pallet, right-click −1)`
            : `${item.completedTallies} of ${item.standardPallets} standard pallets completed (click +1, right-click −1)`;
          tallyBtn.appendChild(createTallySvg(item.completedTallies));
          tallyBtn.addEventListener('click', () => adjustCompletedTallies(cat.id, item.id, 1));
          tallyBtn.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            adjustCompletedTallies(cat.id, item.id, -1);
          });
          tallyWrap.appendChild(tallyBtn);
        }

        // Show +/- for standard tallies only when not yet working ahead;
        // once completed (stdDone) and not working ahead, only show − in case of miscount (ahead + sits after ✓)
        if (item.aheadTallies === 0) {
          const micro = document.createElement('div');
          micro.className = 'tally-micro-controls';

          if (item.completedTallies > 0) {
            const minusBtn = document.createElement('button');
            minusBtn.type = 'button';
            minusBtn.className = 'micro-btn';
            minusBtn.textContent = '−';
            minusBtn.title = 'Remove 1 completed pallet tally';
            minusBtn.addEventListener('click', () => adjustCompletedTallies(cat.id, item.id, -1));
            micro.appendChild(minusBtn);
          }

          if (!stdDone) {
            const plusBtn = document.createElement('button');
            plusBtn.type = 'button';
            plusBtn.className = 'micro-btn tally-add';
            plusBtn.textContent = '+';
            plusBtn.title = 'Add 1 completed standard pallet tally';
            plusBtn.addEventListener('click', () => adjustCompletedTallies(cat.id, item.id, 1));
            micro.appendChild(plusBtn);
          }

          if (micro.hasChildNodes()) {
            tallyWrap.appendChild(micro);
          }
        }
        marks.appendChild(tallyWrap);

        // Derived standard-pallet checkmark (✓): automatic when tallies reach target; non-clickable
        if (stdDone) {
          const stdCheckBadge = document.createElement('span');
          stdCheckBadge.className = 'check-badge is-checked';
          stdCheckBadge.title = `Complete (${item.completedTallies}/${item.standardPallets} standard pallets)`;
          stdCheckBadge.setAttribute('aria-label', 'Standard pallets complete');
          stdCheckBadge.appendChild(createCheckSvg());
          marks.appendChild(stdCheckBadge);
        }
      }
    }

    // Visual subtle separator if BOTH standard pallets and unique case counts are active
    if (item.useStandardPallets && item.useCaseCounts && item.caseCounts.length > 0) {
      const sep = document.createElement('span');
      sep.className = `spec-plus ${inkClass}`;
      sep.textContent = '+';
      sep.setAttribute('aria-hidden', 'true');
      marks.appendChild(sep);
    }

    // 4c. Unique Individual Case Count Pallets — each with its own checkmark right after it!
    if (item.useCaseCounts && item.caseCounts.length > 0) {
      const casesGroup = document.createElement('div');
      casesGroup.className = `case-pallets-group ${inkClass}`;

      item.caseCounts.forEach((pallet, palletIdx) => {
        const unit = document.createElement('div');
        unit.className = 'case-pallet-unit';

        const pillBtn = document.createElement('button');
        pillBtn.type = 'button';
        pillBtn.className = `case-pill-btn ${inkClass}${pallet.done ? ' is-pallet-done' : ''}`;
        pillBtn.title = `${pallet.cases}-case pallet — click to edit order`;
        pillBtn.textContent = String(pallet.cases);
        pillBtn.addEventListener('click', () => openItemPopover(cat.id, item.id, pillBtn));
        unit.appendChild(pillBtn);

        const palletCheck = document.createElement('button');
        palletCheck.type = 'button';
        palletCheck.className = `check-btn case-check-btn ${pallet.done ? 'is-checked' : 'is-unchecked'}`;
        palletCheck.title = pallet.done
          ? `${pallet.cases}-case pallet complete (click to uncheck)`
          : `Mark ${pallet.cases}-case pallet complete`;
        palletCheck.setAttribute('aria-pressed', String(pallet.done));
        palletCheck.appendChild(createCheckSvg());
        palletCheck.addEventListener('click', () => {
          mutate(() => {
            const target = getItem(cat.id, item.id);
            if (!target || !target.caseCounts[palletIdx]) return;
            target.caseCounts[palletIdx].done = !target.caseCounts[palletIdx].done;
          });
        });
        unit.appendChild(palletCheck);

        casesGroup.appendChild(unit);
      });

      marks.appendChild(casesGroup);
    }

    // 4d. Working-Ahead Tallies (after checkmarks once item is complete or has ahead tallies)
    if (isItemComplete(item) || item.aheadTallies > 0) {
      marks.appendChild(renderAheadControls(cat.id, item));
    }
  } else {
    // No active order assigned right now
    if (item.aheadTallies > 0) {
      marks.appendChild(renderAheadControls(cat.id, item));
    }
    const assignBtn = document.createElement('button');
    assignBtn.type = 'button';
    assignBtn.className = 'assign-order-btn';
    assignBtn.textContent = '+ Order';
    assignBtn.title = 'Assign order & pallet counts';
    assignBtn.addEventListener('click', () => openItemPopover(cat.id, item.id, assignBtn));
    marks.appendChild(assignBtn);
  }

  row.appendChild(marks);

  // 5. Subtle Row Edit Button (far right)
  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'row-edit-btn';
  editBtn.title = 'Edit order, pallet counts, or delete item';
  editBtn.setAttribute('aria-label', `Edit ${item.name || 'item'}`);
  editBtn.appendChild(createSlidersSvg());
  editBtn.addEventListener('click', () => openItemPopover(cat.id, item.id, editBtn));
  row.appendChild(editBtn);

  return row;
}

function renderAheadControls(catId, item) {
  const wrap = document.createElement('div');
  wrap.className = 'ahead-wrap';

  if (item.aheadTallies > 0) {
    const aheadBtn = document.createElement('button');
    aheadBtn.type = 'button';
    aheadBtn.className = 'ahead-btn';
    aheadBtn.title = `${item.aheadTallies} pallet${item.aheadTallies === 1 ? '' : 's'} working ahead (unassigned) — click +1, right-click −1`;
    aheadBtn.appendChild(createTallySvg(item.aheadTallies));
    const lbl = document.createElement('span');
    lbl.className = 'ahead-label';
    lbl.textContent = 'ahead';
    aheadBtn.appendChild(lbl);

    aheadBtn.addEventListener('click', () => adjustAheadTallies(catId, item.id, 1));
    aheadBtn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      adjustAheadTallies(catId, item.id, -1);
    });
    wrap.appendChild(aheadBtn);
  }

  const micro = document.createElement('div');
  micro.className = 'tally-micro-controls';

  if (item.aheadTallies > 0) {
    const minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'micro-btn';
    minus.textContent = '−';
    minus.title = 'Remove 1 working-ahead pallet';
    minus.addEventListener('click', () => adjustAheadTallies(catId, item.id, -1));
    micro.appendChild(minus);
  }

  const plus = document.createElement('button');
  plus.type = 'button';
  plus.className = 'micro-btn ahead-add';
  plus.textContent = '+';
  plus.title = 'Add 1 working-ahead pallet (completed, unassigned)';
  plus.addEventListener('click', () => adjustAheadTallies(catId, item.id, 1));
  micro.appendChild(plus);

  wrap.appendChild(micro);
  return wrap;
}

function adjustCompletedTallies(catId, itemId, delta) {
  mutate(() => {
    const item = getItem(catId, itemId);
    if (!item) return;
    const target = Math.max(1, item.standardPallets || 1);
    const prev = item.completedTallies;

    if (delta > 0 && item.useStandardPallets && prev >= target) {
      // Already hit required standard pallets: extra pallets automatically count as working ahead
      item.completed = true;
      item.aheadTallies = Math.max(0, item.aheadTallies + delta);
      return;
    }

    if (delta < 0 && item.useStandardPallets && item.aheadTallies > 0) {
      // Step down working-ahead pallets before stepping below required order count
      item.aheadTallies = Math.max(0, item.aheadTallies + delta);
      item.completed = item.completedTallies >= target;
      return;
    }

    const next = Math.max(0, prev + delta);
    item.completedTallies = item.useStandardPallets ? Math.min(next, target) : next;

    if (item.useStandardPallets) {
      item.completed = item.completedTallies >= target;
    }
  });
}

function adjustAheadTallies(catId, itemId, delta) {
  mutate(() => {
    const item = getItem(catId, itemId);
    if (!item) return;
    item.aheadTallies = Math.max(0, item.aheadTallies + delta);
  });
}

function render() {
  renderHeaderAndControls();

  leftColEl.innerHTML = '';
  rightColEl.innerHTML = '';

  const leftList = document.createElement('div');
  leftList.className = 'category-dropzone';
  leftList.dataset.column = 'left';

  const rightList = document.createElement('div');
  rightList.className = 'category-dropzone';
  rightList.dataset.column = 'right';

  for (const cat of state.categories) {
    const section = renderCategory(cat);
    if (cat.column === 'right') {
      rightList.appendChild(section);
    } else {
      leftList.appendChild(section);
    }
  }

  leftColEl.appendChild(leftList);
  rightColEl.appendChild(rightList);

  const makeAddCatBtn = (col) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'add-category-btn';
    btn.innerHTML = '<span>+</span><span>Add category</span>';
    btn.addEventListener('click', () => openCategoryPopover(null, btn, col));
    return btn;
  };

  leftColEl.appendChild(makeAddCatBtn('left'));
  rightColEl.appendChild(makeAddCatBtn('right'));
}

// ---------- Popover Positioning & Lifecycle ----------
function positionPopover(anchorEl) {
  const rect = anchorEl.getBoundingClientRect();
  popoverEl.hidden = false;
  popoverBackdrop.hidden = false;

  const popRect = popoverEl.getBoundingClientRect();
  const pad = 12;

  let top = rect.bottom + 8;
  if (top + popRect.height > window.innerHeight - pad) {
    top = Math.max(pad, rect.top - popRect.height - 8);
  }
  if (top + popRect.height > window.innerHeight - pad) {
    top = Math.max(pad, window.innerHeight - popRect.height - pad);
  }

  let left = rect.left;
  if (left + popRect.width > window.innerWidth - pad) {
    left = window.innerWidth - popRect.width - pad;
  }
  left = Math.max(pad, left);

  popoverEl.style.top = `${Math.round(top)}px`;
  popoverEl.style.left = `${Math.round(left)}px`;
}

function closePopover() {
  openPopoverCtx = null;
  popoverEl.hidden = true;
  popoverBackdrop.hidden = true;
  popoverEl.innerHTML = '';
  queueMicrotask(applyPendingRemoteIfSafe);
}

popoverBackdrop.addEventListener('click', closePopover);

// ---------- Freezer Count Popover ----------
function openFreezerPopover(catId, itemId, anchorEl) {
  const item = getItem(catId, itemId);
  if (!item) return;
  closeDropdowns();
  openPopoverCtx = { type: 'freezer', catId, itemId, anchorEl };

  let draftCases = item.freezerCases;
  let draftPartial = item.freezerPartial;

  const renderFreezerBody = () => {
    const displayStr =
      draftCases === null
        ? draftPartial
          ? '0.'
          : ''
        : `${draftCases}${draftPartial ? '.' : ''}`;

    popoverEl.innerHTML = `
      <div class="pop-header">
        <div>
          <h3 class="pop-title">${escapeHtml(item.name || 'Item')}</h3>
          <div class="pop-subtitle">Freezer cases building toward a pallet</div>
        </div>
        <button type="button" class="pop-close" data-close aria-label="Close">&times;</button>
      </div>

      <div class="pop-section">
        <label class="pop-label" for="freezerInput">Full cases (add "." for partial)</label>
        <div class="stepper-row">
          <button type="button" class="step-btn" data-step="-1" aria-label="Decrease cases">−</button>
          <input id="freezerInput" type="text" inputmode="decimal" class="pop-input center ink-pink" value="${escapeAttr(displayStr)}" placeholder="e.g. 23 or 23." autocomplete="off" />
          <button type="button" class="step-btn" data-step="1" aria-label="Increase cases">+</button>
        </div>
        <div class="quick-row">
          <button type="button" class="chip-toggle ${draftPartial ? 'active-pink' : ''}" data-toggle-partial>
            ${draftPartial ? '✓ ' : ''}Partial case (.)
          </button>
          <button type="button" class="chip-toggle" data-set-zero>Zero (0)</button>
          <button type="button" class="chip-toggle" data-clear-freezer>Blank</button>
        </div>
      </div>

      <div class="pop-footer">
        <span class="inline-hint">Press Enter to save</span>
        <button type="button" class="btn-primary" data-save-freezer>Done</button>
      </div>
    `;

    const input = popoverEl.querySelector('#freezerInput');

    const parseInputValue = (raw) => {
      const cleaned = raw.trim();
      if (!cleaned) {
        draftCases = null;
        draftPartial = false;
        return;
      }
      const hasDot = cleaned.includes('.');
      const digits = cleaned.replace(/[^0-9]/g, '');
      draftCases = digits === '' ? 0 : parseInt(digits, 10);
      draftPartial = hasDot;
    };

    const commitFreezer = () => {
      parseInputValue(input.value);
      const changed =
        draftCases !== item.freezerCases || draftPartial !== item.freezerPartial;
      if (changed) {
        mutate(() => {
          const target = getItem(catId, itemId);
          if (!target) return;
          target.freezerCases = draftCases;
          target.freezerPartial = draftPartial;
        });
      }
      closePopover();
    };

    popoverEl.querySelector('[data-close]').addEventListener('click', closePopover);
    popoverEl.querySelector('[data-save-freezer]').addEventListener('click', commitFreezer);

    for (const btn of popoverEl.querySelectorAll('[data-step]')) {
      btn.addEventListener('click', () => {
        parseInputValue(input.value);
        const delta = parseInt(btn.dataset.step, 10);
        if (draftCases === null) {
          draftCases = delta > 0 ? 1 : 0;
        } else {
          draftCases = Math.max(0, draftCases + delta);
        }
        renderFreezerBody();
        popoverEl.querySelector('#freezerInput').focus();
      });
    }

    popoverEl.querySelector('[data-toggle-partial]').addEventListener('click', () => {
      parseInputValue(input.value);
      draftPartial = !draftPartial;
      if (draftPartial && draftCases === null) {
        draftCases = 0;
      }
      renderFreezerBody();
      popoverEl.querySelector('#freezerInput').focus();
    });

    popoverEl.querySelector('[data-set-zero]').addEventListener('click', () => {
      parseInputValue(input.value);
      draftCases = 0;
      renderFreezerBody();
      popoverEl.querySelector('#freezerInput').focus();
    });

    popoverEl.querySelector('[data-clear-freezer]').addEventListener('click', () => {
      draftCases = null;
      draftPartial = false;
      renderFreezerBody();
      popoverEl.querySelector('#freezerInput').focus();
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitFreezer();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closePopover();
      }
    });
  };

  renderFreezerBody();
  positionPopover(anchorEl);
  const input = popoverEl.querySelector('#freezerInput');
  input.focus();
  input.select();
}

// ---------- Item Order & Pallet Spec Popover ----------
function openItemPopover(catId, itemId, anchorEl) {
  const item = getItem(catId, itemId);
  if (!item) return;
  closeDropdowns();
  openPopoverCtx = { type: 'item', catId, itemId, anchorEl };

  const cat = getCategory(catId);
  const isPfg = Boolean(cat?.isPfg);
  const draft = JSON.parse(JSON.stringify(item));

  const renderItemBody = () => {
    const orderColor =
      draft.orderSlot === 'order1'
        ? 'ink-orange'
        : draft.orderSlot === 'order2'
          ? 'ink-green'
          : draft.orderSlot === 'pfg'
            ? 'ink-blue'
            : '';

    const orderPickerHtml = isPfg
      ? `
        <div class="segment-group two-col">
          <button type="button" class="seg-btn ${draft.orderSlot === 'pfg' ? 'active-blue' : ''}" data-slot="pfg">
            <span>${escapeHtml(cat?.title || 'PFG')}</span>
            <small>${escapeHtml(cat?.shipDate || state.orders.pfg.shipDate || 'Blue')}</small>
          </button>
          <button type="button" class="seg-btn ${!draft.orderSlot ? 'active-none' : ''}" data-slot="">
            <span>No Order</span>
            <small>Unassigned</small>
          </button>
        </div>
      `
      : `
        <div class="segment-group">
          <button type="button" class="seg-btn ${draft.orderSlot === 'order1' ? 'active-orange' : ''}" data-slot="order1">
            <span>WED</span>
            <small>${escapeHtml(state.orders.order1.shipDate || 'Wed')}${state.orders.order1.poNumber ? ' · ' + escapeHtml(state.orders.order1.poNumber) : ''}</small>
          </button>
          <button type="button" class="seg-btn ${draft.orderSlot === 'order2' ? 'active-green' : ''}" data-slot="order2">
            <span>THURS</span>
            <small>${escapeHtml(state.orders.order2.shipDate || 'Thurs')}${state.orders.order2.poNumber ? ' · ' + escapeHtml(state.orders.order2.poNumber) : ''}</small>
          </button>
          <button type="button" class="seg-btn ${!draft.orderSlot ? 'active-none' : ''}" data-slot="">
            <span>No Order</span>
            <small>None</small>
          </button>
        </div>
      `;

    const caseChipsHtml = draft.caseCounts
      .map(
        (entry, idx) => `
          <div class="case-chip-item${entry.done ? ' is-done' : ''}">
            <button type="button" class="case-chip-check${entry.done ? ' is-checked' : ''}" data-toggle-case-done="${idx}" title="${entry.done ? 'Mark incomplete' : 'Mark complete'}" aria-pressed="${entry.done}">✓</button>
            <input type="number" min="1" max="999" class="case-chip-input ${orderColor}" data-case-idx="${idx}" value="${entry.cases}" aria-label="Pallet ${idx + 1} case count" />
            <button type="button" class="case-chip-del" data-remove-case="${idx}" aria-label="Remove pallet">&times;</button>
          </div>
        `
      )
      .join('');

    popoverEl.innerHTML = `
      <div class="pop-header">
        <div>
          <h3 class="pop-title">${escapeHtml(draft.name || 'Item Settings')}</h3>
          <div class="pop-subtitle">${escapeHtml(cat?.title || '')}</div>
        </div>
        <button type="button" class="pop-close" data-close aria-label="Close">&times;</button>
      </div>

      <div class="pop-section">
        <label class="pop-label" for="popItemName">Product Name</label>
        <input id="popItemName" type="text" class="pop-input" value="${escapeAttr(draft.name)}" placeholder="Product name" />
      </div>

      <div class="pop-section">
        <span class="pop-label">Assigned Order</span>
        ${orderPickerHtml}
      </div>

      ${
        draft.orderSlot
          ? `
        <div class="pop-section">
          <span class="pop-label">Order Pallets (use either or both)</span>

          <!-- Standard Pallets Toggle -->
          <div class="toggle-card ${draft.useStandardPallets ? 'is-on' : ''}">
            <label class="toggle-row">
              <div>
                <div class="toggle-row-title">
                  <span class="circled-num sm ${orderColor}">${draft.standardPallets}</span>
                  <span>Standard Pallets (Circled)</span>
                </div>
                <div class="toggle-row-sub">Standard case-count pallets + tick marks</div>
              </div>
              <input type="checkbox" class="switch" id="toggleStandard" ${draft.useStandardPallets ? 'checked' : ''} />
            </label>

            ${
              draft.useStandardPallets
                ? `
              <div class="toggle-body">
                <div>
                  <span class="pop-label">Pallets Needed</span>
                  <div class="stepper-row">
                    <button type="button" class="step-btn" data-std-step="-1">−</button>
                    <input type="number" min="1" max="99" id="stdPalletsInput" class="pop-input center ${orderColor}" value="${draft.standardPallets}" />
                    <button type="button" class="step-btn" data-std-step="1">+</button>
                  </div>
                </div>
                ${
                  draft.standardPallets === 1
                    ? `
                <div>
                  <span class="pop-label">Completion</span>
                  <button type="button" class="chip-toggle ${draft.completedTallies >= 1 ? 'active-blue' : ''}" data-toggle-single-std>
                    ${draft.completedTallies >= 1 ? '✓ 1 pallet complete' : 'Mark 1 pallet complete (✓)'}
                  </button>
                </div>
                `
                    : `
                <div>
                  <span class="pop-label">Completed Tallies</span>
                  <div class="stepper-row">
                    <button type="button" class="step-btn" data-tally-step="-1">−</button>
                    <input type="number" min="0" max="99" id="stdTalliesInput" class="pop-input center ink-tally" value="${draft.completedTallies}" />
                    <button type="button" class="step-btn" data-tally-step="1">+</button>
                  </div>
                </div>
                `
                }
              </div>
            `
                : ''
            }
          </div>

          <!-- Individual / Unique Case Counts Toggle -->
          <div class="toggle-card ${draft.useCaseCounts ? 'is-on' : ''}">
            <label class="toggle-row">
              <div>
                <div class="toggle-row-title">
                  <span class="${orderColor}" style="font-weight:800;">30 24</span>
                  <span>Individual Case Counts</span>
                </div>
                <div class="toggle-row-sub">Unique case counts per finished pallet</div>
              </div>
              <input type="checkbox" class="switch" id="toggleCases" ${draft.useCaseCounts ? 'checked' : ''} />
            </label>

            ${
              draft.useCaseCounts
                ? `
              <div class="toggle-body">
                <div class="case-chip-list">
                  ${caseChipsHtml}
                  <button type="button" class="add-case-btn" data-add-case>+ Add pallet</button>
                </div>
              </div>
            `
                : ''
            }
          </div>
        </div>

        <div class="pop-section">
          <span class="pop-label">Completion &amp; Working Ahead</span>
          ${
            draft.useStandardPallets
              ? `
            <div class="status-pill ${draft.completedTallies >= draft.standardPallets ? 'is-done' : ''}">
              ${
                draft.completedTallies >= draft.standardPallets
                  ? `✓ Complete (${draft.completedTallies}/${draft.standardPallets} standard pallets)`
                  : `${draft.completedTallies} / ${draft.standardPallets} standard pallets — auto-checks at ${draft.standardPallets}`
              }
            </div>
          `
              : ''
          }
          <span class="pop-label">Working Ahead Pallets (tallies after ✓)</span>
          <div class="stepper-row">
            <button type="button" class="step-btn" data-ahead-step="-1">−</button>
            <input type="number" min="0" max="99" id="aheadTalliesInput" class="pop-input center ink-ahead" value="${draft.aheadTallies}" />
            <button type="button" class="step-btn" data-ahead-step="1">+</button>
          </div>
        </div>
      `
          : `
        <div class="pop-section">
          <span class="pop-label">Working Ahead Pallets (unassigned)</span>
          <div class="stepper-row">
            <button type="button" class="step-btn" data-ahead-step="-1">−</button>
            <input type="number" min="0" max="99" id="aheadTalliesInput" class="pop-input center ink-ahead" value="${draft.aheadTallies}" />
            <button type="button" class="step-btn" data-ahead-step="1">+</button>
          </div>
        </div>
      `
      }

      <div class="pop-footer">
        <button type="button" class="btn-danger-ghost" data-delete-item>Delete item</button>
        <button type="button" class="btn-primary" data-save-item>Save</button>
      </div>
    `;

    // Bind events
    popoverEl.querySelector('[data-close]').addEventListener('click', closePopover);

    const nameInput = popoverEl.querySelector('#popItemName');
    nameInput.addEventListener('input', () => {
      draft.name = nameInput.value;
    });

    for (const slotBtn of popoverEl.querySelectorAll('[data-slot]')) {
      slotBtn.addEventListener('click', () => {
        const nextSlot = slotBtn.dataset.slot || null;
        draft.orderSlot = nextSlot;
        if (nextSlot && !draft.useStandardPallets && !draft.useCaseCounts) {
          draft.useStandardPallets = true;
          draft.standardPallets = Math.max(1, draft.standardPallets || 1);
        }
        renderItemBody();
      });
    }

    const toggleStd = popoverEl.querySelector('#toggleStandard');
    if (toggleStd) {
      toggleStd.addEventListener('change', () => {
        draft.useStandardPallets = toggleStd.checked;
        if (draft.useStandardPallets && draft.standardPallets < 1) {
          draft.standardPallets = 1;
        }
        renderItemBody();
      });
    }

    const syncStdCompletion = (prevTallies, prevTarget) => {
      if (!draft.useStandardPallets) return;
      if (draft.completedTallies >= draft.standardPallets) {
        draft.completed = true;
      } else if (prevTallies >= prevTarget && draft.completedTallies < draft.standardPallets) {
        draft.completed = false;
      }
    };

    const stdInput = popoverEl.querySelector('#stdPalletsInput');
    if (stdInput) {
      stdInput.addEventListener('input', () => {
        const v = parseInt(stdInput.value, 10);
        if (Number.isFinite(v) && v >= 1) {
          const prevTarget = draft.standardPallets;
          draft.standardPallets = v;
          syncStdCompletion(draft.completedTallies, prevTarget);
        }
      });
    }
    for (const btn of popoverEl.querySelectorAll('[data-std-step]')) {
      btn.addEventListener('click', () => {
        const prevTarget = draft.standardPallets;
        draft.standardPallets = Math.max(1, draft.standardPallets + parseInt(btn.dataset.stdStep, 10));
        syncStdCompletion(draft.completedTallies, prevTarget);
        renderItemBody();
      });
    }

    const singleStdBtn = popoverEl.querySelector('[data-toggle-single-std]');
    if (singleStdBtn) {
      singleStdBtn.addEventListener('click', () => {
        if (draft.completedTallies >= 1) {
          draft.completedTallies = 0;
          draft.completed = false;
        } else {
          draft.completedTallies = 1;
          draft.completed = true;
        }
        renderItemBody();
      });
    }

    const talliesInput = popoverEl.querySelector('#stdTalliesInput');
    if (talliesInput) {
      talliesInput.addEventListener('input', () => {
        const v = parseInt(talliesInput.value, 10);
        if (Number.isFinite(v) && v >= 0) {
          const prevTallies = draft.completedTallies;
          draft.completedTallies = v;
          syncStdCompletion(prevTallies, draft.standardPallets);
        }
      });
    }
    for (const btn of popoverEl.querySelectorAll('[data-tally-step]')) {
      btn.addEventListener('click', () => {
        const prevTallies = draft.completedTallies;
        draft.completedTallies = Math.max(0, draft.completedTallies + parseInt(btn.dataset.tallyStep, 10));
        syncStdCompletion(prevTallies, draft.standardPallets);
        renderItemBody();
      });
    }

    const toggleCases = popoverEl.querySelector('#toggleCases');
    if (toggleCases) {
      toggleCases.addEventListener('change', () => {
        draft.useCaseCounts = toggleCases.checked;
        if (draft.useCaseCounts && draft.caseCounts.length === 0) {
          draft.caseCounts = [{ cases: 24, done: false }];
        }
        renderItemBody();
      });
    }

    for (const chk of popoverEl.querySelectorAll('[data-toggle-case-done]')) {
      chk.addEventListener('click', () => {
        const idx = parseInt(chk.dataset.toggleCaseDone, 10);
        if (draft.caseCounts[idx]) {
          draft.caseCounts[idx].done = !draft.caseCounts[idx].done;
          renderItemBody();
        }
      });
    }

    for (const ci of popoverEl.querySelectorAll('[data-case-idx]')) {
      ci.addEventListener('input', () => {
        const idx = parseInt(ci.dataset.caseIdx, 10);
        const v = parseInt(ci.value, 10);
        if (Number.isFinite(v) && v > 0 && draft.caseCounts[idx]) {
          draft.caseCounts[idx].cases = v;
        }
      });
    }

    for (const rm of popoverEl.querySelectorAll('[data-remove-case]')) {
      rm.addEventListener('click', () => {
        const idx = parseInt(rm.dataset.removeCase, 10);
        draft.caseCounts.splice(idx, 1);
        if (draft.caseCounts.length === 0) {
          draft.useCaseCounts = false;
        }
        renderItemBody();
      });
    }

    const addCaseBtn = popoverEl.querySelector('[data-add-case]');
    if (addCaseBtn) {
      addCaseBtn.addEventListener('click', () => {
        const last = draft.caseCounts[draft.caseCounts.length - 1]?.cases || 24;
        draft.caseCounts.push({ cases: last, done: false });
        renderItemBody();
        const inputs = popoverEl.querySelectorAll('[data-case-idx]');
        const newest = inputs[inputs.length - 1];
        if (newest) {
          newest.focus();
          newest.select();
        }
      });
    }

    const compBtn = popoverEl.querySelector('[data-toggle-completed]');
    if (compBtn) {
      compBtn.addEventListener('click', () => {
        draft.completed = !draft.completed;
        renderItemBody();
      });
    }

    const aheadInput = popoverEl.querySelector('#aheadTalliesInput');
    if (aheadInput) {
      aheadInput.addEventListener('input', () => {
        const v = parseInt(aheadInput.value, 10);
        if (Number.isFinite(v) && v >= 0) draft.aheadTallies = v;
      });
    }
    for (const btn of popoverEl.querySelectorAll('[data-ahead-step]')) {
      btn.addEventListener('click', () => {
        draft.aheadTallies = Math.max(0, draft.aheadTallies + parseInt(btn.dataset.aheadStep, 10));
        renderItemBody();
      });
    }

    popoverEl.querySelector('[data-delete-item]').addEventListener('click', () => {
      const removedName = item.name || 'item';
      closePopover();
      mutate(() => {
        state.items[catId] = state.items[catId].filter((i) => i.id !== itemId);
      }, `Deleted "${removedName}"`);
    });

    const saveAndClose = () => {
      // Sync any currently typed values before saving
      draft.name = nameInput.value.trim() || item.name || 'Untitled';
      const caseInputs = popoverEl.querySelectorAll('[data-case-idx]');
      if (draft.useCaseCounts && caseInputs.length > 0) {
        draft.caseCounts = Array.from(caseInputs)
          .map((el, idx) => {
            const c = parseInt(el.value, 10);
            return Number.isFinite(c) && c > 0
              ? { cases: c, done: Boolean(draft.caseCounts[idx]?.done) }
              : null;
          })
          .filter(Boolean);
        if (draft.caseCounts.length === 0) {
          draft.useCaseCounts = false;
        }
      }
      if (!draft.orderSlot) {
        draft.useStandardPallets = false;
        draft.useCaseCounts = false;
        draft.completed = false;
      } else if (draft.useStandardPallets) {
        draft.completed = draft.completedTallies >= draft.standardPallets;
      }

      const normalized = normalizeItem(draft, catId, isPfg);
      mutate(() => {
        const list = state.items[catId];
        const idx = list.findIndex((i) => i.id === itemId);
        if (idx !== -1) list[idx] = normalized;
      });
      closePopover();
    };

    popoverEl.querySelector('[data-save-item]').addEventListener('click', saveAndClose);
    popoverEl.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePopover();
      } else if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
        e.preventDefault();
        saveAndClose();
      }
    };
  };

  renderItemBody();
  positionPopover(anchorEl);
}

// ---------- Category Popover (Create / Edit / Delete) ----------
function openCategoryPopover(catId, anchorEl, defaultCol = 'left') {
  closeDropdowns();
  const existing = catId ? getCategory(catId) : null;
  const isNew = !existing;
  openPopoverCtx = { type: 'category', catId, anchorEl };

  const draft = existing
    ? { ...existing }
    : {
        id: uid('cat'),
        title: '',
        column: defaultCol,
        isPfg: false,
        shipDate: '',
      };

  const renderCategoryBody = () => {
    popoverEl.innerHTML = `
      <div class="pop-header">
        <div>
          <h3 class="pop-title">${isNew ? 'New Category' : `Edit ${escapeHtml(existing.title)}`}</h3>
          <div class="pop-subtitle">${isNew ? 'Add a new section to the board' : 'Rename, move column, or change customer type'}</div>
        </div>
        <button type="button" class="pop-close" data-close aria-label="Close">&times;</button>
      </div>

      <div class="pop-section">
        <label class="pop-label" for="catTitleInput">Category Name</label>
        <input id="catTitleInput" type="text" class="pop-input" value="${escapeAttr(draft.title)}" placeholder="e.g. Pastries, Wholesale, PFG…" autocomplete="off" />
      </div>

      <div class="pop-section">
        <span class="pop-label">Column Placement</span>
        <div class="segment-group two-col">
          <button type="button" class="seg-btn ${draft.column === 'left' ? 'active-none' : ''}" data-cat-col="left">
            <span>Left Column</span>
            <small>← Left side</small>
          </button>
          <button type="button" class="seg-btn ${draft.column === 'right' ? 'active-none' : ''}" data-cat-col="right">
            <span>Right Column</span>
            <small>Right side →</small>
          </button>
        </div>
      </div>

      <div class="pop-section">
        <div class="toggle-card ${draft.isPfg ? 'is-on' : ''}">
          <label class="toggle-row">
            <div>
              <div class="toggle-row-title">
                <span class="swatch swatch-blue"></span>
                <span>Separate Customer + Ship Date</span>
              </div>
              <div class="toggle-row-sub">Like PFG: blue color coding &amp; own ship date</div>
            </div>
            <input type="checkbox" class="switch" id="toggleCatPfg" ${draft.isPfg ? 'checked' : ''} />
          </label>
          ${
            draft.isPfg
              ? `
            <div class="toggle-body">
              <div>
                <label class="pop-label" for="catShipDateInput">Shipping Date</label>
                <input id="catShipDateInput" type="text" class="pop-input center ink-blue" value="${escapeAttr(draft.shipDate)}" placeholder="e.g. 12-8" autocomplete="off" />
              </div>
            </div>
          `
              : ''
          }
        </div>
      </div>

      <div class="pop-footer">
        ${
          !isNew && state.categories.length > 1
            ? '<button type="button" class="btn-danger-ghost" data-delete-cat>Delete category</button>'
            : '<span></span>'
        }
        <button type="button" class="btn-primary" data-save-cat>${isNew ? 'Create' : 'Save'}</button>
      </div>
    `;

    popoverEl.querySelector('[data-close]').addEventListener('click', closePopover);

    const titleInput = popoverEl.querySelector('#catTitleInput');
    titleInput.addEventListener('input', () => {
      draft.title = titleInput.value;
    });

    for (const btn of popoverEl.querySelectorAll('[data-cat-col]')) {
      btn.addEventListener('click', () => {
        draft.column = btn.dataset.catCol === 'right' ? 'right' : 'left';
        renderCategoryBody();
      });
    }

    const pfgToggle = popoverEl.querySelector('#toggleCatPfg');
    pfgToggle.addEventListener('change', () => {
      draft.isPfg = pfgToggle.checked;
      renderCategoryBody();
    });

    const dateInput = popoverEl.querySelector('#catShipDateInput');
    if (dateInput) {
      dateInput.addEventListener('input', () => {
        draft.shipDate = dateInput.value;
      });
    }

    const delBtn = popoverEl.querySelector('[data-delete-cat]');
    if (delBtn) {
      delBtn.addEventListener('click', () => {
        const removedTitle = existing.title;
        closePopover();
        mutate(() => {
          state.categories = state.categories.filter((c) => c.id !== existing.id);
          delete state.items[existing.id];
        }, `Deleted "${removedTitle}" category`);
      });
    }

    const saveCat = () => {
      const nextTitle = titleInput.value.trim();
      if (!nextTitle) {
        titleInput.focus();
        return;
      }
      draft.title = nextTitle;
      if (dateInput) draft.shipDate = dateInput.value.trim();

      if (isNew) {
        const created = normalizeCategory(draft);
        mutate(() => {
          state.categories.push(created);
          state.items[created.id] = [];
        }, `Added "${created.title}" category`);
      } else {
        mutate(() => {
          const target = getCategory(existing.id);
          if (!target) return;
          const wasPfg = target.isPfg;
          target.title = draft.title;
          target.column = draft.column;
          target.isPfg = draft.isPfg;
          target.shipDate = draft.shipDate;
          if (target.id === 'pfg') {
            state.orders.pfg.shipDate = draft.shipDate;
          }
          if (wasPfg !== draft.isPfg) {
            state.items[target.id] = (state.items[target.id] || []).map((item) =>
              normalizeItem(item, target.id, draft.isPfg)
            );
          }
        });
      }
      closePopover();
    };

    popoverEl.querySelector('[data-save-cat]').addEventListener('click', saveCat);
    popoverEl.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePopover();
      } else if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
        e.preventDefault();
        saveCat();
      }
    };
  };

  renderCategoryBody();
  positionPopover(anchorEl);
  const input = popoverEl.querySelector('#catTitleInput');
  input.focus();
  input.select();
}

// ---------- Category Reordering & Cross-Column Drag-and-Drop ----------
function moveCategoryToColumn(catId, targetCol) {
  const cat = getCategory(catId);
  if (!cat || cat.column === targetCol) return;
  mutate(() => {
    const idx = state.categories.findIndex((c) => c.id === catId);
    if (idx === -1) return;
    const [moved] = state.categories.splice(idx, 1);
    moved.column = targetCol;
    state.categories.push(moved);
  }, `Moved "${cat.title}" to ${targetCol} column`);
}

function nudgeCategoryInColumn(catId, delta) {
  const cat = getCategory(catId);
  if (!cat) return;
  const sameCol = state.categories.filter((c) => c.column === cat.column);
  const pos = sameCol.findIndex((c) => c.id === catId);
  const nextPos = pos + delta;
  if (nextPos < 0 || nextPos >= sameCol.length) return;
  mutate(() => {
    const reorderedCol = [...sameCol];
    const [moved] = reorderedCol.splice(pos, 1);
    reorderedCol.splice(nextPos, 0, moved);
    const otherCol = state.categories.filter((c) => c.column !== cat.column);
    state.categories = cat.column === 'left' ? [...reorderedCol, ...otherCol] : [...otherCol, ...reorderedCol];
  });
}

function startCategoryDrag(e, catId, sectionEl) {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  e.preventDefault();
  closePopover();
  closeDropdowns();

  const leftZone = leftColEl.querySelector('.category-dropzone');
  const rightZone = rightColEl.querySelector('.category-dropzone');
  if (!leftZone || !rightZone) return;

  const rect = sectionEl.getBoundingClientRect();
  const offsetX = e.clientX - rect.left;
  const offsetY = e.clientY - rect.top;

  const initialOrderKey = state.categories.map((c) => `${c.column}:${c.id}`).join('|');

  const ghost = sectionEl.cloneNode(true);
  ghost.classList.add('cat-drag-ghost');
  ghost.style.width = `${rect.width}px`;
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  document.body.appendChild(ghost);

  sectionEl.classList.add('is-cat-placeholder');
  document.body.classList.add('is-reordering');
  isDraggingNow = true;

  const animateCards = (mutateDom) => {
    const cards = Array.from(document.querySelectorAll('.category-section')).filter((el) => el !== sectionEl);
    const before = new Map(cards.map((el) => [el, el.getBoundingClientRect()]));
    mutateDom();
    for (const el of cards) {
      const prev = before.get(el);
      const next = el.getBoundingClientRect();
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        el.style.transition = 'none';
        el.style.transform = `translate(${dx}px, ${dy}px)`;
        el.getBoundingClientRect();
        el.style.transition = 'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)';
        el.style.transform = '';
      }
    }
  };

  const onMove = (ev) => {
    ghost.style.left = `${ev.clientX - offsetX}px`;
    ghost.style.top = `${ev.clientY - offsetY}px`;

    const leftRect = leftZone.getBoundingClientRect();
    const rightRect = rightZone.getBoundingClientRect();
    const isSingleCol = Math.abs(leftRect.left - rightRect.left) < 40;

    let targetZone = sectionEl.parentElement;
    if (isSingleCol) {
      const splitY = (leftRect.bottom + rightRect.top) / 2;
      targetZone = ev.clientY <= splitY ? leftZone : rightZone;
    } else {
      const splitX = (leftRect.right + rightRect.left) / 2;
      targetZone = ev.clientX <= splitX ? leftZone : rightZone;
    }

    const siblings = Array.from(targetZone.children).filter((el) => el !== sectionEl);
    let insertBeforeEl = null;
    for (const sib of siblings) {
      const sRect = sib.getBoundingClientRect();
      if (ev.clientY < sRect.top + sRect.height / 2) {
        insertBeforeEl = sib;
        break;
      }
    }

    const alreadyInPlace =
      sectionEl.parentElement === targetZone && sectionEl.nextElementSibling === insertBeforeEl;
    if (!alreadyInPlace) {
      animateCards(() => {
        targetZone.insertBefore(sectionEl, insertBeforeEl);
      });
    }
  };

  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);

    const newLeftIds = Array.from(leftZone.querySelectorAll('.category-section')).map((el) => el.dataset.category);
    const newRightIds = Array.from(rightZone.querySelectorAll('.category-section')).map((el) => el.dataset.category);

    sectionEl.classList.remove('is-cat-placeholder');
    for (const el of document.querySelectorAll('.category-section')) {
      el.style.transition = '';
      el.style.transform = '';
    }
    ghost.remove();
    document.body.classList.remove('is-reordering');
    isDraggingNow = false;

    const byId = new Map(state.categories.map((c) => [c.id, c]));
    const nextCategories = [
      ...newLeftIds.map((id) => ({ ...byId.get(id), column: 'left' })),
      ...newRightIds.map((id) => ({ ...byId.get(id), column: 'right' })),
    ];
    const nextOrderKey = nextCategories.map((c) => `${c.column}:${c.id}`).join('|');

    if (nextOrderKey !== initialOrderKey) {
      mutate(() => {
        state.categories = nextCategories;
      });
    } else {
      applyPendingRemoteIfSafe();
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}

// ---------- Pointer Drag-and-Drop Reordering (Within Category Only) ----------
function reorderItem(catId, fromIndex, toIndex) {
  if (fromIndex === toIndex) return;
  mutate(() => {
    const list = state.items[catId];
    const [moved] = list.splice(fromIndex, 1);
    list.splice(toIndex, 0, moved);
  });
}

function startPointerDrag(e, catId, itemId, rowEl) {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  e.preventDefault();
  closePopover();
  closeDropdowns();

  const listEl = rowEl.closest('.item-list');
  const initialRows = Array.from(listEl.querySelectorAll('.item-row'));
  const fromIndex = initialRows.indexOf(rowEl);
  if (fromIndex === -1 || initialRows.length < 2) return;

  const rect = rowEl.getBoundingClientRect();
  const listRect = listEl.getBoundingClientRect();
  const offsetY = e.clientY - rect.top;

  const ghost = rowEl.cloneNode(true);
  ghost.classList.add('drag-ghost');
  ghost.style.width = `${rect.width}px`;
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  document.body.appendChild(ghost);

  rowEl.classList.add('is-placeholder');
  document.body.classList.add('is-reordering');
  isDraggingNow = true;

  const animateShift = (mutateDom) => {
    const siblings = Array.from(listEl.children).filter((el) => el !== rowEl);
    const beforeTops = new Map(siblings.map((el) => [el, el.getBoundingClientRect().top]));
    mutateDom();
    for (const el of siblings) {
      const prevTop = beforeTops.get(el);
      const nextTop = el.getBoundingClientRect().top;
      const deltaY = prevTop - nextTop;
      if (Math.abs(deltaY) > 0.5) {
        el.style.transition = 'none';
        el.style.transform = `translateY(${deltaY}px)`;
        // Force layout then animate to 0
        el.getBoundingClientRect();
        el.style.transition = 'transform 140ms cubic-bezier(0.2, 0.8, 0.2, 1)';
        el.style.transform = '';
      }
    }
  };

  const onMove = (ev) => {
    const minTop = listRect.top - 12;
    const maxTop = listRect.bottom - rect.height + 12;
    const clampedTop = Math.max(minTop, Math.min(maxTop, ev.clientY - offsetY));
    ghost.style.top = `${clampedTop}px`;

    const ghostMidY = clampedTop + rect.height / 2;

    // Live-shift placeholder up or down as the dragged card crosses sibling midpoints
    let prev = rowEl.previousElementSibling;
    while (prev) {
      const pRect = prev.getBoundingClientRect();
      if (ghostMidY < pRect.top + pRect.height / 2) {
        const targetPrev = prev;
        animateShift(() => listEl.insertBefore(rowEl, targetPrev));
        prev = rowEl.previousElementSibling;
      } else {
        break;
      }
    }

    let next = rowEl.nextElementSibling;
    while (next) {
      const nRect = next.getBoundingClientRect();
      if (ghostMidY > nRect.top + nRect.height / 2) {
        const targetNext = next;
        animateShift(() => listEl.insertBefore(rowEl, targetNext.nextElementSibling));
        next = rowEl.nextElementSibling;
      } else {
        break;
      }
    }
  };

  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);

    const finalIndex = Array.from(listEl.children).indexOf(rowEl);
    rowEl.classList.remove('is-placeholder');
    for (const el of listEl.children) {
      el.style.transition = '';
      el.style.transform = '';
    }
    ghost.remove();
    document.body.classList.remove('is-reordering');
    isDraggingNow = false;

    if (finalIndex !== -1 && finalIndex !== fromIndex) {
      reorderItem(catId, fromIndex, finalIndex);
    } else {
      applyPendingRemoteIfSafe();
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}

// ---------- Header Inputs & Topbar Controls ----------
function bindHeaderInput(inputEl, orderKey, fieldKey) {
  let before = '';
  inputEl.addEventListener('focus', () => {
    before = state.orders[orderKey][fieldKey];
  });
  inputEl.addEventListener('change', () => {
    const val = inputEl.value.trim();
    if (val !== before) {
      mutate(() => {
        state.orders[orderKey][fieldKey] = val;
      });
    }
  });
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') inputEl.blur();
  });
}

bindHeaderInput(order1ShipInput, 'order1', 'shipDate');
bindHeaderInput(order1PoInput, 'order1', 'poNumber');
bindHeaderInput(order2ShipInput, 'order2', 'shipDate');
bindHeaderInput(order2PoInput, 'order2', 'poNumber');

{
  let beforePfg = '';
  pfgShipInput.addEventListener('focus', () => {
    beforePfg = pfgShipInput.value;
  });
  pfgShipInput.addEventListener('change', () => {
    const val = pfgShipInput.value.trim();
    if (val !== beforePfg) {
      mutate(() => {
        state.orders.pfg.shipDate = val;
        const pfgCat = state.categories.find((c) => c.isPfg);
        if (pfgCat) pfgCat.shipDate = val;
      });
    }
  });
  pfgShipInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') pfgShipInput.blur();
  });
}

filterPillsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.pill');
  if (!btn) return;
  activeFilter = btn.dataset.filter;
  render();
});

for (const btn of document.querySelectorAll('[data-filter-btn]')) {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const slot = btn.dataset.filterBtn;
    activeFilter = activeFilter === slot ? 'all' : slot;
    render();
  });
}

for (const chip of document.querySelectorAll('[data-order-filter]')) {
  chip.addEventListener('click', (e) => {
    if (e.target.closest('input, button')) return;
    const slot = chip.dataset.orderFilter;
    activeFilter = activeFilter === slot ? 'all' : slot;
    render();
  });
}

// ---------- Safe Per-Order Clear Popover ----------
function openClearOrderPopover(slot, anchorEl) {
  openPopoverCtx = { type: 'clear-order', slot, anchorEl };

  const pfgCat = state.categories.find((c) => c.isPfg);
  const orderTitle =
    slot === 'order1'
      ? `WED (${state.orders.order1.shipDate || 'Order 1'}${state.orders.order1.poNumber ? ' · PO ' + state.orders.order1.poNumber : ''})`
      : slot === 'order2'
        ? `THURS (${state.orders.order2.shipDate || 'Order 2'}${state.orders.order2.poNumber ? ' · PO ' + state.orders.order2.poNumber : ''})`
        : `${pfgCat?.title || 'PFG'}${pfgCat?.shipDate || state.orders.pfg.shipDate ? ' (' + (pfgCat?.shipDate || state.orders.pfg.shipDate) + ')' : ''}`;

  let matchingItems = 0;
  let aheadCount = 0;
  for (const cat of state.categories) {
    for (const item of state.items[cat.id] || []) {
      if (item.orderSlot === slot) {
        matchingItems += 1;
        if (item.aheadTallies > 0) aheadCount += 1;
      }
    }
  }

  popoverEl.innerHTML = `
    <div class="pop-header">
      <div>
        <h3 class="pop-title">Clear ${escapeHtml(orderTitle)}?</h3>
        <div class="pop-subtitle">${matchingItems} item${matchingItems === 1 ? '' : 's'} currently in this order</div>
      </div>
      <button type="button" class="pop-close" data-close aria-label="Close">&times;</button>
    </div>

    <div class="pop-section">
      <div class="inline-hint" style="margin-top:0; line-height:1.45;">
        Clears pallet counts (standard &amp; case-count), tally marks, and checkmarks so you can enter next week's numbers.<br/>
        <strong>Product names and freezer cases stay untouched.</strong>
      </div>
    </div>

    <div class="pop-section">
      ${
        aheadCount > 0
          ? `<label class="clear-opt-row">
              <input type="checkbox" id="clearAheadChk" />
              <span>Also clear working-ahead pallets (${aheadCount} item${aheadCount === 1 ? '' : 's'})</span>
            </label>`
          : ''
      }
      <label class="clear-opt-row">
        <input type="checkbox" id="clearHeaderChk" />
        <span>Also clear ${slot === 'pfg' ? 'Ship date' : 'Ship date &amp; PO #'}</span>
      </label>
    </div>

    <div class="pop-footer">
      <button type="button" class="btn-secondary" data-close>Cancel</button>
      <button type="button" class="btn-danger-solid" data-confirm-clear ${matchingItems === 0 ? 'disabled' : ''}>Clear pallets</button>
    </div>
  `;

  for (const closeBtn of popoverEl.querySelectorAll('[data-close]')) {
    closeBtn.addEventListener('click', closePopover);
  }

  const confirmBtn = popoverEl.querySelector('[data-confirm-clear]');
  confirmBtn.addEventListener('click', () => {
    const clearAhead = Boolean(popoverEl.querySelector('#clearAheadChk')?.checked);
    const clearHeader = Boolean(popoverEl.querySelector('#clearHeaderChk')?.checked);
    closePopover();

    mutate(() => {
      for (const cat of state.categories) {
        for (const item of state.items[cat.id] || []) {
          if (item.orderSlot === slot) {
            item.orderSlot = null;
            item.useStandardPallets = false;
            item.standardPallets = 1;
            item.useCaseCounts = false;
            item.caseCounts = [];
            item.completedTallies = 0;
            item.completed = false;
            if (clearAhead) item.aheadTallies = 0;
          }
        }
      }
      if (clearHeader) {
        if (slot === 'order1' || slot === 'order2') {
          state.orders[slot].shipDate = '';
          state.orders[slot].poNumber = '';
        } else if (slot === 'pfg') {
          state.orders.pfg.shipDate = '';
          for (const cat of state.categories) {
            if (cat.isPfg) cat.shipDate = '';
          }
        }
      }
    }, `Cleared ${matchingItems} item${matchingItems === 1 ? '' : 's'} from ${orderTitle}`);
  });

  popoverEl.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePopover();
    }
  };

  positionPopover(anchorEl);
}

for (const clearBtn of document.querySelectorAll('[data-clear-order]')) {
  clearBtn.addEventListener('click', () => {
    openClearOrderPopover(clearBtn.dataset.clearOrder, clearBtn);
  });
}

function applyTheme(themeName) {
  if (!VALID_THEMES.includes(themeName)) return;
  activeTheme = themeName;
  document.documentElement.setAttribute('data-theme', themeName);
  if (themeColorMeta && THEME_META_COLORS[themeName]) {
    themeColorMeta.setAttribute('content', THEME_META_COLORS[themeName]);
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, themeName);
  } catch {}
  for (const chip of themeSwitcherEl.querySelectorAll('.theme-chip')) {
    chip.classList.toggle('active', chip.dataset.themeChoice === themeName);
  }
}

themeSwitcherEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.theme-chip');
  if (!btn) return;
  applyTheme(btn.dataset.themeChoice);
});

applyTheme(activeTheme);

function closeDropdowns() {}

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
    if (document.activeElement?.tagName === 'INPUT') return;
    e.preventDefault();
    undo();
  } else if (e.key === 'Escape') {
    if (!popoverEl.hidden) closePopover();
  }
});

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/'/g, '&#39;');
}

// ---------- PWA Service Worker & Install Prompt ----------
let deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (installAppBtn) installAppBtn.hidden = false;
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if (installAppBtn) installAppBtn.hidden = true;
  showToast('Order Board installed!', false);
});

if (installAppBtn) {
  installAppBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    if (choice.outcome === 'accepted') {
      installAppBtn.hidden = true;
    }
  });
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  });
}

// ---------- Live Sync Popover & Initialization ----------
function updateSyncPill(info) {
  if (!syncPillBtn || !syncLabelEl) return;
  syncPillBtn.classList.remove('is-live', 'is-connecting', 'is-offline', 'is-permission', 'is-error');
  if (info.status === 'live') {
    syncPillBtn.classList.add('is-live');
    syncLabelEl.textContent = 'Live';
  } else if (info.status === 'connecting') {
    syncPillBtn.classList.add('is-connecting');
    syncLabelEl.textContent = 'Syncing…';
  } else if (info.status === 'offline') {
    syncPillBtn.classList.add('is-offline');
    syncLabelEl.textContent = 'Offline';
  } else if (info.status === 'permission') {
    syncPillBtn.classList.add('is-permission');
    syncLabelEl.textContent = 'Setup Sync';
  } else if (info.status === 'error') {
    syncPillBtn.classList.add('is-error');
    syncLabelEl.textContent = 'Sync Error';
  } else {
    syncLabelEl.textContent = 'Local';
  }
  syncPillBtn.title = `${info.message} — click for sync settings`;
}

function openSyncPopover(anchorEl) {
  openPopoverCtx = { type: 'sync', anchorEl };

  const cfg = syncManager.config;
  const st = syncManager.status;
  const shareUrl = syncManager.buildShareLink();
  const ruleSnippet = `"order_boards": {\n  "$boardId": {\n    ".read": true,\n    ".write": true\n  }\n}`;

  popoverEl.innerHTML = `
    <div class="pop-header">
      <div>
        <h3 class="pop-title">Live Multi-Device Sync</h3>
        <div class="pop-subtitle">${escapeHtml(syncManager.statusMessage)}</div>
      </div>
      <button type="button" class="pop-close" data-close aria-label="Close">&times;</button>
    </div>

    ${
      st === 'permission'
        ? `
      <div class="pop-section">
        <div class="sync-alert">
          <strong>One-time Firebase rule needed:</strong><br/>
          Open your Firebase Realtime Database Rules for <code>scrabble-scorekeeper-9949c</code> and add this right next to <code>"scrabble_rooms"</code>, then click <strong>Publish</strong> and <strong>Connect</strong>:
          <div class="rule-code-box">${escapeHtml(ruleSnippet)}</div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn-secondary" data-copy-rule>Copy rule</button>
            <a class="btn-secondary" style="text-decoration:none; display:inline-flex; align-items:center;" href="https://console.firebase.google.com/project/scrabble-scorekeeper-9949c/database/scrabble-scorekeeper-9949c-default-rtdb/rules" target="_blank" rel="noopener">Open Firebase Rules ↗</a>
          </div>
        </div>
      </div>
    `
        : ''
    }

    <div class="pop-section">
      <div class="toggle-card ${cfg.enabled ? 'is-on' : ''}">
        <label class="toggle-row">
          <div>
            <div class="toggle-row-title">Enable Live Sync</div>
            <div class="toggle-row-sub">Every device on the same board syncs automatically</div>
          </div>
          <input type="checkbox" class="switch" id="syncEnabledSwitch" ${cfg.enabled ? 'checked' : ''} />
        </label>
      </div>
    </div>

    <div class="pop-section">
      <label class="pop-label" for="syncBoardIdInput">Shared Board ID</label>
      <input id="syncBoardIdInput" type="text" class="pop-input" value="${escapeAttr(cfg.boardId)}" placeholder="${DEFAULT_BOARD_ID}" autocomplete="off" />
    </div>

    <div class="pop-section">
      <label class="pop-label" for="syncDbUrlInput">Firebase Realtime Database URL</label>
      <input id="syncDbUrlInput" type="url" class="pop-input" value="${escapeAttr(cfg.dbUrl)}" placeholder="${DEFAULT_FIREBASE_URL}" autocomplete="off" />
    </div>

    ${
      shareUrl
        ? `
      <div class="pop-section">
        <span class="pop-label">Coworker / Phone Link</span>
        <div class="stepper-row">
          <input type="text" class="pop-input" id="syncShareInput" value="${escapeAttr(shareUrl)}" readonly />
          <button type="button" class="btn-secondary" data-copy-share>Copy</button>
        </div>
      </div>
    `
        : ''
    }

    <div class="pop-footer">
      <button type="button" class="btn-secondary" data-sync-now>Sync now</button>
      <button type="button" class="btn-primary" data-save-sync>Save &amp; Connect</button>
    </div>
  `;

  popoverEl.querySelector('[data-close]').addEventListener('click', closePopover);

  const copyRuleBtn = popoverEl.querySelector('[data-copy-rule]');
  if (copyRuleBtn) {
    copyRuleBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(ruleSnippet);
        copyRuleBtn.textContent = 'Copied ✓';
      } catch {}
    });
  }

  const copyShareBtn = popoverEl.querySelector('[data-copy-share]');
  if (copyShareBtn) {
    copyShareBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(shareUrl);
        copyShareBtn.textContent = 'Copied ✓';
      } catch {}
    });
  }

  popoverEl.querySelector('[data-sync-now]').addEventListener('click', async () => {
    closePopover();
    const res = await syncManager.connect();
    if (res?.ok) showToast('Synced with live board', false);
  });

  popoverEl.querySelector('[data-save-sync]').addEventListener('click', async () => {
    const enabled = popoverEl.querySelector('#syncEnabledSwitch').checked;
    const boardId = popoverEl.querySelector('#syncBoardIdInput').value;
    const dbUrl = popoverEl.querySelector('#syncDbUrlInput').value;
    closePopover();
    const res = await syncManager.configure({ dbUrl, boardId, enabled });
    if (res?.ok && enabled) {
      showToast('Live sync connected!', false);
    }
  });

  popoverEl.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePopover();
    }
  };

  positionPopover(anchorEl);
}

if (syncPillBtn) {
  syncPillBtn.addEventListener('click', () => openSyncPopover(syncPillBtn));
}

document.addEventListener('focusout', () => {
  setTimeout(applyPendingRemoteIfSafe, 120);
});

// ---------- Read-Only / Edit Lock Popover ----------
function openLockPopover(anchorEl) {
  openPopoverCtx = { type: 'lock', anchorEl };
  const currentPin = state.editPin || DEFAULT_EDIT_PIN;

  if (!isEditUnlocked) {
    popoverEl.innerHTML = `
      <div class="pop-header">
        <div>
          <h3 class="pop-title">Unlock Editing</h3>
          <div class="pop-subtitle">Board is read-only on this device</div>
        </div>
        <button type="button" class="pop-close" data-close aria-label="Close">&times;</button>
      </div>

      <div class="pop-section">
        <label class="pop-label" for="unlockPinInput">Enter Edit PIN</label>
        <input id="unlockPinInput" type="password" inputmode="numeric" class="pop-input center" placeholder="PIN" autocomplete="off" />
        <div class="inline-hint" id="pinErrorMsg" style="color:var(--danger); display:none; margin-top:6px;">Incorrect PIN</div>
        <div class="inline-hint" style="margin-top:6px;">Stays unlocked on this device once entered.</div>
      </div>

      <div class="pop-footer">
        <button type="button" class="btn-secondary" data-close>Cancel</button>
        <button type="button" class="btn-primary" data-unlock-submit>Unlock</button>
      </div>
    `;

    for (const c of popoverEl.querySelectorAll('[data-close]')) {
      c.addEventListener('click', closePopover);
    }

    const input = popoverEl.querySelector('#unlockPinInput');
    const errEl = popoverEl.querySelector('#pinErrorMsg');

    const tryUnlock = () => {
      if (input.value.trim() === currentPin) {
        closePopover();
        setEditUnlocked(true);
        showToast('Editing unlocked on this device', false);
      } else {
        errEl.style.display = 'block';
        input.select();
        input.focus();
      }
    };

    popoverEl.querySelector('[data-unlock-submit]').addEventListener('click', tryUnlock);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        tryUnlock();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closePopover();
      } else {
        errEl.style.display = 'none';
      }
    });

    positionPopover(anchorEl);
    input.focus();
    return;
  }

  // Already unlocked: allow locking back to read-only OR changing the PIN
  popoverEl.innerHTML = `
    <div class="pop-header">
      <div>
        <h3 class="pop-title">Editing Unlocked</h3>
        <div class="pop-subtitle">This device can edit the shared board</div>
      </div>
      <button type="button" class="pop-close" data-close aria-label="Close">&times;</button>
    </div>

    <div class="pop-section">
      <label class="pop-label" for="changePinInput">Edit PIN (synced across devices)</label>
      <div class="stepper-row">
        <input id="changePinInput" type="text" inputmode="numeric" class="pop-input center" value="${escapeAttr(currentPin)}" placeholder="e.g. 5313" autocomplete="off" />
        <button type="button" class="btn-secondary" data-save-pin>Update</button>
      </div>
    </div>

    <div class="pop-footer">
      <button type="button" class="btn-secondary" data-lock-now>Lock (View only)</button>
      <button type="button" class="btn-primary" data-close>Done</button>
    </div>
  `;

  for (const c of popoverEl.querySelectorAll('[data-close]')) {
    c.addEventListener('click', closePopover);
  }

  popoverEl.querySelector('[data-lock-now]').addEventListener('click', () => {
    setEditUnlocked(false);
    showToast('Switched to view-only mode', false);
  });

  const pinInput = popoverEl.querySelector('#changePinInput');
  const savePin = () => {
    const nextPin = pinInput.value.trim();
    if (!nextPin) {
      pinInput.focus();
      return;
    }
    mutate(() => {
      state.editPin = nextPin;
    });
    closePopover();
    showToast('Updated edit PIN', false);
  };

  popoverEl.querySelector('[data-save-pin]').addEventListener('click', savePin);
  pinInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      savePin();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePopover();
    }
  });

  positionPopover(anchorEl);
}

if (lockPillBtn) {
  lockPillBtn.addEventListener('click', () => openLockPopover(lockPillBtn));
}

applyEditLockUI();

// Initialize Sync Manager
syncManager = new BoardSyncManager({
  getLocalSharedState: () => {
    if (!isEditUnlocked) return null;
    return {
      version: 2,
      editPin: state.editPin || DEFAULT_EDIT_PIN,
      categories: state.categories,
      orders: state.orders,
      items: state.items,
    };
  },
  onRemoteState: (remoteData) => {
    if (!canApplyRemoteNow()) {
      pendingRemoteState = remoteData;
      return;
    }
    state = normalizeState(remoteData);
    saveState(state);
    render();
  },
  onStatusChange: (info) => {
    updateSyncPill(info);
  },
});

syncManager.applyParamsFromUrl();
syncManager.connect();

// ---------- Initial Render ----------
render();
