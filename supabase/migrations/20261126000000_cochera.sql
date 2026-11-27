-- =====================================================================
--  COCHERA CUBIERTA · HOTEL ELETON
--  Esquema para Supabase (PostgreSQL)
--
--  Cómo usarlo: Supabase → SQL Editor → New query → pegar todo → Run.
--  Se puede volver a ejecutar sin romper nada (es idempotente), salvo
--  los datos iniciales, que solo se insertan si no existen.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- 1. ÁREAS Y PERMISOS
--    Permisos posibles: crear, editar, cobrar, salida, cancelar,
--    eliminar, exportar, administrar
-- ---------------------------------------------------------------------
create table if not exists public.areas (
  nombre    text primary key,
  permisos  text[] not null default '{}'
);
alter table public.areas drop constraint if exists permisos_validos;
alter table public.areas add constraint permisos_validos check (
  permisos <@ array['pasillo','crear','editar','cobrar','salida','cancelar','eliminar','exportar','administrar']
);

insert into public.areas (nombre, permisos) values
  ('Administración', array['pasillo','crear','editar','cobrar','salida','cancelar','eliminar','exportar','administrar']),
  ('Recepción',      array['pasillo','crear','editar','cobrar','salida','cancelar','eliminar','exportar']),
  ('Reservas',       array['pasillo','crear','editar','cobrar','salida','cancelar','eliminar','exportar']),
  ('Seguridad',      array['crear','salida']),
  ('Valet',          array['salida'])
on conflict (nombre) do nothing;

-- Migración (una sola vez): el permiso "pasillo" para Administración, Recepción y Reservas
do $$ begin
  if not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'pasillo') then
    update public.areas set permisos = array_append(permisos, 'pasillo')
     where nombre in ('Administración','Recepción','Reservas') and not ('pasillo' = any (permisos));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. PERFILES (un registro por usuario de Supabase Auth)
-- ---------------------------------------------------------------------
create table if not exists public.perfiles (
  id       uuid primary key references auth.users (id) on delete cascade,
  nombre   text not null default '',
  email    text not null default '',
  area     text references public.areas (nombre) on update cascade on delete set null,
  activo   boolean not null default true,
  creado   timestamptz not null default now()
);

-- Crea el perfil automáticamente cuando se da de alta un usuario
create or replace function public.fn_nuevo_usuario()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, nombre, email)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data ->> 'nombre', ''), split_part(new.email, '@', 1)),
          coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists tr_nuevo_usuario on auth.users;
create trigger tr_nuevo_usuario after insert on auth.users
  for each row execute function public.fn_nuevo_usuario();

-- Perfiles para usuarios que ya existían antes de correr este script
insert into public.perfiles (id, nombre, email)
select u.id, split_part(u.email, '@', 1), coalesce(u.email, '')
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 3. FUNCIONES DE PERMISOS (las usan las políticas RLS)
-- ---------------------------------------------------------------------
create or replace function public.mi_area()
returns text language sql stable security definer set search_path = public as $$
  select area from public.perfiles where id = auth.uid() and activo
$$;

create or replace function public.puede(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.perfiles pf
    join public.areas a on a.nombre = pf.area
    where pf.id = auth.uid() and pf.activo and p = any (a.permisos)
  )
$$;

-- ---------------------------------------------------------------------
-- 4. CONFIGURACIÓN (una sola fila)
-- ---------------------------------------------------------------------
create table if not exists public.config (
  id          int primary key default 1 check (id = 1),
  tarifa      numeric(12,2) not null default 25000 check (tarifa >= 0),
  plano       text not null default E'S/N,1,2,3\n35\n34,6,5,4\n33,7,8,9\n32\n31,16,17,18\n30,21,20,19\n29\n28\n27\n26',
  reservadas  text not null default '',
  suites      text not null default '168, 175'   -- suites presidenciales: cochera incluida sin cargo
);
alter table public.config add column if not exists suites text not null default '168, 175';
insert into public.config (id) values (1) on conflict (id) do nothing;

