# Publish True PR

True PR runs on one Cloudflare Worker: static files plus the sign-in service in `server/`. The free plan is enough. Settings are in `wrangler.jsonc`; to publish your own copy, change the `name`, the route and `SITE` in `src/views/Share.tsx`.

1. In [developers.hevy.com/apps](https://developers.hevy.com/apps), give the app the scopes `read-workout` and `read-exercise`, and the redirect URI `https://<your-domain>/api/auth/callback`.
2. Put the Client ID and the Client secret in `.env` (see `.env.example`).
3. Publish:

```sh
npx wrangler login
npm run release
```

`npm run release` runs the tests, builds, uploads the site together with both secrets, and checks the published site from outside. If something fails before the upload, nothing is published.

```sh
npm run smoke            # check the published site without publishing
npx wrangler rollback    # back to the previous version
```

Keep Cloudflare Web Analytics off: the privacy notice says there is no analytics.
