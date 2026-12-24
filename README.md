# PBC Songwriters

Private, invite-only, mobile-first web app for Palmetto Baptist Church's songwriting group: share recordings, listen, leave timestamped feedback, and talk about songs together. See [`SPEC.md`](SPEC.md) and [`CLAUDE.md`](CLAUDE.md).

Stack: Next.js (App Router) + TypeScript · Neon Postgres · Neon Auth (admin-created accounts only) · S3-compatible private storage · Vercel · Playwright.

The earlier static marketing mockup lives in [`mockup/`](mockup/) and is still published to GitHub Pages.

## Going live

1. **Database.** Set `DATABASE_URL` to the Neon connection string and run `npm run db:migrate`. It is safe to run again.
2. **Storage.** Create a private bucket in Neon Object Storage and a read/write credential for it. Fill in the `S3_*` variables. With another provider, also allow `PUT` with the `content-type` header from the app's address in the bucket's CORS rules.
3. **Vercel.** Import this repository and add these environment variables: `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` (32+ characters), `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `STORAGE_LIMIT_GB` if it is not 10.
4. **Neon Auth.** Add the Vercel address as a trusted domain, so password-reset links work.
5. **First admin.** Run `npm run admin:create -- "First" "Last" you@example.com`. It prints a temporary password. Add everyone else from Profile > Admin.

Don't run `db:seed` on the live database: it adds fictional members and songs.

## Local development

Everything runs offline, with no Neon, Vercel or storage account:

```bash
cp .env.example .env.local
bash scripts/dev/pg.sh pbc_dev     # throwaway Postgres on 127.0.0.1:5433
```

In `.env.local` set `DATABASE_URL=postgres://postgres@127.0.0.1:5433/pbc_dev`, `AUTH_MODE=local`, `STORAGE_MODE=local`, a `NEON_AUTH_COOKIE_SECRET` and a `SEED_PASSWORD`. Then:

```bash
npm install
npm run db:migrate -- --local-auth
npm run db:seed -- --demo-audio    # sample members and songs, with playable stand-in recordings
npm run dev
```

Sign in as `paul@pbc-songwriters.test` (admin) or `marcus.bell@pbc-songwriters.test` with your `SEED_PASSWORD`. Password-reset links are printed to the server console. Both `local` modes are refused on Vercel.

## How files work

The browser sends a recording straight to the bucket with a signed link that lasts 30 minutes, so large files never pass through the app. Playing goes through `/api/audio/[versionId]`, which checks membership and redirects to a signed link that lasts two hours. The bucket itself stays private.

## Tests

```bash
TEST_DATABASE_URL=postgres://... npm test     # unit + database tests (rebuilds that database)
npm run build && E2E_DATABASE_URL=postgres://... npm run test:e2e
```

Playwright runs every screen at 390 px and 1280 px in light and dark mode: failed sign-in, signed-out visitors, inactive members, real uploads and playback, file privacy, admin tools, 0 comments, 22 versions, 30+ comments, long names and messages, touch targets of at least 44 px, no sideways scrolling, and an axe WCAG 2 AA audit.
