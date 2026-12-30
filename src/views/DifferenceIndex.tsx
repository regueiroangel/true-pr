import type { ReactNode } from 'react';
import { useApp } from '../state';
import { GymPicker, gymOptions, type GymOption } from './GymSelect';
import { fieldVars } from '../lib/color';
import { loadWidth } from '../lib/disc';
import { gymIndex, index, type ExerciseDifference, type GymDifference } from '../lib/difference';

const TICKS = [5, 10, 20, 30, 50, 70, 100, 150, 200, 300, 500, 1000];

interface Props {
  /** Each of the other gyms next to B, oldest first. A is one of them. */
  others: Array<{ key: string; result: GymDifference }>;
  a: string;
  b: string;
  onPair: (a: string, b: string) => void;
  onPick: (templateId: string) => void;
}

/**
 * Two gyms as two fields: each holds its own picker and its number, 100 at A and the same effort at B. Then every gym
 * next to B, when there are more than two, and each machine with its 95% interval.
 */
export function DifferenceIndex({ others, a, b, onPair, onPick }: Props) {
  const { config, gym } = useApp();
  const result = others.find((o) => o.key === a)!.result;
  const lead = gymIndex(result);
  const top = Math.max(1, lead?.ratio ?? 1);
  const options = gymOptions(config.gyms.filter((g) => g.id === b || others.some((o) => o.key === g.id)));

  return (
    <section className="index" aria-labelledby="index-title">
      <h2 id="index-title">Gym index</h2>
      <div className="index-pair">
        {/* Choosing the gym of the other side turns the pair around: a gym is never compared with itself. */}
        <Side label="Gym A" options={options} value={a} onChange={(k) => onPair(k, k === b ? a : b)} load={lead && 1 / top}>
          100
        </Side>
        <button className="index-swap" onClick={() => onPair(b, a)}>
          Swap
        </button>
        <Side label="Gym B" options={options} value={b} onChange={(k) => onPair(k === a ? b : a, k)} load={lead && lead.ratio / top}>
          {lead && index(lead.ratio)}
        </Side>
      </div>
      <Says result={result} a={a} b={b} />
      {others.length > 1 && (
        <div className="index-others" role="group" aria-labelledby="index-others-title">
          <p id="index-others-title">
            How 100 {config.unit} at each gym feel at {gym(b).name}:
          </p>
          {others.map((o) => {
            const known = gymIndex(o.result);
            return (
              <button key={o.key} aria-pressed={o.key === a} onClick={() => onPair(o.key, b)}>
                <span style={fieldVars(gym(o.key).color)}>{gym(o.key).name}</span> <strong style={known ? fieldVars(gym(b).color) : undefined}>{known ? index(known.ratio) : 'not clear yet'}</strong>
              </button>
            );
          })}
        </div>
      )}
      {result.machines.length > 0 && <Machines result={result} b={b} onPick={onPick} />}
    </section>
  );
}

/** One gym of the pair: its picker and, when the index is clear, its number, as wide as it is heavy. */
function Side({ label, options, value, onChange, load, children }: { label: string; options: GymOption[]; value: string; onChange: (key: string) => void; load: number | null; children: ReactNode }) {
  return (
    <div style={fieldVars(options.find((o) => o.value === value)!.color)}>
      <label>
        {label}
        <GymPicker value={value} onChange={onChange} options={options} />
      </label>
      {load != null && (
        <p className="index-num" style={{ fontStretch: `${loadWidth(load)}%` }}>
          {children}
        </p>
      )}
    </div>
  );
}

