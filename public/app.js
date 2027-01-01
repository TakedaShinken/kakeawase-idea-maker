const STATUS_LABELS = {
  spark: 'ひらめき',
  warming: '温め中',
  build: '具体化したい',
  done: '実現済み'
};

const state = {
  view: 'ideate',
  wordBank: null,
  mode: '2words', // '2words' | '2words_verb'
  crossCategory: true,
  selectedNounCategories: new Set(),
  selectedVerbCategories: new Set(),
  currentCombo: {
    word1: null,
    word2: null,
    verb: null
  },
  locked: {
    word1: false,
    word2: false,
    verb: false
  },
  promptIndex: 0,
  draftRating: 3,
  draftFavorite: false,
  ideas: [],
  ideasMeta: null,
  dbFilters: {
    q: '',
    status: '',
    mode: '',
    favorite: false,
    tag: '',
    sort: 'newest'
  },
  dictKind: 'noun',
  dictSearch: ''
};

// DOM references
const els = {
  navTabs: document.querySelectorAll('.nav-tab'),
  navIdeaCount: document.getElementById('nav-idea-count'),
  navWordCount: document.getElementById('nav-word-count'),
  introStatsText: document.getElementById('intro-stats-text'),
  views: {
    ideate: document.getElementById('view-ideate'),
    database: document.getElementById('view-database'),
    dictionary: document.getElementById('view-dictionary'),
    ai: document.getElementById('view-ai')
  },
  modeBtns: document.querySelectorAll('[data-mode]'),
  toggleCrossCategory: document.getElementById('toggle-cross-category'),
  btnToggleFilters: document.getElementById('btn-toggle-filters'),
  filterBadge: document.getElementById('filter-badge'),
  filterDrawer: document.getElementById('category-filter-drawer'),
  nounFilterPills: document.getElementById('noun-filter-pills'),
  verbFilterSection: document.getElementById('verb-filter-section'),
  verbFilterPills: document.getElementById('verb-filter-pills'),
  btnClearNounFilter: document.getElementById('btn-clear-noun-filter'),
  btnClearVerbFilter: document.getElementById('btn-clear-verb-filter'),

  wordStage: document.getElementById('word-stage'),
  cardWord1: document.getElementById('card-word1'),
  cardWord2: document.getElementById('card-word2'),
  cardVerb: document.getElementById('card-verb'),
  verbOperator: document.getElementById('verb-operator'),
  word1Text: document.getElementById('word1-text'),
  word1Cat: document.getElementById('word1-category'),
  word2Text: document.getElementById('word2-text'),
  word2Cat: document.getElementById('word2-category'),
  verbText: document.getElementById('verb-text'),
  verbCat: document.getElementById('verb-category'),

  btnRoll: document.getElementById('btn-roll'),
  btnNextPrompt: document.getElementById('btn-next-prompt'),
  brainstormPrompt: document.getElementById('brainstorm-prompt'),

  captureComboPreview: document.getElementById('capture-combo-preview'),
  btnFavoriteDraft: document.getElementById('btn-favorite-draft'),
  ideaForm: document.getElementById('idea-form'),
  ideaTitle: document.getElementById('idea-title'),
  ideaDesc: document.getElementById('idea-description'),
  ideaTags: document.getElementById('idea-tags'),
  ideaStatus: document.getElementById('idea-status'),
  draftRating: document.getElementById('draft-rating'),
  btnSaveAndRoll: document.getElementById('btn-save-and-roll'),
  recentSection: document.getElementById('recent-section'),
  recentIdeasList: document.getElementById('recent-ideas-list'),
  btnGotoDb: document.getElementById('btn-goto-db'),

  dbStatusTabs: document.querySelectorAll('#db-status-tabs .status-tab[data-status]'),
  dbFavFilter: document.getElementById('db-fav-filter'),
  statAll: document.getElementById('stat-all'),
  statSpark: document.getElementById('stat-spark'),
  statWarming: document.getElementById('stat-warming'),
  statBuild: document.getElementById('stat-build'),
  statDone: document.getElementById('stat-done'),
  statFav: document.getElementById('stat-fav'),
  dbSearch: document.getElementById('db-search'),
  dbModeFilter: document.getElementById('db-mode-filter'),
  dbSort: document.getElementById('db-sort'),
  dbTagBar: document.getElementById('db-tag-bar'),
  ideasGrid: document.getElementById('ideas-grid'),
  ideasEmpty: document.getElementById('ideas-empty'),
  btnEmptyIdeate: document.getElementById('btn-empty-ideate'),
  importJsonInput: document.getElementById('import-json-input'),

  metricNouns: document.getElementById('metric-nouns'),
  metricVerbs: document.getElementById('metric-verbs'),
  metricCategories: document.getElementById('metric-categories'),
  metricCombos: document.getElementById('metric-combos'),
  customWordForm: document.getElementById('custom-word-form'),
  cwKind: document.getElementById('cw-kind'),
  cwWord: document.getElementById('cw-word'),
  cwCategory: document.getElementById('cw-category'),
  dictTabBtns: document.querySelectorAll('[data-dict-kind]'),
  dictSearch: document.getElementById('dict-search'),
  dictCategoriesList: document.getElementById('dict-categories-list'),

  aiMcpUrl: document.getElementById('ai-mcp-url'),
  aiMcpConfig: document.getElementById('ai-mcp-config'),
  btnCopyMcpUrl: document.getElementById('btn-copy-mcp-url'),
  btnCopyMcpConfig: document.getElementById('btn-copy-mcp-config'),
  aiRollMode: document.getElementById('ai-roll-mode'),
  aiRollCount: document.getElementById('ai-roll-count'),
  aiLockedWord: document.getElementById('ai-locked-word'),
  btnAiRoll: document.getElementById('btn-ai-roll'),
  btnCopyAiJson: document.getElementById('btn-copy-ai-json'),
  aiJsonOutput: document.getElementById('ai-json-output'),

  editModal: document.getElementById('edit-modal'),
  editIdeaForm: document.getElementById('edit-idea-form'),
  editIdeaId: document.getElementById('edit-idea-id'),
  editComboLabel: document.getElementById('edit-combo-label'),
  editTitle: document.getElementById('edit-title'),
  editDesc: document.getElementById('edit-description'),
  editTags: document.getElementById('edit-tags'),
  editStatus: document.getElementById('edit-status'),
  editRating: document.getElementById('edit-rating'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  btnCancelModal: document.getElementById('btn-cancel-modal'),

  toast: document.getElementById('toast'),
  footerDbBadge: document.getElementById('footer-db-badge')
};

let toastTimer = null;
function showToast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle('is-error', isError);
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 3000);
}

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `APIエラー (${res.status})`);
  }
  return data;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatJapaneseLargeNumber(num) {
  if (num >= 100_000_000) {
    return `${(num / 100_000_000).toFixed(1)}億通り+`;
  }
  if (num >= 10_000) {
    return `${Math.floor(num / 10_000).toLocaleString()}万通り+`;
  }
  return `${num.toLocaleString()}通り`;
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

function switchView(target) {
  state.view = target;
  els.navTabs.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === target);
  });
  Object.entries(els.views).forEach(([key, section]) => {
    section.classList.toggle('is-active', key === target);
  });
  if (target === 'database') {
    loadIdeas();
  } else if (target === 'dictionary') {
    renderDictionary();
  } else if (target === 'ai') {
    renderAiView();
  }
}

