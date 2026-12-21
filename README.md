# Vignesh Hospital software

Website for hospital staff. Built with Next.js, TypeScript, Tailwind CSS, PostgreSQL and Prisma.

## Run it

First time on a PC (needs Node.js 22 or newer):

```
npm install
npm run setup
```

`setup` creates the database and prints the first admin password. After that, each day:

```
npm run dev
```

Then open http://localhost:3000.

After new code arrives, stop the server, run `npm run setup` again (it keeps your data) and start it.
`npm run demo` fills an empty database with made-up patients to try things out.

## Folders

| Folder | What is in it |
|---|---|
| `src/app/(staff)/` | Staff pages, one folder per module |
| `src/app/login/` | Sign-in page |
| `src/features/` | Forms and actions for each module |
| `src/components/` | Shared page parts |
| `src/config/modules.ts` | Module list and which roles can open each one |
| `src/lib/` | Database, sessions, passwords, audit log |
| `prisma/schema.prisma` | Database tables |
| `.data/` | The local database itself (not in Git) |

## Rules for new code

- Call `requireModule("...")` first in every staff page and every server action.
- Pass roles, `requireModule("patients", ["ADMIN"])`, when only some may do it.
- Keep days as "YYYY-MM-DD" text using `src/lib/dates.ts`; never build dates by hand.
- Call `writeAudit` in the same transaction as any change to records.
- After editing `schema.prisma`, run `npm run db:migrate`.
- Money is whole paise. Use `src/features/billing/money.ts`; never do money sums with decimals.
- Bills are never edited or deleted, only cancelled. Add `billScope(role)` to every bill query.
- Stock changes only through `src/features/stock/movement.ts` or a `StockMove` row written with the batch change.
- Check-in and check-out times come only from the server clock; staff never type their own.
- An enquiry becomes a patient only through `convertEnquiry` in `src/features/crm/convert.ts`, so its follow-ups move with it.
- WhatsApp and SMS messages open on the staff member's own phone (`wa.me` and `sms:` links); no message service is connected yet.
- When a module is built, remove its `planned` entry in `modules.ts`.

## Before real use

The database in `.data/` is for development. Real patient data needs a managed
PostgreSQL server, HTTPS and daily backups. Set `DATABASE_URL` to that server.
