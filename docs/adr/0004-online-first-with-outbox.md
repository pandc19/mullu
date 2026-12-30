# ADR-0004: Online-first with a cache and outbox

Status: Accepted | Date: 2026-12-30

## Context

Entries are made in shops and on the move, where the connection can fail. Full offline sync brings conflict handling and another service. Expo's documentation has described SQLite on the web as alpha, and we need the web.

## Decision

The server is the source of truth. The app keeps a cache of recent data and an outbox of unsent commands. Client-generated IDs make retries safe.

## Alternatives

- **PowerSync with SQLite:** a mature option for PostgreSQL and Expo, but an extra service before we know it is needed.
- **Local only:** the most private and simple, but no web access, shared use or server-side AI.
- **No offline support:** simplest, but losing an entry at the checkout breaks trust.

## Consequences

- New entries work offline; editing old ones and full reports need a connection.
- The app must show clearly which entries are still unsent.
- Client IDs and commands keep the path open to a sync engine.
- Revisit if offline use is frequent or shared editing causes conflicts.
