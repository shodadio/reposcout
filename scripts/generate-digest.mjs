#!/usr/bin/env node
/* Build one RepoDigest feed from the public GitHub API.
   Runs in .github/workflows/daily-digest.yml, or locally with `npm run digest`.

   Environment:
     GITHUB_TOKEN   Optional. Avoids the low anonymous API rate limit.
     DIGEST_DATE    Optional YYYY-MM-DD (UTC). Defaults to today. */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FEED_FILE = path.join(ROOT, 'feed/latest.json');
const HISTORY_FILE = path.join(ROOT, 'feed/history.json');
const TITLE = 'Daily GitHub Repo Roundup';
const TIER_ORDER = ['try-today', 'wait-for-tinkering', 'intellectually-interesting', 'impractical'];
const LIMIT = 8;
const HISTORY_DAYS = 45;
const KEEP_HISTORY_DAYS = 365;
const SEARCH_PAGE_SIZE = 100;
const REPO_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/* Signals are tested against one lower-case haystack: name, description, and topics.
   Hyphens are turned into spaces so topics such as "self-hosted" read like prose. */
const SIGNAL = {
  ai: /\b(?:ai|artificial intelligence|machine learning|deep learning|llms?|large language models?|generative ai|genai|gpt|chatgpt|agents?|agentic|ai agents?|rag|retrieval augmented generation|mcp|model context protocol|diffusion|transformers?|neural|pytorch|tensorflow|inference|fine tun\w*|embeddings?|computer vision|nlp|ollama|vllm|deepseek|llama|qwen|gemma|mistral|whisper|comfyui|stable diffusion)\b/,
  practical: /\b(?:productivity|notes?|note taking|bookmarks?|read it later|pdf|markdown|calendar|email|to do|tasks?|clipboard|screenshot|file transfer|file sharing|file manager|download manager|downloader|whiteboard|diagram|slide deck|slides?|presentation|spreadsheet|desktop app|macos app|menu bar|browser extension|chrome extension|firefox extension|vscode extension|obsidian plugin|photo editor|video editor|image editor|screen recorder|rss reader|translation|ocr|resume|debloat|cleaner|launcher)\b/,
  tinker: /\b(?:self hosted|docker|docker compose|homelab|workflow automation|automat\w*|automation|server|infrastructure|devops|monitoring|home assistant|reverse proxy|raspberry pi|nas)\b/,
  consumer: /\b(?:macos|mac app|desktop app|desktop client|menu bar|browser extension|chrome extension|firefox extension|vscode extension|obsidian plugin|web app|mobile app|ios|android|electron|tauri)\b/,
  easy: /\b(?:macos app|mac app|desktop app|desktop client|menu bar|browser extension|chrome extension|firefox extension|vscode extension|obsidian plugin|web app|mobile app|no install|single binary|prebuilt binaries|one click|download the app|homebrew)\b/,
  hard: /\b(?:cuda|requires? (?:a )?gpu|kubernetes|k8s|from source|model weights?|distributed training|fine tun\w*|kernel driver|firmware|embedded)\b/,
  frontier: /\b(?:research|benchmark|dataset|experimental|prototype|quantum|blockchain|web3|crypto(?:currency)?|robotics?|embedded|firmware|kernel|operating system|compiler|programming language|game engine|simulation|reinforcement learning|protein folding|drug discovery|distributed systems?)\b/,
  docker: /\bdocker\b/, 
  selfHosted: /\b(?:self hosted|homelab|home assistant|raspberry pi|reverse proxy)\b/
};