// ============================================================================
// Word Bank & Rolling
// ============================================================================

async function loadWordBank() {
  state.wordBank = await apiFetch('/api/words');
  const { stats } = state.wordBank;

  els.navWordCount.textContent = stats.totalWords.toLocaleString();
  els.introStatsText.textContent = `${stats.nounCategoryCount}分野・${stats.nounCount.toLocaleString()}語の名詞と${stats.verbCategoryCount}分野・${stats.verbCount.toLocaleString()}語の動詞`;

  els.metricNouns.textContent = `${stats.nounCount.toLocaleString()}語`;
  els.metricVerbs.textContent = `${stats.verbCount.toLocaleString()}語`;
  els.metricCategories.textContent = `${stats.nounCategoryCount + stats.verbCategoryCount}分野`;
  els.metricCombos.textContent = formatJapaneseLargeNumber(stats.threePartCombinations);

  renderFilterPills();
  populateCustomWordCategories();
  if (state.view === 'dictionary') {
    renderDictionary();
  }
}

function renderFilterPills() {
  if (!state.wordBank) return;

  els.nounFilterPills.innerHTML = state.wordBank.nounCategories
    .map((cat) => {
      const selected = state.selectedNounCategories.has(cat.id);
      return `<button type="button" class="cat-pill ${selected ? 'is-selected' : ''}" data-filter-noun="${escapeHtml(cat.id)}">${escapeHtml(cat.name)} (${cat.words.length})</button>`;
    })
    .join('');

  els.verbFilterPills.innerHTML = state.wordBank.verbCategories
    .map((cat) => {
      const selected = state.selectedVerbCategories.has(cat.id);
      return `<button type="button" class="cat-pill ${selected ? 'is-selected-verb' : ''}" data-filter-verb="${escapeHtml(cat.id)}">${escapeHtml(cat.name)} (${cat.words.length})</button>`;
    })
    .join('');

  updateFilterBadge();
}

