import { useApp } from '../state';
import { NO_GYM } from '../lib/types';
import { assignWorkout } from '../lib/assign';
import type { HevyWorkout } from '../lib/types';

/** The gym of one workout. Choosing here beats every automatic signal. */
export function GymSelect({ w, label, id }: { w: HevyWorkout; label: string; id: string }) {
  const { config, setConfig, gym } = useApp();
  const byHand = config.overrides[w.id] !== undefined;
  const auto = assignWorkout(w, { ...config, overrides: {} });

  function choose(value: string) {
    setConfig((c) => {
      const overrides = { ...c.overrides };
      if (value === '') delete overrides[w.id];
      else overrides[w.id] = value;
      return { ...c, overrides };
    });
  }

  return (
    <>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="gymselect"
        value={config.overrides[w.id] ?? ''}
        onChange={(e) => choose(e.target.value)}
        style={{ ['--gym' as string]: gym(assignWorkout(w, config).gymId ?? 'none').color }}
      >
        <option value="">{`${byHand ? 'Automatic: ' : ''}${auto.gymId ? gym(auto.gymId).name : 'No gym yet'}`}</option>
        {config.gyms
          .filter((g) => byHand || g.id !== auto.gymId)
          .map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        <option value={NO_GYM}>No gym</option>
      </select>
    </>
  );
}
