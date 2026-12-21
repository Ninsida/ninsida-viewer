-- einrichtung.sql – Richtet die Datenbank für den ninsida-viewer ein.
-- Einmal komplett im Supabase-Dashboard unter "SQL Editor" einfügen und auf "Run" klicken.
-- Mehrmals ausführen schadet nicht.

-- 1) Eine Tabelle: eine Zeile pro gespeichertem Modell
create table if not exists public.modelle (
  id uuid primary key default gen_random_uuid(),
  besitzer uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  typ text not null default 'Teil',
  dateien jsonb not null default '[]',       -- [{ name, pfad, groesse, gepackt }]
  teile jsonb not null default '{}',         -- Filament, Vasenmodus und Explosionsrichtung pro Teil
  lichtquellen jsonb,                        -- Position, Art, Lichtfarbe, Helligkeit
  schnitte jsonb not null default '[]',      -- gespeicherte Schnittebenen
  notizen text not null default '',
  vorschaubild text,                         -- kleines Bild für die Übersicht
  erstellt timestamptz not null default now(),
  geaendert timestamptz not null default now()
);

-- 2) Row Level Security: Jeder sieht und ändert nur seine eigenen Zeilen.
--    Ohne Login geht gar nichts. Das ist der wichtigste Teil dieser Datei.
alter table public.modelle enable row level security;
revoke all on public.modelle from anon;
grant select, insert, update, delete on public.modelle to authenticated;

drop policy if exists "nur eigene Modelle" on public.modelle;
create policy "nur eigene Modelle" on public.modelle
  for all to authenticated
  using ((select auth.uid()) = besitzer)
  with check ((select auth.uid()) = besitzer);

-- 3) Privater Dateispeicher, höchstens 50 MB pro Datei
insert into storage.buckets (id, name, public, file_size_limit)
values ('modelle', 'modelle', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

-- 4) Dateien liegen in einem Ordner mit der eigenen Nutzer-Nummer. Nur dort ist Zugriff erlaubt.
drop policy if exists "eigene Dateien lesen" on storage.objects;
create policy "eigene Dateien lesen" on storage.objects for select to authenticated
  using (bucket_id = 'modelle' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "eigene Dateien hochladen" on storage.objects;
create policy "eigene Dateien hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'modelle' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "eigene Dateien loeschen" on storage.objects;
create policy "eigene Dateien loeschen" on storage.objects for delete to authenticated
  using (bucket_id = 'modelle' and (storage.foldername(name))[1] = (select auth.uid())::text);