function updateFilterBadge() {
  const nCount = state.selectedNounCategories.size;
  const vCount = state.mode === '2words_verb' ? state.selectedVerbCategories.size : 0;
  if (nCount === 0 && vCount === 0) {
    els.filterBadge.textContent = '全分野';
  } else {
    const parts = [];
    if (nCount > 0) parts.push(`名詞${nCount}`);
    if (vCount > 0) parts.push(`動詞${vCount}`);
    els.filterBadge.textContent = parts.join(' / ');
  }
}

function pickRandomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function animateSlots(slots) {
  const map = {
    word1: els.cardWord1,
    word2: els.cardWord2,
    verb: els.cardVerb
  };
  for (const s of slots) {
    const card = map[s];
    if (!card) continue;
    card.classList.remove('is-rolling');
    void card.offsetWidth;
    card.classList.add('is-rolling');
    card.addEventListener(
      'animationend',
      () => card.classList.remove('is-rolling'),
      { once: true }
    );
  }
}

function renderCombination() {
  const { word1, word2, verb } = state.currentCombo;
  const isVerbMode = state.mode === '2words_verb';

  els.wordStage.classList.toggle('mode-2words-verb', isVerbMode);
  els.wordStage.classList.toggle('mode-2words', !isVerbMode);
  els.cardVerb.hidden = !isVerbMode;
  els.verbOperator.hidden = !isVerbMode;
  els.verbFilterSection.hidden = !isVerbMode;

  if (word1) {
    els.word1Text.textContent = word1.word;
    els.word1Cat.textContent = word1.categoryName;
  }
  if (word2) {
    els.word2Text.textContent = word2.word;
    els.word2Cat.textContent = word2.categoryName;
  }
  if (isVerbMode && verb) {
    els.verbText.textContent = verb.word;
    els.verbCat.textContent = verb.categoryName;
  }

  // Update lock UI
  for (const slot of ['word1', 'word2', 'verb']) {
    const locked = state.locked[slot];
    const card = document.getElementById(`card-${slot}`);
    const btn = document.getElementById(`btn-lock-${slot}`);
    if (card) card.classList.toggle('is-locked', locked);
    if (btn) {
      btn.setAttribute('aria-pressed', String(locked));
      btn.querySelector('.action-icon').textContent = locked ? '🔒' : '🔓';
      btn.querySelector('.action-text').textContent = locked ? '固定中' : '固定';
    }
  }

  // Update capture combo summary
  if (word1 && word2) {
    els.captureComboPreview.textContent =
      isVerbMode && verb
        ? `${word1.word} × ${word2.word} を ${verb.word}`
        : `${word1.word} × ${word2.word}`;
  }
}

function rollCombination(singleSlot = null) {
  const bank = state.wordBank;
  if (!bank) return;

  const keepSlot = (s) => {
    if (singleSlot) return s !== singleSlot && Boolean(state.currentCombo[s]);
    return state.locked[s] && Boolean(state.currentCombo[s]);
  };

  const selectedNounIds = [...state.selectedNounCategories];
  const allowedNounCats =
    selectedNounIds.length > 0
      ? bank.nounCategories.filter((c) => selectedNounIds.includes(c.id) && c.words.length > 0)
      : bank.nounCategories.filter((c) => c.words.length > 0);
  const effectiveNounCats = allowedNounCats.length > 0 ? allowedNounCats : bank.nounCategories;
  const flatNouns = effectiveNounCats.flatMap((c) =>
    c.words.map((w) => ({ word: w.word, categoryId: c.id, categoryName: c.name }))
  );

  if (flatNouns.length < 2) {
    showToast('組み合わせを作るには2つ以上の名詞が必要です', true);
    return;
  }

  let word1 = keepSlot('word1') ? state.currentCombo.word1 : null;
  const keptWord2 = keepSlot('word2') ? state.currentCombo.word2 : null;
  if (!word1) {
    const excludedWord = keptWord2?.word || null;
    const excludedCat = state.crossCategory && effectiveNounCats.length > 1 ? keptWord2?.categoryId : null;
    let pool = flatNouns.filter(
      (n) => n.word !== excludedWord && (!excludedCat || n.categoryId !== excludedCat)
    );
    if (pool.length === 0) pool = flatNouns.filter((n) => n.word !== excludedWord);
    word1 = pickRandomItem(pool);
  }

  let word2 = keptWord2;
  if (!word2) {
    let pool = flatNouns.filter((n) => n.word !== word1.word);
    if (state.crossCategory && effectiveNounCats.length > 1) {
      const crossPool = pool.filter((n) => n.categoryId !== word1.categoryId);
      if (crossPool.length > 0) pool = crossPool;
    }
    word2 = pickRandomItem(pool);
  }

  let verb = state.currentCombo.verb;
  if (state.mode === '2words_verb') {
    if (!keepSlot('verb') || !verb) {
      const selectedVerbIds = [...state.selectedVerbCategories];
      const allowedVerbCats =
        selectedVerbIds.length > 0
          ? bank.verbCategories.filter((c) => selectedVerbIds.includes(c.id) && c.words.length > 0)
          : bank.verbCategories.filter((c) => c.words.length > 0);
      const effectiveVerbCats = allowedVerbCats.length > 0 ? allowedVerbCats : bank.verbCategories;
      const flatVerbs = effectiveVerbCats.flatMap((c) =>
        c.words.map((w) => ({ word: w.word, categoryId: c.id, categoryName: c.name }))
      );
      verb = pickRandomItem(flatVerbs);
    }
  } else {
    verb = null;
  }

  const changedSlots = [];
  if (!keepSlot('word1')) changedSlots.push('word1');
  if (!keepSlot('word2')) changedSlots.push('word2');
  if (state.mode === '2words_verb' && !keepSlot('verb')) changedSlots.push('verb');

  state.currentCombo = { word1, word2, verb };
  if (!singleSlot && bank.prompts?.length) {
    els.brainstormPrompt.textContent = pickRandomItem(bank.prompts);
  }

  renderCombination();
  animateSlots(changedSlots);
}

