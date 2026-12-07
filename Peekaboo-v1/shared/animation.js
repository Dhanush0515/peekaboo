// Clip lengths are in seconds. Only the simulation determines gameplay timing.
export const duration = Object.freeze({
  Slide:.48, Vault: .72, Mantle: .94, Pickup: .40,
  Takeoff: .18, Airborne: .6, Land: .24, Punch: .33, Kick: .52,
  Block: .6, Dodge: .45, Hit: .27, Captured: .48, Jailed: 2,
  Rescued: .63, Retreat: .48, LockerEnter: .35, LockerExit: .36,
  Interact: .32, Fire: .24, Frozen: .5, Thaw: .3,
  GuardKick:.21, Windup: .85, Strike: .21, Recover: 1.24, Defeat: .64, Respawn: .55,
});

export function roleClips(variant) {
  if (variant === "warden")
    return ["Windup", "Strike", "GuardKick", "Recover", "Hit", "Defeat", "Respawn"];
  const shared = ["Takeoff", "Airborne", "Land", "Interact", "Vault", "Mantle", "Pickup", "Slide"];
  return variant === "pulse"
    ? [...shared, "Fire", "Frozen", "Thaw"]
    : [...shared, "Punch", "Kick", "Block", "Dodge", "Hit", "Captured",
       "Jailed", "Rescued", "Retreat", "LockerEnter", "LockerExit"];
}

export function cue(actor, clip, now) {
  actor.cue = [clip, now, (actor.cue?.[2] ?? 0) + 1];
}

