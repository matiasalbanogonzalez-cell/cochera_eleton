-- =====================================================================
--  Cochera cubierta · Hotel Eleton
--  Migración 2: autos en pasillos, notas y fotos.
--  Se ejecuta DESPUÉS de 20261126000000_cochera.sql. Se puede correr
--  más de una vez sin romper nada.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. AUTOS EN PASILLOS
--    Un auto en un pasillo es una reserva con "pasillo" y una posición
--    dentro del pasillo. Su código (PC-1, P1-2…) va en "cochera", así la
--    regla que impide dos autos en el mismo lugar sigue valiendo.
-- ---------------------------------------------------------------------
alter table public.reservas add column if not exists pasillo text;
alter table public.reservas add column if not exists pos_x real;   -- 0 = izquierda, 1 = derecha
alter table public.reservas add column if not exists pos_y real;   -- en "alturas de lugar" desde arriba

alter table public.reservas drop constraint if exists reservas_pasillo_valido;
alter table public.reservas add constraint reservas_pasillo_valido
  check (pasillo is null or pasillo in ('central','1','2','3','4'));
alter table public.reservas drop constraint if exists reservas_posicion_valida;
alter table public.reservas add constraint reservas_posicion_valida
  check ((pos_x is null or pos_x between 0 and 1) and (pos_y is null or pos_y between 0 and 200));
alter table public.reservas drop constraint if exists reservas_pasillo_tipo;
alter table public.reservas add constraint reservas_pasillo_tipo
  check (pasillo is null or tipo in ('normal','sin_cargo'));

create index if not exists reservas_pasillo_idx on public.reservas (pasillo) where pasillo is not null;

-- Cualquier usuario con área puede cargar un auto en un pasillo, con cargo (tarifa normal) o sin cargo.
-- Tarifas especiales y el resto de los ingresos siguen necesitando el permiso "crear".
drop policy if exists reservas_crear on public.reservas;
create policy reservas_crear on public.reservas for insert to authenticated
  with check (
    public.puede('crear')
    or (pasillo is not null and public.mi_area() is not null
        and ((tipo = 'normal' and tarifa = (select c.tarifa from public.config c where c.id = 1))
             or (tipo = 'sin_cargo' and tarifa = 0)))
  );

-- Mover un auto dentro de un pasillo: cualquier usuario con área.
-- Solo cambia la posición; los demás datos siguen protegidos por el trigger.
create or replace function public.mover_en_pasillo(p_id uuid, p_pasillo text, p_x real, p_y real)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.mi_area() is null then
    raise exception 'Tu usuario no tiene un área asignada' using errcode = '42501';
  end if;
  if p_pasillo not in ('central','1','2','3','4') then
    raise exception 'Pasillo inválido' using errcode = '23514';
  end if;
  update public.reservas
     set pasillo = p_pasillo,
         pos_x = least(greatest(coalesce(p_x, 0), 0), 1),
         pos_y = least(greatest(coalesce(p_y, 0), 0), 200)
   where id = p_id and pasillo is not null and estado = 'activa';
  if not found then
    raise exception 'Ese auto ya no está en un pasillo' using errcode = 'P0002';
  end if;
end $$;
revoke all on function public.mover_en_pasillo(uuid, text, real, real) from public, anon;
grant execute on function public.mover_en_pasillo(uuid, text, real, real) to authenticated;

-- ---------------------------------------------------------------------
-- 2. NOTAS (varias por auto, con quién y cuándo)
-- ---------------------------------------------------------------------
create table if not exists public.notas (
  id              uuid primary key default gen_random_uuid(),
  reserva_id      uuid not null references public.reservas (id) on delete cascade,
  texto           text not null check (length(trim(texto)) between 1 and 1000),
  usuario         uuid references public.perfiles (id) on delete set null default auth.uid(),
  usuario_nombre  text not null default '',
  area            text not null default '',
  creado          timestamptz not null default now(),
  editado         timestamptz
);
create index if not exists notas_reserva_idx on public.notas (reserva_id);

-- Quién y cuándo los pone la base: no se pueden falsificar.
create or replace function public.fn_firma_nota()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.usuario := auth.uid();
      select coalesce(pf.nombre, ''), coalesce(pf.area, '') into new.usuario_nombre, new.area
        from public.perfiles pf where pf.id = auth.uid();
    end if;
    new.creado := now();
    new.editado := null;
  else
    new.reserva_id := old.reserva_id;
    new.usuario := old.usuario;
    new.usuario_nombre := old.usuario_nombre;
    new.area := old.area;
    new.creado := old.creado;
    new.editado := case when new.texto is distinct from old.texto then now() else old.editado end;
  end if;
  return new;
end $$;
drop trigger if exists tr_firma_nota on public.notas;
create trigger tr_firma_nota before insert or update on public.notas
  for each row execute function public.fn_firma_nota();

-- ---------------------------------------------------------------------
-- 3. FOTOS (hasta 5 por auto; sirven de prueba ante un reclamo)
-- ---------------------------------------------------------------------
create table if not exists public.fotos (
  id              uuid primary key default gen_random_uuid(),
  reserva_id      uuid not null references public.reservas (id) on delete cascade,
  ruta            text not null unique,     -- archivo dentro del bucket "fotos"
  usuario         uuid references public.perfiles (id) on delete set null default auth.uid(),
  usuario_nombre  text not null default '',
  area            text not null default '',
  creado          timestamptz not null default now()
);
create index if not exists fotos_reserva_idx on public.fotos (reserva_id);

