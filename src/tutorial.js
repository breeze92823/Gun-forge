import { HUB, TUTORIAL, TUTORIAL_DONE } from './config.js'
import { state } from './state.js'
import { STALL_SPOTS } from './hub/shops.js'
import { lanes } from './hub/training.js'

// The new-player tutorial: one dungeon run, then the Forge. Progress is `state.tutorial` (steps
// completed, saved on the server, never goes back: tutorialReached in state.js). This module only
// says what to show; the guide arrows (guide.js) and the hub objective appear ONLY while it runs.
//   0 gate    hub: "Enter the Dungeon!"   trail -> DUNGEON gate      (done: entering)
//   1 kill    dungeon: "Kill the Enemy!"  no arrow                   (done: first kill)
//   2 collect dungeon: "Collect the Ore!" trail + marker -> the ore  (done: picked up)
//   3 leave   dungeon: "Back to the Lobby!" trail + marker -> portal (done: left by the portal)
//   4 forge   hub: "Open the Forge!"      trail -> the forge         (done: Open pressed)
//   5 craft   forge: "Forge a Gun!"       ring on Auto, then Forge   (done: a gun forged)
//   6 equip   "Equip your Gun!"           ring on Equip / Backpack   (done: a forged gun equipped)
//   7 upgrade "Upgrade your Ore Bag!"     trail -> Upgrade stall     (done: Ore Bag level 1)
//   8 train   "Go Train!"                 trail -> first lane        (done: TUTORIAL.trainHits hits)
// coach.js rings the buttons, advances the late steps and celebrates "Tutorial Complete!".
export const STEP = Object.fromEntries(TUTORIAL.steps.map((s, i) => [s.id, i]))
export const tutorialActive = () => state.tutorial < TUTORIAL_DONE

const forgeSpot = { x: HUB.forge.x, y: 0, z: HUB.forge.z + 9, marker: false }

// ctx: { inDungeon, gate: {x,y,z}, ore: {x,y,z} | null, portal: {x,y,z} | null }
// -> { objective: text | null (hub only), target: guide target | null }
export function tutorialGuide(ctx) {
  if (!tutorialActive()) return { objective: null, target: null }
  const step = state.tutorial
  if (ctx.inDungeon) {
    if (step === STEP.collect && ctx.ore) return { objective: TUTORIAL.steps[step].text, target: { ...ctx.ore, height: 2.6 } }
    if (step === STEP.leave && ctx.portal) return { objective: TUTORIAL.steps[step].text, target: { ...ctx.portal, height: 4.2 } }
    return { objective: null, target: null }
  }
  // In the hub, any step before the Forge means "go (back) into the dungeon".
  if (step < STEP.forge) return { objective: TUTORIAL.steps[STEP.gate].text, target: { ...ctx.gate, height: 6.5, marker: false } }
  const text = TUTORIAL.steps[step].text
  if (step === STEP.forge || step === STEP.craft) return { objective: text, target: forgeSpot }
  if (step === STEP.upgrade && STALL_SPOTS.upgrade) return { objective: text, target: { ...STALL_SPOTS.upgrade, height: 4.6 } }
  if (step === STEP.train && lanes[0]) return { objective: text, target: { x: lanes[0].x, y: lanes[0].y, z: lanes[0].z1 - 2, height: 3.4 } }
  return { objective: text, target: null } // equip: the coach rings the buttons (coach.js)
}
