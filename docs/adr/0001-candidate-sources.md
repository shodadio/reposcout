# ADR 0001 — Where candidates come from

Status: accepted (sources); Trending scraping fails soft — log a warning and continue with the other sources

## Context

The daily Action in `.github/workflows/daily-digest.yml` ran `scripts/generate-digest.mjs`, which only asked the GitHub Search API two star-threshold questions. That yields "recently created or recently active repos with traction" — a count-driven list that misses repos a human community is actually talking about, and misses tools people install rather than star. The user asked for more than a GitHub star count, with free, keyless sources.

The generator runs in GitHub Actions with the repo's `GITHUB_TOKEN` and cannot read the user's triage (it lives in the browser's `localStorage`).

## Decision

Candidate discovery becomes multi-source. Every candidate is tagged with the source(s) that found it, and the `why-line` on its card can cite the strongest signal.

- **`github-search`** (kept) — the two existing queries (new: created ≤20 days, ≥50 stars; momentum: created 20–120 days ago, pushed ≤7 days, ≥200 stars).
- **`hacker-news`** (new) — Algolia API, no key: `hn.algolia.com/api/v1/search_by_date?query=github.com&tags=story&numericFilters=points>{n},created_at_i>{ts}`. Extract `github.com/<owner>/<repo>` from `url` (or `story_text` for Show HN); keep the story's points and comment count as signals.
- **`trending`** (new) — fetch `github.com/trending?since=daily&spoken_language_code=en` and read repo names from the HTML. Provides today's stars-gained ranking, which no API offers.
- **`homebrew`** (new) — `formulae.brew.sh/api/analytics/install/30d.json` for 30-day install counts, mapped to a GitHub repo through the formula's API entry. Used as a usage signal, not as a discovery list.

Considered and rejected:
- **Reddit** (`r/coolgithubprojects` etc.) — `.json` returned HTTP 403 from a server IP.
- **Lobsters** — free JSON, but almost no GitHub links in a day; low yield for the effort.
- **GitHub Events / GH Archive** — true stars-per-hour ranking, but the public events API only covers minutes and hourly GH Archive dumps are tens of MB, too heavy for the 10-minute Action.
- **YouTube roundups** — removed from the app earlier; not a candidate source.

Not decided here: whether the Trending scrape may fail softly (log a warning, continue with the other sources) or must fail the run. Recommended: soft failure.

## Consequences

- The generator makes more outbound requests per run (HN Algolia, trending HTML, Homebrew JSON, GitHub metadata per candidate). All keyless except GitHub, which already uses `GITHUB_TOKEN`.
- HN and Trending candidates need a GitHub metadata fetch (stars, topics, licence, default branch) before they become cards, so the per-candidate API budget grows; with a token (5000 requests/hour) this is comfortable for tens of candidates.
- Filtering (noise lists, non-English, platform-only, duplicates, recently-featured exclusion) still applies to every candidate regardless of source.
- Ranking is no longer a single star count: a candidate's score combines its strongest source signal rather than replacing one signal with another.