const NOISE_DESCRIPTION = /\b(?:curated|awesome) list\b|\blist of (?:awesome|resources|tools|free)\b|\broadmap (?:for|to)\b|\bcheat ?sheet\b|\binterview (?:questions|prep|preparation)\b|\bfree (?:programming )?(?:books|courses)\b|\b(?:a |an |the )?(?:practical |complete |comprehensive |definitive |open source )?(?:guide|handbook) (?:to|for|of)\b|\bprompt (?:library|collection|book)\b/;
const NOISE_NAME = /(?:^|[-_.])(?:awesome|roadmaps?|cheatsheets?|cheat-sheets?|interviews?|leetcode|tutorials?|courses?|books|free-programming|public-apis|build-your-own|project-based-learning|system-design)(?:$|[-_.])/i;
const NOISE_TOPICS = new Set([
  'awesome', 'awesome-list', 'curated-list', 'roadmap', 'developer-roadmap',
  'tutorial', 'tutorials', 'cheat-sheet', 'cheatsheet', 'interview', 'interview-questions',
  'leetcode', 'course', 'courses', 'learning-resources', 'books', 'book-list',
  'resources', 'free-programming-books', 'system-design', 'public-apis',
  'coding-interview', 'guide', 'guides', 'handbook', 'prompts', 'prompt-library',
  'system-prompts', 'dotfiles'
]);

/* Problem copy uses the description first, then repo topics as a fallback.
   Fall back to a neutral line when neither makes the job clear. */
const SUBJECT_RULES = [
  ['notes', /\b(?:notes?|note taking|markdown|bookmarks?|read it later|to do|tasks?|writing|rss)\b/],
  ['files', /\b(?:pdf|file|download|document|ocr|backup|archive|zip|compress)\b/],
  ['music', /\b(?:music|spotify|playlists?|songs?|lyrics?|audio player)\b/],
  ['media', /\b(?:photo|video edit|image edit|audio|music|podcast|screen record|streaming|media player)\b/],
  ['design', /\b(?:design|diagram|whiteboard|slides?|presentation|drawing|sketch)\b/],
  ['automation', /\b(?:automation|workflow|automat\w*|bots?|cron|scheduler|n8n)\b/],
  ['security', /\b(?:security|privacy|password|encrypt\w*|vpn|firewall|pentest|penetration test\w*|vulnerab\w*)\b/],
  ['ai', SIGNAL.ai],
  ['code', /\b(?:programming language|compiler|developer|debug\w*|ide|sdk|runtime|syntax|code editor)\b/],
  ['data', /\b(?:database|sql|analytics|dashboard|data|spreadsheet|csv|scrap\w*)\b/]
];

const PROBLEM_COPY = {
  notes: 'Keeping notes, links, and written material useful without fighting a bloated workspace.',
  files: 'Handling everyday file chores without an account, an upload limit, or an ad-filled website.',
  music: 'Playing and organizing music without a bloated player or a locked-down library.',
  media: 'Working with video, audio, or images without a heavy editor or a paid cloud subscription.',
  design: 'Turning a rough idea into something visual without opening a heavy design suite.',
  automation: 'Repeating the same small steps between apps and wanting a dependable way to hand them off.',
  security: 'Checking your own setup for weak spots without turning it into a full-time security job.',
  data: 'Getting a straight answer from messy data without standing up a full analytics stack.',
  ai: 'Making sense of fast-moving AI tools without buying into every demo or locking work into a closed platform.',
  code: 'Working on code, tooling, or a new language without adding another fragile layer to the stack.',
  other: 'A focused project with one clear idea; check whether it fits your own routine.'
};

const JUDGEMENT_OPENERS = {
  'try-today': 'Try it today.',
  'wait-for-tinkering': 'Wait for tinkering.',
  'intellectually-interesting': 'Worth knowing, not installing.',
  'impractical': 'Impractical for a busy desk.'
};

const BROWSER_TOPICS = ['browser-extension', 'chrome-extension', 'firefox-extension'];
const CLI_TOPICS = ['cli', 'terminal', 'command-line'];

function todayUTC() {
  return new Date().toISOString().slice(0, 10);
}

function validDate(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) return '';
  return trimmed;
}

