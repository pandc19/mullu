# Backups

Staging's database is backed up daily to Spaces ([Deployment](../deployment.md)). The app's own file is a second copy that you can keep and read.

## The app's file

**Settings → Download my data** gives an Excel file with the whole budget. To load it into another database that doesn't have that budget:

```sh
pnpm backup:restore mullu-2027-01-31.xlsx            # checks the file, saves nothing
pnpm backup:restore mullu-2027-01-31.xlsx --commit   # saves it and prints the balances
pnpm owner:create --workspace <id>                   # who signs in; the command above prints the ID
```

Set `DATABASE_URL` before the command to use a database other than `mullu-dev`. The hidden sheets are the ones read back, so changes made in Excel are ignored.

## Moving to another environment

Until there is a production environment, staging holds the owner's real data. Never reset it.

- **With a database dump:** use a backup from Spaces and the restore section of `new-app-database.md` in `shared-infra`. It keeps everything, sign-in included.
- **With the app's own file:** download it in Settings, open an SSH tunnel to the new database as in [Importing a past year](import-past-year.md#on-staging), and run `pnpm backup:restore <file> --commit` with `DATABASE_URL` pointing at it. Then create the owner with `--workspace <id>`. The budget must not exist there yet.
