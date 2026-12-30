import { useMemo } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { GymSelect } from './GymSelect';
import { Load } from './parts';
import { assignWorkout, localDate, reason } from '../lib/assign';
import { fieldVars } from '../lib/color';
import { day, weight } from '../lib/format';
import { recordsIn } from '../lib/records';
import { ShareButton } from './Share';

/** What the last workout changed, at the gym where it happened. */
export function Latest() {
  const { workouts, rows, config, gym, summaries } = useApp();
  const w = workouts[0];
  const { records, firsts } = useMemo(() => (w ? recordsIn(rows, w.id) : { records: [], firsts: [] }), [rows, w]);
  if (!w || config.gyms.length === 0) return null;
  const a = assignWorkout(w, config);
  const g = gym(a.gymId ?? 'none');
  const title = (id: string) => summaries.find((s) => s.templateId === id)?.title ?? id;
  const { unit } = config;

  return (
    <section className="latest" style={fieldVars(g.color)} aria-label="Last workout">
      <div className="latest-head">
        <p>
          Last workout, <span className="nowrap">{day(localDate(w.start_time))}</span>
        </p>
        <h2>{w.title}</h2>
        <GymSelect w={w} id="latest-gym" label="Gym of the last workout" />
        <p className="small">{reason(a)}. Wrong gym? Choose another here.</p>
      </div>
      {records.length > 0 ? (
        <ul className="latest-records">
          {records.map((r) => (
            <li key={r.templateId}>
              <a href={href('exercise', r.templateId)}>{title(r.templateId)}</a>
              <span>
                <Load value={r.weightKg} of={r.weightKg} unit={unit} /> <span className="latest-reps">× {r.reps}</span>
              </span>
              <p>
                {r.kind === 'weight'
                  ? `Heaviest set ${r.anywhere ? 'at any gym' : 'here'}. Before: ${weight(r.before, unit)}.`
                  : `Best estimated 1RM ${r.anywhere ? 'at any gym' : 'here'}: ${weight(r.value, unit)}. Before: ${weight(r.before, unit)}.`}
                {r.hiddenBy != null && ` One record for all gyms would hide it behind ${weight(r.hiddenBy, unit)}.`}
              </p>
              <ShareFor id={r.templateId} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="latest-none">{firsts.length > 0 ? `First time here for ${firsts.map(title).join(', ')}. That is the mark to beat.` : 'No new records here this time.'}</p>
      )}
    </section>
  );
}

function ShareFor({ id }: { id: string }) {
  const s = useApp().summaries.find((x) => x.templateId === id);
  return s ? <ShareButton s={s} className="btn btn-small btn-ink" /> : null;
}