/** What the two numbers mean, or why there are none. */
function Says({ result, a, b }: { result: GymDifference; a: string; b: string }) {
  const { config, gym } = useApp();
  const { typical, machines, clear, unknown } = result;
  const lead = gymIndex(result);
  // "Basic-Fit" does not break at its hyphen.
  const [A, B] = [a, b].map((k) => (
    <span key={k} className="whole">
      {gym(k).name}
    </span>
  ));

  if (machines.length === 0)
    return (
      <div className="index-empty">
        <h3>No index for these two yet</h3>
        <p>
          It needs at least two sessions of the same machine exercise at both gyms, not many months apart.
          {unknown.length > 0 &&
            ` You did ${unknown.length === 1 ? 'one' : unknown.length} at both, but with too few sessions, or too long between one gym and the other, to tell the machine from your own progress.`}
        </p>
      </div>
    );
  if (!lead)
    return (
      <p className="index-say">
        No clear number for the whole gym yet. But you trained at {[...new Set(machines.flatMap((d) => (d.via ? [gym(d.via).name] : [])))].join(' and ')} in between, which links the two: these are rough indexes, the {config.unit} at {B} that take the effort of 100{' '}
        {config.unit} at {A}.
      </p>
    );
  return (
    <p className="index-say">
      {typical ? 'On a typical machine' : `On ${clear[0].title}`}, 100 {config.unit} at {A} take the same effort as about {index(lead.ratio)} {config.unit} at {B}
      {lead.low != null && lead.high != null ? ` (95% interval ${index(lead.low)} to ${index(lead.high)})` : ''}.
      {clear.length > 1 && ` Machine by machine it goes from ${index(clear[0].ratio)} to ${index(clear[clear.length - 1].ratio)}, so use the one you are on.`}
    </p>
  );
}

/** Every machine on a logarithmic ruler, and the free weights as a check. */
function Machines({ result, b, onPick }: { result: GymDifference; b: string; onPick: (templateId: string) => void }) {
  const { gym } = useApp();
  const { machines, checks, drift, unknown } = result;
  const all = [...machines, ...checks];
  // Logarithmic, so half and double are equally far from 100.
  const lo = Math.log(Math.min(0.9, ...all.map((d) => d.low))) - 0.12;
  const hi = Math.log(Math.max(1.1, ...all.map((d) => d.high))) + 0.12;
  const at = (ratio: number) => ((Math.log(ratio) - lo) / (hi - lo)) * 100;
  const ticks = TICKS.filter((t) => at(t / 100) >= 0 && at(t / 100) <= 100);

  return (
    <>
      <div className="forest" style={{ ['--same' as string]: `${at(1)}%` }}>
        <Group title="Machines" list={machines} at={at} onPick={onPick} />
        {checks.length > 0 && (
          <>
            <Group title="Free weights, as a check" list={checks} at={at} onPick={onPick} />
            <p className="small muted forest-note">
              A barbell weighs the same everywhere, so a free weight should come out at 100.{' '}
              {drift == null
                ? 'Yours do, within their interval: the machines changed, not you.'
                : `Yours say you were about ${Math.abs(Math.round((drift - 1) * 100))}% ${drift < 1 ? 'weaker' : 'stronger'} at ${gym(b).name}. That part of the machine indexes may be you, not the machines.`}
            </p>
          </>
        )}
        <div className="forest-row forest-axis" aria-hidden="true">
          <span />
          <span className="forest-plot">
            {ticks.map((t) => (
              <span key={t} style={{ left: `${at(t / 100)}%` }}>
                {t}
              </span>
            ))}
          </span>
          <span />
        </div>
      </div>
      <p className="small muted">
        Measured from your own sessions, with the progress you made between them taken out. The dot is the index and the line its 95% interval.{' '}
        {unknown.length > 0 && `Not clear yet, with few sessions or a long gap: ${unknown.map((u) => u.title).join(', ')}. `}
        <a href="https://github.com/regueiroangel/true-pr/blob/main/docs/difference-index.md">How it is calculated</a>
      </p>
    </>
  );
}

function Group({ title, list, at, onPick }: { title: string; list: ExerciseDifference[]; at: (ratio: number) => number; onPick: (templateId: string) => void }) {
  const { gym } = useApp();
  return (
    <>
      <h3>{title}</h3>
      <ul>
        {list.map((d) => (
          <li key={d.templateId} className="forest-row">
            <span className="forest-name">
              <button className="linkish" onClick={() => onPick(d.templateId)}>
                {d.title}
              </button>
              <span className="small muted">
                {d.fromSessions} and {d.toSessions} sessions{d.via && `, rough, through ${gym(d.via).name}`}
              </span>
            </span>
            <span className="forest-plot" aria-hidden="true">
              <span className="forest-line" style={{ left: `${at(d.low)}%`, width: `${at(d.high) - at(d.low)}%` }} />
              <span className="forest-dot" style={{ left: `${at(d.ratio)}%` }} />
            </span>
            <span className="forest-value">
              <strong>{index(d.ratio, 1)}</strong>
              <span className="small muted">
                {index(d.low, 1)} to {index(d.high, 1)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
