// BALLAST duel engine: pure, seeded, no DOM. The browser UI and the
// simulation proof both drive this same code, so what the sim measures is
// what the player plays.
//
// The tilt model: each captain has a tilt value. Playing a card adds its
// Weight to the lane it lands in (Port pushes tilt down, Starboard pushes
// it up); the deck leans toward the heavier side. At the soak threshold
// the low lane floods and closes for the turn and the draw shrinks; at the
// leak threshold the Hull takes water every turn until the deck levels.
// Broadsides only fire from the red zone (|tilt| at or past the leak
// line): power lives where the water is.

import { CARD_BY_ID, START_DECK } from './cards.js';
import { COMBOS, clampTilt, combosTriggered, drawCards, gainRigging, levelTilt, other, pushTilt, repair, shuffle } from './combos.js';
import { captainById, harborByN, tideById } from './harbors.js';

export const MAX_TURNS = 60;
export const BASE_DRAW = 5;

// Deterministic PRNG (mulberry32): same seed, same duel, every run.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function newSide(deckIds, hull) {
  return {
    deck: [...deckIds], hand: [], discard: [], lanes: { port: [], starboard: [] },
    hull, maxHull: hull, tilt: 0, rigging: 0, soaked: false,
    playedThisTurn: [], firedCombos: new Set(), ballastFreeUsed: false,
  };
}

export function newDuel({ seed = 1, harborN = 1, playerDeck = START_DECK, playerHull = 24 } = {}) {
  const harbor = harborByN(harborN);
  const captain = captainById(harbor.captain);
  const tide = tideById(harbor.tide);
  const state = {
    rng: makeRng(seed),
    harbor, captain, tide,
    turn: 0, active: 'player', over: false, winner: null,
    player: newSide(playerDeck, playerHull),
    rival: newSide(captain.deck, captain.hull + harbor.hullBonus),
    log: [], combosFired: 0, lastCombo: null, lastStrike: null, rivalPlan: null,
  };
  state.player.deck = shuffle(state, state.player.deck);
  state.rival.deck = shuffle(state, state.rival.deck);
  startTurn(state, 'player');
  state.rivalPlan = planTurn(state, 'rival');
  return state;
}

export function drawTarget(state) {
  return state.tide.drawTo ?? BASE_DRAW;
}

export function riggingForTurn(turn) {
  return Math.min(5, 3 + Math.floor(turn / 3));
}

function startTurn(state, who) {
  const side = state[who];
  state.turn += who === 'player' ? 1 : 0;
  side.rigging = riggingForTurn(state.turn);
  side.playedThisTurn = [];
  side.firedCombos = new Set();
  side.ballastFreeUsed = false;
  // Soak: the low lane floods and closes; the draw shrinks by one.
  side.soaked = Math.abs(side.tilt) >= state.tide.soak;
  const target = drawTarget(state) - (side.soaked ? 1 : 0);
  while (side.hand.length < target) {
    const before = side.hand.length;
    drawCards(state, who, 1);
    if (side.hand.length === before) break;
  }
  // Leak: past the red line the Hull takes water, worse the longer it lasts.
  if (Math.abs(side.tilt) >= state.tide.leak) {
    const leak = 1 + (state.tide.leakBonus ?? 0) + Math.floor(Math.max(0, state.turn - 20) / 10);
    side.hull -= leak;
    state.log.push(`${who} leaks ${leak} Hull at tilt ${side.tilt}.`);
  }
  // The storm closes in: past turn 30 both ships take escalating damage,
  // so no duel can circle forever behind repairs.
  if (state.turn > 30) {
    const storm = 1 + Math.floor((state.turn - 30) / 5);
    side.hull -= storm;
    state.log.push(`The storm takes ${storm} Hull from ${who}.`);
  }
  checkEnd(state);
}

function checkEnd(state) {
  if (state.over) return;
  if (state.rival.hull <= 0) { state.over = true; state.winner = 'player'; }
  else if (state.player.hull <= 0) { state.over = true; state.winner = 'rival'; }
  else if (state.turn > MAX_TURNS) {
    state.over = true;
    state.winner = state.player.hull >= state.rival.hull ? 'player' : 'rival';
  }
}

