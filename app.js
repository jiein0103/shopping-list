/* ==========================================================================
   Firebase 設定（ここをご自身の Firebase プロジェクトの値に差し替えてください）
   Firebase コンソール > プロジェクトの設定 > マイアプリ > SDK の設定と構成
   ※ databaseURL は Realtime Database の URL を設定してください
   ========================================================================== */
const firebaseConfig = {
  apiKey: "AIzaSyAMVIYOiQwmE8xUQdTFiVGXXvWub4etNkg",
  authDomain: "shopping-list-833b7.firebaseapp.com",
  databaseURL: "https://shopping-list-833b7-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "shopping-list-833b7",
  storageBucket: "shopping-list-833b7.firebasestorage.app",
  messagingSenderId: "777711054780",
  appId: "1:777711054780:web:9226c38b1ccee334c045b9",
  measurementId: "G-GTSTDL7D4G"
};

const FIREBASE_APP_CDN = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
const FIREBASE_DB_CDN = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

// ==========================================================================
// 定数・状態管理
// ==========================================================================
const TABS = ['all', 'food', 'daily'];
const TAB_LABELS = {
  all: 'すべて',
  food: '食品',
  daily: '日用品'
};
const CATEGORY_LABELS = {
  food: '食品',
  daily: '日用品'
};
const PRIORITY_ORDER = {
  urgent: 0,
  cheap: 1,
  anytime: 2
};

const STORAGE_KEYS = {
  cache: 'shopping_list_cache_v1',
  localItems: 'shopping_list_local_items_v1',
  history: 'shopping_list_name_history_v1'
};

const MAX_HISTORY_ITEMS = 60;
const UNDO_DURATION_MS = 4500;

const state = {
  items: {}, // { [id]: { name, category, priority, addedBy, checked, createdAt } }
  activeTab: 'all',
  completedOpen: {
    all: false,
    food: false,
    daily: false
  },
  editingId: null,
  lastDeleted: null, // { [id]: itemData }
  snackbarTimer: null,
  feedbackTimer: null,
  pendingConfirmAction: null,
  offline: !navigator.onLine,
  firebaseConnected: null, // null: 接続待機中, true: 接続中, false: 切断
  hasEverConnected: false,
  dbError: null
};

// ==========================================================================
// DOM 要素の取得
// ==========================================================================
const tabButtons = Array.from(document.querySelectorAll('.tab'));
const tabIndicatorEl = document.getElementById('tab-indicator');
const statusBannerEl = document.getElementById('status-banner');
const listAreaEl = document.getElementById('list-area');
const tabTrackEl = document.getElementById('tab-track');

const paneEls = {};
for (const tabName of TABS) {
  const pane = document.querySelector(`.tab-pane[data-pane="${tabName}"]`);
  paneEls[tabName] = {
    pane,
    activeList: pane.querySelector('.active-list'),
    emptyMessage: pane.querySelector('.empty-message'),
    completedSection: pane.querySelector('.completed-section'),
    completedToggle: pane.querySelector('.completed-toggle'),
    completedLabel: pane.querySelector('.completed-label'),
    completedPanel: pane.querySelector('.completed-panel'),
    completedList: pane.querySelector('.completed-list'),
    clearCompletedBtn: pane.querySelector('.clear-completed-btn')
  };
}

const addBtn = document.getElementById('add-btn');
const sheetBackdropEl = document.getElementById('sheet-backdrop');
const sheetTitleEl = document.getElementById('sheet-title');
const sheetCloseBtn = document.getElementById('sheet-close-btn');
const itemFormEl = document.getElementById('item-form');
const itemNameInputEl = document.getElementById('item-name-input');
const historySuggestionsEl = document.getElementById('history-suggestions');
const duplicateHintEl = document.getElementById('duplicate-hint');
const sheetFeedbackEl = document.getElementById('sheet-feedback');
const sheetContinueBtn = document.getElementById('sheet-continue-btn');
const sheetSubmitBtn = document.getElementById('sheet-submit-btn');
const chipGroups = {
  category: document.querySelector('.chip-group[data-group="category"]'),
  priority: document.querySelector('.chip-group[data-group="priority"]'),
  addedBy: document.querySelector('.chip-group[data-group="addedBy"]')
};

const confirmBackdropEl = document.getElementById('confirm-backdrop');
const confirmMessageEl = document.getElementById('confirm-message');
const confirmCancelBtn = document.getElementById('confirm-cancel-btn');
const confirmOkBtn = document.getElementById('confirm-ok-btn');

