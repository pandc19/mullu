# Git flow

| Branch | Purpose |
|---|---|
| `type/short-description` | One change, off `main`. Deleted after merging |
| `main` | Finished work. Only through pull requests that pass CI. Merging deploys nothing |
| `staging` | What the server runs. Always a commit of `main`. Nobody commits to it |

```sh
pnpm deploy:staging --check   # what would go out
pnpm deploy:staging           # shows it, asks, and deploys
```

The command refuses a commit whose checks on `main` have not passed, and says when the database changes. It moves the branch forward instead of merging, so `staging` never differs from the `main` that was tested.

- **Urgent fix:** the same path, with a small pull request.
- **Going back:** revert on `main` with a pull request, then deploy. Migrations are not undone.
- **Production, later:** a `production` branch moved the same way, from what `staging` already runs.
