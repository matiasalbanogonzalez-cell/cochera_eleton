-- Hora límite de salida del día del checkout (el hotel hace checkout entre las 10 y las 13 hs).
-- Pasada esta hora, un auto que todavía no salió figura como "Demorado" en el plano.
-- Idempotente: se puede correr más de una vez.
alter table public.config add column if not exists hora_salida text not null default '13:00';

alter table public.config drop constraint if exists hora_salida_valida;
alter table public.config add constraint hora_salida_valida
  check (hora_salida ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
