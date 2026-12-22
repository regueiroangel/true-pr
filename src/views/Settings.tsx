import { useRef, useState } from 'react';
import { useApp } from '../state';
import { parseConfig } from '../lib/storage';
import { connectUrl } from '../lib/auth';
import { E1RM_FORMULA_LABEL } from '../lib/e1rm';

export function Settings() {
  const { config, setConfig, meta, runSync, sync, disconnect, setNotice } = useApp();
  const file = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const busy = sync.kind === 'syncing';
  const source = meta?.source ?? 'hevy';

  function exportConfig() {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `true-pr-setup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importConfig(f: File) {
    try {
      const next = parseConfig(JSON.parse(await f.text()));
      setConfig(() => next);
      setImportError(null);
      setNotice(`Imported ${next.gyms.length} gyms, ${next.rules.length} date ranges and ${next.equipment.length} machines.`);
    } catch (e) {
      setImportError(e instanceof Error ? e.message : 'Could not read that file.');
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Settings</h1>
      </div>

      <section className="settings-block">
        <h2>Data</h2>
        <p>
          {source === 'demo'
            ? 'Showing sample data. Nothing comes from a real account.'
            : `Connected to Hevy${meta?.username ? ` as ${meta.username}` : ''}. ${meta?.workoutCount ?? 0} workouts cached in this browser.`}
          {source !== 'demo' && ' New ones arrive when you open True PR.'}
          {meta?.lastSyncAt ? ` Last sync ${new Date(meta.lastSyncAt).toLocaleString('en-GB')}.` : ''}
        </p>
        <div className="row">
          {source === 'demo' ? (
            <a className="btn btn-primary" href={connectUrl()}>
              Connect with Hevy
            </a>
          ) : (
            <>
              <button className="btn btn-primary" disabled={busy} onClick={() => runSync(source)}>
                Check for new workouts
              </button>
              <button className="btn" disabled={busy} onClick={() => runSync(source, { full: true })}>
                Re-import everything
              </button>
            </>
          )}
        </div>
      </section>

      <section className="settings-block">
        <h2>Units and sets</h2>
        <div className="seg" role="radiogroup" aria-label="Weight unit">
          {(['kg', 'lbs'] as const).map((u) => (
            <button key={u} role="radio" aria-checked={config.unit === u} className={config.unit === u ? 'on' : ''} onClick={() => setConfig((c) => ({ ...c, unit: u }))}>
              {u}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={config.includeWarmups} onChange={(e) => setConfig((c) => ({ ...c, includeWarmups: e.target.checked }))} /> Count warm-up sets in records
        </label>
        <p className="muted small">Estimated 1RM uses {E1RM_FORMULA_LABEL}, the same table Hevy publishes. Above 30 reps it uses 50%.</p>
      </section>

      <section className="settings-block">
        <h2>Back up your setup</h2>
        <p className="muted">Gyms, machines, dates, routines, joined exercises and choices made by hand. Workouts are not included: they come from Hevy.</p>
        <div className="row">
          <button className="btn" onClick={exportConfig}>
            Download setup file
          </button>
          <button className="btn" onClick={() => file.current?.click()}>
            Load setup file
          </button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importConfig(e.target.files[0])} />
        </div>
        {importError && (
          <p className="callout callout-error" role="alert">
            {importError}
          </p>
        )}
      </section>

      <section className="settings-block" id="privacy">
        <h2>Privacy</h2>
        <ul className="plain">
          <li>True PR reads your workouts and exercise list from Hevy (permissions: read workouts, read exercises). It never writes to your Hevy account.</li>
          <li>Workouts and your setup are stored only in this browser (IndexedDB and localStorage). There is no True PR database, no analytics and no tracking.</li>
          <li>
            The True PR server only exchanges the sign-in code with Hevy and refreshes your session. Your refresh token is kept in an HttpOnly cookie in this
            browser; the server stores nothing and logs no tokens.
          </li>
          <li>No data is sold, used for advertising or used to train AI models. Cloudflare hosts the site.</li>
          <li>
            <a href="#/privacy">Full privacy notice</a>
          </li>
          <li>To revoke access at any time, open Hevy, then Profile, Settings, “Apps and AI plugins”.</li>
        </ul>
        <button
          className="btn btn-danger"
          onClick={() => {
            if (window.confirm('Disconnect and delete all True PR data in this browser (workout cache, gyms, machines, date ranges)? Your Hevy account is not touched.')) void disconnect();
          }}
        >
          Disconnect and delete my data
        </button>
      </section>
    </div>
  );
}
