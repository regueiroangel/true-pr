import { useApp } from '../state';
import { fieldVars } from '../lib/color';
import { loadWidth } from '../lib/disc';
import { index, type ExerciseDifference, type GymDifference } from '../lib/difference';

const TICKS = [5, 10, 20, 30, 50, 70, 100, 150, 200, 300, 500, 1000];

/** "100 kg at A take the same effort as 48 kg at B", for the whole gym and for each machine with its 95% interval. */
export function DifferenceIndex({ result, a, b, onPick }: { result: GymDifference; a: string; b: string; onPick: (templateId: string) => void }) {
  const { config, gym } = useApp();
  const { typical, machines, clear, checks, drift, unknown } = result;
  const [A, B] = [gym(a), gym(b)];
  const all = [...machines, ...checks];

  if (machines.length === 0)
    return (
      <section className="index-empty">
        <h2>No difference index yet</h2>
        <p>
          It needs at least two sessions of the same machine exercise at both gyms, not many months apart.
          {unknown.length > 0 &&
            ` You did ${unknown.length === 1 ? 'one' : unknown.length} at both, but with too few sessions, or too long between one gym and the other, to tell the machine from your own progress.`}
        </p>
      </section>
    );

  // Without a clear machine there is no number for the whole gym, only the rough ones below.
  const lead = typical ?? clear[0] ?? null;
  const top = Math.max(1, lead?.ratio ?? 1);
  const via = [...new Set(all.flatMap((d) => (d.via ? [gym(d.via).name] : [])))].join(' and ');
  // Logarithmic, so half and double are equally far from 100.
  const lo = Math.log(Math.min(0.9, ...all.map((d) => d.low))) - 0.12;
  const hi = Math.log(Math.max(1.1, ...all.map((d) => d.high))) + 0.12;
  const at = (ratio: number) => ((Math.log(ratio) - lo) / (hi - lo)) * 100;
  const ticks = TICKS.filter((t) => at(t / 100) >= 0 && at(t / 100) <= 100);
  const range = [clear[0], clear[clear.length - 1]];

  return (
    <section className="index" aria-labelledby="index-title">
      <h2 id="index-title">Difference index</h2>
      {lead ? (
        <>
          <div className="index-pair">
            <div style={fieldVars(A.color)}>
              <p className="index-gym">{A.name}</p>
              <p className="index-num" style={{ fontStretch: `${loadWidth(1 / top)}%` }}>
                100
              </p>
            </div>
            <div style={fieldVars(B.color)}>
              <p className="index-gym">{B.name}</p>
              <p className="index-num" style={{ fontStretch: `${loadWidth(lead.ratio / top)}%` }}>
                {index(lead.ratio)}
              </p>
            </div>
          </div>
          <p className="index-say">
            {typical ? 'On a typical machine' : `On ${clear[0].title}`}, 100 {config.unit} at {A.name} take the same effort as about {index(lead.ratio)} {config.unit} at {B.name}
            {lead.low != null && lead.high != null ? ` (95% interval ${index(lead.low)} to ${index(lead.high)})` : ''}.
            {clear.length > 1 && ` Machine by machine it goes from ${index(range[0].ratio)} to ${index(range[1].ratio)}, so use the one you are on.`}
          </p>
        </>
      ) : (
        <p className="index-say">
          No clear number for the whole gym yet. But you trained at {via} in between, which links the two: these are rough indexes, the {config.unit} at {B.name} that take the effort of 100 {config.unit} at{' '}
          {A.name}.
        </p>
      )}

      <div className="forest" style={{ ['--same' as string]: `${at(1)}%` }}>
        <Group title="Machines" list={machines} at={at} onPick={onPick} />
        {checks.length > 0 && (
          <>
            <Group title="Free weights, as a check" list={checks} at={at} onPick={onPick} />
            <p className="small muted forest-note">
              A free weight should come out at 100.{' '}
              {drift == null
                ? 'Yours do, within their interval: the machines changed, not you.'
                : `Yours say you were about ${Math.abs(Math.round((drift - 1) * 100))}% ${drift < 1 ? 'weaker' : 'stronger'} at ${B.name}. That part of the machine indexes may be you, not the machines.`}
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
        The dot is the index and the line its 95% interval. The progress you made between sessions is taken out. {unknown.length > 0 && `Not clear yet, with few sessions or a long gap: ${unknown.map((u) => u.title).join(', ')}. `}
        <a href="https://github.com/regueiroangel/true-pr/blob/main/docs/difference-index.md">How it is calculated</a>
      </p>
    </section>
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
