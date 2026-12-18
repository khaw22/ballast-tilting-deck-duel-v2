// BALLAST — browser controller: renders the duel the engine simulates,
// plays it with mouse and keyboard, and stages the screenshot scenes.
//
// Screens: title (campaign map) -> duel -> harbor taken + draft -> next
// harbor ... -> swamped (loss) or the First Harbor taken (campaign win).
// The rival's intent chip is the headline of the plan the engine really
// made, so what the player reads is what the rival will do.

import { ALL_CARDS, CARD_BY_ID, START_DECK, suitOf } from './cards.js';
import { captainById, harborByN, tideById, HARBORS } from './harbors.js';
import {
  cardCost, effectiveWeight, endTurn, inRedZone, legalPlays, lowLane,
  newDuel, planTurn, playCard, runPlannedTurn,
} from './engine.js';

const app = document.getElementById('app');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || (location.hash.match(/shot=(\w+)/)?.[1] ?? null);
const SEED = Number(params.get('seed') || 7);

// ---------- tiny original sound kit (WebAudio, no assets) ----------
let audioCtx = null;
let muted = false;
function beep(freq, dur = 0.09, type = 'triangle', gain = 0.05) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    osc.connect(g).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + dur);
  } catch { /* sound is decoration; silence is fine */ }
}
const sfx = {
  play: () => beep(330, 0.08),
  strike: () => { beep(180, 0.12, 'sawtooth', 0.06); beep(90, 0.16, 'square', 0.04); },
  combo: () => { beep(523, 0.09); setTimeout(() => beep(659, 0.09), 70); setTimeout(() => beep(784, 0.13), 140); },
  win: () => { beep(392, 0.12); setTimeout(() => beep(523, 0.12), 110); setTimeout(() => beep(659, 0.2), 220); },
  lose: () => { beep(220, 0.2, 'sawtooth', 0.05); setTimeout(() => beep(147, 0.3, 'sawtooth', 0.05), 160); },
};

// ---------- campaign state ----------
const campaign = {
  harborN: 1,
  deck: [...START_DECK],
  hull: 24,
  taken: 0,
  combos: 0,
  turns: 0,
  seed: SEED,
};

let duel = null;
let selected = null; // cardId in hand awaiting a lane
let screen = 'title'; // title | duel | draft | swamped | champion
let draftOffer = [];
let banterIdx = 0;
let rivalBusy = false;

function announce(text) {
  statusEl.textContent = text;
}

function score() {
  return campaign.taken * 100 + campaign.combos * 5 + Math.max(0, campaign.hull) * 2 - campaign.turns;
}

// ---------- rendering helpers ----------
function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function cardHtml(card, opts = {}) {
  const suit = suitOf(card);
  const pips = '●'.repeat(card.weight) + '○'.repeat(5 - card.weight);
  const key = opts.key ? `<span class="key">${opts.key}</span>` : '';
  return `<div class="card${card.gilded ? ' gilded' : ''}${opts.cls ? ` ${opts.cls}` : ''}" data-card="${card.id}" role="button" aria-label="${esc(card.name)}">
    <div class="top"><span class="value" style="color:${suit.color}">${card.value}</span><span class="suit">${suit.icon}</span></div>
    <span class="cost">${opts.cost ?? card.cost}</span>
    <div class="cname">${esc(card.name)}</div>
    <div class="kind">${suit.name} · ${card.kind}</div>
    <div class="ctext">${esc(card.text)}</div>
    <div class="pips">⚖ <b>${card.weight}</b> ${pips}</div>${key}
  </div>`;
}

function miniHtml(card, soaked) {
  const suit = suitOf(card);
  return `<div class="mini${soaked ? ' soaked-card' : ''}"><span class="v" style="color:${suit.color}">${card.value}</span> ${suit.icon}<br>${esc(card.name)}<br><small>${card.kind} · ⚖${card.weight}</small></div>`;
}

function stageShell(inner) {
  return `<div id="stage">
    <div class="sun"></div><div class="cloud cloud-a"></div><div class="cloud cloud-b"></div>
    <div class="gull" style="top:70px;left:420px">⌒ ⌒</div>
    <div class="gull" style="top:110px;left:820px">⌒</div>
    ${inner}
    <div id="inventory"><b>96</b> cards · <b>12</b> harbors · <b>6</b> tides · <b>18</b> combos</div>
  </div>`;
}

