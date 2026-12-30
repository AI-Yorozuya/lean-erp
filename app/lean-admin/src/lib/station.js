import { Cog, CornerDownRight, Drill, Flame, Layers, Package, ScanSearch, Scissors, Sparkles, SprayCan, Truck, Wrench, Zap } from '@lucide/vue'

const ICONS = [
  [['雷射', '雷切'], Zap],
  [['折', '彎'], CornerDownRight],
  [['焊'], Flame],
  [['漆', '塗', '噴'], SprayCan],
  [['包裝', '裝箱'], Package],
  [['組'], Wrench],
  [['攻牙', '鑽', '孔'], Drill],
  [['裁', '剪', '切'], Scissors],
  [['磨', '拋', '洗'], Sparkles],
  [['檢', '品管'], ScanSearch],
  [['玻璃', '板'], Layers],
  [['委外', '外包', '出貨'], Truck],
]
export const stationIcon = (name) => ICONS.find(([words]) => words.some((w) => name.includes(w)))?.[1] ?? Cog