function cyclePrompt() {
  const prompts = state.wordBank?.prompts || [];
  if (prompts.length === 0) return;
  state.promptIndex = (state.promptIndex + 1) % prompts.length;
  els.brainstormPrompt.textContent = prompts[state.promptIndex];
}

// ============================================================================
// Ideas CRUD & Database View
// ============================================================================

function updateDraftStars() {
  els.draftRating.querySelectorAll('.star-btn').forEach((btn) => {
    const val = Number(btn.dataset.rating);
    btn.classList.toggle('is-filled', val <= state.draftRating);
  });
}

function resetDraftForm() {
  els.ideaTitle.value = '';
  els.ideaDesc.value = '';
  els.ideaTags.value = '';
  els.ideaStatus.value = 'spark';
  state.draftRating = 3;
  state.draftFavorite = false;
  els.btnFavoriteDraft.setAttribute('aria-pressed', 'false');
  els.btnFavoriteDraft.textContent = '☆ お気に入り';
  updateDraftStars();
}

async function saveCurrentIdea(andRoll = false) {
  const title = els.ideaTitle.value.trim();
  if (!title) {
    showToast('アイデアのタイトルを入力してください', true);
    els.ideaTitle.focus();
    return;
  }

  const { word1, word2, verb } = state.currentCombo;
  if (!word1 || !word2) return;

  try {
    await apiFetch('/api/ideas', {
      method: 'POST',
      body: JSON.stringify({
        mode: state.mode,
        word1: word1.word,
        word1Category: word1.categoryName,
        word2: word2.word,
        word2Category: word2.categoryName,
        verb: state.mode === '2words_verb' && verb ? verb.word : '',
        verbCategory: state.mode === '2words_verb' && verb ? verb.categoryName : '',
        title,
        description: els.ideaDesc.value.trim(),
        tags: els.ideaTags.value,
        status: els.ideaStatus.value,
        rating: state.draftRating,
        isFavorite: state.draftFavorite
      })
    });

    showToast('アイデアをデータベースに保存しました');
    resetDraftForm();
    await loadIdeas();

    if (andRoll) {
      await rollCombination();
    }
  } catch (err) {
    showToast(err.message, true);
  }
}

function buildIdeaQuery() {
  const params = new URLSearchParams();
  if (state.dbFilters.q) params.set('q', state.dbFilters.q);
  if (state.dbFilters.status) params.set('status', state.dbFilters.status);
  if (state.dbFilters.mode) params.set('mode', state.dbFilters.mode);
  if (state.dbFilters.favorite) params.set('favorite', 'true');
  if (state.dbFilters.tag) params.set('tag', state.dbFilters.tag);
  if (state.dbFilters.sort) params.set('sort', state.dbFilters.sort);
  const qs = params.toString();
  return qs ? `/api/ideas?${qs}` : '/api/ideas';
}