function fitStage() {
  const stage = document.getElementById('stage');
  if (!stage) return;
  const scale = Math.min(innerWidth / 1280, innerHeight / 720);
  stage.style.transform = `scale(${scale})`;
}
addEventListener('resize', fitStage);

// ---------- title screen ----------
function mapHtml() {
  const points = HARBORS.map((h) => `${h.x * 9.8},${h.y * 2.5}`).join(' ');
  const nodes = HARBORS.map((h) => {
    const cls = h.n <= campaign.taken ? 'taken' : h.n === campaign.harborN ? 'current' : h.boss ? 'boss' : '';
    // Stagger labels: odd harbors below their node, even above; the boss
    // label hangs below and pulls left so it never clips the map edge.
    const labelTransform = h.boss ? 'translate(-72%,-42px)'
      : h.n % 2 === 1 ? 'translate(-50%,26px)' : 'translate(-50%,-40px)';
    return `<div class="node ${cls}" style="left:${h.x}%;top:${h.y}%">${h.n}</div>
      <div class="node-label" style="left:${h.x}%;top:${h.y}%;transform:${labelTransform}">${esc(h.name)}</div>`;
  }).join('');
  return `<div id="map"><svg viewBox="0 0 980 250" preserveAspectRatio="none"><polyline points="${points}" fill="none" stroke="rgba(255,248,230,.75)" stroke-width="3" stroke-dasharray="8 7"/></svg>${nodes}</div>`;
}

function renderTitle() {
  screen = 'title';
  const harbor = harborByN(campaign.harborN);
  const captain = captainById(harbor.captain);
  const tide = tideById(harbor.tide);
  app.innerHTML = stageShell(`<div class="overlay">
    <h1>BALLAST</h1>
    <p class="tagline">Every strike tips the deck toward you. Sink your rival before you swamp.</p>
    ${mapHtml()}
    <p class="howto">Next: <b>Harbor ${harbor.n}/12 — ${esc(harbor.name)}</b> vs ${captain.portrait} ${esc(captain.name)}, ${esc(captain.title)}.
    Tide: <b>${esc(tide.name)}</b> — ${esc(tide.text)}<br>
    Play cards to your Port or Starboard lane. Each card's weight tips the deck; soak at tilt ${tide.soak}, leak at ${tide.leak}.
    Broadsides only fire from the red zone. Two suits in a row trigger a combo. Win harbors, draft cards, take all 12.</p>
    <button class="btn big" id="sail">⛵ SET SAIL — Harbor ${harbor.n}</button>
    <p class="howto" style="margin-top:12px">Mouse: click a card, then a lane. Keys: 1–7 select · Q Port · E Starboard · Enter end turn · M mute.</p>
  </div>`);
  fitStage();
  document.getElementById('sail').addEventListener('click', startDuel);
  announce(`BALLAST title. Harbor ${harbor.n} of 12, ${harbor.name}, against ${captain.name}. Press Enter or Set Sail.`);
}

// ---------- duel screen ----------
function startDuel() {
  duel = newDuel({
    seed: campaign.seed * 1000 + campaign.harborN,
    harborN: campaign.harborN,
    playerDeck: campaign.deck,
    playerHull: campaign.hull,
  });
  selected = null;
  banterIdx = 0;
  screen = 'duel';
  renderDuel();
  announce(`Duel at ${duel.harbor.name}. Your Hull ${duel.player.hull}, rival Hull ${duel.rival.hull}. Rival intent: ${duel.rivalPlan.headline}.`);
}

function tiltAngle(tilt) {
  return Math.max(-11, Math.min(11, tilt * 1.35));
}

function gaugeHtml() {
  const p = duel.player;
  const pct = ((p.tilt + 12) / 24) * 100;
  const zone = Math.abs(p.tilt) >= duel.tide.leak ? 'RED ZONE — leaking!'
    : Math.abs(p.tilt) >= duel.tide.soak ? 'SOAKED — low lane closed' : 'even keel';
  return `<div id="gauge"><div class="track"><div class="needle" style="left:${pct}%"></div></div>
    <div class="labels"><span>◀ PORT −12</span><span class="zonelabel">YOUR TILT ${p.tilt > 0 ? '+' : ''}${p.tilt} · ${zone}</span><span>+12 STARBOARD ▶</span></div></div>`;
}

