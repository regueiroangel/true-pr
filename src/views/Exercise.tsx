import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { GymTag, Rec } from './parts';
import { HistoryChart } from './Chart';
import { NO_GYM_KEY, sessionSeries, type GymExerciseRecords } from '../lib/records';
import { findEquipment, isValidFactor } from '../lib/effective';
import { day, num, weight } from '../lib/format';
import { E1RM_FORMULA_LABEL } from '../lib/e1rm';
import type { Config, EquipmentEntry } from '../lib/types';

export function ExerciseView({ templateId }: { templateId: string }) {
  const { summaries, rows, config, gym } = useApp();
  const s = summaries.find((x) => x.templateId === templateId);
  const [mode, setMode] = useState<'raw' | 'effective'>('raw');
  const series = useMemo(() => sessionSeries(rows, templateId), [rows, templateId]);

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
  const factorOf = (k: string) => s.byGym.find((g) => g.gymKey === k)?.equipment.factor ?? 1;
  const points = series.map((p) => ({ ...p, value: mode === 'effective' ? p.e1rm * factorOf(p.gymKey) : p.e1rm }));

  return (
    <div className="page">
      <p className="crumb">
        <a href={href('records')}>Records</a>
      </p>
      <div className="page-head">
        <h1>{s.title}</h1>
        <p className="muted">
          {s.byGym.length === 1 ? 'Done at one gym.' : `Done at ${s.byGym.length} gyms. Records below are kept apart.`}
        </p>
      </div>

      <div className="seg" role="radiogroup" aria-label="Load shown">
        <button role="radio" aria-checked={mode === 'raw'} className={mode === 'raw' ? 'on' : ''} onClick={() => setMode('raw')}>
          Logged weight
        </button>
        <button role="radio" aria-checked={mode === 'effective'} className={mode === 'effective' ? 'on' : ''} onClick={() => setMode('effective')} disabled={!anyCalibrated}>
          Effective load (your estimate)
        </button>
      </div>
      {!anyCalibrated && <p className="muted small">Set a load factor for a machine below to see effective load.</p>}

      <HistoryChart points={points} gym={gym} unit={config.unit} label={`Best estimated 1RM per session (${config.unit}${mode === 'effective' ? ', effective' : ''})`} />

      <div className="gympanels">
        {s.byGym.map((g) => (
          <GymPanel key={g.gymKey} g={g} mode={mode} />
        ))}
      </div>

      <details className="table-view">
        <summary>Sessions as a table ({series.length})</summary>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Gym</th>
              <th>Best set</th>
              <th>e1RM</th>
              {anyCalibrated && <th>Effective e1RM</th>}
            </tr>
          </thead>
          <tbody>
            {[...series].reverse().map((p) => (
              <tr key={p.workoutId}>
                <td>{day(p.date)}</td>
                <td>{gym(p.gymKey).name}</td>
                <td>
                  {weight(p.topWeight, config.unit)} × {p.reps}
                </td>
                <td>{weight(p.e1rm, config.unit)}</td>
                {anyCalibrated && <td>≈ {weight(p.e1rm * factorOf(p.gymKey), config.unit)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <p className="muted small">Estimated 1RM: {E1RM_FORMULA_LABEL}. Effective load = logged weight × the factor you set. It is your estimate, not a measurement.</p>
    </div>
  );
}

function GymPanel({ g, mode }: { g: GymExerciseRecords; mode: 'raw' | 'effective' }) {
  const { config, gym } = useApp();
  const info = gym(g.gymKey);
  const rec = mode === 'effective' ? g.effective : g.raw;
  const eff = mode === 'effective' && g.equipment.calibrated && g.equipment.factor !== 1;
  return (
    <section className="gympanel" style={{ ['--gym' as string]: info.color }}>
      <header>
        <GymTag name={info.name} color={info.color} gymKey={g.gymKey} />
        <span className="muted small">
          {g.sessionCount} sessions, {day(g.firstDate)} to {day(g.lastDate)}
        </span>
      </header>
      <dl className="records">
        <div>
          <dt>Best weight</dt>
          <dd>
            <Rec hit={rec.bestWeight} unit={config.unit} kind="weight" effective={eff} />
          </dd>
        </div>
        <div>
          <dt>Best estimated 1RM</dt>
          <dd>
            <Rec hit={rec.bestE1rm} unit={config.unit} kind="e1rm" effective={eff} />
          </dd>
        </div>
        <div>
          <dt>Best set volume</dt>
          <dd>
            <Rec hit={rec.bestVolume} unit={config.unit} kind="volume" effective={eff} />
          </dd>
        </div>
      </dl>
      {mode === 'effective' && !g.equipment.calibrated && g.gymKey !== NO_GYM_KEY && (
        <p className="muted small">No factor set here, so effective = logged (1.0). Set one below to compare.</p>
      )}
      {g.gymKey === NO_GYM_KEY ? (
        <p className="muted small">
          These workouts are not assigned to a gym. <a href={href('assign')}>Set dates</a>
        </p>
      ) : (
        <EquipmentEditor gymId={g.gymKey} templateId={g.templateId} />
      )}
    </section>
  );
}

export function EquipmentEditor({ gymId, templateId }: { gymId: string; templateId: string }) {
  const { config, setConfig } = useApp();
  const existing = findEquipment(config, gymId, templateId);
  const [open, setOpen] = useState(false);
  const [machine, setMachine] = useState(existing?.machine ?? '');
  const [factor, setFactor] = useState(existing ? String(existing.factor) : '1');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const f = Number(factor.replace(',', '.'));
  const valid = isValidFactor(f);

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const entry: EquipmentEntry = { gymId, templateId, machine: machine.trim(), factor: f, notes: notes.trim() || undefined };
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
            {existing.notes ? <span className="muted">. {existing.notes}</span> : null}
          </p>
        ) : (
          <p className="muted small">Machine not described. Load factor 1.0 (logged weight as is).</p>
        )}
        <button className="btn btn-small" onClick={() => setOpen(true)}>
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
          Effective kg = logged kg × factor. 1.0 = as logged; 0.5 for a 2:1 pulley. {valid ? `${weight(20, config.unit)} logged ≈ ${weight(20 * f, config.unit)}.` : 'Use a number above 0 and up to 10.'}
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
