# ADR-0006: Workspaces from day one

Status: Accepted | Date: 2026-12-30

## Context

There is one user now, with possible paying customers and shared households later. Adding tenant isolation to existing financial data is risky.

## Decision

Every tenant table has a `workspace_id`. Users access data through membership, enforced by row-level security, forced on table owners as well. Automated tests use two workspaces to prove isolation. Billing, invitations and roles beyond owner wait until phase 4.

## Alternatives

- **`user_id` on every row:** simpler, but shared households would require a migration.
- **One database per customer:** stronger isolation, but too much to operate at this scale.

## Consequences

- A small cost now: one more column, policies and tests.
- One person can keep separate workspaces, for example personal and freelance.
- Policies must be indexed and reviewed, because a mistake there exposes private data.
