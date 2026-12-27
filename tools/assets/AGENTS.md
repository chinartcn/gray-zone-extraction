# @gray-zone/assets · AGENTS.md

## 职责

离线资产构建工具包（仅构建期运行，不进入游戏运行时）：

1. `scripts/build-assets.mjs` 调用 `sculta-3d` 把 `models/*.sculta` 编译为 Y-up GLB；
2. 对需要物理碰撞的模型调用 `hullyeah-3d` 做 `weld` / `repair_non_manifold` / `decompose` 凸包分解，把纯数值顶点凸包输出到 `apps/game/public/assets/generated/data/colliders.json`；
3. 用 `@gltf-transform` 优化/校验 GLB 并统计面数、包围盒与 SHA-256；
4. 生成 `apps/game/public/assets/generated/assets-manifest.json` 与仓库根目录 `ASSETS.md`；
5. `scripts/fetch-cc0.mjs` 下载 Poly Haven CC0 1.0 PBR 贴图及许可快照到 `docs/licenses/`。

## 硬约束

- 许可分离：外部贴图只能来自 CC0 源（Poly Haven）并附 URL + 许可快照；Sculta / Hullyeah（GPL 工具链）产物在 `ASSETS.md` 单独记为 `built-with-GPL-toolchain`，绝不混入 CC0。
- GPL 隔离：`sculta-3d` 与 `hullyeah-3d` 只能出现在 `tools/assets` 的 `devDependencies` 与构建脚本中，禁止被 `packages/*` 或 `apps/game` 运行时 import。
- 坐标约定：`.sculta` 源为 Z-up、米制、右手系（`+Y` 为枪口方向）；Sculta 导出 GLB 时已完成一次 `(x, y, z)_src → (x, z, -y)_glb` 变换。导出产物直接供 three.js 以单位旋转使用。
- 所有产物（`models/*.sculta`、脚本、清单、许可文本）均为纯文本可追踪文件；生成的 GLB 与 JSON 写入 `apps/game/public/assets/generated/`。

## 常用命令

```bash
pnpm --filter @gray-zone/assets run build   # 重新生成 44 个 GLB、碰撞凸包、manifest 与 ASSETS.md
pnpm --filter @gray-zone/assets run test    # Vitest：校验产物完整性、凸包有效性、坐标约定与许可声明
```
