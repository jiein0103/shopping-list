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
  localItems: 'shopping_list_local_items_v1'
};

const UNDO_DURATION_MS = 4500;

const state = {
  items: {}, // { [id]: { name, category, priority, addedBy, checked, createdAt } }
  activeTab: 'all',
  completedOpen: false,
  editingId: null,
  lastDeleted: null, // { [id]: itemData }
  snackbarTimer: null
};

// ==========================================================================
// DOM 要素の取得
// ==========================================================================
const tabButtons = Array.from(document.querySelectorAll('.tab'));
const statusBannerEl = document.getElementById('status-banner');
const listAreaEl = document.getElementById('list-area');
const activeListEl = document.getElementById('active-list');
const emptyMessageEl = document.getElementById('empty-message');
const completedSectionEl = document.getElementById('completed-section');
const completedToggleEl = document.getElementById('completed-toggle');
const completedLabelEl = document.getElementById('completed-label');
const completedPanelEl = document.getElementById('completed-panel');
const completedListEl = document.getElementById('completed-list');
const clearCompletedBtn = document.getElementById('clear-completed-btn');

const addBtn = document.getElementById('add-btn');
const sheetBackdropEl = document.getElementById('sheet-backdrop');
const sheetTitleEl = document.getElementById('sheet-title');
const sheetCloseBtn = document.getElementById('sheet-close-btn');
const itemFormEl = document.getElementById('item-form');
const itemNameInputEl = document.getElementById('item-name-input');
const sheetSubmitBtn = document.getElementById('sheet-submit-btn');
const chipGroups = {
  category: document.querySelector('.chip-group[data-group="category"]'),
  priority: document.querySelector('.chip-group[data-group="priority"]'),
  addedBy: document.querySelector('.chip-group[data-group="addedBy"]')
};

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
          .then(({ itemsRef, dbMod }) => {
            dbMod.onValue(
              itemsRef,
              (snapshot) => {
                const data = snapshot.val() || {};
                saveJsonStorage(STORAGE_KEYS.cache, data);
                hideStatusBanner();
                onData(data);
              },
              () => {
                showStatusBanner('データベースに接続できません。接続状態や設定を確認してください。');
              }
            );
          })
          .catch(() => {
            showStatusBanner('オフラインまたは接続エラーのため、キャッシュを表示しています。');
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
      showStatusBanner('Firebase未設定のためこの端末のみに保存中（app.js の firebaseConfig を設定してください）');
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
// ユーティリティ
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

function showStatusBanner(message) {
  statusBannerEl.textContent = message;
  statusBannerEl.hidden = false;
}

function hideStatusBanner() {
  statusBannerEl.hidden = true;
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
// 描画ロジック
// ==========================================================================
function createItemRowElement(item) {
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

  if (state.activeTab === 'all') {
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

function getFilteredItems() {
  const all = Object.entries(state.items)
    .filter(([, raw]) => raw && typeof raw === 'object')
    .map(([id, raw]) => normalizeItem(id, raw));

  if (state.activeTab === 'all') {
    return all;
  }
  return all.filter((item) => item.category === state.activeTab);
}

function render() {
  const filtered = getFilteredItems();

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

  // 未購入リスト描画
  const activeFrag = document.createDocumentFragment();
  for (const item of activeItems) {
    activeFrag.appendChild(createItemRowElement(item));
  }
  activeListEl.replaceChildren(activeFrag);
  emptyMessageEl.hidden = activeItems.length > 0;

  // 購入済みセクション描画
  if (completedItems.length === 0) {
    completedSectionEl.hidden = true;
    completedListEl.replaceChildren();
  } else {
    completedSectionEl.hidden = false;
    completedLabelEl.textContent = `購入済み（${completedItems.length}件）`;
    completedToggleEl.setAttribute('aria-expanded', String(state.completedOpen));
    completedPanelEl.hidden = !state.completedOpen;

    if (state.completedOpen) {
      const completedFrag = document.createDocumentFragment();
      for (const item of completedItems) {
        completedFrag.appendChild(createItemRowElement(item));
      }
      completedListEl.replaceChildren(completedFrag);
    } else {
      completedListEl.replaceChildren();
    }
  }
}

// ==========================================================================
// タブ切り替え & 左右スワイプ
// ==========================================================================
function setActiveTab(tabName) {
  if (!TABS.includes(tabName) || state.activeTab === tabName) return;
  state.activeTab = tabName;

  for (const btn of tabButtons) {
    const isSelected = btn.dataset.tab === tabName;
    btn.classList.toggle('is-active', isSelected);
    btn.setAttribute('aria-selected', String(isSelected));
  }
  render();
}

for (const btn of tabButtons) {
  btn.addEventListener('click', () => {
    setActiveTab(btn.dataset.tab);
  });
}

let swipeStartX = 0;
let swipeStartY = 0;
let swipeStartTime = 0;

listAreaEl.addEventListener(
  'touchstart',
  (e) => {
    if (!sheetBackdropEl.hidden || e.touches.length !== 1) return;
    swipeStartX = e.touches[0].clientX;
    swipeStartY = e.touches[0].clientY;
    swipeStartTime = Date.now();
  },
  { passive: true }
);

listAreaEl.addEventListener(
  'touchend',
  (e) => {
    if (!sheetBackdropEl.hidden || swipeStartTime === 0 || e.changedTouches.length !== 1) return;

    const dx = e.changedTouches[0].clientX - swipeStartX;
    const dy = e.changedTouches[0].clientY - swipeStartY;
    const elapsed = Date.now() - swipeStartTime;
    swipeStartTime = 0;

    if (elapsed > 600) return;
    if (Math.abs(dx) < 48) return;
    if (Math.abs(dx) <= Math.abs(dy) * 1.4) return;

    const currentIndex = TABS.indexOf(state.activeTab);
    if (dx < 0 && currentIndex < TABS.length - 1) {
      setActiveTab(TABS[currentIndex + 1]);
    } else if (dx > 0 && currentIndex > 0) {
      setActiveTab(TABS[currentIndex - 1]);
    }
  },
  { passive: true }
);

// ==========================================================================
// ボトムシート（追加・編集）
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

  // 万が一該当しない値だった場合は先頭チップを選択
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

function openAddSheet() {
  state.editingId = null;
  sheetTitleEl.textContent = '項目を追加';
  sheetSubmitBtn.textContent = '追加';
  itemNameInputEl.value = '';

  setChipValue('category', 'food');
  setChipValue('priority', 'urgent');
  setChipValue('addedBy', '');

  sheetBackdropEl.hidden = false;
  itemNameInputEl.focus();
}

function openEditSheet(id) {
  const raw = state.items[id];
  if (!raw) return;
  const item = normalizeItem(id, raw);

  state.editingId = id;
  sheetTitleEl.textContent = '項目を編集';
  sheetSubmitBtn.textContent = '保存';
  itemNameInputEl.value = item.name;

  setChipValue('category', item.category);
  setChipValue('priority', item.priority);
  setChipValue('addedBy', item.addedBy);

  sheetBackdropEl.hidden = false;
  itemNameInputEl.focus();
}

function closeSheet() {
  sheetBackdropEl.hidden = true;
  state.editingId = null;
}

addBtn.addEventListener('click', openAddSheet);
sheetCloseBtn.addEventListener('click', closeSheet);

sheetBackdropEl.addEventListener('click', (e) => {
  if (e.target === sheetBackdropEl) {
    closeSheet();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !sheetBackdropEl.hidden) {
    closeSheet();
  }
});

itemFormEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = itemNameInputEl.value.trim();
  if (!name) {
    itemNameInputEl.focus();
    return;
  }

  const category = getChipValue('category') || 'food';
  const priority = getChipValue('priority') || 'urgent';
  const addedBy = getChipValue('addedBy') || '';

  const editingId = state.editingId;
  closeSheet();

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
    showStatusBanner('保存に失敗しました。通信状況を確認してください。');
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
      showStatusBanner('更新に失敗しました。通信状況を確認してください。');
    }
    return;
  }

  if (action === 'edit') {
    openEditSheet(id);
    return;
  }

  if (action === 'delete') {
    const backup = toPlainItemData(normalizeItem(id, raw));
    try {
      await store.removeOne(id);
      showUndoSnackbar(`「${backup.name}」を削除しました`, { [id]: backup });
    } catch {
      showStatusBanner('削除に失敗しました。通信状況を確認してください。');
    }
  }
}

activeListEl.addEventListener('click', handleListClick);
completedListEl.addEventListener('click', handleListClick);

completedToggleEl.addEventListener('click', () => {
  state.completedOpen = !state.completedOpen;
  render();
});

clearCompletedBtn.addEventListener('click', async () => {
  const targetCompleted = getFilteredItems().filter((item) => item.checked);
  if (targetCompleted.length === 0) return;

  const backupEntries = {};
  const ids = [];
  for (const item of targetCompleted) {
    backupEntries[item.id] = toPlainItemData(item);
    ids.push(item.id);
  }

  try {
    await store.removeMany(ids);
    showUndoSnackbar(`購入済み${ids.length}件を削除しました`, backupEntries);
  } catch {
    showStatusBanner('削除に失敗しました。通信状況を確認してください。');
  }
});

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
    showStatusBanner('復元に失敗しました。通信状況を確認してください。');
  }
});

// ==========================================================================
// 起動・Service Worker 登録
// ==========================================================================
store.subscribe((data) => {
  state.items = data || {};
  render();
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // ローカル開発時などの登録失敗は無視
    });
  });
}
