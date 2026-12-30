# ADR 0003 — Hardened defaults for pool, picks, evidence and recap

Status: accepted (all defaults confirmed after hardening review)

## Decisions

1. **Pool size and transport.** The generator publishes at most **24 candidates/day** in `repos` (the existing key — no schema break). Each candidate carries `sources`, `signals`, `evidence`, `verdict`, `why` — all optional and additive. The archive keeps **full pools** for 14 days. The app fetches the live feed with `cache: 'no-cache'` (revalidates, 304 is cheap) instead of `no-store`.
2. **Frozen picks.** Per *edition date*, the first time the app sees that edition's pool, it freezes the 5 picked repo ids and their scores in local state. Rendering intersects frozen ids with the pool and tops up from remaining candidates by score if fewer than 5 survive (republished pool, cleared storage). Keyword edits show "Applies to tomorrow's picks" when the current edition is frozen.
3. **On-device ranking.** Inputs: keywords (word-boundary match on name/description/topics/language; 2–40 chars, max 12; `topic:x` exact), topics and languages of liked/saved repos, negative weight for archived repos, plus the generator's per-candidate score as the base. Zero keywords and zero triage falls back to generator score. Ties break by generator score, then name — deterministic across devices.
4. **Homebrew signal.** Per-candidate lookup only (`formulae.brew.sh/api/formula/<name>.json`), matched by the candidate's repo; unmatched candidates get no Homebrew signal. No bulk 2 MB download.
5. **Evidence and verdict.** Evidence comes from GitHub repo metadata (licence, open issues, last push, stars), latest release (tag/date) and at most one install line from the README matching a whitelisted command (`brew install`, `npm i -g`, `npx`, `cargo install`, `go install`, `pip install`, `pipx`, `docker run`), single line, ≤100 chars, rendered as text. Every signal is shown with its window ("Trending #3 today · 900 stars today", "560 pts on HN · 2d ago", "12k installs / 30d"); a signal older than 24 h shows its age; no signal → no why-line and no verdict line at all. The "Hardnosed judgement" heading is replaced by "Verdict" + "Evidence".
6. **Trending and other scrapes fail soft.** Per-source 10–15 s timeout and try/catch; one source failing never drops the others; whole run fails only when every source returns nothing (so yesterday's feed stays published). HN: stories ≥30 points, last 48 h, cap 20, URLs filtered to exactly `github.com/owner/repo`.
7. **Delta.** Two counts, compared against the most recent older edition present locally: **new** (repo id absent there) and **back** (seen in an older edition, not the previous one). No line when there is no older edition.
8. **Weekly recap.** Block at the top of the Weekly screen. Shown only with ≥2 editions and some triage. "Missed" suggestion: needs ≥5 liked/saved repos, excludes anything seen, triaged or archived, capped at one. Hides itself rather than showing an empty state.
9. **Presentation.** Tiers become badges and filter pills; no tier sections. The edition's highest-scoring pick wears a text "Top pick" ribbon (not colour-only). The other four follow by score.
10. **Backward compatibility.** `core.js` keeps and defaults the new optional fields so old saved states, backups and past editions render without them.

## Consequences

- Feed file grows to roughly 350 KB raw (≈70 KB gzipped) for the 14-day archive of 24-candidate pools; one revalidating fetch per open.
- The generator makes more API calls per run (GitHub metadata, release and README per candidate; HN, Trending and Homebrew lookups) — comfortable with the Action's token.
- Personal data (triage, keywords, frozen picks) stays in `localStorage`, travels in backups, and is never sent to the Action.
- Ranking behaviour is now a documented, deterministic function; future weight changes are a new ADR.
