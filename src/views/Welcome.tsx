import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { connectUrl } from '../lib/auth';
import { go, useRoute } from '../router';
import { DEMO_CHANGE_DATE, demoWorkouts } from '../lib/demo';
import { discParts, type DiscPart } from '../lib/disc';
import { flattenSets, sessionSeries, summarizeExercises } from '../lib/records';
import { GYM_COLORS, NO_GYM_COLOR } from '../lib/ids';
import { emptyConfig } from '../lib/types';
import { fieldVars } from '../lib/color';
import { Disc, fieldBackground } from './Disc';
import { Load } from './parts';
import { followLight } from './light';

const AUTH_ERRORS: Record<string, string> = {
  access_denied: 'You declined access in Hevy. True PR needs to read your workouts to show records.',
  state_mismatch: 'The sign-in link expired or was opened in another browser. Connect again.',
  exchange_failed: 'Hevy did not accept the sign-in. Connect again; if it keeps failing, the app may not be approved for your account yet.',
  not_configured: 'Sign-in is not configured on this server (missing HEVY_CLIENT_ID / HEVY_CLIENT_SECRET).',
  oauth_error: 'Hevy returned an error during sign-in. Connect again.',
};

/** The T-bar row of the sample account, run through the same code as real workouts. */
function sampleRow(): DiscPart[] {
  const gyms = [
    { id: 'old', name: 'Old gym', color: GYM_COLORS[0] },
    { id: 'new', name: 'New gym', color: GYM_COLORS[1] },
  ];
  const config = {
    ...emptyConfig(),
    gyms,
    rules: [
      { id: 'a', gymId: 'old', from: null, to: '2026-09-07', createdAt: 0 },
      { id: 'b', gymId: 'new', from: DEMO_CHANGE_DATE, to: null, createdAt: 1 },
    ],
  };
  const rows = flattenSets(demoWorkouts(), config).filter((r) => r.templateId === 'DEMO-TBAR');
  const [s] = summarizeExercises(rows, config);
  return discParts([...s.byGym].reverse(), sessionSeries(rows, 'DEMO-TBAR'), (k) => gyms.find((g) => g.id === k)!);
}
const OLD_KG = 32.5;

export function Welcome() {
  const { loadDemo, runSync, sync, meta } = useApp();
  const emptyAccount = meta?.source === 'hevy' && meta.workoutCount === 0;
  const route = useRoute();
  const err = route.query.get('auth_error');
  const busy = sync.kind === 'syncing';
  const parts = useMemo(sampleRow, []);
  const three: DiscPart[] = [parts[0], { ...parts[0], key: 'third', color: GYM_COLORS[2], ratio: 0.45, ghost: 0.9 }, { ...parts[1], ratio: 0.62 }];
  const newKg = parts[1].ratio * OLD_KG;

  // Opens as the one record a tracker shows, then splits into the two it really is.
  const [split, setSplit] = useState(false);
  const stage = useRef<HTMLElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setSplit(true), 900);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => followLight(stage.current), []);

  const shown = split ? parts : [parts[0], { ...parts[1], color: parts[0].color, ratio: 1 }];

  return (
    <div className="welcome">
      <section className={`hero${split ? ' is-split' : ''}`} ref={stage} style={{ ['--old' as string]: parts[0].color, ['--new' as string]: parts[1].color }}>
        <h1>Your PR was set on a different machine.</h1>
        <div className="hero-disc">
          <Disc parts={shown} maxGrooves={42} label="A T-bar row drawn as a disc. The left half, the old gym, has a best of 32.5 kg. The right half, the new gym, has a best of 12.5 kg and is much smaller." />
        </div>
        <div className="hero-old">
          <Load value={OLD_KG} of={OLD_KG} unit="kg" />
          <p>{split ? 'T-bar row at the old gym' : 'T-bar row, all gyms in one record'}</p>
          <button className="btn btn-ink" onClick={() => setSplit((v) => !v)}>
            {split ? 'Show it as one record' : 'Split it by gym'}
          </button>
        </div>
        <div className="hero-new" aria-hidden={!split}>
          <Load value={newKg} of={OLD_KG} unit="kg" />
          <p>T-bar row at the new gym</p>
        </div>
        <div className="hero-copy">
          <p className="lede">
            Hevy compares every set of an exercise, wherever you lifted it. Change gyms and the same row, on a machine that loads differently, can never beat
            your old number. True PR keeps records per gym and per machine, so you know which ones you can actually beat.
          </p>
          {err && (
            <p className="callout callout-error" role="alert">
              {AUTH_ERRORS[err] ?? 'Sign-in failed. Connect again.'}
            </p>
          )}
          {emptyAccount && (
            <p className="callout" role="status">
              You are connected, but your Hevy account has no workouts yet. Log one in Hevy and come back: it will be here. Until then, try the sample data.
            </p>
          )}
          <div className="actions">
            <a className={`btn btn-primary${busy ? ' is-disabled' : ''}`} href={connectUrl()}>
              Connect with Hevy
            </a>
            <button
              className="btn btn-ink"
              disabled={busy}
              onClick={async () => {
                await loadDemo();
                go('/records');
              }}
            >
              Try with sample data
            </button>
            {__DEV_KEY_AVAILABLE__ && (
              <button className="btn btn-ink" disabled={busy} onClick={() => runSync('devkey', { full: true }).then(() => go('/records'))}>
                Use local API key (dev)
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="how">
        <h2>Name your gym once. Then just train.</h2>
        <ol className="steps">
          <li>
            <div className="step-art" style={fieldVars(NO_GYM_COLOR)}>
              <Disc parts={[{ ...parts[0], color: NO_GYM_COLOR }]} maxGrooves={18} />
            </div>
            <h3>Connect</h3>
            <p>True PR imports your workouts from Hevy. Every session becomes a groove, the first one nearest the hole.</p>
          </li>
          <li>
            <div className="step-art" style={{ background: fieldBackground(parts) }}>
              <Disc parts={parts} maxGrooves={18} />
            </div>
            <h3>Name your gyms</h3>
            <p>True PR finds the day your machine numbers jumped and asks if you moved. Two names and one button split your whole history.</p>
          </li>
          <li>
            <div className="step-art" style={{ background: fieldBackground(three) }}>
              <Disc parts={three} maxGrooves={18} />
            </div>
            <h3>Keep logging in Hevy</h3>
            <p>
              New workouts arrive when you open True PR, already in the right gym. The Next page then lists the sets that would be a record there. Away for a day?
              Add a hashtag like #hotelgym in Hevy.
            </p>
          </li>
        </ol>
      </section>

      <section className="promise">
        <h2>Read-only, and it stays here</h2>
        <p>
          True PR asks Hevy for permission to read workouts and exercises, and never writes to your account. Your gyms and settings are saved in this browser
          only. Your data goes to no one else: Hevy provides it and Cloudflare hosts the site. <a href="#/privacy">Privacy notice</a>.
        </p>
      </section>
    </div>
  );
}
