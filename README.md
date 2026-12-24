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

The daily generator publishes GitHub repos only. YouTube roundups are manual: add them as `videos` in a JSON digest through **Import / Feed**. The built-in starter data includes sample roundups.

## Local data

Likes, saves, archives, notes, and backups stay in this browser's local storage. Local storage keeps 45 days of untouched editions; older liked, saved, archived, and noted repos stay. Export a backup to keep the full in-memory history as a JSON file.

## Tests

```sh
npm test
```
