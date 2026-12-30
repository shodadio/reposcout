# ADR 0002 — Briefing shape and on-device picking

Status: accepted; sub-decisions resolved in ADR 0003

## Context

The daily edition was 8 picks balanced 2-per-tier, chosen in the Action by star-threshold queries. The user's feedback: it reads like a generic trending list and a chat prompt does better, because nothing in the app uses the user's own triage (likes, saves, archives, notes) — and that triage lives only in the browser's `localStorage`, out of reach of the Action.

Feedback from `/grill-with-docs` (Round 1 and Round 2):

- Volume: **5 picks/day — 1 top pick + 4 others**, tiers become **tags** rather than sections.
- Choosing happens **on-device**: the Action ships a **candidate pool** (about 25–30 repos/day) with signals; the app picks today's 5 from that pool using the user's triage and **on-device keywords**.
- Keywords are edited in **Settings** on the device; the Action does not read them.
- Cards show a **why-line** citing the strongest source signal ("Trending #3 today", "560 points on HN", "12k installs/30d").
- Copy carries **evidence** (facts from the repo) plus one **short verdict line**; templated judgement sentences go away.
- Trending scrape and other new sources **fail soft**: log a warning, keep the other sources.

## Decision

1. The generator publishes candidates, not picks. Each candidate carries its signals and sources; `repos` in the feed is the pool for that day.
2. The app ranks the pool per edition and shows the top 5: the highest-scoring candidate is the edition's **top pick**, the rest follow ordered by score. Tier stays a badge/tag on the card and a filter pill.
3. Ranking inputs: user keywords (name/description/topics/language match), topics and languages of repos the user liked/saved, negative weight for archived repos, and the candidate's source signals. Nothing leaves the device.
4. The Action's exclusion of recently featured repos (45 days) still applies before the pool is built.

## Sub-decisions

Resolved and hardened in [ADR 0003](0003-hardened-defaults.md): pool size 24 with the full archive carried, frozen picks per edition, evidence fields and verdict rule, delta wording, recap guardrails, keyword editor limits, top pick ribbon, soft-fail sources.
