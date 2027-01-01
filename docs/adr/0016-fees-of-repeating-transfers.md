# ADR-0016: A repeating transfer keeps its fee with the charges of the series

Status: Accepted | Date: 2027-01-01

## Context

ADR-0009 (point 3) left repeating transfers without a fee. Some of them have one every month, such as an investment that comes with an insurance, and the bank shows both as one amount.

## Decision

1. **The series keeps the fee in `charges`,** like those of an expense: one at most, and a typed amount, never a percentage. One month can have another one.
2. **The record is an ordinary transfer with a fee (ADR-0003).** The fee is a posting in a spending category, not marked with `charge`, so a transfer looks the same whether it repeats or not.
3. **The user can choose the category of any fee or cost.** Bank fees is only what is proposed.

## Alternatives

- **A separate column for the fee:** a second place for the same idea, with its own version for one month.
- **Mark the fee of every transfer as a charge:** tidier, but it means changing saved records for no visible gain.

## Consequences

- No change in the database.
- The same sheet sets the fee of an expense, an income and a transfer.
