# 资产与工具链许可清单（自动生成）

> 由 `node tools/assets/scripts/build-assets.mjs` 自动生成，与 `apps/game/public/assets/generated/assets-manifest.json` 同步。
> 严格遵循「只准 CC0 资产进仓」与「CC0 资产 / built with GPL toolchain 分开记录」两条规则。

## 一、CC0-1.0 资产（外部来源，附 source URL + 许可快照）

| 资产 | 作者 | 类型 | Source URL | 许可快照 |
|---|---|---|---|---|
| concrete_floor_worn_001 | Dimitrios Savva, Rico Cilliers | PBR 贴图组（albedo / normal / roughness，1k JPG） | https://polyhaven.com/a/concrete_floor_worn_001 | `docs/licenses/CC0-1.0.txt` / `docs/licenses/polyhaven-license-snapshot.txt` |
| asphalt_02 | Rob Tuytel | PBR 贴图组（albedo / normal / roughness，1k JPG） | https://polyhaven.com/a/asphalt_02 | `docs/licenses/CC0-1.0.txt` / `docs/licenses/polyhaven-license-snapshot.txt` |
| concrete_wall_007 | Dario Barresi, Rico Cilliers, Charlotte Baglioni | PBR 贴图组（albedo / normal / roughness，1k JPG） | https://polyhaven.com/a/concrete_wall_007 | `docs/licenses/CC0-1.0.txt` / `docs/licenses/polyhaven-license-snapshot.txt` |
| blue_metal_plate | Rob Tuytel | PBR 贴图组（albedo / normal / roughness，1k JPG） | https://polyhaven.com/a/blue_metal_plate | `docs/licenses/CC0-1.0.txt` / `docs/licenses/polyhaven-license-snapshot.txt` |
| wood_planks_grey | Rob Tuytel | PBR 贴图组（albedo / normal / roughness，1k JPG） | https://polyhaven.com/a/wood_planks_grey | `docs/licenses/CC0-1.0.txt` / `docs/licenses/polyhaven-license-snapshot.txt` |

许可全文：[`docs/licenses/CC0-1.0.txt`](./docs/licenses/CC0-1.0.txt)（Creative Commons CC0 1.0 Universal Legal Code 全文）。

## 二、Built with GPL toolchain（自研文本源 + GPL 构建工具链产出 GLB）

- **License 说明**：`tools/assets/models/*.sculta` 为本项目原创文本建模源。Sculta (`sculta-3d@0.5.1`) 当前许可为 `GPL-3.0-or-later`（上游再许可 issue #362 未定）。我们仅将其作为**离线构建工具链**使用（类比 gcc/clang 编译自有源码产出二进制/模型），导出的 `.glb` 随游戏分发；Sculta / Hullyeah 的 WASM **不嵌入客户端运行时**，也不进入 `packages/*` 或 `apps/*` 的依赖。
- **Hullyeah**：`hullyeah-3d@0.4.0` 仅在 Node 构建期对网格做 `weld` / `repair_non_manifold` / `decompose` 凸包分解，输出 `UCX_*` 凸包顶点 JSON（纯数值坐标）供 Rapier 构建碰撞体，随后从视觉 GLB 中剥离。
- **坐标约定**：Sculta 源 Z-up（米）→ 导出 GLB 已完成一次 Z-up→Y-up（`y_glb = z_src`，`z_glb = -y_src`）→ three.js 直接以单位旋转加载。

### 模型清单（共 90 个）

