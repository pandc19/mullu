# ADR-0005: Code computes, AI explains

Status: Accepted | Date: 2026-12-30

## Context

AI should help improve a budget and find savings. Language models can make arithmetic mistakes, and one wrong figure undermines trust in a finance app. Transaction text is also private, and may contain hostile instructions.

## Decision

- SQL and `core` compute every total, trend, anomaly and forecast.
- Claude receives those results, or calls read-only tools with fixed parameters. It returns structured findings that cite the items used.
- AI output creates only drafts or proposals, and the user confirms them.
- Merchant rules run before AI categorization.
- AI is optional per workspace and is called only from the server.

## Alternatives

- **Send all transactions and ask for advice:** quick to demo, but costly, less private and hard to verify.
- **Model-written SQL:** flexible, but a larger security and correctness risk.
- **On-device model:** more private, but quality and web support are uncertain. Worth revisiting for categorization.

## Consequences

- Every figure can be traced to transactions.
- New kinds of analysis need new queries or tools.
- We need an evaluation set with known answers before release.
