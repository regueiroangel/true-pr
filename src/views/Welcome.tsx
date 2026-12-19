import { useApp } from '../state';
import { connectUrl } from '../lib/auth';
import { go, useRoute } from '../router';

const AUTH_ERRORS: Record<string, string> = {
  access_denied: 'You declined access in Hevy. True PR needs to read your workouts to show records.',
  state_mismatch: 'The sign-in link expired or was opened in another browser. Connect again.',
  exchange_failed: 'Hevy did not accept the sign-in. Connect again; if it keeps failing, the app may not be approved for your account yet.',
  not_configured: 'Sign-in is not configured on this server (missing HEVY_CLIENT_ID / HEVY_CLIENT_SECRET).',
  oauth_error: 'Hevy returned an error during sign-in. Connect again.',
};

export function Welcome() {
  const { loadDemo, runSync, sync } = useApp();
  const route = useRoute();
  const err = route.query.get('auth_error');
  const busy = sync.kind === 'syncing';

  return (
    <div className="welcome">
      <section className="hero">
        <div className="hero-copy">
          <h1>Your PR was set on a different machine.</h1>
          <p className="lede">
            Hevy compares every set of an exercise, wherever you lifted it. Change gyms and a 28 kg T-bar row becomes 10 kg on a machine that loads
            differently. True PR keeps records per gym and per machine, so you know which numbers you can actually beat.
          </p>
          {err && (
            <p className="callout callout-error" role="alert">
              {AUTH_ERRORS[err] ?? 'Sign-in failed. Connect again.'}
            </p>
          )}
          <div className="actions">
            <a className={`btn btn-primary${busy ? ' is-disabled' : ''}`} href={connectUrl()}>
              Connect with Hevy
            </a>
            <button
              className="btn"
              disabled={busy}
              onClick={async () => {
                await loadDemo();
                go('/records');
              }}
            >
              Try with sample data
            </button>
            {__DEV_KEY_AVAILABLE__ && (
              <button className="btn" disabled={busy} onClick={() => runSync('devkey', { full: true }).then(() => go('/records'))}>
                Use local API key (dev)
              </button>
            )}
          </div>
          <p className="fine">
            Read-only. True PR asks Hevy for permission to read workouts and exercises, and never writes to your account. Your gyms and settings are saved
            in this browser only.
          </p>
        </div>
        <StackFigure />
      </section>

      <section className="how">
        <h2>Three minutes to set up</h2>
        <ol className="steps">
          <li>
            <strong>Connect.</strong> True PR imports your workouts from Hevy.
          </li>
          <li>
            <strong>Name your gyms and dates.</strong> “Old gym until 7 Sep, new gym from 8 Sep.” True PR spots the day your numbers dropped and suggests it.
          </li>
          <li>
            <strong>See records per gym.</strong> Best weight, best estimated 1RM and best set volume for each gym, side by side. Optionally tell True PR how
            a machine loads (a 2:1 cable is 0.5) to compare effective load.
          </li>
        </ol>
      </section>
    </div>
  );
}

/** Two weight stacks with the pin in different holes: the same "plate 6" is not the same load. */
function StackFigure() {
  const plates = Array.from({ length: 9 });
  return (
    <figure className="stack-figure" aria-hidden="true">
      <svg viewBox="0 0 260 230">
        {[0, 1].map((col) => {
          const x = 20 + col * 130;
          const pin = col === 0 ? 5 : 5;
          return (
            <g key={col}>
              {plates.map((_, i) => (
                <rect key={i} x={x} y={20 + i * 21} width="96" height="17" rx="3" className={i < pin ? 'plate plate-up' : 'plate'} />
              ))}
              <rect x={x + 40} y={20 + pin * 21 + 6} width="66" height="5" rx="2.5" className={col === 0 ? 'pin pin-a' : 'pin pin-b'} />
              <circle cx={x + 106} cy={20 + pin * 21 + 8.5} r="5" className={col === 0 ? 'pin pin-a' : 'pin pin-b'} />
              <text x={x + 48} y={222} textAnchor="middle" className="fig-label">
                {col === 0 ? 'Old gym: 28 kg' : 'New gym: 10 kg'}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
