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
  daily: 'その他'
};
const MEMBER_TABS = ['list', 'requests'];
const MEMBER_TAB_LABELS = {
  list: 'リスト',
  requests: '要求'
};
const CATEGORY_LABELS = {
  food: '食品',
  daily: 'その他'
};
const PRIORITY_ORDER = {
  urgent: 0,
  cheap: 1,
  anytime: 2
};
const PRIORITY_LABELS = {
  urgent: '今すぐ必要',
  cheap: '安かったら',
  anytime: 'いつでもいい'
};

const STORAGE_KEYS = {
  cache: 'shopping_list_cache_v1',
  localItems: 'shopping_list_local_items_v1',
  history: 'shopping_list_name_history_v1',
  userName: 'shopping_list_user_name_v1',
  showHints: 'shopping_list_show_hints_v1',
  autoDelete: 'shopping_list_auto_delete_v1'
};

const MAX_HISTORY_ITEMS = 60;
const UNDO_DURATION_MS = 4500;
const AUTO_DELETE_MS = 3 * 24 * 60 * 60 * 1000; // 3日

const state = {
  items: {}, // { [id]: { name, memo, category, priority, addedBy, checked, rejected, pending, rejectReason, checkedAt, rejectedAt, createdAt } }
  view: 'list', // メインユーザ用: 'list' | 'requests'
  activeTab: 'all', // メインユーザ用: 'all' | 'food' | 'daily'
  memberTab: 'list', // サブユーザ用: 'list' | 'requests'
  completedOpen: {
    all: false,
    food: false,
    daily: false
  },
  rejectedOpen: false,
  memberCompletedOpen: false,
  memberRejectedOpen: false,
  editingId: null,
  expandedMemoIds: new Set(),
  lastDeleted: null, // { [id]: itemData }
  snackbarTimer: null,
  snackbarDismissTimer: null,
  feedbackTimer: null,
  pendingConfirmAction: null,
  offline: !navigator.onLine,
  firebaseConnected: null, // null: 接続待機中, true: 接続中, false: 切断
  hasEverConnected: false,
  dbError: null,
  showHints: false,
  autoDelete: true,
  hasRunInitialAutoDelete: false,
  isRunningAutoDelete: false
};

// ==========================================================================
// DOM 要素の取得
// ==========================================================================
const themeColorMeta = document.querySelector('meta[name="theme-color"]');
const listTopBarEl = document.getElementById('list-top-bar');
const requestsTopBarEl = document.getElementById('requests-top-bar');
const requestsOpenBtn = document.getElementById('requests-open-btn');
const requestsBackBtn = document.getElementById('requests-back-btn');
const requestsCountEl = document.getElementById('requests-count');
const statusBannerEl = document.getElementById('status-banner');

// メインユーザ用 DOM
const mainTabsBarEl = document.getElementById('main-tabs-bar');
const mainTabButtons = Array.from(document.querySelectorAll('.main-tab'));
const mainTabIndicatorEl = document.getElementById('main-tab-indicator');
const mainListAreaEl = document.getElementById('main-list-area');
const mainTabTrackEl = document.getElementById('main-tab-track');

// サブユーザ用 DOM
const memberTabsBarEl = document.getElementById('member-tabs-bar');
const memberTabButtons = Array.from(document.querySelectorAll('.member-tab'));
const memberTabIndicatorEl = document.getElementById('member-tab-indicator');
const memberListAreaEl = document.getElementById('member-list-area');
const memberTabTrackEl = document.getElementById('member-tab-track');
const memberActiveListEl = document.getElementById('member-active-list');
const memberListEmptyEl = document.getElementById('member-list-empty');
const memberCompletedSectionEl = document.getElementById('member-completed-section');
const memberCompletedToggleEl = document.getElementById('member-completed-toggle');
const memberCompletedLabelEl = document.getElementById('member-completed-label');
const memberCompletedPanelEl = document.getElementById('member-completed-panel');
const memberCompletedListEl = document.getElementById('member-completed-list');
const memberRequestsListEl = document.getElementById('member-requests-list');
const memberRequestsEmptyEl = document.getElementById('member-requests-empty');
const memberRejectedSectionEl = document.getElementById('member-rejected-section');
const memberRejectedToggleEl = document.getElementById('member-rejected-toggle');
const memberRejectedLabelEl = document.getElementById('member-rejected-label');
const memberRejectedPanelEl = document.getElementById('member-rejected-panel');
const memberRejectedListEl = document.getElementById('member-rejected-list');

// メインユーザ用 要求ビュー DOM
const requestsViewEl = document.getElementById('requests-view');
const requestsListEl = document.getElementById('requests-list');
const requestsEmptyEl = document.getElementById('requests-empty');
const rejectedSectionEl = document.getElementById('rejected-section');
const rejectedToggleEl = document.getElementById('rejected-toggle');
const rejectedLabelEl = document.getElementById('rejected-label');
const rejectedPanelEl = document.getElementById('rejected-panel');
const rejectedListEl = document.getElementById('rejected-list');
const clearRejectedBtn = document.getElementById('clear-rejected-btn');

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

const fabHintEl = document.getElementById('fab-hint');
const addBtn = document.getElementById('add-btn');
const sheetBackdropEl = document.getElementById('sheet-backdrop');
const sheetTitleEl = document.getElementById('sheet-title');
const sheetCloseBtn = document.getElementById('sheet-close-btn');
const itemFormEl = document.getElementById('item-form');
const itemNameInputEl = document.getElementById('item-input');
const itemMemoInputEl = document.getElementById('item-memo-input');
const historySuggestionsEl = document.getElementById('history-suggestions');
const duplicateHintEl = document.getElementById('duplicate-hint');
const sheetFeedbackEl = document.getElementById('sheet-feedback');
const sheetContinueBtn = document.getElementById('sheet-continue-btn');
const sheetSubmitBtn = document.getElementById('sheet-submit-btn');
const chipGroups = {
  category: document.querySelector('.chip-group[data-group="category"]'),
  priority: document.querySelector('.chip-group[data-group="priority"]')
};

const settingsBtn = document.getElementById('settings-btn');
const settingsBackdropEl = document.getElementById('settings-backdrop');
const settingsCloseBtn = document.getElementById('settings-close-btn');
const settingsUserGroupEl = document.getElementById('settings-user-group');
const settingsHintsGroupEl = document.getElementById('settings-hints-group');
const settingsAutoDeleteSectionEl = document.getElementById('settings-auto-delete-section');
const settingsAutoDeleteGroupEl = document.getElementById('settings-auto-delete-group');

const confirmBackdropEl = document.getElementById('confirm-backdrop');
const confirmMessageEl = document.getElementById('confirm-message');
const confirmReasonFieldEl = document.getElementById('confirm-reason-field');
const confirmReasonInputEl = document.getElementById('confirm-reason-input');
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

const SVG_MINUS =
  '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">' +
  '<path d="M6 12h12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>' +
  '</svg>';

const SVG_MEMO_CHEVRON =
  '<svg class="item-memo-icon" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">' +
  '<path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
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
          onData(cached, true);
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

function getSavedUserName() {
  try {
    return localStorage.getItem(STORAGE_KEYS.userName) || '';
  } catch {
    return '';
  }
}

function saveUserName(name) {
  try {
    localStorage.setItem(STORAGE_KEYS.userName, name);
  } catch {
    // 無視
  }
}

function loadShowHints() {
  try {
    return localStorage.getItem(STORAGE_KEYS.showHints) === 'on';
  } catch {
    return false;
  }
}

function saveShowHints(enabled) {
  try {
    localStorage.setItem(STORAGE_KEYS.showHints, enabled ? 'on' : 'off');
  } catch {
    // 無視
  }
}

function loadAutoDelete() {
  try {
    return localStorage.getItem(STORAGE_KEYS.autoDelete) !== 'off';
  } catch {
    return true;
  }
}

