-- ============================================================================
-- KotoZen — Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Ushbu faylni Supabase Dashboard -> SQL Editor ga nusxalab Run qiling.
-- ============================================================================

-- 1. Mavjud KotoZen kartalar jadvali (Skill Path / SM-2 bilan moslik uchun)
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

-- 2. Foydalanuvchi sozlamalari va streak jadvali (API key bu yerda SAQLANMAYDI!)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tts_mode text not null default 'auto',
  tts_voice text not null default 'Charon',
  tts_device_voice text not null default '',
  auto_play boolean not null default true,
  show_reading boolean not null default true,
  theme text not null default 'dark',
  humor_enabled boolean not null default false,
  streak_count integer not null default 0,
  last_study_date text not null default '',
  daily_reviews integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Xavfsizlik: agar eski bazada gemini_api_key ustuni bo‘lsa olib tashlash
alter table public.user_settings drop column if exists gemini_api_key;
alter table public.user_settings drop column if exists gemini_model;

-- 3. Import sessiyalari jadvali
create table if not exists public.imports (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson text not null default 'Umumiy',
  raw_text text not null,
  total_words integer not null default 0,
  completed_words integer not null default 0,
  status text not null default 'pending' check (
    status in ('pending', 'processing', 'completed', 'failed', 'rate_limited', 'needs_review')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists imports_user_id_idx on public.imports(user_id, created_at desc);

-- 4. Import batchlari jadvali (Idempotency & Resume uchun)
create table if not exists public.import_batches (
  id uuid primary key,
  import_id uuid not null references public.imports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  batch_index integer not null,
  words_json jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (
    status in ('pending', 'processing', 'completed', 'failed', 'rate_limited', 'needs_review')
  ),
  attempts integer not null default 0,
  last_error text not null default '',
  next_retry_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (import_id, batch_index)
);

create index if not exists import_batches_import_idx on public.import_batches(import_id, batch_index);
create index if not exists import_batches_user_id_idx on public.import_batches(user_id);

-- 5. Vocabulary jadvali (Unique key: import_id + lesson + word)
create table if not exists public.vocabulary (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  import_id uuid not null references public.imports(id) on delete cascade,
  lesson text not null default 'Umumiy',
  word text not null,
  kana text not null default '',
  romaji text not null default '',
  meaning_uz text not null default '',
  kanji_parts_json jsonb not null default '[]'::jsonb,
  association_uz text not null default '',
  example_japanese text not null default '',
  example_kana text not null default '',
  example_uz text not null default '',
  note text not null default '',
  confidence double precision not null default 0.9,
  status text not null default 'ready' check (status in ('ready', 'needs_review', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (import_id, lesson, word)
);

create index if not exists vocabulary_user_lesson_idx on public.vocabulary(user_id, lesson);
create index if not exists vocabulary_import_idx on public.vocabulary(import_id);

-- 6. Study Cards jadvali (Har bir vocabulary uchun lokal yaratilgan 6 xil karta)
create table if not exists public.study_cards (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  vocabulary_id uuid not null references public.vocabulary(id) on delete cascade,
  card_type text not null check (
    card_type in (
      'kanji_to_kana_meaning',
      'kanji_to_parts_assoc',
      'kana_to_kanji_meaning',
      'kana_meaning_to_kanji',
      'kana_meaning_to_writing',
      'example_cloze'
    )
  ),
  front_json jsonb not null default '{}'::jsonb,
  back_json jsonb not null default '{}'::jsonb,
  attempts integer not null default 0,
  correct_count integer not null default 0,
  wrong_count integer not null default 0,
  next_review_at timestamptz not null default now(),
  last_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (vocabulary_id, card_type)
);

create index if not exists study_cards_vocab_idx on public.study_cards(vocabulary_id);
create index if not exists study_cards_user_review_idx on public.study_cards(user_id, next_review_at);

-- 7. Row Level Security
alter table public.cards enable row level security;
alter table public.user_settings enable row level security;
alter table public.imports enable row level security;
alter table public.import_batches enable row level security;
alter table public.vocabulary enable row level security;
alter table public.study_cards enable row level security;

drop policy if exists "Users manage own cards" on public.cards;
create policy "Users manage own cards"
  on public.cards for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own settings" on public.user_settings;
create policy "Users manage own settings"
  on public.user_settings for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own imports" on public.imports;
create policy "Users manage own imports"
  on public.imports for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own import batches" on public.import_batches;
create policy "Users manage own import batches"
  on public.import_batches for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own vocabulary" on public.vocabulary;
create policy "Users manage own vocabulary"
  on public.vocabulary for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own study cards" on public.study_cards;
create policy "Users manage own study cards"
  on public.study_cards for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.cards to authenticated;
grant select, insert, update, delete on table public.user_settings to authenticated;
grant select, insert, update, delete on table public.imports to authenticated;
grant select, insert, update, delete on table public.import_batches to authenticated;
grant select, insert, update, delete on table public.vocabulary to authenticated;
grant select, insert, update, delete on table public.study_cards to authenticated;
