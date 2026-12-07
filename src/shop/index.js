import './shop.css'
import { installUpgrades } from './upgrades.js'
import { installDaily } from './daily.js'
import { installFarm } from './farm.js'

// Hub shops and progression: the Upgrade stall's boosts, Daily Rewards and the FARM button.
// enabled(): whether FARM may teleport now (not in the dungeon, not while the Forge is open).
export function installShop({ farmEnabled } = {}) {
  installUpgrades()
  installDaily()
  installFarm({ enabled: farmEnabled })
}