async function loadIdeas() {
  try {
    const data = await apiFetch(buildIdeaQuery());
    state.ideas = data.ideas;
    state.ideasMeta = data.meta;

    els.navIdeaCount.textContent = data.meta.totalCount;
    els.statAll.textContent = data.meta.totalCount;
    els.statSpark.textContent = data.meta.statusCounts.spark;
    els.statWarming.textContent = data.meta.statusCounts.warming;
    els.statBuild.textContent = data.meta.statusCounts.build;
    els.statDone.textContent = data.meta.statusCounts.done;
    els.statFav.textContent = data.meta.favoriteCount;

    const driverLabels = {
      postgres: 'PostgreSQL (永続DB)',
      sqlite: 'SQLite (ローカルDB)',
      json: 'JSONファイル'
    };
    els.footerDbBadge.textContent = `Storage: ${driverLabels[data.meta.driver] || data.meta.driver}`;

    renderTagBar(data.meta.tags);
    renderIdeasGrid();
    renderRecentIdeas();
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderComboBadgeHtml(idea) {
  const w1 = escapeHtml(idea.word1);
  const w2 = escapeHtml(idea.word2);
  if (idea.mode === '2words_verb' && idea.verb) {
    return `<span class="idea-combo-badge">${w1} <span class="op">×</span> ${w2} <span class="verb-part">を ${escapeHtml(idea.verb)}</span></span>`;
  }
  return `<span class="idea-combo-badge">${w1} <span class="op">×</span> ${w2}</span>`;
}

function renderStarsText(rating) {
  const r = Math.min(5, Math.max(1, Number(rating) || 3));
  return '★'.repeat(r) + '☆'.repeat(5 - r);
}

function renderTagBar(tags) {
  if (!tags || tags.length === 0) {
    els.dbTagBar.hidden = true;
    return;
  }
  els.dbTagBar.hidden = false;
  els.dbTagBar.innerHTML =
    `<span class="filter-drawer-title" style="margin-right:0.2rem;">タグ:</span>` +
    tags
      .slice(0, 18)
      .map((t) => {
        const active = state.dbFilters.tag === t.name;
        return `<button type="button" class="tag-chip ${active ? 'is-active' : ''}" data-filter-tag="${escapeHtml(t.name)}">#${escapeHtml(t.name)} (${t.count})</button>`;
      })
      .join('');
}

function renderIdeasGrid() {
  if (state.ideas.length === 0) {
    els.ideasGrid.innerHTML = '';
    els.ideasEmpty.hidden = false;
    const isFiltered = Boolean(
      state.dbFilters.q || state.dbFilters.status || state.dbFilters.mode || state.dbFilters.favorite || state.dbFilters.tag
    );
    els.ideasEmpty.querySelector('.empty-title').textContent = isFiltered
      ? '条件に一致するアイデアが見つかりません'
      : 'まだアイデアが登録されていません';
    els.ideasEmpty.querySelector('.empty-desc').textContent = isFiltered
      ? '検索キーワードや絞り込み条件を変えて試してみてください。'
      : '「発想する」タブでランダムな単語を引き、最初のアイデアを記録してみましょう。';
    return;
  }

  els.ideasEmpty.hidden = true;
  els.ideasGrid.innerHTML = state.ideas
    .map((idea) => {
      const tagsHtml = idea.tags
        .map((t) => `<span class="idea-tag">#${escapeHtml(t)}</span>`)
        .join('');
      return `
        <article class="idea-card" data-idea-id="${escapeHtml(idea.id)}">
          <div class="idea-card-top">
            ${renderComboBadgeHtml(idea)}
            <button type="button" class="idea-fav-btn ${idea.isFavorite ? 'is-fav' : ''}" data-toggle-fav="${escapeHtml(idea.id)}" aria-label="お気に入り切替" title="お気に入り切替">
              ${idea.isFavorite ? '★' : '☆'}
            </button>
          </div>
          <h3 class="idea-card-title">${escapeHtml(idea.title)}</h3>
          ${idea.description ? `<p class="idea-card-desc">${escapeHtml(idea.description)}</p>` : ''}
          ${tagsHtml ? `<div class="idea-card-tags">${tagsHtml}</div>` : ''}
          <div class="idea-card-footer">
            <div class="idea-meta-left">
              <span class="status-badge status-${escapeHtml(idea.status)}">${STATUS_LABELS[idea.status] || idea.status}</span>
              <span class="rating-stars" aria-label="ワクワク度 ${idea.rating}点">${renderStarsText(idea.rating)}</span>
              <span class="idea-date">${formatDate(idea.createdAt)}</span>
            </div>
            <div class="idea-actions">
              <button type="button" class="btn-ghost btn-sm" data-edit-idea="${escapeHtml(idea.id)}">編集</button>
              <button type="button" class="btn-danger-ghost" data-delete-idea="${escapeHtml(idea.id)}">削除</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderRecentIdeas() {
  // Always display top 3 from latest fetched list when no filter, or hide if total is 0
  if (!state.ideasMeta || state.ideasMeta.totalCount === 0) {
    els.recentSection.hidden = true;
    return;
  }
  const recent = state.ideas.slice(0, 3);
  if (recent.length === 0) return;

  els.recentSection.hidden = false;
  els.recentIdeasList.innerHTML = recent
    .map(
      (idea) => `
      <article class="idea-card">
        <div class="idea-card-top">
          ${renderComboBadgeHtml(idea)}
        </div>
        <h3 class="idea-card-title">${escapeHtml(idea.title)}</h3>
        ${idea.description ? `<p class="idea-card-desc">${escapeHtml(idea.description.slice(0, 80))}${idea.description.length > 80 ? '…' : ''}</p>` : ''}
        <div class="idea-card-footer">
          <span class="status-badge status-${escapeHtml(idea.status)}">${STATUS_LABELS[idea.status] || idea.status}</span>
          <span class="idea-date">${formatDate(idea.createdAt)}</span>
        </div>
      </article>
    `
    )
    .join('');
}

function openEditModal(ideaId) {
  const idea = state.ideas.find((i) => i.id === ideaId);
  if (!idea) return;

  els.editIdeaId.value = idea.id;
  els.editComboLabel.textContent =
    idea.mode === '2words_verb' && idea.verb
      ? `${idea.word1} × ${idea.word2} を ${idea.verb}`
      : `${idea.word1} × ${idea.word2}`;
  els.editTitle.value = idea.title;
  els.editDesc.value = idea.description;
  els.editTags.value = idea.tags.join(', ');
  els.editStatus.value = idea.status;
  els.editRating.value = String(idea.rating);

  els.editModal.hidden = false;
  els.editTitle.focus();
}

function closeEditModal() {
  els.editModal.hidden = true;
}

// ============================================================================
// Dictionary View
// ============================================================================

function populateCustomWordCategories() {
  if (!state.wordBank) return;
  const kind = els.cwKind.value;
  const categories = kind === 'verb' ? state.wordBank.verbCategories : state.wordBank.nounCategories;
  const defaultCustomLabel = kind === 'verb' ? 'カスタム動詞（新規）' : 'カスタム名詞（新規）';

  els.cwCategory.innerHTML =
    `<option value="">${defaultCustomLabel}</option>` +
    categories
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
      .join('');
}

function renderDictionary() {
  if (!state.wordBank) return;
  const categories =
    state.dictKind === 'verb' ? state.wordBank.verbCategories : state.wordBank.nounCategories;
  const q = state.dictSearch.trim().toLowerCase();

  const html = categories
    .map((cat) => {
      const catMatches = q && cat.name.toLowerCase().includes(q);
      const filteredWords = q && !catMatches
        ? cat.words.filter((w) => w.word.toLowerCase().includes(q))
        : cat.words;

      if (filteredWords.length === 0) return '';

      const chips = filteredWords
        .map((w) => {
          if (w.isCustom) {
            return `<span class="word-chip is-custom">${escapeHtml(w.word)}<button type="button" class="word-chip-delete" data-del-word="${escapeHtml(w.id)}" title="削除">×</button></span>`;
          }
          return `<span class="word-chip">${escapeHtml(w.word)}</span>`;
        })
        .join('');

      return `
        <article class="dict-cat-card">
          <div class="dict-cat-header">
            <h3 class="dict-cat-name">${escapeHtml(cat.name)}</h3>
            <span class="dict-cat-count">${filteredWords.length}語</span>
          </div>
          <div class="dict-word-chips">${chips}</div>
        </article>
      `;
    })
    .filter(Boolean)
    .join('');

  els.dictCategoriesList.innerHTML =
    html || `<div class="empty-state"><p class="empty-title">該当する単語が見つかりません</p></div>`;
}

// ============================================================================
// Event Listeners
// ============================================================================

els.navTabs.forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});

els.modeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextMode = btn.dataset.mode;
    if (nextMode === state.mode) return;
    state.mode = nextMode;
    els.modeBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.mode === nextMode));
    updateFilterBadge();
    if (nextMode === '2words_verb' && !state.currentCombo.verb) {
      rollCombination('verb');
    } else {
      renderCombination();
    }
  });
});

els.toggleCrossCategory.addEventListener('change', (e) => {
  state.crossCategory = e.target.checked;
});

els.btnToggleFilters.addEventListener('click', () => {
  const isOpen = !els.filterDrawer.hidden;
  els.filterDrawer.hidden = isOpen;
  els.btnToggleFilters.setAttribute('aria-expanded', String(!isOpen));
});

els.nounFilterPills.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-filter-noun]');
  if (!btn) return;
  const id = btn.dataset.filterNoun;
  if (state.selectedNounCategories.has(id)) {
    state.selectedNounCategories.delete(id);
  } else {
    state.selectedNounCategories.add(id);
  }
  renderFilterPills();
});

els.verbFilterPills.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-filter-verb]');
  if (!btn) return;
  const id = btn.dataset.filterVerb;
  if (state.selectedVerbCategories.has(id)) {
    state.selectedVerbCategories.delete(id);
  } else {
    state.selectedVerbCategories.add(id);
  }
  renderFilterPills();
});

els.btnClearNounFilter.addEventListener('click', () => {
  state.selectedNounCategories.clear();
  renderFilterPills();
});

els.btnClearVerbFilter.addEventListener('click', () => {
  state.selectedVerbCategories.clear();
  renderFilterPills();
});

els.wordStage.addEventListener('click', (e) => {
  const lockBtn = e.target.closest('[data-lock]');
  if (lockBtn) {
    const slot = lockBtn.dataset.lock;
    state.locked[slot] = !state.locked[slot];
    renderCombination();
    return;
  }
  const rerollBtn = e.target.closest('[data-reroll]');
  if (rerollBtn) {
    const slot = rerollBtn.dataset.reroll;
    state.locked[slot] = false;
    rollCombination(slot);
  }
});

els.btnRoll.addEventListener('click', () => rollCombination());
els.btnNextPrompt.addEventListener('click', cyclePrompt);

// Spacebar shortcut for shuffling in Ideate view
document.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !els.editModal.hidden) {
    closeEditModal();
    return;
  }
  if (e.code !== 'Space' || state.view !== 'ideate' || !els.editModal.hidden) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
  e.preventDefault();
  rollCombination();
});

// Draft form interactions
els.btnFavoriteDraft.addEventListener('click', () => {
  state.draftFavorite = !state.draftFavorite;
  els.btnFavoriteDraft.setAttribute('aria-pressed', String(state.draftFavorite));
  els.btnFavoriteDraft.textContent = state.draftFavorite ? '★ お気に入り' : '☆ お気に入り';
});

els.draftRating.addEventListener('click', (e) => {
  const btn = e.target.closest('.star-btn');
  if (!btn) return;
  state.draftRating = Number(btn.dataset.rating);
  updateDraftStars();
});

document.querySelectorAll('.quick-tag').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tag = btn.dataset.tag;
    const current = els.ideaTags.value
      .split(/[,、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!current.includes(tag)) {
      current.push(tag);
      els.ideaTags.value = current.join(', ');
    }
  });
});

els.ideaForm.addEventListener('submit', (e) => {
  e.preventDefault();
  saveCurrentIdea(false);
});

els.btnSaveAndRoll.addEventListener('click', () => saveCurrentIdea(true));
els.btnGotoDb.addEventListener('click', () => switchView('database'));
els.btnEmptyIdeate.addEventListener('click', () => switchView('ideate'));

// Database view filters
els.dbStatusTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    state.dbFilters.status = tab.dataset.status;
    els.dbStatusTabs.forEach((t) => t.classList.toggle('is-active', t === tab));
    loadIdeas();
  });
});

els.dbFavFilter.addEventListener('click', () => {
  state.dbFilters.favorite = !state.dbFilters.favorite;
  els.dbFavFilter.setAttribute('aria-pressed', String(state.dbFilters.favorite));
  loadIdeas();
});

let searchDebounce = null;
els.dbSearch.addEventListener('input', (e) => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => {
    state.dbFilters.q = e.target.value;
    loadIdeas();
  }, 180);
});

els.dbModeFilter.addEventListener('change', (e) => {
  state.dbFilters.mode = e.target.value;
  loadIdeas();
});

els.dbSort.addEventListener('change', (e) => {
  state.dbFilters.sort = e.target.value;
  loadIdeas();
});

els.dbTagBar.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-filter-tag]');
  if (!btn) return;
  const tag = btn.dataset.filterTag;
  state.dbFilters.tag = state.dbFilters.tag === tag ? '' : tag;
  loadIdeas();
});

els.ideasGrid.addEventListener('click', async (e) => {
  const favBtn = e.target.closest('[data-toggle-fav]');
  if (favBtn) {
    const id = favBtn.dataset.toggleFav;
    const idea = state.ideas.find((i) => i.id === id);
    if (!idea) return;
    try {
      await apiFetch(`/api/ideas/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isFavorite: !idea.isFavorite })
      });
      await loadIdeas();
    } catch (err) {
      showToast(err.message, true);
    }
    return;
  }

  const editBtn = e.target.closest('[data-edit-idea]');
  if (editBtn) {
    openEditModal(editBtn.dataset.editIdea);
    return;
  }

  const delBtn = e.target.closest('[data-delete-idea]');
  if (delBtn) {
    const id = delBtn.dataset.deleteIdea;
    if (!window.confirm('このアイデアをデータベースから削除しますか？')) return;
    try {
      await apiFetch(`/api/ideas/${id}`, { method: 'DELETE' });
      showToast('アイデアを削除しました');
      await loadIdeas();
    } catch (err) {
      showToast(err.message, true);
    }
  }
});

