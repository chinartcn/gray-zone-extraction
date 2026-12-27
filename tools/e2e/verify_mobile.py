"""移动端触屏端到端验证：竖屏拦截引导、横屏游玩、精简按钮合并与暂停保护。"""
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = os.environ.get("E2E_BASE_URL", "http://localhost:4173/")
SHOTS = os.environ.get("E2E_SHOTS_DIR", str(Path(__file__).resolve().parents[2] / "docs" / "screenshots"))
Path(SHOTS).mkdir(parents=True, exist_ok=True)

console_errors = []
page_errors = []
request_failures = []


def pointer(page, kind, selector, x_frac, y_frac, pointer_id=7):
    page.evaluate("""({kind, sel, fx, fy, id}) => {
        const el = document.querySelector(sel);
        if (!el) throw new Error('missing element ' + sel);
        const r = el.getBoundingClientRect();
        el.dispatchEvent(new PointerEvent('pointer' + kind, {
            bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: true,
            clientX: r.left + r.width * fx, clientY: r.top + r.height * fy,
            buttons: kind === 'up' ? 0 : 1,
        }));
    }""", {"kind": kind, "sel": selector, "fx": x_frac, "fy": y_frac, "id": pointer_id})


def tap_touch(page, action, pointer_id=21):
    sel = f'[data-tc="{action}"]'
    pointer(page, "down", sel, 0.5, 0.5, pointer_id)
    pointer(page, "up", sel, 0.5, 0.5, pointer_id)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/usr/bin/chromium",
            headless=False,
            args=["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        ctx = browser.new_context(
            viewport={"width": 390, "height": 844},
            has_touch=True,
            is_mobile=True,
            device_scale_factor=2,
        )
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on("requestfailed", lambda r: request_failures.append(f"{r.url} {r.failure}"))

        print("[mobile 1] portrait overlay & landscape lock...", flush=True)
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_function("window.__GRAY_ZONE__ && window.__GRAY_ZONE__.ready", timeout=90000)
        page.wait_for_selector('[data-testid="landscape-overlay"]', state="visible", timeout=15000)
        page.screenshot(path=f"{SHOTS}/12-mobile-portrait-overlay.png")

        # 切到横屏后遮罩自动解除，藏身处可交互
        page.set_viewport_size({"width": 844, "height": 390})
        page.wait_for_selector('[data-testid="landscape-overlay"]', state="hidden", timeout=10000)
        assert page.locator('[data-testid="open-stash-btn"]').is_visible(), "横屏大厅底栏仓库入口未显示"
        assert page.locator('[data-testid="start-raid-btn"]').is_visible(), "横屏大厅开始行动按钮未显示"
        page.screenshot(path=f"{SHOTS}/10-mobile-hideout.png")

        # 底栏打开独立仓库：横屏下网格面板完整显示，再关闭
        page.tap('[data-testid="open-stash-btn"]')
        page.wait_for_selector('[data-testid="stash-panel"]', state="visible", timeout=5000)
        page.wait_for_timeout(200)
        page.screenshot(path=f"{SHOTS}/10b-mobile-stash.png")
        page.tap('[data-act="close-stash"]')
        page.wait_for_selector('[data-testid="stash-screen"]', state="hidden", timeout=5000)
        print("landscape lobby + stash overlay ok", flush=True)

        print("[mobile 2] start raid & simplified touch controls...", flush=True)
        page.tap('[data-testid="start-raid-btn"]')
        page.wait_for_function("window.__GRAY_ZONE__.getState() !== null && window.__GRAY_ZONE__.getState().status === 'active'", timeout=30000)
        page.wait_for_timeout(400)
        assert page.locator('[data-testid="touch-controls"]').is_visible(), "横屏下触屏控制层未显示"

        # 默认常驻触屏按钮不超过 8 个；旧 4 药/主副枪分键已移除
        visible_btns = page.locator('.tc-btn:visible').count()
        print(f"visible touch buttons = {visible_btns}", flush=True)
        assert visible_btns <= 8, f"触屏常驻按钮仍过多: {visible_btns}"
        for removed in ("med4", "med5", "med6", "med7", "primary", "secondary"):
            assert page.locator(f'[data-tc="{removed}"]').count() == 0, f"旧按钮未合并移除: {removed}"
        assert page.locator('[data-tc="med"]').is_visible(), "智能治疗键缺失"
        assert not page.locator('[data-tc="reload"]').is_visible(), "换弹默认应收进更多抽屉"
        assert not page.locator('[data-tc="crouch"]').is_visible(), "蹲伏默认应收进更多抽屉"

        # 出生保护生效：开局状态带保护截止时间
        protect = page.evaluate("window.__GRAY_ZONE__.getState().spawnProtectionUntilSec")
        assert protect and protect > 0, "缺少出生保护"

        # 虚拟摇杆常规移动
        before_pos = page.evaluate("window.__GRAY_ZONE__.getState().player.position")
        pointer(page, "down", '[data-tc="stick"]', 0.5, 0.5, 5)
        pointer(page, "move", '[data-tc="stick"]', 0.5, 0.2, 5)
        page.evaluate("window.__GRAY_ZONE__.stepTicks(30)")
        after_pos = page.evaluate("window.__GRAY_ZONE__.getState().player.position")
        moved = ((after_pos[0] - before_pos[0]) ** 2 + (after_pos[2] - before_pos[2]) ** 2) ** 0.5
        print(f"stick moved {moved:.2f}m", flush=True)
        assert moved > 0.3, f"虚拟摇杆未驱动移动: {moved}"

        # 摇杆推满自动冲刺（无需独立冲刺键）
        pointer(page, "move", '[data-tc="stick"]', 0.5, 0.0, 5)
        page.evaluate("window.__GRAY_ZONE__.stepTicks(12)")
        sprinting = page.evaluate("window.__GRAY_ZONE__.getState().player.sprintIntent")
        pointer(page, "up", '[data-tc="stick"]', 0.5, 0.5, 5)
        page.evaluate("window.__GRAY_ZONE__.stepTicks(5)")
        print(f"stick edge auto-sprint = {sprinting}", flush=True)
        assert sprinting, "摇杆推满未触发自动冲刺"

        # 右侧滑动视角 -> yaw 变化
        yaw_before = page.evaluate("window.__GRAY_ZONE__.getState().player.yaw")
        pointer(page, "down", '[data-tc="look"]', 0.5, 0.5, 9)
        pointer(page, "move", '[data-tc="look"]', 0.8, 0.42, 9)
        page.evaluate("window.__GRAY_ZONE__.stepTicks(3)")
        yaw_after = page.evaluate("window.__GRAY_ZONE__.getState().player.yaw")
        pointer(page, "up", '[data-tc="look"]', 0.8, 0.42, 9)
        assert abs(yaw_after - yaw_before) > 0.05, "触屏滑动未驱动视角"

        # 开镜改为点按切换：按一下保持 ADS，再按一下关闭
        tap_touch(page, "ads", 31)
        page.evaluate("window.__GRAY_ZONE__.stepTicks(5)")
        ads_on = page.evaluate("window.__GRAY_ZONE__.getState().player.ads")
        tap_touch(page, "ads", 32)
        page.evaluate("window.__GRAY_ZONE__.stepTicks(5)")
        ads_off = page.evaluate("window.__GRAY_ZONE__.getState().player.ads")
        print(f"ads toggle {ads_on} -> {ads_off}", flush=True)
        assert ads_on and not ads_off, "开镜点按切换未生效"

        # 触屏开火按钮 -> 弹药消耗
        ammo_before = page.evaluate("""() => {
            const st = window.__GRAY_ZONE__.getState();
            const w = st.player.loadout[st.player.activeSlot];
            return w ? w.ammoLoaded : 0;
        }""")
        pointer(page, "down", '[data-tc="fire"]', 0.5, 0.5, 11)
        page.evaluate("window.__GRAY_ZONE__.stepTicks(12)")
        pointer(page, "up", '[data-tc="fire"]', 0.5, 0.5, 11)
        ammo_after = page.evaluate("""() => {
            const st = window.__GRAY_ZONE__.getState();
            const w = st.player.loadout[st.player.activeSlot];
            return w ? w.ammoLoaded : 0;
        }""")
        print(f"touch fire ammo {ammo_before} -> {ammo_after}", flush=True)
        assert ammo_after < ammo_before, "触屏开火未消耗弹药"

        # 「更多操作」抽屉收纳：展开后换弹/蹲伏可用
        page.tap('[data-testid="touch-more-btn"]')
        assert page.locator('[data-tc="reload"]').is_visible(), "抽屉展开后换弹不可见"
        assert page.locator('[data-tc="crouch"]').is_visible(), "抽屉展开后蹲伏不可见"
        tap_touch(page, "crouch", 41)
        page.wait_for_timeout(100)
        assert "active" in (page.locator('[data-tc="crouch"]').get_attribute("class") or "")
        tap_touch(page, "crouch", 42)
        tap_touch(page, "reload", 43)
        page.evaluate("window.__GRAY_ZONE__.stepTicks(5)")
        page.tap('[data-testid="touch-more-btn"]')
        assert not page.locator('[data-tc="reload"]').is_visible(), "抽屉收起后换弹应隐藏"

        # 药品轮盘（借鉴 2D MedWheel）：点按不残留轮盘；长按呼出 -> 滑入选区 -> 松开关闭
        tap_touch(page, "med", 51)
        page.wait_for_timeout(80)
        assert not page.locator('[data-testid="med-wheel"]').is_visible(), "点按治疗不应弹出药品轮盘"
        pointer(page, "down", '[data-tc="med"]', 0.5, 0.5, 52)
        page.wait_for_timeout(320)
        assert page.locator('[data-testid="med-wheel"]').is_visible(), "长按治疗未呼出药品轮盘"
        item_count = page.locator('.med-wheel-item').count()
        assert item_count >= 1, "药品轮盘未展示可用药品"
        target_xy = page.evaluate("""() => {
            const el = document.querySelector('.med-wheel-item');
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }""")
        page.evaluate("""({x, y}) => {
            const btn = document.querySelector('[data-tc="med"]');
            btn.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 52, pointerType: 'touch', clientX: x, clientY: y, buttons: 1 }));
        }""", target_xy)
        page.wait_for_timeout(80)
        assert page.locator('.med-wheel-item.selected').count() == 1, "滑向药品扇区未高亮选中"
        page.evaluate("""({x, y}) => {
            const btn = document.querySelector('[data-tc="med"]');
            btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 52, pointerType: 'touch', clientX: x, clientY: y, buttons: 0 }));
        }""", target_xy)
        page.evaluate("window.__GRAY_ZONE__.stepTicks(5)")
        page.wait_for_timeout(80)
        assert not page.locator('[data-testid="med-wheel"]').is_visible(), "松开手指后药品轮盘未关闭"
        print(f"med wheel long-press ok (items={item_count})", flush=True)

        # 触屏背包按钮
        page.tap('[data-tc="inventory"]')
        page.wait_for_selector('[data-testid="inventory-modal"]', timeout=5000)
        assert not page.locator('[data-testid="touch-controls"]').is_visible(), "弹窗打开时触屏控制层应隐藏"
        page.tap('[data-act="close"]')
        page.wait_for_timeout(200)
        assert page.locator('[data-testid="touch-controls"]').is_visible()

        # 战局中途转回竖屏 -> 遮罩出现且对局 tick 冻结；转回横屏恢复
        tick_before = page.evaluate("window.__GRAY_ZONE__.getState().tick")
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_selector('[data-testid="landscape-overlay"]', state="visible", timeout=10000)
        page.wait_for_timeout(500)
        tick_after = page.evaluate("window.__GRAY_ZONE__.getState().tick")
        assert not page.locator('[data-testid="touch-controls"]').is_visible(), "竖屏遮罩期间触屏层应隐藏"
        print(f"portrait pause ticks {tick_before} -> {tick_after}", flush=True)
        assert tick_after - tick_before <= 2, f"竖屏期间对局未暂停: {tick_before} -> {tick_after}"
        page.set_viewport_size({"width": 844, "height": 390})
        page.wait_for_selector('[data-testid="landscape-overlay"]', state="hidden", timeout=10000)
        page.wait_for_timeout(300)
        assert page.locator('[data-testid="touch-controls"]').is_visible(), "恢复横屏后触屏控制层未恢复"
        assert page.locator('[data-testid="hud"]').is_visible(), "横屏下 HUD 消失"
        page.screenshot(path=f"{SHOTS}/11-mobile-landscape-raid.png")
        print("landscape layout ok", flush=True)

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