function captainHtml(who) {
  const side = duel[who];
  const isRival = who === 'rival';
  const name = isRival ? `${duel.captain.portrait} ${duel.captain.name}` : '🧭 You, the Ballast Captain';
  const sub = isRival ? `${duel.captain.title} · tilt ${side.tilt > 0 ? '+' : ''}${side.tilt}` : `tilt ${side.tilt > 0 ? '+' : ''}${side.tilt} · deck ${side.deck.length} · discard ${side.discard.length}`;
  const pct = Math.max(0, (side.hull / side.maxHull) * 100);
  const intent = isRival ? `<br><span id="intent">⚠ NEXT: ${esc(duel.rivalPlan.headline)}${duel.tide.id === 'spring-tide' ? ' · spring tide' : ''}</span>` : '';
  return `<div class="captain ${who}">
    <div class="who">${isRival ? 'RIVAL CAPTAIN' : 'YOUR SHIP'}</div>
    <div class="name">${esc(name)}</div>
    <div class="hull">${side.hull}<small> / ${side.maxHull} HULL</small></div>
    <div class="hullbar${pct <= 30 ? ' low' : ''}"><i style="width:${pct}%"></i></div>
    <div class="meta">${esc(sub)}</div>${intent}
  </div>`;
}

function laneHtml(lane) {
  const p = duel.player;
  const soakedHere = p.soaked && lane === lowLane(p);
  const target = selected && !soakedHere && legalPlays(duel, 'player').some((pl) => pl.cardId === selected && pl.lane === lane);
  const weight = p.lanes[lane].reduce((sum, id) => sum + effectiveWeight(duel, CARD_BY_ID.get(id)), 0);
  const cards = p.lanes[lane].map((id) => miniHtml(CARD_BY_ID.get(id), soakedHere)).join('');
  const rivalWeight = duel.rival.lanes[lane].reduce((sum, id) => sum + effectiveWeight(duel, CARD_BY_ID.get(id)), 0);
  return `<div class="lane ${lane}${soakedHere ? ' soaked' : ''}${target ? ' target' : ''}" data-lane="${lane}">
    <div class="lane-name">${lane === 'port' ? '◀ PORT' : 'STARBOARD ▶'} · ⚖ ${weight}${soakedHere ? ' · 🌊 SOAKED' : ''}</div>
    <div class="soak-note">rival weight here: ⚖ ${rivalWeight}</div>
    <div class="lane-cards">${cards}</div>
  </div>`;
}

function rivalHandHtml() {
  // The rival's hand sits beside their panel as a fanned row of backs,
  // with the first planned play face-up: the intent chip telegraphs the
  // headline, this telegraphs the card itself. Both come from the real
  // plan the rival will execute, so the frame never promises a play
  // the engine will not make.
  const hand = duel.rival.hand;
  const planned = duel.rivalPlan?.plays?.[0];
  const backs = hand.map((id, i) => {
    if (planned && id === planned.cardId) return '';
    const tilt = (i - (hand.length - 1) / 2) * 5;
    return `<div class="back" style="transform:rotate(${tilt}deg)"></div>`;
  }).join('');
  let face = '';
  if (planned) {
    const card = CARD_BY_ID.get(planned.cardId);
    const suit = suitOf(card);
    face = `<div class="rival-face"><span class="rf-tag">NEXT</span><span class="v" style="color:${suit.color}">${card.value}</span> ${suit.icon}<br>${esc(card.name)}<br><small>${card.kind} · ⚖${card.weight}</small></div>`;
  }
  const label = planned
    ? `RIVAL HAND · ${hand.length} cards · NEXT telegraphed`
    : `RIVAL HAND · ${hand.length} cards`;
  return `<div id="rival-hand">${backs}${face}</div><div id="rival-hand-label">${label}</div>`;
}

