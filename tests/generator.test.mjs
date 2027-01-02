import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeCandidate,
  buildRepoEntry,
  selectRepos,
  recentExcluded,
  nextHistory,
  trimArchive,
  parseGitHubRepoUrl,
  parseTrendingHtml,
  installLineFromReadme,
  homebrewLookupName,
  matchHomebrewFormula,
  homebrewInstallsFromFormula,
  applyHomebrewSignal,
  readmeDetailsFromText,
  readHistory
} from '../scripts/generate-digest.mjs';

const baseItem = {
  full_name: 'acme/tool',
  description: 'A practical desktop app for taking quick notes on macOS with a clean window.',
  fork: false,
  archived: false,
  disabled: false,
  created_at: '2026-12-01T00:00:00Z',
  default_branch: 'master',
  stargazers_count: 120,
  language: 'Go',
  homepage: '',
  topics: ['notes']
};

test('normalizeCandidate keeps a valid default branch and ZIP links use it', function () {
  const candidate = normalizeCandidate(baseItem, '2026-12-22');
  assert.ok(candidate);
  assert.equal(candidate.defaultBranch, 'master');
  assert.match(buildRepoEntry(candidate, '2026-12-22').zip_url, /\/archive\/refs\/heads\/master\.zip$/);

  const unsafe = normalizeCandidate(Object.assign({}, baseItem, { full_name: 'acme/bad', default_branch: '../bad' }), '2026-12-22');
  assert.equal(unsafe.defaultBranch, 'main');
});

test('problem copy handles music and AI coding tools, with topics as fallback', function () {
  const music = normalizeCandidate(Object.assign({}, baseItem, {
    full_name: 'crmne/spotifast',
    description: 'Spotify, native and fast. One lightweight desktop app for your whole music library and local playback.',
    topics: ['music', 'spotify'],
    default_branch: 'main'
  }), '2026-12-22');
  assert.match(buildRepoEntry(music, '2026-12-22').problem_solved, /music/i);

  const ai = normalizeCandidate(Object.assign({}, baseItem, {
    full_name: 'Louis-CFM/coucou',
    description: 'A tiny friend in your Mac notch that keeps an eye on your AI coding agents: Claude Code, Codex, and Gemini CLI.',
    topics: ['ai', 'macos'],
    default_branch: 'main'
  }), '2026-12-22');
  const aiCopy = buildRepoEntry(ai, '2026-12-22').problem_solved;
  assert.match(aiCopy, /AI tools/);
  assert.doesNotMatch(aiCopy, /Working on code/);

  const vague = normalizeCandidate(Object.assign({}, baseItem, {
    full_name: 'storytold/craft-anything',
    description: 'Craft Anything: understand how any software works, and craft your own.',
    topics: ['spotify'],
    default_branch: 'main'
  }), '2026-12-22');
  assert.match(buildRepoEntry(vague, '2026-12-22').problem_solved, /music/i);
});

test('selectRepos respects tiers, limit, and exclusions', function () {
  const tiers = ['try-today', 'wait-for-tinkering', 'intellectually-interesting', 'impractical'];
  const candidates = tiers.map(function (tier, index) {
    return { fullName: 'owner' + index + '/repo', owner: 'owner' + index, tier: tier, score: 10 - index };
  });
  const selected = selectRepos(candidates, { limit: 4 });
  assert.equal(selected.length, 4);
  assert.deepEqual(selected.map(function (candidate) { return candidate.tier; }).sort(), tiers.slice().sort());

  const withoutFirst = selectRepos(candidates, { limit: 4, excluded: new Set(['owner0/repo']) });
  assert.equal(withoutFirst.length, 3);
  assert.ok(!withoutFirst.some(function (candidate) { return candidate.fullName === 'owner0/repo'; }));
});

