import { useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { href, useRoute } from '../router';
import { GymTag, Rec } from './parts';
import { Stage } from './Exercise';
import { DifferenceIndex } from './DifferenceIndex';
import { discParts } from '../lib/disc';
import { compareGyms } from '../lib/difference';
import { comparable, sessionSeries, type ExerciseSummary, type GymExerciseRecords, type RecordSet } from '../lib/records';
import { day, num, pct } from '../lib/format';

type Kind = 'bestWeight' | 'bestE1rm' | 'bestVolume';
const ROWS: Array<[Kind, string, 'weight' | 'e1rm' | 'volume']> = [
  ['bestWeight', 'Best weight', 'weight'],
  ['bestE1rm', 'Best estimated 1RM', 'e1rm'],
  ['bestVolume', 'Best set volume', 'volume'],
];

export function Compare() {
  const { summaries, config, gym, rows, home } = useApp();
  // Every gym with records, the one where you train now last.
  const gyms = useMemo(() => {
    const seen = new Set(summaries.flatMap((s) => s.byGym.map((g) => g.gymKey)));
    return config.gyms.filter((g) => seen.has(g.id)).map((g) => g.id);
  }, [summaries, config.gyms]);
  // The index on the records page links to its own pair.
  const { query } = useRoute();
  const [pickedA, setA] = useState(() => query.get('a'));
  const [pickedB, setB] = useState(() => query.get('b'));
  const bKey = pickedB && gyms.includes(pickedB) ? pickedB : home && gyms.includes(home) ? home : gyms[gyms.length - 1];
  const aKey = pickedA && gyms.includes(pickedA) ? pickedA : (gyms.find((k) => k !== bKey) ?? bKey);
  const result = useMemo(() => compareGyms(summaries, rows, aKey, bKey), [summaries, rows, aKey, bKey]);

  const atBoth = (s: ExerciseSummary) => [aKey, bKey].every((k) => s.byGym.some((g) => g.gymKey === k));
  // Machines first: that is where the comparison is not obvious.
  const both = summaries.filter(atBoth).sort((x, y) => Number(x.anywhere) - Number(y.anywhere));
  const rest = summaries.filter((s) => !atBoth(s));
  const [tid, setTid] = useState<string | null>(null);
  const s = summaries.find((x) => x.templateId === tid) ?? both[0] ?? summaries[0];
  const series = useMemo(() => (s ? sessionSeries(rows, s.templateId) : []), [rows, s]);
  const detail = useRef<HTMLElement>(null);

  if (gyms.length < 2 || !s)
    return (
      <div className="page">
        <div className="page-head">
          <h1>Compare two gyms</h1>
          <p>
            This needs workouts at two gyms. <a href={href('gyms')}>Set up your gyms</a>
          </p>
        </div>
      </div>
    );

  const a = s.byGym.find((g) => g.gymKey === aKey);
  const b = s.byGym.find((g) => g.gymKey === bKey);
  const cmp = a && b ? comparable(a, b, s.anywhere) : 'no';
  const mode = cmp === 'effective' ? 'effective' : 'raw';
  const pair = a && b && a !== b ? [a, b] : null;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Compare two gyms</h1>
        <p>How far apart their machines are, measured from your own sessions. A barbell weighs the same everywhere; machines do not.</p>
      </div>
      <div className="compare-pick">
        <label>
          Gym A
          <select value={aKey} onChange={(e) => setA(e.target.value)}>
            {gyms.map((k) => <option key={k} value={k}>{gym(k).name}</option>)}
          </select>
        </label>
        <label>
          Gym B
          <select value={bKey} onChange={(e) => setB(e.target.value)}>
            {gyms.map((k) => <option key={k} value={k}>{gym(k).name}</option>)}
          </select>
        </label>
        <button className="btn" onClick={() => { setA(bKey); setB(aKey); }}>
          Swap
        </button>
      </div>

      {aKey !== bKey && (
        <DifferenceIndex
          result={result}
          a={aKey}
          b={bKey}
          onPick={(id) => {
            setTid(id);
            detail.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
            detail.current?.querySelector('select')?.focus({ preventScroll: true });
          }}
        />
      )}

      <section className="compare-one" ref={detail}>
        <h2>One exercise, side by side</h2>
        <label className="compare-exercise">
          Exercise
          <select value={s.templateId} onChange={(e) => setTid(e.target.value)}>
            {([['At both gyms', both], ['At one of them or elsewhere', rest]] as const).map(([label, list]) =>
              list.length ? (
                <optgroup key={label} label={label}>
                  {list.map((x) => (
                    <option key={x.templateId} value={x.templateId}>{x.title}</option>
                  ))}
                </optgroup>
              ) : null,
            )}
          </select>
        </label>
        {(!a || !b) && (
          <p className="callout">
            {s.title} has not been done at {gym(!a ? aKey : bKey).name}, so there is nothing to compare.
          </p>
        )}
        {a && b && (
          <>
            <Verdict cmp={cmp} a={a} b={b} added={s.added} scale={s.scaleGym ? gym(s.scaleGym).name : ''} />
            {pair && <Stage gyms={pair} parts={discParts(pair, series, gym, mode)} mode={mode} compact />}
            <div className="compare-grid" role="table" aria-label={`${s.title}: ${gym(a.gymKey).name} compared with ${gym(b.gymKey).name}`}>
              <div className="cg-row cg-head" role="row">
                <span role="columnheader"><span className="sr-only">Measure</span></span>
                <span role="columnheader"><GymTag name={gym(a.gymKey).name} color={gym(a.gymKey).color} gymKey={a.gymKey} /></span>
                <span role="columnheader"><GymTag name={gym(b.gymKey).name} color={gym(b.gymKey).color} gymKey={b.gymKey} /></span>
                <span role="columnheader">B compared with A</span>
              </div>
              <Row label="Machine" a={a.equipment.machine ?? 'not described'} b={b.equipment.machine ?? 'not described'} />
              <Row label="Load factor" a={a.equipment.calibrated ? num(a.equipment.factor, 3) : '1.0 (default)'} b={b.equipment.calibrated ? num(b.equipment.factor, 3) : '1.0 (default)'} />
              <Row label="Sessions" a={sessions(a)} b={sessions(b)} />
              {ROWS.filter(([k]) => !(s.added && k === 'bestE1rm')).map(([k, label, kind]) => (
                <RecRow key={k} label={`${label}, logged`} k={k} kind={kind} ra={a.raw} rb={b.raw} unit={config.unit} showDiff={cmp === 'same' || cmp === 'logged'} />
              ))}
              {cmp === 'effective' &&
                ROWS.map(([k, label, kind]) => (
                  <RecRow key={`e-${k}`} label={`${label}, as if at ${gym(s.scaleGym ?? 'none').name}`} k={k} kind={kind} ra={a.effective} rb={b.effective} unit={config.unit} showDiff effective />
                ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function Verdict({ cmp, a, b, added, scale }: { cmp: ReturnType<typeof comparable>; a: GymExerciseRecords; b: GymExerciseRecords; added: boolean; scale: string }) {
  const { gym } = useApp();
  if (cmp === 'same') return (
      <div className="verdict-big">
        <h3>Same gym on both sides</h3>
        <p>Pick two different gyms to compare.</p>
      </div>
    );
  if (cmp === 'logged')
    return (
      <div className="verdict-big">
        <h3>Comparable as logged</h3>
        <p>{added ? 'Added weight' : 'A free weight'} is the same at every gym. The last column is a real difference.</p>
      </div>
    );
  if (cmp === 'effective')
    return (
      <div className="verdict-big">
        <h3>Comparable, as an estimate</h3>
        <p>
          The disc and the last rows show both gyms as if at {scale}. They depend on the load factors on the <a href={href('exercise', a.templateId)}>exercise page</a>.
        </p>
      </div>
    );
  const missing = [a, b].filter((g) => !g.equipment.calibrated).map((g) => gym(g.gymKey).name);
  return (
    <div className="verdict-big">
      <h3>Not comparable as logged</h3>
      <p>
      Logged weights at {gym(a.gymKey).name} and {gym(b.gymKey).name} come from different equipment. To compare {missing.join(' and ')}, open the{' '}
      <a href={href('exercise', a.templateId)}>exercise page</a>: there you can show all your sessions as if at one gym.
      </p>
    </div>
  );
}

const sessions = (g: GymExerciseRecords) => `${g.sessionCount}, ${day(g.firstDate)}${g.lastDate === g.firstDate ? '' : ` to ${day(g.lastDate)}`}`;

function Row({ label, a, b }: { label: string; a: string; b: string }) {
  return (
    <div className="cg-row" role="row">
      <span role="rowheader">{label}</span>
      <span role="cell">{a}</span>
      <span role="cell">{b}</span>
      <span role="cell" />
    </div>
  );
}

function RecRow({ label, k, kind, ra, rb, unit, showDiff, effective }: { label: string; k: Kind; kind: 'weight' | 'e1rm' | 'volume'; ra: RecordSet; rb: RecordSet; unit: 'kg' | 'lbs'; showDiff: boolean; effective?: boolean }) {
  const va = ra[k]?.value;
  const vb = rb[k]?.value;
  return (
    <div className="cg-row" role="row">
      <span role="rowheader">{label}</span>
      <span role="cell"><Rec hit={ra[k]} unit={unit} kind={kind} effective={effective} /></span>
      <span role="cell"><Rec hit={rb[k]} unit={unit} kind={kind} effective={effective} /></span>
      <span role="cell" className="diff">{showDiff && va != null && vb != null ? pct(vb, va) : <span className="muted">not comparable</span>}</span>
    </div>
  );
}
