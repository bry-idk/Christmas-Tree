-- Ejecuta este script en el SQL Editor de tu proyecto gratuito de Supabase
-- Crea la tabla de regalos, valida longitudes y configura seguridad (RLS) + Realtime.

create table if not exists public.gifts (
  id uuid primary key default gen_random_uuid(),
  sender text not null check (char_length(trim(sender)) between 1 and 28),
  message text not null check (char_length(trim(message)) between 1 and 120),
  style text not null check (style in ('amatista', 'oro', 'medianoche', 'rosa')),
  created_at timestamptz not null default now()
);

-- Activar Row Level Security (RLS)
alter table public.gifts enable row level security;

-- Cualquiera puede leer los regalos del árbol
drop policy if exists "Anyone can read gifts" on public.gifts;
create policy "Anyone can read gifts"
  on public.gifts
  for select
  to anon, authenticated
  using (true);

-- Cualquiera puede dejar un regalo (no se permite editar ni borrar desde el navegador)
drop policy if exists "Anyone can leave a gift" on public.gifts;
create policy "Anyone can leave a gift"
  on public.gifts
  for insert
  to anon, authenticated
  with check (
    char_length(trim(sender)) between 1 and 28
    and char_length(trim(message)) between 1 and 120
    and style in ('amatista', 'oro', 'medianoche', 'rosa')
  );

-- Habilitar actualizaciones en vivo (Realtime) para ver caer regalos al instante
alter publication supabase_realtime add table public.gifts;
