import { useEffect } from 'react';
import { useApp } from './state';
import { go, href, useRoute } from './router';
import { Welcome } from './views/Welcome';
import { Records } from './views/Records';
import { ExerciseView } from './views/Exercise';
import { Gyms } from './views/Gyms';
import { Workouts } from './views/Workouts';
import { Compare } from './views/Compare';
import { Settings } from './views/Settings';
import { Privacy } from './views/Privacy';
import { SyncBar } from './views/SyncBar';
import { Mark } from './views/Logo';
import { Next } from './views/Next';
import { NavIcon } from './views/icons';

const NAV: Array<[string, string]> = [
  ['records', 'Records'],
  ['next', 'Next'],
  ['gyms', 'Gyms'],
  ['compare', 'Compare'],
  ['settings', 'Settings'],
];

export function App() {
  const app = useApp();
  const route = useRoute();
  const section = route.path[0] ?? '';
  const hasData = app.workouts.length > 0;

  // After the OAuth callback the app lands on #/sync: import, then show records.
  useEffect(() => {
    if (!app.ready || section !== 'sync') return;
    void app.runSync('hevy').then(() => go('/records'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.ready, section]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [section, route.path[1]]);

  if (!app.ready) return <div className="boot" aria-busy="true" />;

  let view;
  if (section === 'privacy') view = <Privacy />;
  else if (!hasData || section === '' || section === 'sync') {
    view = hasData && section !== 'sync' ? <Records /> : <Welcome />;
  } else if (section === 'exercise' && route.path[1]) view = <ExerciseView templateId={route.path[1]} />;
  else if (section === 'next') view = <Next />;
  else if (section === 'gyms') view = <Gyms />;
  else if (section === 'workouts' || section === 'assign') view = <Workouts />;
  else if (section === 'compare') view = <Compare />;
  else if (section === 'settings') view = <Settings />;
  else view = <Records />;

  const active = section === 'exercise' || section === '' ? 'records' : section === 'workouts' || section === 'assign' ? 'gyms' : section;

  const onWelcome = section !== 'privacy' && (!hasData || section === 'sync');

  return (
    <div className={`shell${onWelcome ? ' shell-welcome' : ''}${hasData ? ' shell-app' : ''}`}>
      <header className="topbar">
        <a className="brand" href={hasData ? href('records') : '#/'}>
          <Mark size={34} />
          <span>True PR</span>
        </a>
        {hasData && (
          <nav className="nav" aria-label="Main">
            {NAV.map(([key, label]) => (
              <a key={key} href={href(key)} aria-current={active === key ? 'page' : undefined} data-label={label}>
                <NavIcon name={key} />
                <span>{label}</span>
              </a>
            ))}
          </nav>
        )}
      </header>
      <SyncBar />
      <main className="main">{view}</main>
      <footer className="foot">
        <Mark size={72} />
        <p>
          True PR is an independent companion app for Hevy. It is not made, endorsed or operated by Hevy. Your data stays in this browser.
        </p>
        <p className="foot-links">
          <a href={href('privacy')}>Privacy</a>
          <a href="https://github.com/regueiroangel/true-pr">Source code</a>
        </p>
      </footer>
    </div>
  );
}
