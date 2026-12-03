-- ============================================================
-- 点点星球 · 星球拍卖改成「全服同一场」
-- 症状：自己出价后，朋友那边还是「无人出价」，两人各拍各的；
--       以前拍品是每台手机自己随机生成的，根本没连服务器。
-- 现在：每天全服同样的两颗拍品，价格/最高出价人/剩余保护时间都由服务器算，
--       谁都能看到自己有没有被抢，1 小时没人加价才成交。
-- 跑法：Supabase 控制台 → SQL Editor → 粘贴整段 → Run（可重复跑）
-- 依赖：public.users / public.sessions / public._uid 已存在
-- ============================================================

create table if not exists public.auction_items (
  id              text primary key,
  day             date not null,
  name            text not null,
  emoji           text not null,
  price           numeric not null default 0,
  bidder          uuid references public.users(id) on delete set null,
  bidder_name     text,
  last_bid_at     timestamptz,
  settled_at      timestamptz,
  winner          uuid references public.users(id) on delete set null,
  winner_name     text,
  winner_claimed  boolean not null default false,
  created_at      timestamptz not null default now()
);
create index if not exists auction_items_day_idx on public.auction_items(day);

-- 卫星技能：每颗卫星只有一种功能（8 种随机之一），lv 1-3 三档
alter table public.auction_items add column if not exists skill text;
alter table public.auction_items add column if not exists skill_lv int not null default 1;

-- 表对前端关闭：只能走下面的 security definer 函数
alter table public.auction_items enable row level security;
revoke all on table public.auction_items from anon, authenticated;

-- ------------------------------------------------------------
-- 拍卖「场次日」：每天中午 12:00（北京时间）换新一场
--   12:00 之后算当天，12:00 之前仍算前一天（晚上出的价、1 小时保护期不会在零点被吞）
-- ------------------------------------------------------------
create or replace function public._auction_day()
returns date
language sql stable as $$
  select ((now() at time zone 'Asia/Shanghai') - interval '12 hours')::date
$$;

-- ------------------------------------------------------------
-- 内部：结算过期的 + 按拍卖场次日生成这一场的两件拍品
-- ------------------------------------------------------------
create or replace function public._auction_open()
returns void
language plpgsql security definer set search_path = public as $$
declare
  d  date := public._auction_day();
  vp text[];
  vk text[];
begin
  -- 1 小时没人加价 → 成交，记下赢家
  update public.auction_items
     set settled_at = last_bid_at + interval '1 hour',
         winner     = bidder,
         winner_name = bidder_name
   where settled_at is null
     and bidder is not null
     and last_bid_at is not null
     and last_bid_at + interval '1 hour' <= now();

  -- 老数据补技能：按 id 哈希稳定分配，保证两台手机看到同一颗卫星是同一种功能
  update public.auction_items
     set skill = (array['click','cps','crit','explore','power','offline','collect','reso'])[1 + (abs(hashtext(id)) % 8)],
         skill_lv = 1 + (abs(hashtext(id)) % 3)
   where skill is null;

  if exists (select 1 from public.auction_items where day = d) then
    return;
  end if;

  -- 尽量不和昨天重复
  select array_agg(name) into vp
    from public.auction_items
   where day = d - 1;
  vp := coalesce(vp, '{}'::text[]);

  -- 技能池先打乱：今天两颗保证拿到两种不同的功能
  vk := (select array_agg(x order by random())
           from unnest(array['click','cps','crit','explore','power','offline','collect','reso']) x);

  insert into public.auction_items(id, day, name, emoji, skill, skill_lv)
  select 'au' || to_char(d, 'YYYYMMDD') || '_' || t.ord,
         d, t.n, t.e,
         (vk)[t.ord],
         1 + floor(random() * 3)::int
    from (
      select n, e, row_number() over (order by random()) as ord
        from (values
          ('曜石星', '🪨'), ('流金海', '🌊'), ('霜语星', '❄️'), ('赤焰星', '🔥'),
          ('幻光星', '💫'), ('静默星', '🌑'), ('青岚星', '🍃'), ('熔核星', '🌋'),
          ('星尘岛', '🏝️'), ('极昼星', '☀️'), ('长夜星', '🌙'), ('碎晶星', '💎')
        ) as p(n, e)
       where not (p.n = any (vp))
       order by random()
       limit 2
    ) t;
end $$;

