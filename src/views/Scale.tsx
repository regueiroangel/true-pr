import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { applyScale } from '../lib/scale';
import { difference } from '../lib/difference';
import type { Difference } from '../lib/machine';
import { NO_GYM_KEY, type ExerciseSummary, type SessionPoint } from '../lib/records';
import { fromUnit, num, toUnit, weight } from '../lib/format';

interface Pair {
  gymKey: string;
  /** Kilograms at the reference gym for one here. */
  ratio: number;
  estimate: Difference | null;
}

/** "This weight there is that weight here", for machines. Free weights need no translation. */
export function Scale({ s, series, refGym, onApplied }: { s: ExerciseSummary; series: SessionPoint[]; refGym: string; onApplied: () => void }) {
  const { config, setConfig, gym } = useApp();
  const others = s.byGym.filter((g) => g.gymKey !== refGym && g.gymKey !== NO_GYM_KEY);
  const home = s.byGym.find((g) => g.gymKey === refGym);
  const pairs = useMemo<Pair[]>(
    () =>
      others.flatMap((g) => {
        const estimate = difference(series, g.gymKey, refGym);
        if (g.equipment.calibrated && home?.equipment.calibrated) return [{ gymKey: g.gymKey, ratio: g.equipment.factor / home.equipment.factor, estimate: g.equipment.estimated ? estimate : null }];
        return estimate ? [{ gymKey: g.gymKey, ratio: estimate.ratio, estimate }] : [];
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s, series, refGym],
  );
  const [from, setFrom] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  if (others.length === 0 || !home) return null;
  const refName = gym(refGym).name;

  if (pairs.length === 0) {
    return (
      <section className="scale">
        <h2>The same effort at each gym</h2>
        <p className="muted">
          True PR compares two machines from your own sessions at both gyms. Here there are too few of them, or too far apart, to say anything useful yet. You
          can still describe both machines below.
        </p>
      </section>
    );
  }

  const ratioOf = (key: string) => (key === refGym ? 1 : (pairs.find((p) => p.gymKey === key)?.ratio ?? 1));
  const source = from && (from === refGym || pairs.some((p) => p.gymKey === from)) ? from : pairs[0].gymKey;
  const start = num(toUnit(s.byGym.find((g) => g.gymKey === source)?.raw.bestWeight?.value ?? 20, config.unit));
  const text = typed ?? start;
  const kg = fromUnit(Number(text.replace(',', '.')), config.unit);
  const valid = Number.isFinite(kg) && kg > 0;
  const targets = [refGym, ...pairs.map((p) => p.gymKey)].filter((k) => k !== source);
  const guessed = pairs.filter((p) => p.estimate);
  const pending = others.filter((g) => !g.equipment.calibrated || !home.equipment.calibrated).map((g) => pairs.find((p) => p.gymKey === g.gymKey)).filter((p): p is Pair => p?.estimate != null);
  const applied = s.byGym.some((g) => g.equipment.estimated);

  function undo() {
    setConfig((c) => ({
      ...c,
      equipment: c.equipment.filter((e) => e.templateId !== s.templateId || !(e.estimated || (e.gymId === refGym && e.factor === 1 && !e.machine && !e.notes))),
    }));
  }

  return (
    <section className="scale">
      <h2>The same effort at each gym</h2>
      <div className="convert">
        <label>
          Weight ({config.unit})
          <input inputMode="decimal" value={text} onChange={(e) => setTyped(e.target.value)} aria-invalid={!valid} />
        </label>
        <label>
          At
          <select
            value={source}
            onChange={(e) => {
              setFrom(e.target.value);
              setTyped(null);
            }}
          >
            {[...pairs.map((p) => p.gymKey), refGym].map((k) => (
              <option key={k} value={k}>
                {gym(k).name}
              </option>
            ))}
          </select>
        </label>
        <ul className="convert-out" aria-live="polite">
          {targets.map((k) => (
            <li key={k}>
              is about <strong>{valid ? weight((kg * ratioOf(source)) / ratioOf(k), config.unit) : '–'}</strong> at {gym(k).name}
            </li>
          ))}
        </ul>
      </div>
      {guessed.map((p) => (
        <p key={p.gymKey} className="muted small">
          10 {config.unit} at {gym(p.gymKey).name} are between {num(10 * p.estimate!.low, 2)} and {num(10 * p.estimate!.high, 2)} {config.unit} at {refName}, with 95% confidence. From your{' '}
          {p.estimate!.fromSessions} sessions there and {p.estimate!.toSessions} here, with the progress you made in between taken out. <a href={href('compare')}>Compare the gyms</a>
        </p>
      ))}
      {pending.length > 0 && (
        <button
          className="btn btn-primary"
          onClick={() => {
            setConfig((c) => applyScale(c, s.templateId, refGym, pending.map((p) => ({ gymId: p.gymKey, ratio: p.ratio }))));
            onApplied();
          }}
        >
          Show all my history as if at {refName}
        </button>
      )}
      {applied && pending.length === 0 && (
        <button className="btn" onClick={undo}>
          Forget this estimate
        </button>
      )}
    </section>
  );
}