function shiftDate(iso, days) {
  const date = new Date(iso + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function daysBetween(from, to) {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}

function cleanDescription(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeHomepage(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  let candidate = value.trim();
  if (candidate.startsWith('//')) candidate = 'https:' + candidate;
  if (!/^https?:\/\//i.test(candidate)) candidate = 'https://' + candidate;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (!url.hostname || (url.hostname.indexOf('.') === -1 && url.hostname !== 'localhost')) return '';
    return url.href.replace(/\/$/, '');
  } catch (error) {
    return '';
  }
}

function normalizeTopics(value) {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map(function (topic) {
    return String(topic || '').trim().toLowerCase().replace(/\s+/g, '-');
  }).filter(Boolean)));
}

function hostOf(value) {
  try { return new URL(value).hostname.replace(/^www\./, ''); } catch (error) { return ''; }
}

function ensureSentence(value) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return /[.!?]$/.test(text) ? text : text + '.';
}

/* Descriptions for the English dashboard must use Latin script, not another script. */
function isMostlyEnglish(value) {
  const text = String(value || '');
  const letters = text.match(/\p{L}/gu) || [];
  if (!letters.length) return false;
  const latin = text.match(/\p{Script=Latin}/gu) || [];
  return latin.length / letters.length >= 0.98;
}

function normalizeBranch(value) {
  const branch = String(value || '').trim();
  if (!/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/.test(branch) || branch.includes('..')) return 'main';
  return branch;
}

function subjectFor(candidate) {
  const sources = [candidate.description, candidate.topics.join(' ')].map(function (value) {
    return value.toLowerCase().replace(/-/g, ' ');
  });
  for (const source of sources) {
    for (const [subject, pattern] of SUBJECT_RULES) {
      if (pattern.test(source)) return subject;
    }
  }
  return candidate.ai ? 'ai' : 'other';
}

/* Turn one GitHub search result into a scored candidate. Returns null for repos we cannot use. */
export function normalizeCandidate(item, digestDate) {
  if (!item || typeof item !== 'object') return null;
  const fullName = String(item.full_name || '').trim();
  if (!REPO_NAME.test(fullName)) return null;
  if (item.fork === true || item.archived === true || item.disabled === true) return null;

  const description = cleanDescription(item.description);
  if (description.length < 20 || !isMostlyEnglish(description)) return null;

  const created = new Date(item.created_at || '');
  if (Number.isNaN(created.getTime())) return null;
  const createdDate = created.toISOString().slice(0, 10);
  if (createdDate > digestDate) return null;

  const topics = normalizeTopics(item.topics);
  if (topics.some(function (topic) { return NOISE_TOPICS.has(topic); })) return null;
  const name = fullName.split('/')[1];
  if (NOISE_NAME.test(name) || NOISE_DESCRIPTION.test(description)) return null;

  const language = typeof item.language === 'string' ? item.language.trim() : '';
  const homepage = safeHomepage(item.homepage);
  const defaultBranch = normalizeBranch(item.default_branch);
  const stars = Number.isFinite(Number(item.stargazers_count)) ? Math.max(0, Number(item.stargazers_count)) : 0;
  if (stars < 20) return null;

  const ageDays = Math.max(1, daysBetween(createdDate, digestDate) + 1);
  const haystack = [fullName, description, topics.join(' ')].join(' ').toLowerCase().replace(/-/g, ' ');

  const ai = SIGNAL.ai.test(haystack);
  const practical = SIGNAL.practical.test(haystack);
  const tinker = SIGNAL.tinker.test(haystack);
  const consumer = SIGNAL.consumer.test(haystack);
  const easy = SIGNAL.easy.test(haystack);
  const hard = SIGNAL.hard.test(haystack);
  const frontier = SIGNAL.frontier.test(haystack);
  const hasDocker = SIGNAL.docker.test(haystack);
  const selfHosted = SIGNAL.selfHosted.test(haystack);

  const ease = hard ? 'Hard' : (easy && !tinker ? 'Easy' : 'Moderate');

  /* Tiers are assigned from clear gates, in priority order:
     frontier projects are impractical unless they are consumer apps;
     AI is only "try today" when it is a low-friction consumer app;
     practical tools are "try today" only when setup is easy;
     everything else waits for tinkering or stays in the signal tier. */
  let tier = 'intellectually-interesting';
  if (!consumer && frontier) tier = 'impractical';
  else if (ai) tier = consumer ? (ease === 'Easy' ? 'try-today' : 'wait-for-tinkering') : 'intellectually-interesting';
  else if (practical) tier = ease === 'Easy' ? 'try-today' : 'wait-for-tinkering';
  else if (tinker) tier = 'wait-for-tinkering';

  /* Rank by reach and growth speed only. No random terms and no tier bonus. */
  const score = Math.log10(stars + 10) + Math.min(stars / ageDays, 100) / 200;

  return {
    fullName: fullName,
    name: name,
    owner: fullName.split('/')[0].toLowerCase(),
    description: description,
    topics: topics,
    language: language,
    homepage: homepage,
    defaultBranch: defaultBranch,
    stars: stars,
    ageDays: ageDays,
    tier: tier,
    ease: ease,
    ai: ai,
    hasDocker: hasDocker,
    selfHosted: selfHosted,
    score: score
  };
}

