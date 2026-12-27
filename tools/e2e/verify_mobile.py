"""移动端触屏端到端验证（Playwright has_touch + 竖屏/横屏切换）。"""
import json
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

        print("[mobile 1] open hideout...", flush=True)
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_function("window.__GRAY_ZONE__ && window.__GRAY_ZONE__.ready", timeout=90000)
        page.wait_for_selector('[data-testid="hideout"]', timeout=15000)
        page.wait_for_timeout(500)
        assert page.locator('.gz-tabs').is_visible(), "移动端藏身处分栏未显示"

        # 移动端点按分栏切换
        page.tap('[data-tab="trader"]')
        assert page.locator('.ho-main[data-mobile-tab="trader"]').count() == 1
        page.tap('[data-tab="gear"]')
        page.screenshot(path=f"{SHOTS}/10-mobile-hideout.png")
        print("mobile hideout tabs ok", flush=True)

        print("[mobile 2] start raid & touch controls...", flush=True)
        page.tap('[data-testid="start-raid-btn"]')
        page.wait_for_function("window.__GRAY_ZONE__.getState() !== null && window.__GRAY_ZONE__.getState().status === 'active'", timeout=30000)
        page.wait_for_timeout(400)
        assert page.locator('[data-testid="touch-controls"]').is_visible(), "触屏控制层未显示"

        # 虚拟摇杆：向上推 + 固定步推进 -> 玩家位移
        before_pos = page.evaluate("window.__GRAY_ZONE__.getState().player.position")
        pointer(page, "down", '[data-tc="stick"]', 0.5, 0.5)
        pointer(page, "move", '[data-tc="stick"]', 0.5, 0.12)
        page.evaluate("window.__GRAY_ZONE__.stepTicks(45)")
        after_pos = page.evaluate("window.__GRAY_ZONE__.getState().player.position")
        pointer(page, "up", '[data-tc="stick"]', 0.5, 0.5)
        moved = ((after_pos[0] - before_pos[0]) ** 2 + (after_pos[2] - before_pos[2]) ** 2) ** 0.5
        print(f"stick moved {moved:.2f}m", flush=True)
        assert moved > 0.3, f"虚拟摇杆未驱动移动: {moved}"

        # 右侧滑动视角 -> yaw 变化
        yaw_before = page.evaluate("window.__GRAY_ZONE__.getState().player.yaw")
        pointer(page, "down", '[data-tc="look"]', 0.5, 0.5, 9)
        pointer(page, "move", '[data-tc="look"]', 0.8, 0.42, 9)
        page.evaluate("window.__GRAY_ZONE__.stepTicks(3)")
        yaw_after = page.evaluate("window.__GRAY_ZONE__.getState().player.yaw")
        pointer(page, "up", '[data-tc="look"]', 0.8, 0.42, 9)
        print(f"look yaw {yaw_before:.3f} -> {yaw_after:.3f}", flush=True)
        assert abs(yaw_after - yaw_before) > 0.05, "触屏滑动未驱动视角"

        # 触屏背包按钮
        page.tap('[data-tc="inventory"]')
        page.wait_for_selector('[data-testid="inventory-modal"]', timeout=5000)
        assert not page.locator('[data-testid="touch-controls"]').is_visible(), "弹窗打开时触屏控制层应隐藏"
        page.tap('[data-act="close"]')
        page.wait_for_timeout(200)
        assert page.locator('[data-testid="touch-controls"]').is_visible()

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

        # 横屏切换：布局与触屏控件可用
        page.set_viewport_size({"width": 844, "height": 390})
        page.wait_for_timeout(400)
        assert page.locator('[data-testid="touch-controls"]').is_visible(), "横屏下触屏控制层消失"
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
