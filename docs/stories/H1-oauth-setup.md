# H1 (human): Google OAuth and Supabase auth setup

Design: §1. Type: human. Depends on: none. Blocks the live check of A2.

## Steps

1. Google Cloud: create a Web OAuth client. Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
2. OAuth consent screen: User type **External**, publishing status is irrelevant for access (Google does not gate basic scopes, see the note below; Testing is fine). Scopes: `openid`, `email`, `profile` only. Note whether Google demands verification; if it does, record that here before continuing.
3. Supabase → Authentication → Providers: enable **Google** (client id and secret from step 1); disable **Email**.
4. Supabase → Authentication → Sign In / Providers: **Allow anonymous sign-ins = OFF**.
5. Supabase → Authentication → URL Configuration: Site URL = production origin; Redirect URLs include `http://localhost:5173/**` and the production origin `/**`.

## Done when

- [x] `curl -s -X POST "$VITE_SUPABASE_URL/auth/v1/signup" -H "apikey: $VITE_SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d '{"email":"x@example.com","password":"Passw0rd!x"}'` returns an error (email signups disabled).
- [x] The same POST with body `{}` returns an error (anonymous sign-ins disabled).
- [x] Consent screen is External with only `openid email profile`; no verification needed.
- [ ] Supabase → Authentication → Sign In / Providers → "Allow new users to sign up" is **off** once your own accounts exist (this, not Google, is the sign-in gate).

Status: H1 done 2026-10-18 except the sign-up toggle item above (a human decision).

Verification note: Left in Testing. Found 2026-10-19 that Testing does not restrict sign-in for basic scopes: an account not in the test-user list (and not a project member) signed in. [Google Cloud Help](https://support.google.com/cloud/answer/15549945) confirms the carve-out. Publishing is therefore not needed for A10/H4; the sign-up toggle is the gate. Scopes: openid, email, profile only. No verification requested. Email provider and anonymous sign-ins disabled; both curl checks returned errors (email_provider_disabled, anonymous_provider_disabled) on 2026-10-18.
