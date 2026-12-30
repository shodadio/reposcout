# RepoScout

RepoScout is a zero-backend daily briefing for GitHub repos and YouTube roundups. It runs as static files in the browser and shows the RepoDigest interface.

## Run locally

```sh
npm start
```

Open `http://localhost:3001`. The local preview server serves files under the project folder and blocks dotfile paths.

## Daily feed

The GitHub Action in `.github/workflows/daily-digest.yml` runs at 06:00 UTC and writes `feed/latest.json` and `feed/history.json`.

Default live feed URL:

`https://raw.githubusercontent.com/shodadio/reposcout/main/feed/latest.json`

The repository must stay public for this raw URL to load in a browser.

Generate a feed locally:

```sh
npm run digest
```

Optional environment variables:

- `GITHUB_TOKEN` avoids the anonymous GitHub API rate limit.
- `DIGEST_DATE=YYYY-MM-DD` chooses the digest date.

The daily generator publishes GitHub repos only. The built-in starter data includes sample repos for first launch.

Candidates come from several keyless sources, each with its own timeout and soft failure: the GitHub search API (new and rising, recent momentum), Hacker News stories linking an exact GitHub repo (Algolia API, 30+ points, last 48 h), and the GitHub Trending page for the day. Each candidate carries its `sources`, `signals`, a `why` line with its time window, a short `verdict` and `evidence` read from the repo (licence, stars, open issues, last push, latest release, one whitelisted install line from the README); the feed holds at most 24 candidates per day. A capped per-candidate lookup against `formulae.brew.sh` adds a matched formula's 30-day install count as a Homebrew signal, shown in the why line as "12k installs / 30d".

`feed/latest.json` carries today's edition plus a `feeds` array of the previous editions from the last 14 days (kept in `feed/history.json`), so any sync fills in days this browser missed.

## Local data

Likes, saves, archives, notes, and backups stay in this browser's local storage. Local storage keeps 45 days of untouched editions; older liked, saved, archived, and noted repos stay. Export a backup to keep the full in-memory history as a JSON file.

## Tests

```sh
npm test
```
