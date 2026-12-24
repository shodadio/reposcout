/* RepoDigest interface. No framework, no backend, no build step. */
(function () {
  'use strict';

  var Core = window.RepoDigestCore;
  var SEED = window.REPODIGEST_SEED || {};
  if (!Core) {
    document.body.innerHTML = '<p style="padding:24px;font-family:sans-serif">RepoDigest could not load its data layer.</p>';
    return;
  }

  var TIER_ORDER = Core.TIER_ORDER.slice();
  var TIERS = {};
  Core.TIER_ORDER.forEach(function (key) {
    TIERS[key] = { label: Core.TIERS[key].label, description: Core.TIERS[key].description };
  });
  var TABS = [
    { key: 'feed', label: 'Daily Feed', short: 'Feed', icon: 'feed' },
    { key: 'weekly', label: 'Weekly', short: 'Weekly', icon: 'calendar' },
    { key: 'notes', label: 'Notes', short: 'Notes', icon: 'note' },
    { key: 'liked', label: 'Liked', short: 'Liked', icon: 'heart' },
    { key: 'saved', label: 'Saved', short: 'Saved', icon: 'bookmark' },
    { key: 'archived', label: 'Archived', short: 'Archived', icon: 'archive' },
    { key: 'videos', label: 'Videos', short: 'Videos', icon: 'video' },
    { key: 'import', label: 'Import / Feed', short: 'Import', icon: 'plus' },
    { key: 'settings', label: 'Settings', short: 'Settings', icon: 'gear' }
  ];
  var PAGE_TITLES = {
    feed: 'Daily Feed', weekly: 'Weekly', notes: 'Notes', liked: 'Liked', saved: 'Saved', archived: 'Archived', videos: 'Videos', import: 'Import / Feed', settings: 'Settings'
  };

  var state = null;
  var ui = {
    tab: 'feed',
    selectedDate: null,
    tier: 'all',
    sort: 'newest',
    query: '',
    openNotes: new Set(),
    weeklyTier: 'all',
    triageQueries: { liked: '', saved: '', archived: '' },
    pasteFormat: 'json',
    pasteText: '',
    pasteNotice: null,
    manualNotice: null
  };
  var syncStatus = 'builtin';
  var syncError = '';
  var activeSync = null;
  var pendingBackup = null;
  var modalReturnFocus = null;
  var toastTimer = null;
  var toastSeq = 0;
  var storageWarned = false;
  var FEED_DISCONNECTED_KEY = Core.STORAGE_KEY + '_feed_disconnected';

  var ICONS = {
    feed: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h10M7 17h6"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/>',
    bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/>',
    archive: '<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4"/>',
    restore: '<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5"/>',
    video: '<rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none"/>',
    play: '<path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
    plus: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/>',
    sync: '<path d="M3 12a9 9 0 0 1 9-9 9.8 9.8 0 0 1 6.7 2.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.8 9.8 0 0 1-6.7-2.7L3 16"/><path d="M8 16H3v5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
    auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" stroke="none"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    external: '<path d="M7 17 17 7M8 7h9v9"/>',
    download: '<path d="M12 4v11m0 0 4-4m-4 4-4-4M5 20h14"/>',
    code: '<path d="m8 9-4 3 4 3M16 9l4 3-4 3M14 5l-4 14"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8 13h8M8 17h5"/>',
    zip: '<path d="M5 4h14v16H5z"/><path d="M10 4v2h4v2h-4v2h4v2h-4v2h4v2h-4"/>',
    note: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    sort: '<path d="M7 4v16m0 0-3-3m3 3 3-3M17 20V4m0 0-3 3m3-3 3 3"/>',
    pin: '<path d="M12 17v5"/><path d="M9 11V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v6l2 3v1H7v-1z"/>',
    gear: '<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7V20a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    trash: '<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M10 11v6M14 11v6"/>',
    lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    alert: '<path d="M12 4 3 20h18z"/><path d="M12 10v4M12 17h.01"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    inbox: '<path d="M4 5h16v14H4z"/><path d="M4 14h5l1.5 2h3L15 14h5"/>',
    upload: '<path d="M12 16V4m0 0L8 8m4-4 4 4M5 20h14"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    terminal: '<path d="m5 7 5 5-5 5M12 17h7"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5M3 17l9 5 9-5"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>'
  };

  function icon(name, extraClass) {
    var body = ICONS[name] || '';
    return '<svg class="icon' + (extraClass ? ' ' + extraClass : '') + '" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function $(id) { return document.getElementById(id); }

  function plural(count, singular, pluralForm) {
    return count === 1 ? singular : (pluralForm || singular + 's');
  }

  function parseDateOnly(iso) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!match) return null;
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  function formatDateOnly(iso, options) {
    var date = parseDateOnly(iso);
    if (!date) return iso ? String(iso) : '';
    return new Intl.DateTimeFormat('en-US', options).format(date);
  }

  function formatFullDate(iso, options) {
    var opts = { weekday: 'long', month: 'long', day: 'numeric' };
    if (!options || options.year !== false) opts.year = 'numeric';
    return formatDateOnly(iso, opts);
  }

  function formatShortDate(iso) {
    return formatDateOnly(iso, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function timeAgo(iso) {
    var stamp = Date.parse(iso || '');
    if (isNaN(stamp)) return '';
    var diff = Math.max(0, Date.now() - stamp);
    if (diff < 60000) return 'just now';
    var minutes = Math.floor(diff / 60000);
    if (minutes < 60) return minutes + ' min ago';
    var hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + ' ' + plural(hours, 'hour') + ' ago';
    var days = Math.floor(hours / 24);
    if (days < 14) return days + ' ' + plural(days, 'day') + ' ago';
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(stamp));
  }

  function formatDateTime(iso) {
    var stamp = Date.parse(iso || '');
    if (isNaN(stamp)) return '';
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(stamp));
  }

  function searchKey(value) {
    return String(value === null || value === undefined ? '' : value)
      .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /* ---------- State, persistence, theme ---------- */

  function readLocal(key) {
    try { return window.localStorage.getItem(key); } catch (error) { return null; }
  }

  function writeLocal(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (error) {
      if (!storageWarned) {
        storageWarned = true;
        window.setTimeout(function () {
          showToast('Local storage is blocked or full. Changes will last for this session only.', true);
        }, 0);
      }
      return false;
    }
  }

  function syncCategories() {
    var list = Core.normalizeCategories(state && state.categories);
    TIER_ORDER.length = 0;
    Object.keys(TIERS).forEach(function (key) { delete TIERS[key]; });
    list.forEach(function (cat) {
      TIER_ORDER.push(cat.key);
      TIERS[cat.key] = { label: cat.label, description: cat.description || '' };
    });
  }

  function saveUiPrefs() {
    state.ui = state.ui || {};
    state.ui.tab = ui.tab;
    state.ui.date = ui.selectedDate === 'all' ? 'all' : (Core.normalizeDate(ui.selectedDate) || 'all');
    state.ui.tier = ui.tier;
    state.ui.sortBy = ui.sort;
  }

  function restoreUiPrefs() {
    var saved = state.ui || {};
    ui.tab = saved.tab && PAGE_TITLES[saved.tab] ? saved.tab : 'feed';
    ui.tier = saved.tier === 'all' || TIER_ORDER.indexOf(saved.tier) !== -1 ? saved.tier : 'all';
    ui.sort = Core.SORTS.indexOf(saved.sortBy) !== -1 ? saved.sortBy : 'newest';
    ui.selectedDate = saved.date === 'all' ? 'all' : (Core.normalizeDate(saved.date || '') || 'all');
  }

  function saveState() {
    if (!state) return false;
    syncCategories();
    saveUiPrefs();
    return writeLocal(Core.STORAGE_KEY, JSON.stringify(Core.pruneHistory(state)));
  }

  function loadState() {
    function readAndNormalize(raw) {
      if (!raw) return null;
      try { return Core.normalizeState(JSON.parse(raw)); } catch (error) { return null; }
    }

    var raw = readLocal(Core.STORAGE_KEY);
    var saved = null;
    if (raw) {
      saved = readAndNormalize(raw);
      if (!saved) writeLocal(Core.STORAGE_KEY + '_damaged_' + Date.now(), raw);
    }
    if (!saved) {
      for (var i = 0; i < Core.LEGACY_KEYS.length; i += 1) {
        saved = readAndNormalize(readLocal(Core.LEGACY_KEYS[i]));
        if (saved) break;
      }
    }
    if (!saved) return Core.createSeedState(SEED);
    saved.liveFeedUrl = Core.migrateFeedUrl(saved.liveFeedUrl, SEED.liveFeedUrl);
    if (!saved.liveFeedUrl && SEED.liveFeedUrl && readLocal(FEED_DISCONNECTED_KEY) !== '1') {
      saved.liveFeedUrl = SEED.liveFeedUrl;
    }
    return saved;
  }

  function themePreference() {
    if (state.theme === 'dark') return 'dark';
    if (state.theme === 'auto') return 'auto';
    return 'light';
  }

  function systemPrefersDark() {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function resolveTheme() {
    var preference = themePreference();
    if (preference === 'auto') return systemPrefersDark() ? 'dark' : 'light';
    return preference;
  }

  function applyTheme() {
    var theme = resolveTheme();
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0D1512' : '#143D33');
    updateThemeButtons();
  }

  function updateThemeButtons() {
    var preference = themePreference();
    var options = document.querySelectorAll('[data-action="set-theme"]');
    for (var i = 0; i < options.length; i += 1) {
      var active = options[i].getAttribute('data-theme') === preference;
      options[i].classList.toggle('is-active', active);
      options[i].setAttribute('aria-pressed', String(active));
    }
  }

  function setTheme(theme) {
    if (theme !== 'light' && theme !== 'dark' && theme !== 'auto') return;
    state.theme = theme;
    applyTheme();
    saveState();
  }

  function onSystemThemeChange() {
    if (themePreference() === 'auto') applyTheme();
  }

  /* ---------- Catalog helpers ---------- */

  function getDates() {
    var set = new Set();
    state.digests.forEach(function (d) { if (Core.normalizeDate(d.date)) set.add(d.date); });
    state.repos.forEach(function (r) { if (Core.normalizeDate(r.date)) set.add(r.date); });
    state.videos.forEach(function (v) { if (Core.normalizeDate(v.date)) set.add(v.date); });
    return Array.from(set).sort(function (a, b) { return b.localeCompare(a); });
  }

  function latestDate() {
    return getDates()[0] || null;
  }

  function ensureSelectedDate() {
    var dates = getDates();
    if (!ui.selectedDate || (ui.selectedDate !== 'all' && dates.indexOf(ui.selectedDate) === -1)) {
      ui.selectedDate = dates[0] || 'all';
    }
  }

  function digestTitleFor(date) {
    for (var i = 0; i < state.digests.length; i += 1) {
      if (state.digests[i].date === date) return state.digests[i].title || Core.DEFAULT_TITLE;
    }
    return Core.DEFAULT_TITLE;
  }

  function matchesQuery(repo, query) {
    if (!query) return true;
    var haystack = [repo.name, repo.background, repo.problem_solved, repo.judgement, repo.note].join('\n');
    return searchKey(haystack).indexOf(query) !== -1;
  }

  function activeReposForDate(date) {
    return state.repos.filter(function (repo) {
      return !repo.archived && (date === 'all' || repo.date === date);
    });
  }

  function videosForDate(date) {
    return state.videos.map(function (video, index) { return { video: video, index: index }; }).filter(function (row) {
      return date === 'all' || row.video.date === date;
    }).sort(function (a, b) {
      return b.video.date.localeCompare(a.video.date) || a.index - b.index;
    }).map(function (row) { return row.video; });
  }

  function countByTier(repos) {
    var counts = {};
    TIER_ORDER.forEach(function (tier) { counts[tier] = 0; });
    repos.forEach(function (repo) {
      if (Object.prototype.hasOwnProperty.call(counts, repo.tier)) counts[repo.tier] += 1;
    });
    return counts;
  }

  function sortByDateDesc(list) {
    return list.map(function (repo, index) { return { repo: repo, index: index }; }).sort(function (a, b) {
      return b.repo.date.localeCompare(a.repo.date) || a.index - b.index;
    }).map(function (row) { return row.repo; });
  }

  var SORT_LABELS = {
    'newest': 'Newest date',
    'easy-first': 'Install ease: Easy first',
    'hard-first': 'Install ease: Hard first'
  };

  function easeRank(repo) {
    var index = Core.EASES.indexOf(repo.install_ease);
    return index === -1 ? Core.EASES.length : index;
  }

  function sortFeedRepos(list) {
    var ordered;
    if (ui.sort === 'easy-first' || ui.sort === 'hard-first') {
      var known = Core.EASES.length;
      var easyFirst = ui.sort === 'easy-first';
      ordered = list.map(function (repo, index) { return { repo: repo, index: index }; }).sort(function (a, b) {
        var rankA = easeRank(a.repo);
        var rankB = easeRank(b.repo);
        if (rankA !== rankB) {
          if (rankA === known) return 1;
          if (rankB === known) return -1;
          return easyFirst ? rankA - rankB : rankB - rankA;
        }
        return b.repo.date.localeCompare(a.repo.date) || a.index - b.index;
      }).map(function (row) { return row.repo; });
    } else {
      ordered = sortByDateDesc(list);
    }
    return ordered.map(function (repo, index) { return { repo: repo, index: index }; }).sort(function (a, b) {
      return (a.repo.pinned ? 0 : 1) - (b.repo.pinned ? 0 : 1) || a.index - b.index;
    }).map(function (row) { return row.repo; });
  }

  function syncSortSelect() {
    var select = $('sort-select');
    if (select && select.value !== ui.sort) select.value = ui.sort;
  }

  function setSort(sort) {
    ui.sort = Core.SORTS.indexOf(sort) === -1 ? 'newest' : sort;
    saveState();
    syncSortSelect();
  }

  function findRepo(id) {
    for (var i = 0; i < state.repos.length; i += 1) {
      if (state.repos[i].id === id) return state.repos[i];
    }
    return null;
  }

  function getFilteredBaseRepos() {
    var query = searchKey(ui.query.trim());
    return activeReposForDate(ui.selectedDate).filter(function (repo) {
      return matchesQuery(repo, query);
    });
  }

  /* ---------- Sync status chrome ---------- */

  function getSyncDisplay() {
    var hasUrl = !!state.liveFeedUrl;
    if (syncStatus === 'syncing') {
      return { key: 'syncing', long: 'Syncing\u2026', short: 'Syncing\u2026', title: 'Checking your live feed', headerLabel: 'Syncing\u2026', bannerButton: 'Syncing\u2026', bannerTitle: 'Syncing your live feed\u2026', bannerDetail: 'New repos and roundups merge without duplicates.', bannerIcon: 'sync', bannerIconClass: 'is-spinning' };
    }
    if (syncStatus === 'synced') {
      return { key: 'synced', long: 'Synced', short: 'Synced', title: state.lastSyncedAt ? 'Last synced ' + formatDateTime(state.lastSyncedAt) : 'Synced with your live feed', headerLabel: 'Sync now', bannerButton: 'Sync again', bannerTitle: 'Synced with your live feed.', bannerDetail: state.lastSyncedAt ? 'Last checked ' + formatDateTime(state.lastSyncedAt) + '.' : 'Your feed is up to date.', bannerIcon: 'check', bannerIconClass: '' };
    }
    if (hasUrl && syncStatus === 'offline') {
      return { key: 'offline', long: 'Offline / Built-in digests', short: 'Offline', title: syncError ? 'Live feed offline. ' + syncError : 'Live feed unreachable. Saved and built-in digests are showing.', headerLabel: 'Sync now', bannerButton: 'Try again', bannerTitle: 'The live feed is offline.', bannerDetail: 'Using built-in and saved digests. ' + (syncError || 'Check the feed URL in Import / Feed.'), bannerIcon: 'alert', bannerIconClass: '' };
    }
    return { key: 'builtin', long: 'Using built-in digests', short: 'Built-in', title: 'No live feed URL is set. Built-in digests are showing.', headerLabel: 'Sync now', bannerButton: 'Auto-sync', bannerTitle: 'Built-in digests are showing.', bannerDetail: 'Add a live feed URL in Import / Feed to pull your own daily digest.', bannerIcon: 'info', bannerIconClass: '' };
  }

  function syncPillMarkup() {
    var info = getSyncDisplay();
    var marker = info.key === 'syncing' ? '<span class="spinner" aria-hidden="true"></span>' : '<span class="sync-dot" aria-hidden="true"></span>';
    return '<div class="sync-pill is-' + info.key + '" title="' + esc(info.title) + '" role="status" aria-label="Sync status: ' + esc(info.long) + '">' + marker +
      '<span class="sync-long">' + esc(info.long) + '</span><span class="sync-short">' + esc(info.short) + '</span></div>';
  }

  function updateSyncChrome() {
    var slot = $('sync-pill-slot');
    if (slot) slot.innerHTML = syncPillMarkup();
    var headerBtn = $('sync-now-btn');
    if (headerBtn) {
      var info = getSyncDisplay();
      var syncing = syncStatus === 'syncing';
      headerBtn.disabled = syncing;
      headerBtn.classList.toggle('is-spinning', syncing);
      headerBtn.title = syncing ? 'Checking your live feed' : 'Check your live feed now';
      headerBtn.setAttribute('aria-label', syncing ? 'Syncing live feed' : 'Sync live feed now');
      var label = headerBtn.querySelector('.btn-label');
      if (label) label.textContent = info.headerLabel;
    }
    updateSyncBanner();
    updateImportFeedStatus();
  }

  function updateSyncBanner() {
    var slot = $('sync-banner-slot');
    if (!slot) return;
    var info = getSyncDisplay();
    slot.innerHTML = '<span class="sync-banner-icon">' + icon(info.bannerIcon, info.bannerIconClass) + '</span>' +
      '<p class="sync-banner-text"><strong>' + esc(info.bannerTitle) + '</strong> ' + esc(info.bannerDetail) + '</p>' +
      '<button type="button" class="btn btn-soft btn-small" data-action="sync-now"' + (syncStatus === 'syncing' ? ' disabled' : '') + '>' +
      (syncStatus === 'syncing' ? '<span class="inline-spinner" aria-hidden="true"></span>' : icon('sync', 'icon-small')) + '<span>' + esc(info.bannerButton) + '</span></button>';
  }

  function renderFeedStatusBox() {
    var info = getSyncDisplay();
    var title = '';
    var detail = '';
    var statusIcon = 'info';
    var extraClass = '';
    if (info.key === 'syncing') {
      title = 'Checking your live feed\u2026';
      detail = state.liveFeedUrl;
      extraClass = 'is-spinning';
    } else if (info.key === 'synced') {
      title = 'Last sync succeeded';
      detail = (state.lastSyncedAt ? timeAgo(state.lastSyncedAt) : 'Just now') + '. ' + state.liveFeedUrl;
      statusIcon = 'check';
    } else if (info.key === 'offline') {
      title = 'Last sync failed';
      detail = (syncError || 'The feed could not be reached.') + ' Saved and built-in digests are still showing.';
      statusIcon = 'alert';
    } else {
      title = 'No live feed connected';
      detail = 'Built-in starter digests are showing. Add a raw JSON URL above to pull your own.';
    }
    return '<div class="feed-status is-' + info.key + '"><span class="feed-status-icon ' + extraClass + '">' + (info.key === 'syncing' ? '<span class="spinner" aria-hidden="true"></span>' : icon(statusIcon)) + '</span><div><strong>' + esc(title) + '</strong><span>' + esc(detail) + '</span></div></div>';
  }

  function updateImportFeedStatus() {
    var box = $('feed-status-box');
    if (!box) return;
    box.innerHTML = renderFeedStatusBox();
    var disconnect = document.querySelector('[data-action="clear-feed-url"]');
    if (disconnect) disconnect.hidden = !state.liveFeedUrl;
  }

  /* ---------- Toasts and modal ---------- */

  function showToast(message, isError, action) {
    var root = $('toast-root');
    if (!root) return;
    var seq = ++toastSeq;
    var actionMarkup = action
      ? '<button type="button" class="toast-action" data-action="' + esc(action.action) + '" data-id="' + esc(action.id) + '">' + esc(action.label) + '</button>'
      : '';
    root.innerHTML = '<div class="toast' + (isError ? ' is-error' : '') + (action ? ' has-action' : '') + '" role="' + (isError ? 'alert' : 'status') + '"><span class="toast-icon">' + icon(isError ? 'alert' : 'check') + '</span><span>' + esc(message) + '</span>' + actionMarkup + '</div>';
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      if (toastSeq !== seq) return;
      var toast = root.firstElementChild;
      if (!toast) return;
      toast.classList.add('is-leaving');
      window.setTimeout(function () { if (toastSeq === seq) root.innerHTML = ''; }, 180);
    }, isError || action ? 5200 : 3000);
  }

  function openModal(html) {
    var root = $('modal-root');
    modalReturnFocus = document.activeElement && document.activeElement.focus ? document.activeElement : null;
    root.innerHTML = html;
    root.hidden = false;
    root.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    var target = root.querySelector('[data-autofocus]') || root.querySelector('button');
    if (target) {
      window.setTimeout(function () {
        try { target.focus(); } catch (error) { /* focus is optional */ }
      }, 30);
    }
  }

  function closeModal() {
    var root = $('modal-root');
    if (!root || root.hidden) return;
    root.hidden = true;
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
    document.body.classList.remove('modal-open');
    pendingBackup = null;
    if (modalReturnFocus && document.contains(modalReturnFocus)) {
      try { modalReturnFocus.focus({ preventScroll: true }); } catch (error) { /* focus is optional */ }
    }
    modalReturnFocus = null;
  }

  function backupModalMarkup(backup) {
    var notes = backup.repos.filter(function (repo) { return repo.note && repo.note.trim(); }).length;
    var archived = backup.repos.filter(function (repo) { return repo.archived; }).length;
    return '<div class="modal-backdrop" data-modal-backdrop></div>' +
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-copy">' +
      '<span class="modal-icon" aria-hidden="true">' + icon('upload') + '</span>' +
      '<h3 id="modal-title">Replace this dashboard?</h3>' +
      '<p id="modal-copy">This backup holds <strong>' + backup.repos.length + ' ' + plural(backup.repos.length, 'repo') + '</strong>, ' + backup.videos.length + ' ' + plural(backup.videos.length, 'roundup') + ', and ' + notes + ' ' + plural(notes, 'note') + ', with ' + archived + ' archived. Importing replaces everything in this browser, including current likes, saves, and notes.</p>' +
      '<div class="modal-actions"><button type="button" class="btn btn-ghost" data-modal-action="cancel" data-autofocus>Cancel</button><button type="button" class="btn btn-danger" data-modal-action="confirm-backup">Replace dashboard</button></div>' +
      '</div>';
  }

  function handleBackupFile(file) {
    if (!file) return;
    var message = $('backup-message');
    if (message) message.hidden = true;
    function fail(text) {
      if (message) {
        message.textContent = text;
        message.hidden = false;
      }
    }
    if (file.size > 15 * 1024 * 1024) {
      fail('That file is larger than 15 MB. Choose a RepoDigest backup exported from this app.');
      return;
    }
    file.text().then(function (text) {
      var parsed;
      try { parsed = JSON.parse(text); } catch (error) { throw new Error('That file is not valid JSON.'); }
      var looksLikeCatalog = parsed && typeof parsed === 'object' && !Array.isArray(parsed) && (Array.isArray(parsed.repos) || Array.isArray(parsed.videos));
      if (!looksLikeCatalog) throw new Error('That file is not a RepoDigest backup. Choose a backup exported from this app.');
      var backup = Core.normalizeState(parsed);
      if (!backup) throw new Error('That backup could not be read.');
      pendingBackup = backup;
      openModal(backupModalMarkup(backup));
    }).catch(function (error) {
      fail(error && error.message ? error.message : 'That backup could not be read.');
    });
  }

  function confirmBackupImport() {
    if (!pendingBackup) { closeModal(); return; }
    var backup = pendingBackup;
    closeModal();
    cancelActiveSync();
    state = backup;
    state.liveFeedUrl = Core.migrateFeedUrl(state.liveFeedUrl, SEED.liveFeedUrl);
    syncCategories();
    restoreUiPrefs();
    ui.query = '';
    ui.openNotes = new Set();
    ui.pasteText = '';
    ui.pasteFormat = 'json';
    ui.pasteNotice = null;
    ui.manualNotice = null;
    ui.roundupsOpen = state.ui ? state.ui.roundupsOpen !== false : true;
    ensureSelectedDate();
    syncError = '';
    syncStatus = state.liveFeedUrl ? 'syncing' : 'builtin';
    if (!state.liveFeedUrl) writeLocal(FEED_DISCONNECTED_KEY, '1');
    saveState();
    applyTheme();
    renderShell();
    renderMain();
    window.scrollTo(0, 0);
    showToast('Backup restored. Your dashboard is back.');
    if (state.liveFeedUrl) syncFeed({ auto: true });
  }

  function exportBackup() {
    var backup = Core.makeBackup(state);
    var blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'repodigest-backup-' + Core.todayISO() + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    showToast('Backup downloaded.');
  }

  function notesMarkdown() {
    var noted = sortByDateDesc(state.repos.filter(function (repo) { return repo.note && repo.note.trim(); }));
    if (!noted.length) return '';
    var lines = ['# RepoDigest notes', ''];
    noted.forEach(function (repo) {
      lines.push('## ' + repo.name);
      lines.push('');
      if (repo.github_url) {
        lines.push(repo.github_url);
        lines.push('');
      }
      lines.push(repo.note.trim());
      lines.push('');
    });
    return lines.join('\n');
  }

  function exportNotes() {
    var markdown = notesMarkdown();
    if (!markdown) {
      showToast('No notes to export yet. Add a note on a card first.');
      return;
    }
    var blob = new Blob([markdown], { type: 'text/markdown' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'repodigest-notes-' + Core.todayISO() + '.md';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    showToast('Notes downloaded as Markdown.');
  }

  /* ---------- Live feed sync ---------- */

  function mergeSummary(merged, includeUpdated) {
    var parts = [];
    var added = merged.added || {};
    var updated = merged.updated || {};
    if (added.repos) parts.push(added.repos + ' new ' + plural(added.repos, 'repo'));
    if (includeUpdated !== false && updated.repos) parts.push(updated.repos + ' updated ' + plural(updated.repos, 'repo'));
    if (added.videos) parts.push(added.videos + ' new ' + plural(added.videos, 'roundup'));
    if (includeUpdated !== false && updated.videos) parts.push(updated.videos + ' updated ' + plural(updated.videos, 'roundup'));
    if (!parts.length) parts.push('nothing new');
    return parts.join(', ');
  }

  function cancelActiveSync() {
    if (!activeSync) return;
    var old = activeSync;
    activeSync = null;
    try { old.controller.abort(); } catch (error) { /* already finished */ }
  }

  async function syncFeed(options) {
    options = options || {};
    if (!state.liveFeedUrl) {
      if (options.manual) {
        switchTab('import');
        window.setTimeout(function () {
          var input = $('feed-url');
          if (input) {
            input.focus();
            if (input.scrollIntoView) input.scrollIntoView({ block: 'center' });
          }
        }, 50);
        showToast('Add a live feed URL first. Built-in digests are showing.');
      }
      return;
    }

    var url = state.liveFeedUrl;
    if (activeSync) {
      if (activeSync.url === url) return;
      cancelActiveSync();
    }

    var controller = new AbortController();
    var token = { controller: controller, url: url };
    activeSync = token;
    syncStatus = 'syncing';
    syncError = '';
    updateSyncChrome();
    var timeoutId = null;

    try {
      timeoutId = window.setTimeout(function () {
        try { controller.abort(); } catch (error) { /* already finished */ }
      }, 12000);

      var response = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'Accept': 'application/json, text/plain, */*' }
      });
      if (activeSync !== token || state.liveFeedUrl !== url) return;
      if (!response.ok) throw new Error('The feed returned HTTP ' + response.status + '.');

      var data;
      try { data = await response.json(); } catch (error) { throw new Error('The feed did not return valid JSON.'); }
      if (activeSync !== token || state.liveFeedUrl !== url) return;

      var incoming = Core.normalizeFeed(data, { categories: state.categories });
      if (!incoming.repos.length && !incoming.videos.length) throw new Error('The feed has no repos or videos.');

      var latestBefore = latestDate();
      var merged = Core.mergeCatalogs(state, incoming);
      state.repos = merged.repos;
      state.videos = merged.videos;
      state.digests = merged.digests;
      state.lastSyncedAt = new Date().toISOString();
      var latestAfter = latestDate();
      if (ui.selectedDate === latestBefore && latestAfter) ui.selectedDate = latestAfter;
      ensureSelectedDate();
      saveState();

      syncStatus = 'synced';
      syncError = '';
      renderShell();
      if (ui.tab !== 'import') renderMain();

      var changed = merged.added.repos + merged.added.videos + merged.updated.repos + merged.updated.videos > 0;
      showToast(changed ? 'Live feed synced: ' + mergeSummary(merged) + '.' : 'Live feed checked. You are already up to date.');
    } catch (error) {
      if (activeSync !== token || state.liveFeedUrl !== url) return;
      var message = 'The feed could not be reached.';
      if (error && error.name === 'AbortError') message = 'The feed took too long to answer.';
      else if (error && error.message) message = error.message;
      syncError = message;
      syncStatus = 'offline';
      activeSync = null;
      updateSyncChrome();
      showToast('Live feed unavailable. ' + message + ' Saved digests are still here.', true);
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (activeSync === token) activeSync = null;
    }
  }

  function submitLiveFeed() {
    var input = $('feed-url');
    var raw = input ? input.value.trim() : '';
    var errorEl = $('feed-form-error');
    if (errorEl) errorEl.hidden = true;
    if (input) input.removeAttribute('aria-invalid');

    var url = '';
    if (raw) {
      url = Core.normalizeFeedUrl(raw);
      if (!url) {
        if (errorEl) {
          errorEl.textContent = 'Enter a full http or https URL to a raw JSON feed.';
          errorEl.hidden = false;
        }
        if (input) {
          input.setAttribute('aria-invalid', 'true');
          input.focus();
        }
        return;
      }
    }

    var previous = state.liveFeedUrl;
    if (!url) {
      if (!previous) {
        showToast('No live feed is connected. Built-in digests are showing.');
        return;
      }
      disconnectFeed();
      return;
    }

    state.liveFeedUrl = url;
    if (previous !== url) state.lastSyncedAt = null;
    syncError = '';
    saveState();
    syncFeed({ manual: true, fromSettings: true });
  }

  function disconnectFeed() {
    cancelActiveSync();
    writeLocal(FEED_DISCONNECTED_KEY, '1');
    state.liveFeedUrl = '';
    state.lastSyncedAt = null;
    syncStatus = 'builtin';
    syncError = '';
    saveState();
    renderShell();
    if (ui.tab === 'import' || ui.tab === 'settings') renderMain();
    showToast('Live feed disconnected. Using built-in digests.');
  }

  /* ---------- Shell and shared markup ---------- */

  function navCounts() {
    return {
      feed: state.repos.filter(function (repo) { return !repo.archived; }).length,
      liked: state.repos.filter(function (repo) { return repo.liked && !repo.archived; }).length,
      saved: state.repos.filter(function (repo) { return repo.saved && !repo.archived; }).length,
      archived: state.repos.filter(function (repo) { return repo.archived; }).length,
      videos: state.videos.length
    };
  }

  function renderShell() {
    var title = PAGE_TITLES[ui.tab] || PAGE_TITLES.feed;
    var pageTitle = $('page-title');
    if (pageTitle) pageTitle.textContent = title;
    document.title = title + ' | RepoDigest';

    var railDate = $('rail-date');
    if (railDate) railDate.textContent = formatFullDate(Core.todayISO(), { year: false });

    var counts = navCounts();
    var nav = $('rail-nav');
    if (nav) {
      nav.innerHTML = TABS.map(function (tab) {
        var active = ui.tab === tab.key;
        var count = Object.prototype.hasOwnProperty.call(counts, tab.key) ? counts[tab.key] : null;
        return '<button type="button" class="nav-item' + (active ? ' is-active' : '') + '" data-nav="' + tab.key + '" aria-label="' + esc(tab.label) + '"' + (active ? ' aria-current="page"' : '') + '>' +
          '<span class="nav-icon">' + icon(tab.icon) + '</span>' +
          '<span class="nav-label"><span class="nav-label-full">' + esc(tab.label) + '</span><span class="nav-label-short">' + esc(tab.short) + '</span></span>' +
          (count !== null ? '<span class="nav-count">' + count + '</span>' : '') + '</button>';
      }).join('');
    }

    var foot = $('rail-foot');
    if (foot) {
      foot.innerHTML = '<div class="rail-note"><span class="rail-note-icon">' + icon('lock') + '</span><div><strong>Just on this device</strong><p>Your notes and triage stay in this browser. No account and no server.</p></div></div>';
    }

    updateSyncChrome();
    updateThemeButtons();
  }

  function emptyMarkup(options) {
    return '<div class="empty-state' + (options.compact ? ' is-compact' : '') + '">' +
      '<span class="empty-icon">' + icon(options.icon || 'inbox') + '</span>' +
      '<h3>' + esc(options.title) + '</h3>' +
      '<p>' + esc(options.body) + '</p>' +
      (options.actions ? '<div class="empty-actions">' + options.actions + '</div>' : '') + '</div>';
  }

  function pageIntro(title, copy) {
    return '<header class="page-intro"><h2>' + esc(title) + '</h2><p>' + esc(copy) + '</p></header>';
  }

  function youTubeId(url) {
    try {
      var parsed = new URL(url);
      var host = parsed.hostname.replace(/^www\./, '').toLowerCase();
      var id = '';
      if (host === 'youtu.be') id = parsed.pathname.split('/').filter(Boolean)[0] || '';
      else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
        if (parsed.pathname === '/watch') id = parsed.searchParams.get('v') || '';
        else {
          var match = /^\/(?:shorts|embed|live)\/([^/?#]+)/.exec(parsed.pathname);
          if (match) id = match[1];
        }
      }
      return /^[A-Za-z0-9_-]{6,}$/.test(id) ? id : '';
    } catch (error) {
      return '';
    }
  }

  function videoCardMarkup(video, large) {
    var ytId = youTubeId(video.url);
    var thumb = ytId ? 'https://i.ytimg.com/vi/' + ytId + '/hqdefault.jpg' : '';
    var fallback = (video.channel || video.title || '?').replace(/^@/, '').trim().charAt(0).toUpperCase() || '?';
    return '<a class="video-card' + (large ? ' is-large' : '') + '" href="' + esc(video.url) + '" target="_blank" rel="noopener noreferrer" title="Open on YouTube">' +
      '<span class="video-thumb"><span class="video-fallback" aria-hidden="true">' + esc(fallback) + '</span>' +
      (thumb ? '<img class="thumb-img" src="' + esc(thumb) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') +
      '<span class="play-badge" aria-hidden="true">' + icon('play') + '</span></span>' +
      '<span class="video-info"><span class="video-channel">' + esc(video.channel || 'YouTube') + '</span>' +
      '<span class="video-title">' + esc(video.title) + '</span>' +
      '<span class="video-watch">Watch on YouTube' + icon('external', 'icon-small') + '</span></span></a>';
  }

  function renderHero() {
    var date = ui.selectedDate;
    var repos = activeReposForDate(date);
    var total = repos.length;
    var counts = countByTier(repos);
    var roundupCount = videosForDate(date).length;
    var allDates = getDates();
    var dateLabel = date === 'all' ? 'All editions' : formatFullDate(date);
    var editionLabel = date === 'all'
      ? allDates.length + ' ' + plural(allDates.length, 'digest') + ' on file'
      : digestTitleFor(date);

    var segments = TIER_ORDER.filter(function (tier) { return counts[tier] > 0; }).map(function (tier) {
      return '<span class="shortlist-seg" data-tier="' + tier + '" style="flex:' + counts[tier] + ' 1 0"></span>';
    }).join('');
    if (!segments) segments = '<span class="shortlist-seg is-empty"></span>';

    var rows = TIER_ORDER.map(function (tier) {
      return '<li><span class="shortlist-dot" data-tier="' + tier + '"></span><span class="shortlist-name">' + esc(TIERS[tier].label) + '</span><strong>' + counts[tier] + '</strong></li>';
    }).join('');

    return '<section class="hero" aria-labelledby="hero-title">' +
      '<div class="hero-copy"><p class="hero-date"><span>' + esc(dateLabel) + '</span><span class="hero-date-rule" aria-hidden="true"></span><span class="hero-edition">' + esc(editionLabel) + '</span></p>' +
      '<h2 id="hero-title">Less hype. More tools worth your time.</h2>' +
      '<p class="hero-lede">A short, opinionated read on the repos that crossed the desk, sorted by how likely you are to use them before lunch.</p></div>' +
      '<aside class="shortlist" aria-label="Repos in this edition by tier">' +
      '<div class="shortlist-head"><h3>' + (date === 'all' ? 'Across all editions' : 'In this edition') + '</h3><span>' + total + ' ' + plural(total, 'repo') + '</span></div>' +
      '<div class="shortlist-bar" aria-hidden="true">' + segments + '</div>' +
      '<ul class="shortlist-list">' + rows + '</ul>' +
      '<p class="shortlist-foot">' + roundupCount + ' ' + plural(roundupCount, 'roundup') + ' for this view</p></aside></section>';
  }

  function renderRoundupsBar() {
    var date = ui.selectedDate;
    var videos = videosForDate(date);
    var where = date === 'all' ? 'across all dates' : 'for ' + formatShortDate(date);
    var sub = videos.length ? videos.length + ' ' + plural(videos.length, 'roundup') + ' ' + where : 'No roundups tracked ' + (date === 'all' ? 'yet' : 'for this date');
    var open = ui.roundupsOpen;
    var body = '';
    if (videos.length) {
      body = '<div class="roundup-grid">' + videos.map(function (video) { return videoCardMarkup(video, false); }).join('') + '</div>';
    } else {
      body = '<div class="roundups-empty"><span>No roundups added for this date. The daily GitHub feed publishes repos only; add videos in JSON through Import / Feed.</span>' +
        '<button type="button" class="text-link" data-nav="videos">Open Videos</button></div>';
    }
    return '<section class="roundups' + (open ? ' is-open' : '') + '" aria-label="YouTube influencer roundups">' +
      '<button type="button" class="roundups-head" data-action="toggle-roundups" aria-expanded="' + open + '" aria-controls="roundups-body">' +
      '<span class="roundups-icon">' + icon('video') + '</span>' +
      '<span class="roundups-headtext"><span class="roundups-title">YouTube roundups</span><span class="roundups-sub">' + esc(sub) + '</span></span>' +
      '<span class="roundups-chevron" aria-hidden="true">' + icon('chevron') + '</span></button>' +
      '<div id="roundups-body" class="roundups-body"' + (open ? '' : ' hidden') + '>' + body + '</div></section>';
  }

  /* ---------- Repo cards and feed results ---------- */

  function renderRepoCard(repo) {
    var tierDef = TIERS[repo.tier] || TIERS['intellectually-interesting'];
    var id = esc(repo.id);
    var liked = repo.liked === true;
    var saved = repo.saved === true;
    var archived = repo.archived === true;
    var pinned = repo.pinned === true;
    var note = typeof repo.note === 'string' ? repo.note : '';
    var hasNote = note.trim().length > 0;
    var noteOpen = ui.openNotes.has(repo.id);
    var ease = repo.install_ease || 'Moderate';
    var easeClass = ease.toLowerCase();
    var repoPart = repo.name.indexOf('/') !== -1 ? repo.name.split('/').pop() : repo.name;
    var stamp = (repoPart || '?').charAt(0).toUpperCase();

    var links = [];
    if (repo.github_url) links.push('<a class="link-chip is-primary" href="' + esc(repo.github_url) + '" target="_blank" rel="noopener noreferrer" title="Open the repository on GitHub">' + icon('code') + '<span>GitHub</span></a>');
    if (repo.readme_url) links.push('<a class="link-chip" href="' + esc(repo.readme_url) + '" target="_blank" rel="noopener noreferrer" title="Open the README">' + icon('file') + '<span>README</span></a>');
    if (repo.download_url) links.push('<a class="link-chip" href="' + esc(repo.download_url) + '" target="_blank" rel="noopener noreferrer" title="Open the latest release">' + icon('download') + '<span>Download</span></a>');
    if (repo.zip_url) links.push('<a class="link-chip" href="' + esc(repo.zip_url) + '" target="_blank" rel="noopener noreferrer" title="Download the main branch as a ZIP">' + icon('zip') + '<span>Source ZIP</span></a>');
    if (repo.source_video_url) links.push('<a class="link-chip is-video" href="' + esc(repo.source_video_url) + '" target="_blank" rel="noopener noreferrer" title="Open the source video">' + icon('play') + '<span>Source video</span></a>');

    var notePanel = '<div class="note-panel" id="note-panel-' + id + '">' +
      '<label class="sr-only" for="note-' + id + '">Personal note for ' + id + '</label>' +
      '<textarea id="note-' + id + '" class="note-textarea" data-note-input="' + id + '" rows="2" placeholder="What do you want to remember about this one?">' + esc(note) + '</textarea>' +
      '<div class="note-foot"><span class="note-status">' + (hasNote ? 'Saved locally' : 'Type to add a note. It saves as you type.') + '</span></div></div>';

    var noteClosed = hasNote ? '<button type="button" class="note-preview" data-action="toggle-note" data-id="' + id + '" title="Open your note">' +
      '<span class="note-preview-label">Your note</span><span class="note-preview-text">' + esc(note.replace(/\s+/g, ' ').trim()) + '</span></button>' : '';

    return '<article class="repo-card" data-tier="' + esc(repo.tier) + '" data-id="' + id + '" aria-labelledby="repo-title-' + id + '">' +
      '<div class="repo-head"><div class="repo-stamp" aria-hidden="true">' + esc(stamp) + '</div>' +
      '<div class="repo-title-group"><h4 class="repo-name" id="repo-title-' + id + '">' + esc(repo.name) + '</h4>' +
      '<div class="repo-meta"><span class="tier-badge">' + esc(tierDef.label) + '</span>' +
      '<span class="ease-badge ease-' + esc(easeClass) + '" title="Install and run ease: ' + esc(ease) + '"><span class="ease-dot" aria-hidden="true"></span>' + esc(ease) + '</span>' +
      '<span class="repo-date">' + esc(formatShortDate(repo.date)) + '</span>' +
      (pinned ? '<span class="pin-mark" title="Pinned to the top of its tier" aria-label="Pinned">' + icon('pin') + '</span>' : '') +
      '</div></div></div>' +

      '<div class="repo-body"><div class="copy-grid">' +
      '<div class="copy-block"><div class="copy-label">' + icon('layers') + '<span>Background</span></div><p class="copy-text">' + esc(repo.background) + '</p></div>' +
      '<div class="copy-block"><div class="copy-label">' + icon('target') + '<span>Problem solved</span></div><p class="copy-text">' + esc(repo.problem_solved) + '</p></div></div>' +
      (repo.install_note ? '<div class="install-line">' + icon('terminal') + '<p><strong>Setup:</strong> ' + esc(repo.install_note) + '</p></div>' : '') +
      '<div class="judgement"><span class="judgement-mark" aria-hidden="true">\u201c</span><div><div class="judgement-label">Hardnosed judgement</div><p>' + esc(repo.judgement) + '</p></div></div></div>' +

      (links.length ? '<div class="repo-links" role="group" aria-label="Links for ' + id + '">' + links.join('') + '</div>' : '') +

      '<div class="repo-actions" role="group" aria-label="Triage for ' + id + '">' +
      '<button type="button" class="action-btn' + (liked ? ' is-liked' : '') + '" data-action="like" data-id="' + id + '" aria-pressed="' + liked + '" title="' + (liked ? 'Remove like' : 'Like this repo') + '">' + icon('heart') + '<span>Like</span></button>' +
      '<button type="button" class="action-btn' + (saved ? ' is-saved' : '') + '" data-action="save" data-id="' + id + '" aria-pressed="' + saved + '" title="' + (saved ? 'Remove from Saved' : 'Save for later') + '">' + icon('bookmark') + '<span>Save</span></button>' +
      '<button type="button" class="action-btn' + (archived ? ' is-archived' : '') + '" data-action="archive" data-id="' + id + '" title="' + (archived ? 'Restore to Daily Feed' : 'Archive this repo') + '">' + icon(archived ? 'restore' : 'archive') + '<span>' + (archived ? 'Restore' : 'Archive') + '</span></button>' +
      '<button type="button" class="action-btn' + (noteOpen || hasNote ? ' has-note' : '') + '" data-action="toggle-note" data-id="' + id + '" aria-expanded="' + noteOpen + '"' + (noteOpen ? ' aria-controls="note-panel-' + id + '"' : '') + ' title="' + (noteOpen ? 'Hide personal note' : (hasNote ? 'Edit personal note' : 'Add a personal note')) + '">' + icon('note') + '<span>Note</span>' + (hasNote && !noteOpen ? '<span class="note-dot" aria-hidden="true"></span>' : '') + '</button>' +
      '<button type="button" class="action-btn' + (pinned ? ' is-pinned' : '') + '" data-action="pin" data-id="' + id + '" aria-pressed="' + pinned + '" title="' + (pinned ? 'Unpin this repo' : 'Pin to the top of its tier') + '">' + icon('pin') + '<span>' + (pinned ? 'Unpin' : 'Pin') + '</span></button>' +
      (repo.github_url ? '<button type="button" class="action-btn" data-action="copy-link" data-id="' + id + '" title="Copy the GitHub link" aria-label="Copy the GitHub link for ' + esc(repo.name) + '">' + icon('copy') + '<span>Copy link</span></button>' : '') +
      '<button type="button" class="action-btn action-danger" data-action="delete-repo" data-id="' + id + '" title="Delete this repo from your dashboard" aria-label="Delete ' + esc(repo.name) + '">' + icon('trash') + '<span>Delete</span></button>' +
      '</div>' +
      (noteOpen ? notePanel : noteClosed) + '</article>';
  }

  function tierPillsMarkup(baseRepos, selectedTier, actionName) {
    var counts = countByTier(baseRepos);
    var selected = selectedTier || ui.tier;
    var action = actionName || 'set-tier';
    var pills = [{ key: 'all', label: 'All', count: baseRepos.length, tier: '' }].concat(TIER_ORDER.map(function (tier) {
      return { key: tier, label: TIERS[tier].label, count: counts[tier], tier: tier };
    }));
    return pills.map(function (pill) {
      var active = selected === pill.key;
      return '<button type="button" class="tier-pill' + (active ? ' is-active' : '') + '" data-action="' + action + '" data-tier="' + pill.key + '" aria-pressed="' + active + '">' +
        (pill.tier ? '<span class="pill-dot" aria-hidden="true"></span>' : '') +
        '<span>' + esc(pill.label) + '</span><span class="pill-count">' + pill.count + '</span></button>';
    }).join('');
  }

  function emptyResultsMarkup(baseRepos) {
    var query = ui.query.trim();
    var hasTier = ui.tier !== 'all';
    if (!query && !hasTier && baseRepos.length === 0) {
      var activeTotal = state.repos.filter(function (repo) { return !repo.archived; }).length;
      if (activeTotal === 0) {
        return emptyMarkup({
          icon: 'inbox',
          title: 'No active repos yet.',
          body: 'Everything is archived or this edition is empty. Add a repo or import a digest in Import / Feed.',
          actions: '<button type="button" class="btn btn-primary" data-nav="import">Open Import / Feed</button>'
        });
      }
      return emptyMarkup({
        icon: 'calendar',
        title: 'No active repos in this edition.',
        body: 'Everything from this date may be archived. Pick another edition or show all dates.',
        actions: '<button type="button" class="btn btn-primary" data-action="show-all-dates">Show all dates</button>'
      });
    }

    var body;
    var scope = ui.selectedDate === 'all' ? 'your catalog' : 'this edition';
    if (query && hasTier) body = 'Nothing in ' + scope + ' matches \u201c' + query + '\u201d in ' + TIERS[ui.tier].label + '. Try a shorter search or clear the filters.';
    else if (query) body = 'Nothing in ' + scope + ' matches \u201c' + query + '\u201d. Try a shorter search or clear the filters.';
    else body = 'There are no repos in ' + TIERS[ui.tier].label + ' for ' + scope + '. Try another tier or clear the filters.';
    return emptyMarkup({
      icon: 'search',
      title: 'No repos match these filters.',
      body: body,
      actions: '<button type="button" class="btn btn-primary" data-action="clear-filters">Clear filters</button>'
    });
  }

  function renderFeedResultsMarkup(baseRepos) {
    var visible = baseRepos.filter(function (repo) { return ui.tier === 'all' || repo.tier === ui.tier; });
    if (!visible.length) return emptyResultsMarkup(baseRepos);

    var groups = {};
    TIER_ORDER.forEach(function (tier) { groups[tier] = []; });
    sortFeedRepos(visible).forEach(function (repo) {
      if (!groups[repo.tier]) groups[repo.tier] = [];
      groups[repo.tier].push(repo);
    });

    return TIER_ORDER.filter(function (tier) { return groups[tier].length > 0; }).map(function (tier) {
      var def = TIERS[tier];
      return '<section class="tier-section" data-tier="' + tier + '" aria-labelledby="tier-' + tier + '">' +
        '<div class="tier-head"><span class="tier-dot" aria-hidden="true"></span>' +
        '<div class="tier-heading"><h3 id="tier-' + tier + '">' + esc(def.label) + '</h3><p>' + esc(def.description) + '</p></div>' +
        '<span class="tier-count" aria-label="' + groups[tier].length + ' repos">' + groups[tier].length + '</span></div>' +
        '<div class="tier-list">' + groups[tier].map(renderRepoCard).join('') + '</div></section>';
    }).join('');
  }

  function feedSummaryText(baseRepos) {
    var visible = baseRepos.filter(function (repo) { return ui.tier === 'all' || repo.tier === ui.tier; });
    return 'Showing ' + visible.length + ' of ' + baseRepos.length + ' ' + plural(baseRepos.length, 'repo') + '.';
  }

  function renderFeedControls() {
    var dates = getDates();
    if (!state.repos.length) return '';
    var current = dates.indexOf(ui.selectedDate) !== -1 ? ui.selectedDate : 'all';
    var options = '<option value="all"' + (current === 'all' ? ' selected' : '') + '>All dates</option>' + dates.map(function (date) {
      var count = activeReposForDate(date).length;
      return '<option value="' + date + '"' + (current === date ? ' selected' : '') + '>' + esc(formatShortDate(date) + ' (' + count + ')') + '</option>';
    }).join('');
    var base = getFilteredBaseRepos();
    var sortOptions = Core.SORTS.map(function (sort) {
      return '<option value="' + sort + '"' + (ui.sort === sort ? ' selected' : '') + '>' + esc(SORT_LABELS[sort] || sort) + '</option>';
    }).join('');
    return '<div class="feed-controls">' +
      '<div class="control-row">' +
      '<label class="date-control" for="date-select"><span class="control-icon" aria-hidden="true">' + icon('calendar') + '</span><span class="sr-only">Digest date</span>' +
      '<select id="date-select" class="control select-control" aria-label="Filter by digest date">' + options + '</select></label>' +
      '<div class="search-box"><span class="search-icon" aria-hidden="true">' + icon('search') + '</span>' +
      '<label class="sr-only" for="feed-search">Search repos</label>' +
      '<input id="feed-search" type="search" autocomplete="off" spellcheck="false" placeholder="Search repos, copy, verdicts, notes\u2026" value="' + esc(ui.query) + '">' +
      '<button type="button" class="search-clear" data-action="clear-search" aria-label="Clear search"' + (ui.query ? '' : ' hidden') + '>' + icon('x') + '</button></div></div>' +
      '<div id="tier-pills" class="tier-pills" role="group" aria-label="Filter by tier">' + tierPillsMarkup(base) + '</div>' +
      '<div class="sort-row"><label class="date-control sort-control" for="sort-select"><span class="control-icon" aria-hidden="true">' + icon('sort') + '</span><span class="sr-only">Sort repos</span>' +
      '<select id="sort-select" class="control select-control" aria-label="Sort repos">' + sortOptions + '</select></label></div>' +
      '<p id="feed-summary" class="sr-only" aria-live="polite">' + esc(feedSummaryText(base)) + '</p></div>';
  }

  function updateFeedResults() {
    var base = getFilteredBaseRepos();
    var pills = $('tier-pills');
    if (pills) pills.innerHTML = tierPillsMarkup(base);
    var results = $('feed-results');
    if (results) results.innerHTML = renderFeedResultsMarkup(base);
    var clear = document.querySelector('.search-clear');
    if (clear) clear.hidden = !ui.query;
    var summary = $('feed-summary');
    if (summary) summary.textContent = feedSummaryText(base);
    growNoteFields();
  }

  /* ---------- Edition swipe ---------- */

  var FEED_SWIPE_START = 14;
  var FEED_SWIPE_MIN = 64;
  var feedSwipe = null;

  function isNoteFieldFocused() {
    var active = document.activeElement;
    if (!active || !active.matches) return false;
    return active.matches('[data-note-input]');
  }

  function editionSequence() {
    return ['all'].concat(getDates());
  }

  function editionNeighbors() {
    var seq = editionSequence();
    var index = seq.indexOf(ui.selectedDate);
    if (index === -1) index = 0;
    return {
      newer: index > 0 ? seq[index - 1] : null,
      older: index < seq.length - 1 ? seq[index + 1] : null
    };
  }

  function editionHintLabel(date, direction) {
    var name = date === 'all' ? 'All dates' : formatShortDate(date);
    return (direction === 'older' ? 'Older \u00b7 ' : 'Newer \u00b7 ') + name;
  }

  function renderEditionHints() {
    var near = editionNeighbors();
    if (!near.newer && !near.older) return '';
    var newer = near.newer ? '<span class="edition-hint is-newer">' + icon('chevron', 'icon-small') + '<span>' + esc(editionHintLabel(near.newer, 'newer')) + '</span></span>' : '';
    var older = near.older ? '<span class="edition-hint is-older"><span>' + esc(editionHintLabel(near.older, 'older')) + '</span>' + icon('chevron', 'icon-small') + '</span>' : '';
    return '<div id="edition-hints" class="edition-hints" aria-hidden="true">' + newer + older + '</div>';
  }

  function updateEditionHint(direction) {
    var hints = $('edition-hints');
    if (!hints) return;
    var towardNewer = direction === 'newer';
    var towardOlder = direction === 'older';
    hints.classList.toggle('is-toward-newer', towardNewer);
    hints.classList.toggle('is-toward-older', towardOlder);
    hints.classList.toggle('is-visible', towardNewer || towardOlder);
  }

  function swipeDirection(dx, dy) {
    if (Math.abs(dx) < FEED_SWIPE_START) return null;
    if (Math.abs(dx) <= Math.abs(dy) * 1.4) return null;
    return dx < 0 ? 'older' : 'newer';
  }

  function stepEdition(direction) {
    var near = editionNeighbors();
    var date = direction === 'older' ? near.older : near.newer;
    if (!date) return;
    ui.selectedDate = date;
    ensureSelectedDate();
    saveState();
    renderMain();
  }

  function onDocumentTouchStart(event) {
    feedSwipe = null;
    if (ui.tab !== 'feed') return;
    if (!event.touches || event.touches.length !== 1) return;
    if (isNoteFieldFocused()) return;
    var target = event.target;
    if (!target || !target.closest) return;
    if (!target.closest('#feed-results')) return;
    if (target.closest('a, button, input, select, textarea')) return;
    var touch = event.touches[0];
    feedSwipe = { startX: touch.clientX, startY: touch.clientY, dx: 0, dy: 0, direction: null };
  }

  function onDocumentTouchMove(event) {
    if (!feedSwipe || !event.touches || event.touches.length !== 1) return;
    if (isNoteFieldFocused()) {
      feedSwipe = null;
      updateEditionHint(null);
      return;
    }
    var touch = event.touches[0];
    feedSwipe.dx = touch.clientX - feedSwipe.startX;
    feedSwipe.dy = touch.clientY - feedSwipe.startY;
    if (Math.abs(feedSwipe.dy) > 22 && Math.abs(feedSwipe.dy) > Math.abs(feedSwipe.dx) + 10) {
      feedSwipe = null;
      updateEditionHint(null);
      return;
    }
    var direction = swipeDirection(feedSwipe.dx, feedSwipe.dy);
    if (direction === feedSwipe.direction) return;
    feedSwipe.direction = direction;
    updateEditionHint(direction);
  }

  function onDocumentTouchEnd() {
    if (!feedSwipe) return;
    var gesture = feedSwipe;
    feedSwipe = null;
    updateEditionHint(null);
    var direction = swipeDirection(gesture.dx, gesture.dy);
    if (!direction || Math.abs(gesture.dx) < FEED_SWIPE_MIN) return;
    stepEdition(direction);
  }

  function onDocumentTouchCancel() {
    if (!feedSwipe) return;
    feedSwipe = null;
    updateEditionHint(null);
  }

  function renderFeedPage() {
    ensureSelectedDate();
    var hasAnything = state.repos.length > 0 || state.videos.length > 0;
    if (!hasAnything) {
      return renderHero() + '<div id="sync-banner-slot"></div>' +
        emptyMarkup({
          icon: 'inbox',
          title: 'Nothing on the desk yet.',
          body: 'Paste a digest, add a repo, or connect a live feed in Import / Feed. Your first daily briefing will appear here.',
          actions: '<button type="button" class="btn btn-primary" data-nav="import">Open Import / Feed</button>'
        });
    }
    var base = getFilteredBaseRepos();
    return renderHero() +
      '<div id="sync-banner-slot" class="sync-banner-slot"></div>' +
      renderRoundupsBar() +
      renderFeedControls() +
      '<div class="feed-swipe-wrap">' + renderEditionHints() +
      '<div id="feed-results" class="feed-results">' + renderFeedResultsMarkup(base) + '</div></div>';
  }

  /* ---------- Weekly picks ---------- */

  var WEEKLY_COPY = 'Every repo picked in the last seven editions, newest first. Tap a row to open that edition in the Daily Feed.';

  function weeklyEditions() {
    return getDates().slice(0, 7);
  }

  function weeklyRepos(editions) {
    var rows = [];
    editions.forEach(function (date) {
      activeReposForDate(date).forEach(function (repo) { rows.push(repo); });
    });
    return sortByDateDesc(rows);
  }

  function weeklyRowMarkup(repo) {
    var tierKey = TIERS[repo.tier] ? repo.tier : 'intellectually-interesting';
    var tierDef = TIERS[tierKey];
    var ease = repo.install_ease || 'Moderate';
    var dateLabel = formatShortDate(repo.date);
    return '<button type="button" class="weekly-row" data-action="view-digest" data-date="' + esc(repo.date) + '" data-tier="' + esc(tierKey) + '" title="Open the ' + esc(dateLabel) + ' edition">' +
      '<span class="weekly-name">' + esc(repo.name) + '</span>' +
      '<span class="weekly-meta"><span class="tier-badge">' + esc(tierDef.label) + '</span>' +
      '<span class="ease-badge ease-' + esc(ease.toLowerCase()) + '"><span class="ease-dot" aria-hidden="true"></span>' + esc(ease) + '</span>' +
      '<span class="weekly-date">' + esc(dateLabel) + '</span></span></button>';
  }

  function renderWeeklyPage() {
    var editions = weeklyEditions();
    var all = editions.length ? weeklyRepos(editions) : [];
    var intro = pageIntro('Seven editions, one list.', WEEKLY_COPY);
    if (!all.length) {
      return intro + emptyMarkup({
        icon: 'calendar',
        title: 'Nothing picked this week yet.',
        body: 'Repos from the last seven editions gather here as they land. Open the Daily Feed to see what is on the desk.',
        actions: '<button type="button" class="btn btn-primary" data-nav="feed">Browse Daily Feed</button>'
      });
    }
    var pills = '<div class="feed-controls weekly-controls">' +
      '<div id="weekly-pills" class="tier-pills" role="group" aria-label="Filter by tier">' +
      tierPillsMarkup(all, ui.weeklyTier, 'set-weekly-tier') + '</div></div>';
    var rows = all.filter(function (repo) { return ui.weeklyTier === 'all' || repo.tier === ui.weeklyTier; });
    if (!rows.length) {
      return intro + pills + emptyMarkup({
        icon: 'search',
        title: 'No repos match these filters.',
        body: 'Nothing in this week is ' + TIERS[ui.weeklyTier].label + '. Try another tier or clear the filters.',
        actions: '<button type="button" class="btn btn-primary" data-action="clear-weekly-filters">Clear filters</button>'
      });
    }
    var first = rows[0].date;
    var last = rows[rows.length - 1].date;
    var range = first === last ? formatShortDate(first) : formatShortDate(last) + ' \u2013 ' + formatShortDate(first);
    return intro + pills +
      '<div class="weekly-summary"><span class="weekly-range">' + esc(range) + '</span>' +
      '<span class="weekly-count">' + rows.length + ' ' + plural(rows.length, 'repo') + '</span></div>' +
      '<div class="weekly-list">' + rows.map(weeklyRowMarkup).join('') + '</div>';
  }

  /* ---------- Notes screen ---------- */

  function notesRowMarkup(repo) {
    var dateLabel = formatShortDate(repo.date);
    return '<button type="button" class="notes-row" data-action="view-digest" data-date="' + esc(repo.date) + '" title="Open the ' + esc(dateLabel) + ' edition">' +
      '<span class="notes-row-name">' + esc(repo.name) + '</span>' +
      '<span class="notes-row-text">' + esc(repo.note.trim()) + '</span>' +
      '<span class="notes-row-foot">' + esc(dateLabel) + ' \u00b7 Open edition</span></button>';
  }

  function renderNotesPage() {
    var list = sortByDateDesc(state.repos.filter(function (repo) { return repo.note && repo.note.trim(); }));
    if (!list.length) {
      return pageIntro('Notes.', 'The things you wrote down, kept in one place.') + emptyMarkup({
        icon: 'note',
        title: 'No notes yet.',
        body: 'Add a note from any card in the Daily Feed and it will wait for you here.',
        actions: '<button type="button" class="btn btn-primary" data-nav="feed">Browse Daily Feed</button>'
      });
    }
    return '<header class="page-intro notes-head"><h2>Notes.</h2>' +
      '<p>' + list.length + ' ' + plural(list.length, 'note') + ' on file</p></header>' +
      '<div class="notes-list">' + list.map(notesRowMarkup).join('') + '</div>';
  }

  /* ---------- Liked, Saved, Archived, Videos ---------- */

  function triageKindLabel(kind) {
    return kind === 'liked' ? 'Liked' : (kind === 'saved' ? 'Saved' : 'Archived');
  }

  function triagePredicate(kind) {
    if (kind === 'liked') return function (repo) { return repo.liked && !repo.archived; };
    if (kind === 'saved') return function (repo) { return repo.saved && !repo.archived; };
    return function (repo) { return repo.archived; };
  }

  function triageQuery(kind) {
    return (ui.triageQueries && ui.triageQueries[kind]) || '';
  }

  function triageCountText(total, shown, rawQuery) {
    if (!searchKey(rawQuery.trim())) return total + ' ' + plural(total, 'repo');
    return 'Showing ' + shown + ' of ' + total + ' ' + plural(total, 'repo') + '.';
  }

  function renderTriageList(kind, all, rawQuery) {
    var query = searchKey(rawQuery.trim());
    var list = all.filter(function (repo) { return matchesQuery(repo, query); });
    if (!list.length) {
      return emptyMarkup({
        icon: 'search',
        title: 'No repos match this search.',
        body: 'Nothing in ' + triageKindLabel(kind) + ' matches \u201c' + rawQuery.trim() + '\u201d. Try a shorter search or clear it.',
        actions: '<button type="button" class="btn btn-primary" data-action="clear-triage-search" data-kind="' + kind + '">Clear search</button>'
      });
    }
    return '<div class="repo-list">' + list.map(renderRepoCard).join('') + '</div>';
  }

  function updateTriageResults(kind) {
    if (ui.tab !== kind) return;
    var all = sortByDateDesc(state.repos.filter(triagePredicate(kind)));
    var rawQuery = triageQuery(kind);
    var query = searchKey(rawQuery.trim());
    var shown = all.filter(function (repo) { return matchesQuery(repo, query); }).length;
    var results = $('triage-results');
    if (results) results.innerHTML = renderTriageList(kind, all, rawQuery);
    var count = $('triage-count');
    if (count) count.textContent = triageCountText(all.length, shown, rawQuery);
    var clear = document.querySelector('.triage-controls .search-clear');
    if (clear) clear.hidden = !query;
    growNoteFields();
  }

  function renderTriagePage(kind) {
    var configs = {
      liked: {
        heading: 'The keepers.',
        copy: 'Repos you liked, newest first.',
        emptyIcon: 'heart',
        emptyTitle: 'No likes yet.',
        emptyBody: 'Tap Like on a repo in the Daily Feed and it will wait for you here.',
        predicate: triagePredicate('liked')
      },
      saved: {
        heading: 'Saved for a slower afternoon.',
        copy: 'Your shortlist for when you have time to tinker.',
        emptyIcon: 'bookmark',
        emptyTitle: 'Nothing saved for later.',
        emptyBody: 'Use Save on any card to build a shortlist for a quieter afternoon.',
        predicate: triagePredicate('saved')
      },
      archived: {
        heading: 'Out of sight, not gone.',
        copy: 'Archived repos stay here until you restore them to the Daily Feed.',
        emptyIcon: 'archive',
        emptyTitle: 'Nothing archived.',
        emptyBody: 'Archive a repo to take it out of the Daily Feed without deleting it. It will wait here.',
        predicate: triagePredicate('archived')
      }
    };
    var config = configs[kind];
    var all = sortByDateDesc(state.repos.filter(config.predicate));
    if (!all.length) {
      return pageIntro(config.heading, config.copy) + emptyMarkup({
        icon: config.emptyIcon,
        title: config.emptyTitle,
        body: config.emptyBody,
        actions: '<button type="button" class="btn btn-primary" data-nav="feed">Browse Daily Feed</button>'
      });
    }
    var rawQuery = triageQuery(kind);
    var query = searchKey(rawQuery.trim());
    var shown = all.filter(function (repo) { return matchesQuery(repo, query); }).length;
    return pageIntro(config.heading, config.copy) +
      '<div class="feed-controls triage-controls"><div class="search-box">' +
      '<span class="search-icon" aria-hidden="true">' + icon('search') + '</span>' +
      '<label class="sr-only" for="triage-search">Search ' + esc(triageKindLabel(kind)) + '</label>' +
      '<input id="triage-search" type="search" autocomplete="off" spellcheck="false" data-triage-search="' + kind + '" placeholder="Search repos, copy, verdicts, notes\u2026" value="' + esc(rawQuery) + '">' +
      '<button type="button" class="search-clear" data-action="clear-triage-search" data-kind="' + kind + '" aria-label="Clear search"' + (query ? '' : ' hidden') + '>' + icon('x') + '</button></div></div>' +
      '<p class="list-meta" id="triage-count" aria-live="polite">' + esc(triageCountText(all.length, shown, rawQuery)) + '</p>' +
      '<div id="triage-results">' + renderTriageList(kind, all, rawQuery) + '</div>';
  }

  function renderVideosPage() {
    var intro = pageIntro('Roundups worth a watch.', 'Every YouTube roundup added to your dashboard, grouped by date. Open one when you want the wider tour.');
    if (!state.videos.length) {
      return intro + emptyMarkup({
        icon: 'video',
        title: 'No roundups tracked yet.',
        body: 'The daily GitHub feed publishes repos only. Add videos in a JSON digest through Import / Feed. They will show up here and in the Daily Feed bar.',
        actions: '<button type="button" class="btn btn-primary" data-nav="import">Open Import / Feed</button>'
      });
    }
    var dates = Array.from(new Set(state.videos.map(function (video) { return video.date; }))).sort(function (a, b) { return b.localeCompare(a); });
    var groups = dates.map(function (date) {
      var videos = videosForDate(date);
      return '<section class="video-day" aria-labelledby="video-day-' + date + '">' +
        '<div class="video-day-head"><h3 id="video-day-' + date + '">' + esc(formatFullDate(date)) + '</h3><span>' + videos.length + ' ' + plural(videos.length, 'roundup') + '</span></div>' +
        '<div class="videos-grid">' + videos.map(function (video) { return videoCardMarkup(video, true); }).join('') + '</div></section>';
    }).join('');
    return intro + groups;
  }

  /* ---------- Paste parsing ---------- */

  function parsePastedDigest(text, format) {
    var raw = String(text || '').trim();
    if (!raw) throw new Error('Paste a JSON or Markdown digest first.');
    if (format === 'json') {
      var parsed;
      try { parsed = JSON.parse(raw); } catch (error) { throw new Error('That does not look like valid JSON. Check for a missing comma or bracket.'); }
      var feed = Core.normalizeFeed(parsed, { categories: state.categories });
      if (!feed.repos.length && !feed.videos.length) throw new Error('No repos or videos were found in that JSON.');
      return feed;
    }
    var fallback = (ui.selectedDate && ui.selectedDate !== 'all' && Core.normalizeDate(ui.selectedDate)) || latestDate() || Core.todayISO();
    var markdownFeed = Core.parseMarkdownDigest(raw, fallback, state.categories);
    if (!markdownFeed.repos.length) throw new Error('No repos found. Add tier headings such as "## Try Today" and wrap each repo as `owner/repo`.');
    return markdownFeed;
  }

  function pastePlaceholder() {
    var day = Core.todayISO();
    if (ui.pasteFormat === 'json') {
      return '{\n  "digest_date": "' + day + '",\n  "title": "Daily GitHub Repo Roundup",\n  "videos": [],\n  "repos": [\n    { "name": "owner/repo", "tier": "try-today", "background": "..." }\n  ]\n}';
    }
    return '# Daily GitHub Repo Roundup\nDate: ' + day + '\n\n## Try Today\n- `owner/repo` \u2014 Background: ... Problem solved: ... Install: Easy \u2014 ... Judgement: ...';
  }

  function pasteHelpMarkup() {
    if (ui.pasteFormat === 'json') {
      return 'Accepts one digest, an array of digests, or a feed with a <code>repos</code> array. Add YouTube roundups as <code>videos</code> in JSON; the daily GitHub feed publishes repos only.';
    }
    return 'Use tier headings such as <code>## Try Today</code>. Wrap each repo as <code>owner/repo</code> and add one per line. Optional labels fill the card: <code>Background:</code>, <code>Problem solved:</code>, <code>Install:</code>, and <code>Judgement:</code>.';
  }

  function pastePreviewMarkup() {
    var raw = ui.pasteText || '';
    if (!raw.trim()) return '<span class="preview-idle">' + icon('info', 'icon-small') + 'Paste a digest to check it before adding.</span>';
    try {
      var feed = parsePastedDigest(raw, ui.pasteFormat);
      var parts = [];
      if (feed.repos.length) parts.push(feed.repos.length + ' ' + plural(feed.repos.length, 'repo'));
      if (feed.videos.length) parts.push(feed.videos.length + ' ' + plural(feed.videos.length, 'roundup'));
      var dates = Array.from(new Set(feed.digests.map(function (digest) { return digest.date; }))).sort(function (a, b) { return b.localeCompare(a); });
      var dateText = dates.length ? ' for ' + dates.slice(0, 3).map(formatShortDate).join(', ') + (dates.length > 3 ? ' and more' : '') : '';
      return '<span class="preview-ok">' + icon('check', 'icon-small') + 'Ready: ' + parts.join(' and ') + esc(dateText) + '.</span>';
    } catch (error) {
      return '<span class="preview-idle">' + icon('info', 'icon-small') + esc(error.message) + '</span>';
    }
  }

  function updatePastePreviewDom() {
    var preview = $('paste-preview');
    if (preview) preview.innerHTML = pastePreviewMarkup();
    var error = $('paste-error');
    if (error) error.hidden = true;
  }

  /* ---------- Import / Feed page ---------- */

  function noticeMarkup(notice) {
    if (!notice) return '';
    return '<div class="form-notice" role="status"><span class="notice-icon">' + icon('check') + '</span>' +
      '<div class="notice-copy"><strong>' + esc(notice.title) + '</strong><span>' + esc(notice.text) + '</span></div>' +
      (notice.date ? '<button type="button" class="btn btn-primary btn-small" data-action="view-digest" data-date="' + esc(notice.date) + '">Open Daily Feed</button>' : '') + '</div>';
  }

  function renderImportPage() {
    return pageIntro('Bring your own feed.', 'Connect a public JSON endpoint, paste a digest, add one repo, or move your whole dashboard with a backup file.') +
      renderLiveFeedPanel() + renderPastePanel() + renderManualPanel() + renderBackupPanel();
  }

  function renderLiveFeedPanel() {
    return '<section class="panel" id="live-feed-panel" aria-labelledby="live-feed-heading">' +
      '<div class="panel-head"><span class="panel-icon">' + icon('globe') + '</span><div><h3 id="live-feed-heading">Live feed</h3>' +
      '<p>Point RepoDigest at a raw public JSON file. It checks on every load and merges new repos and any videos in the feed without duplicates.</p></div></div>' +
      '<form id="live-feed-form" novalidate>' +
      '<label class="field-label" for="feed-url">Feed URL</label>' +
      '<div class="field-row"><input class="text-input" id="feed-url" name="feed-url" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://gist.githubusercontent.com/.../raw/digest.json" value="' + esc(state.liveFeedUrl) + '" aria-describedby="feed-url-help">' +
      '<button class="btn btn-primary" type="submit">Save &amp; sync</button></div>' +
      '<p id="feed-form-error" class="form-error" role="alert" hidden></p>' +
      '<p id="feed-url-help" class="field-help">Use a raw JSON URL that allows browser requests (CORS). Public GitHub Gists, GitHub Pages, and Cloudflare Pages work well. The JSON shape is the same one shown in the JSON paste tab.</p>' +
      '<div id="feed-status-box">' + renderFeedStatusBox() + '</div>' +
      '<div class="panel-actions"><button type="button" class="btn btn-quiet btn-small" data-action="clear-feed-url"' + (state.liveFeedUrl ? '' : ' hidden') + '>Disconnect and use built-in only</button></div>' +
      '</form></section>';
  }

  function renderPastePanel() {
    var isJson = ui.pasteFormat === 'json';
    return '<section class="panel" id="paste-panel" aria-labelledby="paste-heading">' +
      '<div class="panel-head"><span class="panel-icon is-violet">' + icon('plus') + '</span><div><h3 id="paste-heading">Paste a digest</h3>' +
      '<p>Add a JSON feed or a Markdown roundup. If a repo already exists, its editorial copy refreshes and your triage stays put.</p></div></div>' +
      '<form id="paste-form" novalidate>' +
      '<div class="paste-top"><div class="seg-control" role="group" aria-label="Digest format">' +
      '<button type="button" class="seg-btn' + (isJson ? ' is-active' : '') + '" data-action="paste-format" data-format="json" aria-pressed="' + isJson + '">JSON</button>' +
      '<button type="button" class="seg-btn' + (!isJson ? ' is-active' : '') + '" data-action="paste-format" data-format="markdown" aria-pressed="' + (!isJson) + '">Markdown</button></div>' +
      '<button type="button" class="btn btn-quiet btn-small" data-action="fill-example">Fill example</button></div>' +
      '<label class="sr-only" for="paste-text">Digest to paste</label>' +
      '<textarea id="paste-text" class="code-area" spellcheck="false" placeholder="' + esc(pastePlaceholder()) + '" aria-describedby="paste-help">' + esc(ui.pasteText) + '</textarea>' +
      '<p id="paste-help" class="field-help">' + pasteHelpMarkup() + '</p>' +
      '<div id="paste-preview" class="parse-preview" aria-live="polite">' + pastePreviewMarkup() + '</div>' +
      '<p id="paste-error" class="form-error" role="alert" hidden></p>' +
      '<div class="panel-actions"><button class="btn btn-primary" type="submit">Add to dashboard</button></div>' +
      '</form>' + noticeMarkup(ui.pasteNotice) + '</section>';
  }

  function renderManualPanel() {
    var tierOptions = TIER_ORDER.map(function (tier) {
      return '<option value="' + tier + '">' + esc(TIERS[tier].label) + '</option>';
    }).join('');
    var easeOptions = Core.EASES.map(function (ease) {
      return '<option value="' + ease + '">' + esc(ease) + '</option>';
    }).join('');

    return '<section class="panel" id="manual-panel" aria-labelledby="manual-heading">' +
      '<div class="panel-head"><span class="panel-icon is-amber">' + icon('note') + '</span><div><h3 id="manual-heading">Add one repo</h3>' +
      '<p>Use the structured form for a single find. GitHub, README, download, and Source ZIP links are built from the owner/repo name.</p></div></div>' +
      '<form id="manual-form" class="form-grid" novalidate>' +
      '<div class="field"><label class="field-label" for="manual-name">Repo <span class="req" aria-hidden="true">*</span></label>' +
      '<input class="control" id="manual-name" name="name" type="text" placeholder="owner/repo" autocomplete="off" spellcheck="false" aria-required="true"></div>' +
      '<div class="field"><label class="field-label" for="manual-date">Digest date <span class="req" aria-hidden="true">*</span></label>' +
      '<input class="control" id="manual-date" name="date" type="date" value="' + Core.todayISO() + '" aria-required="true"></div>' +
      '<div class="field"><label class="field-label" for="manual-tier">Tier <span class="req" aria-hidden="true">*</span></label>' +
      '<select class="control select-control" id="manual-tier" name="tier" aria-required="true">' + tierOptions + '</select></div>' +
      '<div class="field"><label class="field-label" for="manual-ease">Install / run ease <span class="req" aria-hidden="true">*</span></label>' +
      '<select class="control select-control" id="manual-ease" name="install_ease" aria-required="true">' + easeOptions + '</select></div>' +
      '<div class="field full"><label class="field-label" for="manual-background">Background <span class="req" aria-hidden="true">*</span></label>' +
      '<textarea class="control control-area" id="manual-background" name="background" rows="3" placeholder="What is it, in one or two plain sentences?" aria-required="true"></textarea></div>' +
      '<div class="field full"><label class="field-label" for="manual-problem">Problem solved <span class="req" aria-hidden="true">*</span></label>' +
      '<textarea class="control control-area" id="manual-problem" name="problem" rows="3" placeholder="What daily friction does it remove?" aria-required="true"></textarea></div>' +
      '<div class="field full"><label class="field-label" for="manual-note">Install note</label>' +
      '<input class="control" id="manual-note" name="install_note" type="text" placeholder="One setup note or caveat (optional)"></div>' +
      '<div class="field full"><label class="field-label" for="manual-judgement">Hardnosed judgement <span class="req" aria-hidden="true">*</span></label>' +
      '<textarea class="control control-area" id="manual-judgement" name="judgement" rows="3" placeholder="Your blunt recommendation for a busy knowledge worker." aria-required="true"></textarea></div>' +
      '<div class="field full"><label class="field-label" for="manual-source">Source video URL</label>' +
      '<input class="control" id="manual-source" name="source_video" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://www.youtube.com/watch?v=... (optional)"></div>' +
      '<p id="manual-error" class="form-error full" role="alert" hidden></p>' +
      noticeMarkup(ui.manualNotice) +
      '<div class="panel-actions"><button class="btn btn-primary" type="submit">Add repo</button></div>' +
      '</form></section>';
  }

  function renderBackupPanel() {
    var notes = state.repos.filter(function (repo) { return repo.note && repo.note.trim(); }).length;
    var archived = state.repos.filter(function (repo) { return repo.archived; }).length;
    var stats = [
      state.digests.length + ' ' + plural(state.digests.length, 'digest'),
      state.repos.length + ' ' + plural(state.repos.length, 'repo'),
      state.videos.length + ' ' + plural(state.videos.length, 'roundup'),
      notes + ' ' + plural(notes, 'note'),
      archived + ' archived'
    ];
    return '<section class="panel" id="backup-panel" aria-labelledby="backup-heading">' +
      '<div class="panel-head"><span class="panel-icon is-blue">' + icon('archive') + '</span><div><h3 id="backup-heading">Backup &amp; restore</h3>' +
      '<p>Export every digest, repo, video, like, save, archive, and note as one JSON file. Import it later or on another browser to pick up where you left off.</p></div></div>' +
      '<div class="backup-summary" aria-label="Current database">' + stats.map(function (stat) { return '<span class="summary-chip">' + esc(stat) + '</span>'; }).join('') + '</div>' +
      '<p id="backup-message" class="form-error" role="alert" hidden></p>' +
      '<div class="panel-actions backup-actions">' +
      '<button type="button" class="btn btn-primary" data-action="export-backup">' + icon('download') + '<span>Export backup</span></button>' +
      '<button type="button" class="btn btn-ghost" data-action="export-notes">' + icon('note') + '<span>Export notes</span></button>' +
      '<label class="btn btn-ghost file-btn">' + icon('upload') + '<span>Import backup</span><input id="backup-file" class="sr-only" type="file" accept=".json,application/json" aria-label="Import a RepoDigest backup"></label>' +
      '<span class="field-help">Importing asks for confirmation before anything is replaced.</span></div></section>';
  }

  /* ---------- Settings screen ---------- */

  function categoryRowsMarkup() {
    var canDelete = TIER_ORDER.length > 1;
    return TIER_ORDER.map(function (key) {
      var def = TIERS[key];
      var id = 'category-' + key;
      return '<div class="settings-row settings-category-row">' +
        '<label class="sr-only" for="' + esc(id) + '">Category name for ' + esc(def.label) + '</label>' +
        '<input class="control settings-category-input" id="' + esc(id) + '" type="text" data-category-input="' + esc(key) + '" value="' + esc(def.label) + '" maxlength="48" autocomplete="off" spellcheck="false">' +
        '<button type="button" class="icon-btn category-delete" data-action="delete-category" data-id="' + esc(key) + '" aria-label="Delete ' + esc(def.label) + '" title="Delete ' + esc(def.label) + '"' + (canDelete ? '' : ' disabled') + '>' + icon('trash') + '</button>' +
        '</div>';
    }).join('');
  }

  function deleteCategory(key) {
    if (!state || !Array.isArray(state.categories)) return;
    if (state.categories.length <= 1) {
      showToast('Keep at least one category.', true);
      return;
    }
    var index = -1;
    for (var i = 0; i < state.categories.length; i += 1) {
      if (state.categories[i].key === key) { index = i; break; }
    }
    if (index === -1) return;
    var fallbackKey = '';
    for (var j = 0; j < state.categories.length; j += 1) {
      if (state.categories[j].key === 'intellectually-interesting' && state.categories[j].key !== key) {
        fallbackKey = 'intellectually-interesting';
        break;
      }
    }
    if (!fallbackKey) {
      for (var k = 0; k < state.categories.length; k += 1) {
        if (state.categories[k].key !== key) { fallbackKey = state.categories[k].key; break; }
      }
    }
    if (!fallbackKey) return;
    var removedLabel = state.categories[index].label;
    state.categories.splice(index, 1);
    state.repos.forEach(function (repo) {
      if (repo.tier === key) repo.tier = fallbackKey;
    });
    if (ui.tier === key) ui.tier = 'all';
    if (ui.weeklyTier === key) ui.weeklyTier = 'all';
    var fallbackLabel = fallbackKey;
    for (var m = 0; m < state.categories.length; m += 1) {
      if (state.categories[m].key === fallbackKey) { fallbackLabel = state.categories[m].label; break; }
    }
    saveState();
    renderMain();
    showToast(removedLabel + ' deleted. Its repos moved to ' + fallbackLabel + '.');
  }

  function saveCategoryName(key, value) {
    if (!state || !Array.isArray(state.categories)) return;
    var label = String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim();
    if (!label) return;
    for (var i = 0; i < state.categories.length; i += 1) {
      if (state.categories[i].key !== key) continue;
      if (state.categories[i].label === label) return;
      state.categories[i].label = label;
      TIERS[key] = { label: label, description: state.categories[i].description || '' };
      saveState();
      return;
    }
  }

  function renderSettingsPage() {
    var info = getSyncDisplay();
    var feedUrl = state.liveFeedUrl || '';
    var notesCount = state.repos.filter(function (repo) { return repo.note && repo.note.trim(); }).length;
    var themeOptions = [
      { key: 'light', label: 'Light' },
      { key: 'auto', label: 'Auto' },
      { key: 'dark', label: 'Dark' }
    ].map(function (option) {
      var active = themePreference() === option.key;
      return '<button type="button" class="settings-opt' + (active ? ' is-active' : '') + '" data-action="set-theme" data-theme="' + option.key + '" aria-pressed="' + active + '">' + esc(option.label) + '</button>';
    }).join('');
    var feedStatus = info.long + (state.lastSyncedAt ? ' \u00b7 ' + formatDateTime(state.lastSyncedAt) : '');

    return pageIntro('Settings.', 'The knobs for this desk, gathered in one place. They stay on your phone.') +
      '<div class="settings">' +
      '<section class="settings-section" aria-labelledby="settings-appearance">' +
      '<h3 class="settings-label" id="settings-appearance">Appearance</h3>' +
      '<div class="settings-row"><span class="settings-row-label">Theme</span>' +
      '<div class="settings-seg" role="group" aria-label="Theme">' + themeOptions + '</div></div>' +
      '</section>' +

      '<section class="settings-section" aria-labelledby="settings-categories">' +
      '<h3 class="settings-label" id="settings-categories">Categories</h3>' +
      '<p class="settings-row-value settings-category-help">Rename a category; new ones from a feed are added here automatically.</p>' +
      categoryRowsMarkup() +
      '</section>' +

      '<section class="settings-section" aria-labelledby="settings-feed">' +
      '<h3 class="settings-label" id="settings-feed">Live feed</h3>' +
      '<div class="settings-row"><span class="settings-row-label">Feed URL</span>' +
      '<span class="settings-row-value">' + (feedUrl ? esc(feedUrl) : 'No live feed connected.') + '</span></div>' +
      '<div class="settings-row"><span class="settings-row-label">Status</span>' +
      '<span class="settings-row-value">' + esc(feedStatus) + '</span></div>' +
      (feedUrl ? '<div class="settings-row"><span class="settings-row-label">Disconnect</span>' +
        '<button type="button" class="btn btn-quiet btn-small" data-action="clear-feed-url">Disconnect live feed</button></div>' : '') +
      '</section>' +

      '<section class="settings-section" aria-labelledby="settings-backup">' +
      '<h3 class="settings-label" id="settings-backup">Backup and restore</h3>' +
      '<div class="settings-row"><span class="settings-row-label">Export backup</span>' +
      '<button type="button" class="btn btn-ghost btn-small" data-action="export-backup">' + icon('download') + '<span>Export backup</span></button></div>' +
      '<div class="settings-row"><span class="settings-row-label">Export notes</span>' +
      '<button type="button" class="btn btn-ghost btn-small" data-action="export-notes">' + icon('note') + '<span>Export notes</span></button></div>' +
      '<div class="settings-row"><span class="settings-row-label">Import backup</span>' +
      '<label class="btn btn-ghost btn-small file-btn">' + icon('upload') + '<span>Import backup</span><input id="backup-file" class="sr-only" type="file" accept=".json,application/json" aria-label="Import a RepoDigest backup"></label></div>' +
      '<p id="backup-message" class="form-error" role="alert" hidden></p>' +
      '</section>' +

      '<section class="settings-section" aria-labelledby="settings-about">' +
      '<h3 class="settings-label" id="settings-about">About</h3>' +
      '<div class="settings-row"><span class="settings-row-label">App</span><span class="settings-row-value">RepoDigest</span></div>' +
      '<div class="settings-row"><span class="settings-row-label">Version</span><span class="settings-row-value">' + esc(Core.VERSION) + '</span></div>' +
      '<div class="settings-row"><span class="settings-row-label">Editions</span><span class="settings-row-value">' + state.digests.length + '</span></div>' +
      '<div class="settings-row"><span class="settings-row-label">Repos</span><span class="settings-row-value">' + state.repos.length + '</span></div>' +
      '<div class="settings-row"><span class="settings-row-label">Notes on file</span><span class="settings-row-value">' + notesCount + '</span></div>' +
      '</section>' +
      '</div>';
  }

  /* ---------- Rendering and navigation ---------- */

  function renderMain() {
    var main = $('main');
    if (!main) return;
    if (ui.tab === 'feed') main.innerHTML = renderFeedPage();
    else if (ui.tab === 'weekly') main.innerHTML = renderWeeklyPage();
    else if (ui.tab === 'notes') main.innerHTML = renderNotesPage();
    else if (ui.tab === 'liked' || ui.tab === 'saved' || ui.tab === 'archived') main.innerHTML = renderTriagePage(ui.tab);
    else if (ui.tab === 'videos') main.innerHTML = renderVideosPage();
    else if (ui.tab === 'settings') main.innerHTML = renderSettingsPage();
    else main.innerHTML = renderImportPage();
    growNoteFields();
    updateSyncBanner();
  }

  function renderAll() {
    renderShell();
    renderMain();
  }

  function switchTab(tab) {
    if (!PAGE_TITLES[tab]) return;
    ui.tab = tab;
    if (tab === 'feed') ensureSelectedDate();
    saveState();
    renderAll();
    window.scrollTo(0, 0);
  }

  function autoGrow(textarea) {
    if (!textarea) return;
    textarea.style.height = 'auto';
    var next = Math.min(Math.max(textarea.scrollHeight, 76), 360);
    textarea.style.height = next + 'px';
    textarea.style.overflowY = textarea.scrollHeight > 360 ? 'auto' : 'hidden';
  }

  function growNoteFields() {
    var fields = document.querySelectorAll('[data-note-input]');
    for (var i = 0; i < fields.length; i += 1) autoGrow(fields[i]);
  }

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(String(value));
    return String(value).replace(/(["\\])/g, '\\$1');
  }

  function focusAction(action, id) {
    var selector = '[data-action="' + action + '"][data-id="' + cssEscape(id) + '"]';
    var target = document.querySelector(selector);
    if (!target) return false;
    try { target.focus({ preventScroll: true }); } catch (error) { target.focus(); }
    return true;
  }

  /* ---------- Triage and note actions ---------- */

  function playHaptic(name) {
    var play = window.RepoDigestHaptic;
    if (typeof play !== 'function') return;
    try { play(name); } catch (error) { /* haptics are optional */ }
  }

  function toggleTriage(id, field) {
    var repo = findRepo(id);
    if (!repo) return;
    repo[field] = !repo[field];
    saveState();
    playHaptic(repo[field] ? 'triageOn' : 'triageOff');

    var message;
    if (field === 'liked') {
      message = repo.liked ? (repo.archived ? 'Liked. Restore it to see it in your Liked tab.' : 'Liked. It is now in your Liked tab.') : 'Like removed.';
    } else if (field === 'saved') {
      message = repo.saved ? (repo.archived ? 'Saved. Restore it to see it in your Saved tab.' : 'Saved for later. It is now in your Saved tab.') : 'Removed from Saved.';
    } else {
      message = repo.archived ? 'Archived. Restore it any time from the Archived tab.' : 'Restored to the Daily Feed.';
    }

    renderShell();
    renderMain();
    if (!focusAction(field, id)) {
      var main = $('main');
      if (main) {
        try { main.focus({ preventScroll: true }); } catch (error) { /* focus is optional */ }
      }
    }
    var undo = field === 'archived' && repo.archived ? { label: 'Undo', action: 'undo-archive', id: repo.id } : null;
    showToast(message, false, undo);
  }

  function undoArchive(id) {
    var repo = findRepo(id);
    if (!repo || !repo.archived) return;
    repo.archived = false;
    saveState();
    renderShell();
    renderMain();
    showToast('Restored to the Daily Feed.');
  }

  var lastDeleted = null;

  function deleteRepo(id) {
    var repo = findRepo(id);
    if (!repo) return;
    var index = state.repos.indexOf(repo);
    lastDeleted = { repo: Object.assign({}, repo), index: index };
    if (ui.openNotes.has(repo.id)) ui.openNotes.delete(repo.id);
    state.repos.splice(index, 1);
    saveState();
    renderShell();
    renderMain();
    var main = $('main');
    if (main) {
      try { main.focus({ preventScroll: true }); } catch (error) { /* focus is optional */ }
    }
    showToast(repo.name + ' deleted.', false, { label: 'Undo', action: 'undo-delete', id: repo.id });
  }

  function undoDeleteRepo(id) {
    if (!lastDeleted || lastDeleted.repo.id !== id) return;
    if (findRepo(id)) return;
    var entry = lastDeleted;
    lastDeleted = null;
    var at = Math.min(entry.index, state.repos.length);
    state.repos.splice(at, 0, entry.repo);
    saveState();
    renderShell();
    renderMain();
    showToast('Restored ' + entry.repo.name + '.');
  }

  function togglePin(id) {
    var repo = findRepo(id);
    if (!repo) return;
    repo.pinned = !repo.pinned;
    saveState();
    renderMain();
    if (!focusAction('pin', id)) {
      var main = $('main');
      if (main) {
        try { main.focus({ preventScroll: true }); } catch (error) { /* focus is optional */ }
      }
    }
    showToast(repo.pinned ? 'Pinned. It sits at the top of its tier now.' : 'Unpinned.');
  }

  function toggleNote(id) {
    var repo = findRepo(id);
    if (!repo) return;
    var existing = $('note-' + id);
    if (existing) repo.note = existing.value;
    if (ui.openNotes.has(id)) {
      ui.openNotes.delete(id);
      playHaptic('triageOff');
      saveState();
      renderMain();
      focusAction('toggle-note', id);
      return;
    }
    ui.openNotes.add(id);
    playHaptic('triageOn');
    renderMain();
    var field = $('note-' + id);
    if (field) {
      try { field.focus({ preventScroll: true }); } catch (error) { field.focus(); }
      autoGrow(field);
      field.setSelectionRange(field.value.length, field.value.length);
    }
  }

  function toggleRoundups() {
    ui.roundupsOpen = !ui.roundupsOpen;
    state.ui = state.ui || {};
    state.ui.roundupsOpen = ui.roundupsOpen;
    saveState();
    var section = document.querySelector('.roundups');
    var body = $('roundups-body');
    var head = section ? section.querySelector('.roundups-head') : null;
    if (body) body.hidden = !ui.roundupsOpen;
    if (section) section.classList.toggle('is-open', ui.roundupsOpen);
    if (head) head.setAttribute('aria-expanded', String(ui.roundupsOpen));
  }

  /* ---------- Copy repo link ---------- */

  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '0';
    area.style.width = '1px';
    area.style.height = '1px';
    area.style.padding = '0';
    area.style.border = '0';
    area.style.opacity = '0';
    area.style.fontSize = '16px';
    document.body.appendChild(area);
    try { area.focus({ preventScroll: true }); } catch (error) { /* focus is optional */ }
    try { area.select(); area.setSelectionRange(0, text.length); } catch (error) { /* select is optional */ }
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
    area.remove();
    return ok;
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }, function () {
        return legacyCopy(text);
      });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function copyRepoLink(id) {
    var repo = findRepo(id);
    if (!repo || !repo.github_url) {
      showToast('This repo has no GitHub link to copy.', true);
      return;
    }
    var url = repo.github_url;
    copyTextToClipboard(url).then(function (ok) {
      if (ok) showToast('GitHub link copied. Paste it in a chat or note.');
      else showToast('Could not reach the clipboard. The link is ' + url + '.', true);
    });
  }

  function handleAction(el) {
    var action = el.getAttribute('data-action');
    var id = el.getAttribute('data-id') || '';
    if (action === 'set-theme') { setTheme(el.getAttribute('data-theme') || 'light'); return; }
    if (action === 'sync-now') { syncFeed({ manual: true }); return; }
    if (action === 'toggle-roundups') { toggleRoundups(); return; }
    if (action === 'set-tier') {
      ui.tier = el.getAttribute('data-tier') || 'all';
      saveState();
      updateFeedResults();
      var pill = document.querySelector('[data-action="set-tier"][data-tier="' + ui.tier + '"]');
      if (pill) pill.focus({ preventScroll: true });
      return;
    }

    if (action === 'set-weekly-tier') {
      ui.weeklyTier = el.getAttribute('data-tier') || 'all';
      renderMain();
      var weeklyPill = document.querySelector('[data-action="set-weekly-tier"][data-tier="' + ui.weeklyTier + '"]');
      if (weeklyPill) { try { weeklyPill.focus({ preventScroll: true }); } catch (error) { /* focus is optional */ } }
      return;
    }
    if (action === 'clear-weekly-filters') {
      ui.weeklyTier = 'all';
      renderMain();
      var anyPill = document.querySelector('[data-action="set-weekly-tier"][data-tier="all"]');
      if (anyPill) { try { anyPill.focus({ preventScroll: true }); } catch (error) { /* focus is optional */ } }
      return;
    }

    if (action === 'clear-search') {
      ui.query = '';
      var search = $('feed-search');
      if (search) { search.value = ''; search.focus(); }
      updateFeedResults();
      return;
    }
    if (action === 'clear-triage-search') {
      var clearKind = el.getAttribute('data-kind') || ui.tab;
      if (ui.triageQueries[clearKind] !== undefined) ui.triageQueries[clearKind] = '';
      var triageField = document.querySelector('[data-triage-search="' + clearKind + '"]');
      if (triageField) { triageField.value = ''; triageField.focus(); }
      updateTriageResults(clearKind);
      return;
    }
    if (action === 'clear-filters') {
      ui.query = '';
      ui.tier = 'all';
      setSort('newest');
      var searchField = $('feed-search');
      if (searchField) { searchField.value = ''; searchField.focus(); }
      updateFeedResults();
      return;
    }
    if (action === 'show-all-dates') {
      ui.selectedDate = 'all';
      ui.tier = 'all';
      ui.query = '';
      saveState();
      renderMain();
      return;
    }
    if (action === 'like') { toggleTriage(id, 'liked'); return; }
    if (action === 'save') { toggleTriage(id, 'saved'); return; }
    if (action === 'archive') { toggleTriage(id, 'archived'); return; }
    if (action === 'undo-archive') { undoArchive(id); return; }
    if (action === 'toggle-note') { toggleNote(id); return; }
    if (action === 'pin') { togglePin(id); return; }
    if (action === 'copy-link') { copyRepoLink(id); return; }
    if (action === 'delete-repo') { deleteRepo(id); return; }
    if (action === 'undo-delete') { undoDeleteRepo(id); return; }
    if (action === 'view-digest') {
      var date = Core.normalizeDate(el.getAttribute('data-date') || '') || ui.selectedDate;
      ui.selectedDate = date || 'all';
      ui.tier = 'all';
      ui.query = '';
      ui.pasteNotice = null;
      ui.manualNotice = null;
      switchTab('feed');
      return;
    }
    if (action === 'paste-format') {
      ui.pasteFormat = el.getAttribute('data-format') === 'markdown' ? 'markdown' : 'json';
      ui.pasteText = '';
      ui.pasteNotice = null;
      renderMain();
      return;
    }
    if (action === 'fill-example') {
      var day = Core.todayISO();
      ui.pasteText = ui.pasteFormat === 'json' ? Core.jsonExample(day) : Core.markdownExample(day);
      ui.pasteNotice = null;
      renderMain();
      var pasteField = $('paste-text');
      if (pasteField) {
        try { pasteField.focus({ preventScroll: true }); } catch (error) { /* focus is optional */ }
      }
      return;
    }
    if (action === 'clear-feed-url') { disconnectFeed(); return; }
    if (action === 'export-backup') { exportBackup(); return; }
    if (action === 'export-notes') { exportNotes(); return; }
    if (action === 'delete-category') { deleteCategory(id); return; }
  }

  /* ---------- Paste and manual add submissions ---------- */

  function revealNoticeIn(panelSelector) {
    var panel = document.querySelector(panelSelector);
    var notice = panel ? panel.querySelector('.form-notice') : null;
    if (!notice) return;
    if (notice.scrollIntoView) {
      notice.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
    var button = notice.querySelector('[data-action="view-digest"]');
    if (button) {
      try { button.focus({ preventScroll: true }); } catch (error) { /* focus is optional */ }
    }
  }

  function submitPaste() {
    var errorEl = $('paste-error');
    if (errorEl) errorEl.hidden = true;
    var field = $('paste-text');
    if (field) ui.pasteText = field.value;

    var feed;
    try {
      feed = parsePastedDigest(ui.pasteText, ui.pasteFormat);
    } catch (error) {
      if (errorEl) {
        errorEl.textContent = error.message;
        errorEl.hidden = false;
      }
      if (field) field.focus();
      return;
    }

    var merged = Core.mergeCatalogs(state, feed);
    state.repos = merged.repos;
    state.videos = merged.videos;
    state.digests = merged.digests;
    var feedDates = feed.digests.map(function (digest) { return digest.date; }).sort(function (a, b) { return b.localeCompare(a); });
    var targetDate = feedDates[0] || (feed.repos[0] && feed.repos[0].date) || (feed.videos[0] && feed.videos[0].date) || latestDate() || Core.todayISO();
    ensureSelectedDate();
    ui.selectedDate = targetDate;
    ensureSelectedDate();
    ui.tier = 'all';
    ui.query = '';
    ui.pasteText = '';
    ui.manualNotice = null;

    var hasNew = merged.added.repos > 0 || merged.added.videos > 0;
    ui.pasteNotice = {
      title: hasNew ? 'Digest added' : 'Digest checked',
      text: 'For ' + formatFullDate(targetDate) + ': ' + mergeSummary(merged) + '. Existing likes, saves, archives, and notes were kept.',
      date: targetDate
    };
    saveState();
    renderShell();
    renderMain();
    revealNoticeIn('#paste-panel');
    showToast(hasNew ? 'Added to your dashboard: ' + mergeSummary(merged) + '.' : 'Nothing new was added. Existing repos were refreshed.');
  }

  function manualField(form, name) {
    var el = form.elements.namedItem(name);
    return el ? String(el.value || '') : '';
  }

  function clearManualErrors() {
    var form = $('manual-form');
    if (form) {
      var bad = form.querySelectorAll('[aria-invalid="true"]');
      for (var i = 0; i < bad.length; i += 1) bad[i].removeAttribute('aria-invalid');
    }
    var errorEl = $('manual-error');
    if (errorEl) errorEl.hidden = true;
  }

  function showManualErrors(errors) {
    clearManualErrors();
    errors.forEach(function (error) {
      var field = $(error.field);
      if (field) field.setAttribute('aria-invalid', 'true');
    });
    var errorEl = $('manual-error');
    if (errorEl) {
      errorEl.textContent = errors[0].message + (errors.length > 1 ? ' Fix ' + (errors.length - 1) + ' other ' + plural(errors.length - 1, 'field') + ' too.' : '');
      errorEl.hidden = false;
    }
    var first = $(errors[0].field);
    if (first) first.focus();
  }

  function submitManualForm(form) {
    var nameRaw = manualField(form, 'name');
    var cleanName = Core.cleanRepoName(nameRaw);
    var date = Core.normalizeDate(manualField(form, 'date'));
    var tier = manualField(form, 'tier');
    var ease = manualField(form, 'install_ease');
    var background = manualField(form, 'background').trim();
    var problem = manualField(form, 'problem').trim();
    var installNote = manualField(form, 'install_note').trim();
    var judgement = manualField(form, 'judgement').trim();
    var sourceRaw = manualField(form, 'source_video').trim();

    var errors = [];
    if (!Core.isValidRepoName(cleanName)) errors.push({ field: 'manual-name', message: 'Enter the repo as owner/repo, for example localsend/localsend.' });
    if (!date) errors.push({ field: 'manual-date', message: 'Choose a valid digest date.' });
    if (TIER_ORDER.indexOf(tier) === -1) errors.push({ field: 'manual-tier', message: 'Choose a tier.' });
    if (Core.EASES.indexOf(ease) === -1) errors.push({ field: 'manual-ease', message: 'Choose an install ease.' });
    if (!background) errors.push({ field: 'manual-background', message: 'Add a short background for the repo.' });
    if (!problem) errors.push({ field: 'manual-problem', message: 'Add the problem this repo solves.' });
    if (!judgement) errors.push({ field: 'manual-judgement', message: 'Add your hardnosed judgement.' });
    var source = '';
    if (sourceRaw) {
      source = Core.safeHttpUrl(sourceRaw);
      var hasRealHost = false;
      if (source) {
        try {
          var parsedSource = new URL(source);
          hasRealHost = parsedSource.hostname.indexOf('.') !== -1 && parsedSource.hostname.indexOf(' ') === -1;
        } catch (error) { hasRealHost = false; }
      }
      if (!source || !hasRealHost) {
        source = '';
        errors.push({ field: 'manual-source', message: 'The source video must be a full http or https link with a real domain.' });
      }
    }
    if (errors.length) {
      showManualErrors(errors);
      return;
    }

    var title = Core.DEFAULT_TITLE;
    var hasDigest = state.digests.some(function (digest) { return digest.date === date; });
    if (hasDigest) {
      var existingTitle = digestTitleFor(date);
      if (existingTitle && existingTitle !== 'YouTube roundups') title = existingTitle;
    }

    var feed = Core.normalizeFeed({
      digest_date: date,
      title: title,
      repos: [{
        name: cleanName,
        tier: tier,
        date: date,
        background: background,
        problem_solved: problem,
        install_ease: ease,
        install_note: installNote,
        judgement: judgement,
        source_video_url: source
      }],
      videos: []
    }, { categories: state.categories });

    var merged = Core.mergeCatalogs(state, feed);
    state.repos = merged.repos;
    state.videos = merged.videos;
    state.digests = merged.digests;
    var added = merged.added.repos > 0;
    var repoId = feed.repos[0].id;
    var saved = findRepo(repoId) || feed.repos[0];

    ensureSelectedDate();
    ui.selectedDate = date;
    ui.tier = 'all';
    ui.query = '';
    ui.pasteNotice = null;
    ui.manualNotice = {
      title: added ? 'Repo added' : 'Repo updated',
      text: saved.name + (added ? ' is now in the ' : ' was already in this edition. Its copy is refreshed for the ') + formatFullDate(date) + ' edition.' + (added ? '' : ' Your triage was kept.'),
      date: date
    };
    saveState();
    renderShell();
    renderMain();
    revealNoticeIn('#manual-panel');
    showToast(added ? 'Added ' + saved.name + ' to ' + formatShortDate(date) + '.' : 'Updated ' + saved.name + ' in ' + formatShortDate(date) + '. Triage was kept.');
  }

  /* ---------- Events and start-up ---------- */

  function onDocumentClick(event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var navButton = target.closest('[data-nav]');
    if (navButton) {
      event.preventDefault();
      switchTab(navButton.getAttribute('data-nav'));
      return;
    }
    var actionButton = target.closest('[data-action]');
    if (actionButton) {
      if (actionButton.disabled) return;
      event.preventDefault();
      handleAction(actionButton);
    }
  }

  function onDocumentInput(event) {
    var target = event.target;
    if (!target || !target.matches) return;

    if (target.id === 'feed-search') {
      ui.query = target.value;
      updateFeedResults();
      return;
    }
    if (target.matches('[data-category-input]')) {
      saveCategoryName(target.getAttribute('data-category-input'), target.value);
      return;
    }
    if (target.matches('[data-triage-search]')) {
      var kind = target.getAttribute('data-triage-search');
      if (kind) {
        ui.triageQueries[kind] = target.value;
        updateTriageResults(kind);
      }
      return;
    }
    if (target.matches('[data-note-input]')) {
      var repo = findRepo(target.getAttribute('data-note-input'));
      if (!repo) return;
      repo.note = target.value;
      saveState();
      autoGrow(target);
      var panel = target.closest('.note-panel');
      var status = panel ? panel.querySelector('.note-status') : null;
      if (status) status.textContent = repo.note.trim() ? 'Saved locally' : 'Type to add a note. It saves as you type.';
      return;
    }
    if (target.id === 'paste-text') {
      ui.pasteText = target.value;
      updatePastePreviewDom();
      return;
    }
    if (target.id === 'feed-url') {
      target.removeAttribute('aria-invalid');
      var feedError = $('feed-form-error');
      if (feedError) feedError.hidden = true;
      return;
    }
    if (target.closest('#manual-form')) {
      target.removeAttribute('aria-invalid');
      var manualError = $('manual-error');
      if (manualError) manualError.hidden = true;
    }
  }

  function onDocumentChange(event) {
    var target = event.target;
    if (!target || !target.matches) return;

    if (target.id === 'date-select') {
      ui.selectedDate = target.value || 'all';
      saveState();
      renderMain();
      return;
    }
    if (target.id === 'sort-select') {
      setSort(target.value);
      updateFeedResults();
      return;
    }
    if (target.matches('[data-category-input]')) {
      saveCategoryName(target.getAttribute('data-category-input'), target.value);
      renderMain();
      return;
    }
    if (target.matches('[data-note-input]')) {
      if (ui.query.trim() && ui.tab === 'feed') updateFeedResults();
      return;
    }
    if (target.id === 'backup-file') {
      var file = target.files && target.files[0];
      target.value = '';
      handleBackupFile(file);
      return;
    }
    if (target.id === 'feed-url') {
      target.removeAttribute('aria-invalid');
      var feedError = $('feed-form-error');
      if (feedError) feedError.hidden = true;
      return;
    }
    if (target.closest('#manual-form')) {
      target.removeAttribute('aria-invalid');
      var manualError = $('manual-error');
      if (manualError) manualError.hidden = true;
    }
  }

  function onDocumentSubmit(event) {
    var form = event.target;
    if (!form || !form.id) return;
    if (form.id === 'live-feed-form') {
      event.preventDefault();
      submitLiveFeed();
    } else if (form.id === 'paste-form') {
      event.preventDefault();
      submitPaste();
    } else if (form.id === 'manual-form') {
      event.preventDefault();
      submitManualForm(form);
    }
  }

  function onDocumentKeydown(event) {
    var root = $('modal-root');
    if (!root || root.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.key !== 'Tab') return;
    var candidates = root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    var visible = Array.prototype.filter.call(candidates, function (el) {
      return !el.disabled && el.offsetParent !== null;
    });
    if (!visible.length) return;
    var first = visible[0];
    var last = visible[visible.length - 1];
    var active = document.activeElement;
    if (!root.contains(active)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function onDocumentError(event) {
    var img = event.target;
    if (!img || img.tagName !== 'IMG' || !img.classList || !img.classList.contains('thumb-img')) return;
    img.style.display = 'none';
    var parent = img.parentElement;
    if (parent) parent.classList.add('is-fallback');
  }

  function onModalClick(event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var actionButton = target.closest('[data-modal-action]');
    if (actionButton) {
      var action = actionButton.getAttribute('data-modal-action');
      if (action === 'cancel') closeModal();
      else if (action === 'confirm-backup') confirmBackupImport();
      return;
    }
    if (target.matches('[data-modal-backdrop]')) closeModal();
  }

  function hydrateStaticIcons() {
    var slots = document.querySelectorAll('[data-icon]');
    for (var i = 0; i < slots.length; i += 1) {
      if (!slots[i].firstElementChild) slots[i].innerHTML = icon(slots[i].getAttribute('data-icon'));
    }
  }

  function bindEvents() {
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('input', onDocumentInput);
    document.addEventListener('change', onDocumentChange);
    document.addEventListener('submit', onDocumentSubmit);
    document.addEventListener('keydown', onDocumentKeydown);
    document.addEventListener('error', onDocumentError, true);
    document.addEventListener('touchstart', onDocumentTouchStart, { passive: true });
    document.addEventListener('touchmove', onDocumentTouchMove, { passive: true });
    document.addEventListener('touchend', onDocumentTouchEnd, { passive: true });
    document.addEventListener('touchcancel', onDocumentTouchCancel, { passive: true });
    var modalRoot = $('modal-root');
    if (modalRoot) modalRoot.addEventListener('click', onModalClick);
    if (window.matchMedia) {
      var schemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
      if (schemeQuery.addEventListener) schemeQuery.addEventListener('change', onSystemThemeChange);
      else if (schemeQuery.addListener) schemeQuery.addListener(onSystemThemeChange);
    }
  }

  function init() {
    state = loadState();
    syncCategories();
    restoreUiPrefs();
    ensureSelectedDate();
    ui.roundupsOpen = state.ui ? state.ui.roundupsOpen !== false : true;
    syncStatus = state.liveFeedUrl ? 'syncing' : 'builtin';
    syncError = '';

    applyTheme();
    hydrateStaticIcons();
    bindEvents();
    saveState();

    try {
      renderShell();
      renderMain();
    } catch (error) {
      console.error('RepoDigest could not render saved data.', error);
      cancelActiveSync();
      state = Core.createSeedState(SEED);
      syncCategories();
      restoreUiPrefs();
      ui.tab = 'feed';
      ui.query = '';
      ui.openNotes = new Set();
      ui.roundupsOpen = true;
      syncStatus = state.liveFeedUrl ? 'offline' : 'builtin';
      applyTheme();
      renderShell();
      renderMain();
      showToast('Saved data could not be read. The starter set was restored.', true);
    }

    if (state.liveFeedUrl) syncFeed({ auto: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
