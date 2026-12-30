import { useMemo, useState, type ReactNode } from 'react';
import { useApp } from '../state';
import { artName, href, setArt } from '../router';
import { GymTag, Load } from './parts';
import { Setup } from './Setup';
import { Latest } from './Latest';
import { GymIndex } from './GymIndex';
import { Disc, fieldBackground } from './Disc';
import { NO_GYM_KEY, sessionSeries, type ExerciseSummary, type RecordHit } from '../lib/records';
import { byAge, discParts, type DiscPart } from '../lib/disc';
import { fieldVars } from '../lib/color';
import { day } from '../lib/format';
import { E1RM_FORMULA_LABEL } from '../lib/e1rm';

/** The field of a record that counts at every gym: no gym's colour. */
const ANY_FIELD = '#eef0f2';
const ANY_GROOVE = '#8a9199';

export function Records() {
  const { summaries, config, gym, home, workouts, duplicates, suggestions, assisted } = useApp();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string | null>(null);

  const machines = summaries.filter((s) => !s.anywhere);
  const free = summaries.filter((s) => s.anywhere);
  // Gyms with a machine record: the one where you train now first.
  const seen = new Set(machines.flatMap((s) => s.byGym.map((g) => g.gymKey)));
  const gyms = [...config.gyms.map((g) => g.id), NO_GYM_KEY].filter((k) => seen.has(k)).sort((a, b) => Number(b === home) - Number(a === home));
  const only = picked && gyms.length > 1 && gyms.includes(picked) ? picked : null;

  const found = (s: ExerciseSummary) => s.title.toLowerCase().includes(q.trim().toLowerCase());
  const machineList = machines.filter((s) => found(s) && (!only || s.byGym.some((g) => g.gymKey === only)));
  const freeList = free.filter(found);

  return (
    <div className="page page-wide">
      <Setup />
      <div className="page-head records-head">
        <h1>Records</h1>
        <p>
          {workouts.length} workouts, {summaries.length} exercises
        </p>
      </div>
      <GymIndex />
      <Latest />
      {config.gyms.length > 0 && suggestions.length > 0 && (
        <div className="callout callout-ask">
          <p>
            {suggestions[0].kind === 'recent'
              ? suggestions[0].workoutIds.length === 1
                ? 'Your last workout looks like another gym.'
                : `Your last ${suggestions[0].workoutIds.length} workouts look like another gym.`
              : suggestions[0].kind === 'date' && suggestions[0].toGymId && suggestions[0].currentStart
                ? `Did you move to ${gym(suggestions[0].toGymId).name} on ${day(suggestions[0].date)}, not ${day(suggestions[0].currentStart)}?`
                : suggestions[0].kind === 'visit'
                  ? `${day(suggestions[0].date)} looks like a workout at ${suggestions[0].toGymId ? gym(suggestions[0].toGymId).name : 'another gym'}.`
                  : `Did you also change gyms around ${day(suggestions[0].date)}? ${suggestions[0].exercises.length} machine ${suggestions[0].exercises.length === 1 ? 'exercise' : 'exercises'} changed at once.`}
          </p>
          <a className="btn btn-small btn-primary" href={href('gyms')}>
            Answer in Gyms
          </a>
        </div>
      )}
      {duplicates.length > 0 && (
        <p className="callout">
          {duplicates.length === 1 ? 'One exercise looks' : `${duplicates.length} exercises look`} like a copy made for another gym:{' '}
          {duplicates.slice(0, 5).map((d, i) => (
            <span key={d.from.templateId}>
              {i > 0 && ', '}
              <a href={href('exercise', d.from.templateId)}>{d.from.title}</a>
            </span>
          ))}
          . Open it to join both histories.
        </p>
      )}
      <div className="filters">
        {gyms.length > 1 && (
          <div className="chips" role="group" aria-label="Gym to show">
            <button aria-pressed={!only} onClick={() => setPicked(null)}>
              All gyms
            </button>
            {gyms.map((k) => (
              <button key={k} aria-pressed={only === k} onClick={() => setPicked(k)}>
                <span className="swatch" style={{ background: gym(k).color }} aria-hidden="true" />
                {gym(k).name}
              </button>
            ))}
          </div>
        )}
        <label className="search">
          <span className="sr-only">Search exercises</span>
          <input type="search" placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>

      {machineList.length + freeList.length === 0 && (
        <p className="empty">{q ? `No exercise matches “${q}”.` : 'No weighted sets yet. Log a workout with weight and reps in Hevy, then sync.'}</p>
      )}
      {machineList.length > 0 && (
        <section className="shelf" aria-labelledby="shelf-machines">
          <h2 id="shelf-machines">Machines and cables</h2>
          <p>
            {only
              ? `Your heaviest set on each one at ${gym(only).name}.`
              : gyms.length > 1
                ? 'Every gym has its own machine, so each gym has its own record. The bigger the disc, the heavier your best set there.'
                : 'Your heaviest set on each one.'}
          </p>
          <ul className="wall">
            {machineList.map((s) => (
              <MachineCard key={s.templateId} s={s} only={only} />
            ))}
          </ul>
        </section>
      )}
      {freeList.length > 0 && (
        <section className="shelf" aria-labelledby="shelf-free">
          <h2 id="shelf-free">Free weights</h2>
          <p>They weigh the same at every gym, so one record counts for all.</p>
          <ul className="wall">
            {freeList.map((s) => (
              <FreeCard key={s.templateId} s={s} />
            ))}
          </ul>
        </section>
      )}
      <p className="muted small">
        Estimated 1RM uses {E1RM_FORMULA_LABEL}. {config.includeWarmups ? 'Warm-up sets included.' : 'Warm-up sets excluded.'}
        {assisted > 0 && ` ${assisted} assisted ${assisted === 1 ? 'exercise is' : 'exercises are'} not shown: there, more weight makes it easier.`}
      </p>
    </div>
  );
}

