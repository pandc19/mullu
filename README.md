# Mullu

A personal finance app: accounts, income and expenses, transfers, credit cards, recurring payments, budgets, and an AI analyst that explains where money goes and proposes what to cut.

**Status:** in phase 1, on [staging](docs/deployment.md) and in use by its owner. It has accounts, records, transfers, recurring payments, monthly budgets and charts, in English and Spanish. What is left is in the [roadmap](docs/roadmap.md).

It starts as a single-user tool that replaces the iPhone app "Budget". It is designed so it can later be sold as a SaaS.

## Documentation

What the system is, in `docs/`:

| Document | What it answers |
|---|---|
| [PRD](docs/PRD.md) | What we are building, for whom, and what is out of scope |
| [Roadmap](docs/roadmap.md) | In what order, and how we know each phase is done |
| [Architecture](docs/architecture.md) | Stack, components, security, AI design |
| [Data model](docs/data-model.md) | Ledger tables, rules, worked examples |
| [Deployment](docs/deployment.md) | How staging runs on the shared droplet |
| [Brand](docs/brand.md) | Logo, colours, type and voice |
| [Decisions](docs/adr/README.md) | Why we chose what we chose |

How to do something, in `docs/guides/`:

| Guide | When |
|---|---|
| [Local setup](docs/guides/local-setup.md) | Running the app, its databases and the import on a computer |
| [Git flow](docs/guides/git-flow.md) | Branches, pull requests and deploying |
| [Testing](docs/guides/testing.md) | The three test suites and how to run them |
| [CI](docs/guides/ci.md) | What runs on each pull request, and what we left out |
| [Importing a past year](docs/guides/import-past-year.md) | Adding a year of the old app to a budget in use, staging included |
| [Backups](docs/guides/backups.md) | Downloading the data, restoring it, and moving to another environment |

To look up, in `docs/reference/`:

| Document | What it holds |
|---|---|
| [The Budget app's export](docs/reference/budget-app-export.md) | How its file maps to our model |
| [Budget app research](docs/reference/budget-app-research.md) | What that app does well and badly |

## Name

Mullu is the Kichwa name of the *Spondylus* shell, valued and traded across the Andes long before coins. See [Brand](docs/brand.md).

## Development

```sh
pnpm dev     # http://localhost:8081
pnpm check   # lint, format, types and every test
```

The first time, follow [Local setup](docs/guides/local-setup.md).

## Conventions

- A decision that is expensive to reverse gets an ADR. Accepted ADRs are not rewritten; a new one supersedes them.
- Real financial data stays out of the repository. Put exports in `data/`, which git ignores. Tests use synthetic fixtures.
