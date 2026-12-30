# Detecting gym changes

**True PR finds when your machines changed — without mistaking a beginner ramp, a deload, a layoff, a regional injury or a programme change for a new gym.**

Code: [`src/lib/moves.ts`](../src/lib/moves.ts) (model and segmentation) and [`src/lib/insights.ts`](../src/lib/insights.ts) (suggestions and split logbook). Tests: [`tests/moves.test.ts`](../tests/moves.test.ts) and [`tests/insights.test.ts`](../tests/insights.test.ts).

## The problem

Checking whether individual lifts jump by a fixed percentage (like 35%) fails in both directions:

- **Missed moves:** moderate shifts (15–30% across several machines) are invisible, and a single exploratory guess on day one at a new gym breaks adjacent-session comparisons.
- **False moves:** fast beginner gains, returning from a layoff, a shoulder/leg injury and recovery, or exercises not repeated until weeks after a move (delayed-observation echoes) all create spurious cuts.

## The model

For exercise *j*, session *i* on day *t*, with best estimated 1RM *E*:

```text
ln E_i = level_j + strength_j(t_i) + machine_j(gym) + noise
```

1. **Propose cuts inside each assigned gym:** dynamic programming over all machine exercises at once. Each exercise tracks up to three hypotheses (real level, off day, odd session), so an exploratory first session on a new machine costs once and never locks the level. Cuts carry a hazard prior of one move every 600 days (making a cut cheaper across a long gap).
2. **Join stretches that look alike:** neighbouring stretches are compared by fitting linear trend + random walk + gym offset with Student's *t* tails (all sessions simultaneously, as in [`docs/difference-index.md`](difference-index.md)). A hierarchical Bayesian test separates two gyms from:
   - a shared body/strength shift (heavy-tailed, wider during the first weeks for fast learners),
   - a regional injury (push, pull or legs, both drop and recovery),
   - rep-range / programme changes, and
   - a single replaced machine.
   Free weights only follow the body and injury terms, so they anchor strength and never vote for a move. Uniformly lighter or heavier gyms (such as lb vs kg stacks) have their own term alongside heterogeneous machine shifts.
3. **Pin the day:** each surviving cut is scored across ±8 workouts to find the best boundary and its 90% credible window.
4. **Short visits and recent moves:** inside each settled stretch, True PR scans for short stays elsewhere (up to 6 workouts within 21 days) and 1–2 recent workouts at a new gym at the end of history.
5. **Recognise returns and rough dates:** after adjacent cuts settle, a joint multi-gym fit across everything in between checks whether non-adjacent stretches match (A → B → A) and whether a rough user-typed date spilled a few workouts across the boundary into a neighbouring gym.
6. **Alternating gyms:** if too many sessions still land far from the fit (or switches happen every few workouts), True PR marks the history as mixed and suggests hashtags or routines instead of dates.

## Setup-aware questions

Because the detector runs inside each gym stream the user already assigned (via hand choices, hashtags, routines or date ranges), explained moves stay silent. Open findings are prioritised as:

1. **Recent move:** the last 1–2 workouts look like another gym.
2. **Rough date:** a few workouts on one side of a date range look like the neighbouring gym, offered as a one-tap boundary fix.
3. **Move:** an unexplained gym change, with a split logbook of real sets around the cut so the user can see machines jump while free weights hold and nudge the exact day.
4. **Short visit:** a brief stay at another gym, offered as a per-workout override.

Dismissing a suggestion suppresses anything of the same kind within its credible window or within 7 days (dismissing a short visit or a recent check never hides a full move later).

## Known limits

- **Uniform shifts without free weights:** if every machine shifts by the exact same factor and the history has no free-weight exercises at all, the model cannot separate a unit/stack change from a whole-body shift, so it stays silent.
- **Single-region histories without free weights:** if every machine logged belongs to one muscle region (e.g. pull only) and no free weights from that region are logged, a move looks the same as a regional injury.
- **Alternating gyms:** switching gyms every workout or two cannot be represented by date ranges; True PR flags that stream as mixed and points to `#gymname` hashtags or routines.