export function effectiveWeight(state, card) {
  return card.weight + (card.suit === 'sail' ? (state.tide.sailWeight ?? 0) : 0);
}

export function cardCost(state, who, card) {
  if (card.kind === 'ballast' && state.tide.freeBallast && !state[who].ballastFreeUsed) return 0;
  return card.cost;
}

export function inRedZone(state, who) {
  return Math.abs(state[who].tilt) >= state.tide.leak;
}

export function legalPlays(state, who) {
  const side = state[who];
  const plays = [];
  for (const cardId of side.hand) {
    const card = CARD_BY_ID.get(cardId);
    if (cardCost(state, who, card) > side.rigging) continue;
    if (card.kind === 'broadside' && !inRedZone(state, who)) continue;
    for (const lane of ['port', 'starboard']) {
      if (side.soaked && lane === lowLane(side)) continue;
      plays.push({ cardId, lane });
    }
  }
  return plays;
}

export function lowLane(side) {
  return side.tilt < 0 ? 'port' : 'starboard';
}

// Strike bookkeeping for the impact burst: total Hull damage this side
// dealt this turn, with the latest card that dealt it. The burst the
// player sees is this record, so the number on screen is the number
// the engine actually subtracted.
function recordStrike(state, who, card, dmg) {
  const prev = state.lastStrike && state.lastStrike.turn === state.turn && state.lastStrike.who === who
    ? state.lastStrike.amount : 0;
  state.lastStrike = { amount: prev + dmg, name: card.name, who, turn: state.turn };
}

export function playCard(state, who, cardId, lane) {
  const side = state[who];
  const foe = state[other(who)];
  const card = CARD_BY_ID.get(cardId);
  const cost = cardCost(state, who, card);
  if (cost > side.rigging) return false;
  if (card.kind === 'broadside' && !inRedZone(state, who)) return false;
  if (side.soaked && lane === lowLane(side)) return false;
  const idx = side.hand.indexOf(cardId);
  if (idx === -1) return false;

  side.hand.splice(idx, 1);
  side.rigging -= cost;
  if (card.kind === 'ballast' && state.tide.freeBallast) side.ballastFreeUsed = true;
  side.lanes[lane].push(cardId);

  // The deck tips toward the lane the card landed in.
  const w = effectiveWeight(state, card);
  side.tilt = clampTilt(side.tilt + (lane === 'port' ? -w : w));

  if (card.kind === 'strike') {
    foe.hull -= card.value;
    recordStrike(state, who, card, card.value);
  } else if (card.kind === 'broadside') {
    const dmg = card.value + (state.tide.broadsideBonus ?? 0);
    foe.hull -= dmg;
    recordStrike(state, who, card, dmg);
    pushTilt(state, other(who), 2);
  } else if (card.kind === 'ballast') {
    levelTilt(state, who, card.value);
  } else if (card.kind === 'rig') {
    if (card.suit === 'sail') drawCards(state, who, card.value);
    else if (card.suit === 'lantern') repair(state, who, card.value);
    else if (card.suit === 'rope') pushTilt(state, other(who), card.value);
    else gainRigging(state, who, card.value);
  }
  if (card.gilded) {
    if (card.suit === 'anchor') levelTilt(state, who, 1);
    else if (card.suit === 'sail') drawCards(state, who, 1);
    else if (card.suit === 'lantern') repair(state, who, 1);
    else pushTilt(state, other(who), 1);
  }

  const playedCards = side.playedThisTurn.map((id) => CARD_BY_ID.get(id));
  for (const combo of combosTriggered(playedCards, card, side.firedCombos)) {
    side.firedCombos.add(combo.id);
    combo.apply(state, who);
    state.combosFired += 1;
    state.lastCombo = { name: combo.name, text: combo.text, who };
    state.log.push(`${who} combo ${combo.name}: ${combo.text}.`);
  }
  side.playedThisTurn.push(cardId);
  checkEnd(state);
  return true;
}

