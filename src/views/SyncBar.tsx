import { useApp } from '../state';
import { connectUrl } from '../lib/auth';

export function SyncBar() {
  const { sync, notice, setNotice } = useApp();
  if (sync.kind === 'syncing') {
    const p = sync.progress;
    const pct = p?.total ? Math.min(100, Math.round((p.done / p.total) * 100)) : null;
    return (
      <div className="bar bar-info" role="status" aria-live="polite">
        <span>{p ? p.label : 'Connecting to Hevy…'}</span>
        {pct != null && (
          <span className="progress" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </span>
        )}
        {p?.total ? <span className="muted">{p.done} of {p.total} workouts</span> : null}
      </div>
    );
  }
  if (sync.kind === 'error') {
    return (
      <div className="bar bar-error" role="alert">
        <span>{sync.message}</span>
        {sync.needsConnect && (
          <a className="btn btn-small" href={connectUrl()}>
            Connect again
          </a>
        )}
      </div>
    );
  }
  if (notice) {
    return (
      <div className="bar bar-ok" role="status">
        <span>{notice}</span>
        <button className="link" onClick={() => setNotice(null)} aria-label="Dismiss">
          Dismiss
        </button>
      </div>
    );
  }
  return null;
}
