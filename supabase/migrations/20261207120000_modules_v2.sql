-- Modules, part 2 (step 7).
--
-- 1. private.module_enabled(org, key): the same rule as org_enabled_modules()
--    (switched on AND allowed by the plan AND subscription usable), for policies.
-- 2. Action items can only be changed when the Action tracker module is enabled.
--    Enforced in RLS, so neither the UI, the REST API nor the MCP server can skip it.
-- 3. Per-module settings (jsonb). Used for the follow-up email's default tone.

create function private.module_enabled(p_org uuid, p_key text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.org_modules om
    join public.modules m on m.key = om.module_key
    join public.subscriptions s on s.org_id = om.org_id
    where om.org_id = p_org
      and om.module_key = p_key
      and om.enabled
      and s.plan >= m.min_plan
      and s.status in ('active', 'trialing', 'past_due')
  );
$$;

revoke execute on function private.module_enabled(uuid, text) from public, anon;
grant execute on function private.module_enabled(uuid, text) to authenticated, service_role;

-- ── Action items: changes need the Action tracker ─────────────
drop policy "action_items: members update" on public.action_items;

create policy "action_items: members update with action tracker" on public.action_items
  for update to authenticated
  using (private.is_member(org_id) and private.module_enabled(org_id, 'action_tracker'))
  with check (private.is_member(org_id) and private.module_enabled(org_id, 'action_tracker'));

-- ── Module settings ───────────────────────────────────────────
alter table public.org_modules
  add column settings jsonb not null default '{}'::jsonb,
  add constraint org_modules_settings_object check (jsonb_typeof(settings) = 'object'),
  add constraint org_modules_followup_tone check (
    module_key <> 'followup_email'
    or settings->>'tone' is null
    or settings->>'tone' in ('friendly', 'formal', 'short')
  );

-- Owners/admins already may update org_modules (policy "owners and admins toggle").
grant update (settings) on public.org_modules to authenticated;
