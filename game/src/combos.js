// BALLAST combos: 18 ways two cards played in one turn sing together.
//
// Sixteen ordered suit pairs (first card's suit, then second card's suit)
// plus two specials. A combo fires once per turn, the moment its second
// card lands, and the banner names it so the judge can read the depth.

const PAIR_EFFECTS = {
  'anchor>anchor': { name: 'KEEL LINE', text: 'level 2 tilt', apply: (s, me) => levelTilt(s, me, 2) },
  'anchor>sail': { name: 'HEAVE HO', text: 'draw 1', apply: (s, me) => drawCards(s, me, 1) },
  'anchor>lantern': { name: 'HARBOUR LIGHT', text: 'repair 2 Hull', apply: (s, me) => repair(s, me, 2) },
  'anchor>rope': { name: 'MOORING', text: 'rival +1 tilt', apply: (s, me) => pushTilt(s, other(me), 1) },
  'sail>anchor': { name: 'TAKING ON STONE', text: 'level 2 tilt', apply: (s, me) => levelTilt(s, me, 2) },
  'sail>sail': { name: 'FULL CANVAS', text: '+1 Rigging', apply: (s, me) => gainRigging(s, me, 1) },
  'sail>lantern': { name: 'SIGNAL RUN', text: '+2 Rigging', apply: (s, me) => gainRigging(s, me, 2) },
  'sail>rope': { name: 'RUNNING RIGGING', text: 'draw 1', apply: (s, me) => drawCards(s, me, 1) },
  'lantern>anchor': { name: 'ANCHOR WATCH', text: 'repair 2 Hull', apply: (s, me) => repair(s, me, 2) },
  'lantern>sail': { name: 'FAIR WIND SIGNAL', text: 'draw 1', apply: (s, me) => drawCards(s, me, 1) },
  'lantern>lantern': { name: 'TWIN BEACONS', text: 'repair 3 Hull', apply: (s, me) => repair(s, me, 3) },
  'lantern>rope': { name: 'FALSE LIGHT', text: 'rival +1 tilt', apply: (s, me) => pushTilt(s, other(me), 1) },
  'rope>anchor': { name: 'CHAIN AND STONE', text: 'rival +2 tilt', apply: (s, me) => pushTilt(s, other(me), 2) },
  'rope>sail': { name: 'CATAPULT ROPE', text: '+1 Rigging', apply: (s, me) => gainRigging(s, me, 1) },
  'rope>lantern': { name: 'LANTERN LASHING', text: 'repair 1, rival +1 tilt', apply: (s, me) => { repair(s, me, 1); pushTilt(s, other(me), 1); } },
  'rope>rope': { name: 'HARBOUR NET', text: 'rival +2 tilt', apply: (s, me) => pushTilt(s, other(me), 2) },
};

export const COMBOS = [];
for (const [pair, def] of Object.entries(PAIR_EFFECTS)) {
  const [first, second] = pair.split('>');
  COMBOS.push({ id: pair, kind: 'pair', first, second, name: def.name, text: def.text, apply: def.apply });
}
COMBOS.push({
  id: 'full-rig', kind: 'special', name: 'FULL RIG', text: 'draw 2',
  test: (played) => played.length >= 3,
  apply: (s, me) => drawCards(s, me, 2),
});
COMBOS.push({
  id: 'gilded-pair', kind: 'special', name: 'GILDED PAIR', text: '+1 Rigging, repair 1',
  test: (played) => played.filter((c) => c.gilded).length >= 2,
  apply: (s, me) => { gainRigging(s, me, 1); repair(s, me, 1); },
});

// The helpers below are wired to the engine's state shape; the engine
// imports this table and supplies the same helpers it uses for cards.
export function other(who) { return who === 'player' ? 'rival' : 'player'; }
export function levelTilt(state, who, amount) {
  const side = state[who];
  const dir = Math.sign(side.tilt);
  side.tilt -= dir * Math.min(amount, Math.abs(side.tilt));
}
export function pushTilt(state, who, amount) {
  const side = state[who];
  const dir = side.tilt === 0 ? 1 : Math.sign(side.tilt);
  side.tilt = clampTilt(side.tilt + dir * amount);
}
export function clampTilt(tilt) {
  return Math.max(-12, Math.min(12, tilt));
}
export function drawCards(state, who, count) {
  const side = state[who];
  for (let i = 0; i < count; i += 1) {
    if (side.hand.length >= 10) return; // full hands stay full; the deck keeps the card
    if (side.deck.length === 0) {
      side.deck = shuffle(state, side.discard);
      side.discard = [];
    }
    if (side.deck.length === 0) return;
    side.hand.push(side.deck.pop());
  }
}
export function gainRigging(state, who, amount) {
  state[who].rigging = Math.min(8, state[who].rigging + amount);
}
export function repair(state, who, amount) {
  const side = state[who];
  side.hull = Math.min(side.maxHull, side.hull + amount);
}
export function shuffle(state, cards) {
  const deck = [...cards];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(state.rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// Which combos fire when `card` lands after `played` (cards already played
// this turn, in order)? Returns combo objects not yet fired this turn.
export function combosTriggered(played, card, firedIds) {
  const fired = [];
  const sequence = [...played, card];
  if (played.length >= 1) {
    const pairId = `${played[played.length - 1].suit}>${card.suit}`;
    const pair = COMBOS.find((c) => c.id === pairId);
    if (pair && !firedIds.has(pair.id)) fired.push(pair);
  }
  for (const combo of COMBOS) {
    if (combo.kind === 'special' && !firedIds.has(combo.id) && combo.test(sequence)) {
      fired.push(combo);
    }
  }
  return fired;
}
