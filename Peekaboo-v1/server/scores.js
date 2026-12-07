const points = {
  survival: 300,
  rescue: 250,
  assist: 37.5,
  freeze: 25,
  capture: 150,
};
export function startScores(room) {
  room.matchTotals ??= { players: new Map(), hiders: 0, seekers: 0 };
  room.scores = { events: new Set(), players: new Map(), captured: new Set() };
  for (const p of room.players.values()) row(room, p);
}
function row(room, p) {
  const rows = room.scores.players;
  if (!rows.has(p.id))
    rows.set(p.id, {
      id: p.id,
      name: p.name,
      role: p.role,
      round: 0,
      events: {},
    });
  return rows.get(p.id);
}
export function award(room, p, kind, occurrence) {
  if (!room.scores) startScores(room);
  const key = [room.round, p.id, kind, occurrence].join("/");
  if (room.scores.events.has(key)) return;
  room.scores.events.add(key);
  const entry = row(room, p);
  entry.round += points[kind];
  entry.events[kind] = (entry.events[kind] ?? 0) + 1;
}
export function settleScores(room, active, winner) {
  if (!room.scores) startScores(room);
  if (room.scores.results) return room.scores.results;
  for (const p of active) award(room, p, "survival", 1);
  const sweep =
    winner === "Seekers" && room.scores.captured.size === room.original;
  const hiders = winner === "Hiders" ? 200 : 0,
    seekers = winner === "Seekers" ? 650 + (sweep ? 300 : 0) : 0;
  const totals = room.matchTotals;
  totals.hiders += hiders;
  totals.seekers += seekers;
  for (const r of room.scores.players.values()) {
    const total = (totals.players.get(r.id)?.total ?? 0) + r.round;
    totals.players.set(r.id, { id: r.id, name: r.name, total });
  }
  room.scores.results = {
    sweep,
    hiders,
    seekers,
    totalHiders: totals.hiders,
    totalSeekers: totals.seekers,
    players: [...totals.players.values()].map((p) => ({
      ...p,
      round: 0,
      events: {},
      ...room.scores.players.get(p.id),
    })),
  };
  return room.scores.results;
}