export function endTurn(state, who) {
  const side = state[who];
  for (const lane of ['port', 'starboard']) {
    side.discard.push(...side.lanes[lane]);
    side.lanes[lane] = [];
  }
  side.rigging = 0;
  state.lastStrike = null; // the impact burst belongs to the turn that dealt it
  if (state.over) return;
  const next = other(who);
  state.active = next;
  startTurn(state, next);
  if (next === 'player') state.rivalPlan = planTurn(state, 'rival');
}

// ---- planning: one scorer, four personalities, an honest intent chip ----

function scorePlay(state, who, play, weights) {
  const side = state[who];
  const foe = state[other(who)];
  const card = CARD_BY_ID.get(play.cardId);
  let score = 0;
  if (card.kind === 'strike') score += card.value * weights.damage;
  if (card.kind === 'broadside') score += (card.value + (state.tide.broadsideBonus ?? 0)) * weights.damage * (weights.broadside ?? 1);
  if (card.kind === 'ballast') {
    const relief = Math.min(card.value, Math.abs(side.tilt));
    score += relief * weights.safety * 1.4;
    if (Math.abs(side.tilt) >= state.tide.leak) score += 3 * weights.safety;
  }
  if (card.kind === 'rig') {
    if (card.suit === 'sail') score += card.value * weights.tempo * 0.9;
    else if (card.suit === 'lantern') score += Math.min(card.value, side.maxHull - side.hull) * weights.safety * 0.8;
    else if (card.suit === 'rope') score += card.value * weights.push * 0.9;
    else score += card.value * weights.tempo * 0.7;
  }
  // Tilt after the play: danger is priced, the red zone is priced both ways.
  const w = effectiveWeight(state, card);
  const after = clampTilt(side.tilt + (play.lane === 'port' ? -w : w));
  const danger = Math.max(0, Math.abs(after) - state.tide.soak + 1);
  score -= danger * weights.safety * 1.1;
  if (Math.abs(after) >= state.tide.leak) {
    const hasBroadside = side.hand.some((id) => CARD_BY_ID.get(id).kind === 'broadside');
    score += hasBroadside ? 2.5 * (weights.broadside ?? 1) : -2 * weights.safety;
  }
  if (foe.hull <= card.value && (card.kind === 'strike' || card.kind === 'broadside')) score += 50;
  return score;
}

export function planTurn(state, who) {
  // Plan on a clone that has taken its start-of-turn, so the planner sees
  // the Rigging and hand it will actually have (planning before the draw
  // once made the rival play nothing at all).
  const sim = cloneState(state);
  sim.turn = state.turn + (who === 'player' ? 1 : 0);
  const side = sim[who];
  side.rigging = riggingForTurn(sim.turn);
  side.playedThisTurn = [];
  side.firedCombos = new Set();
  side.ballastFreeUsed = false;
  side.soaked = Math.abs(side.tilt) >= sim.tide.soak;
  const target = drawTarget(sim) - (side.soaked ? 1 : 0);
  while (side.hand.length < target) {
    const before = side.hand.length;
    drawCards(sim, who, 1);
    if (side.hand.length === before) break;
  }
  const weights = who === 'rival' ? state.captain.weights : GREEDY_WEIGHTS;
  const plan = [];
  for (let guard = 0; guard < 12; guard += 1) {
    const plays = legalPlays(sim, who);
    if (plays.length === 0) break;
    let best = null;
    let bestScore = 0.35; // play nothing rather than a worthless card
    for (const play of plays) {
      const s = scorePlay(sim, who, play, weights);
      if (s > bestScore) { bestScore = s; best = play; }
    }
    if (!best) break;
    plan.push(best);
    playCard(sim, who, best.cardId, best.lane);
    if (sim.over) break;
  }
  return { plays: plan, headline: headlineFor(state, who, plan) };
}

function headlineFor(state, who, plan) {
  if (plan.length === 0) return 'holds course';
  const first = CARD_BY_ID.get(plan[0].cardId);
  if (first.kind === 'broadside') return `BROADSIDE ${first.value + (state.tide.broadsideBonus ?? 0)}`;
  if (first.kind === 'strike') return `STRIKE ${first.value}`;
  if (first.kind === 'ballast') return `BALLAST ${first.value}`;
  return `RIG ${first.value}`;
}

