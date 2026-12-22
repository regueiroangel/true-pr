import { useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { newId, nextGymColor } from '../lib/ids';
import { day } from '../lib/format';
import { DEMO_CHANGE_DATE } from '../lib/demo';

/** The three-minute path for a first-time user. Disappears when done. */
export function Setup() {
  const { config, setConfig, suggestions, summaries, meta } = useApp();
  const [name, setName] = useState('');
  const hasGyms = config.gyms.length > 0;
  const hasRules = config.rules.length > 0 || Object.keys(config.overrides).length > 0;
  const hasEquipment = config.equipment.length > 0;
  if (hasGyms && hasRules && hasEquipment) return null;
  const s = suggestions[0];

  function addGym(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    setConfig((c) => ({ ...c, gyms: [...c.gyms, { id: newId('gym'), name: n, color: nextGymColor(c.gyms.map((g) => g.color)) }] }));
    setName('');
  }

  function fillSample() {
    const now = Date.now();
    const [a, b] = [newId('gym'), newId('gym')];
    setConfig((c) => ({
      ...c,
      gyms: [
        { id: a, name: 'Old gym', color: nextGymColor([]) },
        { id: b, name: 'New gym', color: nextGymColor([nextGymColor([])]) },
      ],
      rules: [
        { id: newId('rule'), gymId: a, from: null, to: '2026-09-07', createdAt: now },
        { id: newId('rule'), gymId: b, from: DEMO_CHANGE_DATE, to: null, createdAt: now + 1 },
      ],
      equipment: [
        { gymId: a, templateId: 'DEMO-CURL', machine: 'Cable tower, 2:1', factor: 0.5 },
        { gymId: b, templateId: 'DEMO-CURL', machine: 'Single pulley', factor: 1 },
      ],
    }));
  }

  return (
    <section className="setup" aria-label="Set up">
      <div className="setup-head">
        <h2>Set up True PR</h2>
        {meta?.source === 'demo' && !hasGyms && (
          <>
            <p>These are sample workouts from someone who changed gyms on {day(DEMO_CHANGE_DATE)}. Follow the steps, or let True PR fill them in.</p>
            <button className="btn btn-primary" onClick={fillSample}>
              Fill in the sample gyms
            </button>
          </>
        )}
      </div>
      <ol className="setup-steps">
        <li className={hasGyms ? 'done' : 'todo'}>
          <div>
            <strong>Add the gyms you have trained at.</strong>
            {hasGyms ? <span> {config.gyms.map((g) => g.name).join(', ')}</span> : null}
          </div>
          {(!hasGyms || config.gyms.length < 2) && (
            <form className="inline-form" onSubmit={addGym}>
              <label className="sr-only" htmlFor="setup-gym">
                Gym name
              </label>
              <input id="setup-gym" placeholder={hasGyms ? 'Another gym, e.g. New gym' : 'Gym name, e.g. Old gym'} value={name} onChange={(e) => setName(e.target.value)} />
              <button className="btn" type="submit" disabled={!name.trim()}>
                Add gym
              </button>
            </form>
          )}
        </li>
        <li className={hasRules ? 'done' : 'todo'}>
          <div>
            <strong>Say when you trained where.</strong>{' '}
            {s && !hasRules ? (
              <span>
                {s.exercises.length} exercises dropped sharply on {day(s.date)}. That often means new equipment.
              </span>
            ) : null}
          </div>
          {!hasRules && (
            <a className="btn" href={href('assign')}>
              Set dates
            </a>
          )}
        </li>
        <li className={hasEquipment ? 'done' : 'todo'}>
          <div>
            <strong>Optional: describe a machine.</strong> Name it and set how it loads (a 2:1 cable is 0.5) to compare effective load across gyms.
          </div>
          {!hasEquipment && summaries[0] && (
            <a className="btn" href={href('exercise', summaries[0].templateId)}>
              Open {summaries[0].title}
            </a>
          )}
        </li>
      </ol>
    </section>
  );
}