test('date history excludes recent picks and prunes old entries', function () {
  const featured = {
    'old/repo': '2020-01-01',
    'boundary/repo': '2026-11-07',
    'recent/repo': '2026-12-20',
    'today/repo': '2026-12-22'
  };
  assert.deepEqual(Array.from(recentExcluded(featured, '2026-12-22')).sort(), ['boundary/repo', 'recent/repo']);

  const next = nextHistory(featured, [{ fullName: 'New/Repo' }], '2026-12-22');
  assert.equal(next['new/repo'], '2026-12-22');
  assert.equal(next['old/repo'], undefined);
  assert.equal(next['boundary/repo'], '2026-11-07');
  assert.equal(next['today/repo'], undefined);
  assert.deepEqual(Object.keys(next), Object.keys(next).slice().sort());
});

test('rolling archive keeps one digest per recent day, newest first', function () {
  const digests = [
    { digest_date: '2026-12-20', title: 'Older', repos: [{ name: 'a/b' }] },
    { digest_date: '2026-12-22', title: 'Second', repos: [{ name: 'c/d' }] },
    { digest_date: '2026-12-22', title: 'Duplicate', repos: [{ name: 'e/f' }] },
    { digest_date: '2026-12-01', title: 'Outside window', repos: [{ name: 'g/h' }] },
    { digest_date: 'bad-date', title: 'Invalid', repos: [] }
  ];
  const kept = trimArchive(digests, '2026-12-22');
  assert.deepEqual(kept.map(function (digest) { return digest.digest_date; }), ['2026-12-22', '2026-12-20']);
  assert.equal(kept[0].title, 'Second');
});

