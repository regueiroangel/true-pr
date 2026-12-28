import { Component, type ReactNode } from 'react';
import { clearCache } from '../lib/storage';

/** If a view throws, say so and offer a way out, instead of a blank page. */
export class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="shell">
        <main className="main">
          <div className="page">
            <div className="page-head">
              <h1>Something broke on this page</h1>
              <p>Reload to try again. If it keeps happening, delete the workouts kept in this browser and connect again. Your gyms stay, and Hevy is not touched.</p>
            </div>
            <div className="row">
              <button className="btn btn-primary" onClick={() => window.location.assign('/')}>
                Reload
              </button>
              <button className="btn" onClick={() => void clearCache().finally(() => window.location.assign('/'))}>
                Delete imported workouts
              </button>
              <a className="btn" href="https://github.com/regueiroangel/true-pr/issues">
                Report it
              </a>
            </div>
          </div>
        </main>
      </div>
    );
  }
}