-- Pasillo (temporada, valet): lugares P1..Pn. Lo activan quienes tengan el permiso "pasillo".
create table if not exists public.pasillo (
  id        int primary key default 1 check (id = 1),
  activo    boolean not null default false,
  cantidad  int not null default 10 check (cantidad between 0 and 200)
);
insert into public.pasillo (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 5. RESERVAS
-- ---------------------------------------------------------------------
create table if not exists public.reservas (
  id                uuid primary key default gen_random_uuid(),
  hab               text not null default '',   -- vacío = no está alojado
  nombre            text not null check (length(trim(nombre)) > 0),   -- único dato obligatorio
  patente           text not null default '',
  vehiculo          text not null default '',
  cochera           text,
  checkin           date not null,
  checkout          date not null,
  tarifa            numeric(12,2) not null check (tarifa >= 0),
  estado            text not null default 'activa' check (estado in ('activa','finalizada','cancelada')),
  tipo              text not null default 'normal',  -- normal (con cargo), sin_cargo, bloqueo, suite (cochera reservada para suite presidencial)
  checkout_previsto date,
  salida            timestamptz,
  obs               text not null default '',
  creado_por        uuid references public.perfiles (id) on delete set null default auth.uid(),
  creado            timestamptz not null default now(),
  actualizado       timestamptz not null default now(),
  noches            int generated always as (checkout - checkin) stored,
  total             numeric(12,2) generated always as ((checkout - checkin) * tarifa) stored,
  constraint fechas_validas check (checkout > checkin),
  constraint hab_solo_numero check (hab = '' or hab ~ '^[0-9][0-9 /-]*$'),
  -- La misma cochera no puede tener dos reservas con noches superpuestas.
  -- Lo controla la base: ni dos dispositivos guardando a la vez pueden romperlo.
  constraint cochera_sin_superposicion exclude using gist (
    cochera with =,
    daterange(checkin, checkout, '[)') with &&
  ) where (estado <> 'cancelada' and cochera is not null and cochera <> '')
);
-- Si la tabla ya existía con la versión anterior, se ajusta:
alter table public.reservas drop constraint if exists reservas_hab_check;
alter table public.reservas drop constraint if exists reservas_patente_check;
alter table public.reservas alter column hab set default '';
alter table public.reservas alter column patente set default '';
alter table public.reservas add column if not exists tipo text not null default 'normal';
alter table public.reservas drop constraint if exists reservas_tipo_check;
alter table public.reservas drop constraint if exists reservas_tipo_valido;
alter table public.reservas add constraint reservas_tipo_valido check (tipo in ('normal','sin_cargo','bloqueo','suite'));
create index if not exists reservas_fechas_idx  on public.reservas (checkin, checkout);
create index if not exists reservas_patente_idx on public.reservas (upper(patente));
create index if not exists reservas_estado_idx  on public.reservas (estado);

-- ---------------------------------------------------------------------
-- 6. PAGOS
-- ---------------------------------------------------------------------
create table if not exists public.pagos (
  id          uuid primary key default gen_random_uuid(),
  reserva_id  uuid not null references public.reservas (id) on delete cascade,
  monto       numeric(12,2) not null check (monto > 0),
  medio       text not null,
  area        text not null default '',
  usuario     uuid references public.perfiles (id) on delete set null default auth.uid(),
  fecha       timestamptz not null default now()
);
create index if not exists pagos_reserva_idx on public.pagos (reserva_id);

-- Vista con lo abonado y el saldo de cada reserva
drop view if exists public.reservas_saldo;
create view public.reservas_saldo with (security_invoker = true) as
select r.*,
       coalesce(p.abonado, 0)            as abonado,
       r.total - coalesce(p.abonado, 0)  as saldo
from public.reservas r
left join (select reserva_id, sum(monto) as abonado from public.pagos group by reserva_id) p
  on p.reserva_id = r.id;

-- ---------------------------------------------------------------------
-- 7. CONTROL FINO DE PERMISOS EN RESERVAS Y PAGOS
--    RLS dice "quién puede tocar la tabla"; estos triggers dicen
--    "qué tipo de cambio" (ej.: Valet puede dar salida pero no editar).
-- ---------------------------------------------------------------------
create or replace function public.fn_controlar_reserva()
returns trigger language plpgsql set search_path = public as $$
declare
  datos_cambiaron boolean;
begin
  -- Las tareas internas (sin usuario logueado, ej. desde el panel de Supabase) no se limitan
  if auth.uid() is null then
    new.actualizado := now();
    return new;
  end if;

  -- Campos que solo se pueden cambiar con permiso "editar"
  datos_cambiaron :=
       new.hab      is distinct from old.hab
    or new.nombre   is distinct from old.nombre
    or new.patente  is distinct from old.patente
    or new.vehiculo is distinct from old.vehiculo
    or new.cochera  is distinct from old.cochera
    or new.checkin  is distinct from old.checkin
    or new.tarifa   is distinct from old.tarifa
    or new.obs      is distinct from old.obs
    or new.tipo     is distinct from old.tipo
    or (new.checkout is distinct from old.checkout and new.estado = old.estado);

  if datos_cambiaron and not public.puede('editar') then
    raise exception 'Tu área no puede modificar los datos de la reserva' using errcode = '42501';
  end if;

  if new.estado is distinct from old.estado then
    if new.estado = 'finalizada' and not public.puede('salida') then
      raise exception 'Tu área no puede dar salida' using errcode = '42501';
    end if;
    if (new.estado = 'cancelada' or old.estado = 'cancelada' or (old.estado = 'finalizada' and new.estado = 'activa'))
       and not public.puede('cancelar') then
      raise exception 'Tu área no puede cancelar ni reabrir reservas' using errcode = '42501';
    end if;
  end if;

  new.creado_por := old.creado_por;   -- nadie puede reescribir quién la creó
  new.creado     := old.creado;
  new.actualizado := now();
  return new;
end $$;

drop trigger if exists tr_controlar_reserva on public.reservas;
create trigger tr_controlar_reserva before update on public.reservas
  for each row execute function public.fn_controlar_reserva();

-- Al crear: fija quién la creó (no se puede falsificar desde la app)
create or replace function public.fn_alta_reserva()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then new.creado_por := auth.uid(); end if;
  new.creado := now();
  new.actualizado := now();
  return new;
end $$;

drop trigger if exists tr_alta_reserva on public.reservas;
create trigger tr_alta_reserva before insert on public.reservas
  for each row execute function public.fn_alta_reserva();

-- Al registrar un pago: fija usuario, área y fecha reales
create or replace function public.fn_alta_pago()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.usuario := auth.uid();
    new.area := coalesce(public.mi_area(), '');
  end if;
  new.fecha := now();
  return new;
end $$;

drop trigger if exists tr_alta_pago on public.pagos;
create trigger tr_alta_pago before insert on public.pagos
  for each row execute function public.fn_alta_pago();

-- ---------------------------------------------------------------------
-- 8. AUDITORÍA (registro de cambios)
--    · La escriben triggers de la base, no la aplicación.
--    · Nadie puede modificarla ni borrarla (ni siquiera Administración).
-- ---------------------------------------------------------------------
create table if not exists public.auditoria (
  id              bigint generated always as identity primary key,
  fecha           timestamptz not null default now(),
  usuario         uuid,
  usuario_nombre  text not null default '',
  area            text not null default '',
  tabla           text not null,
  accion          text not null,          -- INSERT, UPDATE, DELETE
  registro_id     text,
  hab             text,
  patente         text,
  antes           jsonb,
  despues         jsonb,
  cambios         jsonb                   -- solo en UPDATE: {campo: {antes, despues}}
);
create index if not exists auditoria_fecha_idx on public.auditoria (fecha desc);
create index if not exists auditoria_registro_idx on public.auditoria (registro_id);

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
       and n.key not in ('actualizado');
    if v_cambios is null then
      return new;   -- no cambió nada relevante: no se registra
    end if;
  end if;

  select pf.nombre, coalesce(pf.area, '') into v_nombre, v_area
    from public.perfiles pf where pf.id = auth.uid();

  -- Para pagos, anotamos la habitación y patente de su reserva
  if tg_table_name = 'pagos' then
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

drop trigger if exists tr_auditar_reservas on public.reservas;
create trigger tr_auditar_reservas after insert or update or delete on public.reservas
  for each row execute function public.fn_auditar();

drop trigger if exists tr_auditar_pagos on public.pagos;
create trigger tr_auditar_pagos after insert or update or delete on public.pagos
  for each row execute function public.fn_auditar();

drop trigger if exists tr_auditar_perfiles on public.perfiles;
create trigger tr_auditar_perfiles after insert or update or delete on public.perfiles
  for each row execute function public.fn_auditar();

drop trigger if exists tr_auditar_areas on public.areas;
create trigger tr_auditar_areas after insert or update or delete on public.areas
  for each row execute function public.fn_auditar();

drop trigger if exists tr_auditar_pasillo on public.pasillo;
create trigger tr_auditar_pasillo after insert or update or delete on public.pasillo
  for each row execute function public.fn_auditar();

drop trigger if exists tr_auditar_config on public.config;
create trigger tr_auditar_config after insert or update or delete on public.config
  for each row execute function public.fn_auditar();

-- La auditoría es de solo agregar: bloquea cualquier modificación o borrado
create or replace function public.fn_auditoria_inalterable()
returns trigger language plpgsql as $$
begin
  raise exception 'El registro de auditoría no se puede modificar ni borrar';
end $$;

drop trigger if exists tr_auditoria_inalterable on public.auditoria;
create trigger tr_auditoria_inalterable before update or delete on public.auditoria
  for each row execute function public.fn_auditoria_inalterable();

drop trigger if exists tr_auditoria_sin_truncate on public.auditoria;
create trigger tr_auditoria_sin_truncate before truncate on public.auditoria
  for each statement execute function public.fn_auditoria_inalterable();

-- ---------------------------------------------------------------------
-- 9. SEGURIDAD A NIVEL DE FILA (RLS)
-- ---------------------------------------------------------------------
alter table public.areas     enable row level security;
alter table public.perfiles  enable row level security;
alter table public.config    enable row level security;
alter table public.pasillo   enable row level security;
alter table public.reservas  enable row level security;
alter table public.pagos     enable row level security;
alter table public.auditoria enable row level security;

-- Áreas: todos los usuarios con área las leen; solo Administración las cambia
drop policy if exists areas_leer on public.areas;
create policy areas_leer on public.areas for select to authenticated using (true);
drop policy if exists areas_admin on public.areas;
create policy areas_admin on public.areas for update to authenticated
  using (public.puede('administrar')) with check (public.puede('administrar'));

-- Perfiles: todos ven nombres; solo Administración asigna áreas o desactiva
drop policy if exists perfiles_leer on public.perfiles;
create policy perfiles_leer on public.perfiles for select to authenticated using (true);
drop policy if exists perfiles_admin on public.perfiles;
create policy perfiles_admin on public.perfiles for update to authenticated
  using (public.puede('administrar')) with check (public.puede('administrar'));

-- Config: todos leen; solo Administración modifica
drop policy if exists config_leer on public.config;
create policy config_leer on public.config for select to authenticated using (true);
drop policy if exists config_admin on public.config;
create policy config_admin on public.config for update to authenticated
  using (public.puede('administrar')) with check (public.puede('administrar'));

-- Pasillo: todos leen; lo cambian las áreas con permiso "pasillo"
drop policy if exists pasillo_leer on public.pasillo;
create policy pasillo_leer on public.pasillo for select to authenticated using (true);
drop policy if exists pasillo_cambiar on public.pasillo;
create policy pasillo_cambiar on public.pasillo for update to authenticated
  using (public.puede('pasillo')) with check (public.puede('pasillo'));

-- Reservas
drop policy if exists reservas_leer on public.reservas;
create policy reservas_leer on public.reservas for select to authenticated
  using (public.mi_area() is not null);
drop policy if exists reservas_crear on public.reservas;
create policy reservas_crear on public.reservas for insert to authenticated
  with check (public.puede('crear'));
drop policy if exists reservas_modificar on public.reservas;
create policy reservas_modificar on public.reservas for update to authenticated
  using (public.puede('editar') or public.puede('salida') or public.puede('cancelar'))
  with check (public.puede('editar') or public.puede('salida') or public.puede('cancelar'));
drop policy if exists reservas_eliminar on public.reservas;
create policy reservas_eliminar on public.reservas for delete to authenticated
  using (public.puede('eliminar'));

-- Pagos (no se editan: se agregan o, con permiso, se quitan)
drop policy if exists pagos_leer on public.pagos;
create policy pagos_leer on public.pagos for select to authenticated
  using (public.mi_area() is not null);
drop policy if exists pagos_crear on public.pagos;
create policy pagos_crear on public.pagos for insert to authenticated
  with check (public.puede('cobrar'));
drop policy if exists pagos_eliminar on public.pagos;
create policy pagos_eliminar on public.pagos for delete to authenticated
  using (public.puede('eliminar'));

-- Auditoría: solo lectura para quien tenga área. Nadie escribe desde la app.
drop policy if exists auditoria_leer on public.auditoria;
create policy auditoria_leer on public.auditoria for select to authenticated
  using (public.mi_area() is not null);

-- ---------------------------------------------------------------------
-- 10. PERMISOS DE LA API (obligatorios en proyectos nuevos de Supabase)
-- ---------------------------------------------------------------------
revoke all on public.areas, public.perfiles, public.config, public.pasillo, public.reservas,
              public.pagos, public.auditoria, public.reservas_saldo from anon;

grant usage on schema public to authenticated;
grant select, update                 on public.areas     to authenticated;
grant select, update                 on public.perfiles  to authenticated;
grant select, update                 on public.config    to authenticated;
grant select, update                 on public.pasillo   to authenticated;
grant select, insert, update, delete on public.reservas  to authenticated;
grant select, insert, delete         on public.pagos     to authenticated;
grant select                         on public.auditoria to authenticated;
grant select                         on public.reservas_saldo to authenticated;
revoke insert, update, delete, truncate on public.auditoria from authenticated;

-- La Edge Function "admin-usuarios" usa el rol del servidor (service_role)
grant usage on schema public to service_role;
grant select, insert, update on public.perfiles  to service_role;
grant select                 on public.areas     to service_role;
grant select, insert         on public.auditoria to service_role;

grant execute on function public.mi_area()   to authenticated;
grant execute on function public.puede(text) to authenticated;

-- ---------------------------------------------------------------------
-- 11. TIEMPO REAL (el plano se actualiza solo en todos los dispositivos)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['reservas','pagos','config','areas','perfiles','pasillo'] loop
      if not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- =====================================================================
--  ÚLTIMO PASO (una sola vez): convertite en Administración.
--  Primero creá tu usuario en Authentication → Users, y después
--  ejecutá esta línea cambiando el email:
--
--  update public.perfiles set area = 'Administración', nombre = 'Matías'
--  where email = 'tu-email@ejemplo.com';
-- =====================================================================