function strikeBurstHtml() {
  const s = duel.lastStrike;
  if (!s || s.who !== 'player' || s.turn !== duel.turn) return '';
  return `<div id="strike-burst">💥 −${s.amount} HULL<small>this turn · ${esc(s.name)} last</small></div>`;
}

function renderDuel() {
  const p = duel.player;
  const plays = legalPlays(duel, 'player');
  const playable = new Set(plays.map((pl) => pl.cardId));
  const hand = p.hand.map((id, i) => {
    const card = CARD_BY_ID.get(id);
    const cls = `${selected === id ? 'selected' : ''}${playable.has(id) ? '' : ' unplayable'}`;
    return cardHtml(card, { cls, key: String(i + 1), cost: cardCost(duel, 'player', card) });
  }).join('');
  const planks = [0, 1, 2, 3, 4, 5].map((i) => `<div class="plank" style="bottom:${i * 34}px"></div>`).join('');
  // The waterline stays level while the deck rotates under it; its height
  // climbs into the low lane once tilt passes the soak threshold.
  const waterBottom = 44 + Math.max(0, Math.abs(p.tilt) - duel.tide.soak + 1) * 12;
  const combo = duel.lastCombo && duel.lastCombo.who === 'player'
    ? `<div id="combo-banner">✨ ${esc(duel.lastCombo.name)}: ${esc(duel.lastCombo.text)}</div>` : '';
  const banter = `<div id="banter">“${esc(duel.captain.banter[banterIdx % duel.captain.banter.length])}”</div>`;
  const hint = selected
    ? `Playing <b>${esc(CARD_BY_ID.get(selected).name)}</b> — choose a lane (Q Port · E Starboard). Weight ⚖${effectiveWeight(duel, CARD_BY_ID.get(selected))} tips that side.${CARD_BY_ID.get(selected).kind === 'broadside' ? ' <b>Broadside live in the red zone!</b>' : ''}`
    : `Turn ${duel.turn}. Click a card, then a lane. Strikes damage the rival — and tip you toward the waterline.${inRedZone(duel, 'player') ? ' <b>You are in the red zone: Broadsides live!</b>' : ''}`;
  app.innerHTML = stageShell(`
    <div id="dilemma">Every strike tips the deck. Sink them before you swamp.<small>BALLAST · HARBOR ${duel.harbor.n}/12 · ${esc(duel.harbor.name).toUpperCase()} · ${esc(duel.tide.name).toUpperCase()}</small></div>
    ${gaugeHtml()}
    <div id="harbor-line">Harbor <b>${duel.harbor.n}/12</b> · ${esc(duel.harbor.name)}<br>Tide: <b>${esc(duel.tide.name)}</b> · soak ±${duel.tide.soak} · leak ±${duel.tide.leak}<br>Combos this campaign: <b>${campaign.combos + duel.combosFired}</b></div>
    <button class="btn ghost" id="mute">${muted ? '🔇 muted' : '🔊 sound'}</button>
    ${captainHtml('rival')}${captainHtml('player')}${banter}
    ${rivalHandHtml()}
    ${combo}
    ${strikeBurstHtml()}
    <div id="deck-wrap"><div id="deck" style="transform:rotate(${tiltAngle(p.tilt)}deg)">
      <div class="mast"></div><div class="sailcloth"></div>${planks}
      ${laneHtml('port')}${laneHtml('starboard')}
    </div>
    <div id="waterline" style="bottom:${waterBottom}px"><span class="wl-tag">🌊 WATERLINE</span></div>
    </div>
    <div id="hint">${hint}</div>
    <div id="controls">
      <div id="rigging">Rigging <span class="pips">${'◆'.repeat(p.rigging)}${'◇'.repeat(Math.max(0, 5 - p.rigging))}</span> ${p.rigging}</div>
      <button class="btn" id="endturn" ${rivalBusy || duel.over ? 'disabled' : ''}>END TURN ⏭</button>
    </div>
    <div id="hand">${hand}</div>
  `);
  fitStage();
  document.querySelectorAll('#hand .card').forEach((el) => {
    el.addEventListener('click', () => selectCard(el.dataset.card));
  });
  document.querySelectorAll('.lane.target').forEach((el) => {
    el.addEventListener('click', () => playSelected(el.dataset.lane));
  });
  document.getElementById('endturn').addEventListener('click', endPlayerTurn);
  document.getElementById('mute').addEventListener('click', () => { muted = !muted; renderDuel(); });
}

