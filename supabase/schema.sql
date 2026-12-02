-- ============================================================================
-- Yapon Anki — Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Ushbu faylni Supabase Dashboard -> SQL Editor ga nusxalab Run qiling.
-- ============================================================================

-- 1. Kartalar jadvali
create table if not exists public.cards (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kanji text not null,
  reading text not null default '',
  meaning text not null default '',
  mnemonic text not null default '',
  note text not null default '',
  compounds jsonb not null default '[]'::jsonb,
  deck text not null default 'Umumiy',
  status text not null default 'new' check (status in ('new', 'learning', 'mastered')),
  interval double precision not null default 0,
  ease_factor double precision not null default 2.5,
  repetitions integer not null default 0,
  lapses integer not null default 0,
  next_review timestamptz not null default now(),
  last_reviewed timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists cards_user_id_idx on public.cards(user_id);
create index if not exists cards_next_review_idx on public.cards(user_id, next_review);

-- 2. Foydalanuvchi sozlamalari va streak jadvali
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  gemini_api_key text not null default '',
  gemini_model text not null default 'gemini-3.8-flash',
  tts_mode text not null default 'auto',
  tts_voice text not null default 'Charon',
  tts_device_voice text not null default '',
  auto_play boolean not null default false,
  show_reading boolean not null default true,
  theme text not null default 'dark',
  humor_enabled boolean not null default true,
  streak_count integer not null default 0,
  last_study_date text not null default '',
  daily_reviews integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 3. Row Level Security (Har bir foydalanuvchi faqat o'z ma'lumotlarini ko'radi va tahrirlaydi)
alter table public.cards enable row level security;
alter table public.user_settings enable row level security;

drop policy if exists "Users manage own cards" on public.cards;
create policy "Users manage own cards"
  on public.cards
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own settings" on public.user_settings;
create policy "Users manage own settings"
  on public.user_settings
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Jadval ruxsatlari (authenticated foydalanuvchilar uchun)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.cards to authenticated;
grant select, insert, update, delete on table public.user_settings to authenticated;
