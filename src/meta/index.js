import './meta.css'
import { installItems } from './items.js'
import { installPets, updatePets } from './pets.js'
import { installGear, setGearAvatar, updateGear } from './gear.js'
import { installIndex } from './indexbook.js'
import { installRebirth } from './rebirth.js'
import { installWheel } from './wheel.js'
import { installAdvent } from './advent.js'
import { installBackpack2 } from './backpack.js'
import { installQuests } from './quests.js'
import { installWorkshop } from './workshop.js'
import { grant } from './rewards.js'
import { set, state } from '../state.js'

// Progression systems on top of the hub, the dungeon and the forge (tunables at the end of
// config.js): Backpack (loadouts, armor, items, eggs, pets, auras, titles), Index, Rebirth +
// offline training, Lucky Wheel, Advent Calendar. Install after the Forge and the Shop: this
// Backpack replaces the Forge's.
export function installMeta(scene, { playerGroup, equip } = {}) {
  installItems()
  installPets(scene)
  installGear(scene, playerGroup)
  installIndex()
  installRebirth()
  installWheel()
  installAdvent(scene)
  installBackpack2({ equip })
  installQuests()
  installWorkshop()
  // Dev: __meta.grant({ kind: 'item', id: 'dmg', n: 3 }), __meta.set('level', 20)
  if (import.meta.env.DEV) window.__meta = { grant, set, state }
}

export function updateMeta(dt, t) {
  updatePets(dt, t)
  updateGear()
}

export { setGearAvatar }
