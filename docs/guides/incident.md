# When something goes wrong

One page for the owner. Do the first step that fits, then write down what happened and what changed.

## Reports come in through

- Vulnerabilities: GitHub, this repository, Security, "Report a vulnerability" (private). `security.txt` points there.
- Abusive content and privacy requests: the contact address on `/contact`.
- `security.txt` (`public/.well-known/`) expires one year after it was written. Renew it before then by moving its `Expires` date forward; the deploy check only tests that the file is served.

## Steps

| Problem | Do this | Check |
| --- | --- | --- |
| A key or token leaked | Rotate it ([secrets](secrets.md)). Start with the Cloudflare token and the Supabase keys | The row's check in the rotation table |
| Strangers are signing in or creating accounts | Supabase, Authentication: switch off new sign-ups (they are off at launch). Look at the accounts: `supabase/tests/access-check.sql` | The query lists only known accounts |
| A board or picture must come down | Take the board down on `/admin`; for a picture follow [pictures](pictures.md), "Take a picture down" | The picture address answers 404 |
| A bad deploy | Roll back ([deploy](deploy.md), "Rolling back"), then revert the commit | `scripts/check-deploy.mjs` passes |
| The site must go dark now | Pause it ([deploy](deploy.md), "Pausing the site") | The address stops answering |
| A user asks for deletion | [account-deletion](account-deletion.md) | The last step's verification query |

SQL is never rolled back with a deploy. A rolled-back version holds the keys it was built with, so rotate first and redeploy after.

## Weekly check

Once a week, five minutes:

- Better Stack: both monitors (the site page and the Supabase data read) show Up. Alerts go to the owner's email.
- Supabase, Usage: database size (Free limit 500 MB per organization), egress (act at 70% of 5 GB), Realtime messages and peak connections (limits in [ADR 0050](../adr/0050-realtime-channels-stay-public.md)).
- Boards: look over new and reported boards on `/admin` and take down what must go.
- Logs last one day, so a problem seen late may have no trace left.

## Telling people

- Who is affected: signed-in authors have an account (a Google address held by Supabase). A game session holds no account data.
- If personal data may have been exposed: write a notice (what happened, what data, what changed, whom to contact), put it on the site, and tell affected authors by email. The legal duty to notify, and to whom, is set by the legal review (`launch.md`). [REVIEW]

## Logs

- Supabase keeps API and database logs for one day on the Free plan. Look soon after an incident.
- Cloudflare Workers Logs, Logpush and Web Analytics are off. Cloudflare's own edge logs are outside our control (the privacy text says so).
- The moderation log table keeps board titles and the moderator's id.
