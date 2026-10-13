# H1 (human): Google OAuth and Supabase auth setup

Design: §1. Type: human. Depends on: none. Blocks the live check of A2.

## Steps

1. Google Cloud: create a Web OAuth client. Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
2. OAuth consent screen: User type **External**, publishing status **In production** (not Testing). Scopes: `openid`, `email`, `profile` only. Note whether Google demands verification; if it does, record that here before continuing.
3. Supabase → Authentication → Providers: enable **Google** (client id and secret from step 1); disable **Email**.
4. Supabase → Authentication → Sign In / Providers: **Allow anonymous sign-ins = OFF**.
5. Supabase → Authentication → URL Configuration: Site URL = production origin; Redirect URLs include `http://localhost:5173/**` and the production origin `/**`.

## Done when

- [ ] `curl -s -X POST "$VITE_SUPABASE_URL/auth/v1/signup" -H "apikey: $VITE_SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d '{"email":"x@example.com","password":"Passw0rd!x"}'` returns an error (email signups disabled).
- [ ] The same POST with body `{}` returns an error (anonymous sign-ins disabled).
- [ ] Consent screen shows "In production"; verification outcome noted below.

Verification note: _(fill in)_
