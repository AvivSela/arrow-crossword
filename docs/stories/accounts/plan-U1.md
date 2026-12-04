# U1 plan: optional sign-in in the header

> **Status:** target (built in f5901eb; user checks pending). Intent: [README.md](README.md#u1-optional-sign-in-in-the-header). Read [plan.md](plan.md) first; story status lives in the README table.

Only the user checks below remain. They cover the README's "needs user" criterion; its other criteria are checked by `npm run test:e2e` (`e2e/account.spec.js` and the existing solver and author specs). Design as built: [ADR 0009](../../decisions/0009-auth-on-public-pages.md).

## User-only steps

1. **SQL editor** (read-only; checks the live database matches the repo for signed-in solving):
   ```sql
   select policyname, cmd, roles, qual, with_check from pg_policies
    where schemaname = 'public' and tablename = 'solver_sessions';
   select p.proname,
          has_function_privilege('anon', p.oid, 'execute')          as anon,
          has_function_privilege('authenticated', p.oid, 'execute') as authenticated
     from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('set_cell', 'set_pencil_cell', 'set_checked_cells', 'mark_completed');
   select has_table_privilege('authenticated', 'public.solver_sessions', 'select') as s,
          has_table_privilege('authenticated', 'public.solver_sessions', 'insert') as i,
          has_table_privilege('authenticated', 'public.boards', 'select') as b;
   ```
   Expected: one SELECT and one INSERT policy with roles `{public}` (or including `authenticated`), no UPDATE policy; four functions, all `true`; `s`, `i`, `b` all `true`.
2. **Dashboards:** redirect URLs include `http://localhost:5173/**` and the production origin `/**`; sign-up per Q9.
3. **Google round trip:** `npm run dev`, open `/play`, sign in. Expected: back on `/play`, signed in. Repeat from `/b/<id>` and from the `/author` prompt (lands on `/author`).
4. **Two browsers** (separate browsers or profiles, not tabs): one signed in, one signed out, on the same session URL; the signed-in one starts a new game from `/b/<id>`. Expected: letters, pencil letters and check marks appear in both within a few seconds; the roster shows random numbers only; no Google name anywhere.
5. **Editor sign-out (Q10):** edit a draft, go offline, sign out from the header, sign back in. Expected: the restore offer appears.

## Stop conditions

- The user SQL shows a missing grant or a policy limited to `anon`: stop; a fix is a new migration the user must approve.
