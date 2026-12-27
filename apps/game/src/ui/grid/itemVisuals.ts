// 由 2D 版 items.json 与实物图标库映射生成；品质色遵循 2D 版 DELTA_TIERS 规则（武器为白 1 级）
import type { DeltaTier } from './itemMeta'

export interface ItemVisualInfo {
  /** 相对于 index.html 的静态资源路径（兼容 GitHub Pages 子路径）；null 时用品质色符号 */
  image: string | null
  tier: DeltaTier
  shortName: string
}

export const ITEM_VISUALS: Record<string, ItemVisualInfo> = {
  "wpn_m4a1": {
    "image": "./assets/item-icons/18010000001.webp",
    "tier": 1,
    "shortName": "M4A"
  },
  "wpn_ak74": {
    "image": "./assets/item-icons/18010000006.webp",
    "tier": 1,
    "shortName": "AKM"
  },
  "wpn_mp5": {
    "image": "./assets/item-icons/18020000001.webp",
    "tier": 1,
    "shortName": "MP5"
  },
  "wpn_mosin": {
    "image": "./assets/item-icons/18060000007.webp",
    "tier": 1,
    "shortName": "SV-"
  },
  "wpn_g17": {
    "image": "./assets/item-icons/18070000010.webp",
    "tier": 1,
    "shortName": "G17"
  },
  "ammo_9_fmj": {
    "image": "./assets/item-icons/9x19mm.webp",
    "tier": 2,
    "shortName": "9x19mm P"
  },
  "ammo_9_ap": {
    "image": "./assets/item-icons/9x19mm.webp",
    "tier": 4,
    "shortName": "9x19mm P"
  },
  "ammo_545_ps": {
    "image": "./assets/item-icons/5.45x39mm.webp",
    "tier": 3,
    "shortName": "5.45x39m"
  },
  "ammo_545_bp": {
    "image": "./assets/item-icons/5.45x39mm.webp",
    "tier": 5,
    "shortName": "5.45x39m"
  },
  "ammo_556_fmj": {
    "image": "./assets/item-icons/5.56x45mm.webp",
    "tier": 3,
    "shortName": "5.56x45m"
  },
  "ammo_556_a1": {
    "image": "./assets/item-icons/5.56x45mm.webp",
    "tier": 4,
    "shortName": "5.56x45m"
  },
  "ammo_762_lps": {
    "image": "./assets/item-icons/7.62x54R.webp",
    "tier": 4,
    "shortName": "7.62x54R"
  },
  "ammo_762_snb": {
    "image": "./assets/item-icons/7.62x54R.webp",
    "tier": 5,
    "shortName": "7.62x54R"
  },
  "armor_paca": {
    "image": "./assets/item-icons/11050003002.webp",
    "tier": 3,
    "shortName": "Hvk"
  },
  "armor_6b23": {
    "image": "./assets/item-icons/11050004003.webp",
    "tier": 4,
    "shortName": "DT-"
  },
  "armor_zhuk": {
    "image": "./assets/item-icons/11050006004.webp",
    "tier": 6,
    "shortName": "犀牛重"
  },
  "helmet_ssh68": {
    "image": "./assets/item-icons/11010001001.webp",
    "tier": 1,
    "shortName": "老式钢"
  },
  "helmet_fast": {
    "image": "./assets/item-icons/11010004001.webp",
    "tier": 4,
    "shortName": "D6 "
  },
  "pack_sling": {
    "image": "./assets/item-icons/11080001001.webp",
    "tier": 1,
    "shortName": "斜挎包"
  },
  "pack_assault": {
    "image": "./assets/item-icons/11080003004.webp",
    "tier": 3,
    "shortName": "GA野"
  },
  "pack_field": {
    "image": "./assets/item-icons/11080005004.webp",
    "tier": 5,
    "shortName": "GT5"
  },
  "med_bandage": {
    "image": "./assets/item-icons/14040000002.webp",
    "tier": 1,
    "shortName": "弹力绷"
  },
  "med_ifak": {
    "image": "./assets/item-icons/14020000004.webp",
    "tier": 3,
    "shortName": "野战急"
  },
  "med_salewa": {
    "image": "./assets/item-icons/14020000006.webp",
    "tier": 5,
    "shortName": "战地医"
  },
  "med_cms": {
    "image": "./assets/item-icons/14030000003.webp",
    "tier": 4,
    "shortName": "DEK"
  },
  "med_pain": {
    "image": "./assets/item-icons/14050000003.webp",
    "tier": 4,
    "shortName": "DVE"
  },
  "val_usb": {
    "image": "./assets/item-icons/15070010001.webp",
    "tier": 3,
    "shortName": "U盘"
  },
  "val_chain": {
    "image": "./assets/item-icons/15080050092.webp",
    "tier": 5,
    "shortName": "卫队金"
  },
  "val_gold_watch": {
    "image": "./assets/item-icons/15080050042.webp",
    "tier": 6,
    "shortName": "名贵机"
  },
  "bar_tool": {
    "image": "./assets/item-icons/15020010001.webp",
    "tier": 1,
    "shortName": "精密工"
  },
  "bar_batt": {
    "image": "./assets/item-icons/15020010036.webp",
    "tier": 5,
    "shortName": "燃料电"
  },
  "bar_filter": {
    "image": "./assets/item-icons/15040010019.webp",
    "tier": 5,
    "shortName": "E型滤"
  },
  "prov_mre": {
    "image": "./assets/item-icons/15060080013.webp",
    "tier": 3,
    "shortName": "军用罐"
  },
  "prov_vodka": {
    "image": "./assets/item-icons/15060080015.webp",
    "tier": 6,
    "shortName": "奥莉薇"
  },
  "val_intel": {
    "image": "./assets/item-icons/15070050001.webp",
    "tier": 6,
    "shortName": "量子存"
  },
  "val_statue": {
    "image": "./assets/item-icons/15040050002.webp",
    "tier": 6,
    "shortName": "克劳迪"
  },
  "val_gpu": {
    "image": "./assets/item-icons/15030050001.webp",
    "tier": 6,
    "shortName": "显卡"
  },
  "val_bitcoin": {
    "image": "./assets/item-icons/15080050006.webp",
    "tier": 6,
    "shortName": "非洲之"
  },
  "key_customs": {
    "image": null,
    "tier": 5,
    "shortName": "设备领"
  },
  "key_old_auth": {
    "image": null,
    "tier": 6,
    "shortName": "东楼经"
  },
  "key_harbor": {
    "image": null,
    "tier": 3,
    "shortName": "雷达侧"
  },
  "bar_bearing": {
    "image": "./assets/item-icons/15020050006.webp",
    "tier": 5,
    "shortName": "钛合金"
  },
  "bar_copper": {
    "image": "./assets/item-icons/15040010023.webp",
    "tier": 5,
    "shortName": "移动电"
  },
  "bar_fuel": {
    "image": "./assets/item-icons/15020010028.webp",
    "tier": 3,
    "shortName": "燃油"
  },
  "tech_hdd": {
    "image": "./assets/item-icons/15080050090.webp",
    "tier": 5,
    "shortName": "高速固"
  },
  "tech_board": {
    "image": "./assets/item-icons/15030010013.webp",
    "tier": 2,
    "shortName": "印刷电"
  },
  "tech_radio": {
    "image": "./assets/item-icons/15030050004.webp",
    "tier": 6,
    "shortName": "军用电"
  },
  "bio_vial": {
    "image": "./assets/item-icons/14070000009.webp",
    "tier": 3,
    "shortName": "去甲肾"
  },
  "bio_culture": {
    "image": "./assets/item-icons/14060000003.webp",
    "tier": 6,
    "shortName": "高级头"
  },
  "core_ashcoast": {
    "image": "./assets/item-icons/15080050030.webp",
    "tier": 6,
    "shortName": "曼德尔"
  },
  "smug_goods": {
    "image": "./assets/item-icons/15030050019.webp",
    "tier": 5,
    "shortName": "军用炸"
  },
  "info_manifest": {
    "image": "./assets/item-icons/15070040002.webp",
    "tier": 3,
    "shortName": "资料："
  }
}