function selectCard(cardId) {
  if (rivalBusy || duel.over) return;
  const plays = legalPlays(duel, 'player').filter((pl) => pl.cardId === cardId);
  if (plays.length === 0) {
    const card = CARD_BY_ID.get(cardId);
    announce(card.kind === 'broadside' && !inRedZone(duel, 'player')
      ? `${card.name} needs the red zone: tilt at or past ${duel.tide.leak}.`
      : `${card.name} costs ${cardCost(duel, 'player', card)} Rigging; you have ${duel.player.rigging}.`);
    return;
  }
  selected = selected === cardId ? null : cardId;
  beep(440, 0.05);
  renderDuel();
}

function playSelected(lane) {
  if (!selected || rivalBusy) return;
  const card = CARD_BY_ID.get(selected);
  const combosBefore = duel.combosFired;
  if (!playCard(duel, 'player', selected, lane)) return;
  if (card.kind === 'strike' || card.kind === 'broadside') sfx.strike(); else sfx.play();
  if (duel.combosFired > combosBefore) sfx.combo();
  selected = null;
  renderDuel();
  announce(`Played ${card.name} to ${lane}. Your tilt ${duel.player.tilt}, rival Hull ${duel.rival.hull}.`);
  if (duel.over) setTimeout(finishDuel, 700);
}

function endPlayerTurn() {
  if (rivalBusy || duel.over) return;
  selected = null;
  duel.lastCombo = null;
  endTurn(duel, 'player');
  campaign.turns += 1;
  if (duel.over) { renderDuel(); setTimeout(finishDuel, 500); return; }
  rivalBusy = true;
  renderDuel();
  announce(`Rival turn. Intent was ${duel.rivalPlan.headline}.`);
  setTimeout(() => {
    runPlannedTurn(duel, 'rival');
    banterIdx += 1;
    rivalBusy = false;
    renderDuel();
    announce(duel.over ? 'The duel is decided.' : `Turn ${duel.turn}. Rival intent: ${duel.rivalPlan.headline}. Your Hull ${duel.player.hull}.`);
    if (duel.over) setTimeout(finishDuel, 700);
  }, SHOT ? 60 : 650);
}

function finishDuel() {
  campaign.combos += duel.combosFired;
  if (duel.winner === 'player') {
    sfx.win();
    campaign.taken = campaign.harborN;
    campaign.hull = 24 + campaign.taken; // harbor refit: full repair, +1 max
    if (campaign.harborN >= 12) { renderChampion(); return; }
    const pool = ALL_CARDS.filter((c) => !campaign.deck.includes(c.id));
    draftOffer = [];
    const rng = duel.rng;
    while (draftOffer.length < 3 && pool.length > 0) {
      const pick = pool[Math.floor(rng() * pool.length)];
      if (!draftOffer.includes(pick.id)) draftOffer.push(pick.id);
    }
    renderDraft();
  } else {
    sfx.lose();
    renderSwamped();
  }
}

// ---------- draft / win / loss ----------
function renderDraft() {
  screen = 'draft';
  const harbor = harborByN(campaign.harborN);
  const next = harborByN(campaign.harborN + 1);
  const comboChip = duel.lastCombo
    ? `<div id="combo-banner" style="position:static;transform:none;display:inline-block">✨ ${esc(duel.lastCombo.name)}: ${esc(duel.lastCombo.text)}</div>` : '';
  app.innerHTML = stageShell(`<div class="overlay">
    <h2>⚓ HARBOR TAKEN</h2>
    <p class="tagline">${esc(harbor.name)} flies your flag. Harbor ${campaign.taken}/12 · Hull refit to ${campaign.hull} · deck ${campaign.deck.length} cards.</p>
    ${comboChip}
    <p class="howto" style="margin-bottom:2px">Draft 1 of 3 into your deck:</p>
    <div id="draft">${draftOffer.map((id) => cardHtml(CARD_BY_ID.get(id))).join('')}</div>
    <p class="howto">Next: Harbor ${next.n}/12 — ${esc(next.name)} vs ${esc(captainById(next.captain).name)} under ${esc(tideById(next.tide).name)}.</p>
  </div>`);
  fitStage();
  document.querySelectorAll('#draft .card').forEach((el) => {
    el.addEventListener('click', () => {
      campaign.deck.push(el.dataset.card);
      campaign.harborN += 1;
      sfx.combo();
      renderTitle();
    });
  });
  announce(`Harbor taken. Draft one of three cards: ${draftOffer.map((id) => CARD_BY_ID.get(id).name).join(', ')}.`);
}

