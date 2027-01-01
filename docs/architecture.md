# Architecture

Status: accepted, 2026-12-30

## Overview

One TypeScript codebase serves iOS, web and later Android. PostgreSQL is the source of truth. All access goes through our API. Staging runs on the owner's shared droplet ([Deployment](deployment.md)). Production hosting is decided later.

```mermaid
flowchart LR
  App["Expo app<br/>iOS, web, Android"] -->|"HTTPS"| API["One container<br/>API, sign-in, jobs, web files"]
  API --> DB[("PostgreSQL")]
  API -->|"computed summaries"| Claude["Claude API"]
  API -.->|"later"| Files["Private files<br/>Spaces"]
```

## Stack

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere | Ledger logic and validation shared by app, server and importer |
| App | Expo with Expo Router | One codebase for iPhone, web and Android ([ADR-0001](adr/0001-expo-universal-app.md)) |
| Client data | TanStack Query with a persisted cache and outbox | Fast screens, tolerates brief disconnections ([ADR-0004](adr/0004-online-first-with-outbox.md)) |
| API | Node.js, Hono, Zod validation, in Docker | Small, typed, portable to another host ([ADR-0002](adr/0002-digitalocean-postgres.md)) |
| Database | PostgreSQL 18, own database in `shared-postgres` for testing | Strong constraints, daily backups already in place |
| Sign-in | Better Auth inside the API | Users stay in our database; supports Expo |
| Files | DigitalOcean Spaces | Receipts, later. Account pictures are a few kilobytes, so they stay in PostgreSQL with its backups and row-level security |
| Database access | Drizzle, with SQL migrations for tables, constraints and policies | Close to SQL, typed, and light at runtime |
| AI | Claude API, called only from the server | [ADR-0005](adr/0005-ai-explains-code-computes.md) |
| Languages | One typed text file per language, English and Spanish, in a shared package | A missing text is a type error; app, emails and AI prompts use the same names |
| Tests | Vitest, Playwright | Ledger logic, database rules, app flows ([ADR-0008](adr/0008-testing.md)) |
| Repository | pnpm workspaces | Shared packages, strict dependencies, fast installs |

The app is on Expo SDK 58. SDK 59 is due in early January 2027. Expo decides the versions of React and React Native, so they move together with `expo install --fix`.

## Repository layout

```text
apps/
  app/           Expo app (iOS, web, Android)
  api/           Hono API and sign-in; serves the web app. Later: AI and scheduled jobs
packages/
  core/          Money, postings, recurrence, budgets. No I/O.
  importer/      Budget app export to ledger commands, plus CLI
  schemas/       What travels between app and API. Zod checks run only in the API
  i18n/          Every text, in English and Spanish
  db/            Drizzle schema, SQL migrations, constraints, RLS policies
docs/
```

`core` has no dependency on Expo, the database or Claude. It holds the rules that must be right, so it gets the most tests, and it survives a change of framework.

## How writes work

1. The app creates the ID (UUIDv7) and sends a command such as `recordTransfer`.
2. The API validates it, builds the postings with `core`, and saves them in one database transaction.
3. PostgreSQL rejects any transaction whose postings do not sum to zero.
4. Repeating a command with the same ID has no further effect, so retries are safe.

5. The answer to every change is the whole book: balances, categories and recent records. The app replaces what it had, so it never works out a balance itself. Older records are read one month at a time.

The app never connects to the database. The API sets the current workspace for each database transaction, and row-level security is a second barrier if a query forgets to filter.

## Without a connection

What [ADR-0004](adr/0004-online-first-with-outbox.md) decided, in the web app:

- **It opens.** A service worker (`apps/app/public/sw.js`) keeps the files of the app. After each build, `scripts/list-files.mjs` writes into it which ones. It never keeps an answer of the API.
- **It shows the last book it saw**, kept in `localStorage`, and Home says from which day. Another version of the app ignores it, and signing out erases it. Other months, search and charts need a connection.
- **New records wait** in a list of their own (`lib/outbox.ts`, `lib/offline.ts`), shown on Home and left out of the totals. They are sent when the app opens, when the signal returns, and every 20 seconds while it is open. An iPhone does not let a web app send anything while it is closed.
- **Sending twice is safe**, because the record has its own ID. One that is deleted before it is sent is also deleted on the server, which may have it if only the answer was lost.
- **If the server refuses a record**, it stays with the reason until the user tries again or deletes it.
- Unsent records outlive the session, and are sent only by the person who typed them.

