import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeCandidate,
  buildRepoEntry,
  selectRepos,
  recentExcluded,
  nextHistory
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