function renderSwamped() {
  screen = 'swamped';
  const harbor = harborByN(campaign.harborN);
  app.innerHTML = stageShell(`
    <div id="dilemma">Every strike tips the deck. Sink them before you swamp.<small>BALLAST · HARBOR ${harbor.n}/12 · ${esc(harbor.name).toUpperCase()}</small></div>
    <div id="deck-wrap" style="top:330px"><div id="deck" style="transform:rotate(${tiltAngle(duel.player.tilt)}deg)">
      <div class="mast"></div><div class="sailcloth"></div>
      ${[0, 1, 2, 3, 4, 5].map((i) => `<div class="plank" style="bottom:${i * 34}px"></div>`).join('')}
      ${laneHtml('port')}${laneHtml('starboard')}
    </div></div>
    <div class="awash"></div>
    <div class="overlay" style="background:rgba(6,32,46,.25)">
      <h2>🌊 SWAMPED</h2>
      <p class="tagline">${esc(harbor.name)} held. The waterline took your deck at tilt ${duel.player.tilt}.</p>
      <div class="scoreboard">Harbors taken <b>${campaign.taken}/12</b> · Combos played <b>${campaign.combos}</b><br>
      Turns sailed <b>${campaign.turns}</b> · Score <b>${score()}</b></div>
      <button class="btn big" id="retry">↻ REFLOAT &amp; RETRY</button>
      <p class="howto" style="margin-top:12px">Tip: Ballast before the red zone, Broadsides inside it. Read the rival's intent chip.</p>
    </div>`);
  fitStage();
  document.getElementById('retry').addEventListener('click', () => {
    campaign.harborN = 1; campaign.deck = [...START_DECK]; campaign.hull = 24;
    campaign.taken = 0; campaign.combos = 0; campaign.turns = 0; campaign.seed += 1;
    renderTitle();
  });
  announce(`Swamped at ${harbor.name}. Score ${score()}. Press Enter to refloat and retry.`);
}

function renderChampion() {
  screen = 'champion';
  app.innerHTML = stageShell(`<div class="overlay">
    <h2>🏆 THE FIRST HARBOR IS YOURS</h2>
    <p class="tagline">Twelve harbors, one deck, never swamped. The Ballast Captain holds the whole coast.</p>
    ${mapHtml()}
    <div class="scoreboard">Harbors taken <b>12/12</b> · Combos played <b>${campaign.combos}</b> · Turns <b>${campaign.turns}</b> · Score <b>${score()}</b></div>
    <button class="btn big" id="again">⛵ SAIL AGAIN</button>
  </div>`);
  fitStage();
  document.getElementById('again').addEventListener('click', () => {
    campaign.harborN = 1; campaign.deck = [...START_DECK]; campaign.hull = 24;
    campaign.taken = 0; campaign.combos = 0; campaign.turns = 0; campaign.seed += 1;
    renderTitle();
  });
  announce(`Campaign complete. Score ${score()}.`);
}

// ---------- keyboard ----------
addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (key === 'm') { muted = !muted; if (screen === 'duel') renderDuel(); return; }
  if (screen === 'title' && (key === 'enter' || key === ' ')) { e.preventDefault(); startDuel(); return; }
  if (screen === 'swamped' && key === 'enter') { document.getElementById('retry')?.click(); return; }
  if (screen === 'champion' && key === 'enter') { document.getElementById('again')?.click(); return; }
  if (screen === 'draft') {
    const idx = Number(key) - 1;
    if (idx >= 0 && idx < draftOffer.length) document.querySelectorAll('#draft .card')[idx]?.click();
    return;
  }
  if (screen !== 'duel' || rivalBusy) return;
  if (key >= '1' && key <= '7') {
    const id = duel.player.hand[Number(key) - 1];
    if (id) selectCard(id);
  } else if (key === 'q' && selected) playSelected('port');
  else if (key === 'e' && selected) playSelected('starboard');
  else if (key === 'enter') endPlayerTurn();
});

