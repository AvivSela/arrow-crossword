-- Access review: who can sign in and who can moderate. Select-only: it changes nothing.
-- Paste into the Supabase SQL editor and run it. It returns one list.
-- The result holds email addresses: do not paste it into an issue or a pull request.
--
-- Expected:
--   every `moderator` row is a current moderator
--   every `account` row is someone you know, with provider `google` and anonymous false

select case when a.user_id is null then 'account' else 'moderator' end as kind,
       u.email,
       a.note,
       (select string_agg(i.provider, ', ' order by i.provider) from auth.identities i where i.user_id = u.id)
         as providers,
       u.is_anonymous as anonymous,
       u.created_at,
       u.last_sign_in_at
from auth.users u
left join admins a on a.user_id = u.id
order by kind desc, u.last_sign_in_at desc nulls last;