// Edit modal
els.btnCloseModal.addEventListener('click', closeEditModal);
els.btnCancelModal.addEventListener('click', closeEditModal);
els.editModal.addEventListener('click', (e) => {
  if (e.target === els.editModal) closeEditModal();
});

els.editIdeaForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = els.editIdeaId.value;
  try {
    await apiFetch(`/api/ideas/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: els.editTitle.value.trim(),
        description: els.editDesc.value.trim(),
        tags: els.editTags.value,
        status: els.editStatus.value,
        rating: Number(els.editRating.value)
      })
    });
    closeEditModal();
    showToast('アイデアを更新しました');
    await loadIdeas();
  } catch (err) {
    showToast(err.message, true);
  }
});

// JSON Import
els.importJsonInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const res = await apiFetch('/api/ideas/import', {
      method: 'POST',
      body: JSON.stringify(parsed)
    });
    showToast(`${res.imported}件のアイデアを読み込みました（スキップ: ${res.skipped}件）`);
    await loadIdeas();
  } catch (err) {
    showToast(`インポートに失敗しました: ${err.message}`, true);
  } finally {
    e.target.value = '';
  }
});

// Dictionary view interactions
els.cwKind.addEventListener('change', populateCustomWordCategories);

els.customWordForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const word = els.cwWord.value.trim();
  if (!word) return;
  try {
    await apiFetch('/api/words/custom', {
      method: 'POST',
      body: JSON.stringify({
        kind: els.cwKind.value,
        word,
        categoryId: els.cwCategory.value
      })
    });
    els.cwWord.value = '';
    showToast(`「${word}」を辞書に追加しました`);
    await loadWordBank();
  } catch (err) {
    showToast(err.message, true);
  }
});

els.dictTabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.dictKind = btn.dataset.dictKind;
    els.dictTabBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
    renderDictionary();
  });
});

els.dictSearch.addEventListener('input', (e) => {
  state.dictSearch = e.target.value;
  renderDictionary();
});

els.dictCategoriesList.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-del-word]');
  if (!btn) return;
  const id = btn.dataset.delWord;
  try {
    await apiFetch(`/api/words/custom/${id}`, { method: 'DELETE' });
    showToast('カスタム単語を削除しました');
    await loadWordBank();
  } catch (err) {
    showToast(err.message, true);
  }
});

// ============================================================================
// AI / MCP View (Stateless JSON & Streamable HTTP MCP)
// ============================================================================

let aiInitialized = false;

function getMcpEndpointUrl() {
  return `${window.location.origin}/mcp`;
}

function getMcpConfigText() {
  return JSON.stringify(
    {
      mcpServers: {
        'kakeawase-idea': {
          url: getMcpEndpointUrl()
        }
      }
    },
    null,
    2
  );
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    showToast('コピーに失敗しました。手動で選択してコピーしてください', true);
  }
}

async function runAiJsonRoll() {
  const params = new URLSearchParams({
    mode: els.aiRollMode.value,
    count: els.aiRollCount.value,
    crossCategory: 'true'
  });
  const locked = els.aiLockedWord.value.trim();
  if (locked) params.set('lockedWord1', locked);

  els.aiJsonOutput.textContent = '取得中...';
  try {
    const data = await apiFetch(`/api/roll?${params.toString()}`);
    els.aiJsonOutput.textContent = JSON.stringify(data, null, 2);
  } catch (err) {
    els.aiJsonOutput.textContent = JSON.stringify({ error: err.message }, null, 2);
  }
}

function renderAiView() {
  els.aiMcpUrl.textContent = getMcpEndpointUrl();
  els.aiMcpConfig.textContent = getMcpConfigText();
  if (!aiInitialized) {
    aiInitialized = true;
    runAiJsonRoll();
  }
}

els.btnCopyMcpUrl.addEventListener('click', () => {
  copyText(getMcpEndpointUrl(), 'MCP エンドポイント URL をコピーしました');
});

els.btnCopyMcpConfig.addEventListener('click', () => {
  copyText(getMcpConfigText(), 'MCP 設定 JSON をコピーしました');
});

els.btnAiRoll.addEventListener('click', runAiJsonRoll);

els.btnCopyAiJson.addEventListener('click', () => {
  copyText(els.aiJsonOutput.textContent, 'JSON 出力をコピーしました');
});

// ============================================================================
// Bootstrap
// ============================================================================

async function init() {
  await Promise.all([loadWordBank(), loadIdeas()]);
  await rollCombination();
}

init();
