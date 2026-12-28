<img src="public/icon.svg" width="96" height="96" alt="True PR logo">

# True PR

**Personal records per gym and per machine, for Hevy users.**

Hevy compares every set of an exercise, wherever you lifted it. Change gyms and a 28 kg T-bar row becomes 10 kg on a machine that loads differently, and your "PR" is now a number you can never beat on the equipment you have. The Hevy API has no gym or machine field, so True PR works it out:

- **One question.** True PR finds the day several lifts dropped together and asks if you moved. Two names and one button split your whole history.
- **Then just train.** Keep logging in Hevy. New workouts arrive when you open True PR or come back to it, already in the right gym, with the records you set there.
- **Records per gym.** Best weight, best estimated 1RM and best set volume for each exercise at each gym, with the set and date behind each number.
- **Machines.** Name the machine you use for an exercise at a gym and, if you want, how it loads (a 2:1 cable is 0.5). True PR then shows *effective load*, clearly marked as your estimate. Logged weights are never changed.
- **Joined copies.** If you made a custom copy of an exercise for another gym, True PR suggests joining both histories.
- **Compare two gyms.** Side by side, with an honest verdict: not comparable unless both machines are described.

### How a workout gets its gym

The first of these that answers wins, and the Where page shows which one it was:

1. Your choice for that workout.
2. A gym hashtag in the Hevy title or description, such as `#hotelgym`. Capitals, accents and hyphens do not matter.
3. Its routine, if you said it is always done at one gym.
4. Its date.

Hevy lets you tag a gym on a workout, but its API does not return it (checked on 2026-12-22).

True PR is an independent companion app. It is not made, endorsed or operated by Hevy.

Live at https://truepr.regueiroangel.tech (not published yet).

![Welcome](docs/screenshots/0-welcome.png)
![Records by gym](docs/screenshots/1-records.png)
![One exercise at two gyms](docs/screenshots/2-exercise.png)
![Comparing two gyms](docs/screenshots/3-compare.png)

[Demo video](docs/video/true-pr-demo.mp4) (65 seconds, captions, no sound).

*Screenshots and video use the built-in sample data. Built for Hevy Labs 2026.*

## How it works

- Static single-page app (Vite, React, TypeScript) plus a small Cloudflare Worker for the OAuth token exchange (`server/`).
- Sign in with Hevy (OAuth). Permissions: **read workouts** and **read exercises**. True PR never writes to your Hevy account.
- Your workouts are cached in your browser (IndexedDB); gyms, machines and dates in localStorage. No database, no analytics, no tracking. "Disconnect and delete my data" in Settings wipes everything.
- The refresh token lives in an HttpOnly cookie; the server stores nothing and logs no tokens.
- Estimated 1RM uses [Hevy's published rep-to-percentage table](https://help.hevyapp.com/hc/en-us/articles/36954464726167-Understanding-Your-Estimated-One-Rep-Max-1RM-in-Hevy) (e1RM = weight ÷ %, 50% above 30 reps), so numbers match Hevy's.

## Run locally

Requires Node 22+.

```sh
npm install
cp .env.example .env   # then fill it in (see below)
npm run dev            # http://localhost:5173
```

Without any configuration, use **Try with sample data** (synthetic, no account).

### OAuth app

1. Create an app at [developers.hevy.com/apps](https://developers.hevy.com/apps).
2. Scopes: `read-workout` and `read-exercise`. Nothing else.
3. Redirect URIs: `http://localhost:5173/api/auth/callback` (and later `https://<your-domain>/api/auth/callback`).
4. Put the values in `.env`:

| Variable | Where it is used |
|---|---|
| `HEVY_CLIENT_ID` | server only |
| `HEVY_CLIENT_SECRET` | server only, never sent to the browser |
| `HEVY_REDIRECT_URI` | server only; must match a registered redirect URI exactly |
| `HEVY_API_KEY` | optional, local dev only: adds a "Use local API key" button; the Vite dev server adds the key to requests, the browser never sees it |

The app works for up to 10 Hevy accounts before Hevy reviews it.

## Publish

Cloudflare Workers, configured in `wrangler.jsonc`. See [`DEPLOY.md`](DEPLOY.md).

## Test

```sh
npm test          # unit tests (vitest): e1RM table, effective load, gym assignment, setup, records, duplicates, pagination, OAuth function
npm run build     # type-check + production build into dist/
npm run smoke     # checks the published site from outside, without signing in
```

Fixtures are synthetic (`tests/fixtures/synthetic.ts`); no real account data is in the repo.

## Docs

- [`docs/facts.md`](docs/facts.md): what the Hevy docs, rules and API say, with URLs and dates.
- [`docs/api-notes.md`](docs/api-notes.md): every endpoint True PR calls, with request and response shapes.
- [`docs/hevy-openapi.json`](docs/hevy-openapi.json): the API spec as fetched on 2026-12-19.
- [`docs/brand.md`](docs/brand.md): logo, colour, type and how to read a disc.
- [`DECISIONS.md`](DECISIONS.md): product and technical decisions.

## Licence

MIT. See [LICENSE](LICENSE).
