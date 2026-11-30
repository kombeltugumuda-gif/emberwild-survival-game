// Shot staging: simulate the real rules forward from a fresh world with a
// deterministic autopilot at fixed 1/60 steps, so each screenshot is a real
// render of the game being played — never a posed mock-up.
import { CFG } from './config.js';
import { RIVER_X0, RIVER_X1, stepWorld, nearestResource, canAfford, nearestFire } from './world.js';

const STEP = 1 / 60;

function sameSide(w, x) {
  const playerWest = w.player.x < RIVER_X0;
  const nodeWest = x < RIVER_X0;
  const playerEast = w.player.x > RIVER_X1;
  const nodeEast = x > RIVER_X1;
  return (playerWest && nodeWest) || (playerEast && nodeEast);
}

function summary(w) {
  return {
    screen: w.screen,
    day: w.day,
    time: Math.round(w.time * 10) / 10,
    hp: Math.round(w.player.hp),
    hunger: Math.round(w.player.hunger),
    warmth: Math.round(w.player.warmth),
    wood: w.inv.wood,
    stone: w.inv.stone,
    berry: w.inv.berry,
    shroom: w.inv.shroom,
    fiber: w.inv.fiber,
    gathered: w.stats.gathered,
    swings: w.stats.swings,
    eaten: w.stats.eaten,
    fires: w.built.fires,
    spikes: w.built.spikes,
    shelters: w.built.shelters,
    wolvesBeaten: w.wolvesBeaten,
    wolvesAlive: w.wolves.length,
  };
}

// Steer the player toward (tx, ty); gather/swing when a target is in reach.
// Returns the input object for one fixed step.
function autopilotStep(w, target) {
  const p = w.player;
  const inp = { mx: 0, my: 0, swing: false, gather: false, build: null, eat: false };
  if (!target) return inp;
  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const d = Math.hypot(dx, dy);
  if (target.kind === 'hunt') {
    if (d < 60) {
      inp.faceX = target.x;
      inp.faceY = target.y;
      inp.swing = true;
    } else {
      inp.mx = dx / d;
      inp.my = dy / d;
    }
    return inp;
  }
  if (target.kind === 'stand') {
    if (d > 40) {
      inp.mx = dx / d;
      inp.my = dy / d;
    }
    return inp;
  }
  // Resource node: walk up, face it, gather with E and chop with the axe.
  if (d < CFG.GATHER_RANGE) {
    inp.faceX = target.x;
    inp.faceY = target.y;
    inp.gather = true;
    if ((target.node.kind === 'tree' || target.node.kind === 'rock') && d < CFG.AXE_RANGE) inp.swing = true;
  } else {
    inp.mx = dx / d;
    inp.my = dy / d;
  }
  return inp;
}

function nearestReachable(w, kinds) {
  let best = null;
  let bestD = Infinity;
  for (const r of w.resources) {
    if (kinds && !kinds.includes(r.kind)) continue;
    if (!sameSide(w, r.x)) continue;
    const d = Math.hypot(r.x - w.player.x, r.y - w.player.y);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best ? { kind: 'node', node: best, x: best.x, y: best.y } : null;
}

function runSteps(w, seconds, decide, audio) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) {
    if (w.screen !== 'play') break;
    const inp = decide(w, i);
    if (w.player.hunger < 55 && (w.inv.berry > 0 || w.inv.shroom > 0)) inp.eat = true;
    stepWorld(w, STEP, inp, audio);
  }
}

// Daytime gathering brain: fetch wood/stone first, then anything nearby.
function gatherBrain(w) {
  const needWood = w.inv.wood < 5;
  const needStone = w.inv.stone < 3;
  if (needWood) {
    const t = nearestReachable(w, ['tree']);
    if (t) return t;
  }
  if (needStone) {
    const t = nearestReachable(w, ['rock']);
    if (t) return t;
  }
  return nearestReachable(w);
}

