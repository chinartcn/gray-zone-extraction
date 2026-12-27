/**
 * 网格放置的纯几何计算。
 *
 * 原先这两个函数埋在 dragStore 里（675 行的拖拽状态机），既有库存读写又有
 * 纯算术。抽出来的是不碰 inventory 的部分：给定网格与物品尺寸，算出能放
 * 的位置。
 */

/** 一个格子占用状态；`null` 表示空格 */
export type GridCellLike = { itemId: string; quantity: number; isOrigin: boolean } | null;

/** 旋转 0/1 为正向，2/3 为旋转 90° */
export function sizeFor(
  size: { width: number; height: number },
  rotation: number,
): { w: number; h: number } {
  const rotated = rotation % 2 === 1;
  return {
    w: rotated ? size.height : size.width,
    h: rotated ? size.width : size.height,
  };
}

/** 候选落点，按「不旋转优先、从上到下、从左到右」的顺序 */
export type Placement = { x: number; y: number; rotated: boolean };

/**
 * 找可放位置，但忽略「自己」当前占用的格子。
 *
 * 用于同容器拖拽：拖自己的时候，原位置应被视为空的，否则稍微挪一下就
 * 会判定为放不下。`selfX/selfY/selfW/selfH` 是物品当前占用区域（旋转后
 * 尺寸），落在该矩形内的格子即使是占用状态也当作空格。
 *
 * 网格为空或尺寸为 0 时返回空数组。
 */
export function findPlacementsIgnoringSelf(
  grid: GridCellLike[][],
  baseSize: { width: number; height: number },
  selfX: number,
  selfY: number,
  selfW: number,
  selfH: number,
): Placement[] {
  if (!grid || grid.length === 0) return [];
  const cols = grid[0]?.length ?? 0;
  const rows = grid.length;
  if (cols === 0 || rows === 0) return [];

  // 自身占用的格子集合
  const selfCells = new Set<string>();
  for (let dy = 0; dy < selfH; dy++) {
    for (let dx = 0; dx < selfW; dx++) {
      selfCells.add((selfX + dx) + ',' + (selfY + dy));
    }
  }

  const placements: Placement[] = [];

  const rotations: { w: number; h: number; rotated: boolean }[] = [
    { w: baseSize.width, h: baseSize.height, rotated: false },
  ];
  // 正方形物品旋转后没有区别，不重复枚举
  if (baseSize.width !== baseSize.height) {
    rotations.push({ w: baseSize.height, h: baseSize.width, rotated: true });
  }

  for (const { w, h, rotated } of rotations) {
    for (let y = 0; y + h <= rows; y++) {
      for (let x = 0; x + w <= cols; x++) {
        let ok = true;
        for (let dy = 0; dy < h && ok; dy++) {
          for (let dx = 0; dx < w && ok; dx++) {
            const cx = x + dx;
            const cy = y + dy;
            if (selfCells.has(cx + ',' + cy)) continue;
            // 只要不是严格的 null 就当作被占用：越界/短行产生的 undefined
            // 也一并视为占位，与抽出来之前的行为一致。
            if (grid[cy]?.[cx] !== null) { ok = false; break; }
          }
        }
        if (ok) placements.push({ x, y, rotated });
      }
    }
  }

  return placements;
}

/**
 * 在候选落点里挑离 `(rawX, rawY)` 最近的一个（曼哈顿距离）。
 *
 * 超过 `maxDist` 则不算吸附，返回 null，由调用方按原样显示为非法落点。
 */
export function nearestPlacement<T extends { x: number; y: number }>(
  placements: T[],
  rawX: number,
  rawY: number,
  maxDist = 3,
): T | null {
  if (placements.length === 0) return null;
  let best = placements[0]!;
  let bestDist = Math.abs(best.x - rawX) + Math.abs(best.y - rawY);
  for (const pl of placements) {
    const d = Math.abs(pl.x - rawX) + Math.abs(pl.y - rawY);
    if (d < bestDist) {
      bestDist = d;
      best = pl;
    }
  }
  return bestDist <= maxDist ? best : null;
}
