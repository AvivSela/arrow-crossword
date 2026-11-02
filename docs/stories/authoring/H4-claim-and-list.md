# H4 (human): Claim legacy boards and first listing

Type: human. Depends on: A10 merged and deployed.

## Steps

1. Sign in once at `/author`; copy your uid from Supabase → Authentication → Users.
2. Claim the legacy boards (design §2):
   `update boards set owner_id = '<your-auth-uid>' where id in ('board-1','board-2','board-3');`
3. Publish a test board from the app (A10 flow), then list it:
   `update boards set listed = true where id = '<new id>' and status = 'published';` It should now appear on `/`.
4. Fork `board-2` from `/author`, edit, publish, check it plays; take the test board down:
   `update boards set status = 'removed', listed = false where id = '<new id>';` Its `/b/<id>` page should show not-found.
5. Run the storage-watch query from design §5 once to learn the baseline.

## Done when

- [ ] `board-1..3` appear in My boards and can be forked.
- [ ] A published board is invisible on `/` until you list it, then visible.
- [ ] A removed board no longer loads for anonymous visitors.
- [ ] "Allow new users to sign up" is set the way you want before you invite anyone (H1 note; Google's consent screen status does not gate sign-in).

Epic complete. Move the authoring items in `BACKLOG.md` to Done.
