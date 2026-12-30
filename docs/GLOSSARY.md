# Glossary

Words this project uses in one fixed sense. Challenge a term here before using it in another sense.

- **Edition** — one day's digest: a `digest_date`, a title, and the repos picked for that day. Stored in `feed/latest.json` (today) and `feed/history.json` (archive of recent days).
- **Candidate** — a repo a source surfaced for a given day, before it is filtered or picked. Carries `owner/repo` and the source that found it.
- **Pick** — a candidate that made today's edition. Only picks have cards in the app.
- **Pool** — the whole set of candidates a run produces (all sources, after filtering), whether or not the app shows them all.
- **Source** — where a candidate came from. Known sources: `github-search` (new/rising and momentum queries), `hacker-news` (Algolia links to GitHub), `trending` (github.com/trending scrape), `homebrew` (30-day install counts). A candidate may have more than one.
- **Signal** — a number attached to a candidate that ranks it: stars, stars gained today (trending position), Hacker News points/comments, Homebrew installs, recency of last release.
- **Why-line** — one short sentence on a card saying why this repo is here ("Trending #3 today", "560 points on HN").
- **Evidence** — facts read from the repo itself (install step, last release age, licence, open issues) used instead of templated copy.
- **Tier** — a category a repo is placed in (`try-today`, `wait-for-tinkering`, `intellectually-interesting`, `impractical`). Categories are stored in `state.categories`, editable and deletable in Settings.
- **Triage** — the user's own marks on a repo: `liked`, `saved`, `archived`, `pinned`, `note`. Stored only in the browser (`localStorage`, key `repodigest_v6`); the daily generator cannot read it.
- **Seed** — the built-in starter data in `data.js`, shown when no live feed is connected or reachable.
- **Live feed** — the raw `feed/latest.json` URL the app syncs on open. One fetch, merged into local state; no other server.
- **Delta** — what changed between the selected edition and the most recent older edition on file: **new** (repo absent there) and **back** (seen in an older edition, not that one).
- **Recap** — a weekly summary built in the app from the user's own triage: counts, top topics, and one missed suggestion from the week's stored pools.
- **Top pick** — the highest-scoring pick of an edition, marked with a text ribbon. Tie-break: generator score, then name.
- **Frozen picks** — the 5 pick ids and scores stored per edition date in local state the first time that edition's pool is seen; later keyword or triage changes do not reshuffle it.
- **Signal window** — the period a signal's number covers, always shown next to it ("today", "2d ago", "/ 30d").
- **Back** — a pick seen in an older edition but not in the previous one (the other half of the delta alongside **new**).
- **Archive** — the rolling set of recent editions (`ARCHIVE_DAYS` = 14, full candidate pools, max 24/day) carried in `feed/latest.json` under `feeds` and kept in `feed/history.json` under `archive`, so a sync backfills missed days.
