-- Modules: Action tracker gating in RLS, module settings.
-- Run with: npx supabase test db   (needs `npx supabase db reset` first: uses seed data)
-- Seed: Acme (Team, all modules on): alice owner, carol member.
--       Bluebird (Free, only Summary on): bob owner.
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.login_as(p_email text) returns void language plpgsql as $$
declare v_id uuid;
begin
  reset role;
  select id into v_id from auth.users where email = p_email;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_id, 'role', 'authenticated', 'email', p_email)::text, true);
  execute 'set local role authenticated';
end $$;

create function tests.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

grant execute on all functions in schema tests to anon, authenticated;
grant all on all tables in schema pg_temp to anon, authenticated;
grant all on all sequences in schema pg_temp to anon, authenticated;

-- ── module_enabled() follows plan + toggle ───────────────────
select ok(private.module_enabled('aaaaaaaa-0000-4000-8000-000000000001', 'action_tracker'),
  'Acme (Team) has the Action tracker');
select ok(not private.module_enabled('bbbbbbbb-0000-4000-8000-000000000002', 'action_tracker'),
  'Bluebird (Free) has no Action tracker');

-- A Free workspace switching a Team module on still doesn't get it.
update public.org_modules set enabled = true
where org_id = 'bbbbbbbb-0000-4000-8000-000000000002' and module_key = 'action_tracker';
select ok(not private.module_enabled('bbbbbbbb-0000-4000-8000-000000000002', 'action_tracker'),
  'A Team module switched on in a Free workspace stays unavailable');

-- ── Action items need the Action tracker ─────────────────────
select tests.login_as('bob@recapwell.test');
update action_items set done = true where org_id = 'bbbbbbbb-0000-4000-8000-000000000002';
select tests.logout();
select is((select count(*) from action_items where org_id = 'bbbbbbbb-0000-4000-8000-000000000002' and done)::int, 0,
  'Without the Action tracker, an owner cannot tick off items (Free)');

select tests.login_as('carol@recapwell.test');
select lives_ok($$ update action_items set owner_name = 'Dana', due_date = current_date + 7
                   where text = 'Finish the sitemap' $$,
  'With the Action tracker, a member can reassign and reschedule');
select tests.logout();
select is((select owner_name from action_items where text = 'Finish the sitemap'), 'Dana',
  'The change was saved');

-- Alice switches the Action tracker off → Carol can no longer change items.
select tests.login_as('alice@recapwell.test');
update org_modules set enabled = false
where org_id = 'aaaaaaaa-0000-4000-8000-000000000001' and module_key = 'action_tracker';
select tests.login_as('carol@recapwell.test');
update action_items set done = true where text = 'Finish the sitemap';
select tests.logout();
select is((select done from action_items where text = 'Finish the sitemap'), false,
  'After the module is switched off, changes are ignored by RLS');

-- Columns outside the grant stay read-only even with the module on.
select tests.login_as('alice@recapwell.test');
update org_modules set enabled = true
where org_id = 'aaaaaaaa-0000-4000-8000-000000000001' and module_key = 'action_tracker';
select throws_ok($$ update action_items set text = 'Rewritten' where org_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  '42501', null, 'Item text cannot be changed by users');

-- ── Module settings ──────────────────────────────────────────
select lives_ok($$ update org_modules set settings = '{"tone":"formal"}'
                   where org_id = 'aaaaaaaa-0000-4000-8000-000000000001' and module_key = 'followup_email' $$,
  'An owner can set the follow-up tone');
select throws_ok($$ update org_modules set settings = '{"tone":"angry"}'
                    where org_id = 'aaaaaaaa-0000-4000-8000-000000000001' and module_key = 'followup_email' $$,
  '23514', null, 'Unknown tones are rejected');

select tests.login_as('carol@recapwell.test');
update org_modules set settings = '{"tone":"short"}'
where org_id = 'aaaaaaaa-0000-4000-8000-000000000001' and module_key = 'followup_email';
select tests.logout();
select is((select settings->>'tone' from org_modules
           where org_id = 'aaaaaaaa-0000-4000-8000-000000000001' and module_key = 'followup_email'), 'formal',
  'A member cannot change module settings');

select tests.login_as('bob@recapwell.test');
update org_modules set settings = '{"tone":"short"}'
where org_id = 'aaaaaaaa-0000-4000-8000-000000000001' and module_key = 'followup_email';
select tests.logout();
select is((select settings->>'tone' from org_modules
           where org_id = 'aaaaaaaa-0000-4000-8000-000000000001' and module_key = 'followup_email'), 'formal',
  'Another workspace cannot change module settings');

select * from finish();
rollback;