export function stageShot(name, world) {
  const w = world;
  if (name === 'start') {
    // Title screen after 5 s of daytime: the world sits behind the title.
    w.time = 5;
    w.screen = 'title';
    return { screen: w.screen, best: summary(w) };
  }

  w.screen = 'play';

  if (name === 'day') {
    // ~35 s of daytime gathering.
    runSteps(w, 35, (ww) => autopilotStep(ww, gatherBrain(ww)));
    return { screen: w.screen, best: summary(w) };
  }

  // Night and dawn: gather, build a campfire (plus spikes if time allows),
  // then fight the night beside the fire.
  let spikesBuilt = 0;
  runSteps(
    w,
    48,
    (ww) => {
      if (ww.built.fires === 0) {
        if (canAfford(ww, 'fire')) return { mx: 0, my: 0, swing: false, gather: false, build: 'fire', eat: false };
        return autopilotStep(ww, gatherBrain(ww));
      }
      if (spikesBuilt < 2 && ww.time < 44) {
        if (canAfford(ww, 'spikes')) {
          spikesBuilt += 1;
          // Step a little away from the fire so traps don't stack on it.
          return { mx: 0.6, my: 0.8, swing: false, gather: false, build: 'spikes', eat: false };
        }
        const t = nearestReachable(ww, ['tree']);
        if (t) return autopilotStep(ww, t);
      }
      const { fire } = nearestFire(ww);
      if (fire) return autopilotStep(ww, { kind: 'stand', x: fire.x - 60, y: fire.y + 40 });
      return autopilotStep(ww, gatherBrain(ww));
    },
  );

  // Night has fallen (or is about to). Fight beside the fire until the shot's
  // moment: 8 s into the night for "night", dawn of day 2 for "dawn".
  const fight = (ww) => {
    const { fire } = nearestFire(ww);
    const p = ww.player;
    if (ww.wolves.length > 0) {
      let wolf = null;
      let wd = Infinity;
      for (const wolfCandidate of ww.wolves) {
        const d = Math.hypot(wolfCandidate.x - p.x, wolfCandidate.y - p.y);
        if (d < wd) {
          wd = d;
          wolf = wolfCandidate;
        }
      }
      // Chase only a wolf that is already close, or lunge a short way out
      // from the fire toward one — never run away from the fire, so the
      // fire stays in frame for the night shot.
      const fireD = fire ? Math.hypot(fire.x - p.x, fire.y - p.y) : Infinity;
      if (wolf && wd < 320 && (wd < 200 || fireD < 150)) {
        return autopilotStep(ww, { kind: 'hunt', x: wolf.x, y: wolf.y });
      }
    }
    if (fire) return autopilotStep(ww, { kind: 'stand', x: fire.x - 60, y: fire.y + 40 });
    return { mx: 0, my: 0, swing: false, gather: false, build: null, eat: false };
  };

  if (name === 'night') {
    // Fight until one wolf is beaten AND a live wolf is closing in on the
    // player by the fire (so the shot shows the threat), or 14 s max.
    const maxSteps = Math.round(14 / STEP);
    for (let i = 0; i < maxSteps; i++) {
      if (w.screen !== 'play') break;
      const inp = fight(w);
      if (w.player.hunger < 55 && (w.inv.berry > 0 || w.inv.shroom > 0)) inp.eat = true;
      stepWorld(w, STEP, inp, null);
      if (w.time < CFG.DAY_END) continue;
      const nearWolf = w.wolves.some(
        (wolf) => Math.hypot(wolf.x - w.player.x, wolf.y - w.player.y) < 320,
      );
      // The player must still be by the fire so its glow is in the frame.
      const { fire } = nearestFire(w);
      const byFire = fire && Math.hypot(fire.x - w.player.x, fire.y - w.player.y) < 220;
      if (w.wolvesBeaten >= 1 && nearWolf && byFire) break;
    }
    return { screen: w.screen, best: summary(w) };
  }

  if (name === 'dawn') {
    // Play through the rest of night 1 to the dawn of day 2.
    const maxSteps = Math.round(40 / STEP);
    for (let i = 0; i < maxSteps; i++) {
      if (w.screen !== 'play' || w.day >= 2) break;
      const inp = fight(w);
      if (w.player.hunger < 55 && (w.inv.berry > 0 || w.inv.shroom > 0)) inp.eat = true;
      stepWorld(w, STEP, inp, null);
    }
    return { screen: w.screen, best: summary(w) };
  }

  throw new Error(`unknown shot: ${name}`);
}
