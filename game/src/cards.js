// BALLAST card catalogue: 4 suits x 12 ranks x 2 variants = 96 cards.
//
// Every card is generated from its suit's verb family:
//   Anchor  - ballast and weight control (level the deck, shove the rival's)
//   Sail    - tempo (draw cards, gain Rigging)
//   Lantern - signals (repair, scramble the rival's plan)
//   Rope    - binding (damage that also pins the rival's lanes)
// Ranks 1-12 pick the card kind; the gilded variant adds +1 value and a
// suit rider, and costs one more Rigging. Weight (1-5) is what tips the
// deck: heavy cards hit hard and flood your own low lane sooner.

export const SUITS = [
  { id: 'anchor', name: 'Anchor', icon: '⚓', color: '#e8b34b', verb: 'ballast' },
  { id: 'sail', name: 'Sail', icon: '⛵', color: '#7fd4c1', verb: 'tempo' },
  { id: 'lantern', name: 'Lantern', icon: '🏮', color: '#f2e394', verb: 'signal' },
  { id: 'rope', name: 'Rope', icon: '🪢', color: '#e08a6d', verb: 'binding' },
];

const RANK_NAMES = {
  anchor: ['Pebble', 'Chain Link', 'Keel Stone', 'Harbor Weight', 'Iron Bloom', 'Drop Anchor', 'Deep Ballast', 'Sunken Bell', 'Graving Dock', 'Floodgate', 'Cathedral Anchor', 'The First Anchor'],
  sail: ['Puff', 'Breeze Card', 'Trade Wind', 'Spinnaker', 'Gust', 'Full Canvas', 'Storm Sail', 'Monsoon', 'Sky Hook', 'Tempest Run', 'Cyclone Sheet', 'The Horizon'],
  lantern: ['Ember', 'Candle Stub', 'Signal Spark', 'Watch Light', 'Harbor Lamp', 'Beacon', 'Signal Run', 'Mirror Flash', 'Dawn Beacon', 'False Light', 'Lighthouse', 'The First Flame'],
  rope: ['Knot', 'Twine', 'Lashing', 'Hawser', 'Rigging Line', 'Binding Knot', 'Harbor Chain', 'Mooring Winch', 'Catapult Rope', 'Siege Lashing', 'Harbor Net', 'The Last Rope'],
};

// Rank -> kind. Broadsides (ranks 9 and 12) only fire from the red zone.
function kindForRank(rank) {
  if (rank === 9 || rank === 12) return 'broadside';
  if (rank % 4 === 0) return 'ballast';
  if (rank % 4 === 3) return 'rig';
  return 'strike';
}

function baseValue(rank, kind) {
  if (kind === 'broadside') return rank === 12 ? 9 : 7;
  if (kind === 'strike') return 1 + Math.floor(rank / 2); // 1..6: duels last, tilt decides
  if (kind === 'ballast') return 2 + rank / 4; // 3, 4 (ranks 4, 8)
  return 1 + Math.floor(rank / 3); // rig: 2..4
}

function baseCost(rank, kind) {
  if (kind === 'broadside') return rank === 12 ? 4 : 3;
  if (kind === 'strike') return rank >= 7 ? 2 : 1;
  return rank >= 8 ? 2 : 1;
}

function baseWeight(rank, kind) {
  if (kind === 'broadside') return 5;
  if (kind === 'ballast') return 2;
  if (kind === 'rig') return 1;
  return Math.min(4, 1 + Math.floor(rank / 3)); // strike: 1..4
}

const RIDER_TEXT = {
  anchor: 'Rider: level 1 extra tilt.',
  sail: 'Rider: draw 1.',
  lantern: 'Rider: repair 1 Hull.',
  rope: 'Rider: pin rival +1 tilt.',
};

function cardText(suit, kind, value) {
  if (kind === 'strike') return `Strike ${value}: deal ${value} to the rival Hull.`;
  if (kind === 'broadside') return `Broadside ${value}: red zone only. Deal ${value} and shove the rival +2 tilt.`;
  if (kind === 'ballast') return `Ballast ${value}: level ${value} of your tilt toward even keel.`;
  if (suit.id === 'sail') return `Rig ${value}: draw ${value} card${value > 1 ? 's' : ''}.`;
  if (suit.id === 'lantern') return `Rig ${value}: repair ${value} Hull.`;
  if (suit.id === 'rope') return `Rig ${value}: pin the rival +${value} tilt.`;
  return `Rig ${value}: gain ${value} Rigging.`;
}

function buildCard(suit, rank, gilded) {
  const kind = kindForRank(rank);
  const value = baseValue(rank, kind) + (gilded ? 1 : 0);
  const cost = Math.min(4, baseCost(rank, kind) + (gilded ? 1 : 0));
  const weight = baseWeight(rank, kind);
  const name = RANK_NAMES[suit.id][rank - 1];
  return {
    id: `${suit.id}-${rank}${gilded ? 'g' : ''}`,
    name: gilded ? `Gilded ${name}` : name,
    suit: suit.id,
    rank,
    gilded,
    kind,
    value,
    cost,
    weight,
    text: cardText(suit, kind, value) + (gilded ? ` ${RIDER_TEXT[suit.id]}` : ''),
  };
}

export const ALL_CARDS = [];
for (const suit of SUITS) {
  for (let rank = 1; rank <= 12; rank += 1) {
    ALL_CARDS.push(buildCard(suit, rank, false));
    ALL_CARDS.push(buildCard(suit, rank, true));
  }
}

export const CARD_BY_ID = new Map(ALL_CARDS.map((c) => [c.id, c]));

export function suitOf(card) {
  return SUITS.find((s) => s.id === card.suit);
}

// The 20-card starting deck every campaign begins with: cheap strikes to
// learn the tilt, ballast to survive it, one Broadside to fear and love.
export const START_DECK = [
  'anchor-1', 'anchor-4', 'anchor-5', 'anchor-8',
  'sail-5g', 'sail-2', 'sail-3', 'sail-5', 'sail-7',
  'lantern-2', 'lantern-3', 'lantern-6', 'lantern-9',
  'rope-1', 'rope-2', 'rope-4', 'rope-5', 'rope-6g',
  'anchor-2', 'sail-4',
];
