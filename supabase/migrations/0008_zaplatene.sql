-- 0008: ručné označenie „Zaplatené“ (napr. telefonická objednávka zaplatená vopred).
-- paid_at = kedy bola označená ako zaplatená (null = nie je označená), paid_by = kto to označil.
-- Meniť sa dá iba funkciou nastav_zaplatene (admin alebo editor, pozri 0006 moze_upravovat);
-- každá zmena sa zapíše do histórie úprav (order_edit_log).
alter table public.orders
  add column if not exists paid_at timestamptz,
  add column if not exists paid_by uuid references public.profiles(id);

create or replace function public.nastav_zaplatene(p_id uuid, p_zaplatene boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_stare timestamptz;
  v_nove timestamptz;
begin
  if not public.moze_upravovat() then
    raise exception 'Nemáte oprávnenie meniť platbu.' using errcode = '42501';
  end if;

  select paid_at into v_stare from public.orders where id = p_id for update;
  if not found then
    raise exception 'Objednávka neexistuje.' using errcode = 'P0002';
  end if;

  if p_zaplatene and v_stare is not null then return; end if;
  if not p_zaplatene and v_stare is null then return; end if;

  v_nove := case when p_zaplatene then now() else null end;
  update public.orders
  set paid_at = v_nove,
      paid_by = case when p_zaplatene then auth.uid() else null end
  where id = p_id;

  insert into public.order_edit_log (order_id, changed_by, changes)
  values (p_id, auth.uid(), jsonb_build_object(
    'fields', jsonb_build_array(jsonb_build_object('field', 'paid_at', 'old', to_jsonb(v_stare), 'new', to_jsonb(v_nove))),
    'items_added', '[]'::jsonb, 'items_removed', '[]'::jsonb, 'items_changed', '[]'::jsonb
  ));
end;
$$;

revoke execute on function public.nastav_zaplatene(uuid, boolean) from public, anon;
grant execute on function public.nastav_zaplatene(uuid, boolean) to authenticated;
