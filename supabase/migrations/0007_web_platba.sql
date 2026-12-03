-- 0007: stav platby webových objednávok (z nakolace.sk, Payload).
-- web_payment_method: cash | online
-- web_payment_status: pending | paid | failed | refunded
-- Plní a aktualizuje ich iba funkcia sync-web. Telefonické objednávky ich nemajú (null).
alter table public.orders
  add column if not exists web_payment_method text,
  add column if not exists web_payment_status text,
  add column if not exists web_paid_at timestamptz;
