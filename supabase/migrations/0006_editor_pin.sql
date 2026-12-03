-- =========================================================
-- Na Koláče – 0006: rola „editor“ (cukrár s PIN-om) + história úprav
--
-- Editor smie: upravovať existujúce objednávky (update_order) a označiť
-- položky/objednávky ako „Hotová“ (mark_item_done / mark_order_done – to už vie každý).
-- Editor NESMIE: vytvárať objednávky (create_order ostáva len pre admina),
-- rušiť ich, nastavovať „Skontrolovaná“, mazať (zápis do tabuliek cez RLS ostáva len admin).
-- Každá úprava sa zapíše do order_edit_log (kto, kedy, čo sa zmenilo).
--
-- SPUSTIŤ V DVOCH KROKOCH (dve samostatné spustenia v SQL Editore):
--   ČASŤ A – samotné pridanie hodnoty 'editor' do enumu.
--   ČASŤ B – všetko ostatné.
-- Dôvod: novú hodnotu enumu nemožno použiť v tej istej transakcii, v ktorej bola pridaná
-- (PostgreSQL dokumentácia, ALTER TYPE: „If ALTER TYPE ... ADD VALUE ... is executed inside
-- a transaction block, the new value cannot be used until after the transaction has been
-- committed.“ https://www.postgresql.org/docs/current/sql-altertype.html)
-- =========================================================


-- ---------- ČASŤ A (spustiť samostatne) ----------
alter type public.user_role add value if not exists 'editor';


-- ---------- ČASŤ B (spustiť až po časti A) ----------

-- Admin alebo editor
create or replace function public.moze_upravovat()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'editor')
  );
$$;

-- História úprav objednávky (zapisuje len funkcia update_order)
create table if not exists public.order_edit_log (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  changed_by uuid references public.profiles(id),
  changed_at timestamptz not null default now(),
  changes jsonb not null
);
create index if not exists order_edit_log_order_id_idx on public.order_edit_log (order_id);

alter table public.order_edit_log enable row level security;
drop policy if exists order_edit_log_select on public.order_edit_log;
create policy order_edit_log_select on public.order_edit_log
  for select to authenticated using (true);
-- Žiadne politiky pre insert/update/delete → priamo z aplikácie sa zapisovať nedá.

