# Decisions

One line each: decision; why; alternative considered.

- Repo lives in `~/.t3/projects/true-pr` (the T3 project with the `regueiroangel/true-pr` remote), not `~/work/hevy-truepr/`; that path did not exist and this repo was created for the project; alternative: create `~/work/hevy-truepr` and leave this repo empty.
- Vite + React + TypeScript SPA, no router or state library; small bundle and few dependencies; alternative: plain TS (more hand-written DOM code).
- Hosting on Cloudflare Workers with static assets (the owner's domain is there): `server/auth.ts` has Web `Request`/`Response` handlers used by `server/worker.ts` and Vite dev; alternative: a Vercel function (the first version).
- When Hevy access ends, imported workouts, exercises and per-workout choices are deleted on the next open (Developer Terms §9); gyms, machines and date ranges typed by the user stay; alternative: delete everything.
- Session requests take a browser-wide lock, because a refresh token works once and a lost race would now delete cached data; alternative: accept the race.
- Browser calls `api.hevyapp.com` directly with the bearer token; Hevy sends `access-control-allow-origin: *`, so no proxy is needed and each user uses their own IP rate limit; alternative: server proxy (would share one IP limit and look like the "general-purpose proxy" the terms forbid).
- Refresh token in an HttpOnly, SameSite=Lax cookie scoped to `/api/auth`; access token only in memory; JavaScript never sees the refresh token and the server stores nothing; alternative: tokens in localStorage (exposed to XSS).
- Callback hands the first access token to the page through a 5-minute HttpOnly cookie read once by `POST /api/auth/session`; avoids putting tokens in URLs and wasting a single-use refresh; alternative: token in the URL fragment.
- Scopes: `read-workout` + `read-exercise` only, set in the portal; the narrowest set that gives workouts and equipment labels; alternative: add `read-profile` for the unit (replaced by a kg/lbs switch).
- Exercise templates are optional; if `read-exercise` fails, titles come from workouts; alternative: hard-fail the import.
- `/v1/exercise_history` not used; workouts already contain every set and per-exercise calls cost requests; alternative: history per exercise on demand.
- Incremental sync via `/v1/workouts/events` with `since` = last sync start minus 10 minutes; cheap and idempotent; alternative: full re-import each time (kept as a button).
- Workout cache in IndexedDB (idb-keyval), setup in localStorage; workouts can be several MB, setup is small and easy to export; alternative: everything in localStorage (5 MB cap).
- Estimated 1RM uses Hevy's published rep-to-percentage table, >30 reps = 50%; matches the numbers users see in Hevy; alternative: Epley (would disagree with Hevy).
- Warm-up sets excluded from records by default (toggle in Settings); warm-ups are not attempts; alternative: count every set.
- Sets with null/zero weight or reps are ignored for records; bodyweight and timed exercises have no comparable load; alternative: separate rep records (out of MVP scope).
- Tie rules: best weight prefers more reps, then the earliest date; e1RM and volume keep the earliest date; a PR is the first time you did it; alternative: latest date wins.
- Gym assignment uses the workout's local calendar date in the browser's time zone; users think in local days; alternative: UTC date (late-evening sessions would land on the wrong day).
- Date ranges include both ends; overlapping ranges: the later start wins, then the newer rule; a per-workout choice beats ranges; matches "I moved on X" and short trips inside a long range; alternative: reject overlaps.
- One machine entry per gym × exercise; covers the reported problem without per-set machine tagging; alternative: several machines per gym with per-workout selection.
- Missing machine entry = factor 1.0 but "uncalibrated"; records from two gyms are only called comparable (through effective load) when both are calibrated; never silently compares different machines; alternative: always compare logged kg.
- Effective load = logged kg × user factor, always shown with "≈" and "your estimate", raw weights never changed; honesty about what the data can say; alternative: let users rewrite weights.
- Factor allowed range (0, 10]; catches typos like 05 instead of 0.5; alternative: any positive number.
- "Possible equipment change" detector: 2+ exercises whose best session e1RM drops ≥35% within 21 days; suggestion only, the user applies it; alternative: no detection (slower setup).
- Sample data mode (synthetic, no account) besides OAuth; lets anyone see the value before connecting and powers the screenshots; alternative: OAuth only.
- No write to Hevy at all (no pinned notes); pinned notes are visible to the user in Hevy and not needed; alternative: store gym tags as notes.
- Gym colours are saturated competition-plate hues in a fixed order (blue, red, yellow, green, pink; colour-vision separation checked for all pairs), used as flat fields with black or white ink at 4.5:1 or better; grey field for "no gym"; alternative: coloured marks on white, where yellow and pink would be unreadable.
- One self-hosted typeface, Archivo Variable (@fontsource-variable); its width axis carries load, so heavier numbers are set wider; no third-party font requests, consistent with "no tracking"; alternative: Google Fonts CDN.
- Each exercise is drawn as a record disc: one sector per gym, radius = best weight, one groove per session (first session nearest the hole, wider = higher e1RM, white = weight record); sessions share grooves when they do not fit; numbers and a table always accompany it; alternative: cards with numbers only.
- In effective mode, logged and effective loads share one disc scale and the logged edge stays as a dashed line; alternative: rescale to the effective maximum, which would hide the change.
- The exercise whose records differ most between gyms is shown first and larger on the records page; the rest keep the last-trained order; alternative: strict date order.
- Sample data mode offers "Fill in the sample gyms", a click and never automatic, so sample gyms do not mix with a real setup unasked; alternative: preload them.
- Local dev with a personal key: Vite dev server proxies `/dev-hevy/*` GETs and adds `HEVY_API_KEY` server-side; the key never reaches the browser and the proxy is not in the build; alternative: key in a VITE_ variable (would leak into the bundle).
