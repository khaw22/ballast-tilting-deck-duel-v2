// BALLAST campaign: 12 harbors in 3 acts, 6 tides, 4 rival captains.
//
// Each harbor names its captain and the tide that bends the duel there.
// Captains are planning personalities: the same planner scores every legal
// play, but each captain weighs damage, tilt safety and tempo differently,
// and the intent chip shows the headline of the plan it actually made.

export const TIDES = [
  { id: 'swell', name: 'Swell', text: 'Tilt thresholds bite 1 sooner: soak at 3, leak at 6.', soak: 3, leak: 6 },
  { id: 'glass-calm', name: 'Glass Calm', text: 'The first Ballast each turn costs 0 Rigging.', soak: 4, leak: 7, freeBallast: true },
  { id: 'crosswind', name: 'Crosswind', text: 'Sail cards weigh +1. The wind has opinions.', soak: 4, leak: 7, sailWeight: 1 },
  { id: 'spring-tide', name: 'Spring Tide', text: 'Broadsides deal +2. The sea is showing off.', soak: 4, leak: 7, broadsideBonus: 2 },
  { id: 'neap', name: 'Neap Tide', text: 'Leaks deal 1 extra Hull. Low water, high stakes.', soak: 4, leak: 7, leakBonus: 1 },
  { id: 'following-sea', name: 'Following Sea', text: 'Both captains draw to 6. Generous, briefly.', soak: 4, leak: 7, drawTo: 6 },
];

export const CAPTAINS = [
  {
    id: 'aggressor', name: 'Captain Rook', title: 'the Aggressor', portrait: '🦅', hull: 24,
    weights: { damage: 1.3, safety: 0.55, tempo: 0.8, push: 0.7 },
    banter: ['Strike first. Float later.', 'Your deck leans my way already.', 'Again! Harder!'],
    deck: ['rope-5', 'rope-6', 'sail-5', 'anchor-5', 'lantern-2', 'rope-2', 'sail-7', 'anchor-1', 'rope-10', 'sail-1', 'lantern-6', 'rope-1', 'anchor-4', 'sail-2', 'rope-9', 'lantern-5', 'lantern-3', 'anchor-2', 'rope-7', 'sail-6'],
  },
  {
    id: 'balancer', name: 'Captain Vale', title: 'the Balancer', portrait: '⚖️', hull: 25,
    weights: { damage: 0.9, safety: 1.5, tempo: 0.7, push: 1.2 },
    banter: ['Even keel, even temper.', 'I mirror your lean. Watch.', 'Balance is a weapon too.'],
    deck: ['anchor-4', 'anchor-8', 'lantern-3', 'rope-4', 'sail-3', 'anchor-1', 'lantern-6', 'rope-6', 'anchor-5', 'sail-2', 'lantern-9', 'rope-2', 'rope-7', 'sail-7', 'lantern-7', 'rope-8', 'anchor-11', 'sail-11', 'rope-10', 'rope-5'],
  },
  {
    id: 'hoarder', name: 'Captain Moth', title: 'the Hoarder', portrait: '🦋', hull: 26,
    weights: { damage: 1.3, safety: 0.9, tempo: 0.5, push: 0.6, broadside: 2.2 },
    banter: ['Not yet. Not yet...', 'I keep my thunder dry.', 'You will see it when it lands.'],
    deck: ['lantern-3', 'sail-3', 'anchor-4', 'rope-5', 'rope-10', 'lantern-6', 'anchor-8', 'rope-7', 'sail-2', 'lantern-7', 'sail-10', 'rope-4', 'sail-9', 'lantern-9', 'anchor-2', 'rope-6', 'sail-4', 'lantern-11', 'rope-9', 'anchor-5'],
  },
  {
    id: 'trickster', name: 'Captain Sly', title: 'the Trickster', portrait: '🎭', hull: 24,
    weights: { damage: 1.0, safety: 0.7, tempo: 1.2, push: 1.4 },
    banter: ['That light? Mine. That one too.', 'Follow the lanterns, dear.', 'Oops. Was that your lane?'],
    deck: ['lantern-2', 'lantern-5', 'rope-4', 'sail-3', 'lantern-6', 'rope-6', 'sail-7', 'lantern-7', 'anchor-4', 'rope-2', 'lantern-9', 'sail-2', 'rope-8', 'lantern-10', 'sail-5', 'anchor-1', 'rope-5', 'lantern-3', 'sail-11', 'rope-1'],
  },
];

export const HARBORS = [
  { n: 1, name: 'First Mooring', act: 1, captain: 'aggressor', tide: 'glass-calm', hullBonus: 0, x: 6, y: 62 },
  { n: 2, name: 'Gullmarket', act: 1, captain: 'trickster', tide: 'following-sea', hullBonus: 0, x: 14, y: 38 },
  { n: 3, name: 'Coral Steps', act: 1, captain: 'balancer', tide: 'crosswind', hullBonus: 1, x: 24, y: 58 },
  { n: 4, name: 'The Salt Gate', act: 1, captain: 'hoarder', tide: 'neap', hullBonus: 1, x: 33, y: 30 },
  { n: 5, name: 'Lantern Reach', act: 2, captain: 'trickster', tide: 'spring-tide', hullBonus: 0, x: 43, y: 52 },
  { n: 6, name: 'The Wreckline', act: 2, captain: 'aggressor', tide: 'swell', hullBonus: 1, x: 52, y: 26 },
  { n: 7, name: 'Ember Anchorage', act: 2, captain: 'balancer', tide: 'glass-calm', hullBonus: 2, x: 61, y: 48 },
  { n: 8, name: 'The Drowned Bell', act: 2, captain: 'hoarder', tide: 'crosswind', hullBonus: 2, x: 69, y: 22 },
  { n: 9, name: 'Widow’s Quay', act: 3, captain: 'aggressor', tide: 'glass-calm', hullBonus: 2, x: 77, y: 44 },
  { n: 10, name: 'The Long Shallows', act: 3, captain: 'trickster', tide: 'neap', hullBonus: 2, x: 84, y: 20 },
  { n: 11, name: 'Cathedral Reef', act: 3, captain: 'balancer', tide: 'swell', hullBonus: 3, x: 91, y: 40 },
  { n: 12, name: 'The First Harbor', act: 3, captain: 'hoarder', tide: 'spring-tide', hullBonus: 4, x: 97, y: 16, boss: true },
];

export function captainById(id) {
  return CAPTAINS.find((c) => c.id === id);
}
export function tideById(id) {
  return TIDES.find((t) => t.id === id);
}
export function harborByN(n) {
  return HARBORS.find((h) => h.n === n);
}