function installNoteFor(candidate) {
  const topics = candidate.topics;
  const host = hostOf(candidate.homepage);

  if (topics.some(function (topic) { return BROWSER_TOPICS.includes(topic); })) {
    return 'Install it from the browser add-on store, or load the unpacked build from the repo.';
  }
  if (topics.includes('obsidian-plugin')) return 'Install it from the Obsidian community plugins list, or copy it into your vault.';
  if (topics.includes('vscode-extension')) return 'Install it from the editor marketplace, or build the extension from source.';
  if (candidate.hasDocker) return 'Docker is part of the setup; expect to run a container and check its configuration.';
  if (candidate.selfHosted) return 'Plan to host it yourself; expect a server that stays on and some setup.';
  if (candidate.ease === 'Easy') {
    return host
      ? 'Start at ' + host + ', then check the README for install steps.'
      : 'Check the README for a hosted demo or a release build first.';
  }
  if (candidate.language === 'Python' && candidate.ai) return 'Needs Python and model access or a large download; use a clean virtual environment.';
  if (candidate.language === 'Python') return 'Needs Python; follow the README and use a virtual environment so the install stays contained.';
  if (topics.some(function (topic) { return CLI_TOPICS.includes(topic); })) {
    if (candidate.language === 'Go') return 'Download a release binary or run it with go install; expect to work from a terminal.';
    if (candidate.language === 'Rust') return 'Look for a prebuilt binary first; otherwise expect a cargo build and a terminal.';
    if (candidate.language === 'JavaScript' || candidate.language === 'TypeScript') return 'Needs Node.js and a terminal; check the README for npm or pnpm install steps.';
    return 'Check the README for a prebuilt binary first; expect to run it from a terminal.';
  }
  if (candidate.ease === 'Hard') return 'Expect a manual build or system-level setup; read the README before you start.';
  if (candidate.homepage) return 'Start with the project website linked from the repo, then check its install steps.';
  return 'Check the README for a prebuilt release first; building from source is the fallback.';
}

function judgementFor(candidate) {
  const parts = [JUDGEMENT_OPENERS[candidate.tier]];

  if (candidate.tier === 'intellectually-interesting') {
    if (candidate.ai) parts.push('It says more about where open AI is heading than about what your desk needs this week.');
    else if (candidate.ageDays <= 14) parts.push('It is still very new, so check the issue tracker before you rely on it.');
    else parts.push('Useful context for watching where this area is going.');
    return parts.join(' ');
  }

  if (candidate.tier === 'impractical') {
    parts.push('Follow the demos, not the install guide.');
  } else if (candidate.ease === 'Easy') {
    parts.push(candidate.homepage
      ? 'There is a public site, so you can judge the interface before installing anything.'
      : 'The first run should be light enough to fit into a lunch break.');
  } else if (candidate.ease === 'Moderate') {
    parts.push(candidate.hasDocker
      ? 'Docker is part of the setup, so keep a spare afternoon for the first run.'
      : 'Plan for some setup before you depend on it.');
  } else {
    parts.push('Expect a serious setup; watch the demos before you touch your own machine.');
  }

  if (candidate.ageDays <= 14) parts.push('It is still very new, so check the issue tracker before you rely on it.');
  return parts.join(' ');
}

