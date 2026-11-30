# equitycairn-frontend

EquityCairn web frontend: Next.js (App Router) + Tailwind CSS + shadcn/ui, on the Node runtime with pnpm.

## Requirements

- Node 26.13.1 (see `.nvmrc`)
- pnpm 12 (`packageManager` is pinned in `package.json`)

## Scripts

| Command                                              | Purpose                                         |
| ---------------------------------------------------- | ----------------------------------------------- |
| `pnpm dev`                                           | Dev server on :3000                             |
| `pnpm build` / `pnpm start`                          | Production build / server                       |
| `pnpm lint` / `pnpm typecheck` / `pnpm format:check` | Static checks                                   |
| `pnpm test`                                          | Vitest unit/component tests                     |
| `pnpm test:e2e`                                      | Playwright tests (see below)                    |
| `pnpm docker:build`                                  | Build the Docker image (`equitycairn-frontend`) |
| `pnpm docker:run`                                    | Run the image on http://localhost:8080          |

`pnpm test:e2e` starts its own dev server on :3100 (`E2E_PORT`) and a fake news server on :3101 (`E2E_NEWS_PORT`, `e2e/fake-news-api.mjs`). It points the app at the fake one, overriding `.env.local`, so no test reaches a real news backend. It fails if either port is taken; stop any running `pnpm dev` too, as Next allows one per directory. To test against a server you started yourself on `E2E_PORT` (for example `pnpm build` and `pnpm start`), set `E2E_REUSE_SERVER=1`. That server keeps its own settings, so start it with the `E2E_FAKE_*` values from `playwright.config.ts` and the fake news server's URL and key from `e2e/helpers.ts` (by default `NEWS_API_URL=http://127.0.0.1:3101`, following `E2E_NEWS_PORT`, and `NEWS_API_KEY=e2e-news-key`), or it may reach a real news backend.

First-time setup: `pnpm install`, `pnpm exec playwright install chromium`, and `cp .env.example .env.local`.

Add shadcn components with `pnpm dlx shadcn@latest add <component>`.

## News feed

`/feed` shows the newest 100 stories for the user's watchlist, fetched on the server from `equitycairn-news-backend`. Both settings are **server-only** (never prefix them with `NEXT_PUBLIC_`):

| Variable       | Purpose                                                          |
| -------------- | ---------------------------------------------------------------- |
| `NEWS_API_URL` | Base URL of the news backend. Locally `http://127.0.0.1:8080`    |
| `NEWS_API_KEY` | Its API key, from `newsd apikey new web` in the backend (secret) |

Without them, or when the backend does not answer, the feed says it couldn't load the news. In deployment, set `NEWS_API_KEY` as a secret. A `NEWS_API_URL` that points to another machine must be `https`: the key is sent with every request, and over `http` it travels in clear text. To run the app in Docker against a local backend, see [Docker / Cloud Run](#docker--cloud-run).

**Ticker coverage:** the backend only collects SEC filings, and only for the tickers in its source config. Other companies on a watchlist show no stories until they are added there.

## Configuration and beta sign-ups

The landing page's beta sign-up form is handled by server actions that write to Supabase and send a verification email through Resend. All of these are **server-only** variables (never prefix them with `NEXT_PUBLIC_`, or they would be exposed to the browser):

| Variable              | Purpose                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `SUPABASE_URL`        | Supabase project URL                                                                                                                       |
| `SUPABASE_SECRET_KEY` | Supabase secret key (bypasses RLS; keep it out of git)                                                                                     |
| `RESEND_API_KEY`      | Resend API key. Without it no email is sent (sign-up still succeeds)                                                                       |
| `EMAIL_FROM`          | Sender. Default `EquityCairn <onboarding@resend.dev>`                                                                                      |
| `SITE_URL`            | Base URL used in email links. Default `http://localhost:3000` outside production; **required in production** (no email is sent without it) |
| `TRUSTED_PROXY_HOPS`  | Trusted proxies in front of the app. Default `1` (last `x-forwarded-for` entry, correct for Cloud Run directly)                            |

Set `TRUSTED_PROXY_HOPS=2` behind a Google HTTPS load balancer. With no proxy in front of the app, `x-forwarded-for` is fully client-controlled, so the per-IP sign-up limit can be bypassed.

