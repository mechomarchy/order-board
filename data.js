// Initial board state seeded directly from the 12/4 whiteboard photo
export const STORAGE_KEY = 'bakery-order-board:v1';
export const DEFAULT_EDIT_PIN = '5313';

export const DEFAULT_CATEGORIES = [
  { id: 'breads', title: 'Breads', column: 'left', isPfg: false, shipDate: '' },
  { id: 'cakes', title: 'Cakes', column: 'left', isPfg: false, shipDate: '' },
  { id: 'pfg', title: 'PFG', column: 'left', isPfg: true, shipDate: '12-8' },
  { id: 'buns', title: 'Buns', column: 'right', isPfg: false, shipDate: '' },
  { id: 'rolls', title: 'Rolls', column: 'right', isPfg: false, shipDate: '' },
];

export function normalizeCategory(raw) {
  return {
    id: String(raw.id || `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`),
    title: String(raw.title ?? 'New Category'),
    column: raw.column === 'right' ? 'right' : 'left',
    isPfg: Boolean(raw.isPfg),
    shipDate: String(raw.shipDate ?? ''),
  };
}

export function createDefaultState() {
  return {
    version: 2,
    editPin: DEFAULT_EDIT_PIN,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    orders: {
      order1: {
        label: 'Order 1',
        shipDate: '12/9',
        poNumber: '5313',
        color: 'orange',
      },
      order2: {
        label: 'Order 2',
        shipDate: '12/10',
        poNumber: '4093',
        color: 'green',
      },
      pfg: {
        label: 'PFG',
        shipDate: '12-8',
        poNumber: '',
        color: 'blue',
      },
    },
    items: {
      breads: [
        {
          id: 'breads-mult',
          name: 'Mult',
          freezerCases: 9,
          freezerPartial: false,
          orderSlot: 'order2',
          useStandardPallets: true,
          standardPallets: 1,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'breads-foc',
          name: 'Foc ½',
          freezerCases: 1,
          freezerPartial: true,
          orderSlot: 'order2',
          useStandardPallets: true,
          standardPallets: 1,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 1,
          completed: true,
          aheadTallies: 0,
        },
        {
          id: 'breads-sourdo',
          name: 'Sourdo',
          freezerCases: 22,
          freezerPartial: true,
          orderSlot: 'order2',
          useStandardPallets: true,
          standardPallets: 2,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 1,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'breads-pullman',
          name: 'Pullman',
          freezerCases: 4,
          freezerPartial: true,
          orderSlot: 'order2',
          useStandardPallets: false,
          standardPallets: 1,
          useCaseCounts: true,
          caseCounts: [{ cases: 24, done: true }],
          completedTallies: 0,
          completed: true,
          aheadTallies: 0,
        },
        {
          id: 'breads-homestyle',
          name: 'Homestyle',
          freezerCases: 0,
          freezerPartial: false,
          orderSlot: 'order2',
          useStandardPallets: true,
          standardPallets: 2,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 2,
          completed: true,
          aheadTallies: 0,
        },
        {
          id: 'breads-tono',
          name: 'Tono',
          freezerCases: 23,
          freezerPartial: true,
          orderSlot: 'order2',
          useStandardPallets: false,
          standardPallets: 1,
          useCaseCounts: true,
          caseCounts: [
            { cases: 40, done: false },
            { cases: 23, done: false },
          ],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'breads-thickcut',
          name: 'Thick cut',
          freezerCases: 0,
          freezerPartial: false,
          orderSlot: 'order2',
          useStandardPallets: true,
          standardPallets: 1,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 1,
          completed: true,
          aheadTallies: 0,
        },
        {
          id: 'breads-marble',
          name: 'Marble',
          freezerCases: 0,
          freezerPartial: true,
          orderSlot: 'order2',
          useStandardPallets: true,
          standardPallets: 1,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 1,
          completed: true,
          aheadTallies: 0,
        },
        {
          id: 'breads-brioche',
          name: '2# Brioche',
          freezerCases: 0,
          freezerPartial: true,
          orderSlot: 'order2',
          useStandardPallets: true,
          standardPallets: 1,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 1,
          completed: true,
          aheadTallies: 0,
        },
      ],
      buns: [
        {
          id: 'buns-house',
          name: 'House',
          freezerCases: 23,
          freezerPartial: true,
          orderSlot: 'order1',
          useStandardPallets: false,
          standardPallets: 1,
          useCaseCounts: true,
          caseCounts: [
            { cases: 30, done: false },
            { cases: 24, done: false },
          ],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'buns-lincoln',
          name: 'Lincoln',
          freezerCases: 9,
          freezerPartial: true,
          orderSlot: 'order1',
          useStandardPallets: true,
          standardPallets: 15,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 14,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'buns-redcow',
          name: 'Red Cow',
          freezerCases: 8,
          freezerPartial: false,
          orderSlot: 'order1',
          useStandardPallets: true,
          standardPallets: 5,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'buns-willy',
          name: 'Willy',
          freezerCases: 0,
          freezerPartial: true,
          orderSlot: 'order1',
          useStandardPallets: true,
          standardPallets: 3,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'buns-lincslider',
          name: 'Linc. Slider',
          freezerCases: 13,
          freezerPartial: true,
          orderSlot: 'order2',
          useStandardPallets: false,
          standardPallets: 1,
          useCaseCounts: true,
          caseCounts: [{ cases: 30, done: true }],
          completedTallies: 0,
          completed: true,
          aheadTallies: 0,
        },
      ],
      cakes: [
        {
          id: 'cakes-brownie',
          name: 'Brownie',
          freezerCases: 8,
          freezerPartial: false,
          orderSlot: 'order2',
          useStandardPallets: false,
          standardPallets: 1,
          useCaseCounts: true,
          caseCounts: [{ cases: 28, done: true }],
          completedTallies: 0,
          completed: true,
          aheadTallies: 0,
        },
        {
          id: 'cakes-almond',
          name: '6" Almond',
          freezerCases: 10,
          freezerPartial: true,
          orderSlot: 'order2',
          useStandardPallets: false,
          standardPallets: 1,
          useCaseCounts: true,
          caseCounts: [{ cases: 64, done: true }],
          completedTallies: 0,
          completed: true,
          aheadTallies: 0,
        },
        {
          id: 'cakes-chzcake',
          name: 'Chzcake',
          freezerCases: 43,
          freezerPartial: false,
          orderSlot: 'order2',
          useStandardPallets: false,
          standardPallets: 1,
          useCaseCounts: true,
          caseCounts: [{ cases: 45, done: false }],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'cakes-tiramisu',
          name: 'Tiramisu',
          freezerCases: 6,
          freezerPartial: false,
          orderSlot: 'order2',
          useStandardPallets: false,
          standardPallets: 1,
          useCaseCounts: true,
          caseCounts: [{ cases: 32, done: false }],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
      ],
      rolls: [
        {
          id: 'rolls-sub',
          name: 'Sub',
          freezerCases: 3,
          freezerPartial: true,
          orderSlot: 'order1',
          useStandardPallets: true,
          standardPallets: 4,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 2,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'rolls-cuban',
          name: 'Cuban',
          freezerCases: 2,
          freezerPartial: false,
          orderSlot: 'order2',
          useStandardPallets: true,
          standardPallets: 2,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'rolls-whdinner',
          name: 'Wh. Dinner',
          freezerCases: 9,
          freezerPartial: true,
          orderSlot: 'order2',
          useStandardPallets: true,
          standardPallets: 1,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 1,
          completed: true,
          aheadTallies: 0,
        },
        {
          id: 'rolls-parhogi',
          name: 'Par Hogi',
          freezerCases: 2,
          freezerPartial: true,
          orderSlot: null,
          useStandardPallets: false,
          standardPallets: 1,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'rolls-parker',
          name: 'Parker',
          freezerCases: 10,
          freezerPartial: true,
          orderSlot: null,
          useStandardPallets: false,
          standardPallets: 1,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
      ],
      pfg: [
        {
          id: 'pfg-muddy',
          name: 'Muddy',
          freezerCases: 25,
          freezerPartial: false,
          orderSlot: 'pfg',
          useStandardPallets: true,
          standardPallets: 7,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 6,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'pfg-sesame',
          name: 'Sesame',
          freezerCases: 6,
          freezerPartial: true,
          orderSlot: 'pfg',
          useStandardPallets: true,
          standardPallets: 2,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
        {
          id: 'pfg-foc',
          name: 'Foc ½',
          freezerCases: null,
          freezerPartial: false,
          orderSlot: null,
          useStandardPallets: false,
          standardPallets: 1,
          useCaseCounts: false,
          caseCounts: [],
          completedTallies: 0,
          completed: false,
          aheadTallies: 0,
        },
      ],
    },
  };
}

export function normalizeItem(raw, categoryId, isSeparateCustomer = null) {
  const isPfg = isSeparateCustomer !== null ? Boolean(isSeparateCustomer) : categoryId === 'pfg';
  let orderSlot = raw.orderSlot ?? null;
  if (isPfg && orderSlot && orderSlot !== 'pfg') {
    orderSlot = 'pfg';
  }
  if (!isPfg && orderSlot === 'pfg') {
    orderSlot = null;
  }

  const legacyCompleted = Boolean(raw.completed);
  const caseCounts = Array.isArray(raw.caseCounts)
    ? raw.caseCounts
        .map((entry) => {
          if (entry && typeof entry === 'object') {
            const c = parseInt(entry.cases, 10);
            return Number.isFinite(c) && c > 0 ? { cases: c, done: Boolean(entry.done) } : null;
          }
          const c = parseInt(entry, 10);
          return Number.isFinite(c) && c > 0 ? { cases: c, done: legacyCompleted } : null;
        })
        .filter(Boolean)
    : [];

  const useStandardPallets = Boolean(raw.useStandardPallets);
  const standardPallets = Math.max(1, parseInt(raw.standardPallets, 10) || 1);
  let completedTallies = Math.max(0, parseInt(raw.completedTallies, 10) || 0);
  if (useStandardPallets && legacyCompleted && completedTallies === 0 && standardPallets === 1) {
    completedTallies = 1;
  }
  const completed = useStandardPallets ? completedTallies >= standardPallets : legacyCompleted;

  return {
    id: String(raw.id || `${categoryId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    name: String(raw.name ?? 'New Item'),
    freezerCases:
      raw.freezerCases === null || raw.freezerCases === undefined || raw.freezerCases === ''
        ? null
        : Math.max(0, parseInt(raw.freezerCases, 10) || 0),
    freezerPartial: Boolean(raw.freezerPartial),
    orderSlot,
    useStandardPallets,
    standardPallets,
    useCaseCounts: Boolean(raw.useCaseCounts),
    caseCounts,
    completedTallies,
    completed,
    aheadTallies: Math.max(0, parseInt(raw.aheadTallies, 10) || 0),
  };
}

export function normalizeState(parsed) {
  const base = createDefaultState();
  if (!parsed || typeof parsed !== 'object') return base;

  const orders = {
    order1: { ...base.orders.order1, ...(parsed.orders?.order1 || {}) },
    order2: { ...base.orders.order2, ...(parsed.orders?.order2 || {}) },
    pfg: { ...base.orders.pfg, ...(parsed.orders?.pfg || {}) },
  };

  const categories =
    Array.isArray(parsed.categories) && parsed.categories.length > 0
      ? parsed.categories.filter(Boolean).map((c) => normalizeCategory(c))
      : base.categories.map((c) =>
          c.id === 'pfg' ? { ...c, shipDate: orders.pfg.shipDate || c.shipDate } : { ...c }
        );

  const items = {};
  for (const cat of categories) {
    const rawList = parsed.items?.[cat.id];
    const list = Array.isArray(rawList)
      ? rawList.filter(Boolean)
      : rawList === undefined && !Array.isArray(parsed.categories)
        ? base.items[cat.id] || []
        : [];
    items[cat.id] = list.map((item) => normalizeItem(item, cat.id, cat.isPfg));
  }
  const editPin =
    typeof parsed.editPin === 'string' && parsed.editPin.trim()
      ? parsed.editPin.trim()
      : DEFAULT_EDIT_PIN;

  return { version: 2, editPin, categories, orders, items };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    return normalizeState(JSON.parse(raw));
  } catch {
    return createDefaultState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Could not save board state:', err);
  }
}

export function uid(prefix = 'item') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
