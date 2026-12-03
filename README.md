# Pokladna EET

A small private point of sale for two hygienists (two separate taxpayers). It reports every sale to **EET 2.0** (Czech registration of sales) and shows a receipt and a sales overview.

Stack: Next.js 16 (App Router, Node runtime) · Postgres (Neon) + Drizzle · Better Auth (email + password, sign-up disabled) · Vercel (fra1).

## Layout

| Path | What |
|---|---|
| `lib/eet/` | EET 2.0 client with no Next.js dependencies: `buildTrzba` → `signEnvelope` (WS-Security, exc-c14n / SHA-256 / RSA-SHA256) → `send` → `parseResponse` (verifies the FS signature against I.CA) → `classify`. |
| `lib/server/` | Server-only domain code: sales, receipt numbering, submission + retry, AES-256-GCM certificate storage, auth. |
| `app/(app)/` | UI (Czech, mobile first): sale, sales list, price list, settings, sale detail with submission history and raw XML. |
| `app/receipt/[id]` | Printable receipt. The EET block (`EetBlock`) is isolated; whether the POK is printed is a per-user setting. |
| `app/api/cron/eet-retry` | Resends pending sales (Vercel Schedule every 5 min, `Authorization: Bearer $CRON_SECRET`). |
| `app/api/export` | CSV for the accountant (`;`, decimal comma, UTF-8 BOM). |
| `db/` | Drizzle schema and SQL migrations. |

## Local development

```bash
pnpm install
docker compose up -d                       # Postgres on :54329
cp .env.example .env.local                 # fill in the secrets (see comments)
pnpm db:migrate
pnpm db:seed                               # creates the two accounts from SEED_USER_* vars
pnpm dev
```

Test certificates for the Playground (EIČ CZ00000019, CZ683555118, CZ8551015704; password `aaaa1111`) are in `lib/eet/__tests__/fixtures/`. They are the shared test certificates published by FS.

## Tests

```bash
pnpm test           # unit + golden tests (spec examples, real Playground responses)
pnpm test:live      # + real calls to the EET Playground
docker compose exec db psql -U eet -c "create database eet_test"   # once
DATABASE_URL=postgres://eet:eet@localhost:54329/eet_test pnpm db:migrate
pnpm test:db                    # DB integration: user isolation, numbering, retry, error classes
EET_LIVE=1 pnpm test:db         # + offline → pending → retry → POK against the Playground
```

## Deploying to Vercel

1. Link the project (`vercel link`). Connect Neon through the Vercel Marketplace (EU region), which injects `DATABASE_URL`.
2. Set these env vars, marked **Sensitive**: `CERT_ENCRYPTION_KEY` (`openssl rand -base64 32`), `AUTH_SECRET`, `CRON_SECRET`, `BETTER_AUTH_URL` (the production URL) and `EET_ENV` (`playground` until go-live).
3. Set `BETTER_AUTH_URL` to the production domain (now https://eet.uskoupych.cz). Other production aliases redirect there.
4. Run `pnpm db:migrate` and `pnpm db:seed` against the production database with the real e-mails and passwords.
5. Deploy. `vercel.json` pins functions to `fra1` and defines the `eet-retry` schedule.

**Back up `CERT_ENCRYPTION_KEY`.** Without it the stored certificates can't be decrypted, and both users would have to upload them again. A database dump alone is useless for signing, which is intended.

## Go-live (per user)

1. In DIS+ (MOJE daně): get the premises number (`id_jednotky`) and generate the cash-register certificate (`.p12`).
2. Set `EET_ENV=production` on Vercel and redeploy.
3. Under Nastavení: enter the EIČ and premises number, choose **Produkce**, upload the production `.p12`, and press **Otestovat spojení** (verification mode, nothing is recorded).
4. Make the first real sale and check that its POK does **not** end in `-ff`.

## Notes and decisions

- **Payments:** cash and QR (Czech QR Platba / SPAYD) only. The QR code is shown on screen after confirming and printed on the receipt. It uses the account from Nastavení, with the receipt number as the variable symbol. The DB enum keeps `card` for old data.
- **Storno:** a refund or correction is a new **negative sale** with its own receipt number, reported to EET (FS guidance ch. 4 "Storno a oprava"). Full or partial by item; refundable quantities are enforced under a row lock. To fix a wrong amount, storno the sale and create a correct one. Saved sales are never edited.
- **Patient identification** (optional, for insurance reimbursement): name and date of birth or insurance number, stored on the sale, printed on the receipt with a signature line, editable later. Never sent to EET. Searchable without diacritics (`unaccent`).

- A sale is committed (with its receipt number `YYYY/NNNN`) **before** the EET call. Temporary failures (network, timeout, HTTP 5xx, `kod=-1`) leave it `pending`. The schedule resends it with backoff (1, 2, 4 … 60 min), a new UUID and `prvni_zaslani=false`. Codes 2–8 → `failed_permanent`.
- Each sale stores a snapshot of EIČ, premises, register and environment, so resends keep the same uniqueness key (spec §4) even if settings change later.
- A POK counts as confirmed only if the FS signature on the response verifies (chain I.CA Public CA/RSA 06/2022 → I.CA Root CA/RSA 05/2022, organisation `NTRCZ-72080043`). Revocation is not checked.
- Law (FS guidance "Popis položek datové zprávy", ch. 6): after an outage, send *without delay* and at the latest **48 hours** after the sale. The app warns after 24 hours.
- Login is rate-limited to 5 attempts per 5 minutes (Better Auth, stored in Postgres).
