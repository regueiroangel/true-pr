import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { artName, go, href } from '../router';
import { GymTag, Load, Rec } from './parts';
import { Disc } from './Disc';
import { followLight } from './light';
import { byAge, discParts, type DiscPart } from '../lib/disc';
import { fieldVars } from '../lib/color';
import { HistoryChart } from './Chart';
import { NO_GYM_KEY, sessionSeries, type GymExerciseRecords } from '../lib/records';
import { findEquipment, isValidFactor } from '../lib/effective';
import { day, fromUnit, num, weight } from '../lib/format';
import { E1RM_FORMULA_LABEL } from '../lib/e1rm';
import { keepSeparate, mergeExercise } from '../lib/setup';
import { goalFor } from '../lib/targets';
import { Scale } from './Scale';
import { ShareButton } from './Share';
import { Targets } from './Next';
import type { Config, EquipmentEntry } from '../lib/types';

export function ExerciseView({ templateId }: { templateId: string }) {
  const { summaries, rows, config, gym, home } = useApp();
  const s = summaries.find((x) => x.templateId === templateId);
  const [wanted, setMode] = useState<'raw' | 'effective'>('raw');
  const mode = s?.scaleGym && s.byGym.length > 1 ? wanted : 'raw';
  const [active, setActive] = useState<string | null>(null);
  const series = useMemo(() => sessionSeries(rows, templateId), [rows, templateId]);
  const gyms = useMemo(() => (s ? byAge(s.byGym) : []), [s]);
  const parts = useMemo(() => discParts(gyms, series, gym, mode), [gyms, series, gym, mode]);

  if (!s) {
    return (
      <div className="page">
        <p className="empty">
          No weighted sets for this exercise. <a href={href('records')}>Back to records</a>
        </p>
      </div>
    );
  }

  const anyCalibrated = s.byGym.some((g) => g.equipment.calibrated);
  const factorOf = (k: string) => s.byGym.find((g) => g.gymKey === k)?.scale ?? 1;
  const scaleName = s.scaleGym ? gym(s.scaleGym).name : '';
  // The gym you are at now, or the last one where you did this.
  const refGym = s.byGym.some((g) => g.gymKey === home) ? home! : s.byGym[0].gymKey;
  const metric = s.added ? 'Heaviest set' : 'Best estimated 1RM';
  const goal = goalFor(
    rows.filter((r) => r.templateId === templateId && (s.anywhere || r.gymKey === refGym)),
    fromUnit(config.unit === 'lbs' ? 5 : 2.5, config.unit),
  );
  const points = series.map((p) => ({ ...p, value: mode === 'effective' ? p.e1rm * factorOf(p.gymKey) : p.e1rm }));
  const lit = active ? series.find((p) => p.workoutId === active) : undefined;

  return (
    <div className="page page-flush">
      <div className="exercise-head">
        <div>
          <p className="crumb">
            <a href={href('records')}>All records</a>
          </p>
          <h1>{s.title}</h1>
        </div>
        <div className="exercise-mode">
          {s.scaleGym && s.byGym.length > 1 && (
            <div className="seg" role="group" aria-label="Weights shown">
              <button aria-pressed={mode === 'raw'} className={mode === 'raw' ? 'on' : ''} onClick={() => setMode('raw')}>
                As logged
              </button>
              <button aria-pressed={mode === 'effective'} className={mode === 'effective' ? 'on' : ''} onClick={() => setMode('effective')}>
                As if at {scaleName}
              </button>
            </div>
          )}
          <ShareButton s={s} />
        </div>
      </div>

      <Stage gyms={gyms} parts={parts} mode={mode} active={active} onActive={setActive} artOf={templateId} />
      <p className="readout" aria-live="off">
        {lit ? (
          <>
            <strong>
              {weight(lit.topWeight, config.unit)} × {lit.reps}
            </strong>{' '}
            on {day(lit.date)} at {gym(lit.gymKey).name}
            {!s.added && `, e1RM ${weight(lit.e1rm, config.unit)}`}
            {mode === 'effective' && lit.gymKey !== s.scaleGym && ` (≈ ${weight(lit.e1rm * factorOf(lit.gymKey), config.unit)} at ${scaleName})`}
          </>
        ) : mode === 'effective' ? (
          `Every session as if at ${scaleName}, by your estimate. The dashed line is the weight you logged.`
        ) : (
          'Touch a groove to see its session. Wider grooves are stronger sessions; the white one holds the weight record.'
        )}
      </p>

      {goal && (
        <section className="beat">
          <h2>{s.anywhere ? 'To beat it, at any gym' : `To beat it at ${gym(refGym).name}`}</h2>
          <Targets goal={goal} unit={config.unit} />
        </section>
      )}

      <HistoryChart
        points={points}
        gym={gym}
        unit={config.unit}
        active={active}
        onActive={setActive}
        label={`${metric} per session (${config.unit}${mode === 'effective' ? `, as if at ${scaleName}` : ''})`}
      />

      <div className="below">
        {s.anywhere ? (
          <section>
            <h2>{s.added ? 'Added weight' : 'Free weight'}</h2>
            <p>
              It weighs the same at every gym, so all your sessions count for one record.
              {s.added && ' Your body is part of the load and Hevy does not send its weight, so there is no estimated 1RM.'} If your equipment does differ between gyms, describe it below and
              True PR keeps the records apart.
            </p>
          </section>
        ) : (
          <Scale key={templateId} s={s} series={series} refGym={refGym} onApplied={() => setMode('effective')} />
        )}

        <section>
          <h2>Machines</h2>
          <div className="machines">
            {gyms.map((g) => (
              <div key={g.gymKey} className="machine">
                <GymTag name={gym(g.gymKey).name} color={gym(g.gymKey).color} gymKey={g.gymKey} />
                {g.gymKey === NO_GYM_KEY ? (
                  <p>
                    These workouts are not assigned to a gym. <a href={href('gyms')}>Set dates</a>
                  </p>
                ) : (
                  <EquipmentEditor gymId={g.gymKey} templateId={g.templateId} />
                )}
              </div>
            ))}
          </div>
        </section>

        <Joined templateId={templateId} />

        <details className="table-view">
          <summary>Sessions as a table ({series.length})</summary>
          <div className="scroll-x">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Gym</th>
                  <th>Best set</th>
                  {!s.added && <th>e1RM</th>}
                  {anyCalibrated && !s.added && <th>As if at {scaleName}</th>}
                </tr>
              </thead>
              <tbody>
                {[...series].reverse().map((p) => (
                  <tr key={p.workoutId}>
                    <td className="nowrap">{day(p.date)}</td>
                    <td>
                      <GymTag name={gym(p.gymKey).name} color={gym(p.gymKey).color} gymKey={p.gymKey} />
                    </td>
                    <td>
                      {weight(p.topWeight, config.unit)} × {p.reps}
                    </td>
                    {!s.added && <td>{weight(p.e1rm, config.unit)}</td>}
                    {anyCalibrated && !s.added && <td>≈ {weight(p.e1rm * factorOf(p.gymKey), config.unit)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <p className="muted small">Estimated 1RM: {E1RM_FORMULA_LABEL}. {anyCalibrated && 'Weights shown as if at another gym use the load factors above. They are your estimate, not a measurement.'}</p>
      </div>
    </div>
  );
}

/** Copies of an exercise (Hevy's help suggests one per gym) counted as one. */
function Joined({ templateId }: { templateId: string }) {
  const { summaries, duplicates, setConfig } = useApp();
  const [other, setOther] = useState('');
  const s = summaries.find((x) => x.templateId === templateId);
  if (!s) return null;
  const suggested = duplicates.filter((d) => d.from.templateId === templateId || d.into.templateId === templateId);

  function join(from: string, into: string) {
    setConfig((c) => mergeExercise(c, from, into));
    if (from === templateId) go(`/exercise/${encodeURIComponent(into)}`);
  }

  return (
    <section className="joined">
      <h2>Same exercise under two names</h2>
      <p className="muted">If you made a copy of this exercise for another gym, join them here. Their sessions count as one exercise, still split by gym. Hevy is not changed.</p>
      {suggested.map((d) => (
        <div key={d.from.templateId} className="row">
          <span>
            <strong>{d.from.title}</strong> looks like a copy of <strong>{d.into.title}</strong>.
          </span>
          <button className="btn btn-small btn-primary" onClick={() => join(d.from.templateId, d.into.templateId)}>
            Join them
          </button>
          <button className="btn btn-small" onClick={() => setConfig((c) => keepSeparate(c, d.from.templateId))}>
            Keep separate
          </button>
        </div>
      ))}
      {s.joined.map((j) => (
        <div key={j.templateId} className="row">
          <span>
            Includes <strong>{j.title}</strong>.
          </span>
          <button className="btn btn-small" onClick={() => setConfig((c) => keepSeparate(c, j.templateId))}>
            Separate
          </button>
        </div>
      ))}
      <div className="row">
        <label>
          Join another exercise to this one
          <select value={other} onChange={(e) => setOther(e.target.value)}>
            <option value="">Choose an exercise</option>
            {[...summaries]
              .filter((x) => x.templateId !== templateId)
              .sort((a, b) => a.title.localeCompare(b.title))
              .map((x) => (
                <option key={x.templateId} value={x.templateId}>
                  {x.title}
                </option>
              ))}
          </select>
        </label>
        <button
          className="btn"
          disabled={!other}
          onClick={() => {
            join(other, templateId);
            setOther('');
          }}
        >
          Join
        </button>
      </div>
    </section>
  );
}

interface StageProps {
  gyms: GymExerciseRecords[];
  parts: DiscPart[];
  mode: 'raw' | 'effective';
  active?: string | null;
  onActive?: (id: string | null) => void;
  artOf?: string;
  compact?: boolean;
}

/** One field per gym with its records. Two gyms share a disc across the seam; otherwise each field has its own. */
export function Stage({ gyms, parts, mode, active, onActive, artOf, compact }: StageProps) {
  const { config, gym } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => followLight(ref.current), []);
  const best = Math.max(...gyms.map((g) => g[mode].bestWeight?.value ?? 0));
  const shared = gyms.length === 2;

  return (
    <div className={`stage stage-${Math.min(gyms.length, 3)}${compact ? ' stage-compact' : ''}`} ref={ref}>
      {shared && (
        <div className="stage-disc" style={{ viewTransitionName: artOf ? artName(artOf) : undefined }}>
          <Disc parts={parts} maxGrooves={64} active={active} onActive={onActive} label={parts.map((p) => `${p.name}: ${p.sessions.length} sessions`).join('. ')} />
        </div>
      )}
      {gyms.map((g, i) => {
        const info = gym(g.gymKey);
        const rec = g[mode];
        const eff = mode === 'effective' && g.equipment.calibrated && g.scale !== 1;
        return (
          <section key={g.gymKey} className="field" style={fieldVars(info.color)}>
            {!shared && (
              <div className="field-disc" style={{ viewTransitionName: artOf && gyms.length === 1 ? artName(artOf) : undefined }}>
                <Disc parts={[parts[i]]} maxGrooves={64} active={active} onActive={onActive} label={`${info.name}: ${g.sessionCount} sessions`} />
              </div>
            )}
            <div className="field-text">
              <header>
                <h2>{info.name}</h2>
                <p>
                  {g.equipment.machine && <>{g.equipment.machine}. </>}
                  {g.sessionCount === 1 ? '1 session, ' : `${g.sessionCount} sessions, `}
                  <span className="nowrap">{day(g.firstDate)}</span>
                  {g.lastDate !== g.firstDate && (
                    <>
                      {' '}
                      to <span className="nowrap">{day(g.lastDate)}</span>
                    </>
                  )}
                  .
                </p>
              </header>
              <dl>
                <div className="field-best">
                  <dt>Best weight</dt>
                  <dd>
                    {rec.bestWeight ? <Load value={rec.bestWeight.value} of={best} unit={config.unit} approx={eff} /> : '–'}
                    {rec.bestWeight && (
                      <span className="rec-set">
                        {weight(rec.bestWeight.weightKg, config.unit)} × {rec.bestWeight.reps} on <span className="nowrap">{day(rec.bestWeight.date)}</span>
                      </span>
                    )}
                  </dd>
                </div>
                {rec.bestE1rm && (
                  <div>
                    <dt>Best estimated 1RM</dt>
                    <dd>
                      <Rec hit={rec.bestE1rm} unit={config.unit} kind="e1rm" effective={eff} />
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Best set volume</dt>
                  <dd>
                    <Rec hit={rec.bestVolume} unit={config.unit} kind="volume" effective={eff} />
                  </dd>
                </div>
              </dl>
              {mode === 'effective' && !g.equipment.calibrated && g.gymKey !== NO_GYM_KEY && <p className="small">Not compared with the others yet, so this is the logged weight.</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function EquipmentEditor({ gymId, templateId }: { gymId: string; templateId: string }) {
  const { config, setConfig } = useApp();
  const existing = findEquipment(config, gymId, templateId);
  const [open, setOpen] = useState(false);
  const [machine, setMachine] = useState('');
  const [factor, setFactor] = useState('1');
  const [notes, setNotes] = useState('');
  const f = Number(factor.replace(',', '.'));
  const valid = isValidFactor(f) || f === existing?.factor;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const entry: EquipmentEntry = { gymId, templateId, machine: machine.trim(), factor: f, estimated: existing?.estimated && existing.factor === f ? true : undefined, notes: notes.trim() || undefined };
    setConfig((c: Config) => ({ ...c, equipment: [...c.equipment.filter((x) => !(x.gymId === gymId && x.templateId === templateId)), entry] }));
    setOpen(false);
  }
  function remove() {
    setConfig((c: Config) => ({ ...c, equipment: c.equipment.filter((x) => !(x.gymId === gymId && x.templateId === templateId)) }));
    setMachine('');
    setFactor('1');
    setNotes('');
    setOpen(false);
  }

  if (!open) {
    return (
      <div className="equip">
        {existing ? (
          <p>
            <strong>{existing.machine || 'Machine'}</strong>, load factor {num(existing.factor, 3)}
            {existing.estimated && <span className="muted"> (estimated from your sessions)</span>}
            {existing.notes ? <span className="muted">. {existing.notes}</span> : null}
          </p>
        ) : (
          <p className="muted">Machine not described. Load factor 1.0 (logged weight as is).</p>
        )}
        <button
          className="btn btn-small"
          onClick={() => {
            // The factor may have changed since this page opened (see Scale).
            setMachine(existing?.machine ?? '');
            setFactor(String(existing?.factor ?? 1));
            setNotes(existing?.notes ?? '');
            setOpen(true);
          }}
        >
          {existing ? 'Edit machine' : 'Describe machine'}
        </button>
      </div>
    );
  }

  return (
    <form className="equip-form" onSubmit={save}>
      <label>
        Machine name
        <input value={machine} onChange={(e) => setMachine(e.target.value)} placeholder="e.g. Plate-loaded T-bar, cable tower 2:1" />
      </label>
      <label>
        Load factor
        <input inputMode="decimal" value={factor} onChange={(e) => setFactor(e.target.value)} aria-invalid={!valid} aria-describedby={`f-${gymId}`} />
        <span id={`f-${gymId}`} className="hint">
          How much of the logged weight you really move. 1 = all of it; 0.5 for a 2:1 pulley. {valid ? `${weight(20, config.unit)} logged ≈ ${weight(20 * f, config.unit)}.` : 'Use a number above 0 and up to 10.'}
        </span>
      </label>
      <label>
        Notes
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Plates, pin position, seat setting" />
      </label>
      <div className="row">
        <button className="btn btn-primary" type="submit" disabled={!valid}>
          Save machine
        </button>
        <button className="btn" type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
        {existing && (
          <button className="btn btn-danger" type="button" onClick={remove}>
            Remove
          </button>
        )}
      </div>
    </form>
  );
}
