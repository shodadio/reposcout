/* RepoDigest data layer: normalization, merging, Markdown parsing, backups.
   Works as a browser global (RepoDigestCore) and as a Node module for checks. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RepoDigestCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = 6;
  var STORAGE_KEY = 'repodigest_v6';
  var LOCAL_HISTORY_DAYS = 45;
  var LEGACY_FEED_URL = 'https://raw.githubusercontent.com/shodadio/repodigest/main/feed/latest.json';
  var LEGACY_KEYS = ['repodigest_v5', 'repodigest_v4', 'repodigest_v3', 'repodigest_v2', 'repodigest_v1', 'repodigest'];
  var DEFAULT_TITLE = 'Daily GitHub Repo Roundup';
  var TIER_ORDER = ['try-today', 'wait-for-tinkering', 'intellectually-interesting', 'impractical'];
  var TIERS = {
    'try-today': {
      label: 'Try Today',
      description: 'Immediate payoff, low setup friction, daily use.'
    },
    'wait-for-tinkering': {
      label: 'Wait for Tinkering',
      description: 'Promising workflow or creative upside; save it for a quiet afternoon.'
    },
    'intellectually-interesting': {
      label: 'Intellectually Interesting',
      description: 'Worth knowing as a technology signal, even if you never install it.'
    },
    'impractical': {
      label: 'Impractical',
      description: 'Fascinating to follow, not worth putting on your own desk.'
    }
  };
  var EASES = ['Easy', 'Moderate', 'Hard'];
  var SORTS = ['newest', 'easy-first', 'hard-first'];
  var DEFAULT_COPY = {
    background: 'No background was included for this repo.',
    problem_solved: 'No problem statement was included for this repo.',
    judgement: 'No verdict was included. Open the repo and make your own call.'
  };

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function text(value) {
    return typeof value === 'string' ? value : (value === null || value === undefined ? '' : String(value));
  }

  function cleanText(value) {
    return text(value).replace(/\s+/g, ' ').trim();
  }

  function copyText(value) {
    return text(value).replace(/\r\n?/g, '\n').trim();
  }

  function cleanList(value, maxItems, maxLength) {
    if (!Array.isArray(value)) return [];
    var out = [];
    for (var i = 0; i < value.length && out.length < maxItems; i += 1) {
      var item = cleanText(value[i]);
      if (item) out.push(item.slice(0, maxLength));
    }
    return out;
  }

  var SIGNAL_KEYS = ['stars', 'starsToday', 'trendingRank', 'hnPoints', 'hnComments', 'hnAgeHours', 'homebrewInstalls'];

  function cleanSignals(value) {
    var out = {};
    if (!isObject(value)) return out;
    SIGNAL_KEYS.forEach(function (key) {
      var raw = value[key];
      if (raw === null || raw === undefined || raw === '') return;
      var number = Number(raw);
      if (Number.isFinite(number)) out[key] = number;
    });
    return out;
  }

  function cleanScore(value) {
    if (value === null || value === undefined || value === '') return null;
    var number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function cleanKeywords(value) {
    if (!Array.isArray(value)) return [];
    var out = [];
    value.forEach(function (item) {
      var raw = cleanText(item).toLowerCase().replace(/\s+/g, ' ');
      if (!raw) return;
      var isTopic = raw.indexOf('topic:') === 0;
      var body = isTopic ? raw.slice(6).trim() : raw;
      if (body.length < 2 || body.length > 40) return;
      var keyword = isTopic ? 'topic:' + body : body;
      if (out.indexOf(keyword) === -1 && out.length < 12) out.push(keyword);
    });
    return out;
  }

  function cleanFrozenPicks(value) {
    var out = {};
    if (!isObject(value)) return out;
    Object.keys(value).forEach(function (date) {
      var cleanDate = normalizeDate(date);
      if (!cleanDate || !Array.isArray(value[date])) return;
      var list = [];
      value[date].forEach(function (entry) {
        if (!isObject(entry)) return;
        var id = cleanText(entry.id).slice(0, 80);
        if (!id || list.length >= 5) return;
        list.push({ id: id, score: Number.isFinite(Number(entry.score)) ? Number(entry.score) : 0 });
      });
      if (list.length) out[cleanDate] = list;
    });
    return out;
  }

  function pad(number) {
    return number < 10 ? '0' + number : String(number);
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function shiftDate(iso, days) {
    var date = new Date(iso + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + days);
    return date.getUTCFullYear() + '-' + pad(date.getUTCMonth() + 1) + '-' + pad(date.getUTCDate());
  }

  function normalizeDate(value) {
    if (typeof value !== 'string') return '';
    var s = value.trim().slice(0, 10);
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!match) return '';
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    if (year < 2000 || year > 2100) return '';
    var date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
    return s;
  }

  function normalizeIsoDate(value) {
    if (value === null || value === undefined || value === '') return '';
    var date = new Date(value);
    if (isNaN(date.getTime())) return '';
    return date.toISOString();
  }

  function defaultCategories() {
    return TIER_ORDER.map(function (key) {
      return { key: key, label: TIERS[key].label, description: TIERS[key].description };
    });
  }

  function slugCategory(value) {
    return text(value).toLowerCase().replace(/[\u2013\u2014]/g, '-').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function builtinTier(value) {
    var s = text(value).toLowerCase().replace(/[\u2013\u2014]/g, '-').replace(/[^a-z]+/g, ' ').trim();
    if (!s) return '';
    if (/\btry\b/.test(s)) return 'try-today';
    if (/\bwait\b/.test(s) || /\btinker/.test(s)) return 'wait-for-tinkering';
    if (/\bimpractical\b/.test(s) && !/\binteresting\b|\bintellect/.test(s)) return 'impractical';
    if (/\bintellect|\binteresting\b|\bworth knowing\b|\bsignal\b/.test(s)) return 'intellectually-interesting';
    return '';
  }

  function findCategory(value, categories) {
    var builtin = builtinTier(value);
    if (builtin) return builtin;
    var slug = slugCategory(value);
    if (!slug) return '';
    if (Array.isArray(categories)) {
      for (var i = 0; i < categories.length; i += 1) {
        if (categories[i].key === slug || slugCategory(categories[i].label) === slug) return categories[i].key;
      }
    }
    return slug;
  }

  function ensureCategory(categories, value) {
    var key = findCategory(value, categories);
    if (!key) return '';
    for (var i = 0; i < categories.length; i += 1) {
      if (categories[i].key === key) return key;
    }
    categories.push({ key: key, label: cleanText(value) || key, description: '' });
    return key;
  }

  /* A saved list is authoritative, so a removed category stays removed; no list falls back to defaults. */
  function normalizeCategories(raw) {
    var list = [];
    var index = {};
    function add(item, fallbackKey) {
      if (!isObject(item)) return;
      var key = slugCategory(item.key || fallbackKey || item.label || '');
      if (!key) return;
      var label = cleanText(item.label || item.name || '');
      var description = cleanText(item.description || '');
      if (index[key] !== undefined) {
        if (label) list[index[key]].label = label;
        if (description) list[index[key]].description = description;
      } else {
        index[key] = list.length;
        list.push({ key: key, label: label || key, description: description });
      }
    }
    if (Array.isArray(raw)) raw.forEach(function (item) { add(item, ''); });
    else if (isObject(raw)) Object.keys(raw).forEach(function (key) { add(raw[key], key); });
    if (!list.length) return defaultCategories();
    return list;
  }

  function normalizeTier(value, categories) {
    if (Array.isArray(categories)) {
      return ensureCategory(categories, value) || 'intellectually-interesting';
    }
    return builtinTier(value) || 'intellectually-interesting';
  }

  function normalizeEase(value) {
    var s = text(value).toLowerCase();
    if (/\beasy\b|\bbeginner\b|\bsimple\b|\bone[ -]?click\b/.test(s)) return 'Easy';
    if (/\bhard\b|\badvanced\b|\bcomplex\b|\bdeveloper\b/.test(s)) return 'Hard';
    return 'Moderate';
  }

  function cleanRepoName(raw) {
    var s = text(raw).trim().replace(/[<>]/g, '');
    s = s.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '');
    s = s.replace(/^\/+/, '').split(/[?#]/)[0];
    var parts = s.split('/').filter(Boolean);
    if (parts.length >= 2) s = parts[0] + '/' + parts[1].replace(/\.git$/i, '');
    return s;
  }

  function isValidRepoName(name) {
    var parts = text(name).split('/');
    return parts.length === 2 && parts.every(function (part) {
      return /^[A-Za-z0-9_.-]+$/.test(part) && part.charAt(part.length - 1) !== '.';
    });
  }

  function normalizeBranch(value) {
    var branch = cleanText(value);
    if (!/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/.test(branch) || branch.indexOf('..') !== -1) return 'main';
    return branch;
  }

  function hashString(value) {
    var s = text(value);
    var hash = 2166136261;
    for (var i = 0; i < s.length; i += 1) {
      hash ^= s.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function safeHttpUrl(value) {
    if (typeof value !== 'string') return '';
    var s = value.trim();
    if (!s || /[\u0000-\u001F\u007F]/.test(s)) return '';
    if (s.indexOf('//') === 0) s = 'https:' + s;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
    try {
      var url = new URL(s);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
      return url.href;
    } catch (error) {
      return '';
    }
  }

  function normalizeFeedUrl(value) {
    var url = safeHttpUrl(text(value).trim());
    if (!url) return '';
    try {
      var parsed = new URL(url);
      if (!parsed.hostname) return '';
      if (parsed.hostname.indexOf('.') === -1 && parsed.hostname !== 'localhost') return '';
      return url;
    } catch (error) {
      return '';
    }
  }

  function migrateFeedUrl(value, defaultUrl) {
    return defaultUrl && value === LEGACY_FEED_URL ? defaultUrl : value;
  }

  function normalizeChannel(value) {
    var channel = cleanText(value);
    if (!channel) return '';
    return channel.charAt(0) === '@' ? channel : '@' + channel;
  }

  function normalizeRepo(raw, options) {
    if (typeof raw === 'string') raw = { name: raw };
    if (!isObject(raw)) return null;

    var rawName = cleanText(raw.name || raw.repo || raw.repository || raw.full_name || '');
    if (!rawName) return null;
    var candidate = cleanRepoName(rawName);
    var name = isValidRepoName(candidate) ? candidate : rawName;
    var validName = isValidRepoName(name);

    var fallbackDate = normalizeDate(options && options.fallbackDate) || '';
    var date = normalizeDate(raw.date || raw.digest_date || '') || fallbackDate || todayISO();

    var idBase;
    if (validName) {
      idBase = name.toLowerCase();
    } else {
      idBase = cleanText(raw.id || '').toLowerCase().replace(/[^a-z0-9/_-]+/g, '-').replace(/^-+|-+$/g, '');
      if (!idBase) idBase = 'repo-' + hashString(name);
    }
    var id = idBase + '-' + date;

    var githubBase = validName ? 'https://github.com/' + name : '';
    var github = safeHttpUrl(raw.github_url || raw.html_url || raw.repo_url || '') || githubBase;
    var githubRoot = github.replace(/[?#].*$/, '').replace(/\/+$/, '');
    var readme = safeHttpUrl(raw.readme_url || '') || (github ? githubRoot + '#readme' : '');
    var branch = normalizeBranch(raw.default_branch || '');
    var download = safeHttpUrl(raw.download_url || '') || (github ? githubRoot + '/releases/latest' : '');
    var zip = safeHttpUrl(raw.zip_url || '') || (github ? githubRoot + '/archive/refs/heads/' + branch + '.zip' : '');
    var sourceVideo = safeHttpUrl(raw.source_video_url || raw.source_video || '') || '';

    return {
      id: id,
      name: name,
      tier: normalizeTier(raw.tier || raw.ranking || raw.category || '', options && options.categories),
      date: date,
      background: copyText(raw.background || raw.what_it_is || '') || DEFAULT_COPY.background,
      problem_solved: copyText(raw.problem_solved || raw.problem || raw.friction || '') || DEFAULT_COPY.problem_solved,
      install_ease: normalizeEase(raw.install_ease || raw.ease || ''),
      install_note: cleanText(raw.install_note || raw.setup_note || ''),
      judgement: copyText(raw.judgement || raw.judgment || raw.verdict || '') || DEFAULT_COPY.judgement,
      github_url: github,
      readme_url: readme,
      download_url: download,
      zip_url: zip,
      source_video_url: sourceVideo,
      liked: raw.liked === true || raw.liked === 'true',
      saved: raw.saved === true || raw.saved === 'true',
      archived: raw.archived === true || raw.archived === 'true',
      pinned: raw.pinned === true || raw.pinned === 'true',
      topics: cleanList(raw.topics, 12, 32).map(function (topic) { return topic.toLowerCase(); }),
      language: cleanText(raw.language).slice(0, 40),
      sources: cleanList(raw.sources, 6, 32),
      signals: cleanSignals(raw.signals),
      evidence: cleanList(raw.evidence, 12, 220),
      why: cleanText(raw.why).slice(0, 120),
      verdict: cleanText(raw.verdict).slice(0, 200),
      score: cleanScore(raw.score),
      note: typeof raw.note === 'string' ? raw.note : (typeof raw.personal_note === 'string' ? raw.personal_note : (typeof raw.notes === 'string' ? raw.notes : ''))
    };
  }

  function normalizeVideo(raw, fallbackDate) {
    if (typeof raw === 'string') raw = { url: raw };
    if (!isObject(raw)) return null;
    var url = safeHttpUrl(raw.url || raw.video_url || raw.link || '');
    if (!url) return null;
    var date = normalizeDate(raw.date || raw.digest_date || '') || normalizeDate(fallbackDate) || todayISO();
    return {
      id: 'v-' + hashString(date + '|' + url.toLowerCase()),
      date: date,
      title: cleanText(raw.title || raw.name || '') || 'Untitled roundup',
      channel: normalizeChannel(raw.channel || raw.channel_handle || raw.author || ''),
      url: url
    };
  }

  function normalizeDigest(raw) {
    if (typeof raw === 'string') raw = { date: raw };
    if (!isObject(raw)) return null;
    var date = normalizeDate(raw.date || raw.digest_date || '');
    if (!date) return null;
    return {
      date: date,
      title: cleanText(raw.title || raw.name || '') || DEFAULT_TITLE
    };
  }

  function repoKey(repo) {
    return text(repo.name).toLowerCase() + '|' + repo.date;
  }

  function videoKey(video) {
    return video.date + '|' + text(video.url).toLowerCase();
  }

  function emptyCatalog() {
    return { digests: [], repos: [], videos: [] };
  }

  function asCatalog(merged) {
    return { digests: merged.digests, repos: merged.repos, videos: merged.videos };
  }

  function differs(before, after) {
    var seen = {};
    var keys = Object.keys(before).concat(Object.keys(after)).filter(function (key) {
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    });
    return keys.some(function (key) {
      var a = before[key];
      var b = after[key];
      if (a === b) return false;
      if (a && b && typeof a === 'object' && typeof b === 'object') {
        return JSON.stringify(a) !== JSON.stringify(b);
      }
      return true;
    });
  }

  /* Merge a feed into current data. Existing triage fields always survive an update. */
  function mergeCatalogs(base, incoming) {
    base = base || emptyCatalog();
    incoming = incoming || emptyCatalog();

    var repos = (base.repos || []).map(function (repo) { return Object.assign({}, repo); });
    var repoIdIndex = new Map();
    var repoKeyIndex = new Map();
    repos.forEach(function (repo, index) {
      repoIdIndex.set(repo.id, index);
      repoKeyIndex.set(repoKey(repo), index);
    });

    var videos = (base.videos || []).map(function (video) { return Object.assign({}, video); });
    var videoIndex = new Map();
    videos.forEach(function (video, index) { videoIndex.set(videoKey(video), index); });

    var digests = (base.digests || []).map(function (digest) { return Object.assign({}, digest); });
    var digestIndex = new Map();
    digests.forEach(function (digest, index) { digestIndex.set(digest.date, index); });

    var counts = {
      added: { repos: 0, videos: 0, digests: 0 },
      updated: { repos: 0, videos: 0, digests: 0 }
    };

    (incoming.repos || []).forEach(function (incomingRepo) {
      if (!incomingRepo || !incomingRepo.id) return;
      var repo = Object.assign({}, incomingRepo);
      var key = repoKey(repo);
      var index = repoIdIndex.has(repo.id) ? repoIdIndex.get(repo.id) : repoKeyIndex.get(key);
      if (index !== undefined) {
        var existing = repos[index];
        var merged = Object.assign({}, repo, {
          id: existing.id,
          background: (repo.background === DEFAULT_COPY.background && existing.background) ? existing.background : repo.background,
          problem_solved: (repo.problem_solved === DEFAULT_COPY.problem_solved && existing.problem_solved) ? existing.problem_solved : repo.problem_solved,
          judgement: (repo.judgement === DEFAULT_COPY.judgement && existing.judgement) ? existing.judgement : repo.judgement,
          install_note: (!repo.install_note && existing.install_note) ? existing.install_note : repo.install_note,
          liked: existing.liked === true,
          saved: existing.saved === true,
          archived: existing.archived === true,
          pinned: existing.pinned === true,
          note: existing.note || ''
        });
        if (differs(existing, merged)) counts.updated.repos += 1;
        repos[index] = merged;
        repoIdIndex.set(merged.id, index);
        repoKeyIndex.set(repoKey(merged), index);
      } else {
        repos.push(repo);
        repoIdIndex.set(repo.id, repos.length - 1);
        repoKeyIndex.set(key, repos.length - 1);
        counts.added.repos += 1;
      }
    });

    (incoming.videos || []).forEach(function (incomingVideo) {
      if (!incomingVideo || !incomingVideo.url || !incomingVideo.date) return;
      var video = Object.assign({}, incomingVideo);
      var key = videoKey(video);
      if (videoIndex.has(key)) {
        var index = videoIndex.get(key);
        var existing = videos[index];
        var mergedVideo = Object.assign({}, existing, {
          title: video.title || existing.title,
          channel: video.channel || existing.channel,
          url: video.url,
          date: video.date
        });
        if (differs(existing, mergedVideo)) counts.updated.videos += 1;
        videos[index] = mergedVideo;
      } else {
        videos.push(video);
        videoIndex.set(key, videos.length - 1);
        counts.added.videos += 1;
      }
    });

    (incoming.digests || []).forEach(function (incomingDigest) {
      if (!incomingDigest || !incomingDigest.date) return;
      var title = cleanText(incomingDigest.title) || DEFAULT_TITLE;
      if (digestIndex.has(incomingDigest.date)) {
        var existingDigest = digests[digestIndex.get(incomingDigest.date)];
        var existingIsGeneric = existingDigest.title === DEFAULT_TITLE || existingDigest.title === 'YouTube roundups' || !existingDigest.title;
        if (title !== existingDigest.title && (existingIsGeneric || title !== DEFAULT_TITLE)) {
          existingDigest.title = title;
          counts.updated.digests += 1;
        }
      } else {
        digests.push({ date: incomingDigest.date, title: title });
        digestIndex.set(incomingDigest.date, digests.length - 1);
        counts.added.digests += 1;
      }
    });

    repos.forEach(function (repo) {
      if (repo.date && !digestIndex.has(repo.date)) {
        digests.push({ date: repo.date, title: DEFAULT_TITLE });
        digestIndex.set(repo.date, digests.length - 1);
        counts.added.digests += 1;
      }
    });
    videos.forEach(function (video) {
      if (video.date && !digestIndex.has(video.date)) {
        digests.push({ date: video.date, title: 'YouTube roundups' });
        digestIndex.set(video.date, digests.length - 1);
        counts.added.digests += 1;
      }
    });

    digests.sort(function (a, b) { return b.date.localeCompare(a.date); });

    return {
      digests: digests,
      repos: repos,
      videos: videos,
      added: counts.added,
      updated: counts.updated
    };
  }

  /* Normalize one digest, an array of digests, a { feeds: [] } payload, or a full backup. */
  function normalizeFeed(raw, options) {
    if (Array.isArray(raw)) {
      var combined = emptyCatalog();
      raw.forEach(function (item) {
        combined = asCatalog(mergeCatalogs(combined, normalizeFeed(item, options)));
      });
      return combined;
    }
    if (!isObject(raw)) return emptyCatalog();

    if (Array.isArray(raw.feeds)) {
      var combinedFeeds = emptyCatalog();
      raw.feeds.forEach(function (item) {
        combinedFeeds = asCatalog(mergeCatalogs(combinedFeeds, normalizeFeed(item, options)));
      });
      if (Array.isArray(raw.repos) || Array.isArray(raw.videos)) {
        var topLevel = normalizeFeed(Object.assign({}, raw, { feeds: undefined }), options);
        combinedFeeds = asCatalog(mergeCatalogs(combinedFeeds, topLevel));
      }
      return combinedFeeds;
    }

    var rawRepos = Array.isArray(raw.repos) ? raw.repos : (Array.isArray(raw.repositories) ? raw.repositories : []);
    var rawVideos = Array.isArray(raw.videos) ? raw.videos : [];
    var explicitDigests = (Array.isArray(raw.digests) ? raw.digests : []).map(normalizeDigest).filter(Boolean);
    var explicitFeedDate = normalizeDate(raw.digest_date || raw.date || '');
    var guessedRepoDates = rawRepos.map(function (item) {
      return isObject(item) ? normalizeDate(item.date || item.digest_date || '') : '';
    }).filter(Boolean);
    var guessedVideoDates = rawVideos.map(function (item) {
      return isObject(item) ? normalizeDate(item.date || item.digest_date || '') : '';
    }).filter(Boolean);

    if (!explicitDigests.length && !explicitFeedDate && !rawRepos.length && !rawVideos.length) {
      return emptyCatalog();
    }

    var guessDate = explicitFeedDate || (explicitDigests.length ? explicitDigests[0].date : '') ||
      guessedRepoDates[0] || guessedVideoDates[0] || todayISO();
    var title = cleanText(raw.title || raw.name || '') || DEFAULT_TITLE;

    var repos = rawRepos.map(function (item) {
      return normalizeRepo(item, {
        fallbackDate: explicitFeedDate || guessDate,
        categories: options && options.categories
      });
    }).filter(Boolean);
    var videos = rawVideos.map(function (item) {
      return normalizeVideo(item, explicitFeedDate || guessDate);
    }).filter(Boolean);

    var digests = explicitDigests.slice();
    if (!explicitDigests.length) {
      digests.push({ date: explicitFeedDate || guessDate, title: title });
    }

    return asCatalog(mergeCatalogs(emptyCatalog(), { digests: digests, repos: repos, videos: videos }));
  }

  function emptyState() {
    return {
      version: VERSION,
      digests: [],
      repos: [],
      videos: [],
      liveFeedUrl: '',
      theme: 'light',
      lastSyncedAt: null,
      categories: defaultCategories(),
      keywords: [],
      frozen: {},
      ui: { roundupsOpen: true }
    };
  }

  /* Accept v6 and legacy shapes. Returns null if the value has no catalog arrays at all. */
  function normalizeState(raw, options) {
    if (!isObject(raw)) return null;
    var hasAnyArray = Array.isArray(raw.repos) || Array.isArray(raw.repositories) ||
      Array.isArray(raw.videos) || Array.isArray(raw.digests);
    if (!hasAnyArray) return null;

    var hasFeedMeta = raw.digest_date || raw.date || raw.title;
    var feedInput = {
      digests: Array.isArray(raw.digests) ? raw.digests : [],
      repos: Array.isArray(raw.repos) ? raw.repos : (Array.isArray(raw.repositories) ? raw.repositories : []),
      videos: Array.isArray(raw.videos) ? raw.videos : []
    };
    if (hasFeedMeta) {
      if (raw.digest_date || raw.date) feedInput.digest_date = raw.digest_date || raw.date;
      if (raw.title) feedInput.title = raw.title;
    }

    var categories = normalizeCategories(raw.categories);
    var catalog = normalizeFeed(feedInput, { categories: categories });
    if (isObject(raw.triage)) {
      catalog.repos = catalog.repos.map(function (repo) {
        var triage = raw.triage[repo.id] || raw.triage[repo.name] || raw.triage[repo.name.toLowerCase()];
        if (!isObject(triage)) return repo;
        return Object.assign({}, repo, {
          liked: repo.liked || triage.liked === true,
          saved: repo.saved || triage.saved === true,
          archived: repo.archived || triage.archived === true,
          pinned: repo.pinned || triage.pinned === true,
          note: repo.note || (typeof triage.note === 'string' ? triage.note : (typeof triage.notes === 'string' ? triage.notes : ''))
        });
      });
    }

    var theme = raw.theme === 'dark' ? 'dark' : (raw.theme === 'auto' ? 'auto' : (raw.theme === 'light' ? 'light' : ((options && options.fallbackTheme === 'dark') ? 'dark' : 'light')));
    var roundupsOpen = true;
    if (isObject(raw.ui) && typeof raw.ui.roundupsOpen === 'boolean') roundupsOpen = raw.ui.roundupsOpen;
    else if (typeof raw.roundupsOpen === 'boolean') roundupsOpen = raw.roundupsOpen;
    var sortBy = isObject(raw.ui) && typeof raw.ui.sortBy === 'string' ? raw.ui.sortBy : raw.sortBy;
    if (SORTS.indexOf(sortBy) === -1) sortBy = 'newest';
    var ui = { roundupsOpen: roundupsOpen, sortBy: sortBy };
    if (isObject(raw.ui)) {
      if (typeof raw.ui.tab === 'string') ui.tab = raw.ui.tab;
      if (typeof raw.ui.tier === 'string') ui.tier = raw.ui.tier;
      if (typeof raw.ui.date === 'string') ui.date = raw.ui.date;
      if (typeof raw.ui.ignorePlatforms === 'boolean') ui.ignorePlatforms = raw.ui.ignorePlatforms;
    }
    if (typeof raw.tab === 'string' && !ui.tab) ui.tab = raw.tab;

    return {
      version: VERSION,
      digests: catalog.digests,
      repos: catalog.repos,
      videos: catalog.videos,
      liveFeedUrl: normalizeFeedUrl(raw.liveFeedUrl || raw.feedUrl || raw.feed_url || raw.live_feed_url || ''),
      theme: theme,
      lastSyncedAt: normalizeIsoDate(raw.lastSyncedAt || raw.lastSynced || raw.last_sync || '') || null,
      categories: categories,
      keywords: cleanKeywords(raw.keywords),
      frozen: cleanFrozenPicks(raw.frozen),
      ui: ui
    };
  }

  function createSeedState(seed) {
    return normalizeState(seed) || emptyState();
  }

  function makeBackup(state) {
    var clean = normalizeState(state) || emptyState();
    return {
      app: 'RepoDigest',
      version: VERSION,
      exported_at: new Date().toISOString(),
      digests: clean.digests,
      repos: clean.repos,
      videos: clean.videos,
      liveFeedUrl: clean.liveFeedUrl,
      theme: clean.theme,
      lastSyncedAt: clean.lastSyncedAt,
      categories: clean.categories,
      keywords: clean.keywords,
      frozen: clean.frozen,
      ui: clean.ui
    };
  }

  /* Return a copy without untouched editions older than 45 days.
     Liked, saved, archived, pinned, and noted repos stay so local pruning never drops user work. */
  function pruneHistory(state) {
    var digests = state.digests || [];
    var repos = state.repos || [];
    var videos = state.videos || [];
    var today = todayISO();
    var newest = digests.concat(repos, videos).map(function (item) { return item.date; })
      .filter(function (date) { return date <= today; }).sort().pop();
    if (!newest) return state;
    var cutoff = shiftDate(newest, -(LOCAL_HISTORY_DAYS - 1));
    function recent(item) { return item.date >= cutoff; }
    var keptRepos = repos.filter(function (repo) {
      return recent(repo) || repo.liked || repo.saved || repo.archived || repo.pinned || (repo.note && repo.note.trim());
    });
    var keptDates = new Set(keptRepos.map(function (repo) { return repo.date; }));
    var frozen = isObject(state.frozen) ? state.frozen : {};
    var keptFrozen = {};
    Object.keys(frozen).forEach(function (date) {
      if (date >= cutoff || keptDates.has(date)) keptFrozen[date] = frozen[date];
    });
    return Object.assign({}, state, {
      digests: digests.filter(function (digest) { return recent(digest) || keptDates.has(digest.date); }),
      repos: keptRepos,
      videos: videos.filter(recent),
      frozen: keptFrozen
    });
  }

  function stripMarkdown(value) {
    return text(value)
      .replace(/\*\*|__|~~/g, '')
      .replace(/`/g, '')
      .replace(/\*/g, '');
  }

  function cleanFieldValue(value) {
    return stripMarkdown(value)
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\s*[|;]\s*$/, '')
      .replace(/(?:\s*[\u2013\u2014-]\s*)+$/, '')
      .trim();
  }

  function tierFromHeading(heading) {
    var lower = text(heading).toLowerCase();
    if (/\bimpractical\b/.test(lower) && !/\bintellect|\binteresting\b/.test(lower)) return 'impractical';
    if (/\bwait\b|\btinker/.test(lower)) return 'wait-for-tinkering';
    if (/\btry\b/.test(lower)) return 'try-today';
    if (/\bintellect|\binteresting\b|\bworth knowing\b|\bsignal\b/.test(lower)) return 'intellectually-interesting';
    return '';
  }

  function splitInstall(value) {
    var raw = cleanFieldValue(value);
    if (!raw) return { ease: 'Moderate', note: '' };
    var match = /^(easy|moderate|hard)\b/i.exec(raw);
    if (match) {
      return {
        ease: normalizeEase(match[1]),
        note: raw.slice(match[0].length).replace(/^\s*(?:[\u2013\u2014\-:|/(]\s*)+/, '').replace(/\)\s*$/, '').trim()
      };
    }
    return { ease: normalizeEase(raw), note: raw };
  }

  /* Markdown format: tier headings (## Try Today) plus one `owner/repo` per line.
     Optional labels: Background:, Problem solved:, Install:, Judgement:. */
  function parseMarkdownDigest(markdown, fallbackDate, categories) {
    var source = typeof markdown === 'string' ? markdown.replace(/\r\n?/g, '\n') : '';
    var lines = source.split('\n');
    var title = '';
    var date = '';
    var currentTier = '';
    var found = [];

    lines.forEach(function (rawLine) {
      var line = rawLine.trim();
      if (!line) return;

      var heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (heading) {
        var headingText = cleanText(stripMarkdown(heading[2]));
        if (!date) {
          var headingDate = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(headingText);
          if (headingDate) date = normalizeDate(headingDate[1]);
        }
        if (heading[1].length === 1 && !title && !builtinTier(headingText)) {
          title = headingText;
          currentTier = '';
          return;
        }
        var tier = Array.isArray(categories) ? ensureCategory(categories, headingText) : tierFromHeading(headingText);
        if (tier) {
          currentTier = tier;
          return;
        }
        currentTier = '';
        return;
      }

      if (!date && line.indexOf('`') === -1) {
        var dateMatch = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(line);
        if (dateMatch) {
          var parsedDate = normalizeDate(dateMatch[1]);
          if (parsedDate) date = parsedDate;
        }
      }

      if (!currentTier) return;

      var matches = Array.from(line.matchAll(/`([^`\n]+)`/g));
      var repoMatch = null;
      var repoName = '';
      for (var i = 0; i < matches.length; i += 1) {
        var candidate = cleanRepoName(matches[i][1]);
        if (isValidRepoName(candidate)) {
          repoMatch = matches[i];
          repoName = candidate;
          break;
        }
      }
      if (!repoMatch) return;

      var rest = line.slice(0, repoMatch.index) + ' ' + line.slice(repoMatch.index + repoMatch[0].length);
      rest = stripMarkdown(rest).replace(/^[\s*_~\-:\u2013\u2014;,.|]+/, '').trim();

      var fields = { background: '', problem_solved: '', install: '', judgement: '' };
      var labelRegex = /\b(background|problem solved|problem|hardnosed judgement|judgement|judgment|verdict|install(?:\s*\/\s*run)?(?:\s+ease)?|ease)\s*:/gi;
      var labels = Array.from(rest.matchAll(labelRegex));
      if (!labels.length) {
        fields.background = cleanFieldValue(rest);
      } else {
        var prefix = cleanFieldValue(rest.slice(0, labels[0].index));
        if (prefix) fields.background = prefix;
        labels.forEach(function (match, index) {
          var start = match.index + match[0].length;
          var end = index + 1 < labels.length ? labels[index + 1].index : rest.length;
          var value = cleanFieldValue(rest.slice(start, end));
          if (!value) return;
          var key = match[1].toLowerCase();
          var dest = 'background';
          if (key.indexOf('problem') === 0) dest = 'problem_solved';
          else if (key.indexOf('install') === 0 || key === 'ease') dest = 'install';
          else if (key.indexOf('judg') !== -1) dest = 'judgement';
          fields[dest] = fields[dest] ? fields[dest] + ' ' + value : value;
        });
      }

      var install = splitInstall(fields.install);
      found.push({
        name: repoName,
        tier: currentTier,
        date: date || normalizeDate(fallbackDate) || todayISO(),
        background: fields.background,
        problem_solved: fields.problem_solved,
        install_ease: install.ease,
        install_note: install.note,
        judgement: fields.judgement
      });
    });

    if (!found.length) return emptyCatalog();
    var digestDate = date || normalizeDate(fallbackDate) || todayISO();
    return normalizeFeed({
      digest_date: digestDate,
      title: title || 'Markdown digest',
      repos: found,
      videos: []
    }, { categories: categories });
  }

  function markdownExample(date) {
    var day = normalizeDate(date) || todayISO();
    return [
      '# Daily GitHub Repo Roundup',
      'Date: ' + day,
      '',
      '## Try Today',
      '- `usememos/memos` \u2014 Background: A lightweight, self-hosted notes app. Problem solved: Quick notes that are not trapped in a big workspace. Install: Moderate \u2014 Run it with Docker or try the hosted demo. Judgement: A calm place for short notes, if you are happy to run one container.',
      '',
      '## Wait for Tinkering',
      '- `slidevjs/slidev` \u2014 Background: A slide deck builder for people who like Markdown. Problem solved: Turning a text outline into a polished talk. Install: Moderate \u2014 Needs Node.js and a terminal. Judgement: Save it for the next talk that deserves more than a plain template.'
    ].join('\n');
  }

  function jsonExample(date) {
    var day = normalizeDate(date) || todayISO();
    var example = {
      digest_date: day,
      title: DEFAULT_TITLE,
      videos: [],
      repos: [
        {
          id: 'usememos/memos-' + day,
          name: 'usememos/memos',
          tier: 'try-today',
          date: day,
          background: 'A lightweight, self-hosted notes app.',
          problem_solved: 'Quick notes that are not trapped in a big workspace.',
          install_ease: 'Moderate',
          install_note: 'Run it with Docker or try the hosted demo.',
          judgement: 'A calm place for short notes, if you are happy to run one container.',
          github_url: 'https://github.com/usememos/memos',
          readme_url: 'https://github.com/usememos/memos#readme',
          download_url: 'https://github.com/usememos/memos/releases/latest',
          zip_url: 'https://github.com/usememos/memos/archive/refs/heads/main.zip',
          source_video_url: ''
        }
      ]
    };
    return JSON.stringify(example, null, 2);
  }

  return {
    VERSION: VERSION,
    STORAGE_KEY: STORAGE_KEY,
    LEGACY_KEYS: LEGACY_KEYS,
    DEFAULT_TITLE: DEFAULT_TITLE,
    TIER_ORDER: TIER_ORDER,
    TIERS: TIERS,
    normalizeCategories: normalizeCategories,
    EASES: EASES,
    SORTS: SORTS,
    DEFAULT_COPY: DEFAULT_COPY,
    todayISO: todayISO,
    normalizeDate: normalizeDate,
    normalizeIsoDate: normalizeIsoDate,
    normalizeTier: normalizeTier,
    normalizeEase: normalizeEase,
    normalizeFeedUrl: normalizeFeedUrl,
    migrateFeedUrl: migrateFeedUrl,
    cleanRepoName: cleanRepoName,
    isValidRepoName: isValidRepoName,
    safeHttpUrl: safeHttpUrl,
    hashString: hashString,
    normalizeRepo: normalizeRepo,
    normalizeVideo: normalizeVideo,
    normalizeDigest: normalizeDigest,
    normalizeFeed: normalizeFeed,
    normalizeState: normalizeState,
    createSeedState: createSeedState,
    emptyState: emptyState,
    emptyCatalog: emptyCatalog,
    mergeCatalogs: mergeCatalogs,
    makeBackup: makeBackup,
    pruneHistory: pruneHistory,
    parseMarkdownDigest: parseMarkdownDigest,
    markdownExample: markdownExample,
    jsonExample: jsonExample
  };
});
