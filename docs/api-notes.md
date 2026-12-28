# API notes: every Hevy endpoint True PR calls

Source: `docs/hevy-openapi.json` (fetched 2026-12-19, `info.version` 0.0.1) and the developer portal (see `docs/facts.md`). True PR is **read-only**: it never calls POST, PUT or DELETE on the Hevy API.

## OAuth (server side, `server/auth.ts`)

### 1. Authorize (browser redirect)

```
GET https://hevy.com/oauth/authorize?client_id=CLIENT_ID&redirect_uri=REDIRECT_URI&state=RANDOM
```

- `state`: 24 random bytes, base64url, also stored in an HttpOnly cookie `tp_state` (10 min) and compared on return.
- No `scope` parameter: scopes are set on the app in the portal. **Configure the app with `read-workout` and `read-exercise` only.**
- Return: `REDIRECT_URI?code=CODE&state=RANDOM` or `?error=access_denied`.

### 2. Exchange code (server to Hevy)

```
POST https://hevy.com/api/token
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code&code=CODE&client_id=CLIENT_ID&client_secret=CLIENT_SECRET
```

```json
{ "access_token": "…", "token_type": "Bearer", "expires_in": 3600, "refresh_token": "…",
  "user_id": "uuid", "username": "jane_lifts", "profile_pic": "https://… or null" }
```

The docs' example sends no `redirect_uri` in the exchange; True PR follows the example. If Hevy ever rejects the exchange for a missing `redirect_uri`, add it there (one line).

### 3. Refresh (server to Hevy)

```
POST https://hevy.com/api/token
grant_type=refresh_token&refresh_token=REFRESH_TOKEN&client_id=CLIENT_ID&client_secret=CLIENT_SECRET
```

Same response shape, without `username`/`profile_pic`. `user_id` tells True PR when another account has signed in on the same browser, so two histories are never mixed. Refresh tokens are single-use: True PR rotates the `tp_rt` cookie on every refresh and the browser collapses concurrent refreshes into one request.

### 4. Errors

`400 invalid_grant` on a refresh means access ended: the browser deletes the imported data. `401 invalid_client` means the server's own secret is wrong: the user stays connected and nothing is deleted.

## Data (browser to `https://api.hevyapp.com`, header `Authorization: Bearer ACCESS_TOKEN`)

CORS allows this directly (`access-control-allow-origin: *`, `Authorization` allowed).

### GET /v1/workouts/count (scope `read-workout`)

```json
{ "workout_count": 42 }
```

Used for the progress bar and to skip paging on an empty account.

### GET /v1/workouts?page=N&pageSize=10 (scope `read-workout`)

`pageSize` maximum is 10; larger values return `400 Invalid page size`.

```json
{ "page": 1, "page_count": 5, "workouts": [ Workout ] }
```

```text
Workout   { id, title, routine_id|null, description|null, start_time, end_time, updated_at, created_at, media[], exercises[] }
exercise  { index, title, notes|null (deprecated), pinned_notes[], exercise_template_id, superset_id|null, sets[] }
set       { index, type: normal|warmup|dropset|failure, weight_kg|null, reps|null, distance_meters|null,
            duration_seconds|null, rpe|null, custom_metric|null }
```

True PR also reads `start_time`, `routine_id` and hashtags in `title` and `description` to know the gym. There is no gym field.

True PR pages from 1 to `page_count`, dedupes by `id`, and treats a 404 past the end as "no more pages".

### GET /v1/workouts/events?page=N&pageSize=10&since=ISO (scope `read-workout`)

```json
{ "page": 1, "page_count": 1, "events": [
  { "type": "updated", "workout": Workout },
  { "type": "deleted", "id": "uuid", "deleted_at": "ISO" } ] }
```

Events are newest first. True PR applies them oldest first over its cached copy. Called when the app opens and when its tab becomes visible again, at most every 2 minutes. `since` = start of the previous sync minus 10 minutes (re-applying an event is harmless).

### GET /v1/exercise_templates?page=N&pageSize=100 (scope `read-exercise`)

```json
{ "page": 1, "page_count": 5, "exercise_templates": [
  { "id": "08A2974E", "title": "T Bar Row", "type": "weight_reps", "primary_muscle_group": "upper_back",
    "secondary_muscle_groups": ["lats"], "equipment": "machine", "is_custom": false, "thumbnail_url": "…" } ] }
```

Used for the equipment category label and for `is_custom`, which marks possible copies of an exercise. If it fails (e.g. the app lacks `read-exercise`), True PR keeps going with exercise titles from the workouts.

## Endpoints deliberately not used

- `GET /v1/exercise_history/{templateId}`: the same sets are already in the workouts; calling it per exercise would cost one request per exercise.
- `GET /v1/user/info` (needs `read-profile`): only useful for the weight unit; True PR offers a kg/lbs switch instead of asking for another scope.
- Pinned notes, routines, folders, body measurements, all write endpoints: not needed. Pinned notes would be visible to the user in Hevy, so True PR never writes them.

## Errors

| Status | Meaning in True PR |
|---|---|
| 400 | Bad page size (should never happen: constant 10/100) |
| 401 | Access token expired: refresh once, retry; if refresh fails, ask to connect again |
| 403 | Missing scope: message names the endpoint |
| 404 | Past the last page: stop paging |
| 5xx, no network | Retry after 1 s and 4 s, then show the error |
| 429 | Rate limit (no `Retry-After`): wait 5 s, 20 s, 60 s, then show "wait a few minutes" |
