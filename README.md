<img src="public/icon.svg" width="88" height="88" alt="">

# True PR

**Your PR was set on a different machine.** True PR keeps your [Hevy](https://hevy.com) records per gym, and tells you which ones you can beat today.

[![CI](https://github.com/regueiroangel/true-pr/actions/workflows/ci.yml/badge.svg)](https://github.com/regueiroangel/true-pr/actions/workflows/ci.yml)

![A T-bar row drawn as a disc: 32.5 kg at the old gym, 12.5 kg at the new one](docs/screenshots/0-welcome.png)

You row 32.5 kg at your gym. You move, sit down at a T-bar that loads differently, and stop at 12.5 kg. You are not weaker, but Hevy compares every set of an exercise wherever you lifted it, so your record is now a number this machine will never let you beat.

True PR splits your history by gym, with one question and one button.

Live at **[truepr.regueiroangel.tech](https://truepr.regueiroangel.tech)**. [Watch the demo](docs/video/true-pr-demo.mp4) (90 seconds, captions, no sound).

## Test it in two minutes

No Hevy account needed: the sample data is synthetic and runs through the same code as a real account.

```sh
npm install && npm run dev    # Node 22 or later, http://localhost:5173
```

1. Press **Try with sample data**. True PR has found the day this person changed gyms, and says why it thinks so.
2. Press **Split my history**. **Records** opens with the gym index: 100 kg at the old gym feel like about 48 kg at the new one. Machines now have a record per gym, with the one to beat now marked. The bench press keeps one, because a barbell weighs the same everywhere.
3. Open **T Bar Row** and scroll to *The same effort at each gym*. Press **Show all my history as if at New gym**: what looked like a fall was progress.
4. Open **Compare**: the difference index of the two gyms, machine by machine.
5. Open **Next**: for the next workout, the sets that would be a record at this gym.
6. Press **Share** on any exercise.

## What it does

| | |
|---|---|
| ![The question](docs/screenshots/4-question.png) | **Finds the move by itself.** Several machine exercises jump on the same days and stay there, while your free weights do not. It shows that evidence and asks. Moves up count too. |
| ![Records](docs/screenshots/1-records.png) | **Keeps machines and free weights apart.** A machine has one record per gym, a barbell one for all of them. The gym index at the top says how far apart the numbers of your gyms are. |
| ![Next](docs/screenshots/5-next.png) | **Tells you what to beat.** The sets that would be a record at the gym you are in, using weights that machine has. It says what counts as a record, not what you should lift. |
| ![Exercise](docs/screenshots/2-exercise.png) | **Draws each exercise as a record.** One colour per gym, one groove per session, as large as your best weight there. Touch a groove to see its sets. The same numbers are in a table below. |
| ![Compare](docs/screenshots/3-compare.png) | **Measures how far apart two gyms are.** The difference index: 100 kg at one take the same effort as 48 kg at the other. One per machine, each with its 95% interval, from your own sessions and with your progress taken out. Your free weights are the check. |

<p>
<img src="docs/screenshots/phone-records.png" width="19%" alt="Records on a phone">
<img src="docs/screenshots/phone-next.png" width="19%" alt="Next on a phone">
<img src="docs/screenshots/phone-exercise.png" width="19%" alt="One exercise on a phone">
<img src="docs/screenshots/phone-gyms.png" width="19%" alt="Gyms on a phone">
<img src="docs/screenshots/phone-share.png" width="19%" alt="The picture to share">
</p>

Also: pictures to share with gym names hidden if you want, a last-workout summary with the records you set there, joining an exercise you copied for another gym, kilograms or pounds, and opening without a connection once you have visited it.

### After the first day, nothing to fill in

Keep logging in Hevy. New workouts arrive when you open True PR, at the gym where you train now. For the exceptions, the first of these that answers wins, and the app shows which one it was:

1. your choice for that workout;
2. a hashtag in the Hevy title or description, such as `#hotelgym`;
3. a routine you always do at one gym;
4. the date.

Hevy lets you tag a gym on a workout, but its API does not return it. If it ever does, this list gets shorter.

## What the numbers mean

- **Records**: best weight, best estimated 1RM and best set volume, each with its set and date. Warm-ups are left out unless you include them.
- **Estimated 1RM**: [Hevy's published table](https://help.hevyapp.com/hc/en-us/articles/36954464726167-Understanding-Your-Estimated-One-Rep-Max-1RM-in-Hevy), so it matches what you see in Hevy.
- **Machine or free weight**: Hevy's equipment type decides, then the exercise title. In doubt, it is a machine.
- **Difference index**: a statistical model of all your sessions separates what the machine changed from what you changed. In simulated histories where the truth is known, its typical error is 1 to 4%, and up to 9% for an irregular lifter after three months off. [Formulas and tests](docs/difference-index.md).
- **Move detection**: a joint Bayesian change-point model finds gym changes, returns, short visits and rough dates from your machine sessions while checking free weights, so beginner ramps, layoffs, regional injuries and programme changes stay quiet. [Model and tests](docs/gym-moves.md).
- **Left out**: assisted exercises, where more weight makes it easier, and exercises without weight.

The reasons behind these choices are in [docs/decisions.md](docs/decisions.md).

## Privacy

True PR asks Hevy for two permissions, **read workouts** and **read exercises**, and never writes to your account. Workouts and settings stay in your browser: there is no database, no analytics and no tracking. The server only exchanges the sign-in code with Hevy; the refresh token lives in an HttpOnly cookie. "Disconnect and delete my data" removes everything, and so does revoking access in Hevy, except the gyms and dates you typed.

## How it is built

A static React and TypeScript app, and a small Cloudflare Worker for the sign-in. React and `idb-keyval` are the only libraries that reach the browser.

| Folder | What is there |
|---|---|
| `src/lib` | All the logic, as plain functions without React: records, move detection, comparison, targets, sync |
| `src/views` | The pages |
| `server` | OAuth handlers, shared by the Worker and the development server |
| `tests` | Unit tests, some over a hundred made-up histories; `tests/e2e` has the browser tests and a pretend Hevy |

```sh
npm test            # unit tests
npm run test:e2e    # the built app in Chromium, Firefox and WebKit, desktop and phone (once: npx playwright install)
```

The browser tests cover first import with a failing page, declined and revoked access, an empty account, a single workout, three gyms in pounds, working without a connection, and automatic accessibility checks on every page. CI runs everything on each push. No real account data is in this repository.

### Connect your own Hevy app

1. Create an app at [developers.hevy.com/apps](https://developers.hevy.com/apps) with the scopes `read-workout` and `read-exercise`, and the redirect URI `http://localhost:5173/api/auth/callback`.
2. `cp .env.example .env` and fill in the Client ID and secret. They stay on the server side.
3. `npm run dev`, then **Connect with Hevy**.

To publish it, see [docs/deploy.md](docs/deploy.md). More: [every Hevy endpoint used](docs/api-notes.md), [what the Hevy docs say, with sources](docs/facts.md), [visual identity](docs/brand.md).

---

Built for Hevy Labs 2026. True PR is an independent companion app: it is not made, endorsed or operated by Hevy. [MIT licence](LICENSE).
