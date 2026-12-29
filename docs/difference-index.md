# The difference index

**An index of 48 means: 100 kg at gym A take the same effort as 48 kg at gym B.** Each machine exercise has its own, with a 95% interval, and the gym has one for a typical machine. It comes from the user's own sessions; no list of machines or pulley ratios is needed.

Code: [`src/lib/machine.ts`](../src/lib/machine.ts) (one exercise) and [`src/lib/difference.ts`](../src/lib/difference.ts) (the whole gym). Tests: [`tests/difference.test.ts`](../tests/difference.test.ts).

## The problem

Dividing the best at one gym by the best at the other mixes two things: the machines, and the person getting stronger or weaker in between. The index has to separate them.

## One exercise

Session *i* is on day *t*, at gym *g*, and its best set gives an estimated 1RM *E* (Hevy's table).

```text
ln E_i = s(t_i) + m(g_i) + e_i

s(t) = b·t + W(t)      strength: a trend b, plus a random walk W with variance q per day
m(g)                   the machine at gym g
e_i                    the noise of a day, with variance v and Student's t tails (5 degrees of freedom)

index(A to B) = 100 · exp( m(B) − m(A) )
```

- **Logarithms** turn "this machine reads 48% of that one" into a difference, so A to B is exactly the inverse of B to A, and A to B times B to C is A to C. All gyms are fitted at once.
- **The random walk** lets strength go up, stall and fall without choosing a shape for it. Two sessions three days apart say a lot about the machines; two sessions three months apart say little, and the interval grows by itself. There is no cut-off date.
- **Every move counts.** Going back and forth between two gyms gives the most precise index, because each crossing repeats the experiment.
- **The heavy tails** give a deload or a bad day little weight.

Estimation is restricted maximum likelihood, by generalised least squares. The random walk is integrated out through its tridiagonal precision matrix, so the time grows with the number of sessions, not with its cube. *q/v* is not known: the result is averaged over nine values from 0.004 to 0.4 per day, each weighted by its likelihood, and the interval includes that uncertainty. Intervals use Student's t quantiles, and the information of each session is reduced by 6/8, the value for t errors with 5 degrees of freedom.

Two mild assumptions fill the gap when there are few sessions: progress of 0 ± 0.15% a day, and 3% of noise from session to session, about one repetition, worth as much as four sessions.

An index needs two sessions at each gym. If its standard error is above 15%, True PR shows none and says why.

### Through a third gym

All gyms of an exercise are fitted together, so A to B times B to C is exactly A to C. Someone who moved from A to B and later to C can therefore compare A with C without ever going straight from one to the other. That index is less certain, so when two or more sessions at a gym in between link the two, True PR shows it up to a standard error of 20%, marked as rough and with the name of that gym. Rough indexes are never used for the typical machine, the gym index on Records or to convert weights.

In simulated histories of irregular lifters (six sessions at the gym in between, four months from A to C), the truth was inside the 95% interval of a rough index in 93 to 96% of cases, with a typical error of 12 to 13%. Without a gym in between it fell to 84% in the worst case, so then nothing is shown.

## The whole gym

The typical machine is a weighted geometric mean of the machine indexes, with a random-effects model (DerSimonian-Laird), because machines really differ from each other and are not repeated measurements of one number. The interval is Hartung-Knapp with Student's t, which stays honest with few machines. With two machines there is no interval.

It answers "are this gym's numbers higher or lower?". To convert a weight, use the index of that machine.

## The check

Free weights go through the same calculation. A barbell weighs the same everywhere, so it should come out at 100. If it does not, the person changed between the gyms (a month off, an injury) in a way the model did not absorb, and True PR says by how much. The machine indexes are not corrected with it: losing 5% on the bench press does not prove losing 5% on the leg press.

## How precise is it

The tests simulate lifters whose true index is known: strength drifts, days are good and bad, one session in twenty is a deload, and sets are logged as people do, with weights that exist on the stack and whole repetitions. 300 lifters per case, true indexes from 30 to 332:

| History | Typical error | Truth inside the 95% interval |
|---|---|---|
| 20 sessions, a week off, 15 at the new gym | 2.0% | 99% |
| 40 sessions, five weeks off, only 4 at the new gym | 2.3% | 99% |
| Back and forth, 5 or 6 sessions each time | 1.0% | 98% |
| A noisy lifter, 20 and 15 | 4.0% | 95% |
| A noisy lifter, three months off, 30 and 20 | 8.8% | 91% |

The average error is under 0.3% in every case, so it does not lean to either side. The last row is the honest limit: after a long break the interval is slightly too narrow. The first version of True PR compared the median of three sessions on each side, and its error in the first four kinds of history was between 1.2 and 3 times larger.

## What it cannot know

- It compares **effort**, not steel. A different path, seat or grip is part of the index, as it is when you train.
- Getting used to a new machine looks like progress there, so the first weeks can make the index a little low.
- If a gym replaces a machine, the index mixes both.
- It is personal. Another person can get a different index for the same two machines.
