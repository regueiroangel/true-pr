/** Public privacy notice (#/privacy): reachable without connecting and without any data. */

// Shown publicly. Fill both in before publishing; until then the page points to the repository.
const CONTACT_NAME = '';
const CONTACT_EMAIL = '';

const ISSUES = 'https://github.com/regueiroangel/true-pr/issues';

export function Privacy() {
  return (
    <div className="page privacy">
      <div className="page-head">
        <h1>Privacy</h1>
        <p>Last updated 28 December 2026.</p>
      </div>

      <section className="settings-block">
        <h2>Who is responsible</h2>
        <p>
          True PR is an independent companion app for Hevy, run by {CONTACT_NAME || 'its developer (GitHub: regueiroangel)'}. It is not made, endorsed or
          operated by Hevy. Contact:{' '}
          {CONTACT_EMAIL ? <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> : <a href={ISSUES}>open an issue on GitHub</a>}.
        </p>
      </section>

      <section className="settings-block">
        <h2>What True PR reads, and why</h2>
        <p>
          When you connect Hevy, True PR asks to read your workouts and your exercise list, and receives your account id, username and profile picture address. It
          uses them only to show your records per gym and machine. To know the gym, it looks at each workout’s date, routine and any hashtag you wrote in its title or
          description. New workouts are read when you open True PR or come back to it. It never writes to your Hevy account.
        </p>
      </section>

      <section className="settings-block">
        <h2>Where it is kept</h2>
        <ul className="plain">
          <li>Workouts, exercises, your account id and username, and your gym setup: only in this browser (IndexedDB and localStorage). There is no True PR database.</li>
          <li>The app itself: a copy of its files stays in this browser so it opens without a connection. It contains no data of yours.</li>
          <li>Pictures you share are drawn in this browser. True PR does not receive them.</li>
          <li>
            Sign-in: three HttpOnly cookies. A one-time state value (10 minutes), the first access token (5 minutes) and the refresh token that keeps you
            connected (90 days, renewed when used). No advertising or analytics cookies.
          </li>
          <li>The True PR server exchanges the sign-in code with Hevy and renews your session. It stores nothing and logs no tokens.</li>
        </ul>
      </section>

      <section className="settings-block">
        <h2>Who receives data</h2>
        <ul className="plain">
          <li>Hevy: your browser requests your own data from Hevy’s API.</li>
          <li>Cloudflare: hosts the site and the sign-in service, so it processes your IP address and request details, possibly outside the EEA.</li>
          <li>Nobody else. Your data is not sold, not used for advertising and not used to train AI models.</li>
        </ul>
      </section>

      <section className="settings-block">
        <h2>Legal basis and how long</h2>
        <p>
          The legal basis is providing the service you ask for (GDPR Article 6(1)(b)). Data stays until you press “Disconnect and delete my data” in
          Settings or clear this site’s data in your browser. If you revoke access in Hevy (Profile, Settings, “Apps and AI plugins”), imported workouts are
          deleted the next time you open True PR; gyms, machines and date ranges you typed stay until you delete them. Choices tied to single
          workouts, routines or joined exercises are deleted with the workouts.
        </p>
      </section>

      <section className="settings-block">
        <h2>Your rights</h2>
        <p>
          You can ask to access, correct, delete, restrict or export your data, and object to its use. You can also complain to your data protection
          authority (in Spain, the AEPD). True PR is for Hevy users aged 16 or over.
        </p>
      </section>
    </div>
  );
}