function saveAutoDelete(enabled) {
  try {
    localStorage.setItem(STORAGE_KEYS.autoDelete, enabled ? 'on' : 'off');
  } catch {
    // 無視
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

function toHiragana(str) {
  return String(str || '').replace(/[\u30A1-\u30F6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

// 買い物でよく使われる漢字の読み推定テーブル（長い語を先に配置）
const KANJI_READING_MAP = [
  ['洗濯洗剤', 'せんたくせんざい'],
  ['食器用洗剤', 'しょっきようせんざい'],
  ['日焼け止め', 'ひやけどめ'],
  ['ほうれん草', 'ほうれんそう'],
  ['歯磨き粉', 'はみがきこ'],
  ['歯ブラシ', 'はぶらし'],
  ['料理酒', 'りょうりしゅ'],
  ['小麦粉', 'こむぎこ'],
  ['片栗粉', 'かたくりこ'],
  ['ごま油', 'ごまあぶら'],
  ['胡麻油', 'ごまあぶら'],
  ['柔軟剤', 'じゅうなんざい'],
  ['漂白剤', 'ひょうはくざい'],
  ['消臭剤', 'しょうしゅうざい'],
  ['化粧水', 'けしょうすい'],
  ['ゴミ袋', 'ごみぶくろ'],
  ['食パン', 'しょくぱん'],
  ['小松菜', 'こまつな'],
  ['油揚げ', 'あぶらあげ'],
  ['厚揚げ', 'あつあげ'],
  ['玉ねぎ', 'たまねぎ'],
  ['玉葱', 'たまねぎ'],
  ['長ねぎ', 'ながねぎ'],
  ['長葱', 'ながねぎ'],
  ['ひき肉', 'ひきにく'],
  ['挽肉', 'ひきにく'],
  ['梅干し', 'うめぼし'],
  ['お菓子', 'おかし'],
  ['牛乳', 'ぎゅうにゅう'],
  ['牛肉', 'ぎゅうにく'],
  ['豚肉', 'ぶたにく'],
  ['鶏肉', 'とりにく'],
  ['人参', 'にんじん'],
  ['大根', 'だいこん'],
  ['白菜', 'はくさい'],
  ['水菜', 'みずな'],
  ['豆腐', 'とうふ'],
  ['納豆', 'なっとう'],
  ['玉子', 'たまご'],
  ['醤油', 'しょうゆ'],
  ['味噌', 'みそ'],
  ['砂糖', 'さとう'],
  ['味醂', 'みりん'],
  ['お茶', 'おちゃ'],
  ['緑茶', 'りょくちゃ'],
  ['麦茶', 'むぎちゃ'],
  ['紅茶', 'こうちゃ'],
  ['お米', 'おこめ'],
  ['海苔', 'のり'],
  ['漬物', 'つけもの'],
  ['海老', 'えび'],
  ['林檎', 'りんご'],
  ['蜜柑', 'みかん'],
  ['葡萄', 'ぶどう'],
  ['野菜', 'やさい'],
  ['果物', 'くだもの'],
  ['洗剤', 'せんざい'],
  ['石鹸', 'せっけん'],
  ['綿棒', 'めんぼう'],
  ['電池', 'でんち'],
  ['電球', 'でんきゅう'],
  ['食器', 'しょっき'],
  ['洗濯', 'せんたく'],
  ['掃除', 'そうじ'],
  ['乳液', 'にゅうえき'],
  ['卵', 'たまご'],
  ['塩', 'しお'],
  ['酢', 'す'],
  ['油', 'あぶら'],
  ['米', 'こめ'],
  ['水', 'みず'],
  ['氷', 'こおり'],
  ['鮭', 'さけ'],
  ['鯖', 'さば'],
  ['魚', 'さかな'],
  ['苺', 'いちご'],
  ['梨', 'なし'],
  ['桃', 'もも'],
  ['鶏', 'とり'],
  ['鳥', 'とり'],
  ['豚', 'ぶた'],
  ['牛', 'ぎゅう'],
  ['肉', 'にく'],
  ['酒', 'さけ'],
  ['茶', 'ちゃ'],
  ['袋', 'ぶくろ'],
  ['粉', 'こ'],
  ['風呂', 'ふろ']
];

// 初回からでもひらがな予測が効く定番品リスト（過去履歴が常に優先される）
const DEFAULT_SUGGESTIONS = [
  { name: '牛乳', reading: 'ぎゅうにゅう' },
  { name: '卵', reading: 'たまご' },
  { name: '食パン', reading: 'しょくぱん' },
  { name: '納豆', reading: 'なっとう' },
  { name: '豆腐', reading: 'とうふ' },
  { name: 'ヨーグルト', reading: 'よーぐると' },
  { name: 'チーズ', reading: 'ちーず' },
  { name: 'バター', reading: 'ばたー' },
  { name: 'もやし', reading: 'もやし' },
  { name: '玉ねぎ', reading: 'たまねぎ' },
  { name: '人参', reading: 'にんじん' },
  { name: 'じゃがいも', reading: 'じゃがいも' },
  { name: 'キャベツ', reading: 'きゃべつ' },
  { name: 'レタス', reading: 'れたす' },
  { name: 'トマト', reading: 'とまと' },
  { name: 'きゅうり', reading: 'きゅうり' },
  { name: '大根', reading: 'だいこん' },
  { name: '白菜', reading: 'はくさい' },
  { name: '小松菜', reading: 'こまつな' },
  { name: 'ほうれん草', reading: 'ほうれんそう' },
  { name: '長ねぎ', reading: 'ながねぎ' },
  { name: 'きのこ', reading: 'きのこ' },
  { name: 'バナナ', reading: 'ばなな' },
  { name: 'りんご', reading: 'りんご' },
  { name: 'みかん', reading: 'みかん' },
  { name: '豚肉', reading: 'ぶたにく' },
  { name: '鶏肉', reading: 'とりにく' },
  { name: '牛肉', reading: 'ぎゅうにく' },
  { name: 'ひき肉', reading: 'ひきにく' },
  { name: 'ウインナー', reading: 'ういんなー' },
  { name: 'ベーコン', reading: 'べーこん' },
  { name: 'ハム', reading: 'はむ' },
  { name: 'お米', reading: 'おこめ' },
  { name: '醤油', reading: 'しょうゆ' },
  { name: '味噌', reading: 'みそ' },
  { name: 'マヨネーズ', reading: 'まよねーず' },
  { name: 'ケチャップ', reading: 'けちゃっぷ' },
  { name: '砂糖', reading: 'さとう' },
  { name: '塩', reading: 'しお' },
  { name: 'お茶', reading: 'おちゃ' },
  { name: '水', reading: 'みず' },
  { name: 'トイレットペーパー', reading: 'といれっとぺーぱー' },
  { name: 'ティッシュ', reading: 'てぃっしゅ' },
  { name: 'キッチンペーパー', reading: 'きっちんぺーぱー' },
  { name: 'ラップ', reading: 'らっぷ' },
  { name: 'アルミホイル', reading: 'あるみほいる' },
  { name: 'ゴミ袋', reading: 'ごみぶくろ' },
  { name: '洗濯洗剤', reading: 'せんたくせんざい' },
  { name: '食器用洗剤', reading: 'しょっきようせんざい' },
  { name: '柔軟剤', reading: 'じゅうなんざい' },
  { name: 'シャンプー', reading: 'しゃんぷー' },
  { name: 'ボディソープ', reading: 'ぼでぃそーぷ' },
  { name: '歯磨き粉', reading: 'はみがきこ' },
  { name: '歯ブラシ', reading: 'はぶらし' }
];

function inferReading(text) {
  let result = normalizeNameForCompare(text);
  for (const [kanji, reading] of KANJI_READING_MAP) {
    if (result.includes(kanji)) {
      result = result.split(kanji).join(reading);
    }
  }
  return toHiragana(result);
}

function getHistoryList() {
  const saved = loadJsonStorage(STORAGE_KEYS.history);
  if (!Array.isArray(saved)) return [];

  const list = [];
  for (const entry of saved) {
    if (typeof entry === 'string' && entry.trim()) {
      const name = entry.trim();
      list.push({ name, reading: inferReading(name) });
    } else if (entry && typeof entry.name === 'string' && entry.name.trim()) {
      const name = entry.name.trim();
      const reading =
        typeof entry.reading === 'string' && entry.reading.trim()
          ? toHiragana(normalizeNameForCompare(entry.reading))
          : inferReading(name);
      list.push({ name, reading });
    }
  }
  return list;
}

function hideHistorySuggestions() {
  historySuggestionsEl.hidden = true;
  historySuggestionsEl.replaceChildren();
}

function updateHistorySuggestions() {
  const rawQuery = normalizeNameForCompare(itemNameInputEl.value);
  const query = toHiragana(rawQuery);
  if (!query) {
    hideHistorySuggestions();
    return;
  }

  const historyEntries = getHistoryList();
  const prefixMatches = [];
  const partialMatches = [];
  const seen = new Set();

  function evaluateEntry(entry, allowPartial) {
    const normalizedName = toHiragana(normalizeNameForCompare(entry.name));
    if (!normalizedName || normalizedName === query || seen.has(normalizedName)) return;

    const reading = entry.reading || inferReading(entry.name);
    const inferred = inferReading(entry.name);

    const isPrefix =
      normalizedName.startsWith(query) ||
      reading.startsWith(query) ||
      inferred.startsWith(query);

    if (isPrefix) {
      seen.add(normalizedName);
      prefixMatches.push(entry.name);
      return;
    }

    if (
      allowPartial &&
      (normalizedName.includes(query) ||
        reading.includes(query) ||
        inferred.includes(query))
    ) {
      seen.add(normalizedName);
      partialMatches.push(entry.name);
    }
  }

  // 1. 過去の登録履歴を最優先で検索
  for (const entry of historyEntries) {
    evaluateEntry(entry, true);
  }

  // 2. 候補が4件未満なら定番品リストからも補完
  if (prefixMatches.length + partialMatches.length < 4) {
    for (const entry of DEFAULT_SUGGESTIONS) {
      evaluateEntry(entry, false);
    }
  }

  const matches = [...prefixMatches, ...partialMatches].slice(0, 4);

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

function recordNameHistory(newEntries) {
  const incoming = Array.isArray(newEntries) ? newEntries : [newEntries];
  const existing = getHistoryList();
  const merged = [];
  const seen = new Map();

  for (const raw of [...incoming, ...existing]) {
    const name =
      typeof raw === 'string'
        ? raw.trim()
        : raw && typeof raw.name === 'string'
          ? raw.name.trim()
          : '';
    if (!name) continue;

    const key = normalizeNameForCompare(name);
    if (!key) continue;

    const explicitReading =
      raw && typeof raw === 'object' && typeof raw.reading === 'string' && raw.reading.trim()
        ? toHiragana(normalizeNameForCompare(raw.reading))
        : '';

    if (seen.has(key)) {
      // 既存に読みが補完されていれば引き継ぐ
      const idx = seen.get(key);
      if (!merged[idx].reading && explicitReading) {
        merged[idx].reading = explicitReading;
      }
      continue;
    }

    seen.set(key, merged.length);
    merged.push({
      name,
      reading: explicitReading || inferReading(name)
    });
    if (merged.length >= MAX_HISTORY_ITEMS) break;
  }

  saveJsonStorage(STORAGE_KEYS.history, merged);
}

function normalizeItem(id, raw) {
  const category = raw.category === 'daily' ? 'daily' : 'food';
  const priority =
    raw.priority === 'urgent' || raw.priority === 'cheap' ? raw.priority : 'anytime';
  const addedBy = typeof raw.addedBy === 'string' ? raw.addedBy.trim() : '';
  const memo = typeof raw.memo === 'string' ? raw.memo.trim() : '';
  const rejectReason = typeof raw.rejectReason === 'string' ? raw.rejectReason.trim() : '';

  return {
    id,
    name: typeof raw.name === 'string' ? raw.name : '',
    memo,
    category,
    priority,
    addedBy,
    checked: Boolean(raw.checked),
    rejected: Boolean(raw.rejected),
    pending: Boolean(raw.pending),
    rejectReason,
    checkedAt: typeof raw.checkedAt === 'number' ? raw.checkedAt : null,
    rejectedAt: typeof raw.rejectedAt === 'number' ? raw.rejectedAt : null,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0
  };
}

function toPlainItemData(item) {
  return {
    name: item.name,
    memo: item.memo || '',
    category: item.category,
    priority: item.priority,
    addedBy: item.addedBy,
    checked: item.checked,
    rejected: Boolean(item.rejected),
    pending: Boolean(item.pending),
    rejectReason: item.rejectReason || '',
    checkedAt: typeof item.checkedAt === 'number' ? item.checkedAt : null,
    rejectedAt: typeof item.rejectedAt === 'number' ? item.rejectedAt : null,
    createdAt: item.createdAt
  };
}

// ==========================================================================
// 描画ロジック（全ペイン一括更新 + タブ件数表示）
// ==========================================================================
function isMainUser() {
  return getSavedUserName() === '';
}

function canEditOrDeleteItem(item) {
  if (isMainUser()) return true;
  const currentUser = getSavedUserName();
  return Boolean(
    currentUser &&
    item.pending &&
    !item.rejected &&
    !item.checked &&
    item.addedBy === currentUser
  );
}

function createItemRowElement(item, { showCategory, isRequest = false }) {
  const canManage = isMainUser();
  const canEditOrDelete = canEditOrDeleteItem(item);
  const li = document.createElement('li');
  li.className = item.rejected
    ? 'item-row is-rejected'
    : item.checked
      ? 'item-row is-checked'
      : 'item-row';
  if (!canManage) {
    li.classList.add('is-readonly');
  }
  li.dataset.id = item.id;

  // 1. 左端: メインユーザのみ承諾・却下・チェックボタンを表示
  if (canManage) {
    if (isRequest) {
      const actionsDiv = document.createElement('div');
      actionsDiv.className = 'request-actions';

      const approveBtn = document.createElement('button');
      approveBtn.type = 'button';
      approveBtn.className = 'approve-btn';
      approveBtn.dataset.action = 'approve';
      approveBtn.setAttribute('aria-label', `${item.name}を承諾してリストに追加`);
      approveBtn.textContent = '承諾';
      actionsDiv.appendChild(approveBtn);

      const rejectBtn = document.createElement('button');
      rejectBtn.type = 'button';
      rejectBtn.className = 'reject-btn';
      rejectBtn.dataset.action = 'reject';
      rejectBtn.setAttribute('aria-label', `${item.name}を却下`);
      rejectBtn.textContent = '却下';
      actionsDiv.appendChild(rejectBtn);

      li.appendChild(actionsDiv);
    } else {
      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'check-btn';
      checkBtn.dataset.action = 'toggle';
      checkBtn.setAttribute(
        'aria-label',
        item.rejected || item.checked
          ? `${item.name}を未購入に戻す`
          : `${item.name}を購入済みにする`
      );

      const checkCircle = document.createElement('span');
      checkCircle.className = 'check-circle';
      if (item.rejected) {
        checkCircle.innerHTML = SVG_MINUS;
      } else if (item.checked) {
        checkCircle.innerHTML = SVG_CHECK;
      }
      checkBtn.appendChild(checkCircle);
      li.appendChild(checkBtn);
    }
  } else if (item.rejected || item.checked) {
    const staticWrap = document.createElement('span');
    staticWrap.className = 'check-static';
    staticWrap.setAttribute('aria-hidden', 'true');

    const checkCircle = document.createElement('span');
    checkCircle.className = 'check-circle';
    checkCircle.innerHTML = item.rejected ? SVG_MINUS : SVG_CHECK;
    staticWrap.appendChild(checkCircle);
    li.appendChild(staticWrap);
  }

  // 2. 中央左: 品名 + (指定なしまたは自分の要求のみ鉛筆ボタン) + タグ + メモ
  const mainDiv = document.createElement('div');
  mainDiv.className = 'item-main';

  const nameRow = document.createElement('div');
  nameRow.className = 'item-name-row';

  const nameSpan = document.createElement('span');
  nameSpan.className = 'item-name';
  nameSpan.textContent = item.name;
  nameRow.appendChild(nameSpan);

  if (canEditOrDelete) {
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'edit-btn';
    editBtn.dataset.action = 'edit';
    editBtn.setAttribute('aria-label', `${item.name}を編集`);
    editBtn.innerHTML = SVG_PENCIL;
    nameRow.appendChild(editBtn);
  }

  mainDiv.appendChild(nameRow);

  if (showCategory) {
    const categorySpan = document.createElement('span');
    categorySpan.className = 'item-category';
    categorySpan.textContent = CATEGORY_LABELS[item.category];
    mainDiv.appendChild(categorySpan);
  }

  if (item.memo) {
    const isExpanded = state.expandedMemoIds.has(item.id);
    const memoBtn = document.createElement('button');
    memoBtn.type = 'button';
    memoBtn.className = isExpanded ? 'item-memo is-expanded' : 'item-memo';
    memoBtn.dataset.action = 'toggle-memo';
    memoBtn.setAttribute('aria-expanded', String(isExpanded));

    const memoBadge = document.createElement('span');
    memoBadge.className = 'item-memo-badge';
    memoBadge.innerHTML = `メモ${SVG_MEMO_CHEVRON}`;
    memoBtn.appendChild(memoBadge);

    const memoText = document.createElement('span');
    memoText.className = 'item-memo-text';
    memoText.textContent = item.memo;
    memoBtn.appendChild(memoText);

    mainDiv.appendChild(memoBtn);
  }

  if (item.rejected && item.rejectReason) {
    const reasonEl = document.createElement('span');
    reasonEl.className = 'item-reject-reason';
    reasonEl.textContent = `理由：${item.rejectReason}`;
    mainDiv.appendChild(reasonEl);
  }

  li.appendChild(mainDiv);

  // 3. 右側（右揃え・縦2段: 重要度 + 追加した人）
  const metaDiv = document.createElement('div');
  metaDiv.className = 'item-meta';

  const prioritySpan = document.createElement('span');
  prioritySpan.className = `meta-priority is-${item.priority}`;
  prioritySpan.textContent = PRIORITY_LABELS[item.priority] || PRIORITY_LABELS.anytime;
  metaDiv.appendChild(prioritySpan);

  if (item.addedBy.length > 0) {
    const personSpan = document.createElement('span');
    personSpan.className = 'meta-person';
    personSpan.textContent = `（${item.addedBy}）`;
    metaDiv.appendChild(personSpan);
  }

  li.appendChild(metaDiv);

  // 4. 右端: 削除ボタン（「指定なし」または自分の要求のみ）
  if (canEditOrDelete) {
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'delete-btn';
    deleteBtn.dataset.action = 'delete';
    deleteBtn.setAttribute('aria-label', `${item.name}を削除`);
    deleteBtn.innerHTML = SVG_CLOSE;
    li.appendChild(deleteBtn);
  }

  return li;
}

function getAllNormalizedItems() {
  return Object.entries(state.items)
    .filter(([, raw]) => raw && typeof raw === 'object')
    .map(([id, raw]) => normalizeItem(id, raw));
}

function sortActiveByPriority(items) {
  return items.sort((a, b) => {
    const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    if (pDiff !== 0) return pDiff;
    return b.createdAt - a.createdAt;
  });
}

function renderMainRequestsView(allItems) {
  const requestItems = sortActiveByPriority(
    allItems.filter((item) => item.pending && !item.rejected && !item.checked)
  );
  const rejectedItems = allItems
    .filter((item) => item.rejected)
    .sort((a, b) => b.createdAt - a.createdAt);

  const frag = document.createDocumentFragment();
  for (const item of requestItems) {
    frag.appendChild(createItemRowElement(item, { showCategory: true, isRequest: true }));
  }
  requestsListEl.replaceChildren(frag);
  requestsEmptyEl.hidden = requestItems.length > 0;

  if (rejectedItems.length === 0) {
    rejectedSectionEl.hidden = true;
    rejectedListEl.replaceChildren();
  } else {
    rejectedSectionEl.hidden = false;
    rejectedLabelEl.textContent = `却下済み（${rejectedItems.length}件）`;
    rejectedToggleEl.setAttribute('aria-expanded', String(state.rejectedOpen));
    rejectedPanelEl.hidden = !state.rejectedOpen;

    if (state.rejectedOpen) {
      const rejectedFrag = document.createDocumentFragment();
      for (const item of rejectedItems) {
        rejectedFrag.appendChild(createItemRowElement(item, { showCategory: true }));
      }
      rejectedListEl.replaceChildren(rejectedFrag);
    } else {
      rejectedListEl.replaceChildren();
    }
  }

  return requestItems.length;
}

function renderMainPane(tabName, allItems) {
  const els = paneEls[tabName];
  const scoped = allItems.filter((item) => !item.pending);
  const filtered =
    tabName === 'all' ? scoped : scoped.filter((item) => item.category === tabName);

  const activeItems = sortActiveByPriority(
    filtered.filter((item) => !item.checked && !item.rejected)
  );
  const completedItems = filtered
    .filter((item) => item.checked && !item.rejected)
    .sort((a, b) => b.createdAt - a.createdAt);

  const showCategory = tabName === 'all';

  const activeFrag = document.createDocumentFragment();
  for (const item of activeItems) {
    activeFrag.appendChild(createItemRowElement(item, { showCategory }));
  }
  els.activeList.replaceChildren(activeFrag);
  els.emptyMessage.hidden = activeItems.length > 0;

  const isCompletedOpen = Boolean(state.completedOpen[tabName]);
  if (completedItems.length === 0) {
    els.completedSection.hidden = true;
    els.completedList.replaceChildren();
  } else {
    els.completedSection.hidden = false;
    els.completedLabel.textContent = `購入済み（${completedItems.length}件）`;
    els.completedToggle.setAttribute('aria-expanded', String(isCompletedOpen));
    els.completedPanel.hidden = !isCompletedOpen;

    if (isCompletedOpen) {
      const completedFrag = document.createDocumentFragment();
      for (const item of completedItems) {
        completedFrag.appendChild(createItemRowElement(item, { showCategory }));
      }
      els.completedList.replaceChildren(completedFrag);
    } else {
      els.completedList.replaceChildren();
    }
  }

  return activeItems.length;
}

function renderMemberViews(allItems) {
  const currentUser = getSavedUserName();

  // 1. 「リスト」タブ（メインユーザの「すべて」と同じ内容）
  const approvedItems = allItems.filter((item) => !item.pending);
  const activeItems = sortActiveByPriority(
    approvedItems.filter((item) => !item.checked && !item.rejected)
  );
  const completedItems = approvedItems
    .filter((item) => item.checked && !item.rejected)
    .sort((a, b) => b.createdAt - a.createdAt);

  const activeFrag = document.createDocumentFragment();
  for (const item of activeItems) {
    activeFrag.appendChild(createItemRowElement(item, { showCategory: true }));
  }
  memberActiveListEl.replaceChildren(activeFrag);
  memberListEmptyEl.hidden = activeItems.length > 0;

  if (completedItems.length === 0) {
    memberCompletedSectionEl.hidden = true;
    memberCompletedListEl.replaceChildren();
  } else {
    memberCompletedSectionEl.hidden = false;
    memberCompletedLabelEl.textContent = `購入済み（${completedItems.length}件）`;
    memberCompletedToggleEl.setAttribute('aria-expanded', String(state.memberCompletedOpen));
    memberCompletedPanelEl.hidden = !state.memberCompletedOpen;

    if (state.memberCompletedOpen) {
      const compFrag = document.createDocumentFragment();
      for (const item of completedItems) {
        compFrag.appendChild(createItemRowElement(item, { showCategory: true }));
      }
      memberCompletedListEl.replaceChildren(compFrag);
    } else {
      memberCompletedListEl.replaceChildren();
    }
  }

  // 2. 「要求」タブ（自分が要求したもののみ）
  const myRequests = sortActiveByPriority(
    allItems.filter(
      (item) =>
        item.pending &&
        !item.rejected &&
        !item.checked &&
        item.addedBy === currentUser
    )
  );
  const myRejected = allItems
    .filter((item) => item.rejected && item.addedBy === currentUser)
    .sort((a, b) => b.createdAt - a.createdAt);

  const reqFrag = document.createDocumentFragment();
  for (const item of myRequests) {
    reqFrag.appendChild(createItemRowElement(item, { showCategory: true, isRequest: true }));
  }
  memberRequestsListEl.replaceChildren(reqFrag);
  memberRequestsEmptyEl.hidden = myRequests.length > 0;

  if (myRejected.length === 0) {
    memberRejectedSectionEl.hidden = true;
    memberRejectedListEl.replaceChildren();
  } else {
    memberRejectedSectionEl.hidden = false;
    memberRejectedLabelEl.textContent = `却下済み（${myRejected.length}件）`;
    memberRejectedToggleEl.setAttribute('aria-expanded', String(state.memberRejectedOpen));
    memberRejectedPanelEl.hidden = !state.memberRejectedOpen;

    if (state.memberRejectedOpen) {
      const rejFrag = document.createDocumentFragment();
      for (const item of myRejected) {
        rejFrag.appendChild(createItemRowElement(item, { showCategory: true }));
      }
      memberRejectedListEl.replaceChildren(rejFrag);
    } else {
      memberRejectedListEl.replaceChildren();
    }
  }

  // サブユーザ用タブの件数表記更新
  const listTabBtn = memberTabButtons.find((btn) => btn.dataset.memberTab === 'list');
  const reqTabBtn = memberTabButtons.find((btn) => btn.dataset.memberTab === 'requests');
  if (listTabBtn) {
    listTabBtn.textContent =
      activeItems.length > 0
        ? `${MEMBER_TAB_LABELS.list} (${activeItems.length})`
        : MEMBER_TAB_LABELS.list;
  }
  if (reqTabBtn) {
    reqTabBtn.textContent =
      myRequests.length > 0
        ? `${MEMBER_TAB_LABELS.requests} (${myRequests.length})`
        : MEMBER_TAB_LABELS.requests;
  }
}

function render() {
  const allItems = getAllNormalizedItems();

  if (isMainUser()) {
    for (const tabName of TABS) {
      const count = renderMainPane(tabName, allItems);
      const tabBtn = mainTabButtons.find((btn) => btn.dataset.tab === tabName);
      if (tabBtn) {
        tabBtn.textContent =
          count > 0 ? `${TAB_LABELS[tabName]} (${count})` : TAB_LABELS[tabName];
      }
    }

    const requestCount = renderMainRequestsView(allItems);
    requestsCountEl.textContent = requestCount > 99 ? '99+' : String(requestCount);
    requestsCountEl.hidden = requestCount === 0;
  } else {
    renderMemberViews(allItems);
  }

  // シートを開いている間に他端末で変更があった場合も重複判定を最新化
  if (!sheetBackdropEl.hidden) {
    updateDuplicateHint();
  }
}

// ==========================================================================
// タブ切り替え・画面切り替え & 滑らか横スライド（メイン3タブ / サブ2タブ）
// ==========================================================================
function applyTrackPosition(trackEl, indicatorEl, index, animate) {
  const safeIndex = Math.max(0, index);
  trackEl.classList.toggle('is-animating', animate);
  indicatorEl.classList.toggle('is-animating', animate);
  trackEl.style.transform = `translate3d(${-safeIndex * 100}%, 0, 0)`;
  indicatorEl.style.transform = `translate3d(${safeIndex * 100}%, 0, 0)`;
}

function setActiveTab(tabName, animate = true) {
  const nextIndex = TABS.indexOf(tabName);
  if (nextIndex === -1) return;

  state.activeTab = tabName;

  for (const btn of mainTabButtons) {
    const isSelected = btn.dataset.tab === tabName;
    btn.classList.toggle('is-active', isSelected);
    btn.setAttribute('aria-selected', String(isSelected));
  }

  applyTrackPosition(mainTabTrackEl, mainTabIndicatorEl, nextIndex, animate);
}

function setMemberTab(tabName, animate = true) {
  const nextIndex = MEMBER_TABS.indexOf(tabName);
  if (nextIndex === -1) return;

  state.memberTab = tabName;

  for (const btn of memberTabButtons) {
    const isSelected = btn.dataset.memberTab === tabName;
    btn.classList.toggle('is-active', isSelected);
    btn.setAttribute('aria-selected', String(isSelected));
  }

  applyTrackPosition(memberTabTrackEl, memberTabIndicatorEl, nextIndex, animate);
  updateFabVisibility();
}

function applyHintsUI() {
  document.body.classList.toggle('is-hints-off', !state.showHints);
  itemNameInputEl.placeholder = state.showHints ? '例：牛乳' : '';
  itemMemoInputEl.placeholder = state.showHints ? '例：低脂肪じゃない方、2本など' : '';
  confirmReasonInputEl.placeholder = state.showHints ? '却下理由（任意）' : '';
}

function updateFabVisibility() {
  const mainUser = isMainUser();
  const showFab = mainUser ? state.view === 'list' : state.memberTab === 'requests';
  addBtn.hidden = !showFab;
  fabHintEl.hidden = !showFab;
  fabHintEl.textContent = mainUser ? 'ここからリストを追加 ↓' : 'ここから要求を追加 ↓';
}

function applyRoleAndViewUI() {
  const mainUser = isMainUser();
  if (!mainUser) {
    state.view = 'list';
  }

  const isMainRequests = mainUser && state.view === 'requests';

  requestsOpenBtn.hidden = !mainUser;
  mainTabsBarEl.hidden = !mainUser;
  memberTabsBarEl.hidden = mainUser;

  listTopBarEl.hidden = isMainRequests;
  mainListAreaEl.hidden = !mainUser || isMainRequests;
  memberListAreaEl.hidden = mainUser;

  requestsTopBarEl.hidden = !isMainRequests;
  requestsViewEl.hidden = !isMainRequests;

  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', isMainRequests ? '#F1F3F4' : '#202124');
  }

  if (mainUser) {
    applyTrackPosition(mainTabTrackEl, mainTabIndicatorEl, TABS.indexOf(state.activeTab), false);
  } else {
    applyTrackPosition(
      memberTabTrackEl,
      memberTabIndicatorEl,
      MEMBER_TABS.indexOf(state.memberTab),
      false
    );
  }

  updateFabVisibility();
  applyHintsUI();
}

requestsOpenBtn.addEventListener('click', () => {
  if (!isMainUser()) return;
  state.view = 'requests';
  applyRoleAndViewUI();
  render();
});

requestsBackBtn.addEventListener('click', () => {
  state.view = 'list';
  applyRoleAndViewUI();
  render();
});

for (const btn of mainTabButtons) {
  btn.addEventListener('click', () => {
    setActiveTab(btn.dataset.tab, true);
  });
}

for (const btn of memberTabButtons) {
  btn.addEventListener('click', () => {
    setMemberTab(btn.dataset.memberTab, true);
  });
}

function attachSwipeHandler({ viewportEl, trackEl, indicatorEl, tabs, getActiveTab, onSelectTab }) {
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartTime = 0;
  let dragLastDx = 0;
  let dragDirection = null;

  viewportEl.addEventListener(
    'touchstart',
    (e) => {
      if (
        !sheetBackdropEl.hidden ||
        !confirmBackdropEl.hidden ||
        !settingsBackdropEl.hidden ||
        e.touches.length !== 1
      ) {
        return;
      }
      dragStartX = e.touches[0].clientX;
      dragStartY = e.touches[0].clientY;
      dragStartTime = Date.now();
      dragLastDx = 0;
      dragDirection = null;
    },
    { passive: true }
  );

  viewportEl.addEventListener(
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

      e.preventDefault();
      dragLastDx = dx;

      const currentIndex = tabs.indexOf(getActiveTab());
      const paneWidth = viewportEl.clientWidth || window.innerWidth || 1;
      const isAtEdge =
        (currentIndex === 0 && dx > 0) ||
        (currentIndex === tabs.length - 1 && dx < 0);
      const effectiveDx = isAtEdge ? dx * 0.25 : dx;

      trackEl.classList.remove('is-animating');
      indicatorEl.classList.remove('is-animating');
      trackEl.style.transform = `translate3d(${-currentIndex * paneWidth + effectiveDx}px, 0, 0)`;

      const rawIndicator = (currentIndex - effectiveDx / paneWidth) * 100;
      const clampedIndicator = Math.max(0, Math.min((tabs.length - 1) * 100, rawIndicator));
      indicatorEl.style.transform = `translate3d(${clampedIndicator}%, 0, 0)`;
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

    const currentIndex = tabs.indexOf(getActiveTab());
    const paneWidth = viewportEl.clientWidth || window.innerWidth || 1;
    const isFastFlick = Math.abs(dx) > 36 && elapsed < 260;
    const isFarEnough = Math.abs(dx) > paneWidth * 0.22;

    let nextIndex = currentIndex;
    if ((isFastFlick || isFarEnough) && dx < 0 && currentIndex < tabs.length - 1) {
      nextIndex = currentIndex + 1;
    } else if ((isFastFlick || isFarEnough) && dx > 0 && currentIndex > 0) {
      nextIndex = currentIndex - 1;
    }

    onSelectTab(tabs[nextIndex], true);
  }

  viewportEl.addEventListener('touchend', finishSwipe, { passive: true });
  viewportEl.addEventListener('touchcancel', finishSwipe, { passive: true });
}

attachSwipeHandler({
  viewportEl: mainListAreaEl,
  trackEl: mainTabTrackEl,
  indicatorEl: mainTabIndicatorEl,
  tabs: TABS,
  getActiveTab: () => state.activeTab,
  onSelectTab: setActiveTab
});

attachSwipeHandler({
  viewportEl: memberListAreaEl,
  trackEl: memberTabTrackEl,
  indicatorEl: memberTabIndicatorEl,
  tabs: MEMBER_TABS,
  getActiveTab: () => state.memberTab,
  onSelectTab: setMemberTab
});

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

  let foundType = null; // 'active' | 'request'
  for (const [id, raw] of Object.entries(state.items)) {
    if (!raw || raw.checked || raw.rejected) continue;
    if (state.editingId && id === state.editingId) continue;
    if (normalizeNameForCompare(raw.name) === target) {
      foundType = raw.pending ? 'request' : 'active';
      if (foundType === 'active') break;
    }
  }

  if (!foundType) {
    duplicateHintEl.hidden = true;
    return;
  }

  duplicateHintEl.textContent =
    foundType === 'request'
      ? '※すでに要求リストにあります'
      : '※すでに未購入リストにあります';
  duplicateHintEl.hidden = false;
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

// スマホのキーボード表示時も可視領域内に収めてスクロール可能にする（位置は常に上部固定）
function syncSheetViewport() {
  if (sheetBackdropEl.hidden) return;
  const vv = window.visualViewport;
  if (!vv) return;

  sheetBackdropEl.style.top = `${vv.offsetTop}px`;
  sheetBackdropEl.style.height = `${vv.height}px`;
}

function resetSheetViewport() {
  sheetBackdropEl.style.top = '';
  sheetBackdropEl.style.height = '';
}

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncSheetViewport);
  window.visualViewport.addEventListener('scroll', syncSheetViewport);
}

// IME 変換前のひらがな読みを自動記録（独自の漢字でも次回からひらがな検索可能にする）
let currentCompositionKana = '';
let committedReadingBuffer = '';

itemNameInputEl.addEventListener('compositionstart', () => {
  currentCompositionKana = '';
});

itemNameInputEl.addEventListener('compositionupdate', (e) => {
  const text = toHiragana(normalizeNameForCompare(e.data || ''));
  if (text && /^[\u3041-\u3096ーa-z0-9]+$/.test(text)) {
    currentCompositionKana = text;
  }
});

itemNameInputEl.addEventListener('compositionend', () => {
  if (currentCompositionKana) {
    committedReadingBuffer += currentCompositionKana;
    currentCompositionKana = '';
  }
});

itemNameInputEl.addEventListener('input', () => {
  if (!itemNameInputEl.value.trim()) {
    committedReadingBuffer = '';
    currentCompositionKana = '';
  }
  clearSheetFeedback();
  updateDuplicateHint();
  updateHistorySuggestions();
});

historySuggestionsEl.addEventListener('click', (e) => {
  const chip = e.target.closest('.suggestion-chip');
  if (!chip) return;
  const chosen = chip.dataset.value || '';
  // Android IME の未確定文字が残らないよう一度 blur してから値を確定させる
  itemNameInputEl.blur();
  itemNameInputEl.value = chosen;
  committedReadingBuffer = '';
  currentCompositionKana = '';
  hideHistorySuggestions();
  updateDuplicateHint();
});

itemNameInputEl.addEventListener('focus', () => {
  setTimeout(() => {
    syncSheetViewport();
    itemNameInputEl.scrollIntoView({ block: 'nearest' });
  }, 80);
});

itemMemoInputEl.addEventListener('focus', () => {
  setTimeout(() => {
    syncSheetViewport();
    itemMemoInputEl.scrollIntoView({ block: 'nearest' });
  }, 80);
});

function resetAddFormFields() {
  itemNameInputEl.value = '';
  itemMemoInputEl.value = '';
  committedReadingBuffer = '';
  currentCompositionKana = '';
  setChipValue('category', 'food');
  setChipValue('priority', 'urgent');
  duplicateHintEl.hidden = true;
  hideHistorySuggestions();
}

function openAddSheet() {
  state.editingId = null;
  sheetTitleEl.textContent = isMainUser() ? '項目を追加' : '要求を追加';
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
  committedReadingBuffer = '';
  currentCompositionKana = '';
  itemNameInputEl.value = item.name;
  itemMemoInputEl.value = item.memo;

  setChipValue('category', item.category);
  setChipValue('priority', item.priority);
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

  const editingId = state.editingId;
  const memo = itemMemoInputEl.value.trim();
  const category = getChipValue('category') || 'food';
  const priority = getChipValue('priority') || 'urgent';
  const addedBy = getSavedUserName();
  const isRequestAdd = !editingId && addedBy.length > 0;
  const learnedReading = committedReadingBuffer || inferReading(name);

  recordNameHistory({ name, reading: learnedReading });

  if (keepOpen && !editingId) {
    resetAddFormFields();
    showSheetFeedback(
      isRequestAdd ? `「${name}」を要求に追加しました` : `「${name}」を追加しました`
    );
    itemNameInputEl.focus();
  } else {
    closeSheet();
  }

  try {
    if (editingId) {
      await store.update(editingId, {
        name,
        memo,
        category,
        priority
      });
    } else {
      await store.add({
        name,
        memo,
        category,
        priority,
        addedBy,
        checked: false,
        rejected: false,
        pending: isRequestAdd,
        rejectReason: '',
        checkedAt: null,
        rejectedAt: null,
        createdAt: Date.now()
      });
      if (isRequestAdd && !keepOpen) {
        showUndoSnackbar(`「${name}」を要求に追加しました`, null);
      }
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
// ユーザー設定ダイアログ
// ==========================================================================
function renderSettingsUserSelection(value) {
  const chips = settingsUserGroupEl.querySelectorAll('.chip');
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

function renderSettingsHintsSelection(enabled) {
  const target = enabled ? 'on' : 'off';
  for (const chip of settingsHintsGroupEl.querySelectorAll('.chip')) {
    chip.setAttribute('aria-checked', String(chip.dataset.value === target));
  }
}

function renderSettingsAutoDeleteSelection(enabled) {
  const target = enabled ? 'on' : 'off';
  for (const chip of settingsAutoDeleteGroupEl.querySelectorAll('.chip')) {
    chip.setAttribute('aria-checked', String(chip.dataset.value === target));
  }
}

function updateSettingsVisibility() {
  settingsAutoDeleteSectionEl.hidden = !isMainUser();
}

function openSettingsDialog() {
  renderSettingsUserSelection(getSavedUserName());
  renderSettingsHintsSelection(state.showHints);
  renderSettingsAutoDeleteSelection(state.autoDelete);
  updateSettingsVisibility();
  settingsBackdropEl.hidden = false;
}

function closeSettingsDialog() {
  settingsBackdropEl.hidden = true;
}

settingsBtn.addEventListener('click', openSettingsDialog);
settingsCloseBtn.addEventListener('click', closeSettingsDialog);

settingsBackdropEl.addEventListener('click', (e) => {
  if (e.target === settingsBackdropEl) {
    closeSettingsDialog();
  }
});

settingsUserGroupEl.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const value = chip.dataset.value || '';
  saveUserName(value);
  renderSettingsUserSelection(value);
  updateSettingsVisibility();
  applyRoleAndViewUI();
  render();
  if (value === '' && state.autoDelete) {
    runAutoDeleteIfNeeded();
  }
});

settingsHintsGroupEl.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const enabled = chip.dataset.value === 'on';
  state.showHints = enabled;
  saveShowHints(enabled);
  renderSettingsHintsSelection(enabled);
  applyHintsUI();
});

settingsAutoDeleteGroupEl.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const enabled = chip.dataset.value === 'on';
  state.autoDelete = enabled;
  saveAutoDelete(enabled);
  renderSettingsAutoDeleteSelection(enabled);
  if (enabled) {
    runAutoDeleteIfNeeded();
  }
});

// ==========================================================================
// 削除確認・却下理由ダイアログ
// ==========================================================================
function openConfirmDialog(message, onConfirm) {
  confirmMessageEl.textContent = message;
  confirmReasonFieldEl.hidden = true;
  confirmReasonInputEl.value = '';
  confirmOkBtn.textContent = '削除する';
  state.pendingConfirmAction = onConfirm;

  confirmBackdropEl.hidden = false;
  confirmOkBtn.focus();
}

function openRejectDialog(itemName, onReject) {
  confirmMessageEl.textContent = `「${itemName}」の却下理由を入力してください`;
  confirmReasonFieldEl.hidden = false;
  confirmReasonInputEl.value = '';
  confirmOkBtn.textContent = '却下を確定';
  state.pendingConfirmAction = onReject;

  confirmBackdropEl.hidden = false;
  confirmReasonInputEl.focus();
}

function closeConfirmDialog() {
  confirmBackdropEl.hidden = true;
  confirmReasonFieldEl.hidden = true;
  confirmReasonInputEl.value = '';
  state.pendingConfirmAction = null;
}

confirmCancelBtn.addEventListener('click', closeConfirmDialog);

confirmBackdropEl.addEventListener('click', (e) => {
  if (e.target === confirmBackdropEl) {
    closeConfirmDialog();
  }
});

confirmReasonInputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    confirmOkBtn.click();
  }
});