export function runPlannedTurn(state, who) {
  const plan = who === 'rival' && state.rivalPlan ? state.rivalPlan : planTurn(state, who);
  for (const play of plan.plays) {
    if (state.over) break;
    playCard(state, who, play.cardId, play.lane);
  }
  endTurn(state, who);
}

function cloneState(state) {
  const cloneSide = (s) => ({
    deck: [...s.deck], hand: [...s.hand], discard: [...s.discard],
    lanes: { port: [...s.lanes.port], starboard: [...s.lanes.starboard] },
    hull: s.hull, maxHull: s.maxHull, tilt: s.tilt, rigging: s.rigging,
    soaked: s.soaked, playedThisTurn: [...s.playedThisTurn],
    firedCombos: new Set(s.firedCombos), ballastFreeUsed: s.ballastFreeUsed,
  });
  return {
    rng: state.rng, harbor: state.harbor, captain: state.captain, tide: state.tide,
    turn: state.turn, active: state.active, over: state.over, winner: state.winner,
    player: cloneSide(state.player), rival: cloneSide(state.rival),
    log: [], combosFired: state.combosFired, lastCombo: null, lastStrike: null, rivalPlan: null,
  };
}

// The greedy reference policy the simulation proof plays with: strong,
// honest, and blind to the intent chip (a human who reads it does better).
export const GREEDY_WEIGHTS = { damage: 1.2, safety: 1.0, tempo: 0.9, push: 0.9, broadside: 1.2 };

export function greedyTurn(state) {
  runPlannedTurn(state, 'player');
}

export function simulateDuel(seed, harborN, playerDeck = START_DECK, playerHull = 24) {
  const state = newDuel({ seed, harborN, playerDeck, playerHull });
  let violations = 0;
  for (let guard = 0; guard < 400 && !state.over; guard += 1) {
    greedyTurn(state);
    if (!state.over) runPlannedTurn(state, 'rival');
    for (const who of ['player', 'rival']) {
      const side = state[who];
      if (Math.abs(side.tilt) > 12) violations += 1;
      if (side.rigging < 0 || side.rigging > 8) violations += 1;
      if (side.hand.length > 14) violations += 1;
    }
  }
  return {
    winner: state.winner, turns: state.turn, violations,
    combos: state.combosFired, playerHull: state.player.hull,
    infinite: !state.over,
  };
}

// Campaign: win a harbor, draft 1 of 3, refit +1 Hull, sail on.
export function simulateCampaign(seed) {
  const rng = makeRng(seed * 7919 + 13);
  let deck = [...START_DECK];
  let hull = 24;
  let taken = 0;
  const pool = [];
  for (const card of CARD_BY_ID.values()) {
    if (!deck.includes(card.id)) pool.push(card.id);
  }
  for (let n = 1; n <= 12; n += 1) {
    const result = simulateDuel(seed * 1000 + n, n, deck, hull);
    if (result.winner !== 'player') break;
    taken += 1;
    // Refit at the taken harbor: the harbor's shipwrights restore the
    // Hull in full, and the ship grows sturdier (+1 max Hull per harbor
    // taken). The campaign's pressure comes from the captains and tides,
    // not from sailing wounded.
    hull = 24 + taken;
    const offer = [];
    for (let i = 0; i < 3; i += 1) offer.push(pool[Math.floor(rng() * pool.length)]);
    // The reference drafter picks by efficiency, not raw value: a cheap
    // strike it can play every duel beats a Broadside it may never fire.
    const pickScore = (id) => {
      const c = CARD_BY_ID.get(id);
      const base = c.kind === 'strike' ? c.value : c.kind === 'broadside' ? c.value * 0.8 : c.value * 0.75;
      return base - c.cost * 0.6 + (c.gilded ? 0.5 : 0);
    };
    const pick = offer.sort((a, b) => pickScore(b) - pickScore(a))[0];
    deck.push(pick);
  }
  return { taken, complete: taken === 12 };
}

export { COMBOS };
