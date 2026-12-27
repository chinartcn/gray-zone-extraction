import io
import json
import os
import sys
from pathlib import Path
from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright

BASE = os.environ.get("E2E_BASE_URL", "http://localhost:4173/")
SHOTS = os.environ.get("E2E_SHOTS_DIR", str(Path(__file__).resolve().parents[2] / "docs" / "screenshots"))
Path(SHOTS).mkdir(parents=True, exist_ok=True)

console_errors = []
page_errors = []
request_failures = []


def snap(page, path):
    # 等待两个 rAF，确保 WebGL 交换链已完成一帧新绘制，避免软件渲染下偶发读到空缓冲
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null))))")
    page.screenshot(path=path)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/usr/bin/chromium",
            headless=False,
            args=["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        page = browser.new_page(viewport={"width": 1440, "height": 860})
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on("requestfailed", lambda r: request_failures.append(f"{r.url} {r.failure}"))

        print("[1] open page...", flush=True)
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_function("window.__GRAY_ZONE__ && window.__GRAY_ZONE__.ready", timeout=90000)
        page.wait_for_selector('[data-testid="hideout"]', timeout=15000)
        page.wait_for_timeout(800)
        snap(page, f"{SHOTS}/01-hideout.png")
        print("hideout screenshot ok", flush=True)

        # 商人购买测试：主页干净布局 → 打开交易行 → 买一盒 5.45 弹 → 关闭
        money_before = page.evaluate("window.__GRAY_ZONE__.getProfile().money")
        page.click('[data-testid="open-trader-btn"]')
        page.wait_for_selector('[data-testid="trader-panel"]', state="visible", timeout=5000)
        page.click('[data-buy="ammo_545_bp"]')
        page.wait_for_timeout(200)
        money_after_buy = page.evaluate("window.__GRAY_ZONE__.getProfile().money")
        print(f"buy test money {money_before} -> {money_after_buy}", flush=True)
        assert money_after_buy < money_before, "商人购买扣款失败"
        snap(page, f"{SHOTS}/01b-trader.png")
        page.click('[data-testid="close-trader-btn"]')
        page.wait_for_selector('[data-testid="trader-screen"]', state="hidden", timeout=5000)

        # 打开独立仓库面板
        page.click('[data-testid="open-stash-btn"]')
        page.wait_for_selector('[data-testid="stash-panel"]', state="visible", timeout=5000)
        page.wait_for_timeout(200)
        snap(page, f"{SHOTS}/01c-stash.png")

        # 红卡放入安全箱（2D 交互：单击稍候弹操作面板，或右键立即弹出）
        key_uid = page.evaluate("""() => {
            const p = window.__GRAY_ZONE__.getProfile();
            return p.stash.items.find(i => i.itemId === 'key_customs')?.uid ?? null;
        }""")
        page.click(f'.g-item[data-uid="{key_uid}"]')
        page.wait_for_selector('[data-testid="item-action-panel"]', state="visible", timeout=5000)
        page.click('[data-act="to-secure"]')
        page.wait_for_selector('[data-testid="item-action-panel"]', state="hidden", timeout=5000)
        secure_items = page.evaluate("window.__GRAY_ZONE__.getProfile().loadout.secure.items.map(i => i.itemId)")
        assert "key_customs" in secure_items

        # 把仓库 AK74 装备到副武器，测试 Tab/切枪（primary 已占 MP5 -> AK74 进 secondary）
        ak_uid = page.evaluate("window.__GRAY_ZONE__.getProfile().stash.items.find(i => i.itemId === 'wpn_ak74')?.uid")
        if ak_uid:
            page.click(f'.g-item[data-uid="{ak_uid}"]')
            page.wait_for_selector('[data-testid="item-action-panel"]', state="visible", timeout=5000)
            page.click('[data-act="equip-stash"]')
            page.wait_for_selector('[data-testid="item-action-panel"]', state="hidden", timeout=5000)

        page.click('[data-act="close-stash"]')
        page.wait_for_selector('[data-testid="stash-screen"]', state="hidden", timeout=5000)
        eq_ids = page.evaluate("({p: window.__GRAY_ZONE__.getProfile().loadout.primary?.itemId, s: window.__GRAY_ZONE__.getProfile().loadout.secondary?.itemId})")
        print("equipped weapons:", eq_ids, flush=True)

        print("[3] start raid...", flush=True)
        page.click('[data-testid="start-raid-btn"]')
        page.wait_for_function("window.__GRAY_ZONE__.getState() !== null", timeout=30000)
        page.wait_for_timeout(600)

        # 性能测试：600 个纯 fixedTick 平均耗时（不含渲染）
        perf_ms = page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            g.stepTicks(5);
            const t0 = performance.now();
            g.stepTicks(300);
            return (performance.now() - t0) / 300;
        }""")
        print(f"avg fixedTick ms = {perf_ms:.3f}", flush=True)

        page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            g.teleport(-2, 0.1, -16);
            g.lookAt(0, 2.6, -34);
            g.stepTicks(10);
        }""")
        page.wait_for_timeout(300)
        snap(page, f"{SHOTS}/02-raid-spawn.png")

        # ADS 开镜视角
        page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            g.setAds(true);
            g.stepTicks(35);
        }""")
        page.wait_for_timeout(250)
        snap(page, f"{SHOTS}/03-ads-view.png")
        page.evaluate("""() => { window.__GRAY_ZONE__.setAds(false); window.__GRAY_ZONE__.stepTicks(10); }""")

        # AI 近景截图：遍历候选机位（优先背后），要求视线通畅且眼位四周有胶囊净空，并用实拍像素方差兜底
        bot_info = page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            const alive = g.getState().bots.filter(b => b.health.alive);
            const b = alive.find(b => Math.abs(b.position[1]) < 0.5) || alive[0];
            window.__aiCloseupTargetId = b.id;
            return { id: b.id, name: b.name };
        }""")
        print("ai closeup target:", bot_info, flush=True)
        best_png = None
        for attempt in range(16):
            placed = page.evaluate("""(attempt) => {
                const g = window.__GRAY_ZONE__;
                const b = g.getState().bots.find(x => x.id === window.__aiCloseupTargetId && x.health.alive)
                    || g.getState().bots.find(x => x.health.alive);
                const yaw = b.yaw;
                const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
                const baseDirs = [[-fx, -fz], [-fz, fx], [fz, -fx], [fx, fz], [-fx + fz, -fz - fx], [-fx - fz, -fz + fx], [fx + fz, fz - fx], [fx - fz, fz + fx]];
                const dists = [4.0, 5.5, 3.0];
                const combos = [];
                for (const d of dists) for (const dir of baseDirs) combos.push([dir[0] * d, dir[1] * d]);
                // 也支持偏移到附近其它存活 AI 身旁
                const bots = [b, ...g.getState().bots.filter(x => x.health.alive && x.id !== b.id)];
                for (let k = 0; k < bots.length && k < 6; k++) {
                    const bb = bots[k];
                    const byaw = bb.yaw, bfx = -Math.sin(byaw), bfz = -Math.cos(byaw);
                    for (const dist of [4.2, 5.6]) {
                        for (const [ox, oz] of [[-bfx, -bfz], [bfz, -bfx], [-bfz, bfx], [bfx, bfz]]) {
                            combos.push({ botId: bb.id, pos: bb.position, dx: ox * dist, dz: oz * dist });
                        }
                    }
                }
                for (let idx = attempt; idx < combos.length; idx++) {
                    const c = combos[idx];
                    const bp = c && c.pos ? c.pos : b.position;
                    const dx = Array.isArray(c) ? c[0] : c.dx;
                    const dz = Array.isArray(c) ? c[1] : c.dz;
                    const sx = bp[0] + dx, sz = bp[2] + dz, sy = bp[1] + 0.05, eye = bp[1] + 1.62;
                    const chest = [bp[0], bp[1] + 1.2, bp[2]];
                    if (!g.lineOfSight([sx, eye, sz], chest)) continue;
                    // 眼位水平 0.35m 十字净空（四向射线均能到达对面点）
                    const clear = g.lineOfSight([sx - 0.35, eye, sz], [sx + 0.35, eye, sz])
                        && g.lineOfSight([sx, eye, sz - 0.35], [sx, eye, sz + 0.35]);
                    if (!clear) continue;
                    g.teleport(sx, sy, sz);
                    g.lookAt(chest[0], chest[1], chest[2]);
                    g.stepTicks(3);
                    return true;
                }
                return false;
            }""", attempt)
            if not placed:
                break
            page.wait_for_timeout(180)
            page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null))))")
            png = page.screenshot()
            std = ImageStat.Stat(Image.open(io.BytesIO(png)).convert("L").crop((80, 60, 1360, 700))).stddev[0]
            best_png = png
            if std > 18:
                break
        if best_png:
            with open(f"{SHOTS}/03b-ai-closeup.png", "wb") as f:
                f.write(best_png)

        # 开地图 M 截图（先脱离 AI 视线，确保截图期间安全）
        page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            const bots = g.getState().bots.filter(b => b.health.alive).map(b => b.position);
            let bestSpot = [0, 0.1, 0], bestMinD = -1;
            for (let x = -60; x <= 60; x += 15) {
                for (let z = -60; z <= 60; z += 15) {
                    const minD = Math.min(...bots.map(bp => Math.hypot(bp[0]-x, bp[2]-z)));
                    if (minD > bestMinD && g.lineOfSight([x, 1.6, z], [x, 2.5, z])) { bestMinD = minD; bestSpot = [x, 0.1, z]; }
                }
            }
            g.teleport(bestSpot[0], bestSpot[1], bestSpot[2]);
            g.stepTicks(5);
        }""")
        page.keyboard.press("KeyM")
        page.wait_for_timeout(300)
        snap(page, f"{SHOTS}/03c-fullmap.png")
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)

        # 测试夹具：AI 视野最远可达 100m，非战斗链路期间临时冻结感知并挪开 AI，
        # 避免搜刮/长搜/上锁断言被 random AI 远程击杀干扰；战斗验证前恢复原位。
        page.evaluate("""() => {
            const st = window.__GRAY_ZONE__.getState();
            window.__E2E_BOT_BACKUP__ = st.bots.map(b => [...b.position]);
            for (const b of st.bots) {
                b.position = [70, 0.15, 70];
                if (b.ai) { b.ai.mode = 'patrol'; b.ai.targetId = null; b.ai.thinkTimer = 999; b.ai.burstLeft = 0; }
            }
        }""")

        # 搜刮普通容器（点单件再全部拿取）
        cinfo = page.evaluate("""() => {
            const st = window.__GRAY_ZONE__.getState();
            const aliveBots = st.bots.filter(b => b.health.alive).map(b => b.position);
            // 优先挑周围 20m 内没有存活 AI 的安全容器，避免搜刮途中被打死触发结算
            const minBotDist = (c) => Math.min(...aliveBots.map(bp => Math.hypot(bp[0] - c.position[0], bp[2] - c.position[2])));
            const safe = st.containers.filter(c => !c.corpseOfId && c.grid.items.length >= 2 && c.position[1] < 0.5 &&
                minBotDist(c) > 20).sort((a, b) => minBotDist(b) - minBotDist(a));
            const pick = safe.find(c => c.archetypeId === 'crate_weapon') || safe[0] || st.containers.find(c => !c.corpseOfId);
            return { sourceId: pick.sourceId, pos: pick.position, initial: pick.grid.items.length };
        }""")
        # 模拟玩家腾出了背包空间（避免满背包导致拿取失败干扰断言）
        page.evaluate("""() => {
            const lo = window.__GRAY_ZONE__.getState().player.loadout;
            lo.bag.items = lo.bag.items.filter(i => i.itemId.startsWith('ammo_')).slice(0, 2);
        }""")
        cinfo_initial_items = page.evaluate("""(sid) => {
            const c = window.__GRAY_ZONE__.getState().containers.find(c => c.sourceId === sid);
            return c.grid.items.length;
        }""", cinfo["sourceId"])
        open_res = page.evaluate("""(info) => {
            const g = window.__GRAY_ZONE__;
            // 容器周围可能有杂物碰撞 hull，围绕容器找 8 个方位中能站稳且距目标 <2.2m 的落脚点
            let landed = null;
            for (const r of [1.25, 1.6, 1.95]) {
                for (let k = 0; k < 8; k++) {
                    const a = (k / 8) * Math.PI * 2;
                    const tx = info.pos[0] + Math.sin(a) * r;
                    const tz = info.pos[2] + Math.cos(a) * r;
                    g.teleport(tx, info.pos[1] + 0.25, tz);
                    g.stepTicks(2);
                    const p = g.getState().player.position;
                    const d = Math.hypot(p[0] - info.pos[0], p[2] - info.pos[2]);
                    if (d < 2.25 && Math.abs(p[1] - info.pos[1]) < 1.2) { landed = [tx, tz]; break; }
                }
                if (landed) break;
            }
            g.lookAt(info.pos[0], info.pos[1] + 0.3, info.pos[2]);
            g.stepTicks(5);
            const ok = g.openNearestLoot(info.sourceId);
            const st = g.getState();
            return { ok, landed, status: st.status, alive: st.player.health.alive, pos: st.player.position, cid: info.sourceId };
        }""", cinfo)
        print("open loot res:", json.dumps(open_res), flush=True)
        opened = open_res["ok"]
        assert opened, f"未能打开容器: {open_res}"
        page.wait_for_selector('[data-testid="loot-modal"]')
        page.wait_for_timeout(200)
        snap(page, f"{SHOTS}/04-loot-modal.png")
        # 单件点击测试
        first_item = page.locator('.g-item[data-source="container"]').first
        if first_item.count() > 0:
            first_item.click()
            page.wait_for_timeout(100)
        page.click('[data-testid="take-all-btn"]')
        page.wait_for_timeout(150)
        after_crate_and_bag = page.evaluate("""(sid) => {
            const st = window.__GRAY_ZONE__.getState();
            const lo = st.player.loadout;
            return {
                left: st.containers.find(c => c.sourceId === sid).grid.items.length,
                carried: [...lo.bag.items, ...lo.pockets.items, ...lo.secure.items].reduce((s,i)=>s+i.count, 0),
            };
        }""", cinfo["sourceId"])
        print("after loot:", after_crate_and_bag, flush=True)
        assert after_crate_and_bag["left"] < cinfo_initial_items, "容器物品未减少"
        assert after_crate_and_bag["carried"] > 0
        page.keyboard.press("KeyF")
        page.wait_for_timeout(150)

        # 新容器布置抽查（旧港区特色 3 类）
        archetypes = page.evaluate("[...new Set(window.__GRAY_ZONE__.listContainers().map(c => c.archetypeId))]")
        for need in ["sea_container_loot", "customs_lockbox", "crane_control_box"]:
            assert need in archetypes, f"旧港区缺少新容器原型: {need}"
        print("new container archetypes present:", [a for a in ["sea_container_loot", "customs_lockbox", "crane_control_box"] if a in archetypes], flush=True)

        # 长搜进度 / 声纹 / 中断 / 完成自动弹窗 / 上锁提示
        search_check = page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            const st = g.getState();
            const aliveBots = st.bots.filter(b => b.health.alive).map(b => b.position);
            const minBotDist = (c) => Math.min(...aliveBots.map(bp => Math.hypot(bp[0] - c.position[0], bp[2] - c.position[2])));
            const longC = st.containers.filter(c => !c.corpseOfId && !c.searchDone &&
                ['sea_container_loot', 'safe_large', 'quarantine_safe', 'red_safe'].includes(c.archetypeId))
                .sort((a, b) => minBotDist(b) - minBotDist(a))[0];
            if (!longC) return { error: 'no long search container found' };
            g.teleport(longC.position[0], longC.position[1] + 0.25, longC.position[2] + 1.6);
            g.stepTicks(3);
            const evs = g.startSearch(longC.sourceId);
            g.stepTicks(3);
            const started = evs.some(e => e.type === 'searchStarted');
            const noise = evs.some(e => e.type === 'searchNoise');
            const task = st.searchTask ? { ...st.searchTask } : null;
            const hudVisible = getComputedStyle(document.querySelector('[data-testid="search-progress"]')).display !== 'none';
            // 推进 1 秒确认计时递减
            g.stepTicks(60);
            const remainAfter = st.searchTask ? st.searchTask.remainingSec : -1;
            // 取消搜索验证中断事件
            const cancelEvs = g.cancelSearch();
            const cancelled = cancelEvs.some(e => e.type === 'searchCancelled') && st.searchTask === null;
            // 重新发起并把剩余时间压到 0.05s，走真实计时器触发 searchFinished -> 自动弹窗
            const finEvs = g.startSearch(longC.sourceId);
            st.searchTask.remainingSec = 0.05;
            g.stepTicks(6);
            const finished = finEvs.some(e => e.type === 'searchStarted') && longC.searchDone === true;
            const modalOpen = document.querySelector('[data-testid="loot-modal"]') !== null;
            g.closeModal();
            return { started, noise, task, hudVisible, remainAfter, cancelled, finished, modalOpen, archetype: longC.archetypeId };
        }""")
        print("long search check:", json.dumps(search_check), flush=True)
        assert search_check["started"] and search_check["noise"] and search_check["task"] is not None
        assert search_check["hudVisible"] and search_check["remainAfter"] < search_check["task"]["remainingSec"]
        assert search_check["cancelled"] and search_check["finished"] and search_check["modalOpen"]

        # 上锁容器：无钥匙被拒 + 持有钥匙可搜
        lock_check = page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            const st = g.getState();
            const p = st.player.position;
            const c = st.containers.filter(x => !x.corpseOfId && !x.searchDone)
                .sort((a, b) => Math.hypot(a.position[0]-p[0], a.position[2]-p[2]) - Math.hypot(b.position[0]-p[0], b.position[2]-p[2]))[0];
            if (!c) return { denied: false, allowed: false };
            c.lockedByKeyId = 'key_old_auth';
            g.teleport(c.position[0], c.position[1] + 0.25, c.position[2] + 1.6);
            g.stepTicks(3);
            const deny = g.startSearch(c.sourceId);
            const denied = deny.some(e => e.type === 'notice' && e.text.includes('锁死')) && st.searchTask === null;
            st.player.loadout.pockets.items.push({ uid: 'test-old-auth', itemId: 'key_old_auth', x: 0, y: 0, rotated: false, count: 1 });
            const allow = g.startSearch(c.sourceId);
            const allowed = allow.some(e => e.type === 'searchStarted' || e.type === 'searchFinished') || (st.searchTask !== null);
            g.cancelSearch();
            g.closeModal();
            st.player.loadout.pockets.items = st.player.loadout.pockets.items.filter(i => i.uid !== 'test-old-auth');
            delete c.lockedByKeyId;
            return { denied, allowed };
        }""")
        print("locked container check:", json.dumps(lock_check), flush=True)
        assert lock_check["denied"] and lock_check["allowed"]

        # 门禁测试
        page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            g.teleport(-6, 0.05, -35.5);
            g.lookAt(-6, 1.3, -37.5);
            g.stepTicks(5);
            g.command({ type: 'unlockDoor', doorId: 'door_customs_red' });
            g.stepTicks(30);
        }""")
        door_unlocked = page.evaluate("window.__GRAY_ZONE__.getState().doors.find(d => d.id === 'door_customs_red').unlocked")
        assert door_unlocked

        # 进入红卡房搜保险箱截图（室内视角）
        page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            g.teleport(-6, 0.05, -39.5);
            g.lookAt(-10, 1.0, -45);
            g.stepTicks(5);
        }""")
        page.wait_for_timeout(300)
        snap(page, f"{SHOTS}/05-red-room.png")

        # 恢复 AI 原始位置与感知，执行真实战斗验证
        page.evaluate("""() => {
            const st = window.__GRAY_ZONE__.getState();
            const backup = window.__E2E_BOT_BACKUP__ || [];
            st.bots.forEach((b, i) => {
                if (backup[i]) b.position = [...backup[i]];
                if (b.ai) { b.ai.mode = 'patrol'; b.ai.targetId = null; b.ai.thinkTimer = 0; }
            });
        }""")

        # 战斗：瞄准活着的 bot 直到击杀
        kill_result = page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            const alive = g.getState().bots.filter(b => b.health.alive);
            // 找一个能找到 12 个方向中至少一个有干净射线的 AI 作为决斗对象
            let chosen = null;
            const findLosSpot = (b) => {
                for (let k = 0; k < 16; k++) {
                    const ang = (k / 16) * Math.PI * 2;
                    const r = 6.5;
                    const cx = b.position[0] + Math.sin(ang) * r;
                    const cz = b.position[2] + Math.cos(ang) * r;
                    const cy = b.position[1];
                    const from = [cx, cy + 1.62, cz];
                    const to = [b.position[0], b.position[1] + 1.2, b.position[2]];
                    if (g.lineOfSight(from, to)) return { x: cx, y: cy, z: cz };
                }
                return null;
            };
            let spot = null;
            for (const b of alive) {
                spot = findLosSpot(b);
                if (spot) { chosen = b; break; }
            }
            if (!chosen) return { error: 'no bot with los spot found' };
            g.teleport(spot.x, spot.y + 0.05, spot.z);
            g.lookAt(chosen.position[0], chosen.position[1] + 1.22, chosen.position[2]);
            g.stepTicks(3);
            for (let round = 0; round < 40; round++) {
                const st = g.getState();
                const b = st.bots.find(x => x.id === chosen.id);
                if (!b.health.alive || st.status !== 'active') break;
                // 若目标跑进了掩体，重新找一个无遮挡射位并短距离逼近（不切防卡）
                const feet = st.player.position;
                const eye = [feet[0], feet[1] + 1.62, feet[2]];
                const chest = [b.position[0], b.position[1] + 1.22, b.position[2]];
                if (!g.lineOfSight(eye, chest) || Math.hypot(b.position[0]-eye[0], b.position[2]-eye[2]) > 14) {
                    const ns = findLosSpot(b);
                    if (ns) { g.teleport(ns.x, ns.y + 0.05, ns.z); g.stepTicks(2); }
                }
                const b2 = st.bots.find(x => x.id === chosen.id);
                g.lookAt(b2.position[0], b2.position[1] + 1.22, b2.position[2]);
                g.trigger(true, true);
                g.stepTicks(8);
                g.trigger(false, false);
                g.stepTicks(4);
                const w = st.player.loadout.primary || st.player.loadout.secondary;
                if (w && w.ammoLoaded === 0) {
                    g.command({ type: 'reload' });
                    g.stepTicks(170);
                }
            }
            g.stepTicks(3);
            const b = g.getState().bots.find(x => x.id === chosen.id);
            const st2 = g.getState();
            return { botId: chosen.id, killed: !b.health.alive, kills: st2.stats.kills, playerAlive: st2.player.health.alive, corpses: st2.containers.filter(c => c.corpseOfId === chosen.id).map(c => ({sourceId: c.sourceId, pos: c.position})) };
        }""")
        print("kill result:", json.dumps(kill_result), flush=True)
        assert kill_result["killed"] and kill_result["kills"] >= 1, f"玩家击杀未达成: {kill_result}"

        # 搜玩家亲手击杀的 AI 遗体
        corpse = kill_result["corpses"][0]
        corpse_loot = page.evaluate("""(c) => {
            const g = window.__GRAY_ZONE__;
            g.teleport(c.pos[0], c.pos[1] + 0.25, c.pos[2] + 1.3);
            g.stepTicks(2);
            g.lookAt(c.pos[0], c.pos[1] + 0.15, c.pos[2]);
            g.stepTicks(5);
            return g.openNearestLoot(c.sourceId);
        }""", corpse)
        assert corpse_loot, f"未能打开遗体容器: {corpse}"
        page.wait_for_timeout(200)
        snap(page, f"{SHOTS}/07-corpse-loot.png")
        page.evaluate("window.__GRAY_ZONE__.takeAllInOpen()")
        page.keyboard.press("Escape")
        page.evaluate("window.__GRAY_ZONE__.closeModal()")

        # 电闸未拉前掩体未开放检查 + 拉闸后开放 + 撤离成功
        ext_result = page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            const beforeSwitch = g.listExtractions().find(z => z.id === 'ex_bunker').active;
            const st = g.getState();
            const sw = st.switches[0];
            g.teleport(sw.position[0], 0.05, sw.position[2] + 1.6);
            g.lookAt(sw.position[0], sw.position[1], sw.position[2]);
            g.stepTicks(5);
            g.command({ type: 'activateSwitch', switchId: sw.id });
            const afterSwitch = g.listExtractions().find(z => z.id === 'ex_bunker').active;
            g.teleport(70, 0.05, -64);
            g.stepTicks(900);
            return { beforeSwitch, afterSwitch, status: g.getState().status, success: g.getState().result?.success, carried: g.getState().result?.carriedOut.length, lost: g.getState().result?.lost.length };
        }""")
        print("extract result:", json.dumps(ext_result), flush=True)
        assert ext_result["beforeSwitch"] is False, "掩体撤离点拉闸前不应开放"
        assert ext_result["afterSwitch"] is True and ext_result["status"] == "extracted"
        page.wait_for_timeout(300)
        snap(page, f"{SHOTS}/09-extract-summary.png")
        page.click('[data-testid="summary-next-btn"]')
        page.wait_for_timeout(280)
        snap(page, f"{SHOTS}/09b-extract-summary-full.png")
        page.click('[data-testid="return-hideout-btn"]')
        page.wait_for_timeout(500)

        # ── 第二局：测试超时 MIA / 死亡时安全箱保留语义 ──
        print("[10] second raid MIA secure retention...", flush=True)
        page.click('[data-testid="start-raid-btn"]')
        page.wait_for_function("window.__GRAY_ZONE__.getState() !== null && window.__GRAY_ZONE__.getState().status === 'active'")
        mia = page.evaluate("""() => {
            const g = window.__GRAY_ZONE__;
            const st = g.getState();
            // 往背包塞一件贵重品（模拟新搜刮的战利品），触发超时 MIA
            st.player.loadout.pockets.items.push({ uid: 'test-vodka', itemId: 'prov_vodka', x: 0, y: 0, rotated: false, count: 1 });
            st.elapsedSec = st.durationSec - 0.1;
            g.stepTicks(20);
            const r = st.result;
            return { status: st.status, success: r?.success, carried: r?.carriedOut, lostHasVodka: r?.lost.some(id => id === 'prov_vodka') };
        }""")
        print("MIA result:", json.dumps({ "status": mia["status"], "success": mia["success"], "carriedCount": len(mia["carried"] or []), "lostHasVodka": mia["lostHasVodka"] }), flush=True)
        assert mia["status"] == "mia" and mia["success"] is False and mia["lostHasVodka"]
        assert "key_customs" in mia["carried"], "安全箱里的红卡应在 MIA 后保留在 carriedOut"

        page.wait_for_selector('[data-testid="summary-next-btn"]', timeout=5000)
        page.click('[data-testid="summary-next-btn"]')
        page.wait_for_selector('[data-testid="return-hideout-btn"]', timeout=5000)
        page.click('[data-testid="return-hideout-btn"]')
        page.wait_for_timeout(500)
        prof = page.evaluate("window.__GRAY_ZONE__.getProfile()")
        print("after MIA loadout primary:", prof["loadout"]["primary"], "secure items:", [i["itemId"] for i in prof["loadout"]["secure"]["items"]], flush=True)
        assert prof["loadout"]["primary"] is None
        assert any(i["itemId"] == "key_customs" for i in prof["loadout"]["secure"]["items"])

        # 一键战备恢复
        page.click('[data-testid="auto-kit-btn"]')
        page.wait_for_timeout(300)
        prof2 = page.evaluate("window.__GRAY_ZONE__.getProfile()")
        print("after auto-kit primary:", prof2["loadout"]["primary"] and prof2["loadout"]["primary"]["itemId"], flush=True)
        assert prof2["loadout"]["primary"] is not None, "一键战备未能重新配枪"

        print("\n=== CONSOLE ERRORS ===", len(console_errors))
        for e in console_errors[:20]:
            print("  ", e[:300])
        print("=== PAGE ERRORS ===", len(page_errors))
        for e in page_errors[:20]:
            print("  ", e[:400])
        print("=== REQUEST FAILURES ===", len(request_failures))
        for e in request_failures[:15]:
            print("  ", e)

        browser.close()

    if page_errors or console_errors or request_failures:
        sys.exit(2)


if __name__ == "__main__":
    main()
