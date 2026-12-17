# REST||ART API server

This is the local Node API layer for the React app. It connects to the Webglobe MariaDB database and exposes `/api/*`
endpoints.

## Local development

Create a local `.env` file from `.env.example` and fill in:

- `DB_PASSWORD`
- `AUTH_SECRET`

Then run:

```powershell
npm run api:dev
npm run dev
```

Vite proxies `/api` requests from `http://localhost:3000` to `http://127.0.0.1:4000`.

## Current endpoints

- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`
- `GET /api/auth/mfa/status`
- `POST /api/auth/mfa/setup`
- `POST /api/auth/mfa/enable`
- `POST /api/auth/mfa/verify`
- `POST /api/auth/mfa/recovery-codes`
- `POST /api/auth/mfa/disable`
- `POST /api/auth/mfa/cancel`
- `POST /api/auth/reset`
- `GET /api/news`
- `GET /api/public/registration-stats`
- `GET /api/public/client-stats`
- `GET /api/clients`
- `POST /api/clients`

The frontend still keeps a local fallback so the UI remains usable when the API is not running.

### Account security

TOTP MFA is mandatory for admin/editor accounts and optional for other roles. Password and Google
authentication use the same second-factor gate. Run `npm run db:migrate-mfa` before deploying this
version for the first time. See [MFA setup, recovery and operations](MFA.md) for onboarding,
encryption-key requirements, emergency recovery and isolated integration tests.

### Public client count

The homepage uses `GET /api/public/client-stats` with `{ stats: { registeredClients, updatedAt } }`.
It counts `COUNT(DISTINCT id)` in `clients`, the case records entered in administration. A client
does not need a linked web account, email address, or operational ID to count. Gaps in IDs do not
change the calculation; the counter never uses the highest assigned ID or a fixed value.
The response contains no client identifiers or personal details. Reads are not cached and refresh
on entry, every minute while the page is visible, on returning to the tab, and after reconnecting.
Creating or deleting a client record changes the next count. On failure the page shows unavailability
or labels its last verified value; an error never becomes a fabricated zero.

### Legacy registration count

`GET /api/public/registration-stats` returns only `{ stats: { registeredUsers, updatedAt } }`.
The count includes active portal accounts (`applicant`, `client`, `volunteer`, `investor`, `patron`,
`contributor`, `donor`, `user`); admin/editor accounts are excluded. Client case records are not added.
The query reads the database on every request without storing or caching a counter. Registration,
deactivation, deletion, and role changes are reflected on the next read. No migration is needed.
This endpoint remains compatible with previously loaded frontend bundles. The current homepage
uses the client registry endpoint above. On failure the API returns 503 without database details.
