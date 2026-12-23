create table private.erp_followups (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  kind text not null check (kind in ('officer','agm','term_item','special_record','review')),
  target_day date not null check (isfinite(target_day)),
  stage text not null check (stage in ('open','contacted','waiting','won','closed','mail')),
  next_date date check (isfinite(next_date)),
  memo text not null check (length(memo)<=1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default clock_timestamp(),
  check ((stage in ('contacted','waiting')) = (next_date is not null))
);
create index erp_followups_case on private.erp_followups(company_id,kind,target_day,created_at desc);
alter table private.erp_followups enable row level security;
revoke all on private.erp_followups from public,anon,authenticated;

create function public.erp_home() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  admin boolean := coalesce(public.is_approved_admin(),false);
  permitted boolean;
begin
  select admin or (p.role='staff' and s.can_manage_deadlines) into permitted
    from public.profiles p left join public.office_staff_permissions s on s.user_id=p.id
    where p.id=auth.uid() and p.status='approved' and not p.must_change_password
      and (admin or (p.role='staff' and s.is_active));
  if permitted is null then raise insufficient_privilege; end if;
  if not permitted then return jsonb_build_object('admin',false,'permitted',false); end if;
  return (
    with firms as materialized (
      select id,name from public.companies where admin or public.can_manage_deadlines_for_company(id)
    ), events as (
      select e.id,e.company_id,f.name company_name,e.kind,e.target_day,e.stage,e.next_date,e.memo,e.created_at
      from private.erp_followups e join firms f on e.company_id=f.id
      union all
      select d.delivery_key,o.company_id,f.name,'officer',d.expiry,'mail',null,'자동 안내 메일 접수',max(d.claimed_at)
      from private.term_notice_deliveries d join public.company_officers o on o.id=d.officer_id
      join firms f on f.id=o.company_id where d.provider_id is not null
      group by d.delivery_key,o.company_id,f.name,d.expiry
    )
    select jsonb_build_object('admin',admin,'permitted',true,'count',(select count(*) from firms),
      'rows',coalesce((select jsonb_agg(to_jsonb(d)-'details') from public.list_upcoming_company_deadlines() d),'[]'),
      'events',coalesce((select jsonb_agg(e order by e.created_at desc,e.id desc) from events e),'[]'))
  );
end $$;

create function public.record_erp_followup(p_company uuid,p_kind text,p_day date,p_stage text,
  p_next date,p_memo text,p_previous uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare last_id uuid;
begin
  if not exists (select from public.profiles where id=auth.uid() and status='approved'
      and role in ('admin','staff') and not must_change_password)
    or public.can_manage_deadlines_for_company(p_company) is not true then
    raise insufficient_privilege;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_company::text,0));
  select id into last_id from private.erp_followups where company_id=p_company and kind=p_kind
    and target_day=p_day and stage<>'mail' order by created_at desc,id desc limit 1;
  if p_stage<>'mail' and last_id is distinct from p_previous then
    raise sqlstate 'PT409' using message='stale state';
  end if;
  if last_id is null and not exists (
    select from public.list_upcoming_company_deadlines() d where d.company_id=p_company
    and (case when source_type='officer' and target_date is null then 'agm' else source_type end)=p_kind
    and coalesce(target_date,reminder_date)=p_day
  ) then raise sqlstate 'PT409' using message='deadline changed'; end if;
  insert into private.erp_followups(company_id,kind,target_day,stage,next_date,memo)
    values(p_company,p_kind,p_day,p_stage,p_next,trim(p_memo)) returning id into last_id;
  return last_id;
end $$;
revoke all on function public.erp_home(),public.record_erp_followup(uuid,text,date,text,date,text,uuid) from public,anon;
grant execute on function public.erp_home(),public.record_erp_followup(uuid,text,date,text,date,text,uuid) to authenticated;