-- ------------------------------------------------------------
-- 拉当前拍卖：全服同一份
--   price / bidder / leftMs 都是服务器算的，客户端只负责显示
-- ------------------------------------------------------------
create or replace function public.api_auction_list(p_token text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  r record;
  items jsonb := '[]'::jsonb;
  won   jsonb := '[]'::jsonb;
  d     date := public._auction_day();
begin
  u := public._uid(p_token);
  if u is null then
    return jsonb_build_object('ok', false, 'reason', 'need_login');
  end if;

  perform public._auction_open();

  for r in
    select * from public.auction_items
     where day = d
        or (settled_at is null and bidder is not null)   -- 跨天还没成交的也继续显示
     order by created_at, id
  loop
    items := items || jsonb_build_object(
      'id',       r.id,
      'name',     r.name,
      'emoji',    r.emoji,
      'price',    coalesce(r.price, 0),
      'next',     greatest(1000, ceil(coalesce(r.price, 0) * 1.1)),
      'bidder',   coalesce(r.bidder_name, ''),
      'mine',     (r.bidder is not null and r.bidder = u),
      'settled',  (r.settled_at is not null),
      'skill',    jsonb_build_object('kind', coalesce(r.skill, 'cps'), 'lv', coalesce(r.skill_lv, 1)),
      'won',      (r.winner is not null and r.winner = u),
      'leftMs',   case
                    when r.settled_at is null
                     and r.last_bid_at is not null
                     and r.bidder = u
                    then greatest(0, floor(extract(epoch from (r.last_bid_at + interval '1 hour' - now())) * 1000))::bigint
                    else 0
                  end
    );

    if r.winner is not null and r.winner = u then
      won := won || jsonb_build_object(
        'id', r.id, 'name', r.name, 'emoji', r.emoji, 'claimed', coalesce(r.winner_claimed, false)
      );
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'day', d, 'items', items, 'won', won);
end $$;

-- ------------------------------------------------------------
-- 出价：服务器说了算（至少比当前价高 10%，首次 1000 起）
--   星尘在客户端扣（存档在玩家手机上，服务器不碰）
-- ------------------------------------------------------------
create or replace function public.api_auction_bid(
  p_token text, p_id text, p_amount numeric
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  nm text;
  it public.auction_items%rowtype;
  need numeric;
  amt numeric;
begin
  u := public._uid(p_token);
  if u is null then
    return jsonb_build_object('ok', false, 'reason', 'need_login');
  end if;

  perform public._auction_open();

  select * into it from public.auction_items where id = p_id for update;
  if it.id is null then
    return jsonb_build_object('ok', false, 'reason', '这件拍品已经不存在了');
  end if;
  if it.settled_at is not null then
    return jsonb_build_object('ok', false, 'reason', '已经成交了，看看明天的两颗');
  end if;
  if it.bidder = u then
    return jsonb_build_object('ok', false, 'reason', '你已经是最高价了');
  end if;

  need := greatest(1000, ceil(coalesce(it.price, 0) * 1.1));
  amt  := coalesce(p_amount, 0);
  if amt < need then
    return jsonb_build_object('ok', false, 'reason', '至少要出 ' || need, 'need', need);
  end if;

  select username into nm from public.users where id = u;

  update public.auction_items
     set price = amt,
         bidder = u,
         bidder_name = coalesce(nullif(btrim(nm), ''), '无名旅人'),
         last_bid_at = now()
   where id = p_id;

  return jsonb_build_object('ok', true, 'price', amt, 'need', amt);
end $$;

-- ------------------------------------------------------------
-- 领取成交的星球：客户端拿到后加进 extraPlanets（同一 id 重复领不会翻倍）
-- ------------------------------------------------------------
create or replace function public.api_auction_claim(
  p_token text, p_id text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  it public.auction_items%rowtype;
begin
  u := public._uid(p_token);
  if u is null then
    return jsonb_build_object('ok', false, 'reason', 'need_login');
  end if;

  select * into it from public.auction_items where id = p_id for update;
  if it.id is null or it.winner is null or it.winner <> u then
    return jsonb_build_object('ok', false, 'reason', '这件不是你的');
  end if;

  update public.auction_items set winner_claimed = true where id = p_id;

  return jsonb_build_object(
    'ok', true, 'id', it.id, 'name', it.name, 'emoji', it.emoji,
    'price', it.price, 'claimed', true
  );
end $$;

grant execute on function public.api_auction_list(text) to anon, authenticated;
grant execute on function public.api_auction_bid(text, text, numeric) to anon, authenticated;
grant execute on function public.api_auction_claim(text, text) to anon, authenticated;

-- 让 PostgREST 立刻刷新函数缓存
notify pgrst, 'reload schema';
