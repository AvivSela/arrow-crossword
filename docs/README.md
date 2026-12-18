# Docs

| File | Answers |
| --- | --- |
| [architecture.md](architecture.md) | How does the system work now? |
| [data-model.md](data-model.md) | What is stored, and what makes a board valid? |
| [adr/](adr/README.md) | Why was it done this way? |
| [guides/testing.md](guides/testing.md) | How do I test it? |
| [guides/database-changes.md](guides/database-changes.md) | How do I change the database? |
| [guides/deploy.md](guides/deploy.md) | How is it deployed? |
| [guides/launch.md](guides/launch.md) | What is left before a public launch? |
| [guides/account-deletion.md](guides/account-deletion.md) | How do I delete an account? |
| [guides/pictures.md](guides/pictures.md) | How do I take down, check and clean up pictures? |
| [guides/incident.md](guides/incident.md) | What do I do when something goes wrong? |
| [guides/secrets.md](guides/secrets.md) | Where are the credentials, how do I rotate them, and when may I add a package? |
| [backlog.md](backlog.md) | What is waiting, and what might come later? |

`quality-log.csv` is data; the weekly rows are on the `quality-log` branch ([ADR 0032](adr/0032-main-takes-only-checked-pull-requests.md)).

The code wins over these docs: if they disagree, fix the doc. Plans and notes in progress go in `.claude/plans/` (gitignored), not here.
