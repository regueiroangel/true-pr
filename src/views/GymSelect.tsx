import { useApp } from '../state';
import { NO_GYM } from '../lib/types';
import { assignWorkout } from '../lib/assign';
import { fieldVars, inkOn } from '../lib/color';
import type { HevyWorkout } from '../lib/types';

export interface GymOption {
  value: string;
  label: string;
  color: string;
}

/**
 * A choice of gym. Closed, it shows the colour of the gym beside its name; open, every gym is a field of its colour
 * where the browser can draw it. It is a plain select underneath, so phones and screen readers use what they know.
 */
export function GymPicker({ options, value, onChange, id }: { options: GymOption[]; value: string; onChange: (value: string) => void; id?: string }) {
  const now = options.find((o) => o.value === value) ?? options[0];
  return (
    <select id={id} className="gymselect" value={value} onChange={(e) => onChange(e.target.value)} style={now && { ['--now' as string]: now.color, ['--now-ink' as string]: inkOn(now.color) }}>
      {options.map((o) => (
        <option key={o.value} value={o.value} style={fieldVars(o.color)}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** Gyms as options, in the order they were added. */
export const gymOptions = (gyms: Array<{ id: string; name: string; color: string }>): GymOption[] => gyms.map((g) => ({ value: g.id, label: g.name, color: g.color }));

/** The gym of one workout. Choosing here beats every automatic signal. */
export function GymSelect({ w, label, id }: { w: HevyWorkout; label: string; id: string }) {
  const { config, setConfig, gym } = useApp();
  const byHand = config.overrides[w.id] !== undefined;
  const auto = gym(assignWorkout(w, { ...config, overrides: {} }).gymId ?? 'none');
  const isGym = config.gyms.some((g) => g.id === auto.id);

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
      <GymPicker
        id={id}
        value={config.overrides[w.id] ?? ''}
        onChange={choose}
        options={[
          ...(byHand ? [] : [{ value: '', label: isGym ? auto.name : 'No gym yet', color: auto.color }]),
          ...gymOptions(config.gyms.filter((g) => byHand || g.id !== auto.id)),
          { value: NO_GYM, label: 'No gym', color: gym('none').color },
          ...(byHand ? [{ value: '', label: `Automatic (${isGym ? auto.name : 'no gym yet'})`, color: auto.color }] : []),
        ]}
      />
    </>
  );
}