export function buildRepoEntry(candidate, digestDate) {
  const base = 'https://github.com/' + candidate.fullName;
  return {
    id: candidate.fullName.toLowerCase() + '-' + digestDate,
    name: candidate.fullName,
    tier: candidate.tier,
    date: digestDate,
    background: ensureSentence(candidate.description),
    problem_solved: PROBLEM_COPY[subjectFor(candidate)],
    install_ease: candidate.ease,
    install_note: installNoteFor(candidate),
    judgement: judgementFor(candidate),
    github_url: base,
    readme_url: base + '#readme',
    download_url: base + '/releases/latest',
    zip_url: base + '/archive/refs/heads/' + (candidate.defaultBranch || 'main') + '.zip',
    source_video_url: ''
  };
}

/* Pick a balanced set of tiers while keeping one repo per owner when possible. */
export function selectRepos(candidates, options) {
  const limit = options && options.limit ? options.limit : LIMIT;
  const excluded = (options && options.excluded) || new Set();
  const pool = candidates.filter(function (candidate) {
    return candidate && !excluded.has(candidate.fullName.toLowerCase());
  }).sort(function (a, b) {
    return b.score - a.score || a.fullName.localeCompare(b.fullName);
  });

  const target = {};
  const base = Math.floor(limit / TIER_ORDER.length);
  let remainder = limit % TIER_ORDER.length;
  TIER_ORDER.forEach(function (tier) {
    target[tier] = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
  });

  const usedNames = new Set();
  const usedOwners = new Set();
  const selected = [];

  function add(candidate, allowSharedOwner) {
    if (selected.length >= limit) return false;
    const key = candidate.fullName.toLowerCase();
    if (usedNames.has(key) || (!allowSharedOwner && usedOwners.has(candidate.owner))) return false;
    selected.push(candidate);
    usedNames.add(key);
    usedOwners.add(candidate.owner);
    return true;
  }

  TIER_ORDER.forEach(function (tier) {
    let picked = 0;
    for (const candidate of pool) {
      if (picked >= target[tier]) break;
      if (candidate.tier === tier && add(candidate, false)) picked += 1;
    }
  });
  for (const candidate of pool) add(candidate, false);
  for (const candidate of pool) add(candidate, true);

  return selected;
}

export function buildFeed(selected, digestDate) {
  return {
    digest_date: digestDate,
    title: TITLE,
    videos: [],
    repos: selected.map(function (candidate) { return buildRepoEntry(candidate, digestDate); })
  };
}

function searchQueries(digestDate) {
  const risingStart = shiftDate(digestDate, -20);
  const momentumStart = shiftDate(digestDate, -120);
  const momentumEnd = shiftDate(digestDate, -21);
  const activeSince = shiftDate(digestDate, -7);
  return [
    { label: 'new and rising', q: 'created:' + risingStart + '..' + digestDate + ' stars:>=50 fork:false archived:false' },
    { label: 'recent momentum', q: 'created:' + momentumStart + '..' + momentumEnd + ' pushed:>=' + activeSince + ' stars:>=200 fork:false archived:false' }
  ];
}

