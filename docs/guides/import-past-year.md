# Importing a past year

For comparing with an earlier year when the budget was started by hand. `pnpm import:budget` creates a new budget; `pnpm import:history` adds to an existing one.

1. `pnpm import:history data/<export>.xlsx --year 2026` writes `data/history-2026.xlsx`, a review file with one row per old account and category.
2. Fill in **Goes to** with a category of the app, in English or Spanish: `Food > Groceries`, or only `Groceries` when no other has that name. Accounts are matched by name and need an answer only when the name differs. Other answers:

   | Answer | Meaning |
   |---|---|
   | `By name` | Run step 1 again: the category gets a row for each record name. Answers are kept |
   | `New: Shopping > Courier` | Creates the category if it does not exist |
   | `Account: Fund` | Not spending: a transfer to that investment account, or from it when the old record was income. The account is created if it does not exist |
   | `Closed` | For an old account no longer used. It is created hidden, with nothing in it |
   | `Leave out` | Not imported |
   | `No account` | For an old account that is not in the app. Its records count in the month, and its name is kept as a note |

3. Add `--email <who signs in>` to try it on the database in `DATABASE_URL`. It shows the totals and saves nothing.
4. Add `--commit` to save.

How it behaves:

- **No balance changes.** The balances typed in the app already include that year. Each account's starting balance is lowered or raised by exactly what the records add. If any balance would differ, nothing is saved.
- An investment the import creates starts with what was put in minus what came back, and never below zero. With nothing left in it, it is created hidden. Correct its balance in the app afterwards.
- A record with a tag and a note is named after both, as in `Delivery - Pizza place`.
- Income, spending, transfers and fees are imported. Opening balances, corrections and recurring series are not: old subscription charges arrive as separate records.
- A transfer needs both accounts. Otherwise it is left out.
- A second run adds only new records. To change where something goes, take the import out and repeat.
- It warns about records already in the app with the same day, kind and amount.
- `--remove --commit` with the email, and no file, takes it all out again, with the accounts and categories it created unless they are in use.
- An imported record is like any other: deleting it in the app changes that account's balance.

## Something imported is wrong

The database never needs a reset for this.

| What is wrong | What to do |
|---|---|
| The app shows or asks for something badly | Nothing with the data. Deploy the fix, and the records stay |
| A few records | Open each one in the app and change it. "See all" finds them by name, category or amount |
| A whole category or name went to the wrong place | Change its answer in the review file, take the import out with `--remove --commit`, and import again |

Taking the import out also takes out the changes made by hand to imported records. So collect what needs the review file, import again once, and only then correct single records. Accounts, recurring payments, budgets and records added in the app stay, with one exception: an imported record that was made recurring must have that payment deleted first.

## On staging

The command runs on the laptop, because the export and the review file are only there. It reaches the staging database through DBeaver's tunnel. The connection is the one described in `new-app-database.md` in `shared-infra`, section "GUI client".

**Before:** deploy the latest `main`, put the last export in `data/`, complete the review file, and run a backup of `mullu-staging` in Coolify.

**1. Open the tunnel in DBeaver.** Edit the `mullu-staging` connection: in the **SSH** tab, under **Advanced settings**, set **Local port** to `5433`. This is needed once; without it DBeaver picks a different port each time. Then connect, and leave DBeaver open.

**2. In a terminal, in this repository,** type the password of `mullu_app` (the one saved in DBeaver) and press Enter. Nothing shows while typing:

```sh
read -s PGPASSWORD && export PGPASSWORD
```

**3. In the same terminal,** choose staging. Without this, the import uses the local database:

```sh
export DATABASE_URL='postgresql://mullu_app@localhost:5433/mullu-staging'
```

**4. Try it.** It must say `Database: mullu-staging`. Nothing is saved:

```sh
pnpm import:history data/<export>.xlsx --year 2026 --email <who signs in>
```

**5. Save it,** if the totals look right: the same command with `--commit` at the end.

**6. Close the terminal.** The password and the connection go with it.

### If it does not connect

| Message | Fix |
|---|---|
| `ECONNREFUSED` | The tunnel is closed: connect in DBeaver, and check that the local port is `5433` |
| DBeaver does not connect either | The container's address changed. Get it again, as in step A of that section, and update **Host** in the **Main** tab |
| `password authentication failed` | Repeat step 2 |
| `Nobody signs in with that email here` | Use the email that signs in to the app |

### Looking at the result with a query

As `mullu_app` every table looks empty, because each budget is protected ([ADR-0006](../adr/0006-workspaces-from-day-one.md)). Choose the budget first, in the same script:

```sql
BEGIN;
SELECT set_config('app.workspace_id', '<budget id>', true);
SELECT type, count(*) FROM "transaction" WHERE source = 'budget-app-history' GROUP BY type;
COMMIT;
```

The budget's ID comes from a connection as `postgres` to the same database: `SELECT id, name FROM workspace;`. Use queries only to read. To take the import out, use `--remove`.
