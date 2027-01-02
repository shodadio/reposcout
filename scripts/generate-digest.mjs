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
const POOL_LIMIT = 24;
const HISTORY_DAYS = 45;
const KEEP_HISTORY_DAYS = 365;
const ARCHIVE_DAYS = 14;
const GITHUB_TIMEOUT_MS = 15000;
const SOURCE_TIMEOUT_MS = 12000;
const HN_MIN_POINTS = 30;
const HN_WINDOW_HOURS = 48;
const HN_LIMIT = 20;
const TRENDING_URL = 'https://github.com/trending?since=daily&spoken_language_code=en';
const HOMEBREW_FORMULA_BASE = 'https://formulae.brew.sh/api/formula/';
const HOMEBREW_TIMEOUT_MS = 5000;
const HOMEBREW_MAX_LOOKUPS = 24;
const HOMEBREW_CONCURRENCY = 8;
const INSTALL_PREFIXES = [
  /^brew install\s+\S/i,
  /^npm (?:install|i)\s+(?:-g|--global)\s+\S/i,
  /^npx\s+\S/i,
  /^cargo install\s+\S/i,
  /^go install\s+\S/i,
  /^pip(?:3)? install\s+\S/i,
  /^pipx install\s+\S/i,
  /^docker run\s+\S/i
];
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

