# Vashabid

Next.js 16 app with [Payload CMS 3](https://payloadcms.com) and PostgreSQL.

## Prerequisites

- Dev container: Docker and a Dev Container-compatible client such as VS Code or GitHub Codespaces
- Host development: Node.js 24 LTS, pnpm 11, and Docker

## Dev container (recommended)

1. Open the repository in a Dev Container-compatible client. In VS Code, run **Dev Containers: Reopen in Container**.

2. Wait for the PostgreSQL health check and the automatic `pnpm install --frozen-lockfile` setup to finish.

3. Start the development server manually from the container terminal:

```bash
pnpm dev
```

4. Open [http://localhost:3000](http://localhost:3000) for the frontend or [http://localhost:3000/admin](http://localhost:3000/admin) for Payload Admin.

The container pins Node.js 24, uses the repository's pinned pnpm version, keeps pnpm's package store in a persistent Docker volume, and forwards port 3000. Its Compose project and PostgreSQL volume are isolated from the host-development Compose project. It does not start the app automatically, so stopping or restarting the development server remains explicit.

The devcontainer injects development-only values for `DATABASE_URL`, `PAYLOAD_SECRET`, and `DATABASE_PUSH`; no `.env.local` is required inside it. The database hostname is `postgres` on the Compose network, and its port is not published to the host. To replace the disposable default secret, set `VASHABID_DEVCONTAINER_PAYLOAD_SECRET` in the environment that launches the Dev Container and rebuild it. The namespaced override prevents an unrelated host `PAYLOAD_SECRET` from being imported accidentally.

After changing the devcontainer configuration, Node version, or dependency setup, run **Dev Containers: Rebuild Container**.

## Host development

1. Start the local database:

```bash
docker compose up -d
```

2. Copy environment variables and set a secret:

```bash
cp .env.example .env.local
openssl rand -base64 32   # paste as PAYLOAD_SECRET
```

3. Run the dev server:

```bash
pnpm dev
```

4. Open [http://localhost:3000/admin](http://localhost:3000/admin) and create your first admin user.

The frontend lives at [http://localhost:3000](http://localhost:3000).

## Environment variables

| Variable | Host development | Dev container | Staging / production |
|----------|------------------|---------------|----------------------|
| `DATABASE_URL` | `postgresql://payload:payload@localhost:5432/vashabid_dev` | `postgresql://payload:payload@postgres:5432/vashabid_dev` | VPS Postgres connection string (deploy secrets only) |
| `PAYLOAD_SECRET` | Random string (`openssl rand -base64 32`) | Disposable development-only default; override from the launch environment | Same, stored in deploy secrets |
| `DATABASE_PUSH` | `true` (default) | `true` | `false` (required on any shared or persistent database) |
| `MEDIA_DIR` | Unset: the checkout's `media/` folder (git-ignored) | Unset | Absolute path outside the checkout, on storage that survives a redeploy; see [Uploaded images](#uploaded-images) |
| `HTTPS_ONLY` | Unset: off | Unset | `true` only when nothing else under the same host name is served over plain HTTP; see [Security headers](#security-headers) |
| `PRIVATE_HOSTS` | Unset: the admin area and the API answer on every host | Unset | Host names that may use the admin area and the API; see [Admin area on private addresses](#admin-area-on-private-addresses) |
| `SIGNUP` | Unset or `open`: anybody can sign up | Unset | `invitation`: only an admin makes accounts; see [Private installations](#private-installations) |
| `MEMBERS_ONLY` | Unset: everybody can read the site | Unset | `true`: only people with an account see the site; see [Private installations](#private-installations) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`, `EMAIL_FROM_NAME`, `SITE_URL` | Unset: no email | Unset | All seven or none; see [Email](#email) |
| `OPERATOR_NAME`, `OPERATOR_ADDRESS`, `OPERATOR_EMAIL` | Unset: the pages say that the details are missing | Unset | All three or none; see [Legal pages](#legal-pages) |
| `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `AI_MODEL_<PURPOSE>`, `AI_DAILY_LIMIT_USD`, `AI_DAILY_REQUESTS`, `AI_MONTHLY_LIMIT_USD` | Unset: no AI; `fake` makes up answers | Unset | `anthropic` with its key (deploy secret); see [AI](#ai) |
| `SPEECH_URL` | Unset: no recording of speaking answers; `fake` makes up transcripts | Unset | The speech service's private address; see [Speech to text](#speech-to-text) |

Never point local development at your VPS database while `DATABASE_PUSH=true`. Push auto-syncs schema changes and can alter or drop columns destructively.

## Database strategy

| Environment | Database | Schema updates |
|-------------|----------|----------------|
| Local dev | Docker Postgres (`docker compose up -d`) | Drizzle push (automatic in dev) |
| Staging | Separate DB on VPS | `pnpm migrate` only, `DATABASE_PUSH=false` |
| Production | VPS Postgres | `pnpm migrate` only, `DATABASE_PUSH=false` |

Reset local data anytime: `docker compose down -v && docker compose up -d`

## Migrations

### Phase 1: Active development (now)

- Use local Docker Postgres with `DATABASE_PUSH=true`
- Change collections in `payload.config.ts` freely; schema syncs automatically
- Do **not** run `pnpm migrate` locally while using push

### Phase 2: Schema stabilizing

When collections are ready for staging/production:

```bash
pnpm migrate:create    # generates SQL in migrations/
git add migrations/
git commit -m "Add initial Payload schema migration"
```

Set `DATABASE_PUSH=false` in staging/production deploy secrets, then run migrations against staging once to verify:

```bash
DATABASE_URL="your-staging-url" DATABASE_PUSH=false pnpm migrate
```

**Rule:** Push for local Docker only. Migrations for VPS databases. Never mix both on the same database.

**A `lock timeout` in a migration** means the database was busy: a migration that sets `lock_timeout` gives up rather
than keep every later reader waiting behind it. Each migration is one transaction, so the database is as it was before
that migration; run `pnpm migrate` again, at a quieter moment if it happens again.

**Rolling back** (`pnpm payload migrate:down`, the last batch at a time) works, except for
`20261209_191802_issue_31_grammar_examples`: its rollback reads the examples through Payload with today's collections,
which ask for columns that the later rollbacks have dropped. To go back before it, restore a backup taken before it, or
run its rollback from the commit that added it.

**After rolling the code back past the Bangla review** (issue #43), save and import no content with Bangla until the new
code is back, or afterwards restore the version from before the rollback of what was saved: the old code writes versions
with the new Bangla columns empty, and the next save by the new code would carry that into the published document.
Content saved while a deploy builds, after the migration and before the restart, keeps a stale Bangla status until its
next save.

### Phase 3: Team data entry

- Content entry happens on the **deployed** admin panel (`/admin`), connected to VPS Postgres
- Developers continue using local Docker for schema work
- Every schema change: local push → `migrate:create` → PR → CI migrates staging → production

## Payload scripts

```bash
pnpm dev                  # Next.js dev server
pnpm payload              # Payload CLI
pnpm generate:types       # Regenerate payload-types.ts after schema changes
pnpm generate:importmap   # Regenerate admin import map
pnpm migrate:create       # Create migration from current schema
pnpm migrate              # Run pending migrations
pnpm seed                 # Idempotently upsert deterministic development data
```

## Testing

```bash
pnpm test          # Run unit tests
pnpm test:watch    # Run unit tests in watch mode
pnpm test:e2e      # Run E2E tests; Playwright starts the app automatically
pnpm run ci        # Full CI pipeline: lint → test → build → seed → e2e
```

The CI pipeline runs the idempotent seed command after the production build and
before Playwright. In GitHub Actions this initializes each job's disposable PostgreSQL
service while `DATABASE_PUSH=true`; the subsequent `next start` process still
runs with production schema push disabled. Staging and production deployments
continue to use committed migrations rather than schema push or CI seeding.

### E2E prerequisites

```bash
pnpm exec playwright install --with-deps chromium
docker compose up -d   # Start local PostgreSQL
```

Playwright starts `pnpm dev` for local runs and `pnpm start` when `CI=true`.
To test an app that is already running, set its origin explicitly:

```bash
PLAYWRIGHT_TEST_BASE_URL=http://localhost:3000 pnpm test:e2e
```

When Playwright starts the server itself it raises the rate limits, because
on localhost every request shares one bucket and the suite would otherwise exhaust
the window part-way through. A server you started yourself needs the same:

```bash
FEEDBACK_RATE_LIMIT=1000 SIGNUP_RATE_LIMIT=1000 LOGIN_RATE_LIMIT=1000 API_RATE_LIMIT=1000 pnpm dev
```

`private-hosts.spec.ts`, `private-installation.spec.ts`, `account-links.spec.ts`, `security-headers.spec.ts` and a test each of `api-limits.spec.ts` and `auth.spec.ts` start
servers of their own from the last production build, on free ports, to test settings. Run `pnpm build` first; without a build they are skipped.

Use `pnpm run ci` because `pnpm ci` is pnpm's built-in frozen-install command.
It runs every check one after another. GitHub Actions runs the same steps in
parallel jobs (`.github/workflows/ci.yml`): lint, the unit tests in 2 shards and
the browser tests in 5, each on a database of its own. The last job, `verify`,
passes only if all of them did. A step added to one belongs in the other. Coolify
builds the application with `pnpm build`; its production start command applies
pending migrations before starting Next.js.

## Deployment

### Coolify + VPS (recommended)

Postgres and app on the same VPS, so use private networking, no need to expose Postgres publicly.

Build the repository's `Dockerfile` (in Coolify: build pack *Dockerfile*, port 3000). The image pins Node.js 24 and the
pnpm version from `package.json`. The build needs no database and no secrets. On start the container applies pending
migrations, then serves; its health check requests `/en`.

**Deploy secrets:** `DATABASE_URL`, `PAYLOAD_SECRET`. The image already sets `DATABASE_PUSH=false`.

**Behind a proxy:** rate limits count by client address, read from the last entry of `x-forwarded-for`. Behind
Cloudflare set `RATE_LIMIT_FORWARDED_HEADER=cf-connecting-ip`.

**Sign-in limit:** after 20 failed sign-ins in 15 minutes, over all accounts, a client's next ones are refused without
checking the password: on the sign-in page, in the admin area and the API, and when deleting an account. Successful ones
don't count. `LOGIN_RATE_LIMIT` and `LOGIN_RATE_LIMIT_WINDOW_MS` (milliseconds) set other numbers. Five wrong passwords
in a row still lock the account itself for 10 minutes.

**API limits:** an answer of `/api` has at most 100 documents and two levels of related documents, however the request
asks; the import, the seed and the site's pages read without these limits. A client may send 120 requests a minute, then
gets a 429 with `Retry-After`; signed-in editors and admins are not counted, nor are uploaded images.
`API_RATE_LIMIT` and `API_RATE_LIMIT_WINDOW_MS` set other numbers. All of them are in `src/lib/api-limits/limits.ts`.

**Uploads:** the image sets `MEDIA_DIR=/data/media`. Mount a volume there; see [Uploaded images](#uploaded-images).

**Memory:** about 400 MB to serve; the Wörter import, run in the same container, needs 4 GB more.

Without Docker, the same two steps are `pnpm build` and `pnpm start:production`.

### Admin area on private addresses

`PRIVATE_HOSTS` lists the host names that may use the admin area (`/admin`) and the API (`/api`), separated by commas.
With a public address for learners and a private one for editors:

```bash
# https://www.example.com is public, https://admin.example.internal is for editors
PRIVATE_HOSTS=admin.example.internal
```

| | `admin.example.internal` | `www.example.com` and any other host |
|---|---|---|
| `/admin` | Admin area | 404, the site's not-found page |
| `/api` | API | 404 |
| Uploaded images (`/api/media/file/…`) | Yes | Yes |
| Voice samples (`/en/exams/dtz-b1/voice-samples/audio/…`), for their learner and admins | Yes | Yes |
| The site: sign-up, login, settings, review, feedback | Yes | Yes |

- **Unset or empty**, the admin area and the API answer on every host.
- Write names only, without `https://` and paths. Ports and letter case don't count; an IPv6 address goes in brackets.
  A value with anything that is not a host name stops the app at start, and the log says why.
- The app reads it at start: change it and restart, no new build needed.
- **The proxy must pass `Host` on unchanged.** Cloudflare Tunnel and Traefik do. nginx needs
  `proxy_set_header Host $host;`. The app ignores `X-Forwarded-Host`, which a visitor can send.
- **It checks the name a request asks for, not where it comes from.** Anyone who reaches the app under the private name
  gets the login page. So the proxy must not serve that name to the internet, and the app's own port must not be open
  to it either.

### Private installations

Two settings make a site private. Both are off by default, and nothing changes then.

| Setting | What it does |
|---|---|
| `SIGNUP=invitation` | Only an admin makes accounts. The sign-up page says so, and no link leads there. The form, the server action and the API refuse everybody else |
| `MEMBERS_ONLY=true` | Only people with an account see the site. Everybody else is sent to sign in, and then on to the page they wanted. Search engines are told on every answer to list nothing. It closes sign-up too, whatever `SIGNUP` says: otherwise anybody could make themselves a member |

- Any other value stops the app at start, and the log says which. The app reads them at start: change them and restart,
  no new build needed.
- **Before you close a site that was open, look through its users** in the admin area: every active account becomes a
  member. Suspend or delete those that are not to be.
- **Make the first admin before you need them**: the seed (`pnpm seed`) still can, whatever the settings say.
- **To invite somebody**, make their account in the admin area (Users, Create New) and pick their interface language. You
  set no password. They get an email with a link that works once, for 7 days; with it they choose a password, which also
  confirms their address. Their account in the admin area shows whether the mail server took the email, and has a button
  to send another. The link before that one stops working. The button is there until the address is confirmed, also for
  an account in use: whoever reads that mailbox can then set a new password and gets the account.
- **This needs the [email settings](#email).** Without them the admin area says that nothing was sent. Set a password with
  "Change Password" then and hand it over.
- **Stay open on a site for members only**: signing in, a forgotten and a new password, confirming an address, the
  invitation, the privacy policy, the legal notice, the terms, the app's own files (scripts, styles, icons) and
  **uploaded images**. The image optimizer fetches images without an account, so whoever has or guesses an image's
  address can open it too. Upload nothing that has to stay secret.
- **The API** answers visitors only for signing in and out and a forgotten password. The admin area has its sign-in page
  as always; [`PRIVATE_HOSTS`](#admin-area-on-private-addresses) can hide both.
- **A session is checked in the database on every request.** Signing out, a suspension, a deletion and a new password
  count from the next one.
  If the database does not answer within seconds, the request fails; the page is not shown.
- **Never publish the container image or the build** (`.next`) of a site for members only, such as in a public registry.
  The build holds a secret of Next.js, its preview key; a request that names it passes the check by.
- **Have the proxy in front remove `x-prerender-revalidate`** from every request: it is the header that takes this secret.
  nginx: `proxy_set_header x-prerender-revalidate "";`. Traefik: a `headers` middleware with
  `customRequestHeaders` and an empty value. The site needs it from nobody.
- A monitor that asks for `/en` gets a redirect to `/en/login`; let it ask for that page.

**Exams and features for one account**: an admin grants single accounts their exams under "Exams" on the account, and
switches on AI under "Features". Nobody has either until then, admins included, and nobody else can see or change them.

### Security headers

The app sends them itself, from `src/lib/security-headers`; the proxy needs to add none.

- **Every response:** a content security policy, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, a
  `Referrer-Policy` that tells other sites only the origin, and a `Permissions-Policy` that turns camera, microphone and
  location off. Only the shadowing page may ask for the microphone and play what it recorded (`blob:`).
- **Pages** load only what the policy names, with a new nonce per request. The admin area has a looser one,
  for the editor of JSON fields, which Payload loads from jsDelivr.
- **HTTPS only, if you ask for it:** see below.
- **A cache in front** must not store pages: each has a nonce of its own. They say so themselves (`no-store`).

#### HTTPS only

With `HTTPS_ONLY=true`, browsers that visited over HTTPS use nothing else for this host name for a year, without its
subdomains (`Strict-Transport-Security`), and the session cookie is sent over HTTPS only (`Secure`). So signing in
over plain HTTP, under any name (a LAN address, the app's port, an `http://` address of the host), no longer keeps the
session; only `http://localhost` is exempt in browsers.

- **This holds for the whole host name, on every port.** Anything else served under the same name over plain HTTP stops
  opening in those browsers, and turning the setting off again does not undo it there. Switch it on only for a name
  that Vashabid has to itself.
- **Unset, empty or `false`**, the app sends no such header. Any value other than `true` and `false` stops the app at
  start, and the log says why.
- The app reads it at start: change it and restart, no new build needed.
- **The proxy that ends TLS must send `X-Forwarded-Proto: https`**, and `http` for requests that came without TLS. It
  must replace a value the visitor sent. Cloudflare Tunnel and Traefik do; nginx needs
  `proxy_set_header X-Forwarded-Proto $scheme;`. Of several entries the first counts. A proxy behind another one must
  pass its value on (Traefik: `forwardedHeaders.trustedIPs`). Without `https` in it, the app sends no such header.

#### Allowing something new

| What | Where |
|---|---|
| A host for recordings | `recording-hosts.ts`. A test fails when the seed or the Wörter snapshot has another one. |
| The microphone on a page, and playing what it recorded | `recordingPages` in `security-headers.ts`. Links to such a page are plain `<a>`s: the browser keeps the policy of the page it loaded. |
| A script, style, image or address to fetch from | `contentSecurityPolicy` in `security-headers.ts` |

After a Payload upgrade, a failing test says when the admin's theme script or JSON editor changed and what the new
value is.

### Email

With a mail server, learners confirm their address after sign-up, can set a new password when they forget theirs, and
get the [invitation](#private-installations) to an account an admin made for them.
Without one the site works, and shows nothing of this.

| Variable | Value |
|---|---|
| `SMTP_HOST`, `SMTP_PORT` | The provider's mail server. Port 465 speaks TLS at once; on any other port the app asks for TLS (`STARTTLS`) and sends nothing without it |
| `SMTP_USER`, `SMTP_PASSWORD` | The provider's credentials for sending (deploy secrets) |
| `EMAIL_FROM`, `EMAIL_FROM_NAME` | The sender, such as `noreply@example.com` and `Vashabid` |
| `SITE_URL` | The site's public address, such as `https://www.example.com`. Every link in an email starts with it, whatever host a request came to. `http://` only for localhost |
| `EMAIL_LIMIT_PER_ADDRESS` | Emails an hour to one address. Optional, 3 |
| `EMAIL_LIMIT_PER_VISITOR` | Requests an hour from one visitor. Optional, 10 |
| `EMAIL_LIMIT_PER_DAY` | Emails a day (UTC) from the whole site. Optional, 90: below the 100 of a free plan |
| `EMAIL_LIMIT_WEEKLY_PER_DAY` | Weekly emails a day (UTC), counted apart from the rest. Optional, 10: with the 90 the 100 of a free plan |
| `WEEKLY_EMAIL_JOB` | `true` on the one server that sends the weekly email. Unset: it sends none |

- **All of the first seven or none.** A half-filled set, or a value that can't be right, stops the app at start, and the
  log says which.
- The app reads them at start: change them and restart, no new build needed.
- **Over a limit** no email goes out, and the page says the same as always. The notice that a password was changed is
  counted but always sent. The count of the day is in the database; the hourly ones start again with the app.
- **A failed email** is not sent again. The log has a line `An email could not be sent (…)` with the kind of error, never
  the address or the link.
- **The weekly email** of exam practice goes out every hour to whoever is due, only where `WEEKLY_EMAIL_JOB=true`: leave
  it unset on a copy of the site or in development, so that nobody gets an email from there. It goes at most once a
  week to an account that switched it on, and only to a confirmed address. It has its own budget of the day, so it never
  takes the emails a learner needs to get back in; once that is spent, the rest waits for a later hour. Its link to stop
  it works without signing in and is meant to last; it can only switch the email off.

**At the mail provider:**

1. Add the domain of `EMAIL_FROM` and create the DNS records it asks for (SPF and DKIM), so that others accept the
   emails. Add a DMARC record for the domain too.
2. Create credentials that may only send, for this domain only.
3. **Turn off click and open tracking.** Tracking rewrites the links to lead over the provider's server, which would then
   see every link to set a new password.
4. Send yourself one: sign up with an address of your own, confirm it, then ask for a new password.

**To try it locally**, run a mail catcher such as Mailpit and set `SMTP_HOST=localhost`, its port, any user and password,
and `SITE_URL=http://localhost:3000`. Only a mail server on the same machine may do without TLS.

### Legal pages

Every page links to a privacy policy (`/privacy`), a legal notice (`/legal-notice`) and terms of use (`/terms`). The
texts are short drafts that describe what the software does. **Have them checked before you rely on them.**

Say who runs the site; the details appear on the legal notice and the privacy policy:

```bash
OPERATOR_NAME="Erika Mustermann"
OPERATOR_ADDRESS="Example Street 1 | 12345 Example Town | Germany"   # | between the lines
OPERATOR_EMAIL=contact@example.com
```

- **All three or none.** A half-filled set, or a value that can't be right, stops the app at start, and the log says
  which. Without them the pages say that the details have not been entered yet.
- The app reads them while it runs: change them and restart, no new build needed.
- **The texts are in `messages/en.json` and `messages/bn.json`** (`Privacy`, `LegalNotice`, `Terms`, `Legal`). With every
  change, set the page's date in `src/features/legal/last-changed.ts`.
- **A new cookie or another outside host** goes into `src/features/legal/browser-contacts.ts` and the texts. A test fails
  until it does. The same goes for a new collection with data of an account.

### AI

Features with AI ask `src/lib/ai` for a purpose: grading, handwriting, explanation or conversation. An admin switches AI on for each account (*Features* of the user). Without these settings the app works, and a
feature learns that AI is not available.

| Variable | Value |
|---|---|
| `AI_PROVIDER` | `anthropic`, or empty for no AI. `fake` makes up its answers, for development; in production it stops the app at start |
| `ANTHROPIC_API_KEY` | The key (deploy secret), needed only while the app runs. Without it AI is not available, and the log says so at start |
| `AI_MODEL_GRADING`, `AI_MODEL_HANDWRITING` | Optional, `claude-opus-5-5` |
| `AI_MODEL_EXPLANATION`, `AI_MODEL_CONVERSATION` | Optional, `claude-sonnet-5-5` |
| `AI_DAILY_LIMIT_USD` | US dollars an account may cost a day (UTC). Optional, 2 |
| `AI_DAILY_REQUESTS` | Requests an account may make a day (UTC), whatever comes of them; one that is sent again counts again. Optional, 200 |
| `AI_MONTHLY_LIMIT_USD` | US dollars the whole installation may cost a month (UTC). Optional, 60 |

- The app reads them at start: change them and restart, no new build needed. A value that can't be right stops the app,
  and the log says which, never the value.
- **The limits hold before a request, not after it.** Its highest possible cost has to fit, about $0.25 for a grading,
  although most cost much less. So the last part of a limit may stay unused. A request that gets no answer in time, or
  that a crash or restart ends, counts at its highest cost for the month.
- **Set a spending limit at the provider too**, as a second net. When it is reached, learners read the same as for the
  monthly limit here, and the log says `The spending limit at the AI provider is reached`.
- **Consent**: nothing is sent before the account has agreed that its data goes to this provider. Another provider needs
  a new consent.
- **Usage** is in the admin area (*AI usage*): account, day, purpose, model, tokens, cost and outcome, never the content.
- **When requests fail**, the log has a line `An AI request failed (…)` with the provider's code and request id. A request
  that the provider did nothing with is sent again first, up to twice.

**To use another model**, add it with its prices to `src/lib/ai/anthropic/models.ts`. When Anthropic changes its prices,
change them there too: the limits count with them.

**To add a provider:**

1. Write its adapter in `src/lib/ai/<name>/`: an `AiProvider` (`provider.ts`) that knows its models for the four purposes
   and their prices. Let only this file import the provider's SDK, with a rule in `eslint.config.mjs` like Anthropic's.
2. Run the contract tests against it in `src/lib/ai/adapters.test.ts`, with a local server that speaks its format, and
   keep the tests away from the real one in `src/test/setup.ts`.
3. Read its settings in `src/lib/ai/settings.ts` and make the adapter in `src/lib/ai/index.ts`.

### Speech to text

Speaking tasks of *Sprechen* Teil 1 and 2 can be answered alone (#149): each answer is recorded and written down by our
own **speech service** in `services/speech/` (faster-whisper with a German model, on the CPU). It runs as a container beside
the site, with no public port and no route through the tunnel; see [`services/speech/README.md`](services/speech/README.md)
and ADR 0011.

| Variable | Value |
|---|---|
| `SPEECH_URL` | The service's address inside the private network, such as `http://speech:8000`. `fake` makes up transcripts, for development; in production it stops the app at start. Empty: recording is not available, and the tasks for two still are |

- The service loads its model once at start (a minute or two) and says so on `/health`; until then the site says that
  transcription is not available right now. It transcribes one recording at a time and queues the rest.
- It needs about 2 GB of memory; give its container 3 GB and 4 CPU cores. Build its image where it can download the model
  (1.6 GB), as it runs without internet.
- Neither the service nor the site logs what was said, nor keeps the sound there.

### Uploaded images

Editors upload images in the admin (JPEG, PNG, WebP or AVIF, up to 5 MB). The database holds their description,
source and license; the files are in the folder `MEDIA_DIR` names.

- Set `MEDIA_DIR` to an absolute path **outside the checkout**, such as `/data/vashabid/media`. Without it the files
  go to the checkout's `media/` folder, which a clean rebuild empties. A relative path stops the app with an error.
- The folder is made on the first upload; the user the app runs as must be able to write to it. On Coolify, mount a
  persistent volume there.
- **Back it up with the database**: a `pg_dump` does not hold the files, and one without the other is an image that
  doesn't load or a file nothing names.
- Changing `MEDIA_DIR` moves nothing: copy the files over first.
- Its folder `voice-samples` holds what learners recorded to test speech recognition with. No image address reaches it.
  The app deletes these files after 30 days, when it starts and every hour; leave them out of backups, which would keep
  them longer. One database to a folder: files the database doesn't know are removed.
- Its folder `speaking-recordings` holds the answers to speaking tasks until their transcript is confirmed, 7 days at
  most; the same holds for it.

### Vercel

Add `pnpm migrate && pnpm build` as the build command. Ensure Vercel can reach your VPS Postgres (IP allowlist). Set the same deploy secrets.
Vercel keeps no files between deployments, so uploaded images need a host with a disk.

Coolify runs migrations at container startup because its application container
can reach Postgres over the private network. Vercel runs migrations before the
build instead. Keep migration files small.

### Wörter content

The German content comes from the Wörter import, a one-off command run in the
app container after a deploy (backup first, `DATABASE_PUSH=false`, a 4 GB Node
heap). Follow the runbook: [`docs/runbooks/worter-import.md`](docs/runbooks/worter-import.md).

### Exam tasks

The exam tasks are not in this repository (ADR 0008). They come from a private folder, described in
[`docs/exam-bundle.md`](docs/exam-bundle.md):

```bash
pnpm exam:check <folder>    # finds mistakes; needs no database
pnpm import:exam <folder>   # checks, then imports; run it again after every change
```

The seed loads a small invented example. The first real import retires it, and later seeds leave it retired.

The exam word list is private too. It comes from one file, described in [`docs/exam-word-list.md`](docs/exam-word-list.md);
the import reports the missing words, which come in later through the Wörter import (import the list again afterwards):

```bash
pnpm exam-words:check <file>    # finds mistakes; needs no database
pnpm import:exam-words <file>   # checks, then imports
```

With `SEED_EXAMPLE_EXAM_WORD_LIST=true` (development, CI and the browser tests) the seed loads a small invented example
list, never where a real one was imported. Leave it unset on the live site: there the Words page says that no list is
imported until the real one is, and the batch path stays as it is.

The question catalogue of "Leben in Deutschland" is private too: a folder of JSON files and pictures, described in
[`docs/lid-catalogue.md`](docs/lid-catalogue.md). The same flag seeds a small invented example of it.

```bash
pnpm lid:check <folder>    # finds mistakes; needs no database
pnpm import:lid <folder>   # checks, then imports
```

The AI's grades of letters are compared with known ratings by `pnpm exam:calibrate <folder>`:
[`docs/exam-calibration.md`](docs/exam-calibration.md).

## VPS Postgres hardening

Before real data entry on an internet-accessible database:

- Require SSL: append `?sslmode=require` to `DATABASE_URL`
- Restrict Postgres to known IPs (Coolify server, team VPN, Vercel egress if applicable)
- Use a dedicated DB user with least privilege (not the `postgres` superuser)
- Enable daily backups (`pg_dump`) before running migrations, with the `MEDIA_DIR` folder in them **without
  `voice-samples`**. A snapshot of the whole disk holds those too: keep it for a few days only, or leave the volume with
  `MEDIA_DIR` out of it. Learners are told that their recordings are gone after 30 days

## Project structure

```
app/
├── (frontend)/          # Public site
└── (payload)/           # Payload admin + REST API
collections/             # Users, Media, …
payload.config.ts        # Payload configuration
migrations/              # SQL migrations (commit when schema stabilizes)
docker-compose.yml       # Local Postgres
.devcontainer/           # Reproducible Node + Postgres development environment
```

## License

The code is under the MIT License (`LICENSE`). The German content of the seed fixture is not: it keeps the licenses of
its sources, listed in [`src/lib/worter-import/fixture/LICENSE.md`](src/lib/worter-import/fixture/LICENSE.md).

## Learn more

- [Payload docs](https://payloadcms.com/docs)
- [Postgres adapter](https://payloadcms.com/docs/database/postgres)
- [Migrations](https://payloadcms.com/docs/database/migrations)