// ---------- screenshot staging (?shot=cover|title|win|loss) ----------
// Each scene plays the real engine forward to a real moment, then pins the
// exact frame the brief asks for. No fake numbers: Hull, tilt and intent
// all come from the staged state.
function stageCover() {
  // A real late-campaign moment, played forward through the engine:
  // Harbor 7 of 12 with 6 harbors taken and 8 combos banked. The turn
  // began at tilt −3; two Port strikes (Siege Lashing, then Breeze
  // Card) drove the deck to −8 — red zone, Port lane under the
  // waterline, CATAPULT ROPE fired, rival Hull 17 → 9. The frame pins
  // the decision that follows: Dawn Beacon selected, its Broadside
  // live, the dry Starboard lane lit as the target.
  campaign.harborN = 7;
  campaign.taken = 6;
  campaign.combos = 8;
  campaign.hull = 30;
  campaign.deck = [...START_DECK, 'lantern-9g', 'rope-10', 'anchor-11', 'sail-11'];
  duel = newDuel({ seed: 4242, harborN: 7, playerDeck: campaign.deck, playerHull: 30 });
  screen = 'duel';
  const p = duel.player;
  p.hull = 14;
  duel.rival.hull = 17;
  duel.turn = 5;
  p.tilt = -3;
  p.soaked = false;
  p.rigging = 5;
  p.hand = ['rope-10', 'sail-2', 'sail-7', 'lantern-9', 'anchor-4', 'rope-4', 'lantern-3'];
  p.deck = p.deck.filter((id) => !p.hand.includes(id));
  p.lanes = { port: [], starboard: [] };
  p.playedThisTurn = [];
  duel.rival.hand = duel.rival.deck.splice(0, 5);
  duel.rival.tilt = 3;
  duel.rival.lanes = { port: [], starboard: [] };
  playCard(duel, 'player', 'rope-10', 'port'); // Strike 6, weight 4: tilt −7
  playCard(duel, 'player', 'sail-2', 'port'); // Strike 2, weight 1: tilt −8, CATAPULT ROPE
  p.soaked = true; // tilt −8 is past the soak line: the Port lane is awash
  selected = 'lantern-9';
  duel.rivalPlan = planTurn(duel, 'rival');
  renderDuel();
}

function stageTitle() {
  campaign.harborN = 7;
  campaign.taken = 6;
  campaign.deck = [...START_DECK, 'lantern-9g', 'rope-10', 'anchor-11', 'sail-11'];
  renderTitle();
}

function stageWin() {
  campaign.harborN = 7;
  campaign.taken = 7;
  campaign.combos = 12;
  campaign.hull = 31;
  campaign.deck = [...START_DECK, 'rope-10', 'anchor-11', 'sail-11', 'lantern-9g'];
  duel = newDuel({ seed: 99, harborN: 7, playerDeck: campaign.deck, playerHull: 30 });
  duel.lastCombo = { name: 'SIGNAL RUN', text: '+2 Rigging', who: 'player' };
  draftOffer = ['lantern-9g', 'anchor-12', 'sail-11g'];
  renderDraft();
}

function stageLoss() {
  campaign.harborN = 7;
  campaign.taken = 6;
  campaign.combos = 9;
  campaign.turns = 41;
  campaign.hull = 0;
  duel = newDuel({ seed: 1234, harborN: 7, playerDeck: START_DECK, playerHull: 30 });
  duel.player.tilt = -9;
  duel.player.hull = 0;
  duel.player.soaked = true;
  duel.player.lanes = { port: ['rope-6', 'sail-5'], starboard: ['anchor-4'] };
  duel.rival.lanes = { port: [], starboard: ['rope-10'] };
  duel.rival.tilt = 4;
  renderSwamped();
}

if (SHOT === 'cover') stageCover();
else if (SHOT === 'title') stageTitle();
else if (SHOT === 'win') stageWin();
else if (SHOT === 'loss') stageLoss();
else renderTitle();
