# ADR-0003: Double-entry ledger behind a simple interface

Status: Accepted | Date: 2026-12-30

## Context

The sample data shows what a list of incomes and expenses cannot express: transfers stored twice, fees detached from transfers, investments and cash counted as spending, and repayments counted as income. AI advice built on those totals would be wrong.

## Decision

Store each transaction as postings that sum to zero. Treat categories as income and expense accounts. The interface uses only everyday words: expense, income, transfer, owed.

## Alternatives

- **Single table with signed amounts and a type:** quicker to start, but splits, fees, installments and shared expenses each become special cases.
- **Event sourcing:** a complete history, but more machinery than needed. An audit record is enough.

## Consequences

- Transfers, fees, splits, debts and card payments share one mechanism.
- PostgreSQL can reject unbalanced data.
- Queries and entry forms need a translation layer in `core`.
- Changing this later would mean migrating all history, so it should be settled before phase 0.