Everything else, such as editing, recurring payments and new categories, needs a connection and says so.

## Sign-in

Better Auth keeps users and sessions in the `auth` schema. The web app signs in with an HTTP-only cookie. A change is refused unless it comes from the app's own address, because the domain is shared with other apps. Sign-in allows five attempts a minute per address. There is no sign-up and no password recovery by email yet: the owner creates accounts from the command line.

## Recurring payments

Rules, dated versions and occurrences are separate, so history survives any change and a deleted month can be restored ([ADR-0007](adr/0007-recurring-rules-and-occurrences.md)). Payments that are due are recorded when the app is opened, so no scheduled job is needed ([ADR-0009](adr/0009-recurring-in-the-app.md)). A unique key on `(rule_id, seq)` prevents duplicates, and skipped months are never recreated. Due dates use the workspace's time zone.

## Environments

| Environment | Where | Data |
|---|---|---|
| Development | Local computer, PostgreSQL 18 in Docker | Synthetic, or a private local import |
| Automated tests | `mullu-test`, locally and in CI | Synthetic only, wiped freely |
| Staging | `shared-apps-1` through Coolify | The owner's own data |
| Production | To be decided ([ADR-0002](adr/0002-digitalocean-postgres.md)) | Real |

The importer and ledger can be built and checked locally. Staging is needed at the start of phase 1, when the phone starts using the app. During the trial, keep the old app or regular exports as a second record.

## AI design

**Principle:** code computes, Claude explains and proposes, the user decides.

| Feature | What Claude receives | What it returns |
|---|---|---|
| Monthly review, savings plan | Totals, trends, anomalies and recurring charges computed in SQL | Structured findings that cite the supplied item IDs |
| Questions | Read-only tools such as `sum_spending(filters)` | An answer based on tool results |
| Text entry | The sentence plus the user's account and category names | A draft transaction to confirm |
| Categorization | Merchant and note, only when no rule matches | A suggested category; accepting it can create a rule |

Safeguards:

- **No free-form SQL.** Tools have fixed parameters. The server adds the workspace from the session, never from the model.
- **Checked figures.** The server rejects findings that cite unknown IDs, and the app renders amounts from the database rather than from generated text.
- **Untrusted text.** Notes, receipts and emails can contain instructions. They are passed as data, and AI output can only create drafts.
- **Data minimization.** Send summaries when they are enough. Replace account and people's names with aliases.
- **Cost limits.** Monthly allowance per workspace, with tokens recorded for each call.

**Model:** start with Claude Opus 5.6 (`claude-opus-5-6`), $4 per million input tokens and $20 per million output. Its API requires 30-day data retention, which the privacy policy must disclose. Test cheaper models once there is an evaluation set to show whether quality holds.

Rough cost for one user, assuming the token counts shown (thinking tokens would add to the output):

| Use | Assumption | Cost |
|---|---|---|
| 110 text entries a month | 1,500 input + 200 output tokens each | about $1.10 |
| One monthly review | 20,000 input + 3,000 output tokens | about $0.14 |

## Security and privacy

- Row-level security on every tenant table, tested with two workspaces ([ADR-0006](adr/0006-workspaces-from-day-one.md))
- Secrets only on the server; the Claude key never reaches the app
- Database not exposed to the internet; the API reaches it over the server's internal Docker network
- Row-level security forced on table owners too, because the app's role owns its tables
- Registration closed until phase 4
- Private storage buckets with short-lived links
- No amounts, notes or merchants in logs or error reports
- Biometric lock on the native app
- Full export and permanent deletion
- Regular database backups, with a tested restore before relying on the app
- Before launch: a legal review of data protection duties and cross-border transfers

## Deferred on purpose

Offline sync engine, microservices, event sourcing, vector database, and separate native apps. None is needed to meet the P0 and P1 requirements.