confirmOkBtn.addEventListener('click', async () => {
  const action = state.pendingConfirmAction;
  const reason = confirmReasonInputEl.value.trim();
  closeConfirmDialog();
  if (action) {
    await action(reason);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!confirmBackdropEl.hidden) {
    closeConfirmDialog();
  } else if (!settingsBackdropEl.hidden) {
    closeSettingsDialog();
  } else if (!sheetBackdropEl.hidden) {
    closeSheet();
  } else if (isMainUser() && state.view === 'requests') {
    state.view = 'list';
    applyRoleAndViewUI();
    render();
  }
});

// ==========================================================================
// リスト操作（チェック・編集・削除・承諾・却下・一括削除）
// ==========================================================================
async function handleListClick(e) {
  const actionBtn = e.target.closest('button[data-action]');
  if (!actionBtn) return;

  const row = actionBtn.closest('.item-row');
  if (!row) return;
  const id = row.dataset.id;
  const raw = state.items[id];
  if (!raw) return;

  const item = normalizeItem(id, raw);
  const action = actionBtn.dataset.action;

  // メモの開閉は全ユーザー利用可能
  if (action === 'toggle-memo') {
    const nextExpanded = !state.expandedMemoIds.has(id);
    if (nextExpanded) {
      state.expandedMemoIds.add(id);
    } else {
      state.expandedMemoIds.delete(id);
    }
    for (const memoEl of document.querySelectorAll(`.item-row[data-id="${CSS.escape(id)}"] .item-memo`)) {
      memoEl.classList.toggle('is-expanded', nextExpanded);
      memoEl.setAttribute('aria-expanded', String(nextExpanded));
    }
    return;
  }

  // 編集・削除は「指定なし」または自分の未承諾要求のみ許可
  if (action === 'edit') {
    if (!canEditOrDeleteItem(item)) return;
    openEditSheet(id);
    return;
  }

  if (action === 'delete') {
    if (!canEditOrDeleteItem(item)) return;
    const backup = toPlainItemData(item);
    openConfirmDialog(`「${backup.name}」を削除しますか？`, async () => {
      try {
        await store.removeOne(id);
        showUndoSnackbar(`「${backup.name}」を削除しました`, { [id]: backup });
      } catch {
        state.dbError = '削除に失敗しました。通信状況を確認してください。';
        updateStatusBanner();
      }
    });
    return;
  }

  // 承諾・却下・チェックはメインユーザのみ許可
  if (!isMainUser()) return;

  if (action === 'approve') {
    const backup = toPlainItemData(item);
    try {
      await store.update(id, { pending: false, rejected: false, rejectedAt: null });
      showUndoSnackbar(`「${backup.name}」をリストに追加しました`, { [id]: backup });
    } catch {
      state.dbError = '更新に失敗しました。通信状況を確認してください。';
      updateStatusBanner();
    }
    return;
  }

  if (action === 'reject') {
    const backup = toPlainItemData(item);
    openRejectDialog(backup.name, async (reason) => {
      try {
        await store.update(id, {
          rejected: true,
          checked: false,
          pending: false,
          rejectReason: reason || '',
          checkedAt: null,
          rejectedAt: Date.now()
        });
        showUndoSnackbar(`「${backup.name}」を却下済みに移動しました`, { [id]: backup });
      } catch {
        state.dbError = '更新に失敗しました。通信状況を確認してください。';
        updateStatusBanner();
      }
    });
    return;
  }

  if (action === 'toggle') {
    try {
      if (raw.rejected) {
        const hasPerson = typeof raw.addedBy === 'string' && raw.addedBy.trim().length > 0;
        await store.update(id, {
          rejected: false,
          checked: false,
          pending: hasPerson,
          rejectReason: '',
          checkedAt: null,
          rejectedAt: null
        });
      } else {
        const nextChecked = !raw.checked;
        await store.update(id, {
          checked: nextChecked,
          rejected: false,
          checkedAt: nextChecked ? Date.now() : null
        });
      }
    } catch {
      state.dbError = '更新に失敗しました。通信状況を確認してください。';
      updateStatusBanner();
    }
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
    if (!isMainUser()) return;
    const scoped = getAllNormalizedItems().filter((item) => !item.pending);
    const targetCompleted = (
      tabName === 'all' ? scoped : scoped.filter((item) => item.category === tabName)
    ).filter((item) => item.checked && !item.rejected);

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

// サブユーザ用ビューのイベント登録
memberActiveListEl.addEventListener('click', handleListClick);
memberCompletedListEl.addEventListener('click', handleListClick);
memberRequestsListEl.addEventListener('click', handleListClick);
memberRejectedListEl.addEventListener('click', handleListClick);

memberCompletedToggleEl.addEventListener('click', () => {
  state.memberCompletedOpen = !state.memberCompletedOpen;
  render();
});

memberRejectedToggleEl.addEventListener('click', () => {
  state.memberRejectedOpen = !state.memberRejectedOpen;
  render();
});

// メインユーザ用 要求ビューのイベント登録
requestsListEl.addEventListener('click', handleListClick);
rejectedListEl.addEventListener('click', handleListClick);

rejectedToggleEl.addEventListener('click', () => {
  state.rejectedOpen = !state.rejectedOpen;
  render();
});

clearRejectedBtn.addEventListener('click', () => {
  if (!isMainUser()) return;
  const targetRejected = getAllNormalizedItems().filter((item) => item.rejected);

  if (targetRejected.length === 0) return;

  const backupEntries = {};
  const ids = [];
  for (const item of targetRejected) {
    backupEntries[item.id] = toPlainItemData(item);
    ids.push(item.id);
  }

  openConfirmDialog(`却下済みの${ids.length}件をすべて削除しますか？`, async () => {
    try {
      await store.removeMany(ids);
      showUndoSnackbar(`却下済み${ids.length}件を削除しました`, backupEntries);
    } catch {
      state.dbError = '削除に失敗しました。通信状況を確認してください。';
      updateStatusBanner();
    }
  });
});

// ==========================================================================
// 誤削除防止（元に戻す / Undo スナックバー：スライドで消去可能）
// ==========================================================================
function resetSnackbarTransform() {
  snackbarEl.classList.remove('is-animating');
  snackbarEl.style.transform = '';
  snackbarEl.style.opacity = '';
}

function hideSnackbar() {
  if (state.snackbarTimer) {
    clearTimeout(state.snackbarTimer);
    state.snackbarTimer = null;
  }
  if (state.snackbarDismissTimer) {
    clearTimeout(state.snackbarDismissTimer);
    state.snackbarDismissTimer = null;
  }
  state.lastDeleted = null;
  snackbarEl.hidden = true;
  resetSnackbarTransform();
}

function showUndoSnackbar(message, deletedEntries) {
  if (state.snackbarTimer) {
    clearTimeout(state.snackbarTimer);
  }
  if (state.snackbarDismissTimer) {
    clearTimeout(state.snackbarDismissTimer);
    state.snackbarDismissTimer = null;
  }
  resetSnackbarTransform();
  state.lastDeleted = deletedEntries;
  snackbarTextEl.textContent = message;
  snackbarUndoBtn.hidden = !deletedEntries;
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

// スナックバーを左右・上方向へスライドしてどける操作
let sbStartX = 0;
let sbStartY = 0;
let sbStartTime = 0;
let sbDx = 0;
let sbDy = 0;
let sbDragging = false;
let sbAxis = null; // 'x' | 'y'

snackbarEl.addEventListener(
  'touchstart',
  (e) => {
    if (snackbarEl.hidden || e.touches.length !== 1) return;
    sbStartX = e.touches[0].clientX;
    sbStartY = e.touches[0].clientY;
    sbStartTime = Date.now();
    sbDx = 0;
    sbDy = 0;
    sbDragging = false;
    sbAxis = null;
    snackbarEl.classList.remove('is-animating');
  },
  { passive: true }
);

snackbarEl.addEventListener(
  'touchmove',
  (e) => {
    if (sbStartTime === 0 || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - sbStartX;
    const dy = e.touches[0].clientY - sbStartY;

    if (!sbDragging) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      sbAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if (sbAxis === 'y' && dy > 0) return; // 下方向は無視
      sbDragging = true;
    }

    e.preventDefault();
    e.stopPropagation();
    sbDx = dx;
    sbDy = dy;

    if (sbAxis === 'x') {
      const progress = Math.min(1, Math.abs(dx) / 180);
      snackbarEl.style.transform = `translate3d(${dx}px, 0, 0)`;
      snackbarEl.style.opacity = String(Math.max(0.15, 1 - progress * 0.85));
    } else {
      const clampedDy = Math.min(0, dy);
      const progress = Math.min(1, Math.abs(clampedDy) / 80);
      snackbarEl.style.transform = `translate3d(0, ${clampedDy}px, 0)`;
      snackbarEl.style.opacity = String(Math.max(0.15, 1 - progress * 0.85));
    }
  },
  { passive: false }
);

function finishSnackbarSwipe() {
  if (sbStartTime === 0) return;
  const wasDragging = sbDragging;
  const axis = sbAxis;
  const dx = sbDx;
  const dy = sbDy;
  const elapsed = Date.now() - sbStartTime;

  sbStartTime = 0;
  sbDragging = false;
  sbAxis = null;

  if (!wasDragging) return;

  const dismissHorizontal =
    axis === 'x' && (Math.abs(dx) > 65 || (Math.abs(dx) > 32 && elapsed < 220));
  const dismissUp = axis === 'y' && dy < -28;

  snackbarEl.classList.add('is-animating');

  if (dismissHorizontal || dismissUp) {
    if (state.snackbarTimer) {
      clearTimeout(state.snackbarTimer);
      state.snackbarTimer = null;
    }
    if (dismissHorizontal) {
      snackbarEl.style.transform = `translate3d(${dx > 0 ? '120%' : '-120%'}, 0, 0)`;
    } else {
      snackbarEl.style.transform = 'translate3d(0, -140%, 0)';
    }
    snackbarEl.style.opacity = '0';
    state.snackbarDismissTimer = setTimeout(() => {
      state.snackbarDismissTimer = null;
      hideSnackbar();
    }, 180);
  } else {
    snackbarEl.style.transform = 'translate3d(0, 0, 0)';
    snackbarEl.style.opacity = '1';
  }
}

snackbarEl.addEventListener('touchend', finishSnackbarSwipe, { passive: true });
snackbarEl.addEventListener('touchcancel', finishSnackbarSwipe, { passive: true });

// ==========================================================================
// 3日経過した購入済み・却下済みの自動削除（メインユーザ専用）
// ==========================================================================
async function runAutoDeleteIfNeeded() {
  if (!isMainUser() || !state.autoDelete || state.isRunningAutoDelete) return;

  const now = Date.now();
  const expiredIds = [];

  for (const item of getAllNormalizedItems()) {
    if (!item.checked && !item.rejected) continue;
    const archivedAt = item.rejected
      ? (item.rejectedAt || item.createdAt)
      : (item.checkedAt || item.createdAt);
    if (archivedAt > 0 && now - archivedAt >= AUTO_DELETE_MS) {
      expiredIds.push(item.id);
    }
  }

  if (expiredIds.length === 0) return;

  state.isRunningAutoDelete = true;
  try {
    await store.removeMany(expiredIds);
  } catch {
    // オフライン時などは次回起動・復帰時に再試行
  } finally {
    state.isRunningAutoDelete = false;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    runAutoDeleteIfNeeded();
  }
});

// ==========================================================================
// 起動・Service Worker 登録
// ==========================================================================
state.showHints = loadShowHints();
state.autoDelete = loadAutoDelete();
applyRoleAndViewUI();
updateStatusBanner();

store.subscribe((data, isFromCache = false) => {
  state.items = data || {};
  render();

  if (!isFromCache && !state.hasRunInitialAutoDelete) {
    state.hasRunInitialAutoDelete = true;
    runAutoDeleteIfNeeded();
  }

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
