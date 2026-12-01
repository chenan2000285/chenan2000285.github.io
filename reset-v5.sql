-- ============================================================
-- v5 全服进度重置（2026-12-01）
-- 原因：金耀星序号把主线进度带歪，出现「所有星球显示已通关」。
-- 规则：清掉所有人的存档进度与排行榜分数，账号和 VIP 保留。
--   客户端存档 ver 已升到 5，老档会自动作废（旧本地档也不会复活）。
-- ============================================================

-- 1. 先备份旧存档，出问题还能查
create table if not exists public.users_backup_v4 as
select id, username, total, clicks, planets, save, save_at, save_ver, now() as backed_at
  from public.users;
delete from public.users_backup_v4;

insert into public.users_backup_v4 (id, username, total, clicks, planets, save, save_at, save_ver, backed_at)
select id, username, total, clicks, planets, save, save_at, save_ver, now()
  from public.users;

-- 2. 进度归零；VIP 还在有效期内的，转成一份只带 VIP 的最小存档
update public.users
   set save = case
                when save ? 'vip'
                 and coalesce((save->>'vip')::numeric, 0) > (extract(epoch from now()) * 1000)::numeric
                then jsonb_build_object(
                       'ver', 5,
                       'vip', save->'vip',
                       'vipDay', coalesce(save->'vipDay', '""'::jsonb)
                     )
                else null
              end,
       total = 0,
       clicks = 0,
       planets = 0,
       save_at = null,
       save_ver = coalesce(save_ver, 1) + 1,
       today_date = null,
       today_base = 0,
       today_syncs = 0,
       grant_pending = 0,
       verdict = null,
       hard_rejects = 0,
       updated_at = now();

-- 3. 拍卖当天的拍品也作废，明天重新开
delete from public.auction_items;

-- 4. 结果核对
select count(*)                as "用户数",
       count(save)             as "有存档的",
       count(*) filter (where save ? 'vip') as "保留VIP的",
       sum(total)              as "总榜分"
  from public.users;
