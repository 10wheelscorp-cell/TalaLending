-- Run on a new Supabase project. Financial writes are restricted to the RPC below.
create extension if not exists pgcrypto;
create sequence public.borrower_refs;
create sequence public.loan_refs;
create sequence public.payment_refs;
create table public.profiles(id uuid primary key references auth.users(id), role text not null default 'admin' check(role in ('admin','collector')), created_at timestamptz not null default now());
create table public.borrowers(id uuid primary key default gen_random_uuid(), ref text not null unique default ('BRW-'||lpad(nextval('public.borrower_refs')::text,6,'0')), first_name text not null check(length(trim(first_name))>0), middle_name text not null default '', last_name text not null check(length(trim(last_name))>0), nickname text not null default '', mobile text not null check(length(trim(mobile))>0), email text not null default '', address text not null default '', method text not null check(method in ('Cash','GCash','Maya','Bank Transfer','Other')), notes text not null default '', archived boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), administrator uuid not null references public.profiles(id));
create table public.loans(id uuid primary key default gen_random_uuid(), ref text not null unique, borrower_id uuid not null references public.borrowers(id), principal bigint not null check(principal between 1 and 100000000000), rate_bps int not null check(rate_bps between 0 and 10000), weeks int not null check(weeks between 1 and 104), release_date date not null, method text not null check(method in ('Cash','GCash','Maya','Bank Transfer','Other')), reference text not null default '', notes text not null default '', allow_advance boolean not null default true, cancelled boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), administrator uuid not null references public.profiles(id));
alter table public.loans add column repayment_rules jsonb not null default '{"interest":"flat_original_principal","allocation":"oldest_installment_interest_first","frequency_days":7,"advance_interest":false,"late_fees":false,"early_settlement":"original_interest_payable"}'::jsonb;
create table public.repayment_schedules(id uuid primary key default gen_random_uuid(), loan_id uuid not null references public.loans(id), week int not null check(week>0), due_date date not null, principal bigint not null check(principal>=0), interest bigint not null check(interest>=0), unique(loan_id,week));
create table public.payments(id uuid primary key default gen_random_uuid(), ref text not null unique default ('PAY-'||lpad(nextval('public.payment_refs')::text,6,'0')), loan_id uuid not null references public.loans(id), date date not null, amount bigint not null check(amount between 1 and 100000000000), method text not null check(method in ('Cash','GCash','Maya','Bank Transfer','Other')), reference text not null default '', notes text not null default '', request_id uuid not null unique, reversed boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), administrator uuid not null references public.profiles(id));
create table public.payment_allocations(payment_id uuid not null references public.payments(id), installment_id uuid not null references public.repayment_schedules(id), principal bigint not null check(principal>=0), interest bigint not null check(interest>=0), primary key(payment_id,installment_id), check(principal+interest>0));
create table public.capital_transactions(id uuid primary key default gen_random_uuid(), type text not null check(type in ('Initial Capital','Additional Capital','Capital Withdrawal','Owner''s Withdrawal')), date date not null, amount bigint not null check(amount between 1 and 100000000000), notes text not null default '', reversed boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), administrator uuid not null references public.profiles(id));
create table public.expenses(id uuid primary key default gen_random_uuid(), date date not null, category text not null, description text not null check(length(trim(description))>0), amount bigint not null check(amount between 1 and 100000000000), method text not null check(method in ('Cash','GCash','Maya','Bank Transfer','Other')), notes text not null default '', reversed boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), administrator uuid not null references public.profiles(id));
create table public.collection_notes(id uuid primary key default gen_random_uuid(), borrower_id uuid not null references public.borrowers(id), loan_id uuid not null references public.loans(id), installment_id uuid references public.repayment_schedules(id), date date not null, type text not null, notes text not null default '', promised_date date, created_at timestamptz not null default now(), administrator uuid not null references public.profiles(id));
create table public.audit_logs(id uuid primary key default gen_random_uuid(), action text not null, entity_id uuid, previous jsonb, next jsonb, reason text not null default '', created_at timestamptz not null default now(), administrator uuid not null references public.profiles(id));
create table public.application_settings(id boolean primary key default true check(id), data jsonb not null, updated_at timestamptz not null default now());
insert into public.application_settings(data) values ('{"name":"TALA","logo":"","currency":"PHP","timezone":"Asia/Manila","contact":"","rate_bps":500,"weeks":4,"max_weeks":52,"allow_advance":true,"popup":true,"upcoming_days":7,"due_today":true,"overdue":true,"templates":{"today":"Hi [Name]! Friendly reminder lang po that your payment of [Amount] is due today, [Date]. Kindly send your payment confirmation once settled. Thank you!","overdue":"Hi [Name]! Friendly reminder lang po regarding your remaining payment of [Amount], which was due on [Date]. Please let us know when we can expect your payment. Thank you!","upcoming":"Hi [Name]! This is a friendly reminder that your payment of [Amount] is due on [Date]. Thank you!"}}');
create index on public.loans(borrower_id);
create index on public.repayment_schedules(due_date);
create index on public.payments(loan_id,date,created_at);
create index on public.payment_allocations(installment_id);
create index on public.collection_notes(loan_id,date);
create index on public.expenses(date);
create index on public.capital_transactions(date);

