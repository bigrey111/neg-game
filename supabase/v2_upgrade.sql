-- GAME TOÁN V2
-- Chạy trong Supabase SQL Editor của project hiện tại.
-- Tương thích với schema v1 đã tạo ở phiên bản trước.
-- Có thể chạy lại nhiều lần (idempotent) trong đa số thao tác.

create extension if not exists pgcrypto;

-- 1) Tài khoản admin
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_game_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_game_admin() from public;
grant execute on function public.is_game_admin() to anon, authenticated;

-- 2) Danh mục phân cấp: lớp - chương - bài
create table if not exists public.game_categories (
  id uuid primary key default gen_random_uuid(),
  grade text not null,
  chapter text not null,
  lesson text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint game_categories_unique unique (grade, chapter, lesson)
);

-- 3) Bảng games (tạo mới nếu chưa có)
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  grade text not null default 'Khác',
  subject text not null default 'Toán học',
  category text not null default 'Tổng hợp',
  chapter text not null default '',
  lesson text not null default '',
  category_id uuid references public.game_categories(id) on delete set null,
  thumbnail_url text not null default '',
  game_url text not null,
  featured boolean not null default false,
  is_new boolean not null default false,
  published boolean not null default true,
  sort_order integer not null default 0,
  plays_count bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Bổ sung các cột cho bảng v1 đã tồn tại.
alter table public.games add column if not exists chapter text not null default '';
alter table public.games add column if not exists lesson text not null default '';
alter table public.games add column if not exists category_id uuid references public.game_categories(id) on delete set null;
alter table public.games add column if not exists is_new boolean not null default false;
alter table public.games add column if not exists plays_count bigint not null default 0;
alter table public.games add column if not exists updated_at timestamptz not null default now();

create index if not exists games_published_sort_idx
  on public.games (published, sort_order, created_at desc);
create index if not exists games_grade_chapter_lesson_idx
  on public.games (grade, chapter, lesson);
create index if not exists games_category_id_idx
  on public.games (category_id);

-- Khi sửa một danh mục, đồng bộ lớp/chương/bài vào các game đang liên kết.
create or replace function public.sync_category_to_games()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.games
  set grade = new.grade,
      chapter = new.chapter,
      lesson = new.lesson,
      updated_at = now()
  where category_id = new.id;
  return new;
end;
$$;

drop trigger if exists trg_sync_category_to_games on public.game_categories;
create trigger trg_sync_category_to_games
after update of grade, chapter, lesson on public.game_categories
for each row execute function public.sync_category_to_games();

-- 4) Chuyển các game cũ vào danh mục tương ứng, không xóa dữ liệu cũ.
insert into public.game_categories (grade, chapter, lesson)
select distinct
  coalesce(nullif(g.grade, ''), 'Khác'),
  coalesce(nullif(g.chapter, ''), 'Chưa phân loại'),
  coalesce(g.lesson, '')
from public.games g
on conflict (grade, chapter, lesson) do nothing;

update public.games g
set
  grade = coalesce(nullif(g.grade, ''), 'Khác'),
  chapter = coalesce(nullif(g.chapter, ''), 'Chưa phân loại'),
  lesson = coalesce(g.lesson, ''),
  category_id = c.id
from public.game_categories c
where g.category_id is null
  and c.grade = coalesce(nullif(g.grade, ''), 'Khác')
  and c.chapter = coalesce(nullif(g.chapter, ''), 'Chưa phân loại')
  and c.lesson = coalesce(g.lesson, '');

-- 5) RLS cho game và danh mục
alter table public.games enable row level security;
alter table public.game_categories enable row level security;

drop policy if exists "Public can read published games" on public.games;
create policy "Public can read published games"
on public.games for select
to anon, authenticated
using (published = true or public.is_game_admin());

drop policy if exists "Admins can insert games" on public.games;
create policy "Admins can insert games"
on public.games for insert
to authenticated
with check (public.is_game_admin());

drop policy if exists "Admins can update games" on public.games;
create policy "Admins can update games"
on public.games for update
to authenticated
using (public.is_game_admin())
with check (public.is_game_admin());