test('source parsers keep only exact repo URLs, trending rows and whitelisted install lines', function () {
  assert.equal(parseGitHubRepoUrl('https://github.com/acme/tool'), 'acme/tool');
  assert.equal(parseGitHubRepoUrl('https://www.github.com/acme/tool/'), 'acme/tool');
  assert.equal(parseGitHubRepoUrl('https://github.com/acme/tool.git'), 'acme/tool');
  assert.equal(parseGitHubRepoUrl('https://github.com/acme/tool/tree/main'), '');
  assert.equal(parseGitHubRepoUrl('https://gist.github.com/acme/abc123'), '');
  assert.equal(parseGitHubRepoUrl('https://example.com/acme/tool'), '');

  const trending = parseTrendingHtml(
    '<article class="Box-row"><h2><a href="/acme/tool">acme / tool</a></h2><span>1,234 stars today</span></article>' +
    '<article class="Box-row"><h2><a href="/other/lib">other / lib</a></h2></article>'
  );
  assert.deepEqual(trending, [
    { fullName: 'acme/tool', rank: 1, starsToday: 1234 },
    { fullName: 'other/lib', rank: 2, starsToday: 0 }
  ]);

  assert.equal(installLineFromReadme('# Tool\n\n```sh\n$ brew install acme-tool\n```\n'), 'brew install acme-tool');
  assert.equal(installLineFromReadme('Run `rm -rf /` at your own risk'), '');
  assert.equal(installLineFromReadme('npm install -g acme-tool'), 'npm install -g acme-tool');

  const candidate = normalizeCandidate(baseItem, '2026-12-22', {
    sources: ['hacker-news', 'trending'],
    trending: { rank: 3, starsToday: 900 },
    hackerNews: { points: 560, comments: 140, ageHours: 6 }
  });
  assert.ok(candidate);
  assert.match(candidate.why, /Trending #3 today/);
  assert.match(candidate.why, /560 pts on HN/);
  assert.match(candidate.verdict, /GitHub Trending/);
  assert.deepEqual(candidate.sources.slice().sort(), ['github-search', 'hacker-news', 'trending']);
  const entry = buildRepoEntry(candidate, '2026-12-22');
  assert.ok(entry.signals.trendingRank === 3 && entry.signals.hnPoints === 560);
  assert.ok(typeof entry.score === 'number');
  assert.ok(Array.isArray(entry.evidence));
});

test('homebrew signal matches the formula repo and adds 30-day installs to the why line', function () {
  assert.equal(homebrewLookupName('BurntSushi/ripgrep'), 'ripgrep');
  const formula = {
    name: 'tool',
    homepage: 'https://example.com/tool',
    urls: { stable: { url: 'https://github.com/acme/tool/archive/refs/tags/v1.0.tar.gz' } },
    analytics: { install: { '30d': { tool: 11800, 'tool --HEAD': 200 } } }
  };
  assert.equal(matchHomebrewFormula(formula, 'acme/tool'), true);
  assert.equal(matchHomebrewFormula(formula, 'other/tool'), false);
  assert.equal(homebrewInstallsFromFormula(formula), 12000);

  const candidate = normalizeCandidate(baseItem, '2026-12-22');
  assert.equal(applyHomebrewSignal(candidate, formula), true);
  assert.equal(candidate.signals.homebrewInstalls, 12000);
  assert.match(candidate.why, /12k installs \/ 30d/);
  assert.equal(buildRepoEntry(candidate, '2026-12-22').signals.homebrewInstalls, 12000);

  const other = normalizeCandidate(baseItem, '2026-12-22');
  const otherFormula = { name: 'tool', homepage: 'https://github.com/other/tool', analytics: formula.analytics };
  assert.equal(applyHomebrewSignal(other, otherFormula), false);
  assert.equal(other.signals.homebrewInstalls, undefined);
  assert.doesNotMatch(other.why, /installs/);

  const busy = normalizeCandidate(baseItem, '2026-12-22', {
    trending: { rank: 3, starsToday: 900 },
    hackerNews: { points: 560, comments: 140, ageHours: 6 }
  });
  applyHomebrewSignal(busy, formula);
  assert.match(busy.why, /12k installs \/ 30d/);
});

test('readme details pull a specific overview, why line and feature bullets', function () {
  const readme = [
    '# Tool',
    '[![Build](https://img.shields.io/badge/build-passing-green)]',
    '',
    'A small tool that keeps local notes searchable without a cloud account.',
    '',
    '## Why',
    'You want your notes to stay on your own machine and open instantly.',
    '',
    '## Features',
    '- Searches Markdown files offline in milliseconds',
    '- Exports every note as a plain text bundle',
    '',
    '## Installation',
    'npm install -g tool'
  ].join('\n');
  const details = readmeDetailsFromText(readme, 'A small notes tool.');
  assert.equal(details.install, 'npm install -g tool');
  assert.match(details.summary, /keeps local notes searchable/);
  assert.match(details.why, /stay on your own machine/);
  assert.deepEqual(details.features, [
    'Searches Markdown files offline in milliseconds',
    'Exports every note as a plain text bundle'
  ]);

  const sparse = readmeDetailsFromText('# Tool\n\n## Installation\n\n```sh\nbrew install tool\n```', 'A small tool.');
  assert.equal(sparse.install, 'brew install tool');
  assert.equal(sparse.summary, '');
  assert.equal(sparse.features.length, 0);
});

test('readHistory loads a saved archive and cleans its titles', async function () {
  const os = await import('node:os');
  const path = await import('node:path');
  const { mkdtemp, writeFile } = await import('node:fs/promises');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'repodigest-history-'));
  const file = path.join(dir, 'history.json');
  await writeFile(file, JSON.stringify({
    featured: { 'acme/tool': '2026-12-20' },
    archive: [
      { digest_date: '2026-12-20', title: '  Older   edition  ', repos: [{ name: 'acme/tool' }] },
      { digest_date: 'bad', title: 'Bad', repos: [] }
    ]
  }), 'utf8');

  const history = await readHistory(file);
  assert.equal(history.featured['acme/tool'], '2026-12-20');
  assert.equal(history.archive.length, 1);
  assert.equal(history.archive[0].title, 'Older edition');
  assert.equal(history.archive[0].repos.length, 1);
});