Locally, copy `.env.example` to `.env.local` and fill them in. In deployment (Cloud Run), set the plain values as env vars and `SUPABASE_SECRET_KEY` and `RESEND_API_KEY` as secrets (for example from Secret Manager) at deploy time. The production build does not need them, but sign-ups fail at runtime without the Supabase ones.

**Test sender limitation:** `onboarding@resend.dev` can only deliver to the address that owns the Resend account. Until a domain is verified in Resend and `EMAIL_FROM` is changed, no one else receives the verification email.

### Database

Sign-ups are stored in `public.beta_signups`, created by `supabase/migrations/20261122231834_create_beta_signups.sql`. `supabase/migrations/20261123183816_email_verification.sql` adds the token, verification and cooldown columns plus `public.signup_rate_limits` and the `check_signup_rate_limit` function. Row Level Security is enabled with no policies for `anon` or `authenticated`, so only the secret key (server side) can read or write them.

### Sign-up and verification flow

1. The form submits to `joinBeta`, which stores the address, emails a verification link and redirects to `/join-beta?token=<manage token>`.
2. `/join-beta` shows "Check your email" with a re-send button that is disabled until the cooldown ends. The cooldown is read from the server, so a reload does not reset it.
3. The emailed link opens `/join-beta/verify?token=<verify token>` and marks the address verified. Links expire after 48 hours. Reopening the link after verification shows "already verified", but an unverified expired link is reported as invalid.

Tokens are stored only as SHA-256 hashes. Sign-ups are limited to one per minute per client IP, and re-sends to one per minute per address and per client IP.

Tokens travel in URL query strings, so they appear in Cloud Run request logs (the app itself never logs them). Verification emails are sent with `after()`, i.e. after the response, so run Cloud Run with CPU always allocated (`--no-cpu-throttling`) or delivery may be delayed.

## Login and accounts

Only verified beta members can create an account (see `docs/superpowers/specs/2026-11-23-beta-login-design.md`).

- New variable: `SUPABASE_PUBLISHABLE_KEY` (server-side only).
- Apply `supabase/migrations/20261124000000_beta_login.sql`.
- In the Supabase dashboard (Authentication): **disable "Allow new users to sign up"** (accounts are created only by the server with the secret key) and keep **"Confirm email" on**.
- The confirmation link asks for the password again before confirming; this prevents someone pre-registering a member's address with a password they know.

### Manual check (needs real keys; the Resend test sender only mails the Resend account's own address)

1. Sign up on the landing page with that address and verify it.
2. `/login`: enter it, create a password, open the emailed link, enter the same password, finish onboarding, land on `/feed`.
3. Sign out and back in; you should go straight to `/feed`.
4. An address that is not on the list, and one that is listed but unverified, each get their own message on `/login`.
5. Open the confirm link and enter a wrong password: it must not confirm.

## Docker / Cloud Run

```sh
pnpm docker:build
pnpm docker:run
```

These wrap `sudo docker build -t equitycairn-frontend .` and `sudo docker run --rm -p 8080:8080 --env-file .env.local equitycairn-frontend`. `docker:run` passes your local `.env.local` into the container; on Cloud Run, set the environment variables and secrets at deploy time instead (see above). `pnpm docker:run` needs `.env.local` to exist and uses Docker `--env-file` semantics: write unquoted `KEY=value` lines, because quotes are NOT stripped.

The image uses Next's `standalone` output and listens on `$PORT` (8080 by default), as Cloud Run expects.

### With a local news backend

The defaults do not work together: `docker:run` publishes host port 8080, which is also the backend's default, and inside the container `127.0.0.1` is the container itself, so a backend listening only there cannot be reached. Start the backend on another port, on an address the container can reach (in the backend repo):

```sh
make run LISTEN_ADDR=0.0.0.0:8081
```

It then listens on **all interfaces**, so other machines that can reach yours can connect to it over plain `http`; use this only on a network you trust, and stop it afterwards. Then, on Linux, run the image with the backend's address (`-e` overrides `.env.local`):

```sh
sudo docker run --rm -p 8080:8080 --env-file .env.local \
  --add-host=host.docker.internal:host-gateway \
  -e NEWS_API_URL=http://host.docker.internal:8081 \
  equitycairn-frontend
```

This `http` request goes from the container to your own machine. If the feed still cannot load the news, check that the host firewall allows connections from Docker's network to port 8081.
