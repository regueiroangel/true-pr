import { useMemo } from 'react';
import { useApp } from '../state';
import { fieldVars } from '../lib/color';
import { compareEach, gymIndex, index } from '../lib/difference';

/**
 * The difference index in one glance: 100 kg at another gym next to what takes the same effort where you train now.
 * One small link per other gym; Compare has the detail. Gyms without enough shared machine sessions are left out.
 */
export function GymIndex() {
  const { summaries, rows, config, gym, home } = useApp();
  const list = useMemo(() => {
    if (!home) return [];
    const seen = new Set(summaries.flatMap((s) => s.byGym.map((g) => g.gymKey)));
    const others = config.gyms.map((g) => g.id).filter((id) => id !== home && seen.has(id));
    return compareEach(summaries, rows, others, home).flatMap(({ key, result }) => {
      const ratio = gymIndex(result)?.ratio;
      return ratio ? [{ key, ratio }] : [];
    });
  }, [summaries, rows, config.gyms, home]);
  if (!home || list.length === 0) return null;

  return (
    <section className="gymindex" aria-labelledby="gymindex-title">
      <h2 id="gymindex-title">Gym index</h2>
      {list.map(({ key, ratio }) => (
        <a key={key} href={`#/compare?a=${encodeURIComponent(key)}&b=${encodeURIComponent(home)}`} title="Same effort on a typical machine. See each machine">
          <Side name={gym(key).name} color={gym(key).color} value="100" />
          <span className="sr-only"> feels like </span>
          <Side name={gym(home).name} color={gym(home).color} value={index(ratio)} />
        </a>
      ))}
    </section>
  );
}

function Side({ name, color, value }: { name: string; color: string; value: string }) {
  const { unit } = useApp().config;
  return (
    <span className="gymindex-side" style={fieldVars(color)}>
      {name}{' '}
      <strong>
        {value} {unit}
      </strong>
    </span>
  );
}
