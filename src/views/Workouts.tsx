import { useState } from 'react';
import { useApp } from '../state';
import { GymSelect } from './GymSelect';
import { href } from '../router';
import { assignWorkout, localDate, reason } from '../lib/assign';
import { day } from '../lib/format';

/** Every workout, its gym and why. The place to correct one. */
export function Workouts() {
  const { config, setConfig, workouts } = useApp();
  const [showAll, setShowAll] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const assigned = workouts.map((w) => ({ w, a: assignWorkout(w, config), date: localDate(w.start_time) }));
  const unassigned = assigned.filter((x) => x.a.gymId == null).length;
  const listed = onlyMissing && unassigned > 0 ? assigned.filter((x) => x.a.gymId == null) : assigned;
  const shown = showAll ? listed : listed.slice(0, 40);

  return (
    <div className="page">
      <p className="crumb">
        <a href={href('gyms')}>Gyms</a>
      </p>
      <div className="page-head">
        <h1>Every workout and its gym</h1>
        <p>Change one here if True PR got it wrong. Your choice wins over the date, the hashtag and the routine.</p>
      </div>
      {unassigned > 0 && (
        <label className="check">
          <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} /> Only workouts without a gym ({unassigned})
        </label>
      )}
      <section className="wlist">
        <p className="muted">
          {workouts.length - unassigned} of {workouts.length} assigned.
          {Object.keys(config.overrides).length > 0 && (
            <>
              {' '}
              {Object.keys(config.overrides).length} set by hand.{' '}
              <button className="link" onClick={() => setConfig((c) => ({ ...c, overrides: {} }))}>
                Clear choices made by hand
              </button>
            </>
          )}
        </p>
        <table className="wtable">
          <thead>
            <tr>
              <th>Date</th>
              <th>Workout</th>
              <th>Gym</th>
              <th>Why</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ w, a, date }) => (
              <tr key={w.id}>
                <td className="nowrap">{day(date)}</td>
                <td>{w.title}</td>
                <td>
                  <GymSelect w={w} id={`ov-${w.id}`} label={`Gym for ${w.title} on ${day(date)}`} />
                </td>
                <td className="why small">{reason(a)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!showAll && listed.length > shown.length && (
          <button className="btn" onClick={() => setShowAll(true)}>
            Show all {listed.length} workouts
          </button>
        )}
      </section>
    </div>
  );
}
