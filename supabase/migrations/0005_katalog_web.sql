-- =========================================================
-- Na Koláče – 0005: katalóg z nakolace.sk + webové objednávky
-- Spustiť v Supabase SQL Editore (ČASŤ A). ČASŤ B (Vault + cron) až po nasadení
-- funkcie sync-web a doplnení hodnôt namiesto <...>.
-- Aplikácia na web nikdy nezapisuje – iba číta (Payload REST API).
-- =========================================================

-- ---------- ČASŤ A: štruktúra ----------

-- Katalóg (kópia produktov z Payload kolekcie "produkty")
alter table public.products
  add column if not exists slug text,
  add column if not exists unit_price numeric(10,2),
  add column if not exists pack_price numeric(10,2),
  add column if not exists pack_size numeric(10,2),
  add column if not exists variants jsonb not null default '[]'::jsonb,
  add column if not exists category text,
  add column if not exists available boolean not null default true,
  add column if not exists weight text,
  add column if not exists updated_at_web timestamptz;

create unique index if not exists products_slug_key on public.products (slug);

-- Pôvod objednávky: telefón (zadaná v aplikácii), web, web-torta
alter table public.orders
  add column if not exists source text not null default 'telefon',
  add column if not exists external_id text,
  add column if not exists external_number text,
  add column if not exists external_note text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_source_check') then
    alter table public.orders
      add constraint orders_source_check check (source in ('telefon', 'web', 'web-torta'));
  end if;
end $$;

-- Jedna webová objednávka sa dá importovať iba raz (zdroj + id z Payloadu)
create unique index if not exists orders_external_key on public.orders (source, external_id)
  where external_id is not null;


-- ---------- ČASŤ B: automatická synchronizácia každých 5 minút ----------
-- Podľa dokumentácie Supabase „Scheduling Edge Functions“:
-- https://supabase.com/docs/guides/functions/schedule-functions
-- Rozšírenia pg_cron a pg_net musia byť zapnuté (Dashboard → Integrations → Cron;
-- prípadne Database → Extensions → pg_net).

-- B1) Tajné hodnoty do Vaultu – SPUSTIŤ RAZ, s vlastnými hodnotami namiesto <...>:
-- select vault.create_secret('https://neymfrficyfktiiemstg.supabase.co', 'project_url');
-- select vault.create_secret('<SUPABASE_SECRET_KEY sb_secret_...>', 'secret_key');

-- B2) Plánovač (každých 5 minút zavolá funkciu sync-web so secret kľúčom v hlavičke apikey):
-- select cron.schedule(
--   'sync-web-kazdych-5-minut',
--   '*/5 * * * *',
--   $$
--   select net.http_post(
--     url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/sync-web',
--     headers := jsonb_build_object(
--       'Content-type', 'application/json',
--       'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key')
--     ),
--     body := concat('{"time": "', now(), '"}')::jsonb
--   ) as request_id;
--   $$
-- );

-- Zrušenie plánovača (ak treba): select cron.unschedule('sync-web-kazdych-5-minut');