-- Úprava objednávky: admin aj editor.
-- SECURITY DEFINER: editor nemá (a nemá mať) priame práva zapisovať do orders/order_items
-- (inak by cez REST API vedel meniť aj stav alebo mazať). Funkcia preto beží s právami
-- vlastníka, ale sama overí rolu (moze_upravovat) a mení iba povolené polia – stav nemení nikdy.
-- Postgres: https://www.postgresql.org/docs/current/sql-createfunction.html (SECURITY DEFINER,
-- odporúčané nastaviť search_path).
create or replace function public.update_order(p_id uuid, p_order jsonb, p_items jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_items jsonb := coalesce(p_items, '[]'::jsonb);
  v_stara jsonb;
  v_nova jsonb;
  v_stare_polozky jsonb;
  v_pole text;
  v_polia jsonb := '[]'::jsonb;
  v_pridane jsonb;
  v_odobrate jsonb;
  v_zmenene jsonb;
  v_stlpce text[] := array[
    'scheduled_at', 'fulfillment', 'customer_name', 'phone', 'email', 'home_address',
    'delivery_address', 'ico', 'note', 'delivery_fee', 'discount', 'payment_method'
  ];
begin
  if not public.moze_upravovat() then
    raise exception 'Na úpravu objednávky nemáte oprávnenie';
  end if;

  -- stav pred úpravou
  select to_jsonb(o) into v_stara from public.orders o where o.id = p_id;
  if v_stara is null then
    raise exception 'Objednávka sa nenašla';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', oi.id, 'name', oi.name, 'quantity', oi.quantity, 'unit_price', oi.unit_price,
           'configuration', oi.configuration, 'allergens', to_jsonb(oi.allergens)
         )), '[]'::jsonb)
    into v_stare_polozky
    from public.order_items oi where oi.order_id = p_id;

  update public.orders set
    scheduled_at     = nullif(p_order->>'scheduled_at', '')::timestamptz,
    fulfillment      = nullif(p_order->>'fulfillment', '')::public.fulfillment_type,
    customer_name    = nullif(p_order->>'customer_name', ''),
    phone            = nullif(p_order->>'phone', ''),
    email            = nullif(p_order->>'email', ''),
    home_address     = nullif(p_order->>'home_address', ''),
    delivery_address = nullif(p_order->>'delivery_address', ''),
    ico              = nullif(p_order->>'ico', ''),
    note             = nullif(p_order->>'note', ''),
    delivery_fee     = coalesce(nullif(p_order->>'delivery_fee', '')::numeric, 0),
    discount         = coalesce(nullif(p_order->>'discount', '')::numeric, 0),
    payment_method   = nullif(p_order->>'payment_method', '')::public.payment_method
  where id = p_id;

  -- 1) vymazať položky, ktoré v novom zozname už nie sú
  delete from public.order_items oi
  where oi.order_id = p_id
    and oi.id not in (
      select (t.i->>'id')::uuid
      from jsonb_array_elements(v_items) as t(i)
      where nullif(t.i->>'id', '') is not null
    );

  -- 2) aktualizovať existujúce položky (len tie, ktoré patria tejto objednávke)
  update public.order_items oi set
    product_id    = nullif(t.i->>'product_id', '')::uuid,
    position      = (t.ord - 1)::int,
    name          = coalesce(t.i->>'name', ''),
    quantity      = coalesce(nullif(t.i->>'quantity', '')::numeric, 1),
    unit_price    = nullif(t.i->>'unit_price', '')::numeric,
    configuration = nullif(t.i->>'configuration', ''),
    allergens     = array(
      select a::smallint
      from jsonb_array_elements_text(coalesce(t.i->'allergens', '[]'::jsonb)) as a
    )
  from jsonb_array_elements(v_items) with ordinality as t(i, ord)
  where nullif(t.i->>'id', '') is not null
    and oi.id = (t.i->>'id')::uuid
    and oi.order_id = p_id;

  -- 3) pridať nové položky (bez "id")
  insert into public.order_items (
    order_id, product_id, position, name, quantity, unit_price, configuration, allergens
  )
  select
    p_id,
    nullif(t.i->>'product_id', '')::uuid,
    (t.ord - 1)::int,
    coalesce(t.i->>'name', ''),
    coalesce(nullif(t.i->>'quantity', '')::numeric, 1),
    nullif(t.i->>'unit_price', '')::numeric,
    nullif(t.i->>'configuration', ''),
    array(
      select a::smallint
      from jsonb_array_elements_text(coalesce(t.i->'allergens', '[]'::jsonb)) as a
    )
  from jsonb_array_elements(v_items) with ordinality as t(i, ord)
  where nullif(t.i->>'id', '') is null;

  -- ---------- záznam do histórie ----------
  select to_jsonb(o) into v_nova from public.orders o where o.id = p_id;
  foreach v_pole in array v_stlpce loop
    if (v_stara -> v_pole) is distinct from (v_nova -> v_pole) then
      v_polia := v_polia || jsonb_build_object('field', v_pole, 'old', v_stara -> v_pole, 'new', v_nova -> v_pole);
    end if;
  end loop;

  -- pridané položky = nové bez "id"
  select coalesce(jsonb_agg(coalesce(t.i->>'name', '')), '[]'::jsonb) into v_pridane
  from jsonb_array_elements(v_items) as t(i)
  where nullif(t.i->>'id', '') is null;

  -- odobraté položky = staré, ktorých id v novom zozname nie je
  select coalesce(jsonb_agg(s->>'name'), '[]'::jsonb) into v_odobrate
  from jsonb_array_elements(v_stare_polozky) as s
  where not exists (
    select 1 from jsonb_array_elements(v_items) as t(i)
    where nullif(t.i->>'id', '') is not null and (t.i->>'id') = (s->>'id')
  );

  -- zmenené položky = rovnaké id, iný názov / množstvo / cena / konfigurácia / alergény
  select coalesce(jsonb_agg(oi.name), '[]'::jsonb) into v_zmenene
  from jsonb_array_elements(v_stare_polozky) as s
  join public.order_items oi on oi.id = (s->>'id')::uuid
  where (s->>'name') is distinct from oi.name
     or (s->'quantity') is distinct from to_jsonb(oi.quantity)
     or (s->'unit_price') is distinct from to_jsonb(oi.unit_price)
     or (s->>'configuration') is distinct from oi.configuration
     or (s->'allergens') is distinct from to_jsonb(oi.allergens);

  if jsonb_array_length(v_polia) > 0
     or jsonb_array_length(v_pridane) > 0
     or jsonb_array_length(v_odobrate) > 0
     or jsonb_array_length(v_zmenene) > 0 then
    insert into public.order_edit_log (order_id, changed_by, changes)
    values (p_id, auth.uid(), jsonb_build_object(
      'fields', v_polia,
      'items_added', v_pridane,
      'items_removed', v_odobrate,
      'items_changed', v_zmenene
    ));
  end if;

  return p_id;
end;
$$;

revoke execute on function public.update_order(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.update_order(uuid, jsonb, jsonb) to authenticated;
revoke execute on function public.moze_upravovat() from public, anon;
grant execute on function public.moze_upravovat() to authenticated;


-- ---------- Nastavenie nového používateľa s PIN-om (po vytvorení v Authentication) ----------
-- Prihlasovací e-mail: <meno>@pin.nakolace.sk, heslo = 6-miestny PIN.
-- Po vytvorení používateľa v Supabase (Authentication → Users) nastaviť meno a rolu:
--
-- update public.profiles
-- set full_name = 'Meno Priezvisko', role = 'editor'
-- where id = (select id from auth.users where email = 'meno@pin.nakolace.sk');
