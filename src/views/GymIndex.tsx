import { useMemo } from 'react';
import { useApp } from '../state';
import { fieldVars } from '../lib/color';
import { compareGyms, index } from '../lib/difference';

/**
 * The difference index in one glance: 100 kg at another gym next to what takes the same effort where you train now.
 * One bar per other gym, each side as wide as its number. Gyms without enough shared machine sessions are left out.
 */
export function GymIndex() {
  const { summaries, rows, config, gym, home } = useApp();
  const list = useMemo(() => {
    if (!home) return [];
    const seen = new Set(summaries.flatMap((s) => s.byGym.map((g) => g.gymKey)));
    return config.gyms
      .filter((g) => g.id !== home && seen.has(g.id))
      .flatMap((g) => {
        const { typical, machines } = compareGyms(summaries, rows, g.id, home);
        const ratio = typical?.ratio ?? machines[0]?.ratio;
        return ratio ? [{ key: g.id, ratio, machines }] : [];
      });
  }, [summaries, rows, config.gyms, home]);
  if (!home || list.length === 0) return null;
  const here = gym(home);

  return (
    <section className="gymindex" aria-labelledby="gymindex-title">
      <h2 id="gymindex-title">Gym index</h2>
      <ul>
        {list.map(({ key, ratio, machines }) => {
          const there = gym(key);
          const [least, most] = [index(machines[0].ratio), index(machines[machines.length - 1].ratio)];
          return (
            <li key={key}>
              <a href={`#/compare?a=${encodeURIComponent(key)}&b=${encodeURIComponent(home)}`}>
                <span className="gymindex-bar">
                  <Side name={there.name} color={there.color} value="100" grow={1} />
                  <Side name={here.name} color={here.color} value={index(ratio)} grow={ratio} />
                </span>
                <span className="gymindex-say">
                  Same effort, different numbers: {machines.length > 1 ? 'on a typical machine' : `on ${machines[0].title}`}, 100 {config.unit} at {there.name} feel like about {index(ratio)} {config.unit} at {here.name}.
                  {least !== most && ` From ${least} to ${most} depending on the machine.`} <u>See each machine</u>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Side({ name, color, value, grow }: { name: string; color: string; value: string; grow: number }) {
  const { unit } = useApp().config;
  return (
    <span className="gymindex-side" style={{ ...fieldVars(color), flexGrow: grow }}>
      <span className="gymindex-name">{name}</span>
      <span className="load">
        {value}
        <span className="load-unit"> {unit}</span>
      </span>
    </span>
  );
}