create or replace function public.fn_firma_foto()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.fotos where reserva_id = new.reserva_id) >= 5 then
    raise exception 'Ya hay 5 fotos para este auto' using errcode = '23514';
  end if;
  if auth.uid() is not null then
    new.usuario := auth.uid();
    select coalesce(pf.nombre, ''), coalesce(pf.area, '') into new.usuario_nombre, new.area
      from public.perfiles pf where pf.id = auth.uid();
  end if;
  new.creado := now();   -- la fecha que vale es la de subida
  return new;
end $$;
drop trigger if exists tr_firma_foto on public.fotos;
create trigger tr_firma_foto before insert on public.fotos
  for each row execute function public.fn_firma_foto();

-- Bucket privado: las fotos solo se ven con un usuario del sistema
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 3145728, array['image/jpeg','image/webp','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists fotos_storage_leer on storage.objects;
create policy fotos_storage_leer on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and public.mi_area() is not null);
drop policy if exists fotos_storage_subir on storage.objects;
create policy fotos_storage_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and public.mi_area() is not null);
-- Borrar archivos: solo el servidor (después de validar quién puede).

-- ---------------------------------------------------------------------
-- 4. AUDITORÍA: notas y fotos también quedan registradas
-- ---------------------------------------------------------------------
create or replace function public.fn_auditar()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_cambios jsonb;
  v_nombre text := '';
  v_area text := '';
  v_reserva public.reservas;
begin
  if tg_op in ('UPDATE','DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT','UPDATE') then v_new := to_jsonb(new); end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, jsonb_build_object('antes', v_old -> n.key, 'despues', n.value))
      into v_cambios
      from jsonb_each(v_new) n
     where (v_old -> n.key) is distinct from n.value
       and n.key not in ('actualizado', 'editado');
    if v_cambios is null then
      return new;
    end if;
  end if;

  select pf.nombre, coalesce(pf.area, '') into v_nombre, v_area
    from public.perfiles pf where pf.id = auth.uid();

  -- Para pagos, notas y fotos, se anota la habitación y patente de su reserva
  if tg_table_name in ('pagos', 'notas', 'fotos') then
    select * into v_reserva from public.reservas
     where id = coalesce((v_new ->> 'reserva_id')::uuid, (v_old ->> 'reserva_id')::uuid);
  end if;

  insert into public.auditoria
    (usuario, usuario_nombre, area, tabla, accion, registro_id, hab, patente, antes, despues, cambios)
  values
    (auth.uid(),
     coalesce(v_nombre, case when auth.uid() is null then 'Sistema / panel de Supabase' else '' end),
     coalesce(v_area, ''),
     tg_table_name, tg_op,
     coalesce(v_new ->> 'id', v_old ->> 'id'),
     coalesce(v_new ->> 'hab', v_old ->> 'hab', v_reserva.hab),
     coalesce(v_new ->> 'patente', v_old ->> 'patente', v_reserva.patente),
     v_old, v_new, v_cambios);

  return coalesce(new, old);
end $$;

drop trigger if exists tr_auditar_notas on public.notas;
create trigger tr_auditar_notas after insert or update or delete on public.notas
  for each row execute function public.fn_auditar();
drop trigger if exists tr_auditar_fotos on public.fotos;
create trigger tr_auditar_fotos after insert or delete on public.fotos
  for each row execute function public.fn_auditar();

-- ---------------------------------------------------------------------
-- 5. SEGURIDAD (RLS)
--    Notas: cada uno corrige o borra las suyas en los primeros 10 minutos;
--           Administración puede borrar cualquiera.
--    Fotos: quien la subió puede borrarla en los primeros 5 minutos;
--           después, solo Administración.
-- ---------------------------------------------------------------------
alter table public.notas enable row level security;
alter table public.fotos enable row level security;

drop policy if exists notas_leer on public.notas;
create policy notas_leer on public.notas for select to authenticated
  using (public.mi_area() is not null);
drop policy if exists notas_crear on public.notas;
create policy notas_crear on public.notas for insert to authenticated
  with check (public.mi_area() is not null);
drop policy if exists notas_corregir on public.notas;
create policy notas_corregir on public.notas for update to authenticated
  using (usuario = auth.uid() and public.mi_area() is not null and creado > now() - interval '10 minutes')
  with check (usuario = auth.uid());
drop policy if exists notas_borrar on public.notas;
create policy notas_borrar on public.notas for delete to authenticated
  using (public.puede('administrar')
         or (usuario = auth.uid() and public.mi_area() is not null and creado > now() - interval '10 minutes'));

drop policy if exists fotos_leer on public.fotos;
create policy fotos_leer on public.fotos for select to authenticated
  using (public.mi_area() is not null);
drop policy if exists fotos_crear on public.fotos;
create policy fotos_crear on public.fotos for insert to authenticated
  with check (public.mi_area() is not null);
drop policy if exists fotos_borrar on public.fotos;
create policy fotos_borrar on public.fotos for delete to authenticated
  using (public.puede('administrar')
         or (usuario = auth.uid() and public.mi_area() is not null and creado > now() - interval '5 minutes'));

revoke all on public.notas, public.fotos from anon;
grant select, insert, update, delete on public.notas to authenticated;
grant select, insert, delete         on public.fotos to authenticated;
grant select, delete                 on public.fotos to service_role;
grant select                         on public.reservas to service_role;

-- ---------------------------------------------------------------------
-- 6. TIEMPO REAL
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['notas','fotos'] loop
      if not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