const BROWSER_TOPICS = ['browser-extension', 'chrome-extension', 'firefox-extension'];
const CLI_TOPICS = ['cli', 'terminal', 'command-line'];
const README_TOPIC_HEADING = /\b(?:why|problem|motivation|use cases?|what (?:it|this) (?:solves|does|is for)|overview|about)\b/i;
const README_FEATURE_HEADING = /\b(?:features?|highlights?|capabilities|what(?:'s| is) inside|key features?|what (?:it|this) does)\b/i;
const README_NOISE_HEADING = /\b(?:table of contents|contents|installation|install|requirements?|prerequisites?|contributing|licen[cs]e|sponsor(?:s|ing)?|roadmap|credits|acknowledg(?:e)?ments?|changelog|benchmarks?|faq|development|testing|build)\b/i;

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

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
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

/* Turn one GitHub search result into a scored candidate. Returns null for repos we cannot use.
   `extra` carries signals from other sources (Hacker News story, Trending position, source names). */
export function normalizeCandidate(item, digestDate, extra) {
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
  let score = Math.log10(stars + 10) + Math.min(stars / ageDays, 100) / 200;

  const external = extra && typeof extra === 'object' ? extra : {};
  const sources = Array.from(new Set((Array.isArray(external.sources) ? external.sources : []).concat(['github-search'])))
    .filter(function (value) { return typeof value === 'string' && value; });
  const signals = { stars: stars };
  if (external.trending && Number.isFinite(Number(external.trending.rank))) {
    signals.trendingRank = Math.max(1, Math.round(Number(external.trending.rank)));
    if (Number.isFinite(Number(external.trending.starsToday))) signals.starsToday = Math.max(0, Math.round(Number(external.trending.starsToday)));
    score += Math.max(0, 30 - Math.min(30, signals.trendingRank)) / 10 + Math.min(signals.starsToday || 0, 2000) / 1000;
  }
  if (external.hackerNews && Number.isFinite(Number(external.hackerNews.points))) {
    signals.hnPoints = Math.max(0, Math.round(Number(external.hackerNews.points)));
    if (Number.isFinite(Number(external.hackerNews.comments))) signals.hnComments = Math.max(0, Math.round(Number(external.hackerNews.comments)));
    if (Number.isFinite(Number(external.hackerNews.ageHours))) signals.hnAgeHours = Math.max(0, Math.round(Number(external.hackerNews.ageHours)));
    score += Math.min(signals.hnPoints, 1000) / 200;
  }

  const license = item.license && typeof item.license.spdx_id === 'string' &&
    item.license.spdx_id !== 'NOASSERTION' && item.license.spdx_id ? item.license.spdx_id : '';
  const openIssues = Number.isFinite(Number(item.open_issues_count)) ? Math.max(0, Math.round(Number(item.open_issues_count))) : null;
  const forks = Number.isFinite(Number(item.forks_count)) ? Math.max(0, Math.round(Number(item.forks_count))) : null;
  const pushedAt = validDate(String(item.pushed_at || '').slice(0, 10)) || '';

  const candidate = {
    fullName: fullName,
    name: name,
    owner: fullName.split('/')[0].toLowerCase(),
    description: description,
    topics: topics,
    language: language,
    homepage: homepage,
    defaultBranch: defaultBranch,
    stars: stars,
    forks: forks,
    createdAt: createdDate,
    ageDays: ageDays,
    tier: tier,
    ease: ease,
    ai: ai,
    hasDocker: hasDocker,
    selfHosted: selfHosted,
    license: license,
    openIssues: openIssues,
    pushedAt: pushedAt,
    score: score,
    sources: sources,
    signals: signals
  };
  candidate.why = whyFor(signals, ageDays);
  candidate.verdict = verdictFor(signals, ageDays, candidate);
  return candidate;
}

function formatCount(value) {
  const number = Math.max(0, Math.round(Number(value) || 0));
  if (number >= 1000000) return (number / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (number >= 1000) return (number / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(number);
}

function ageLabel(hours) {
  const safe = Math.max(0, Number(hours) || 0);
  if (safe < 1) return 'just now';
  if (safe < 24) return Math.max(1, Math.round(safe)) + 'h ago';
  return Math.round(safe / 24) + 'd ago';
}

/* One short line naming the strongest signal and its window. */
function whyFor(signals, ageDays) {
  const parts = [];
  if (signals.trendingRank) {
    parts.push('Trending #' + signals.trendingRank + ' today' + (signals.starsToday ? ' · ' + formatCount(signals.starsToday) + ' stars today' : ''));
  }
  if (signals.hnPoints) parts.push(signals.hnPoints + ' pts on HN · ' + ageLabel(signals.hnAgeHours));
  const homebrewPart = signals.homebrewInstalls ? formatCount(signals.homebrewInstalls) + ' installs / 30d' : '';
  if (homebrewPart) parts.push(homebrewPart);
  if (!parts.length) {
    if (ageDays <= 20) parts.push('New on GitHub · ' + formatCount(signals.stars) + ' stars');
    else parts.push('Active · ' + formatCount(signals.stars) + ' stars');
  }
  const shown = parts.slice(0, 2);
  if (homebrewPart && shown.indexOf(homebrewPart) === -1) {
    shown[Math.min(shown.length, 1)] = homebrewPart;
  }
  return shown.join(' · ');
}

/* A short verdict, only ever backed by a real signal, with repo facts that make it specific. */
function verdictFor(signals, ageDays, candidate) {
  const facts = [];
  if (candidate) {
    if (candidate.language) facts.push(candidate.language);
    if (candidate.license) facts.push(candidate.license + ' licence');
    if (candidate.openIssues !== null && candidate.openIssues !== undefined) facts.push(candidate.openIssues + ' open issues');
  }
  const context = facts.length ? ' ' + facts.join(', ') + '.' : '';
  if (signals.trendingRank) {
    return 'On GitHub Trending today at #' + signals.trendingRank +
      (signals.starsToday ? ', picking up ' + formatCount(signals.starsToday) + ' new stars so far.' : '.') + context;
  }
  if (signals.hnPoints) {
    return 'Getting attention on Hacker News: ' + signals.hnPoints + ' points' +
      (signals.hnComments ? ', ' + signals.hnComments + ' comments' : '') + '.' + context;
  }
  if (ageDays <= 20) {
    return 'New on GitHub: ' + formatCount(signals.stars) + ' stars in its first ' + ageDays + (ageDays === 1 ? ' day.' : ' days.') + context;
  }
  return 'Steady and active: ' + formatCount(signals.stars) + ' stars.' + context;
}

export function homebrewLookupName(fullName) {
  const repo = String(fullName || '').trim().split('/')[1] || '';
  const lower = repo.toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{0,63}$/.test(lower) ? lower : '';
}

function githubRepoInUrl(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch (error) {
    return '';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'github.com') return '';
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return '';
  const fullName = parts[0] + '/' + parts[1].replace(/\.git$/i, '');
  return REPO_NAME.test(fullName) ? fullName.toLowerCase() : '';
}

export function matchHomebrewFormula(formula, fullName) {
  if (!formula || typeof formula !== 'object') return false;
  const target = String(fullName || '').trim().toLowerCase();
  if (!REPO_NAME.test(target)) return false;
  const urls = [formula.homepage];
  if (formula.urls && typeof formula.urls === 'object') {
    ['stable', 'head'].forEach(function (key) {
      const entry = formula.urls[key];
      if (entry && typeof entry === 'object' && typeof entry.url === 'string') urls.push(entry.url);
    });
  }
  return urls.some(function (value) { return githubRepoInUrl(value) === target; });
}

export function homebrewInstallsFromFormula(formula) {
  const day = formula && formula.analytics && formula.analytics.install && formula.analytics.install['30d'];
  if (!day || typeof day !== 'object') return 0;
  let total = 0;
  Object.keys(day).forEach(function (key) {
    const count = Number(day[key]);
    if (Number.isFinite(count) && count > 0) total += count;
  });
  return Math.round(total);
}

export function applyHomebrewSignal(candidate, formula) {
  if (!candidate || typeof candidate !== 'object') return false;
  if (!matchHomebrewFormula(formula, candidate.fullName)) return false;
  const installs = homebrewInstallsFromFormula(formula);
  if (installs <= 0) return false;
  if (!candidate.signals || typeof candidate.signals !== 'object') candidate.signals = {};
  candidate.signals.homebrewInstalls = installs;
  candidate.why = whyFor(candidate.signals, candidate.ageDays);
  return true;
}

async function mapWithConcurrency(items, limit, worker) {
  let index = 0;
  const workers = [];
  const count = Math.min(Math.max(1, limit), items.length);
  for (let i = 0; i < count; i += 1) {
    workers.push((async function () {
      while (index < items.length) {
        const item = items[index];
        index += 1;
        await worker(item);
      }
    })());
  }
  await Promise.all(workers);
}

async function fetchHomebrewFormula(name) {
  try {
    const response = await fetchWithTimeout(HOMEBREW_FORMULA_BASE + encodeURIComponent(name) + '.json', {
      headers: { 'Accept': 'application/json', 'User-Agent': 'RepoDigest-Action' }
    }, HOMEBREW_TIMEOUT_MS);
    if (!response.ok) return { formula: null, failed: false };
    const body = await response.json();
    return { formula: body && typeof body === 'object' ? body : null, failed: false };
  } catch (error) {
    return { formula: null, failed: true };
  }
}

async function attachHomebrewSignals(candidates) {
  const targets = candidates.slice()
    .sort(function (a, b) { return b.score - a.score || a.fullName.localeCompare(b.fullName); })
    .slice(0, HOMEBREW_MAX_LOOKUPS);
  const cache = new Map();
  let failures = 0;
  await mapWithConcurrency(targets, HOMEBREW_CONCURRENCY, async function (candidate) {
    const name = homebrewLookupName(candidate.fullName);
    if (!name) return;
    if (!cache.has(name)) cache.set(name, await fetchHomebrewFormula(name));
    const result = cache.get(name);
    if (result.failed) failures += 1;
    if (result.formula) applyHomebrewSignal(candidate, result.formula);
  });
  if (failures > 0) console.warn('Warning: Homebrew lookup failed for ' + failures + ' candidate' + (failures === 1 ? '' : 's') + '.');
}

function truncateText(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return text.slice(0, max - 1).replace(/\s+\S*$/, '').trim() + '\u2026';
}

function cleanReadmeText(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function usableReadmeLine(line, description) {
  const text = String(line || '').trim();
  if (text.length < 30 || text.length > 240) return false;
  if (!isMostlyEnglish(text)) return false;
  if (!/[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(text)) return false;
  if (INSTALL_PREFIXES.some(function (pattern) { return pattern.test(text); })) return false;
  if (/^(?:\$\s*)?(?:npm|pnpm|yarn|pip3?|brew|cargo|go install|docker|git clone|cd\s)/i.test(text)) return false;
  if (/\b(?:shields\.io|badge|workflow status|table of contents|back to top)\b/i.test(text)) return false;
  const desc = cleanDescription(description).toLowerCase();
  const low = text.toLowerCase();
  if (desc && (low === desc || (low.indexOf(desc) !== -1 && low.length < desc.length + 25))) return false;
  return true;
}

/* Pull factual detail from the README: install command, a short overview, a why/purpose line, and a few feature bullets. */
export function readmeDetailsFromText(text, description) {
  const source = String(text || '').slice(0, 40000);
  const install = installLineFromReadme(source);
  const paragraphs = [];
  const bullets = [];
  let heading = '';
  let inFence = false;
  let buffer = [];

  function flushParagraph() {
    if (!buffer.length) return;
    const line = cleanReadmeText(buffer.join(' '));
    buffer = [];
    if (line && usableReadmeLine(line, description)) paragraphs.push({ heading: heading, text: line });
  }

  source.split(/\r?\n/).forEach(function (raw) {
    const line = raw.trim();
    if (/^```/.test(line)) {
      flushParagraph();
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    if (!line) {
      flushParagraph();
      return;
    }
    const headingMatch = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (headingMatch) {
      flushParagraph();
      heading = cleanReadmeText(headingMatch[1]);
      return;
    }
    if (/^[-|*_]{3,}$/.test(line) || /^\|/.test(line)) {
      flushParagraph();
      return;
    }
    const bulletMatch = /^\s*(?:[-*+]|\d+[.)])\s+(.+)$/.exec(raw);
    if (bulletMatch) {
      flushParagraph();
      const bullet = cleanReadmeText(bulletMatch[1]);
      if (usableReadmeLine(bullet, description) && bullet.length <= 180) bullets.push({ heading: heading, text: bullet });
      return;
    }
    buffer.push(line);
  });
  flushParagraph();

  const prose = paragraphs.filter(function (item) { return !README_NOISE_HEADING.test(item.heading); });
  const summary = prose.length ? truncateText(prose[0].text, 220) : '';
  const whyBullet = bullets.find(function (item) { return README_TOPIC_HEADING.test(item.heading); });
  const whyParagraph = paragraphs.find(function (item) { return README_TOPIC_HEADING.test(item.heading); });
  const why = truncateText((whyBullet && whyBullet.text) || (whyParagraph && whyParagraph.text) || '', 220);

  let features = bullets.filter(function (item) { return README_FEATURE_HEADING.test(item.heading); }).map(function (item) { return item.text; });
  if (!features.length) {
    features = bullets.filter(function (item) {
      return !README_NOISE_HEADING.test(item.heading) && !/\b(?:install|requirements?|prerequisites?|contributing|licen[cs]e|sponsor|roadmap|badge)\b/i.test(item.text);
    }).map(function (item) { return item.text; });
  }
  features = features.filter(function (value, index, arr) { return arr.indexOf(value) === index; })
    .slice(0, 2)
    .map(function (value) { return truncateText(value, 120); });

  return { install: install, summary: summary, why: why, features: features };
}

function problemFor(candidate, details) {
  if (details && details.why) return ensureSentence(details.why);
  if (details && details.summary && details.summary.length >= String(candidate.description || '').length + 25) {
    return ensureSentence(details.summary);
  }
  const base = PROBLEM_COPY[subjectFor(candidate)];
  const topics = Array.isArray(candidate.topics) ? candidate.topics.slice(0, 3) : [];
  return base + (topics.length ? ' Related topics: ' + topics.join(', ') + '.' : '');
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

export function buildRepoEntry(candidate, digestDate) {
  const base = 'https://github.com/' + candidate.fullName;
  return {
    id: candidate.fullName.toLowerCase() + '-' + digestDate,
    name: candidate.fullName,
    tier: candidate.tier,
    date: digestDate,
    background: ensureSentence(candidate.description),
    problem_solved: candidate.problemSolved || problemFor(candidate, null),
    install_ease: candidate.ease,
    install_note: installNoteFor(candidate),
    github_url: base,
    readme_url: base + '#readme',
    download_url: base + '/releases/latest',
    zip_url: base + '/archive/refs/heads/' + (candidate.defaultBranch || 'main') + '.zip',
    source_video_url: '',
    topics: candidate.topics,
    language: candidate.language,
    sources: candidate.sources,
    signals: candidate.signals,
    why: candidate.why || '',
    verdict: candidate.verdict || '',
    evidence: Array.isArray(candidate.evidence) ? candidate.evidence : [],
    score: Math.round(candidate.score * 100) / 100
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

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, timeoutMs);
  try {
    return await fetch(url, Object.assign({}, options, { signal: controller.signal }));
  } finally {
    clearTimeout(timer);
  }
}

function githubHeaders(token, accept) {
  const headers = {
    'Accept': accept || 'application/vnd.github+json',
    'User-Agent': 'RepoDigest-Action',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  if (token) headers.Authorization = 'Bearer ' + token;
  return headers;
}

async function fetchSearch(query, token) {
  try {
    const url = 'https://api.github.com/search/repositories?q=' + encodeURIComponent(query.q) +
      '&sort=stars&order=desc&per_page=' + SEARCH_PAGE_SIZE;
    const response = await fetchWithTimeout(url, { headers: githubHeaders(token) }, GITHUB_TIMEOUT_MS);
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
  }
}

/* Only an exact https://github.com/owner/repo URL counts, not /tree/, /issues/ or gists. */
export function parseGitHubRepoUrl(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch (error) {
    return '';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'github.com') return '';
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length !== 2) return '';
  const fullName = parts[0] + '/' + parts[1].replace(/\.git$/i, '');
  return REPO_NAME.test(fullName) ? fullName : '';
}

function repoFromText(value) {
  const matches = String(value || '').match(/https?:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?![\w/.-])/g);
  if (!matches) return '';
  for (const match of matches) {
    const fullName = parseGitHubRepoUrl(match);
    if (fullName) return fullName;
  }
  return '';
}

/* Hacker News stories that link an exact GitHub repo, within the last 48 hours and at HN_MIN_POINTS. */
async function fetchHackerNews() {
  const since = Math.floor(Date.now() / 1000) - HN_WINDOW_HOURS * 3600;
  const filters = encodeURIComponent('points>=' + HN_MIN_POINTS + ',created_at_i>=' + since);
  const url = 'https://hn.algolia.com/api/v1/search_by_date?query=github.com&tags=story&numericFilters=' + filters + '&hitsPerPage=50';
  try {
    const response = await fetchWithTimeout(url, { headers: { 'Accept': 'application/json', 'User-Agent': 'RepoDigest-Action' } }, SOURCE_TIMEOUT_MS);
    if (!response.ok) throw new Error('HN returned HTTP ' + response.status + '.');
    const body = await response.json();
    const byRepo = new Map();
    const nowSeconds = Math.floor(Date.now() / 1000);
    (Array.isArray(body && body.hits) ? body.hits : []).forEach(function (hit) {
      const fullName = parseGitHubRepoUrl(hit && hit.url) || repoFromText(hit && hit.story_text);
      if (!fullName) return;
      const points = Number(hit.points);
      if (!Number.isFinite(points) || points < HN_MIN_POINTS) return;
      const ageHours = Math.max(0, nowSeconds - Number(hit.created_at_i || nowSeconds)) / 3600;
      if (ageHours > HN_WINDOW_HOURS) return;
      const key = fullName.toLowerCase();
      const existing = byRepo.get(key);
      if (!existing || points > existing.points) {
        byRepo.set(key, {
          fullName: fullName,
          points: Math.round(points),
          comments: Number.isFinite(Number(hit.num_comments)) ? Math.max(0, Math.round(Number(hit.num_comments))) : 0,
          ageHours: ageHours
        });
      }
    });
    return Array.from(byRepo.values()).sort(function (a, b) {
      return b.points - a.points || a.fullName.localeCompare(b.fullName);
    }).slice(0, HN_LIMIT);
  } catch (error) {
    if (error && error.name === 'AbortError') throw new Error('Hacker News timed out.');
    throw error;
  }
}

/* Parse github.com/trending: one entry per Box-row article, ranked in page order. */
export function parseTrendingHtml(html) {
  const results = [];
  const blocks = String(html || '').split(/<article\b/).slice(1);
  blocks.forEach(function (block) {
    const href = /<a[^>]+href="\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)"/.exec(block);
    if (!href) return;
    const fullName = href[1] + '/' + href[2];
    if (!REPO_NAME.test(fullName)) return;
    const stars = /([\d,]+)\s+stars (?:today|this week)/.exec(block);
    const parsedStars = stars ? Number(stars[1].replace(/,/g, '')) : NaN;
    results.push({
      fullName: fullName,
      rank: results.length + 1,
      starsToday: Number.isFinite(parsedStars) ? parsedStars : 0
    });
  });
  return results;
}

async function fetchTrending() {
  try {
    const response = await fetchWithTimeout(TRENDING_URL, {
      headers: { 'Accept': 'text/html', 'User-Agent': 'Mozilla/5.0 (compatible; RepoDigest-Action)' }
    }, SOURCE_TIMEOUT_MS);
    if (!response.ok) throw new Error('GitHub Trending returned HTTP ' + response.status + '.');
    const parsed = parseTrendingHtml(await response.text());
    if (!parsed.length) throw new Error('GitHub Trending markup could not be read.');
    return parsed;
  } catch (error) {
    if (error && error.name === 'AbortError') throw new Error('GitHub Trending timed out.');
    throw error;
  }
}

async function fetchRepoMeta(fullName, token) {
  try {
    const response = await fetchWithTimeout('https://api.github.com/repos/' + fullName, { headers: githubHeaders(token) }, GITHUB_TIMEOUT_MS);
    if (!response.ok) return null;
    const body = await response.json();
    return body && typeof body === 'object' ? body : null;
  } catch (error) {
    return null;
  }
}

async function fetchLatestRelease(fullName, token) {
  try {
    const response = await fetchWithTimeout('https://api.github.com/repos/' + fullName + '/releases/latest', { headers: githubHeaders(token) }, GITHUB_TIMEOUT_MS);
    if (!response.ok) return null;
    const body = await response.json();
    const tag = cleanText(body && (body.tag_name || body.name || '')).slice(0, 40);
    const date = validDate(String(body && (body.published_at || body.created_at) || '').slice(0, 10));
    return tag ? { tag: tag, date: date } : null;
  } catch (error) {
    return null;
  }
}

/* First README line that starts with a whitelisted install command, at most 100 characters. */
export function installLineFromReadme(text) {
  const lines = String(text || '').slice(0, 20000).split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim()
      .replace(/^[-*+>]\s+/, '')
      .replace(/^\$\s+/, '')
      .replace(/^```[a-z]*\s*/i, '')
      .replace(/^`+|`+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!line || line.length > 100) continue;
    if (INSTALL_PREFIXES.some(function (pattern) { return pattern.test(line); })) return line;
  }
  return '';
}

async function fetchReadmeText(fullName, token) {
  try {
    const response = await fetchWithTimeout('https://api.github.com/repos/' + fullName + '/readme', { headers: githubHeaders(token, 'application/vnd.github.raw') }, GITHUB_TIMEOUT_MS);
    if (!response.ok) return '';
    return await response.text();
  } catch (error) {
    return '';
  }
}

/* Facts read from the repo itself: evidence only, never evaluated as code. */
async function evidenceFor(candidate, token) {
  const evidence = [];
  if (candidate.language) evidence.push('Language: ' + candidate.language);
  if (candidate.license) evidence.push('Licence: ' + candidate.license);
  const stats = ['Stars: ' + candidate.stars.toLocaleString('en-US')];
  if (candidate.forks !== null && candidate.forks !== undefined) stats.push('Forks: ' + candidate.forks.toLocaleString('en-US'));
  evidence.push(stats.join(' \u00b7 '));
  if (Array.isArray(candidate.topics) && candidate.topics.length) evidence.push('Topics: ' + candidate.topics.slice(0, 6).join(', '));
  if (candidate.openIssues !== null && candidate.openIssues !== undefined) evidence.push('Open issues: ' + candidate.openIssues);
  const activity = [];
  if (candidate.createdAt) activity.push('created ' + candidate.createdAt);
  if (candidate.pushedAt) activity.push('last push ' + candidate.pushedAt);
  if (activity.length) evidence.push('Activity: ' + activity.join(' \u00b7 '));
  const release = await fetchLatestRelease(candidate.fullName, token);
  if (release) evidence.push('Latest release: ' + release.tag + (release.date ? ' (' + release.date + ')' : ''));
  const readmeText = await fetchReadmeText(candidate.fullName, token);
  const details = readmeDetailsFromText(readmeText, candidate.description);
  const problem = candidate.problemSolved || problemFor(candidate, details);
  candidate.problemSolved = problem;
  if (details.install) evidence.push('Install: ' + details.install);
  if (details.summary && problem.toLowerCase().indexOf(details.summary.toLowerCase().slice(0, 36)) === -1) {
    evidence.push('Overview: ' + details.summary);
  }
  details.features.forEach(function (feature) { evidence.push('Feature: ' + feature); });
  return evidence.slice(0, 12);
}

/* History file keeps the featured map plus a rolling archive of recent digests. */
export async function readHistory(file) {
  const empty = { featured: {}, archive: [] };
  let raw;
  try {
    raw = await readFile(file, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return empty;
    throw error;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    console.warn('History file is not valid JSON. Starting with an empty history.');
    return empty;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return empty;

  const featured = {};
  if (parsed.featured && typeof parsed.featured === 'object' && !Array.isArray(parsed.featured)) {
    for (const [name, date] of Object.entries(parsed.featured)) {
      const cleanDate = validDate(String(date || ''));
      if (REPO_NAME.test(name) && cleanDate) featured[name.toLowerCase()] = cleanDate;
    }
  }
  const archive = Array.isArray(parsed.archive) ? parsed.archive.map(function (digest) {
    if (!digest || typeof digest !== 'object') return null;
    const digestDate = validDate(String(digest.digest_date || ''));
    if (!digestDate || !Array.isArray(digest.repos)) return null;
    return { digest_date: digestDate, title: cleanText(digest.title) || TITLE, repos: digest.repos };
  }).filter(Boolean) : [];
  return { featured: featured, archive: archive };
}

/* Keep one digest per recent day, newest first; today's feed carries the rest as `feeds`. */
export function trimArchive(digests, digestDate) {
  const cutoff = shiftDate(digestDate, -(ARCHIVE_DAYS - 1));
  const seen = new Set();
  return (digests || []).filter(function (digest) {
    if (!digest || !validDate(digest.digest_date) || !Array.isArray(digest.repos)) return false;
    if (digest.digest_date < cutoff || digest.digest_date > digestDate) return false;
    if (seen.has(digest.digest_date)) return false;
    seen.add(digest.digest_date);
    return true;
  }).sort(function (a, b) { return b.digest_date.localeCompare(a.digest_date); });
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

function errorMessage(error) {
  return error && error.message ? error.message : String(error);
}

async function main() {
  const requestedDate = (process.env.DIGEST_DATE || '').trim();
  const digestDate = requestedDate ? validDate(requestedDate) : todayUTC();
  if (!digestDate) throw new Error('DIGEST_DATE must be a real date in YYYY-MM-DD format.');

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  const stored = await readHistory(HISTORY_FILE);
  const history = stored.featured;
  const excluded = recentExcluded(history, digestDate);

  const warnings = [];
  const seeds = new Map();
  function seedFor(fullName) {
    const key = fullName.toLowerCase();
    let seed = seeds.get(key);
    if (!seed) {
      seed = { fullName: fullName, item: null, sources: [], hackerNews: null, trending: null };
      seeds.set(key, seed);
    }
    return seed;
  }
  function addSource(seed, source) {
    if (!seed.sources.includes(source)) seed.sources.push(source);
  }

  const queries = searchQueries(digestDate);
  const [searchResults, extraResults] = await Promise.all([
    Promise.allSettled(queries.map(function (query) { return fetchSearch(query, token); })),
    Promise.allSettled([fetchHackerNews(), fetchTrending()])
  ]);
  searchResults.forEach(function (result, index) {
    if (result.status !== 'fulfilled') {
      warnings.push('GitHub search (' + queries[index].label + '): ' + errorMessage(result.reason));
      return;
    }
    result.value.forEach(function (item) {
      const fullName = String(item && item.full_name || '').trim();
      if (!REPO_NAME.test(fullName)) return;
      const seed = seedFor(fullName);
      if (!seed.item) seed.item = item;
      addSource(seed, 'github-search');
    });
  });
  if (extraResults[0].status === 'fulfilled') {
    extraResults[0].value.forEach(function (entry) {
      const seed = seedFor(entry.fullName);
      addSource(seed, 'hacker-news');
      seed.hackerNews = entry;
    });
  } else {
    warnings.push('Hacker News: ' + errorMessage(extraResults[0].reason));
  }
  if (extraResults[1].status === 'fulfilled') {
    extraResults[1].value.forEach(function (entry) {
      const seed = seedFor(entry.fullName);
      addSource(seed, 'trending');
      seed.trending = entry;
    });
  } else {
    warnings.push('GitHub Trending: ' + errorMessage(extraResults[1].reason));
  }
  warnings.forEach(function (warning) { console.warn('Warning: ' + warning); });

  /* Repos found through Hacker News or Trending still need their GitHub metadata. */
  const missing = Array.from(seeds.values()).filter(function (seed) { return !seed.item; });
  await Promise.all(missing.map(async function (seed) {
    seed.item = await fetchRepoMeta(seed.fullName, token);
  }));

  const candidates = [];
  seeds.forEach(function (seed) {
    if (!seed.item) return;
    const candidate = normalizeCandidate(seed.item, digestDate, {
      sources: seed.sources,
      hackerNews: seed.hackerNews,
      trending: seed.trending
    });
    if (candidate) candidates.push(candidate);
  });
  if (!candidates.length) throw new Error('No source returned usable repos for ' + digestDate + '.');

  const pool = selectRepos(candidates, { excluded: excluded, limit: POOL_LIMIT });
  if (!pool.length) throw new Error('No unused repos matched any source for ' + digestDate + '.');

  await Promise.all([
    Promise.all(pool.map(async function (candidate) {
      candidate.evidence = await evidenceFor(candidate, token);
    })),
    attachHomebrewSignals(pool)
  ]);
  pool.sort(function (a, b) {
    return b.score - a.score || a.fullName.localeCompare(b.fullName);
  });

  const feed = buildFeed(pool, digestDate);
  const archive = trimArchive([{ digest_date: feed.digest_date, title: feed.title, repos: feed.repos }].concat(stored.archive), digestDate);
  feed.feeds = archive.filter(function (digest) { return digest.digest_date !== digestDate; });
  const counts = {};
  TIER_ORDER.forEach(function (tier) { counts[tier] = pool.filter(function (candidate) { return candidate.tier === tier; }).length; });

  await writeJson(FEED_FILE, feed);
  await writeJson(HISTORY_FILE, { featured: nextHistory(history, pool, digestDate), archive: archive });

  console.log('Generated RepoDigest for ' + digestDate + ': ' + feed.repos.length + ' candidates (' +
    TIER_ORDER.map(function (tier) { return tier + ': ' + counts[tier]; }).join(', ') + '), ' +
    feed.feeds.length + ' archived editions.');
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
