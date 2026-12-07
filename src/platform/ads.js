// Boxity ads: pause + mute during every ad break, tell the portal which screen is showing, and
// rewarded ads. Boxity runs the ads; nothing here draws one. Outside Boxity there are no breaks,
// canReward() is false and screens are ignored.
import { setSuppressed } from '../audio/core.js'
import { net, onServer, sendServer } from '../net.js'
import { call } from './safe.js'

// main.js stops updating the game while an ad covers it.
export const adBreak = { active: false }

export function installAds() {
  call((SDK) => {
    SDK.ads.onBreakStart(() => {
      adBreak.active = true
      setSuppressed(true)
    })
    SDK.ads.onBreakEnd(() => {
      adBreak.active = false
      setSuppressed(false)
    })
    // This game has no title menu or results screen: the world, and full-screen windows over it.
    SDK.ads.declareScreens({ gameplay: {}, panel: {} })
  })
}

// null = a screen with no on-screen ads (the Forge): any banners up are taken down.
let screen = ''
export function showScreen(next) {
  if (next === screen) return
  screen = next
  call((SDK) => (next ? SDK.ads.screen(next) : SDK.ads.hideScreen()))
}

export const canReward = () => call((SDK) => SDK.ads.isAvailable() === true, false)

// The server checks the ad's token before a reward counts (backend boxity/ads.ts).
let waiting = null
onServer('adRewardResult', (m) => waiting?.(m?.ok === true))

function verify(id, token) {
  return new Promise((resolve) => {
    const done = (ok) => {
      clearTimeout(timer)
      waiting = null
      resolve(ok)
    }
    const timer = setTimeout(() => done(false), 8000)
    waiting = done
    if (!sendServer('adReward', { id, token })) done(false)
  })
}

// Plays a rewarded ad for `id` ('spin' | 'revive'). Resolves true only when the reward is earned.
let playing = false
export async function watchAd(id, placement) {
  if (playing) return false
  playing = true
  try {
    const result = await call((SDK) => SDK.ads.showRewarded(placement), null)
    if (result?.status !== 'completed') return false
    // No server reachable: the portal's 'completed' is all there is.
    if (!net.connected) return true
    return await verify(id, result.rewardToken ?? '')
  } catch {
    return false
  } finally {
    playing = false
  }
}
