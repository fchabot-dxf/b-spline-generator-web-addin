# bspline-preset-worker

Cloudflare Worker that backs cross-device project sync for the B-Spline
generator palette. Storage is Cloudflare Workers KV. READS are open; a WRITE
(PUT/DELETE `/projects/*`, `/presets/*`) needs the edit password, sent as
`Authorization: Bearer <password>` and checked against the worker secret
`EDIT_PASSWORD` (F35 item 34; scope declared in `src/edit-gate.js` EDIT_GATE:
Connery's `connery:` projects stay open, the other routes are untouched).
3 failed writes per IP per 10 minutes -> 429. Set or change the password,
from this folder:

```
npx wrangler secret put EDIT_PASSWORD
```

Until it is set, project writes answer 503 ("edit password not configured").

Openverse search for the Icon library (`GET /openverse/images`, `src/openverse-route.js`): forwards only
`q, page, page_size (<= 40), license, license_type, category, extension` plus `mature=false`, with the
registered Openverse app's token. Set its two secrets from this folder:

```
npx wrangler secret put OPENVERSE_CLIENT_ID
npx wrangler secret put OPENVERSE_CLIENT_SECRET
```

Until they are set, the route calls Openverse anonymously (a few searches a day).

The weekly boards task (tools/weekly-boards) saves with its own key, never the edit password: header
`X-Weekly-Key` checked against the secret `WEEKLY_KEY` (scope in `src/weekly-gate.js`: PUT
`/projects/weekly ...` with a project JSON only, overwriting a weekly board is allowed; no other name, no
DELETE, no other route). Until it is set, those writes answer 503.

```
npx wrangler secret put WEEKLY_KEY
```

The folder is still named `preset-worker/` for git history continuity, but
the active terminology in the palette UI is "project". The Worker accepts
both `/projects/*` (primary) and `/presets/*` (legacy alias) on the same
KV namespace, so old and new clients hit the same data.

## API

Primary routes (use these from new code):

| Method | Path              | Body          | Response                    |
| ------ | ----------------- | ------------- | --------------------------- |
| GET    | `/projects`       | —             | `{ names: ["a", "b", ...] }` |
| GET    | `/projects/:name` | —             | snapshot JSON or 404        |
| PUT    | `/projects/:name` | snapshot JSON | `{ ok: true, name }`        |
| DELETE | `/projects/:name` | —             | `{ ok: true, name }`        |

Legacy aliases — same KV, same keys, kept for backward compat:

| Method | Path             | Body          | Response                    |
| ------ | ---------------- | ------------- | --------------------------- |
| GET    | `/presets`       | —             | `{ names: ["a", "b", ...] }` |
| GET    | `/presets/:name` | —             | snapshot JSON or 404        |
| PUT    | `/presets/:name` | snapshot JSON | `{ ok: true, name }`        |
| DELETE | `/presets/:name` | —             | `{ ok: true, name }`        |

CORS open to all origins. 10 MB max body size on PUT.

## One-time setup

From this directory:

1. Install wrangler.
   ```
   npm install
   ```
2. Log in to your Cloudflare account. Opens a browser to authorize.
   ```
   npx wrangler login
   ```
3. Create the KV namespace.
   ```
   npx wrangler kv namespace create PRESETS
   ```
   Wrangler prints something like:
   ```
   🌀 Creating namespace with title "bspline-presets-PRESETS"
   ✨ Success!
   Add the following to your configuration file in your kv_namespaces array:
   [[kv_namespaces]]
   binding = "PRESETS"
   id = "abc123def456..."
   ```
4. Open `wrangler.toml`, replace `REPLACE_WITH_KV_ID` with the printed `id`.
5. Deploy.
   ```
   npx wrangler deploy
   ```
   Wrangler prints a `https://bspline-presets.<your-subdomain>.workers.dev`
   URL. **That's your API endpoint.** Save it; the client needs it.

## Smoke test

Replace `<API>` with the URL from step 5:

```bash
# list (empty initially)
curl <API>/projects

# save a project
curl -X PUT <API>/projects/test \
  -H 'Content-Type: application/json' \
  --data '{"P":{"widthIn":7},"preDelta":null,"postDelta":null}'

# load it back
curl <API>/projects/test

# delete
curl -X DELETE <API>/projects/test
```

The legacy `/presets/*` paths still work and hit the same KV — useful if
you have any old clients pointed at them.

## Wiring the client

After deploy, set the API URL on `window` before the palette JS modules run.
Easiest spot: an inline `<script>` near the top of the palette HTML.

```html
<script>
  window.BSPLINE_PRESETS_API_URL = 'https://bspline-presets.YOUR-SUBDOMAIN.workers.dev';
</script>
```

The active client module is
`bspline-frame-builder/b-spline-gen/html/main/cloud-project-manager.js`,
which renders a fullscreen Project Manager modal and calls `/projects/*`.
It reads `window.BSPLINE_PRESETS_API_URL` (env var name unchanged for git
history). If unset, the modal still opens but every fetch shows
"⚠ No API configured" and operations are no-ops.

The Project Manager modal expects these element IDs in the palette HTML
(already present in `bspline_gen_palette.html`):

- `#projectManagerModal` — the modal container
- `#fmCloseBtn` — close button
- `#fmProjectList` — the listbox of saved projects
- `#fmProjectSearch` — filter input
- `#fmProjectName` — the name field
- `#fmBtnSave`, `#fmBtnLoad`, `#fmBtnRename`, `#fmBtnDelete`
- `#fmProjectStatus`, `#fmProjectMsg`

Open triggers (any of these): `#btnOpenProjectManager` (navbar) or any
element with `data-open-projects` (sidebar button).

In `main.js`:

```js
import { bindProjectManager } from './cloud-project-manager.js';
// ...inside the bootstrap, after bindControls(preview):
bindProjectManager(preview);
```


## Local development

```
npx wrangler dev
```

Runs the Worker at `http://localhost:8787` against a local KV simulator.
Useful for iterating without burning deploys. Same API shape as production.

## Costs

For a single-user workflow this fits the Cloudflare Workers free tier:

- 100,000 requests/day free
- 1 GB KV storage free
- 1,000 KV writes/day free, $5/M after
- 10 M KV reads/day free, $0.50/M after

A typical session does maybe 10–50 KV ops; you'd need to be saving presets
constantly to exceed the free tier.

**KV `list()` is the tight one: 1,000 a day.** On 2026-10-06 the live `GET /projects` answered 500 "KV list() limit
exceeded for the day" (every app page load listed; a day of headless probes spent the budget). Since then the
listing is ONE index key (`__index::presets`, `src/presets-index.js`): `GET /projects` and `GET /cam-profiles` cost
one KV read; every PUT/DELETE through the worker updates it (one extra write). The only `list()` left rebuilds the
index when it is missing or older than `INDEX_MAX_AGE_HOURS` (6). A key written outside the worker (wrangler) shows
on the next rebuild -- or delete `__index::presets` to rebuild at once. Local probes never reach this worker
(`bspline_gen_palette.html`: a loopback-served page points at a dead address unless `?realCloud=1`).

**Page views live in D1, not KV (2026-10-11).** `/views/*` used 2 KV writes per counted view + 1 per dropped hit,
and list() on every stats read, against the account-wide 1,000 writes / 1,000 list() a day. They now use the D1
database `PAGE_VIEWS_DB` (schema `migrations/0001_page_views.sql`): zero KV writes, zero KV list(). The old KV
totals (`PAGE_VIEWS`, kept read-only) are folded into D1 once, by the first `/views` request after deploy
(`foldLegacyKv` in `src/pageviews-route.js`: 2 list() + one read per key, additive, marked done in the same D1
transaction; a failed fold retries at most once an hour). The Pen Plotter listing (`GET /projects|/palettes` with
`X-API-Key`) also reads one index key per kind (`__index::projects`, `__index::palettes`) instead of list().

## Deploy steps for the owner (page views -> D1)

From `cloud/preset-worker/`, logged in (`npx wrangler login`):

1. Create the database (once):
   ```
   npx wrangler d1 create page-views
   ```
2. Paste the printed `database_id` into `wrangler.toml`, replacing `REPLACE_WITH_D1_DATABASE_ID`.
3. Create the tables on the real database:
   ```
   npx wrangler d1 migrations apply page-views --remote
   ```
4. Deploy (or merge to main: `.github/workflows/deploy-worker.yml` deploys every push to main that touches this folder):
   ```
   npx wrangler deploy
   ```
5. Check: open `https://<worker>/views/<site>` once -- it folds the old KV totals in and should show the same
   totals as before the deploy. `npx wrangler d1 execute page-views --remote --command "SELECT * FROM pv_meta"`
   shows `done:<time>` once the fold ran.

Do steps 1-3 BEFORE the deploy / the merge to main: with the placeholder id the deploy should fail (the old worker
keeps running), and with the database but no tables every `/views` request errors until step 3.

Local: `npx wrangler d1 execute PAGE_VIEWS_DB --local --file migrations/0001_page_views.sql`, then `npx wrangler dev`.

## What's NOT implemented yet

Listed roughly in order of when you'd add them:

1. **A shared bearer token.** Trivial to add: set a `Worker secret`
   (`npx wrangler secret put PRESETS_TOKEN`), check it in the Worker via
   `request.headers.get('Authorization')`, send it from the client. Stops
   anyone who finds the URL from blowing away your data.
2. **Rate limiting.** Cloudflare's built-in
   [Rate Limiting Rules](https://developers.cloudflare.com/waf/rate-limiting-rules/)
   on the Worker route is the no-code option.
3. **Per-user namespacing.** If this ever becomes multi-user, prefix keys
   with `userId/` and read the userId from a JWT.
4. **Conflict resolution.** Right now, last write wins. KV is eventually
   consistent (~60s), so two devices saving the same name within a minute
   could clobber each other. For a single user this is fine.
5. **Audit log.** Mirror writes to an append-only log (R2 or another KV
   namespace) so you can recover from accidental deletes.
6. **Compression.** PUT bodies above ~10 KB benefit from gzip;
   `CompressionStream` is built into Workers.

Each of these is a small, isolated addition once the basics are confirmed
working — none require a redesign.
