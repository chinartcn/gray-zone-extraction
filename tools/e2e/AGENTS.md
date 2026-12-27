# tools/e2e · AGENTS.md

## 职责

`verify_browser.py`：真实 Chromium + WebGL 浏览器端到端验证（不依赖 Node mock 替代渲染或物理）。

覆盖两局闭环：
1. 藏身处仓库/商人购买/安全箱放入红卡/装备副武器 → 进入战局；
2. 固定步性能采样、腰射/开镜截图、AI 近景、全屏战术地图；
3. 开启容器（单件点击 + 全部拿取）、红卡门解锁、红卡房保险箱、瞄准 AI 击杀并搜刮遗体；
4. 电闸联动撤离点（拉闸前关闭、拉闸后开放）→ 撤离成功结算 → 仓库写入；
5. 第二局触发超时 MIA → 验证仅安全箱物品保留、`lost` 正确 → 回藏身处一键战备恢复；
6. 断言 `console.error`、`pageerror`、`requestfailed` 均为 0，并把截图写入 `docs/screenshots/`。

## 运行条件

- 先启动预览服务：`pnpm preview`（默认 `http://localhost:4173/`）。
- 本容器无 GPU，直接 headless Chromium 会因缺少 XCB display 失败；需用有头 Chromium 套 Xvfb + SwiftShader：

```bash
xvfb-run -a -s "-screen 0 1600x1000x24" python3 tools/e2e/verify_browser.py
```

- 环境变量 `E2E_BASE_URL`（默认 `http://localhost:4173/`）、`E2E_SHOTS_DIR`（默认 `<repo>/docs/screenshots`）可覆盖默认路径。
- 依赖 Python `playwright` 包及系统 `/usr/bin/chromium`（如路径不同请修改脚本中的 `executable_path`）。