create function public.is_admin() returns boolean language sql stable security definer set search_path=public,pg_temp as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='admin') $$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;
do $$ declare t text; begin foreach t in array array['profiles','borrowers','loans','repayment_schedules','payments','payment_allocations','capital_transactions','expenses','collection_notes','audit_logs','application_settings'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy admin_select on public.%I for select to authenticated using (public.is_admin())',t);
end loop; end $$;
revoke all on sequence public.borrower_refs, public.loan_refs, public.payment_refs from anon,authenticated;

create view public.installment_balances with (security_invoker=true) as
select s.*, coalesce(sum(a.principal),0)::bigint principal_paid, coalesce(sum(a.interest),0)::bigint interest_paid,
 (s.principal+s.interest-coalesce(sum(a.principal+a.interest),0))::bigint remaining
from public.repayment_schedules s join public.loans l on l.id=s.loan_id and not l.cancelled
left join public.payment_allocations a on a.installment_id=s.id group by s.id;
create view public.notifications with (security_invoker=true) as
select s.id installment_id, s.loan_id,s.due_date,s.remaining, (case when s.due_date<(now() at time zone 'Asia/Manila')::date then 'overdue' when s.due_date=(now() at time zone 'Asia/Manila')::date then 'today' else 'upcoming' end) reminder_type
from public.installment_balances s cross join public.application_settings cfg where s.remaining>0 and s.due_date<=(now() at time zone 'Asia/Manila')::date+(cfg.data->>'upcoming_days')::int
and (s.due_date>(now() at time zone 'Asia/Manila')::date or (s.due_date=(now() at time zone 'Asia/Manila')::date and (cfg.data->>'due_today')::boolean) or (s.due_date<(now() at time zone 'Asia/Manila')::date and (cfg.data->>'overdue')::boolean));
create view public.reminder_templates with (security_invoker=true) as select data->'templates' templates from public.application_settings;
create view public.cash_ledger with (security_invoker=true) as
select id,date,created_at,(case when type like '%Withdrawal' then -amount else amount end) delta,type description from public.capital_transactions where not reversed
union all select id,release_date,created_at,-principal,'Loan release' from public.loans where not cancelled
union all select id,date,created_at,amount,'Collection' from public.payments where not reversed
union all select id,date,created_at,-amount,'Expense' from public.expenses where not reversed;
revoke all on public.installment_balances,public.notifications,public.reminder_templates,public.cash_ledger from anon;
grant select on public.installment_balances,public.notifications,public.reminder_templates,public.cash_ledger to authenticated;

create function public.rebuild_allocations(target uuid) returns void language plpgsql set search_path=public,pg_temp as $$
declare p record; s record; remaining bigint; ia bigint; pa bigint; advance_allowed boolean;
begin
  select allow_advance into strict advance_allowed from public.loans where id=target for update;
  delete from public.payment_allocations where installment_id in (select id from public.repayment_schedules where loan_id=target);
  for p in select * from public.payments where loan_id=target and not reversed order by date,created_at,ref loop
    remaining:=p.amount;
    for s in select * from public.installment_balances where loan_id=target and installment_balances.remaining>0 order by week loop
      exit when remaining=0 or (not advance_allowed and s.due_date>p.date);
      ia:=least(remaining,s.interest-s.interest_paid); remaining:=remaining-ia;
      pa:=least(remaining,s.principal-s.principal_paid); remaining:=remaining-pa;
      if ia+pa>0 then insert into public.payment_allocations values(p.id,s.id,pa,ia); end if;
    end loop;
    if remaining<>0 then raise exception 'Payment exceeds eligible outstanding balance'; end if;
  end loop;
end $$;
revoke all on function public.rebuild_allocations(uuid) from public,anon,authenticated;

create function public.app_state() returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  return jsonb_build_object('borrowers',coalesce((select jsonb_agg(t order by ref) from public.borrowers t),'[]'),'loans',coalesce((select jsonb_agg(t order by release_date,ref) from public.loans t),'[]'),'installments',coalesce((select jsonb_agg(t order by loan_id,week) from public.repayment_schedules t),'[]'),'payments',coalesce((select jsonb_agg(t order by date,ref) from public.payments t),'[]'),'allocations',coalesce((select jsonb_agg(t) from public.payment_allocations t),'[]'),'capital',coalesce((select jsonb_agg(t order by date,created_at) from public.capital_transactions t),'[]'),'expenses',coalesce((select jsonb_agg(t order by date,created_at) from public.expenses t),'[]'),'notes',coalesce((select jsonb_agg(t order by created_at) from public.collection_notes t),'[]'),'audit',coalesce((select jsonb_agg(t order by created_at) from public.audit_logs t),'[]'),'settings',(select data from public.application_settings),'requests','[]'::jsonb);
end $$;
revoke all on function public.app_state() from public,anon;
grant execute on function public.app_state() to authenticated;

create function public.apply_command(command jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare action text:=command->>'type'; d jsonb:=command->'data'; target uuid; actor uuid:=auth.uid(); cfg jsonb; today date:=(now() at time zone 'Asia/Manila')::date; before_row jsonb; after_row jsonb; reason text:=''; loan public.loans; period int; wp bigint; wi bigint; rp bigint; ri bigint; principal_due bigint; interest_due bigint; txdate date; req uuid; tab text;
begin
  if not public.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  -- Serialize cash-impacting operations and allocation rebuilds across all clients.
  perform pg_advisory_xact_lock(51701);
  select data into cfg from public.application_settings;
  if action='payment' then req:=(command->>'request_id')::uuid; if exists(select 1 from public.payments where request_id=req) then return public.app_state(); end if; end if;
  if action in ('loan','payment','capital','expense') then
    txdate:=coalesce(d->>'date',d->>'release_date')::date;
    if txdate is null or txdate>today then raise exception 'Transaction date must be on or before today'; end if;
  end if;
  case action
  when 'borrower' then
    if coalesce(d->>'id','')<>'' then
      target:=(d->>'id')::uuid; select to_jsonb(b) into before_row from public.borrowers b where id=target;
      update public.borrowers set first_name=d->>'first_name',middle_name=d->>'middle_name',last_name=d->>'last_name',nickname=d->>'nickname',mobile=d->>'mobile',email=d->>'email',address=d->>'address',method=d->>'method',notes=d->>'notes',updated_at=now() where id=target returning to_jsonb(borrowers) into after_row;
    else
      insert into public.borrowers(first_name,middle_name,last_name,nickname,mobile,email,address,method,notes,administrator) values(d->>'first_name',d->>'middle_name',d->>'last_name',d->>'nickname',d->>'mobile',d->>'email',d->>'address',d->>'method',d->>'notes',actor) returning id,to_jsonb(borrowers) into target,after_row;
    end if;
  when 'archive' then
    target:=(command->>'id')::uuid; select to_jsonb(b) into before_row from public.borrowers b where id=target;
    update public.borrowers set archived=not archived,updated_at=now() where id=target returning to_jsonb(borrowers) into after_row;
  when 'loan' then
    if not exists(select 1 from public.borrowers where id=(d->>'borrower_id')::uuid and not archived) then raise exception 'Select an active borrower'; end if;
    if (d->>'weeks')::int>(cfg->>'max_weeks')::int then raise exception 'Loan duration exceeds configured limit'; end if;
    if not coalesce((command->>'confirm_existing')::boolean,false) and exists(select 1 from public.installment_balances s join public.loans l on l.id=s.loan_id where l.borrower_id=(d->>'borrower_id')::uuid and s.remaining>0) then raise exception 'Confirm existing outstanding loan'; end if;
    insert into public.loans(ref,borrower_id,principal,rate_bps,weeks,release_date,method,reference,notes,allow_advance,administrator) values('LN-'||extract(year from txdate)::int||'-'||lpad(nextval('public.loan_refs')::text,6,'0'),(d->>'borrower_id')::uuid,(d->>'principal')::bigint,(d->>'rate_bps')::int,(d->>'weeks')::int,txdate,d->>'method',d->>'reference',d->>'notes',(cfg->>'allow_advance')::boolean,actor) returning * into loan;
    rp:=loan.principal; ri:=round(loan.principal::numeric*loan.rate_bps*loan.weeks/10000); wp:=round(loan.principal::numeric/loan.weeks); wi:=round(loan.principal::numeric*loan.rate_bps/10000);
    for period in 1..loan.weeks loop
      principal_due:=case when period=loan.weeks then rp else least(rp,wp) end; interest_due:=case when period=loan.weeks then ri else least(ri,wi) end;
      insert into public.repayment_schedules(loan_id,week,due_date,principal,interest) values(loan.id,period,loan.release_date+period*7,principal_due,interest_due); rp:=rp-principal_due; ri:=ri-interest_due;
    end loop;
    target:=loan.id; after_row:=to_jsonb(loan);
  when 'payment' then
    select * into strict loan from public.loans where id=(d->>'loan_id')::uuid and not cancelled;
    if txdate<loan.release_date then raise exception 'Payment predates release'; end if;
    insert into public.payments(loan_id,date,amount,method,reference,notes,request_id,administrator) values(loan.id,txdate,(d->>'amount')::bigint,d->>'method',d->>'reference',d->>'notes',req,actor) returning id,to_jsonb(payments) into target,after_row;
    perform public.rebuild_allocations(loan.id);
  when 'capital' then
    insert into public.capital_transactions(type,date,amount,notes,administrator) values(d->>'type',txdate,(d->>'amount')::bigint,d->>'notes',actor) returning id,to_jsonb(capital_transactions) into target,after_row;
  when 'expense' then
    insert into public.expenses(date,category,description,amount,method,notes,administrator) values(txdate,d->>'category',d->>'description',(d->>'amount')::bigint,d->>'method',d->>'notes',actor) returning id,to_jsonb(expenses) into target,after_row;
  when 'note' then
    if not exists(select 1 from public.loans where id=(d->>'loan_id')::uuid and borrower_id=(d->>'borrower_id')::uuid) then raise exception 'Invalid loan'; end if;
    if d->>'installment_id' is not null and not exists(select 1 from public.repayment_schedules where id=(d->>'installment_id')::uuid and loan_id=(d->>'loan_id')::uuid) then raise exception 'Invalid installment'; end if;
    insert into public.collection_notes(borrower_id,loan_id,installment_id,date,type,notes,promised_date,administrator) values((d->>'borrower_id')::uuid,(d->>'loan_id')::uuid,(d->>'installment_id')::uuid,(d->>'date')::date,d->>'type',d->>'notes',nullif(d->>'promised_date','')::date,actor) returning id,to_jsonb(collection_notes) into target,after_row;
  when 'reverse' then
    target:=(command->>'id')::uuid; reason:=trim(coalesce(command->>'reason','')); if reason='' then raise exception 'Correction reason required'; end if;
    if command->>'entity'='loan' then
      if exists(select 1 from public.payments where loan_id=target and not reversed) then raise exception 'Loan has valid payments'; end if;
      select to_jsonb(l) into before_row from public.loans l where id=target and not cancelled;
      update public.loans set cancelled=true,updated_at=now() where id=target and not cancelled returning to_jsonb(loans) into after_row;
    else
      tab:=case command->>'entity' when 'payment' then 'payments' when 'expense' then 'expenses' when 'capital' then 'capital_transactions' else null end;
      if tab is null then raise exception 'Invalid correction'; end if;
      execute format('select to_jsonb(t) from public.%I t where id=$1 and not reversed',tab) into before_row using target;
      execute format('update public.%I t set reversed=true,updated_at=now() where id=$1 and not reversed returning to_jsonb(t)',tab) into after_row using target;
      if tab='payments' and after_row is not null then perform public.rebuild_allocations((after_row->>'loan_id')::uuid); end if;
    end if;
    action:='reverse '||(command->>'entity');
  when 'settings' then
    if not (d ?& array['name','logo','currency','timezone','contact','rate_bps','weeks','max_weeks','allow_advance','popup','upcoming_days','due_today','overdue','templates']) or length(trim(d->>'name'))=0 or (d->>'rate_bps')::int not between 0 and 10000 or (d->>'weeks')::int not between 1 and (d->>'max_weeks')::int or (d->>'max_weeks')::int not between 1 and 104 or (d->>'upcoming_days')::int not between 1 and 30 or d->>'currency'<>'PHP' or d->>'timezone'<>'Asia/Manila' or jsonb_typeof(d->'templates')<>'object' then raise exception 'Invalid settings'; end if;
    before_row:=cfg; update public.application_settings set data=d,updated_at=now(); after_row:=d;
  else raise exception 'Unknown operation';
  end case;
  if after_row is null then raise exception 'Record not found or already corrected'; end if;
  if coalesce((select sum(delta) from public.cash_ledger),0)<0 then raise exception 'Insufficient available cash'; end if;
  insert into public.audit_logs(action,entity_id,previous,next,reason,administrator) values(action,target,before_row,after_row,reason,actor);
  return public.app_state();
end $$;
revoke all on function public.apply_command(jsonb) from public,anon;
grant execute on function public.apply_command(jsonb) to authenticated;
