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

## On staging

The staging database can't be reached from outside the droplet, so the import goes through an SSH tunnel. Without these steps, the same command uses the local database. `<ip>` is the droplet's address.

**Before:** deploy the latest `main`, replace the export in `data/` with a new one, complete the review file, and run a backup of `mullu-staging` in Coolify.

**1. Find the database.** In Coolify, open the terminal of the server (not of the app) and run this. It prints the private address of each PostgreSQL container. Use the one of `shared-postgres`; `coolify-db` is Coolify's own:

```sh
docker inspect -f '{{.Name}} {{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' $(docker ps --format '{{.Names}} {{.Image}}' | grep postgres | cut -d' ' -f1)
```

The rest runs on the laptop, because the export and the import command are only there.

**2. Open the tunnel,** with that address. It prints nothing and stays open: leave this terminal alone.

```sh
ssh -N -L 5433:<private address>:5432 -o IdentitiesOnly=yes -i ~/.ssh/shared_apps_ed25519 root@<ip>
```

**3. In a second terminal, in this repository,** type the password of `mullu_app`. It is in `DATABASE_URL` in Coolify, between `mullu_app:` and `@`. Nothing shows while typing:

```sh
read -s PGPASSWORD && export PGPASSWORD
```

**4. Point this terminal at staging:**

```sh
export DATABASE_URL='postgresql://mullu_app@localhost:5433/mullu-staging'
```

**5. Try it.** The first line must say `Database: mullu-staging`. Nothing is saved:

```sh
pnpm import:history data/<export>.xlsx --year 2026 --email <who signs in>
```

**6. Save it,** if the totals look right: the same command with `--commit` at the end.

**7. Close both terminals.** The password and the connection go with them.
