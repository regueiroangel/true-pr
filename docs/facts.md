# Facts (with sources)

Everything below was fetched on **2026-12-19**. Each claim cites the URL it comes from. Where the live docs differ from what the build brief assumed, the difference is listed in [Differences from the brief](#differences-from-the-brief).

## Hevy API spec

- Saved as `docs/hevy-openapi.json` from `https://developers.hevy.com/openapi.json`, fetched 2026-12-19, 49,523 bytes, SHA-256 `a1e560a1e2626b74eb0cd633289e79056596f874df957b5b7826148d96c886e3`.
- `openapi: 3.0.0`, `info.title: "Hevy Public API Docs"`, `info.version: "0.0.1"`, server `https://api.hevyapp.com`.
- Security schemes: `apiKey` (header `api-key`) and `oauth` (HTTP bearer). Global security accepts either.

### Confirmed from the spec

- **No gym, location or machine field** anywhere in `Workout`, the workout exercise object or `Set`.
- `Workout` = `id, title, routine_id, description, start_time, end_time, updated_at, created_at, media, exercises[]`. Each exercise = `index, title, notes (deprecated), pinned_notes, exercise_template_id, superset_id, sets[]`.
- `Set` = `index, type ('normal' | 'warmup' | 'dropset' | 'failure'), weight_kg, reps, distance_meters, duration_seconds, rpe, custom_metric`. Weights are always kilograms.
- `ExerciseTemplate.equipment` is the generic `EquipmentCategory` enum: `none, barbell, dumbbell, kettlebell, machine, plate, resistance_band, suspension, other`. Cable exercises are `machine` (e.g. "Bicep Curl (Cable)" template `ADA8623C`).
- Exercise types (`CustomExerciseType`): `weight_reps, reps_only, bodyweight_reps, bodyweight_assisted_reps, duration, weight_duration, distance_duration, short_distance_weight`.
- Endpoints (method, path): `GET/POST /v1/workouts`, `GET /v1/workouts/count`, `GET /v1/workouts/events?since=`, `GET/PUT /v1/workouts/{id}`, `POST /v1/workouts/{id}/images`, `GET /v1/user/info`, `GET/POST /v1/routines`, `GET/PUT /v1/routines/{id}`, `GET/POST /v1/exercise_templates` (POST creates custom only), `GET /v1/exercise_templates/{id}`, `GET/POST /v1/routine_folders`, `GET /v1/routine_folders/{id}`, `GET /v1/exercise_history/{templateId}?start_date&end_date`, `GET/POST /v1/body_measurements`, `GET/PUT /v1/body_measurements/{date}`, `PUT /v1/body_measurements/{date}/image`, `GET/POST /v1/pinned_notes`, `PUT/DELETE /v1/pinned_notes/{id}`.
- The only `DELETE` is on pinned notes. No delete for workouts, routines, folders or measurements. No personal-records endpoint.
- Page sizes: `/v1/workouts`, `/v1/workouts/events`, `/v1/routines`, `/v1/routine_folders`, `/v1/body_measurements`: default 10, **maximum 10** (`400 Invalid page size` documented on `/v1/workouts`). `/v1/exercise_templates` and `/v1/pinned_notes`: default and maximum **100**.
- `/v1/workouts/events` returns `{page, page_count, events[]}`; each event is `{type:'updated', workout}` or `{type:'deleted', id, deleted_at}`, "ordered from newest to oldest". `since` defaults to `1970-01-01T00:00:00Z`.
- `/v1/user/info` returns `id, username, name, url, weight_unit (kg|lbs), distance_unit, is_pro`.

## Developer portal (developers.hevy.com)

The portal is a JavaScript app; facts below come from its bundle `https://developers.hevy.com/assets/index-j_zYdVAw.js` (fetched 2026-12-19), which renders `https://developers.hevy.com/`, `/authentication`, `/apps`, `/labs` and `/rate-limits`.

### OAuth ([developers.hevy.com/authentication](https://developers.hevy.com/))

- Authorize URL: `https://hevy.com/oauth/authorize?client_id=…&redirect_uri=…&state=…`. The example has no `scope` or `response_type` parameter: scopes are fixed when the app is created.
- The callback receives `?code=…&state=…`, or `error=access_denied` if the user declines. "A code works once and expires after 10 minutes."
- Token exchange: `POST https://hevy.com/api/token` with form fields `grant_type=authorization_code, code, client_id, client_secret`. "Do this from your server, so the client secret never reaches a browser or app."
- Token response: `access_token, token_type: "Bearer", expires_in: 3600, refresh_token, user_id, username, profile_pic`. Refreshes don't return `username`/`profile_pic`.
- "Send the access token as a bearer token. It's valid for one hour."
- Refresh: `grant_type=refresh_token, refresh_token, client_id, client_secret`. "Each refresh token works once: the response has a new one and the old one stops working … Don't refresh the same token from two places at once."
- Scopes ("A modify scope includes its read scope"):
  - `read-workout`: GET `/v1/workouts`, `/v1/workouts/count`, `/v1/workouts/events`, `/v1/workouts/{id}`, `/v1/exercise_history/{id}`
  - `modify-workout`: POST/PUT workouts, POST images
  - `read-routine`, `modify-routine`: routines and routine folders
  - `read-exercise`: GET `/v1/exercise_templates`, `/v1/exercise_templates/{id}`, `/v1/pinned_notes`
  - `modify-exercise`: create custom exercises; create, edit and delete pinned notes
  - `read-body-measurement`, `modify-body-measurement`
  - `read-profile`
- "Every app also gets the user's username and profile picture, and the consent screen says so."
- App webhooks: POST to the app's webhook URL "whenever a connected user saves a new workout", for users who granted `read-workout`/`modify-workout`; signed with `Hevy-Signature: sha256=<HMAC-SHA256 of body keyed with client secret>`; must answer within 5 seconds; retried 3 times (1, 5, 15 minutes), then removed. Personal webhooks need Hevy Pro and are set on the web, not via the API.

### Apps page ([developers.hevy.com/apps](https://developers.hevy.com/apps))

- "Create an OAuth app so people can connect their Hevy account to your product."
- "You can have up to 10 apps."
- "Your app works for up to 10 Hevy accounts straight away, so you can build and test it. Apply for review when you're ready to open it to everyone."
- Redirect URIs: "The redirect URI in your authorization request must match one of these exactly."
- "Choose at least one scope." Labs toggle: **"Include my app in Hevy Labs"**.

### Labs page ([developers.hevy.com/labs](https://developers.hevy.com/labs))

- "Your app works for 10 Hevy accounts straight away, no review needed. The judges will use it with their own accounts, so test it with friends and build it for a stranger."
- After 2026-12-15: "When it works, apply for your app through the Hevy Labs intake form (https://form.typeform.com/to/CEbSAyiA). You'll need a live link or install the judges can use, a repo and three screenshots. Entries close January 16, 2027." (Before that date the page said: apply for review from your app's page and tick "Include my app in Hevy Labs".)

### Rate limits ([developers.hevy.com/rate-limits](https://developers.hevy.com/))

| Endpoint | Limit | Counted per |
|---|---|---|
| Every request | 1,000 per 5 minutes | IP address |
| POST /v1/workouts | 1,000 per 24 hours | Hevy account |
| POST /v1/routines | 40 per 5 minutes | Hevy account |
| PUT /v1/routines/{id} | 20 per 5 minutes | Hevy account |
| POST /v1/routine_folders | 20 per 5 minutes | Hevy account |
| POST /v1/pinned_notes | 100 per 5 minutes | Hevy account |
| POST workout images / PUT measurement image | 100 per 24 hours (shared) | Hevy account |

- Fixed windows. Over the limit: "HTTP 429 with an empty body and no Retry-After header."
- "If your server calls the API for many people, they all share your server's limit." True PR calls the API from each user's browser, so each user uses their own IP limit.

### CORS (tested 2026-12-19)

- `OPTIONS https://api.hevyapp.com/v1/workouts` with `Origin: http://localhost:5173` returns `access-control-allow-origin: *` and allows the `Authorization` and `api-key` headers. The browser can call the API directly with a bearer token.
- `https://hevy.com/api/token` answers `405` to a CORS preflight: the token exchange must happen on a server (which the docs require anyway).

### Developer Terms (rendered on developers.hevy.com, same bundle)

- §3: keep keys, secrets and tokens "out of client code, public repositories and logs".
- §4: "Hevy Pro is required to create an Integration." Approval is needed before offering an OAuth integration to other users.
- §5: access and display limited to the authorising user. "Workout import into another tracker and continuous sync that mirrors Hevy workouts … are generally less likely to receive Approval."
- §6: no general-purpose proxy; no combining data across users; no AI training; must not present the integration as operated or endorsed by Hevy.
- §7: explain purpose, permissions and recipients before connecting; request only essential permissions. Users disconnect in Hevy under Profile settings, "Apps and AI plugins".
- §8: publish an accessible privacy notice; limit data and retention.
- §9: delete data obtained through the connection when the connection ends.
- §11: may say "for Hevy" as an independent companion; must not use Hevy's logo in the app logo.

## Hevy Labs rules ([hevyapp.com/labs/rules](https://www.hevyapp.com/labs/rules/))

- Opens **16 Dec 2026**. Deadline **23:59 PST (UTC-8) on 16 Jan 2027 = 07:59 UTC = 08:59 CET on 17 Jan 2027**. "Projects will be judged as submitted."
- Eligibility: 18+, valid Hevy account. "Hevy Pro is not required to create an integration during the period of the competition."
- One main award category per project; each project needs its own submission. "The developer portal currently supports one app per developer account."
- How to enter: build an OAuth app via the Developer Portal; test (up to 10 accounts); "apply for any required integration review through the Developer Portal and complete the official Hevy Labs submission form."
- Submission form asks for: project info, integration with Hevy, main category, working link or install instructions, testing instructions, supporting materials, privacy/technical information. "The judges must be able to test your project using their own Hevy accounts." "Never include private API keys, OAuth secrets, access tokens or user credentials in your submission."
- Prizes (base pool €11,000): Best Data Visualization €1,000 (runner-up €500), Best Utility €1,000 (runner-up €500), **Best Niche Solution €1,000**, Funniest Idea €1,000, **Best Insight €1,000**, Best AI & Agents €1,000, Community Choice €1,500, Staff Favorite €2,500. Max 3 awards and €5,000 per project.
- Judging:
  - **Best Niche Solution**: "A clear understanding of the people the project is for. A strong entry should speak that community's language, use the numbers it cares about and feel built by someone who trains that way."
  - **Best Insight**: "Sound reasoning that is honest about what the data can and cannot say. A strong entry should lead to an actionable decision."
  - Best Utility: "Reliability, quick setup and real time saved."
  - Community Choice: most connected Hevy accounts, counted 23:59 PST 19 Jan 2027. Staff Favorite: all completed entries.
- Winners announced 20 Jan 2027. Fair play: no misrepresenting features, no data sharing without authorisation, no AI training on user data.
- Labs landing page ([hevyapp.com/labs](https://www.hevyapp.com/labs/)): "apply through the Hevy Labs intake form on developers.hevy.com/labs, with a live link or install the judges can use, a repo, and three screenshots." "One application per idea, one category per entry."

## Estimated 1RM ([help article](https://help.hevyapp.com/hc/en-us/articles/36954464726167-Understanding-Your-Estimated-One-Rep-Max-1RM-in-Hevy))

Fetched through the Zendesk Help Center API (`/api/v2/help_center/en-us/articles/36954464726167.json`), article `updated_at` 2026-12-10.

- "Estimated 1RM = weight lifted ÷ percentage for that rep count."
- Table: 1→100%, 2→97, 3→94, 4→92, 5→89, 6→86, 7→83, 8→81, 9→78, 10→75, 11→73, 12→71, 13→70, 14→68, 15→67, 16→65, 17→64, 18→63, 19→61, 20→60, 21→59, 22→58, 23→57, 24→56, 25→55, 26→54, 27→53, 28→52, 29→51, 30→50.
- "For anything above 30 reps, Hevy continues to use 50%."
- True PR implements exactly this table (`src/lib/e1rm.ts`), not Epley.

## Hevy roadmap and gyms

- [Community update, October 2026](https://www.hevyapp.com/community-updates/october-26/): "our first step is launching the Gym profile with leaderboards and a feed … opens the door to things like equipment maps and gym reviews by the community, in the future." Also: "Single vs. double weights logging is moving to next year."
- [Gyms feature page](https://www.hevyapp.com/features/gyms/): users can **tag a gym on a workout** (optional), see gym members' workouts and PRs, and compete on workout-count and exercise leaderboards. The gym can be pre-filled "based on your workout location, workout history, or the routine you followed".
- The gym tag is **not exposed** by the public API (no field in `Workout`), and nothing about equipment per gym exists yet. True PR therefore asks the user for gyms and dates.

## Checked again on 2026-12-22

- `https://developers.hevy.com/openapi.json` is byte-identical to the copy in this repo (same SHA-256). Still no gym or location field.
- In the Hevy app, the gym is chosen on the save screen, filled in from location, history or routine, and can be edited on past workouts ([Gyms](https://www.hevyapp.com/features/gyms/), Hevy help centre).
- Whether Hevy's CSV export includes the gym: unknown, not tested.
- Hevy's help centre suggests a custom exercise per gym (for example with the gym's name in brackets) when machines differ. That splits the history; True PR offers to join them.
- Labs form ([typeform](https://form.typeform.com/to/CEbSAyiA)): asks for the app name in the Developer Portal, the public Client ID, one category, a live link, three screenshots, an optional video of up to 2 minutes, and a privacy policy URL if data is processed. It has no field for a repo, although the Labs page asks for one. All questions are in `SUBMISSION.md`.
- [Article by Hevy's community manager](https://dev.to/danellis_hevy/hevy-labs-eu11000-in-prizes-for-projects-built-with-the-hevy-api-25f): test someone else's account, no workouts, a single workout, other units, several pages and declined access; keep the first version read-only if it only explains past workouts; label estimates.
- Developer portal: once an app is approved, its page offers a badge for the site or README.

## Checked again on 2026-12-28

- `openapi.json` and the developer portal bundle are unchanged. The Labs form has the same questions.
- "Apply for review" asks for name, email, a two-sentence description, a demo link, optional terms and privacy URLs, "Include my app in Hevy Labs" and "I am not building a clone of Hevy or a competing product". After applying: "We test every app ourselves, so allow 5–7 days".
- `POST https://hevy.com/api/token` errors, tested with this app's credentials and made-up codes: `400 {"error":"invalid_grant"}` for an unknown code or refresh token, `401 {"error":"invalid_client"}` for a wrong secret. An unknown code gets the same answer with and without `redirect_uri`.
- `hevyapp.com/labs/rules` could not be read again (it now asks for a browser check), so the rules above are those of 2026-12-19.

## Reference projects (read only, not copied)

- [chrisdoc/hevy-mcp](https://github.com/chrisdoc/hevy-mcp): MCP server; uses a personal API key (Hevy Pro) or a hosted OAuth deployment.
- [periodize.fit](https://periodize.fit/): reads the Hevy log and writes next-session targets back into routines; syncs daily.
- [17291856/deload-signal](https://github.com/17291856/deload-signal): Vercel static dashboard + serverless OAuth callback; scopes `read-workout`, `read-routine`, `read-exercise`, `modify-routine` only when the user enables writing; demo data renders without an account.

- [andreuDeveloper/calibra-hevy-labs](https://github.com/andreuDeveloper/calibra-hevy-labs): another Labs entry for the same problem. It splits exercises by machine with `#brand:` tags written into exercise notes, asks for `modify-workout`, and stores data on a server. True PR works by gym, is read-only and has no database.

## Real-data check

The owner's real data was checked read-only on 2026-12-19 (T Bar Row, template `08A2974E`). Results are reported to the owner, not stored in this public repo, because the brief forbids committing user data.

## Differences from the brief

1. `EquipmentCategory` also contains **`none`** (brief listed 8 values without it).
2. `/v1/exercise_templates` and `/v1/pinned_notes` allow **pageSize up to 100**; only workout-like lists are capped at 10.
3. The rules say "Hevy Pro is not required to create an integration during the period of the competition", while Developer Terms §4 say "Hevy Pro is required to create an Integration". The rules are the more specific text for the competition; the owner should confirm in the portal.
4. The rules say "The developer portal currently supports one app per developer account"; the apps page says "You can have up to 10 apps."
5. The OAuth authorize URL takes **no `scope` parameter**: scopes are chosen in the portal when the app is created, so "narrowest scopes" is a portal setting (see `docs/api-notes.md`).
6. The brief's "28 → 10 kg on 8 Sep 2026": the real T-bar history has no sessions for several weeks around that date, so the exact switch day cannot be confirmed from that exercise; the drop itself is confirmed (details in the owner report, not in the repo).
7. Hevy's app does let users tag a gym on a workout (feature page), but the API does not expose it.
