# ADR-0008: Three test suites, one real database

Status: Accepted | Date: 2026-12-30

## Context

A mistake in money, recurrence or workspace isolation destroys trust, and quick entry can break without any calculation being wrong. The owner's `comprobify-erp` repository already separates unit, integration and end-to-end tests.

## Decision

Use the same layout. **Vitest** runs unit tests beside the code and integration tests in `tests/integration`. **Playwright** runs end-to-end tests in `tests/e2e`.

Integration tests use the local `postgres18` container and a `postgres:18` service in CI, never a mock, and connect with the app's own role. End-to-end tests will use a separate `mullu-e2e` database once there is an app.

All three run on every pull request.

## Consequences

- Row-level security and the balance trigger are tested as they run in production.
- Integration tests need Docker, and their files can't run in parallel.
- End-to-end tests start with the prototype and must be moved to the app in Phase 1.

## Alternatives considered

- **Testcontainers:** isolated, but slower and a second way to create the role.
- **End-to-end only on `main`**, as in `comprobify-erp`: the suite takes seconds here, so there is no reason to find failures after merging.
