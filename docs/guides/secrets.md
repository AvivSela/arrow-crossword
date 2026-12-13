# Secrets and dependencies

> **Status:** current how-to.

## Where credentials live

| Credential | Where | Secret? |
| --- | --- | --- |
| Supabase publishable key (`VITE_SUPABASE_ANON_KEY`) and project URL | `/srv/apps/crossword/build.env`, the GitHub secrets `VITE_SUPABASE_ANON_KEY` and `SUPABASE_URL`, local `.env` files, every built bundle | No: RLS and grants are the protection |
| Supabase secret or `service_role` key | Supabase dashboard only | Yes: it bypasses RLS. Nothing here uses it |
| Database password | Supabase dashboard and the owner's password manager | Yes |
| Google OAuth client secret | Google Cloud console and Supabase (Authentication, Providers) | Yes |
| GitHub tokens and SSH keys | Each developer machine | Yes: a push to `main` deploys |
| Deploy key (read-only) | `/var/lib/crossword-deploy/.ssh/` on docker-host | Yes |

`build.env` is `640`, owned by the server's admin user with group `apps`. The deploy service (user `runner`) reads it through that group, so keep `apps` limited to those two.

## Developer machines and AI agents

- They get the publishable key only: never the `service_role` key or the database password, in a file, a variable or a chat.
- GitHub tokens and keys carry only the scopes the work needs.
- Agents write SQL as files; the owner runs it ([database changes](database-changes.md)).

## Rotating

Rotate when a value may have leaked (committed, logged, pasted, a lost machine) and when someone loses access. For a leak, rotate first and clean up afterwards: removing it from git history does not make it safe again.

| Credential | Steps | Check |
| --- | --- | --- |
| Publishable key | Supabase, Settings, API Keys: create a new key. Put it in `build.env`, the GitHub secret and local `.env` files. Redeploy on docker-host ([deploy](deploy.md#docker-host-in-use)), then delete the old key. Tabs opened before the deploy need a reload | The site loads boards; run the `Supabase keep-alive` workflow |
| Secret or `service_role` key | Supabase, Settings, API Keys: delete the secret key and create one only if something needs it. Keep the legacy `anon` and `service_role` keys disabled | The old key is refused |
| Database password | Supabase, Database settings: reset it | The dashboard SQL editor still works |
| Google OAuth client secret | Google Cloud, Credentials: add a new secret, paste it into Supabase, then delete the old one | A Google sign-in succeeds |
| GitHub token | GitHub, Settings: revoke it, then `gh auth login` on the machine | `gh auth status` |
| SSH key | GitHub, Settings, SSH keys: delete it, then add a new one | `ssh -T git@github.com` |
| Deploy key | Delete it in the repository's Deploy keys and on docker-host, run `install.sh` again and add the new one | `sudo systemctl start crossword-deploy` succeeds |

After a leak, also check the Supabase logs and the repository's recent commits and workflow runs.

## Adding a dependency

Before adding a package, state in the pull request why it is needed, and check:

- The platform or an existing dependency cannot reasonably do it.
- It is maintained, and the name is the intended one (no look-alike).
- Its install scripts and the packages it brings with it.
- `npm audit` is clean afterwards, and `package-lock.json` is committed.

When adding or updating by hand, take only versions at least 7 days old, including the packages they bring with them. Dependabot waits the same (`cooldown` in `.github/dependabot.yml`), and so do the tool versions pinned in CI (gitleaks, Trivy). A fix for a known vulnerability may be taken sooner; say so in the pull request.

```sh
npm view <package> time   # release dates
npm install <package> --before="$(date -d '7 days ago' +%F)"
```

Use `npm install` for this: `npm update --before` fails when `package.json` already asks for a newer version.

CI and the Docker build install with `npm ci`.
