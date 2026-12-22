import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { fieldVars } from '../lib/color';
import { loadWidth } from '../lib/disc';
import { newId, nextGymColor } from '../lib/ids';
import { num } from '../lib/format';
import { assignWorkout } from '../lib/assign';
import type { Gym } from '../lib/types';

export function Gyms() {
  const { config, setConfig, workouts, summaries } = useApp();
  const [name, setName] = useState('');
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of workouts) {
      const a = assignWorkout(w, config);
      const k = a.gymId ?? 'none';
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  }, [workouts, config]);
  const titles = useMemo(() => Object.fromEntries(summaries.map((s) => [s.templateId, s.title])), [summaries]);

  function add(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    setConfig((c) => ({ ...c, gyms: [...c.gyms, { id: newId('gym'), name: n, color: nextGymColor(c.gyms.map((g) => g.color)) }] }));
    setName('');
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Gyms and machines</h1>
        <p>A gym groups workouts. A machine entry says how one exercise loads at one gym. Exercises without an entry count as logged.</p>
      </div>
      <form className="inline-form" onSubmit={add}>
        <label className="sr-only" htmlFor="gym-name">
          Gym name
        </label>
        <input id="gym-name" placeholder="Gym name" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary" type="submit" disabled={!name.trim()}>
          Add gym
        </button>
      </form>
      {config.gyms.length === 0 && <p className="empty">No gyms yet. Add the gym you train at now, and the one you trained at before.</p>}
      <div className="gymlist">
        {config.gyms.map((g) => (
          <GymCard key={g.id} g={g} count={counts.get(g.id) ?? 0} titles={titles} of={Math.max(...config.gyms.map((x) => counts.get(x.id) ?? 0))} />
        ))}
      </div>
      {(counts.get('none') ?? 0) > 0 && config.gyms.length > 0 && (
        <p className="callout">
          {counts.get('none')} workouts have no gym yet. <a href={href('assign')}>Set dates</a>
        </p>
      )}
    </div>
  );
}

function GymCard({ g, count, titles, of }: { g: Gym; count: number; titles: Record<string, string>; of: number }) {
  const { config, setConfig } = useApp();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(g.name);
  const [notes, setNotes] = useState(g.notes ?? '');
  const equipment = config.equipment.filter((e) => e.gymId === g.id);

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setConfig((c) => ({ ...c, gyms: c.gyms.map((x) => (x.id === g.id ? { ...x, name: name.trim(), notes: notes.trim() || undefined } : x)) }));
    setEditing(false);
  }
  function remove() {
    if (!window.confirm(`Delete ${g.name}? Its date rules, machine entries and workout overrides are removed too. Your Hevy workouts are not touched.`)) return;
    setConfig((c) => ({
      ...c,
      gyms: c.gyms.filter((x) => x.id !== g.id),
      rules: c.rules.filter((r) => r.gymId !== g.id),
      equipment: c.equipment.filter((x) => x.gymId !== g.id),
      overrides: Object.fromEntries(Object.entries(c.overrides).filter(([, v]) => v !== g.id)),
    }));
  }

  return (
    <section className="gymcard" style={fieldVars(g.color)}>
      {editing ? (
        <form className="stack-form" onSubmit={save}>
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Notes
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Address, opening hours, anything" />
          </label>
          <div className="row">
            <button className="btn btn-ink" type="submit">
              Save gym
            </button>
            <button className="btn btn-ink" type="button" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <header>
          <h2 style={{ fontStretch: `${loadWidth(of ? count / of : 1)}%` }}>{g.name}</h2>
          <p>{count} workouts</p>
        </header>
      )}
      {g.notes && !editing && <p>{g.notes}</p>}
      {equipment.length > 0 ? (
        <table className="equip-table">
          <thead>
            <tr>
              <th>Exercise</th>
              <th>Machine</th>
              <th>Factor</th>
            </tr>
          </thead>
          <tbody>
            {equipment.map((e) => (
              <tr key={e.templateId}>
                <td>
                  <a href={href('exercise', e.templateId)}>{titles[e.templateId] ?? e.templateId}</a>
                </td>
                <td>{e.machine || 'unnamed'}</td>
                <td>{num(e.factor, 3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>No machines described. Open an exercise to describe the machine you use for it here.</p>
      )}
      {!editing && (
        <div className="row">
            <button className="btn btn-small btn-ink" onClick={() => setEditing(true)}>
              Edit
            </button>
            <button className="btn btn-small btn-ink" onClick={remove}>
              Delete
            </button>
        </div>
      )}
    </section>
  );
}
