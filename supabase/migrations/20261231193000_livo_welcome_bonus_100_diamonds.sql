-- One-time, non-cash welcome diamonds. Runs atomically during auth user creation.
alter table public.wallet_transactions
  drop constraint if exists wallet_transactions_transaction_type_check;
alter table public.wallet_transactions
  add constraint wallet_transactions_transaction_type_check
  check (transaction_type = any (array[
    'gift_sent','gift_received','recharge','withdrawal','refund','adjustment','welcome_bonus'
  ]::text[]));

create unique index if not exists wallet_transactions_one_welcome_bonus_per_user
  on public.wallet_transactions (user_id)
  where transaction_type = 'welcome_bonus';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bonus_transaction_id uuid;
  v_new_balance numeric;
begin
  insert into public.profiles (
    id, username, full_name, avatar_url, country, bio
  )
  values (
    new.id,
    new.raw_user_meta_data->>'username',
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'avatar_url',
    new.raw_user_meta_data->>'country',
    new.raw_user_meta_data->>'bio'
  )
  on conflict (id) do nothing;

  insert into public.wallets (user_id, balance)
  values (new.id, 0)
  on conflict (user_id) do nothing;

  insert into public.wallet_transactions (
    user_id, transaction_type, amount, balance_after, description
  )
  values (
    new.id, 'welcome_bonus', 100, null,
    'LIVO welcome bonus — 100 diamonds (in-platform only; non-cashable)'
  )
  on conflict (user_id) where transaction_type = 'welcome_bonus'
  do nothing
  returning id into v_bonus_transaction_id;

  if v_bonus_transaction_id is not null then
    update public.wallets
       set balance = balance + 100,
           updated_at = now()
     where user_id = new.id
     returning balance into v_new_balance;

    if not found then
      raise exception 'Welcome bonus wallet could not be initialized';
    end if;

    update public.wallet_transactions
       set balance_after = v_new_balance
     where id = v_bonus_transaction_id;
  end if;

  return new;
end;
$function$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