| ModelKey | 源文件 (.sculta) | 面数 | 碰撞凸包数 | 体积 (m) | SHA-256 (前12位) |
|---|---|---:|---:|---|---|
| `weapon/m4a1` | `tools/assets/models/m4a1.sculta` | 1374 | 0 | 0.05 × 0.27 × 0.95 | `8fcb1d2783f7` |
| `weapon/ak74` | `tools/assets/models/ak74.sculta` | 400 | 0 | 0.05 × 0.25 × 0.91 | `3ad2d588edd5` |
| `weapon/mp5` | `tools/assets/models/mp5.sculta` | 872 | 0 | 0.05 × 0.27 × 0.66 | `0c64bf9eb0c1` |
| `weapon/mosin` | `tools/assets/models/mosin.sculta` | 728 | 0 | 0.11 × 0.21 × 1.15 | `183b760399c4` |
| `weapon/g17` | `tools/assets/models/g17.sculta` | 214 | 0 | 0.03 × 0.16 × 0.2 | `aeee4f8f8f61` |
| `loot/military_crate` | `tools/assets/models/military_crate.sculta` | 152 | 5 | 1.11 × 0.46 × 0.64 | `4889cc6df0f1` |
| `loot/wood_crate` | `tools/assets/models/wood_crate.sculta` | 108 | 4 | 0.88 × 0.86 × 0.88 | `7086235b0032` |
| `loot/weapon_box` | `tools/assets/models/weapon_box.sculta` | 200 | 4 | 1.25 × 0.27 × 0.44 | `460114d7d812` |
| `loot/duffel` | `tools/assets/models/duffel.sculta` | 296 | 4 | 0.72 × 0.42 × 0.35 | `3ff8bdbe778d` |
| `loot/safe` | `tools/assets/models/safe.sculta` | 328 | 6 | 0.75 × 0.95 × 0.69 | `16a018aba1c6` |
| `loot/med_box` | `tools/assets/models/med_box.sculta` | 284 | 4 | 0.5 × 0.34 × 0.37 | `2dc181b223bb` |
| `loot/body_bag` | `tools/assets/models/body_bag.sculta` | 180 | 3 | 0.95 × 0.27 × 0.38 | `e73e3bdb1b07` |
| `world/container` | `tools/assets/models/container.sculta` | 652 | 6 | 6.08 × 2.6 × 2.48 | `2f3158a6f3d9` |
| `world/jersey_barrier` | `tools/assets/models/jersey_barrier.sculta` | 64 | 3 | 2.4 × 0.86 × 0.64 | `4fcb10086c94` |
| `world/barrel` | `tools/assets/models/barrel.sculta` | 1944 | 3 | 0.61 × 0.89 × 0.61 | `8ff37ab00502` |
| `world/car_wreck` | `tools/assets/models/car_wreck.sculta` | 628 | 8 | 2.02 × 1.42 × 4.36 | `e49fba203cb9` |
| `world/sandbag_wall` | `tools/assets/models/sandbag_wall.sculta` | 502 | 1 | 2.32 × 0.76 × 0.32 | `f09bf78017ca` |
| `armor/paca` | `tools/assets/models/vest_soft.sculta` | 232 | 0 | 0.47 × 0.55 × 0.16 | `51a1cb0ee1d5` |
| `armor/6b23` | `tools/assets/models/vest_tac.sculta` | 244 | 0 | 0.4 × 0.57 × 0.22 | `eb9c4a58ae87` |
| `armor/zhuk` | `tools/assets/models/vest_zhuk.sculta` | 552 | 0 | 0.44 × 0.56 × 0.32 | `ae16ddfae8f2` |
| `helmet/ssh68` | `tools/assets/models/helmet_ssh68.sculta` | 894 | 0 | 0.29 × 0.14 × 0.29 | `6ce8ab8d8f51` |
| `helmet/fast` | `tools/assets/models/helmet_fast.sculta` | 482 | 0 | 0.27 × 0.13 × 0.3 | `f1fa5b29658e` |
| `backpack/sling` | `tools/assets/models/pack_sling.sculta` | 472 | 0 | 0.42 × 0.31 × 0.19 | `96f7d501a22e` |
| `backpack/assault` | `tools/assets/models/pack_assault.sculta` | 364 | 0 | 0.49 × 0.53 × 0.31 | `0b9022792ba0` |
| `backpack/field` | `tools/assets/models/pack_field.sculta` | 308 | 0 | 0.61 × 0.71 × 0.36 | `6102ddba2884` |
| `med/bandage` | `tools/assets/models/med_bandage.sculta` | 152 | 0 | 0.08 × 0.09 × 0.09 | `d2459c26f388` |
| `med/ifak` | `tools/assets/models/med_ifak.sculta` | 148 | 0 | 0.16 × 0.2 × 0.09 | `d416804a8dfb` |
| `med/salewa` | `tools/assets/models/med_salewa.sculta` | 148 | 0 | 0.22 × 0.26 × 0.1 | `6a41e8051b16` |
| `med/cms` | `tools/assets/models/med_cms.sculta` | 116 | 0 | 0.24 × 0.26 × 0.12 | `565b3a752da9` |
| `med/painkiller` | `tools/assets/models/med_pain.sculta` | 228 | 0 | 0.06 × 0.1 × 0.06 | `b5d4d7be93ee` |
| `valuable/usb` | `tools/assets/models/val_usb.sculta` | 56 | 0 | 0.06 × 0.01 × 0.06 | `93aa7797b8a3` |
| `valuable/chain` | `tools/assets/models/val_chain.sculta` | 652 | 0 | 0.1 × 0.12 × 0.01 | `94ab12038d68` |
| `valuable/watch` | `tools/assets/models/val_watch.sculta` | 664 | 0 | 0.08 × 0.09 × 0.02 | `69ebe07f59f3` |
| `valuable/tool` | `tools/assets/models/bar_tool.sculta` | 208 | 0 | 0.26 × 0.07 × 0.21 | `adfa9e5690c2` |
| `valuable/battery` | `tools/assets/models/bar_batt.sculta` | 144 | 0 | 0.09 × 0.14 × 0.16 | `b69ef39ec99c` |
| `valuable/filter` | `tools/assets/models/bar_filter.sculta` | 2264 | 0 | 0.23 × 0.13 × 0.23 | `ad179cc10089` |
| `valuable/mre` | `tools/assets/models/prov_mre.sculta` | 56 | 0 | 0.14 × 0.09 × 0.21 | `ed79c9af4a56` |
| `valuable/vodka` | `tools/assets/models/prov_vodka.sculta` | 304 | 0 | 0.08 × 0.29 × 0.08 | `21c0f78e307b` |
| `valuable/intel` | `tools/assets/models/val_intel.sculta` | 36 | 0 | 0.24 × 0.03 × 0.33 | `76adc20cd769` |
| `valuable/statue` | `tools/assets/models/val_statue.sculta` | 1516 | 0 | 0.16 × 0.28 × 0.16 | `c8e9a567f28b` |
| `valuable/gpu` | `tools/assets/models/val_gpu.sculta` | 264 | 0 | 0.26 × 0.12 × 0.05 | `60c011407768` |
| `valuable/bitcoin` | `tools/assets/models/val_bitcoin.sculta` | 1090 | 0 | 0.07 × 0.01 × 0.07 | `898f352a4a11` |
| `key/card` | `tools/assets/models/key_customs.sculta` | 68 | 0 | 0.09 × 0 × 0.05 | `a5eb01d85743` |
| `ammo/box` | `tools/assets/models/ammo_box.sculta` | 380 | 0 | 0.12 × 0.1 × 0.13 | `18425dd740e5` |
| `loot/safe_large` | `tools/assets/models/safe_large.sculta` | 480 | 7 | 0.97 × 1.15 × 0.81 | `f6d78bb73c7b` |
| `loot/safe_small` | `tools/assets/models/safe_small.sculta` | 364 | 6 | 0.53 × 0.44 × 0.51 | `717f4c31bcb5` |
| `loot/quarantine_safe` | `tools/assets/models/quarantine_safe.sculta` | 636 | 10 | 1.09 × 1.3 × 0.91 | `5bf1ca4593fe` |
| `loot/drawer_cabinet` | `tools/assets/models/drawer_cabinet.sculta` | 360 | 5 | 0.6 × 1.05 × 0.6 | `57ce8ccb0a63` |
| `loot/suitcase` | `tools/assets/models/suitcase.sculta` | 204 | 5 | 0.63 × 0.51 × 0.22 | `00de7b93255d` |
| `loot/lab_coat` | `tools/assets/models/lab_coat.sculta` | 614 | 7 | 0.62 × 1.67 × 0.43 | `ddd111e9af14` |
| `loot/hiking_pack` | `tools/assets/models/hiking_pack.sculta` | 356 | 7 | 0.62 × 0.93 × 0.4 | `c1cd66e09266` |
| `loot/med_kit` | `tools/assets/models/med_kit.sculta` | 244 | 5 | 0.51 × 0.39 × 0.32 | `9cb82ca12564` |
| `loot/pc_case` | `tools/assets/models/pc_case.sculta` | 484 | 9 | 0.27 × 0.48 × 0.52 | `482d95326085` |
| `loot/cash_register` | `tools/assets/models/cash_register.sculta` | 256 | 7 | 0.46 × 0.43 × 0.41 | `2c9c73749c3c` |
| `loot/plank_crate` | `tools/assets/models/plank_crate.sculta` | 344 | 6 | 0.84 × 0.64 × 0.85 | `bcb08068d9db` |
| `loot/sea_container_loot` | `tools/assets/models/sea_container_loot.sculta` | 708 | 6 | 6.13 × 2.59 × 2.5 | `a74acc72367b` |
| `loot/customs_lockbox` | `tools/assets/models/customs_lockbox.sculta` | 332 | 9 | 0.96 × 0.68 × 0.67 | `636925050d3c` |
| `loot/crane_control_box` | `tools/assets/models/crane_control_box.sculta` | 492 | 8 | 0.7 × 1.26 × 0.49 | `55e40c741618` |
| `loot/luggage_locker` | `tools/assets/models/luggage_locker.sculta` | 300 | 4 | 1.32 × 1.62 × 0.58 | `f97b81f86a38` |
| `loot/metro_locker` | `tools/assets/models/metro_locker.sculta` | 264 | 5 | 0.9 × 1.84 × 0.54 | `0f22b947df01` |
| `loot/signal_cabinet` | `tools/assets/models/signal_cabinet.sculta` | 376 | 6 | 0.94 × 1.5 × 0.63 | `d21adb3d10a9` |
| `loot/ticket_machine` | `tools/assets/models/ticket_machine.sculta` | 148 | 6 | 0.66 × 1.68 × 0.69 | `302c6caf36e6` |
| `loot/lead_shield_box` | `tools/assets/models/lead_shield_box.sculta` | 352 | 7 | 1.08 × 0.6 × 0.8 | `4dd2f59a6ced` |
| `loot/nuclear_canister` | `tools/assets/models/nuclear_canister.sculta` | 944 | 6 | 0.87 × 1.25 × 0.76 | `37f0ed72151e` |
| `loot/reactor_service_box` | `tools/assets/models/reactor_service_box.sculta` | 460 | 7 | 0.94 × 0.77 × 0.63 | `b53864660a87` |
| `loot/power_dist_cabinet` | `tools/assets/models/power_dist_cabinet.sculta` | 644 | 7 | 0.88 × 1.72 × 0.52 | `362833231948` |
| `loot/cryo_sample_cabinet` | `tools/assets/models/cryo_sample_cabinet.sculta` | 232 | 7 | 0.72 × 1.7 × 0.72 | `9a8512ea0f57` |
| `loot/cooler_box` | `tools/assets/models/cooler_box.sculta` | 232 | 5 | 0.9 × 0.48 × 0.54 | `76dcbbef3bff` |
| `loot/server_rack` | `tools/assets/models/server_rack.sculta` | 892 | 5 | 0.66 × 2.16 × 0.88 | `e2ad4cfcaa4c` |
| `loot/heavy_tool_cabinet` | `tools/assets/models/heavy_tool_cabinet.sculta` | 676 | 8 | 1.01 × 0.96 × 0.54 | `158df733c9ef` |
| `loot/machine_tool_box` | `tools/assets/models/machine_tool_box.sculta` | 216 | 6 | 1.2 × 0.67 × 0.66 | `7e7c98f5c714` |
| `loot/frozen_hiking_pack` | `tools/assets/models/frozen_hiking_pack.sculta` | 412 | 5 | 0.56 × 0.82 × 0.38 | `130e86f62510` |
| `loot/victim_belongings` | `tools/assets/models/victim_belongings.sculta` | 296 | 5 | 0.96 × 0.32 × 0.76 | `33dbee444669` |
| `loot/mona_armory_crate` | `tools/assets/models/mona_armory_crate.sculta` | 232 | 5 | 1.3 × 0.53 × 0.71 | `24ecb94c81cc` |
| `loot/ammo_locker` | `tools/assets/models/ammo_locker.sculta` | 200 | 6 | 0.84 × 1.44 × 0.53 | `7906391784e2` |
| `loot/oil_sample_can` | `tools/assets/models/oil_sample_can.sculta` | 428 | 5 | 0.92 × 0.55 × 0.55 | `28250f1a3884` |
| `loot/smuggler_stash` | `tools/assets/models/smuggler_stash.sculta` | 224 | 5 | 0.99 × 0.5 × 0.86 | `9ac8d908faed` |
| `key/old_auth` | `tools/assets/models/key_old_auth.sculta` | 48 | 0 | 0.09 × 0.01 × 0.05 | `7185ec8be837` |
| `key/harbor` | `tools/assets/models/key_harbor.sculta` | 192 | 0 | 0.16 × 0.01 × 0.05 | `d30b71f4e5e5` |
| `industrial/bearing` | `tools/assets/models/ind_bearing.sculta` | 640 | 0 | 0.15 × 0.03 × 0.15 | `79e398c1f23e` |
| `industrial/coil` | `tools/assets/models/ind_coil.sculta` | 296 | 0 | 0.19 × 0.14 × 0.19 | `4172a6f90b33` |
| `fuel/canister` | `tools/assets/models/item_fuel_can.sculta` | 200 | 0 | 0.3 × 0.49 × 0.19 | `d0065de8edee` |
| `tech/hdd` | `tools/assets/models/item_hdd.sculta` | 144 | 0 | 0.12 × 0.03 × 0.16 | `9e5d3e9418d9` |
| `tech/board` | `tools/assets/models/item_pcb.sculta` | 240 | 0 | 0.2 × 0.03 × 0.16 | `fbabb4453f63` |
| `tech/radio` | `tools/assets/models/item_radio.sculta` | 184 | 0 | 0.2 × 0.52 × 0.14 | `aab2e8094bd0` |
| `bio/vial` | `tools/assets/models/item_vial.sculta` | 196 | 0 | 0.05 × 0.14 × 0.05 | `3a9b2417e382` |
| `bio/culture` | `tools/assets/models/item_culture.sculta` | 540 | 0 | 0.26 × 0.12 × 0.26 | `3c1a87693196` |
| `valuable/ashcoast_core` | `tools/assets/models/item_ashcoast_core.sculta` | 228 | 0 | 0.3 × 0.38 × 0.3 | `a5048841682c` |
| `smug/box` | `tools/assets/models/item_smug_box.sculta` | 80 | 0 | 0.28 × 0.13 × 0.19 | `8a3294be7ddd` |
| `info/manifest` | `tools/assets/models/item_manifest.sculta` | 116 | 0 | 0.2 × 0.03 × 0.28 | `5bc2fcbfd6b5` |

## 三、音效

游戏内音效由客户端 Web Audio API 程序化实时合成（枪声、换弹、脚步、治疗、拾取、撤离警报），仓库内 0 音频二进制文件，无第三方音频授权风险。
