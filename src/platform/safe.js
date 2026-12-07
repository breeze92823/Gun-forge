// One guard for every SDK call made in platform/: nothing here may throw (the SDK may be blocked,
// old, or missing a namespace). `fallback` is returned when there is no SDK or the call fails.
import { sdk } from '../bloxity.js'

export function call(fn, fallback = null) {
  try {
    const SDK = sdk()
    if (!SDK) return fallback
    return fn(SDK) ?? fallback
  } catch (err) {
    console.warn('[bloxity]', err?.message ?? err)
    return fallback
  }
}
