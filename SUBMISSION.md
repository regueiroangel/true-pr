# Hevy Labs submission: answers to paste into the form

Form: https://form.typeform.com/to/CEbSAyiA. Personal fields (name, email, Hevy username, country, team) are for the owner to fill in.

**Project name**
True PR

**One-line pitch** (100 characters max)
Personal records per gym and per machine, so a new gym doesn't break your PRs.

**What does your project do, and who is it for?**
True PR is for Hevy users who train at more than one gym or have changed gyms. Hevy compares every set of an exercise, wherever it was lifted, so a different machine can turn your record into a number you can never beat. True PR lets you say which gym you trained at and when, keeps best weight, estimated 1RM and set volume per gym, and compares two gyms honestly. If you describe how a machine loads, it shows an effective load, clearly marked as your estimate.

**How does your project use the Hevy API?**
Read only. OAuth scopes `read-workout` and `read-exercise`. It reads workouts (full import, then changes through `/v1/workouts/events`) and exercise templates for equipment labels. It writes nothing. Workouts are cached only in the user's browser; there is no database.

**New or existing project**
New project.

**Built with**
Claude.

**Category** (recommended, owner to confirm)
Utility.

**Live link**
https://truepr.regueiroangel.tech

**Testing instructions**
1. Open the link and press "Connect with Hevy" (or "Try with sample data" without an account).
2. Under "Set up True PR", add a gym and say until when you trained there; add the second one from the next day. With sample data, "Fill in the sample gyms" does this step for you.
3. Open an exercise to see separate records per gym, then "Compare".

**Screenshots**
`docs/screenshots/1-records.png`, `2-exercise.png`, `3-compare.png` (sample data).

**Does your project store or process user data?**
Yes (in the user's own browser).

**Privacy policy URL**
https://truepr.regueiroangel.tech/#/privacy
