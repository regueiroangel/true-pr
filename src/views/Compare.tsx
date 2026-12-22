import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { GymTag, Rec } from './parts';
import { Stage } from './Exercise';
import { discParts } from '../lib/disc';
import { comparable, sessionSeries, type GymExerciseRecords, type RecordSet } from '../lib/records';
import { day, num, pct } from '../lib/format';

type Kind = 'bestWeight' | 'bestE1rm' | 'bestVolume';
const ROWS: Array<[Kind, string, 'weight' | 'e1rm' | 'volume']> = [
  ['bestWeight', 'Best weight', 'weight'],
  ['bestE1rm', 'Best estimated 1RM', 'e1rm'],
  ['bestVolume', 'Best set volume', 'volume'],
];

export function Compare() {
  const { summaries, config, gym, rows } = useApp();
  const multi = summaries.filter((s) => s.byGym.length > 1);
  const pool = multi.length ? multi : summaries;
  const [tid, setTid] = useState(pool[0]?.templateId ?? '');
  const s = summaries.find((x) => x.templateId === tid) ?? pool[0];
  const keys = s ? s.byGym.map((g) => g.gymKey) : [];
  const [aKey, setA] = useState<string | null>(null);
  const [bKey, setB] = useState<string | null>(null);
  const a = s?.byGym.find((g) => g.gymKey === (aKey && keys.includes(aKey) ? aKey : keys[1] ?? keys[0]));
  const b = s?.byGym.find((g) => g.gymKey === (bKey && keys.includes(bKey) ? bKey : keys[0]));

  const series = useMemo(() => (s ? sessionSeries(rows, s.templateId) : []), [rows, s]);

  if (!s) return <div className="page"><p className="empty">Nothing to compare yet.</p></div>;

  const cmp = a && b ? comparable(a, b) : 'no';
  const mode = cmp === 'effective' ? 'effective' : 'raw';
  const pair = a && b && a !== b ? [a, b] : null;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Compare two gyms</h1>
        <p>Same exercise, two gyms, side by side. Logged numbers from different machines are not comparable unless you describe both machines.</p>
      </div>
      <div className="compare-pick">
        <label>
          Exercise
          <select value={s.templateId} onChange={(e) => { setTid(e.target.value); setA(null); setB(null); }}>
            {(multi.length ? [['At more than one gym', multi], ['At one gym', summaries.filter((x) => x.byGym.length === 1)]] as const : [['Exercises', summaries]] as const).map(([label, list]) =>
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
        <label>
          Gym A
          <select value={a?.gymKey} onChange={(e) => setA(e.target.value)}>
            {keys.map((k) => <option key={k} value={k}>{gym(k).name}</option>)}
          </select>
        </label>
        <label>
          Gym B
          <select value={b?.gymKey} onChange={(e) => setB(e.target.value)}>
            {keys.map((k) => <option key={k} value={k}>{gym(k).name}</option>)}
          </select>
        </label>
      </div>
      {keys.length < 2 && (
        <p className="callout">
          {s.title} has only been done at {gym(keys[0]).name}. <a href={href('assign')}>Assign workouts to gyms</a> to compare.
        </p>
      )}
      {a && b && (
        <>
          <Verdict cmp={cmp} a={a} b={b} />
          {pair && <Stage gyms={pair} parts={discParts(pair, series, gym, mode)} mode={mode} compact />}
          <div className="compare-grid" role="table" aria-label={`${s.title}: ${gym(a.gymKey).name} compared with ${gym(b.gymKey).name}`}>
            <div className="cg-row cg-head" role="row">
              <span role="columnheader" />
              <span role="columnheader"><GymTag name={gym(a.gymKey).name} color={gym(a.gymKey).color} gymKey={a.gymKey} /></span>
              <span role="columnheader"><GymTag name={gym(b.gymKey).name} color={gym(b.gymKey).color} gymKey={b.gymKey} /></span>
              <span role="columnheader">B compared with A</span>
            </div>
            <Row label="Machine" a={a.equipment.machine ?? 'not described'} b={b.equipment.machine ?? 'not described'} />
            <Row label="Load factor" a={a.equipment.calibrated ? num(a.equipment.factor, 3) : '1.0 (default)'} b={b.equipment.calibrated ? num(b.equipment.factor, 3) : '1.0 (default)'} />
            <Row label="Sessions" a={`${a.sessionCount}, ${day(a.firstDate)} to ${day(a.lastDate)}`} b={`${b.sessionCount}, ${day(b.firstDate)} to ${day(b.lastDate)}`} />
            {ROWS.map(([k, label, kind]) => (
              <RecRow key={k} label={`${label}, logged`} k={k} kind={kind} ra={a.raw} rb={b.raw} unit={config.unit} showDiff={cmp === 'same'} />
            ))}
            {cmp === 'effective' &&
              ROWS.map(([k, label, kind]) => (
                <RecRow key={`e-${k}`} label={`${label}, effective`} k={k} kind={kind} ra={a.effective} rb={b.effective} unit={config.unit} showDiff effective />
              ))}
          </div>
        </>
      )}
    </div>
  );
}

function Verdict({ cmp, a, b }: { cmp: 'same' | 'effective' | 'no'; a: GymExerciseRecords; b: GymExerciseRecords }) {
  const { gym } = useApp();
  if (cmp === 'same') return (
      <div className="verdict-big">
        <h2>Same gym on both sides</h2>
        <p>Pick two different gyms to compare.</p>
      </div>
    );
  if (cmp === 'effective')
    return (
      <div className="verdict-big">
        <h2>Comparable, as an estimate</h2>
        <p>Both machines are described, so the disc and the last rows use effective load. They depend on the load factors you entered.</p>
      </div>
    );
  const missing = [a, b].filter((g) => !g.equipment.calibrated).map((g) => gym(g.gymKey).name);
  return (
    <div className="verdict-big">
      <h2>Not comparable</h2>
      <p>
      Logged weights at {gym(a.gymKey).name} and {gym(b.gymKey).name} come from different equipment. Describe the machine at{' '}
      {missing.join(' and ')} (on the <a href={href('exercise', a.templateId)}>exercise page</a>) to compare effective load.
      </p>
    </div>
  );
}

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