/** One field per gym, each with its own record. */
function MachineCard({ s, only }: { s: ExerciseSummary; only: string | null }) {
  const { rows, config, gym, home } = useApp();
  const gyms = useMemo(() => byAge(only ? s.byGym.filter((g) => g.gymKey === only) : s.byGym), [s, only]);
  const parts = useMemo(() => discParts(gyms, sessionSeries(rows, s.templateId), gym), [gyms, rows, s.templateId, gym]);
  const max = Math.max(...gyms.map((g) => g.raw.bestWeight?.value ?? 0));
  const untried = !only && home && config.gyms.length > 1 && !gyms.some((g) => g.gymKey === home);
  // More than two fields leave no room for text on them.
  const listed = gyms.length > 2;

  return (
    <Card
      s={s}
      parts={parts}
      background={fieldBackground(parts)}
      fields={
        listed
          ? null
          : gyms.map((g) => (
              <Field key={g.gymKey} name={gym(g.gymKey).name} color={gym(g.gymKey).color} hit={g.raw.bestWeight} max={max} beat={gyms.length > 1 && g.gymKey === home} />
            ))
      }
    >
      {listed && (
        <ul className="poster-list">
          {gyms.map((g) => (
            <li key={g.gymKey}>
              <GymTag name={gym(g.gymKey).name} color={gym(g.gymKey).color} gymKey={g.gymKey} />
              {g.raw.bestWeight && <Load value={g.raw.bestWeight.value} of={max} unit={config.unit} />}
              <span className="field-set">
                {g.raw.bestWeight && <SetLine hit={g.raw.bestWeight} />}
                {g.gymKey === home && <strong> To beat now</strong>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {untried && <p className="poster-note">Not done at {gym(home).name} yet.</p>}
    </Card>
  );
}

/** One whole disc: every session counts for the same record. */
function FreeCard({ s }: { s: ExerciseSummary }) {
  const { rows, gym, config } = useApp();
  const best = s.overall.bestWeight;
  const parts = useMemo<DiscPart[]>(
    () => [
      {
        key: 'any',
        name: 'Any gym',
        color: ANY_GROOVE,
        sessions: sessionSeries(rows, s.templateId).map((p) => ({ workoutId: p.workoutId, date: p.date, value: p.e1rm })),
        recordId: s.overall.bestWeight?.workoutId ?? null,
        ratio: 1,
      },
    ],
    [rows, s],
  );
  const where = s.overallGymKey.bestWeight;
  return (
    <Card
      s={s}
      parts={parts}
      background={ANY_FIELD}
      fields={
        <Field
          name={config.gyms.length > 1 ? 'Any gym' : ''}
          color={ANY_FIELD}
          hit={best}
          max={best?.value ?? 0}
          at={s.byGym.length > 1 && where ? gym(where).name : undefined}
        />
      }
    />
  );
}

function Card({ s, parts, background, fields, children }: { s: ExerciseSummary; parts: DiscPart[]; background: string; fields: ReactNode; children?: ReactNode }) {
  return (
    <li className="poster">
      <a href={href('exercise', s.templateId)} onClick={() => setArt(s.templateId)}>
        <h3>{s.title}</h3>
        <div className={`art art-${Math.min(parts.length, 3)}`} style={{ background }}>
          <div className="art-disc" style={{ viewTransitionName: artName(s.templateId) }}>
            <Disc parts={parts} maxGrooves={22} />
          </div>
          {fields}
        </div>
        {children}
      </a>
    </li>
  );
}

/** The record of one gym, written on its field: where, how much, and the set that made it. */
function Field({ name, color, hit, max, beat, at }: { name: string; color: string; hit: RecordHit | null; max: number; beat?: boolean; at?: string }) {
  const { unit } = useApp().config;
  return (
    <div className="art-text" style={fieldVars(color)}>
      <span className="art-gym">
        {name}
        {beat && <span className="art-beat">To beat now</span>}
      </span>
      {hit && (
        <span className="art-record">
          <Load value={hit.value} of={max} unit={unit} />
          <span className="field-set">
            <SetLine hit={hit} />
            {at && ` at ${at}`}
          </span>
        </span>
      )}
    </div>
  );
}

function SetLine({ hit }: { hit: RecordHit }) {
  return (
    <>
      × {hit.reps}, <span className="nowrap">{day(hit.date)}</span>
    </>
  );
}
