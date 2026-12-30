<img src="public/icon.svg" width="88" height="88" alt="">

# True PR

**Your PR was set on a different machine.** True PR keeps your [Hevy](https://hevy.com) records per gym, and tells you which ones you can beat today.

[![CI](https://github.com/regueiroangel/true-pr/actions/workflows/ci.yml/badge.svg)](https://github.com/regueiroangel/true-pr/actions/workflows/ci.yml)

![A T-bar row drawn as a disc: 32.5 kg at the old gym, 12.5 kg at the new one](docs/screenshots/0-welcome.png)

You row 32.5 kg at your gym. You move, sit down at a T-bar that loads differently, and stop at 12.5 kg. You are not weaker, but Hevy compares every set of an exercise wherever you lifted it, so your record is now a number this machine will never let you beat.

True PR splits your history by gym, with one question and one button. It does that with your workouts alone. With everyone's, the same model could tell you what to load on your first day at a new gym, and draw your whole year as one line: see [what Hevy could do with this](#what-hevy-could-do-with-this).

Live at **[truepr.regueiroangel.tech](https://truepr.regueiroangel.tech)**. [Watch the demo](docs/video/true-pr-demo.mp4) (90 seconds, captions, no sound).

## Test it in two minutes

Open [truepr.regueiroangel.tech](https://truepr.regueiroangel.tech). No Hevy account needed: the sample data is synthetic and runs through the same code as a real account.

1. Press **Try with sample data**. True PR asks *Did you change gyms around 10 Sep 2026?* and says why: four machine exercises fell by 42% to 71%, and the bench press held. Each gym is a field of its own colour, oldest first, with its name on it. The workouts on both sides of the move are under *Is 10 Sep right?*
2. Press **Split my history**. **Records** opens with the gym index: 100 kg at the old gym feel like about 48 kg at the new one. Machines now have a record per gym, with the one to beat now marked. The bench press keeps one, because a barbell weighs the same everywhere.
3. Open **T Bar Row** and scroll to *The same effort at each gym*. Press **Show all my history as if at New gym**, then look at the chart above it. What looked like a fall was progress: the best estimated 1RM goes from 14.9 to 17.1 kg.
4. Open **Compare**: the gym index of the two gyms, and the difference index of each machine under it.
5. Open **Next**: for the next workout, the sets that would be a record at this gym.
6. Press **Share** on any exercise.

To run it on your computer instead:

```sh
npm install && npm run dev    # Node 22 or later, http://localhost:5173
```

## What it does

| | |
|---|---|
| ![Did you change gyms around 10 Sep 2026? The old gym is a blue field and the new one a red field, each with its name](docs/screenshots/4-question.png) | **Finds the moves by itself.** Several machine exercises jump on the same days and stay there, while your free weights do not. It shows that evidence and asks, on your own history: one field per gym, to write its name on. Wrong day? Tap your first workout at the new gym. It finds more than one move, up as well as down, and notices when you went back to an earlier gym. |
| ![Records](docs/screenshots/1-records.png) | **Keeps machines and free weights apart.** A machine has one record per gym, a barbell one for all of them. The gym index at the top says how far apart the numbers of your gyms are. |
| ![Next](docs/screenshots/5-next.png) | **Tells you what to beat.** The sets that would be a record at the gym you are in, using weights that machine has. It says what counts as a record, not what you should lift. |
| ![Exercise](docs/screenshots/2-exercise.png) | **Draws each exercise as a record.** One colour per gym, one groove per session, as large as your best weight there. Touch a groove to see its session. The same numbers are in a table below. |
| ![The same effort at each gym: 32.5 kg at the old gym is about 10.6 kg at the new one](docs/screenshots/6-scale.png) | **Translates between your gyms.** 32.5 kg on the old T-bar is about 10.6 kg on the new one. One button shows all your history as if at the gym where you train now, so a move stops looking like a fall. |
| ![Compare](docs/screenshots/3-compare.png) | **Measures how far apart two gyms are.** The difference index: 100 kg at one take the same effort as 48 kg at the other. One per machine, each with its 95% interval, from your own sessions and with your progress taken out. Your free weights are the check. An index needs two sessions at each gym. |

<p>
<img src="docs/screenshots/phone-records.png" width="19%" alt="Records on a phone">
<img src="docs/screenshots/phone-next.png" width="19%" alt="Next on a phone">
<img src="docs/screenshots/phone-exercise.png" width="19%" alt="One exercise on a phone">
<img src="docs/screenshots/phone-gyms.png" width="19%" alt="Gyms on a phone">
<img src="docs/screenshots/phone-share.png" width="19%" alt="The picture to share">
</p>

Also: pictures to share with gym names hidden if you want, a last-workout summary with the records you set there, joining an exercise you copied for another gym, a colour for each gym, kilograms or pounds, a file to take your setup to another browser, and opening without a connection once you have visited it.

### After the first day, nothing to fill in

Keep logging in Hevy. New workouts arrive when you open True PR, at the gym where you train now. If your machines change again, it asks whether that was a new gym, a visit, or a date a few days off. To place a workout, the first of these that answers wins, and the app shows which one it was:

1. your choice for that workout;
2. a hashtag in the Hevy title or description, such as `#hotelgym`;
3. a routine you always do at one gym;
4. the date.

Hevy lets you tag a gym on a workout, but its API does not return it. If it ever does, this list gets shorter.

## What Hevy could do with this

True PR learns from one person, so it can compare two gyms only after you have trained at both. Add a gym you have never been to, choose it in **Next**, and all it can say about a machine is *First time at Hotel gym. Whatever you lift is the mark to beat.*

Hevy has what is missing: many lifters, who [tag the gym on their workouts](https://www.hevyapp.com/features/gyms/), and a profile for each gym. The model stays the same, with more people in it. *E* is the estimated 1RM of a session:

```text
One lifter      ln E = strength(t)         + machine(gym) + noise
Many lifters    ln E = strength(lifter, t) + machine(gym) + fit(lifter, machine) + noise
```

`machine(gym)` is the same for everyone who uses that machine. So **somebody else's move can measure a machine you have never touched.**

### The right weight on day one

You move, or spend a week near a hotel gym. You pick the gym before your first set, and the T-bar already has a number: your 32.5 kg are about 10 kg here. No guessing pins, no first week lost to finding your weights. The number can come from:

1. **Lifters who trained at both gyms.** Each of them repeats the experiment that True PR runs on you.
2. **A chain of gyms.** Some moved from A to B and others from B to C, so A compares with C even if nobody trained at both. True PR already does this [within one history](docs/difference-index.md#through-a-third-gym), and marks a less certain result as rough.
3. **Free weights.** A barbell weighs the same everywhere, so it links gyms that share no lifters: what do people with your bench press load on this chest press? This is rougher, because it assumes that the lifters of both gyms are alike.
4. **The same machine elsewhere.** Hevy has mentioned [equipment maps](https://www.hevyapp.com/community-updates/october-26/) as a future possibility. With them, two gyms with the same model could start from the same number.

It translates a weight you already lift. It is not a training plan.

### Your real progress, all year

The same numbers put every workout on one scale. Today, a year with a move and a trip is a chart with two falls that never happened and a PR you cannot reach. It could be one line, this year and the next, that answers "am I stronger than in January?".

True PR draws that line for one exercise, between gyms where you have enough sessions. With many lifters, a single workout at a hotel gym would count too. And if a gym replaces its leg press, everyone's numbers there jump in the same week: that is the machine, not you. One history [cannot always tell](docs/difference-index.md#what-it-cannot-know).

### What is shown, and what is not

- **Shown here:** an ordinary Hevy log is enough to tell the machine from the person, with a typical error of 1 to 4% in most simulated histories. That is the hard part, and True PR is the proof of it with one user.
- **Not built, and not tested:** the version with many lifters. True PR has no database, and Hevy's [Developer Terms](docs/facts.md#developer-terms-rendered-on-developershevycom-same-bundle) (§6) do not let an outside app combine data across users. Hevy already holds that data. This is a proposal, not something Hevy has announced.
- **What more data does not fix:** `fit(lifter, machine)`. Your build and your technique change how a machine suits you, so a first weight needs a range, and your own sessions should replace it as they arrive. A gym with too few lifters should show no number, also so that none of them can be recognised in it.

## What the numbers mean

- **Records**: best weight, best estimated 1RM and best set volume, each with its set and date. Warm-ups are left out unless you include them.
- **Estimated 1RM**: [Hevy's published table](https://help.hevyapp.com/hc/en-us/articles/36954464726167-Understanding-Your-Estimated-One-Rep-Max-1RM-in-Hevy), so it matches what you see in Hevy.
- **Machine or free weight**: Hevy's equipment type decides, then the exercise title. In doubt, it is a machine.
- **Difference index**: a statistical model of all your sessions separates what the machine changed from what you changed. In simulated histories where the truth is known, its typical error is 1 to 4%, and up to 9% for an irregular lifter after three months off. Two gyms with another in between can be linked through it, and a less certain index is marked as rough. [Formulas and tests](docs/difference-index.md).
- **Move detection**: a joint Bayesian change-point model finds gym changes, returns, short visits and rough dates from your machine sessions while checking free weights, so beginner ramps, layoffs, regional injuries and programme changes stay quiet. It only asks: nothing changes until you answer. If you switch gyms every workout or two, it suggests hashtags or routines instead of dates. [Model and tests](docs/gym-moves.md).
- **Left out**: assisted exercises, where more weight makes it easier, and exercises without weight.

The reasons behind these choices are in [docs/decisions.md](docs/decisions.md).

## Privacy

True PR asks Hevy for two permissions, **read workouts** and **read exercises**, and never writes to your account. Workouts and settings stay in your browser: there is no database, no analytics and no tracking. The server only exchanges the sign-in code with Hevy; the refresh token lives in an HttpOnly cookie. "Disconnect and delete my data" removes everything, and so does revoking access in Hevy, except the gyms, machines and dates you typed.

## How it is built

A static React and TypeScript app, and a small Cloudflare Worker for the sign-in. React and `idb-keyval` are the only libraries that reach the browser.

| Folder | What is there |
|---|---|
| `src/lib` | All the logic, as plain functions without React: records, move detection, difference index, targets, sync |
| `src/views` | The pages |
| `server` | OAuth handlers, shared by the Worker and the development server |
| `tests` | Unit tests, some over hundreds of made-up histories; `tests/e2e` has the browser tests and a pretend Hevy |

```sh
npm test            # unit tests
npm run test:e2e    # the built app in Chromium, Firefox and WebKit, desktop and phone (once: npx playwright install)
```

The browser tests cover first import with a failing page, declined and revoked access, an empty account, a single workout, two moves at once, a return to an earlier gym, each question about a move on a small phone, three gyms in pounds, working without a connection, and automatic accessibility checks on every page. CI runs everything on each push to `main` and each pull request. No real account data is in this repository.

### Connect your own Hevy app

1. Create an app at [developers.hevy.com/apps](https://developers.hevy.com/apps) with the scopes `read-workout` and `read-exercise`, and the redirect URI `http://localhost:5173/api/auth/callback`.
2. `cp .env.example .env` and fill in the Client ID and secret. They stay on the server side.
3. `npm run dev`, then **Connect with Hevy**.

To publish it, see [docs/deploy.md](docs/deploy.md). More: [every Hevy endpoint used](docs/api-notes.md), [what the Hevy docs say, with sources](docs/facts.md), [visual identity](docs/brand.md).

---

Built for Hevy Labs 2026. True PR is an independent companion app: it is not made, endorsed or operated by Hevy. [MIT licence](LICENSE).
