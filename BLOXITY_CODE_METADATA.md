---
canDie: true
hasScore: true
rewards: true
badges: true
notApplicable:
  gems: "The game sells nothing for Gems: every price is in Cash earned by playing."
  game-store: "No Gem products to declare."
  hub-games: "Not a platform hub."
  music-volume: "The game has no music yet."
---

# Boxity integration choices

- **Log in / Friends / Invite / Avatar buttons**: the game's own set shows only outside Boxity's page (its toolbar has them inside). The avatar editor lists free and owned items only: nothing is sold for Gems.
- **canDie**: knocked out in the Dungeon (HP reaches 0). A fall that resets the player is not a death.
- **Leaderboards**: Damage, Highest Stage, Guns Forged, Rebirths.
- **Rewarded ads**: revive in the Dungeon, and one extra Lucky Wheel spin.
- **Ad screens**: `gameplay` (banners off) and `panel` (any full-screen window). The Forge shows no on-screen ads (`hideScreen`).
- **Game Ribbons**: listed in `Gun-forge-backend/src/boxity/badges.ts`.