const snackbarEl = document.getElementById('snackbar');
const snackbarTextEl = document.getElementById('snackbar-text');
const snackbarUndoBtn = document.getElementById('snackbar-undo-btn');

// 最小限のインライン SVG
const SVG_CHECK =
  '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">' +
  '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
  '</svg>';

const SVG_PENCIL =
  '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">' +
  '<path d="M4 20h4l10.5-10.5a1.5 1.5 0 0 0 0-2.12l-1.88-1.88a1.5 1.5 0 0 0-2.12 0L4 16v4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
  '</svg>';

const SVG_CLOSE =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">' +
  '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
  '</svg>';

// ==========================================================================
// データストア（Firebase Realtime Database / 未設定時はローカル保存フォールバック）
// ==========================================================================
function isFirebaseConfigured(config) {
  return Boolean(
    config &&
    config.apiKey &&
    config.databaseURL &&
    !config.apiKey.includes('YOUR_') &&
    !config.databaseURL.includes('YOUR_')
  );
}

const useFirebase = isFirebaseConfigured(firebaseConfig);

function createStore() {
  if (useFirebase) {
    let sdkPromise = null;

    function getFirebaseContext() {
      if (!sdkPromise) {
        sdkPromise = Promise.all([
          import(FIREBASE_APP_CDN),
          import(FIREBASE_DB_CDN)
        ]).then(([appMod, dbMod]) => {
          const app = appMod.initializeApp(firebaseConfig);
          const db = dbMod.getDatabase(app);
          const itemsRef = dbMod.ref(db, 'items');
          return { db, itemsRef, dbMod };
        }).catch((err) => {
          sdkPromise = null;
          throw err;
        });
      }
      return sdkPromise;
    }

    return {
      subscribe(onData) {
        // オフライン・初回表示の高速化のためキャッシュを即時描画
        const cached = loadJsonStorage(STORAGE_KEYS.cache);
        if (cached) {
          onData(cached);
        }

        getFirebaseContext()
          .then(({ db, itemsRef, dbMod }) => {
            // Firebase 接続状態の監視（電波が切れたときにオフライン表示）
            const connectedRef = dbMod.ref(db, '.info/connected');
            dbMod.onValue(connectedRef, (snap) => {
              const isConnected = Boolean(snap.val());
              if (isConnected) {
                state.hasEverConnected = true;
                state.firebaseConnected = true;
                state.dbError = null;
              } else if (state.hasEverConnected || !navigator.onLine) {
                state.firebaseConnected = false;
              }
              updateStatusBanner();
            });

            dbMod.onValue(
              itemsRef,
              (snapshot) => {
                const data = snapshot.val() || {};
                saveJsonStorage(STORAGE_KEYS.cache, data);
                state.dbError = null;
                updateStatusBanner();
                onData(data);
              },
              () => {
                state.dbError = 'データベースに接続できません。接続状態や設定を確認してください。';
                updateStatusBanner();
              }
            );
          })
          .catch(() => {
            if (navigator.onLine) {
              state.dbError = '接続エラーのため、キャッシュを表示しています。';
            }
            updateStatusBanner();
          });
      },
      async add(itemData) {
        const { itemsRef, dbMod } = await getFirebaseContext();
        const newRef = dbMod.push(itemsRef);
        await dbMod.set(newRef, itemData);
      },
      async update(id, partial) {
        const { db, dbMod } = await getFirebaseContext();
        await dbMod.update(dbMod.ref(db, `items/${id}`), partial);
      },
      async removeOne(id) {
        const { db, dbMod } = await getFirebaseContext();
        await dbMod.remove(dbMod.ref(db, `items/${id}`));
      },
      async removeMany(ids) {
        const { itemsRef, dbMod } = await getFirebaseContext();
        const updates = {};
        for (const id of ids) {
          updates[id] = null;
        }
        await dbMod.update(itemsRef, updates);
      },
      async restoreMany(entries) {
        const { itemsRef, dbMod } = await getFirebaseContext();
        const updates = {};
        for (const [id, itemData] of Object.entries(entries)) {
          updates[id] = itemData;
        }
        await dbMod.update(itemsRef, updates);
      }
    };
  }

  // Firebase 未設定時のローカル保存モード（動作確認用フォールバック）
  let localListener = null;

  function commitLocal(nextItems) {
    saveJsonStorage(STORAGE_KEYS.localItems, nextItems);
    if (localListener) {
      localListener(nextItems);
    }
  }

  return {
    subscribe(onData) {
      localListener = onData;
      updateStatusBanner();
      const saved = loadJsonStorage(STORAGE_KEYS.localItems) || {};
      onData(saved);
    },
    async add(itemData) {
      const id = `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      commitLocal({ ...state.items, [id]: itemData });
    },
    async update(id, partial) {
      if (!state.items[id]) return;
      commitLocal({
        ...state.items,
        [id]: { ...state.items[id], ...partial }
      });
    },
    async removeOne(id) {
      const next = { ...state.items };
      delete next[id];
      commitLocal(next);
    },
    async removeMany(ids) {
      const next = { ...state.items };
      for (const id of ids) {
        delete next[id];
      }
      commitLocal(next);
    },
    async restoreMany(entries) {
      commitLocal({ ...state.items, ...entries });
    }
  };
}

const store = createStore();

// ==========================================================================
// ユーティリティ・ステータス表示・入力候補履歴
// ==========================================================================
function loadJsonStorage(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveJsonStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ストレージ容量超過・プライベートモード時は無視
  }
}

function updateStatusBanner() {
  if (!useFirebase) {
    statusBannerEl.textContent = state.offline
      ? 'オフライン中（Firebase未設定のためこの端末のみに保存されます）'
      : 'Firebase未設定のためこの端末のみに保存中（app.js の firebaseConfig を設定してください）';
    statusBannerEl.hidden = false;
    return;
  }

  if (state.offline || state.firebaseConnected === false) {
    statusBannerEl.textContent = 'オフライン中（電波が戻ると自動同期されます）';
    statusBannerEl.hidden = false;
    return;
  }

  if (state.dbError) {
    statusBannerEl.textContent = state.dbError;
    statusBannerEl.hidden = false;
    return;
  }

  statusBannerEl.hidden = true;
}

window.addEventListener('online', () => {
  state.offline = false;
  updateStatusBanner();
});

window.addEventListener('offline', () => {
  state.offline = true;
  updateStatusBanner();
});

function normalizeNameForCompare(name) {
  return String(name || '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

function getHistoryList() {
  const saved = loadJsonStorage(STORAGE_KEYS.history);
  return Array.isArray(saved) ? saved.filter((v) => typeof v === 'string' && v.trim()) : [];
}

function hideHistorySuggestions() {
  historySuggestionsEl.hidden = true;
  historySuggestionsEl.replaceChildren();
}

function updateHistorySuggestions() {
  const query = normalizeNameForCompare(itemNameInputEl.value);
  if (!query) {
    hideHistorySuggestions();
    return;
  }

  const matches = [];
  for (const name of getHistoryList()) {
    const normalized = normalizeNameForCompare(name);
    if (!normalized || normalized === query) continue;
    if (normalized.includes(query)) {
      matches.push(name);
      if (matches.length >= 4) break;
    }
  }

  if (matches.length === 0) {
    hideHistorySuggestions();
    return;
  }

  const frag = document.createDocumentFragment();
  for (const name of matches) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'suggestion-chip';
    btn.textContent = name;
    btn.dataset.value = name;
    frag.appendChild(btn);
  }
  historySuggestionsEl.replaceChildren(frag);
  historySuggestionsEl.hidden = false;
}

function recordNameHistory(newNames) {
  const incoming = Array.isArray(newNames) ? newNames : [newNames];
  const merged = [];
  const seen = new Set();

  for (const raw of [...incoming, ...getHistoryList()]) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!trimmed) continue;
    const key = normalizeNameForCompare(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(trimmed);
    if (merged.length >= MAX_HISTORY_ITEMS) break;
  }

  saveJsonStorage(STORAGE_KEYS.history, merged);
}

function normalizeItem(id, raw) {
  const category = raw.category === 'daily' ? 'daily' : 'food';
  const priority =
    raw.priority === 'urgent' || raw.priority === 'cheap' ? raw.priority : 'anytime';
  const addedBy = typeof raw.addedBy === 'string' ? raw.addedBy.trim() : '';

  return {
    id,
    name: typeof raw.name === 'string' ? raw.name : '',
    category,
    priority,
    addedBy,
    checked: Boolean(raw.checked),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0
  };
}

function toPlainItemData(item) {
  return {
    name: item.name,
    category: item.category,
    priority: item.priority,
    addedBy: item.addedBy,
    checked: item.checked,
    createdAt: item.createdAt
  };
}

// ==========================================================================
// 描画ロジック（3ペイン一括更新 + タブ未購入件数表示）
// ==========================================================================
function createItemRowElement(item, showCategory) {
  const li = document.createElement('li');
  li.className = item.checked ? 'item-row is-checked' : 'item-row';
  li.dataset.id = item.id;

  // 1. 左端: チェックボタン
  const checkBtn = document.createElement('button');
  checkBtn.type = 'button';
  checkBtn.className = 'check-btn';
  checkBtn.dataset.action = 'toggle';
  checkBtn.setAttribute(
    'aria-label',
    item.checked ? `${item.name}を未購入に戻す` : `${item.name}を購入済みにする`
  );

  const checkCircle = document.createElement('span');
  checkCircle.className = 'check-circle';
  if (item.checked) {
    checkCircle.innerHTML = SVG_CHECK;
  }
  checkBtn.appendChild(checkCircle);
  li.appendChild(checkBtn);

  // 2. 中央左: 品名 + 鉛筆ボタン + (「すべて」タブ時のみジャンル)
  const mainDiv = document.createElement('div');
  mainDiv.className = 'item-main';

  const nameRow = document.createElement('div');
  nameRow.className = 'item-name-row';

  const nameSpan = document.createElement('span');
  nameSpan.className = 'item-name';
  nameSpan.textContent = item.name;
  nameRow.appendChild(nameSpan);

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'edit-btn';
  editBtn.dataset.action = 'edit';
  editBtn.setAttribute('aria-label', `${item.name}を編集`);
  editBtn.innerHTML = SVG_PENCIL;
  nameRow.appendChild(editBtn);

  mainDiv.appendChild(nameRow);

  if (showCategory) {
    const categorySpan = document.createElement('span');
    categorySpan.className = 'item-category';
    categorySpan.textContent = CATEGORY_LABELS[item.category];
    mainDiv.appendChild(categorySpan);
  }

  li.appendChild(mainDiv);

  // 3. 右側（右揃え・縦2段: 重要度 + 追加した人）
  const hasPriorityText = item.priority === 'urgent' || item.priority === 'cheap';
  const hasPerson = item.addedBy.length > 0;

  if (hasPriorityText || hasPerson) {
    const metaDiv = document.createElement('div');
    metaDiv.className = 'item-meta';

    if (hasPriorityText) {
      const prioritySpan = document.createElement('span');
      prioritySpan.className =
        item.priority === 'urgent' ? 'meta-priority is-urgent' : 'meta-priority is-cheap';
      prioritySpan.textContent = item.priority === 'urgent' ? '今すぐ必要' : '安かったら';
      metaDiv.appendChild(prioritySpan);
    }

    if (hasPerson) {
      const personSpan = document.createElement('span');
      personSpan.className = 'meta-person';
      personSpan.textContent = `（${item.addedBy}）`;
      metaDiv.appendChild(personSpan);
    }

    li.appendChild(metaDiv);
  }

  // 4. 右端: 削除ボタン
  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'delete-btn';
  deleteBtn.dataset.action = 'delete';
  deleteBtn.setAttribute('aria-label', `${item.name}を削除`);
  deleteBtn.innerHTML = SVG_CLOSE;
  li.appendChild(deleteBtn);

  return li;
}

function getAllNormalizedItems() {
  return Object.entries(state.items)
    .filter(([, raw]) => raw && typeof raw === 'object')
    .map(([id, raw]) => normalizeItem(id, raw));
}

function renderPane(tabName, allItems) {
  const els = paneEls[tabName];
  const filtered =
    tabName === 'all' ? allItems : allItems.filter((item) => item.category === tabName);

  const activeItems = filtered
    .filter((item) => !item.checked)
    .sort((a, b) => {
      const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      if (pDiff !== 0) return pDiff;
      return b.createdAt - a.createdAt;
    });

  const completedItems = filtered
    .filter((item) => item.checked)
    .sort((a, b) => b.createdAt - a.createdAt);

  const showCategory = tabName === 'all';

  // 未購入リスト描画
  const activeFrag = document.createDocumentFragment();
  for (const item of activeItems) {
    activeFrag.appendChild(createItemRowElement(item, showCategory));
  }
  els.activeList.replaceChildren(activeFrag);
  els.emptyMessage.hidden = activeItems.length > 0;

  // 購入済みセクション描画
  const isOpen = Boolean(state.completedOpen[tabName]);
  if (completedItems.length === 0) {
    els.completedSection.hidden = true;
    els.completedList.replaceChildren();
  } else {
    els.completedSection.hidden = false;
    els.completedLabel.textContent = `購入済み（${completedItems.length}件）`;
    els.completedToggle.setAttribute('aria-expanded', String(isOpen));
    els.completedPanel.hidden = !isOpen;

    if (isOpen) {
      const completedFrag = document.createDocumentFragment();
      for (const item of completedItems) {
        completedFrag.appendChild(createItemRowElement(item, showCategory));
      }
      els.completedList.replaceChildren(completedFrag);
    } else {
      els.completedList.replaceChildren();
    }
  }

  return activeItems.length;
}

function render() {
  const allItems = getAllNormalizedItems();

  for (const tabName of TABS) {
    const activeCount = renderPane(tabName, allItems);
    const tabBtn = tabButtons.find((btn) => btn.dataset.tab === tabName);
    if (tabBtn) {
      tabBtn.textContent =
        activeCount > 0 ? `${TAB_LABELS[tabName]} (${activeCount})` : TAB_LABELS[tabName];
    }
  }

  // シートを開いている間に他端末で変更があった場合も重複判定を最新化
  if (!sheetBackdropEl.hidden) {
    updateDuplicateHint();
  }
}

// ==========================================================================
// タブ切り替え & 滑らか横スライド（GPU transform）
// ==========================================================================
function applyTabPosition(index, animate) {
  tabTrackEl.classList.toggle('is-animating', animate);
  tabIndicatorEl.classList.toggle('is-animating', animate);
  tabTrackEl.style.transform = `translate3d(${-index * 100}%, 0, 0)`;
  tabIndicatorEl.style.transform = `translate3d(${index * 100}%, 0, 0)`;
}

function setActiveTab(tabName, animate = true) {
  const nextIndex = TABS.indexOf(tabName);
  if (nextIndex === -1) return;

  state.activeTab = tabName;

  for (const btn of tabButtons) {
    const isSelected = btn.dataset.tab === tabName;
    btn.classList.toggle('is-active', isSelected);
    btn.setAttribute('aria-selected', String(isSelected));
  }

  applyTabPosition(nextIndex, animate);
}

for (const btn of tabButtons) {
  btn.addEventListener('click', () => {
    setActiveTab(btn.dataset.tab, true);
  });
}

let dragStartX = 0;
let dragStartY = 0;
let dragStartTime = 0;
let dragLastDx = 0;
let dragDirection = null; // null | 'horizontal' | 'vertical'

listAreaEl.addEventListener(
  'touchstart',
  (e) => {
    if (!sheetBackdropEl.hidden || !confirmBackdropEl.hidden || e.touches.length !== 1) return;
    dragStartX = e.touches[0].clientX;
    dragStartY = e.touches[0].clientY;
    dragStartTime = Date.now();
    dragLastDx = 0;
    dragDirection = null;
  },
  { passive: true }
);

listAreaEl.addEventListener(
  'touchmove',
  (e) => {
    if (dragStartTime === 0 || e.touches.length !== 1) return;

    const dx = e.touches[0].clientX - dragStartX;
    const dy = e.touches[0].clientY - dragStartY;

    if (dragDirection === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      dragDirection = Math.abs(dx) > Math.abs(dy) * 1.1 ? 'horizontal' : 'vertical';
    }

    if (dragDirection !== 'horizontal') return;

    // 横スライド中は縦スクロールを止めて滑らかに指へ追従
    e.preventDefault();
    dragLastDx = dx;

    const currentIndex = TABS.indexOf(state.activeTab);
    const paneWidth = listAreaEl.clientWidth || window.innerWidth || 1;

    // 端のタブで外側へ引っ張ったときは抵抗感を付ける
    const isAtEdge =
      (currentIndex === 0 && dx > 0) ||
      (currentIndex === TABS.length - 1 && dx < 0);
    const effectiveDx = isAtEdge ? dx * 0.25 : dx;

    tabTrackEl.classList.remove('is-animating');
    tabIndicatorEl.classList.remove('is-animating');
    tabTrackEl.style.transform = `translate3d(${-currentIndex * paneWidth + effectiveDx}px, 0, 0)`;

    const rawIndicator = (currentIndex - effectiveDx / paneWidth) * 100;
    const clampedIndicator = Math.max(0, Math.min((TABS.length - 1) * 100, rawIndicator));
    tabIndicatorEl.style.transform = `translate3d(${clampedIndicator}%, 0, 0)`;
  },
  { passive: false }
);

function finishSwipe() {
  if (dragStartTime === 0) return;
  const wasHorizontal = dragDirection === 'horizontal';
  const dx = dragLastDx;
  const elapsed = Date.now() - dragStartTime;

  dragStartTime = 0;
  dragDirection = null;
  dragLastDx = 0;

  if (!wasHorizontal) return;

  const currentIndex = TABS.indexOf(state.activeTab);
  const paneWidth = listAreaEl.clientWidth || window.innerWidth || 1;
  const isFastFlick = Math.abs(dx) > 36 && elapsed < 260;
  const isFarEnough = Math.abs(dx) > paneWidth * 0.22;

  let nextIndex = currentIndex;
  if ((isFastFlick || isFarEnough) && dx < 0 && currentIndex < TABS.length - 1) {
    nextIndex = currentIndex + 1;
  } else if ((isFastFlick || isFarEnough) && dx > 0 && currentIndex > 0) {
    nextIndex = currentIndex - 1;
  }

  setActiveTab(TABS[nextIndex], true);
}

listAreaEl.addEventListener('touchend', finishSwipe, { passive: true });
listAreaEl.addEventListener('touchcancel', finishSwipe, { passive: true });

// ==========================================================================
// ボトムシート（追加・編集・続けて追加・重複チェック・キーボード対応）
// ==========================================================================
function setChipValue(groupName, value) {
  const groupEl = chipGroups[groupName];
  if (!groupEl) return;

  const chips = groupEl.querySelectorAll('.chip');
  let matched = false;
  for (const chip of chips) {
    const isMatch = chip.dataset.value === value;
    chip.setAttribute('aria-checked', String(isMatch));
    if (isMatch) matched = true;
  }

  if (!matched && chips.length > 0) {
    chips[0].setAttribute('aria-checked', 'true');
  }
}

function getChipValue(groupName) {
  const groupEl = chipGroups[groupName];
  if (!groupEl) return '';
  const selected = groupEl.querySelector('.chip[aria-checked="true"]');
  return selected ? selected.dataset.value : '';
}

for (const [groupName, groupEl] of Object.entries(chipGroups)) {
  groupEl.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    setChipValue(groupName, chip.dataset.value);
  });
}

function updateDuplicateHint() {
  const target = normalizeNameForCompare(itemNameInputEl.value);
  if (!target) {
    duplicateHintEl.hidden = true;
    return;
  }

  const hasDuplicate = Object.entries(state.items).some(([id, raw]) => {
    if (!raw || raw.checked) return false;
    if (state.editingId && id === state.editingId) return false;
    return normalizeNameForCompare(raw.name) === target;
  });

  duplicateHintEl.hidden = !hasDuplicate;
}

function clearSheetFeedback() {
  if (state.feedbackTimer) {
    clearTimeout(state.feedbackTimer);
    state.feedbackTimer = null;
  }
  sheetFeedbackEl.hidden = true;
}

function showSheetFeedback(message) {
  clearSheetFeedback();
  sheetFeedbackEl.textContent = message;
  sheetFeedbackEl.hidden = false;
  state.feedbackTimer = setTimeout(() => {
    sheetFeedbackEl.hidden = true;
    state.feedbackTimer = null;
  }, 2500);
}

// スマホのキーボード表示時に、入力欄・ボタンがキーボードに隠れないよう配置調整
function syncSheetViewport() {
  if (sheetBackdropEl.hidden) return;
  const vv = window.visualViewport;
  if (!vv) return;

  sheetBackdropEl.style.top = `${vv.offsetTop}px`;
  sheetBackdropEl.style.height = `${vv.height}px`;

  const isKeyboardOpen = window.innerHeight - vv.height > 120;
  sheetBackdropEl.classList.toggle('is-keyboard-open', isKeyboardOpen);
}

function resetSheetViewport() {
  sheetBackdropEl.style.top = '';
  sheetBackdropEl.style.height = '';
  sheetBackdropEl.classList.remove('is-keyboard-open');
}

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncSheetViewport);
  window.visualViewport.addEventListener('scroll', syncSheetViewport);
}

itemNameInputEl.addEventListener('input', () => {
  clearSheetFeedback();
  updateDuplicateHint();
  updateHistorySuggestions();
});

historySuggestionsEl.addEventListener('pointerdown', (e) => {
  // 候補タップ時にキーボードが閉じないようにフォーカスを維持
  if (e.target.closest('.suggestion-chip')) {
    e.preventDefault();
  }
});

historySuggestionsEl.addEventListener('click', (e) => {
  const chip = e.target.closest('.suggestion-chip');
  if (!chip) return;
  itemNameInputEl.value = chip.dataset.value || '';
  hideHistorySuggestions();
  updateDuplicateHint();
  itemNameInputEl.focus();
});

itemNameInputEl.addEventListener('focus', () => {
  setTimeout(() => {
    syncSheetViewport();
    itemNameInputEl.scrollIntoView({ block: 'nearest' });
  }, 80);
});

function resetAddFormFields() {
  itemNameInputEl.value = '';
  setChipValue('category', 'food');
  setChipValue('priority', 'urgent');
  setChipValue('addedBy', '');
  duplicateHintEl.hidden = true;
  hideHistorySuggestions();
}

function openAddSheet() {
  state.editingId = null;
  sheetTitleEl.textContent = '項目を追加';
  sheetSubmitBtn.textContent = '追加';
  sheetContinueBtn.hidden = false;
  clearSheetFeedback();
  resetAddFormFields();

  sheetBackdropEl.hidden = false;
  syncSheetViewport();
  itemNameInputEl.focus();
}

function openEditSheet(id) {
  const raw = state.items[id];
  if (!raw) return;
  const item = normalizeItem(id, raw);

  state.editingId = id;
  sheetTitleEl.textContent = '項目を編集';
  sheetSubmitBtn.textContent = '保存';
  sheetContinueBtn.hidden = true;
  clearSheetFeedback();
  itemNameInputEl.value = item.name;

  setChipValue('category', item.category);
  setChipValue('priority', item.priority);
  setChipValue('addedBy', item.addedBy);
  hideHistorySuggestions();
  updateDuplicateHint();

  sheetBackdropEl.hidden = false;
  syncSheetViewport();
  itemNameInputEl.focus();
}

function closeSheet() {
  clearSheetFeedback();
  hideHistorySuggestions();
  sheetBackdropEl.hidden = true;
  resetSheetViewport();
  state.editingId = null;
}

async function submitSheet({ keepOpen = false } = {}) {
  const name = itemNameInputEl.value.trim();
  if (!name) {
    itemNameInputEl.focus();
    return;
  }

  const category = getChipValue('category') || 'food';
  const priority = getChipValue('priority') || 'urgent';
  const addedBy = getChipValue('addedBy') || '';
  const editingId = state.editingId;

  recordNameHistory(name);

  if (keepOpen && !editingId) {
    resetAddFormFields();
    showSheetFeedback(`「${name}」を追加しました`);
    itemNameInputEl.focus();
  } else {
    closeSheet();
  }

  try {
    if (editingId) {
      await store.update(editingId, {
        name,
        category,
        priority,
        addedBy
      });
    } else {
      await store.add({
        name,
        category,
        priority,
        addedBy,
        checked: false,
        createdAt: Date.now()
      });
    }
  } catch {
    state.dbError = '保存に失敗しました。通信状況を確認してください。';
    updateStatusBanner();
  }
}

addBtn.addEventListener('click', openAddSheet);
sheetCloseBtn.addEventListener('click', closeSheet);

sheetBackdropEl.addEventListener('click', (e) => {
  if (e.target === sheetBackdropEl) {
    closeSheet();
  }
});

itemFormEl.addEventListener('submit', (e) => {
  e.preventDefault();
  submitSheet({ keepOpen: false });
});

sheetContinueBtn.addEventListener('click', () => {
  submitSheet({ keepOpen: true });
});

// ==========================================================================
// 削除確認ダイアログ
// ==========================================================================
function openConfirmDialog(message, onConfirm) {
  confirmMessageEl.textContent = message;
  state.pendingConfirmAction = onConfirm;
  confirmBackdropEl.hidden = false;
  confirmOkBtn.focus();
}

function closeConfirmDialog() {
  confirmBackdropEl.hidden = true;
  state.pendingConfirmAction = null;
}

confirmCancelBtn.addEventListener('click', closeConfirmDialog);

confirmBackdropEl.addEventListener('click', (e) => {
  if (e.target === confirmBackdropEl) {
    closeConfirmDialog();
  }
});

confirmOkBtn.addEventListener('click', async () => {
  const action = state.pendingConfirmAction;
  closeConfirmDialog();
  if (action) {
    await action();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!confirmBackdropEl.hidden) {
    closeConfirmDialog();
  } else if (!sheetBackdropEl.hidden) {
    closeSheet();
  }
});

// ==========================================================================
// リスト操作（チェック・編集・削除・購入済み開閉・一括削除）
// ==========================================================================
async function handleListClick(e) {
  const actionBtn = e.target.closest('button[data-action]');
  if (!actionBtn) return;

  const row = actionBtn.closest('.item-row');
  if (!row) return;
  const id = row.dataset.id;
  const raw = state.items[id];
  if (!raw) return;

  const action = actionBtn.dataset.action;

  if (action === 'toggle') {
    try {
      await store.update(id, { checked: !raw.checked });
    } catch {
      state.dbError = '更新に失敗しました。通信状況を確認してください。';
      updateStatusBanner();
    }
    return;
  }

  if (action === 'edit') {
    openEditSheet(id);
    return;
  }

  if (action === 'delete') {
    const backup = toPlainItemData(normalizeItem(id, raw));
    openConfirmDialog(`「${backup.name}」を削除しますか？`, async () => {
      try {
        await store.removeOne(id);
        showUndoSnackbar(`「${backup.name}」を削除しました`, { [id]: backup });
      } catch {
        state.dbError = '削除に失敗しました。通信状況を確認してください。';
        updateStatusBanner();
      }
    });
  }
}

for (const tabName of TABS) {
  const els = paneEls[tabName];

  els.activeList.addEventListener('click', handleListClick);
  els.completedList.addEventListener('click', handleListClick);

  els.completedToggle.addEventListener('click', () => {
    state.completedOpen[tabName] = !state.completedOpen[tabName];
    render();
  });

  els.clearCompletedBtn.addEventListener('click', () => {
    const allItems = getAllNormalizedItems();
    const targetCompleted = (
      tabName === 'all' ? allItems : allItems.filter((item) => item.category === tabName)
    ).filter((item) => item.checked);

    if (targetCompleted.length === 0) return;

    const backupEntries = {};
    const ids = [];
    for (const item of targetCompleted) {
      backupEntries[item.id] = toPlainItemData(item);
      ids.push(item.id);
    }

    openConfirmDialog(`購入済みの${ids.length}件をすべて削除しますか？`, async () => {
      try {
        await store.removeMany(ids);
        showUndoSnackbar(`購入済み${ids.length}件を削除しました`, backupEntries);
      } catch {
        state.dbError = '削除に失敗しました。通信状況を確認してください。';
        updateStatusBanner();
      }
    });
  });
}

// ==========================================================================
// 誤削除防止（元に戻す / Undo スナックバー）
// ==========================================================================
function hideSnackbar() {
  if (state.snackbarTimer) {
    clearTimeout(state.snackbarTimer);
    state.snackbarTimer = null;
  }
  state.lastDeleted = null;
  snackbarEl.hidden = true;
}

function showUndoSnackbar(message, deletedEntries) {
  if (state.snackbarTimer) {
    clearTimeout(state.snackbarTimer);
  }
  state.lastDeleted = deletedEntries;
  snackbarTextEl.textContent = message;
  snackbarEl.hidden = false;

  state.snackbarTimer = setTimeout(() => {
    hideSnackbar();
  }, UNDO_DURATION_MS);
}

snackbarUndoBtn.addEventListener('click', async () => {
  const entries = state.lastDeleted;
  hideSnackbar();
  if (!entries) return;

  try {
    await store.restoreMany(entries);
  } catch {
    state.dbError = '復元に失敗しました。通信状況を確認してください。';
    updateStatusBanner();
  }
});

// ==========================================================================
// 起動・Service Worker 登録
// ==========================================================================
applyTabPosition(0, false);
updateStatusBanner();

store.subscribe((data) => {
  state.items = data || {};
  render();

  // 既存データ内の品名も入力候補に反映
  const existingNames = Object.values(state.items)
    .filter((raw) => raw && typeof raw.name === 'string' && raw.name.trim())
    .map((raw) => raw.name.trim());
  if (existingNames.length > 0) {
    recordNameHistory(existingNames);
  }
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;

  // 新しい Service Worker に切り替わったら自動で1回だけ再読み込みして最新版を反映
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        registration.update().catch(() => {});

        // スマホのPWAがバックグラウンドから戻ったときも更新を確認
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            registration.update().catch(() => {});
          }
        });
      })
      .catch(() => {
        // ローカル開発時などの登録失敗は無視
      });
  });
}