drop policy if exists "Admins can delete games" on public.games;
create policy "Admins can delete games"
on public.games for delete
to authenticated
using (public.is_game_admin());

drop policy if exists "Public can read categories" on public.game_categories;
create policy "Public can read categories"
on public.game_categories for select
to anon, authenticated
using (true);

drop policy if exists "Admins can insert categories" on public.game_categories;
create policy "Admins can insert categories"
on public.game_categories for insert
to authenticated
with check (public.is_game_admin());

drop policy if exists "Admins can update categories" on public.game_categories;
create policy "Admins can update categories"
on public.game_categories for update
to authenticated
using (public.is_game_admin())
with check (public.is_game_admin());

drop policy if exists "Admins can delete categories" on public.game_categories;
create policy "Admins can delete categories"
on public.game_categories for delete
to authenticated
using (public.is_game_admin());

-- 6) Supabase Storage: ảnh thumbnail công khai để hiển thị, chỉ admin được ghi/xóa.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'game-thumbnails',
  'game-thumbnails',
  true,
  5242880,
  array['image/jpeg','image/png','image/webp','image/gif']
)
on conflict (id) do update
set public = true,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif'];

drop policy if exists "Public can view game thumbnails" on storage.objects;
create policy "Public can view game thumbnails"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'game-thumbnails');

drop policy if exists "Admins can upload game thumbnails" on storage.objects;
create policy "Admins can upload game thumbnails"
on storage.objects for insert
to authenticated
with check (bucket_id = 'game-thumbnails' and public.is_game_admin());

drop policy if exists "Admins can update game thumbnails" on storage.objects;
create policy "Admins can update game thumbnails"
on storage.objects for update
to authenticated
using (bucket_id = 'game-thumbnails' and public.is_game_admin())
with check (bucket_id = 'game-thumbnails' and public.is_game_admin());

drop policy if exists "Admins can delete game thumbnails" on storage.objects;
create policy "Admins can delete game thumbnails"
on storage.objects for delete
to authenticated
using (bucket_id = 'game-thumbnails' and public.is_game_admin());

-- 7) Thống kê lượt chơi: Netlify Function dùng service-role gọi RPC.
-- Một IP hash chỉ được tính 1 lần/game trong mỗi 30 phút.
create table if not exists public.game_play_events (
  game_id uuid not null references public.games(id) on delete cascade,
  ip_hash text not null,
  last_played_at timestamptz not null default now(),
  primary key (game_id, ip_hash)
);

create index if not exists game_play_events_last_played_idx
  on public.game_play_events (last_played_at);

alter table public.game_play_events enable row level security;
-- Không tạo policy cho anon/authenticated; chỉ service_role function được ghi.

create or replace function public.record_game_play_secure(
  p_game_id uuid,
  p_ip_hash text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_changed integer;
begin
  if p_ip_hash is null or length(p_ip_hash) < 32 or length(p_ip_hash) > 128 then
    return false;
  end if;

  if not exists (
    select 1 from public.games
    where id = p_game_id and published = true
  ) then
    return false;
  end if;

  insert into public.game_play_events (game_id, ip_hash, last_played_at)
  values (p_game_id, p_ip_hash, now())
  on conflict (game_id, ip_hash)
  do update set last_played_at = now()
  where public.game_play_events.last_played_at < now() - interval '30 minutes';

  get diagnostics v_changed = row_count;

  if v_changed > 0 then
    update public.games
    set plays_count = plays_count + 1,
        updated_at = now()
    where id = p_game_id and published = true;
    return true;
  end if;

  return false;
end;
$$;

revoke all on function public.record_game_play_secure(uuid, text) from public;
revoke all on function public.record_game_play_secure(uuid, text) from anon;
revoke all on function public.record_game_play_secure(uuid, text) from authenticated;
grant execute on function public.record_game_play_secure(uuid, text) to service_role;

-- 8) Bảo đảm admin_users không bị public đọc/ghi.
alter table public.admin_users enable row level security;
drop policy if exists "Admins can read own admin row" on public.admin_users;
create policy "Admins can read own admin row"
on public.admin_users for select
to authenticated
using (user_id = auth.uid());

-- Không cấp INSERT/UPDATE/DELETE qua client cho admin_users.