async function fetchSearch(query, token) {
  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, 30000);
  try {
    const headers = {
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'RepoDigest-Action',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (token) headers.Authorization = 'Bearer ' + token;
    const url = 'https://api.github.com/search/repositories?q=' + encodeURIComponent(query.q) +
      '&sort=stars&order=desc&per_page=' + SEARCH_PAGE_SIZE;
    const response = await fetch(url, { headers: headers, signal: controller.signal });
    if (!response.ok) {
      let detail = '';
      try {
        const body = await response.json();
        if (body && body.message) detail = ': ' + body.message;
      } catch (error) { /* ignore unreadable error body */ }
      throw new Error('GitHub search failed (HTTP ' + response.status + ')' + detail);
    }
    const body = await response.json();
    if (!body || !Array.isArray(body.items)) throw new Error('GitHub search returned an unexpected response.');
    return body.items;
  } catch (error) {
    if (error && error.name === 'AbortError') throw new Error('GitHub search timed out.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function readHistory(file) {
  let raw;
  try {
    raw = await readFile(file, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return {};
    throw error;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    console.warn('History file is not valid JSON. Starting with an empty history.');
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      !parsed.featured || typeof parsed.featured !== 'object' || Array.isArray(parsed.featured)) return {};

  const featured = {};
  for (const [name, date] of Object.entries(parsed.featured)) {
    const cleanDate = validDate(String(date || ''));
    if (REPO_NAME.test(name) && cleanDate) featured[name.toLowerCase()] = cleanDate;
  }
  return featured;
}

export function recentExcluded(featured, digestDate) {
  const cutoff = shiftDate(digestDate, -HISTORY_DAYS);
  const excluded = new Set();
  for (const [name, date] of Object.entries(featured)) {
    if (date !== digestDate && date >= cutoff && date < digestDate) excluded.add(name);
  }
  return excluded;
}

export function nextHistory(featured, selected, digestDate) {
  const keepAfter = shiftDate(digestDate, -KEEP_HISTORY_DAYS);
  const next = {};
  for (const [name, date] of Object.entries(featured)) {
    if (date === digestDate) continue;
    if (date >= keepAfter) next[name] = date;
  }
  selected.forEach(function (candidate) {
    next[candidate.fullName.toLowerCase()] = digestDate;
  });
  const sorted = {};
  Object.keys(next).sort().forEach(function (name) { sorted[name] = next[name]; });
  return sorted;
}

async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

async function main() {
  const requestedDate = (process.env.DIGEST_DATE || '').trim();
  const digestDate = requestedDate ? validDate(requestedDate) : todayUTC();
  if (!digestDate) throw new Error('DIGEST_DATE must be a real date in YYYY-MM-DD format.');

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  const history = await readHistory(HISTORY_FILE);
  const excluded = recentExcluded(history, digestDate);

  const queries = searchQueries(digestDate);
  const results = await Promise.allSettled(queries.map(function (query) { return fetchSearch(query, token); }));
  const items = [];
  const failures = [];
  results.forEach(function (result, index) {
    if (result.status === 'fulfilled') items.push.apply(items, result.value);
    else failures.push(queries[index].label + ': ' + (result.reason && result.reason.message ? result.reason.message : String(result.reason)));
  });
  if (!items.length) throw new Error('Could not load candidate repos from GitHub. ' + failures.join(' | '));
  failures.forEach(function (failure) { console.warn('Warning: ' + failure); });

  const seen = new Set();
  const candidates = [];
  items.forEach(function (item) {
    const key = String(item && item.full_name || '').toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    const candidate = normalizeCandidate(item, digestDate);
    if (candidate) candidates.push(candidate);
  });
  if (!candidates.length) throw new Error('GitHub returned no usable repos for ' + digestDate + '.');

  const selected = selectRepos(candidates, { excluded: excluded });
  if (!selected.length) throw new Error('No unused repos matched the search for ' + digestDate + '.');

  const feed = buildFeed(selected, digestDate);
  const counts = {};
  TIER_ORDER.forEach(function (tier) { counts[tier] = selected.filter(function (candidate) { return candidate.tier === tier; }).length; });

  await writeJson(FEED_FILE, feed);
  await writeJson(HISTORY_FILE, { featured: nextHistory(history, selected, digestDate) });

  console.log('Generated RepoDigest for ' + digestDate + ': ' + feed.repos.length + ' repos (' +
    TIER_ORDER.map(function (tier) { return tier + ': ' + counts[tier]; }).join(', ') + ').');
  console.log('Wrote ' + path.relative(ROOT, FEED_FILE));
  console.log('Updated ' + path.relative(ROOT, HISTORY_FILE));
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main().catch(function (error) {
    console.error('RepoDigest feed generation failed: ' + (error && error.message ? error.message : String(error)));
    process.exitCode = 1;
  });
}
