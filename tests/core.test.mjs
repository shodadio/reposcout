import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../core.js');

test('mergeCatalogs updates copy and keeps triage and notes', function () {
  const base = Core.normalizeState({
    repos: [{ name: 'acme/demo', date: '2026-12-22', liked: true, saved: true, archived: true, note: 'keep this' }],
    videos: [],
    digests: []
  });
  const incoming = Core.normalizeFeed({
    digest_date: '2026-12-22',
    repos: [{ name: 'acme/demo', date: '2026-12-22', background: 'Fresh background.' }]
  });
  const merged = Core.mergeCatalogs(base, incoming);
  const repo = merged.repos[0];
  assert.equal(repo.background, 'Fresh background.');
  assert.equal(repo.liked, true);
  assert.equal(repo.saved, true);
  assert.equal(repo.archived, true);
  assert.equal(repo.note, 'keep this');
  assert.equal(merged.updated.repos, 1);
});

test('parseMarkdownDigest reads tier, labels, and install ease', function () {
  const markdown = [
    '# My Digest',
    'Date: 2026-12-22',
    '',
    '## Try Today',
    '- `acme/demo` \u2014 Background: A small tool. Problem solved: Hard chores. Install: Easy \u2014 Run it. Judgement: Keep it.'
  ].join('\n');
  const feed = Core.parseMarkdownDigest(markdown, '2026-12-22');
  const repo = feed.repos[0];
  assert.equal(feed.digests[0].title, 'My Digest');
  assert.equal(repo.name, 'acme/demo');
  assert.equal(repo.tier, 'try-today');
  assert.equal(repo.date, '2026-12-22');
  assert.equal(repo.background, 'A small tool.');
  assert.equal(repo.problem_solved, 'Hard chores.');
  assert.equal(repo.install_ease, 'Easy');
  assert.equal(repo.install_note, 'Run it.');
  assert.equal(repo.judgement, 'Keep it.');
});

test('backup round-trip keeps settings, videos, and triage', function () {
  const state = Core.normalizeState({
    liveFeedUrl: 'https://example.com/feed.json',
    theme: 'dark',
    repos: [{ name: 'acme/demo', date: '2026-12-22', liked: true, note: 'note' }],
    videos: [{ date: '2026-12-22', title: 'Clip', channel: '@chan', url: 'https://youtu.be/abcdef' }],
    digests: [{ date: '2026-12-22', title: 'Day' }]
  });
  const restored = Core.normalizeState(Core.makeBackup(state));
  assert.equal(restored.liveFeedUrl, state.liveFeedUrl);
  assert.equal(restored.theme, 'dark');
  assert.equal(restored.repos[0].liked, true);
  assert.equal(restored.repos[0].note, 'note');
  assert.equal(restored.videos.length, 1);
  assert.equal(restored.videos[0].channel, '@chan');
});

test('normalizeFeed drops invalid items and ZIP URLs use the default branch', function () {
  const feed = Core.normalizeFeed({
    digest_date: '2026-12-22',
    repos: [{ name: 'good/repo', date: '2026-12-22' }, { name: '   ' }],
    videos: [
      { url: 'https://youtu.be/abcdef', title: 'Good' },
      { url: 'javascript:alert(1)', title: 'Bad' },
      { url: 'not a url', title: 'Bad too' }
    ]
  });
  assert.deepEqual(feed.repos.map(function (repo) { return repo.name; }), ['good/repo']);
  assert.deepEqual(feed.videos.map(function (video) { return video.title; }), ['Good']);

  assert.equal(Core.isValidRepoName('../..'), false);
  assert.equal(Core.isValidRepoName('owner./repo'), false);
  assert.equal(Core.isValidRepoName('owner/repo.'), false);
  assert.equal(Core.isValidRepoName('owner/repo.name'), true);

  assert.match(Core.normalizeRepo({ name: 'good/repo' }).zip_url, /\/archive\/refs\/heads\/main\.zip$/);
  assert.match(Core.normalizeRepo({ name: 'good/repo', default_branch: 'trunk' }).zip_url, /\/archive\/refs\/heads\/trunk\.zip$/);
  assert.match(Core.normalizeRepo({ name: 'good/repo', default_branch: '../bad' }).zip_url, /\/archive\/refs\/heads\/main\.zip$/);
});

test('mergeCatalogs reports no updates when incoming items are unchanged', function () {
  const input = {
    digest_date: '2026-12-22',
    repos: [{ name: 'acme/demo', date: '2026-12-22', background: 'Same background.' }],
    videos: [{ date: '2026-12-22', title: 'Clip', channel: '@chan', url: 'https://youtu.be/abcdef' }]
  };
  const base = Core.normalizeFeed(input);
  const merged = Core.mergeCatalogs(base, Core.normalizeFeed(input));
  assert.equal(merged.updated.repos, 0);
  assert.equal(merged.updated.videos, 0);
});

function dayOffset(iso, days) {
  const date = new Date(iso + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

test('pruneHistory ignores future dates and keeps 45 days plus triaged repos', function () {
  const today = Core.todayISO();
  const recent = dayOffset(today, -1);
  const pinned = dayOffset(today, -2);
  const old = dayOffset(today, -60);
  const future = dayOffset(today, 60);
  const mk = function (date, extra) {
    return Object.assign({ id: 'a/b-' + date, name: 'a/b', tier: 'try-today', date: date, background: 'b', problem_solved: 'p', judgement: 'j' }, extra);
  };
  const state = {
    digests: [{ date: recent, title: 'Recent' }, { date: pinned, title: 'Pinned' }, { date: old, title: 'Old' }, { date: future, title: 'Future' }],
    repos: [mk(recent), mk(pinned, { liked: true }), mk(old), mk(future)],
    videos: []
  };
  const pruned = Core.pruneHistory(state);
  const hasDate = function (items, date) {
    return items.some(function (item) { return item.date === date; });
  };
  assert.ok(hasDate(pruned.repos, recent));
  assert.ok(hasDate(pruned.repos, future));
  assert.ok(hasDate(pruned.digests, recent));
  assert.ok(pruned.repos.some(function (repo) { return repo.date === pinned && repo.liked; }));
  assert.ok(hasDate(pruned.digests, pinned));
  assert.ok(!hasDate(pruned.repos, old));
  assert.ok(!hasDate(pruned.digests, old));
});

test('migrateFeedUrl replaces only the old default feed URL', function () {
  const oldUrl = 'https://raw.githubusercontent.com/shodadio/repodigest/main/feed/latest.json';
  const newUrl = 'https://raw.githubusercontent.com/shodadio/reposcout/main/feed/latest.json';
  assert.equal(Core.migrateFeedUrl(oldUrl, newUrl), newUrl);
  assert.equal(Core.migrateFeedUrl('https://example.com/feed.json', newUrl), 'https://example.com/feed.json');
  assert.equal(Core.migrateFeedUrl('', newUrl), '');
});

test('normalized repos keep the Homebrew install signal and why line', function () {
  const repo = Core.normalizeRepo({
    name: 'acme/tool',
    date: '2026-12-22',
    signals: { stars: 120, homebrewInstalls: 12000 },
    why: '12k installs / 30d'
  });
  assert.equal(repo.signals.homebrewInstalls, 12000);
  assert.equal(repo.why, '12k installs / 30d');
});
