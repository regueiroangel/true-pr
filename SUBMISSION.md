# Hevy Labs submission: answers to paste into the form

Form: https://form.typeform.com/to/CEbSAyiA (questions read on 2026-12-22, in this order). It closes on 16 January 2027, 23:59 PST. "Entries are judged as submitted, so only send it when it's finished."

**OWNER** marks what only the owner can fill in. Never paste the client secret, an API key or a token.

| Question | Answer |
|---|---|
| Full name, email, Hevy username, country | OWNER |
| Are you 18 or older? | OWNER |
| Entering as a team? | No (OWNER to confirm) |
| Discord username (optional) | OWNER |

**What's your project called?**

True PR

**One-line pitch** (100 characters max; this one has 74)

Fair PRs when you change gyms: your Hevy records, per gym and per machine.

**What does your project do, and who is it for?**

True PR is for Hevy users who have changed gyms or train at more than one. Hevy compares every set of an exercise, wherever it was lifted, so a machine that loads differently can leave you with a record you can never beat again.

True PR finds the day your numbers fell and asks if you moved. Type two names, press one button, and your whole history is split. From then on you keep logging in Hevy as always. New workouts arrive when you open True PR, already in the right gym, with the records you set there, including the ones a single record for all gyms would hide. For a one-day visit, write a hashtag like #hotelgym in the Hevy workout. A routine you always do at one gym can be tied to it too.

Every exercise is drawn as a record disc: one colour per gym, one groove per session, as large as your best weight there. If you made a copy of an exercise for another gym, True PR joins both histories. If you say how a machine loads (a 2:1 cable is 0.5), it compares gyms by effective load, always marked as your estimate. When two numbers cannot be compared, it says so.

**How does your project use the Hevy API?**

Read only, through OAuth, with two scopes: `read-workout` and `read-exercise`. It writes nothing to Hevy.

- `GET /v1/workouts` and `/v1/workouts/count`: the first import, to compute records from your sets.
- `GET /v1/workouts/events`: only what changed since the last visit, each time you open True PR.
- `GET /v1/exercise_templates`: exercise names and equipment, and which exercises are custom copies.

From each workout it uses the date, the routine id and any hashtag in the title or description to know the gym, because the API has no gym field. Workouts are cached only in the user's browser. There is no database.

**App name in the Developer Portal**

OWNER: copy it exactly from https://developers.hevy.com/apps

**Public Client ID**

OWNER: copy the Client ID from the same page. Only the ID, never the secret.

**New project, or did it exist before Hevy Labs?**

New project

**What did you build it with?**

Claude

**Category** (recommended)

Data visualization: makes your Hevy history tell a story

Why: the disc is what sets True PR apart, and it carries real data (gyms, sessions, best weights). "Utility" is the alternative. Every entry also runs for Community choice and Staff favorite.

**Hevy user data is not used to train AI models.**

Yes. True PR has no AI features and sends workouts nowhere.

**Where can the judges try your project?**

https://truepr.regueiroangel.tech

**Screenshots** (sample data)

1. `docs/screenshots/1-records.png`
2. `docs/screenshots/2-exercise.png`
3. `docs/screenshots/3-compare.png`

**Demo video** (optional, 2 minutes max)

`docs/video/true-pr-demo.mp4` (65 seconds, captions, no sound). OWNER: upload it to YouTube as unlisted and paste the link.

**Does your project store or process user data?**

Yes

**Privacy policy URL**

https://truepr.regueiroangel.tech/#/privacy

**Confirmations** (OWNER reads and ticks)

- I agree to the Hevy Labs rules and Hevy API Developer Terms.
- I own this project or have rights to all third-party code and assets in it. (Code: MIT. Libraries: React, idb-keyval. Typeface: Archivo, SIL Open Font License. Logo and drawings made for True PR.)
- My project is finished and will be judged as submitted.
- Optional: Hevy can showcase my project on its channels.

**Social handles, how did you hear about Hevy Labs?**

OWNER

---

## App review in the Developer Portal

Separate from the form: "Apply for review" on the app's page at https://developers.hevy.com/apps. Hevy allows 5–7 days and answers from developers@hevyapp.com. Publish first, because they test the app.

| Field | Answer |
|---|---|
| Your name, your email | OWNER |
| Describe your application in two short sentences | True PR keeps your personal records per gym and per machine, so a change of gym no longer leaves you with a PR you cannot beat. It only reads your workouts and exercises, and keeps them in your browser. |
| Link to something that demonstrates your project | https://truepr.regueiroangel.tech |
| Terms of Service URL (optional) | leave empty |
| Privacy Policy URL (optional) | https://truepr.regueiroangel.tech/#/privacy |
| Include my app in Hevy Labs | tick |
| I am not building a clone of Hevy or a competing product | OWNER reads and ticks |

---

## Not in the form, but useful

**Repo.** The Labs page asks for one; the form has no field for it. The app links to https://github.com/regueiroangel/true-pr in its footer. It is public (checked on 2026-12-28).

**How to test it, for the app review.** Press "Connect with Hevy" and allow access, or "Try with sample data" without an account. Answer the question at the top of Records. Open any exercise. Log a workout in Hevy, come back to the tab, and it is there.

**How it would work inside Hevy.** Hevy already asks where you trained and shows the gym on the workout. The missing step is to use it: when a set beats your best at that gym, call it a record there, and keep the all-time one next to it. Nothing new to fill in. If the API exposed the gym on `Workout`, True PR would read it and the setup would disappear.
