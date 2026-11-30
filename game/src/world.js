// Emberwild world: generation, day/night clock, survival rules, gathering,
// building, wolves and ash storms. Pure logic — no canvas, no DOM here.
import { CFG } from './config.js';
import { makeRng } from './random.js';

export const RIVER_X0 = 1560;
export const RIVER_X1 = 1660;

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createWorld(seed) {
  const rng = makeRng(seed);
  const w = {
    seed,
    rng,
    screen: 'title',
    day: 1,
    time: 0, // seconds into the current day, 0..DAY_LENGTH
    elapsed: 0,
    player: {
      x: 1100, y: 960, face: -Math.PI / 2,
      hp: 100, hunger: 100, warmth: 100,
      swingT: 0, swingCd: 0, gatherCd: 0, hurtT: 0,
    },
    inv: { wood: 0, stone: 0, berry: 0, shroom: 0, fiber: 0 },
    resources: [],
    bushes: [], // remembered bush spots so they regrow at dawn
    stumps: [],
    wolves: [],
    buildings: [],
    storm: { active: false, t: 0, scheduledAt: -1, rolled: false },
    toasts: [],
    wolvesBeaten: 0,
    built: { fires: 0, spikes: 0, shelters: 0 },
    stats: { gathered: 0, swings: 0, eaten: 0 },
    stormRolledForDay: 1,
    growled: false,
  };

  // Terrain decoration patches, decided once at generation.
  w.patches = [];
  for (let i = 0; i < 160; i++) {
    w.patches.push({
      x: rng.range(0, CFG.WORLD_W), y: rng.range(0, CFG.WORLD_H),
      r: rng.range(30, 110), shade: rng.pick(['#476b35', '#335027', '#4a6b34', '#2f4d24']),
    });
  }
  w.ashPatches = [];
  for (let i = 0; i < 26; i++) {
    w.ashPatches.push({ x: rng.range(0, CFG.WORLD_W), y: rng.range(0, CFG.WORLD_H), r: rng.range(40, 130) });
  }

  const clearOfRiver = (x) => x < RIVER_X0 - 60 || x > RIVER_X1 + 60;
  const place = (kind, count, minR) => {
    const list = [];
    let guard = 0;
    while (list.length < count && guard++ < count * 40) {
      const x = rng.range(60, CFG.WORLD_W - 60);
      const y = rng.range(60, CFG.WORLD_H - 60);
      if (!clearOfRiver(x)) continue;
      if (dist(x, y, w.player.x, w.player.y) < 120) continue;
      if (list.some((o) => dist(x, y, o.x, o.y) < minR)) continue;
      list.push({ kind, x, y, hits: 3, maxHits: 3, phase: rng.range(0, Math.PI * 2) });
    }
    return list;
  };

  w.resources.push(...place('tree', CFG.COUNTS.trees, 55));
  w.resources.push(...place('rock', CFG.COUNTS.rocks, 55));
  const bushes = place('bush', CFG.COUNTS.bushes, 60);
  w.resources.push(...bushes);
  w.bushes = bushes.map((b) => ({ x: b.x, y: b.y }));
  w.resources.push(...place('shroom', CFG.COUNTS.mushrooms, 50));
  w.resources.push(...place('fiber', CFG.COUNTS.fiber, 40));
  return w;
}

export function isNight(w) {
  return w.time >= CFG.DAY_END;
}

// 0 = full daylight, 1 = deep night (ramps at dusk and dawn).
export function nightFactor(w) {
  const t = w.time;
  if (t < 44) return 0;
  if (t < 52) return (t - 44) / 8;
  if (t < 68) return 1;
  return 1 - (t - 68) / 7;
}

export function nearestFire(w) {
  let best = null;
  let bestD = Infinity;
  for (const b of w.buildings) {
    if (b.kind !== 'fire') continue;
    const d = dist(w.player.x, w.player.y, b.x, b.y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return { fire: best, d: bestD };
}

export function inShelter(w) {
  return w.buildings.some(
    (b) => b.kind === 'shelter' && dist(w.player.x, w.player.y, b.x, b.y) < 70,
  );
}

export function addToast(w, text) {
  w.toasts.push({ text, until: w.elapsed + 4 });
  if (w.toasts.length > 3) w.toasts.shift();
}

export function nearestResource(w, kinds) {
  let best = null;
  let bestD = Infinity;
  for (const r of w.resources) {
    if (kinds && !kinds.includes(r.kind)) continue;
    const d = dist(w.player.x, w.player.y, r.x, r.y);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return { node: best, d: bestD };
}

function hitResource(w, node, audio) {
  node.hits -= 1;
  const gain = { tree: 'wood', rock: 'stone', bush: 'berry', shroom: 'shroom', fiber: 'fiber' }[node.kind];
  w.inv[gain] += 1;
  w.stats.gathered += 1;
  if (audio) audio.playPickup();
  if (node.hits <= 0) {
    w.resources = w.resources.filter((r) => r !== node);
    if (node.kind === 'tree') w.stumps.push({ x: node.x, y: node.y });
    if (node.kind === 'bush') addToast(w, 'Bush picked clean — it regrows at dawn');
  }
}

export function tryGather(w, audio) {
  const p = w.player;
  if (p.gatherCd > 0) return false;
  const { node, d } = nearestResource(w);
  if (!node || d > CFG.GATHER_RANGE) return false;
  p.gatherCd = CFG.GATHER_COOLDOWN;
  hitResource(w, node, audio);
  return true;
}

export function trySwing(w, audio) {
  const p = w.player;
  if (p.swingCd > 0) return false;
  p.swingCd = CFG.AXE_COOLDOWN;
  p.swingT = 0.25;
  w.stats.swings += 1;
  if (audio) audio.playChop();
  let hitSomething = false;
  for (const r of [...w.resources]) {
    if (r.kind !== 'tree' && r.kind !== 'rock') continue;
    const d = dist(p.x, p.y, r.x, r.y);
    if (d > CFG.AXE_RANGE + 14) continue;
    const ang = Math.atan2(r.y - p.y, r.x - p.x);
    // Point-blank (on top of the player) always connects — atan2(0,0) has no aim.
    if (d >= 20 && Math.abs(angleDiff(ang, p.face)) > CFG.AXE_ARC / 2) continue;
    hitResource(w, r, audio);
    hitSomething = true;
  }
  for (const wolf of [...w.wolves]) {
    const d = dist(p.x, p.y, wolf.x, wolf.y);
    if (d > CFG.AXE_RANGE + 16) continue;
    const ang = Math.atan2(wolf.y - p.y, wolf.x - p.x);
    if (d >= 20 && Math.abs(angleDiff(ang, p.face)) > CFG.AXE_ARC / 2) continue;
    wolf.hp -= CFG.AXE_DAMAGE;
    wolf.x += Math.cos(ang) * 26;
    wolf.y += Math.sin(ang) * 26;
    hitSomething = true;
    if (wolf.hp <= 0) killWolf(w, wolf, audio);
  }
  return hitSomething;
}

function killWolf(w, wolf, audio) {
  w.wolves = w.wolves.filter((x) => x !== wolf);
  w.wolvesBeaten += 1;
  w.inv.fiber += 2;
  addToast(w, 'Ember wolf beaten! +2 fiber');
  if (audio) audio.playPickup();
}

export function canAfford(w, kind) {
  const cost = CFG.COSTS[kind];
  return Object.entries(cost).every(([k, v]) => w.inv[k] >= v);
}

export function tryBuild(w, kind, audio) {
  if (!canAfford(w, kind)) {
    const cost = CFG.COSTS[kind];
    const need = Object.entries(cost).map(([k, v]) => `${v} ${k}`).join(' + ');
    addToast(w, `Need ${need} for that`);
    return false;
  }
  const cost = CFG.COSTS[kind];
  for (const [k, v] of Object.entries(cost)) w.inv[k] -= v;
  const p = w.player;
  const bx = p.x + Math.cos(p.face) * 44;
  const by = p.y + Math.sin(p.face) * 44;
  w.buildings.push({ kind, x: bx, y: by, phase: w.rng.range(0, Math.PI * 2) });
  if (kind === 'fire') {
    w.built.fires += 1;
    addToast(w, 'Campfire lit — the dark keeps its distance');
  } else if (kind === 'spikes') {
    w.built.spikes += 1;
    addToast(w, 'Spike trap set');
  } else {
    w.built.shelters += 1;
    addToast(w, 'Lean-to raised — shelter from the cold night');
  }
  if (audio) audio.playBuild();
  return true;
}

export function tryEat(w, audio) {
  const p = w.player;
  if (w.inv.berry > 0) {
    w.inv.berry -= 1;
    p.hunger = Math.min(100, p.hunger + CFG.BERRY_FOOD);
    w.stats.eaten += 1;
    if (audio) audio.playEat();
    return true;
  }
  if (w.inv.shroom > 0) {
    w.inv.shroom -= 1;
    p.hunger = Math.min(100, p.hunger + CFG.SHROOM_FOOD);
    w.stats.eaten += 1;
    if (audio) audio.playEat();
    return true;
  }
  addToast(w, 'Nothing to eat — gather berries or mushrooms');
  return false;
}

function spawnWolves(w, audio) {
  const count = 1 + w.day;
  const p = w.player;
  for (let i = 0; i < count; i++) {
    // Spawn at a map edge, preferring an edge point within reach of the player
    // so the threat arrives while the night is still young.
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 12; attempt++) {
      const edge = w.rng.int(0, 3);
      if (edge === 0) { x = w.rng.range(40, CFG.WORLD_W - 40); y = 40; }
      else if (edge === 1) { x = w.rng.range(40, CFG.WORLD_W - 40); y = CFG.WORLD_H - 40; }
      else if (edge === 2) { x = 40; y = w.rng.range(40, CFG.WORLD_H - 40); }
      else { x = CFG.WORLD_W - 40; y = w.rng.range(40, CFG.WORLD_H - 40); }
      if (dist(x, y, p.x, p.y) < 900) break;
    }
    w.wolves.push({ x, y, hp: CFG.WOLF_HP, biteCd: 0, slowT: 0, phase: w.rng.range(0, Math.PI * 2) });
  }
  addToast(w, 'Night falls — the ember wolves hunt');
  if (audio) audio.playGrowl();
  w.growled = true;
}

function advanceDay(w, audio) {
  w.day += 1;
  w.time = 0;
  w.growled = false;
  w.storm.active = false;
  // Bushes regrow at dawn.
  for (const spot of w.bushes) {
    if (!w.resources.some((r) => r.kind === 'bush' && dist(r.x, r.y, spot.x, spot.y) < 2)) {
      w.resources.push({ kind: 'bush', x: spot.x, y: spot.y, hits: 3, maxHits: 3, phase: w.rng.range(0, Math.PI * 2) });
    }
  }
  for (const r of w.resources) if (r.kind === 'bush') r.hits = r.maxHits;
  if (w.day >= CFG.TOTAL_DAYS) {
    // Dawn of day 5: four nights survived, the game is won.
    w.screen = 'win';
    if (audio) audio.playWin();
    return;
  }
  addToast(w, `Dawn of day ${w.day} — you survived the night`);
  // Ash storm roll from day 2 on: 30% chance, at a random time of day.
  if (w.day >= 2) {
    if (w.rng.next() < 0.3) {
      w.storm.scheduledAt = w.rng.range(10, 45);
      w.storm.rolled = true;
    } else {
      w.storm.scheduledAt = -1;
    }
  }
}

// inp: { mx, my, swing, gather, build: 'fire'|'spikes'|'shelter'|null, eat,
//        faceX, faceY } — face is a world-space point the player looks toward.
export function stepWorld(w, dt, inp, audio) {
  if (w.screen !== 'play') return;
  const p = w.player;
  w.elapsed += dt;
  const wasNight = isNight(w);
  w.time += dt;
  if (w.time >= CFG.DAY_LENGTH) advanceDay(w, audio);
  if (w.screen !== 'play') return;
  const night = isNight(w);
  if (night && !wasNight) spawnWolves(w, audio);

  // Ash storm timing.
  if (w.storm.scheduledAt > 0 && !w.storm.active && w.time >= w.storm.scheduledAt) {
    w.storm.active = true;
    w.storm.t = 20;
    addToast(w, 'Ash storm! Find warmth');
  }
  if (w.storm.active) {
    w.storm.t -= dt;
    if (w.storm.t <= 0) {
      w.storm.active = false;
      addToast(w, 'The ash settles');
    }
  }

  // Movement.
  const mx = inp.mx || 0;
  const my = inp.my || 0;
  if (mx !== 0 || my !== 0) {
    const len = Math.hypot(mx, my) || 1;
    const nx = p.x + (mx / len) * CFG.PLAYER_SPEED * dt;
    const ny = p.y + (my / len) * CFG.PLAYER_SPEED * dt;
    p.x = Math.max(24, Math.min(CFG.WORLD_W - 24, nx));
    p.y = Math.max(24, Math.min(CFG.WORLD_H - 24, ny));
    // The river is too deep to wade: slide along its banks.
    if (p.x > RIVER_X0 - 14 && p.x < RIVER_X1 + 14) {
      p.x = nx < (RIVER_X0 + RIVER_X1) / 2 ? RIVER_X0 - 14 : RIVER_X1 + 14;
    }
    p.face = Math.atan2(my, mx);
  }
  if (inp.faceX !== undefined && inp.faceY !== undefined) {
    const dx = inp.faceX - p.x;
    const dy = inp.faceY - p.y;
    if (Math.hypot(dx, dy) > 1) p.face = Math.atan2(dy, dx);
  }

  // Cooldowns.
  p.swingCd = Math.max(0, p.swingCd - dt);
  p.gatherCd = Math.max(0, p.gatherCd - dt);
  p.swingT = Math.max(0, p.swingT - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);

  if (inp.swing) trySwing(w, audio);
  if (inp.gather) tryGather(w, audio);
  if (inp.build) tryBuild(w, inp.build, audio);
  if (inp.eat) tryEat(w, audio);

  // Survival drains.
  const { fire, d: fireD } = nearestFire(w);
  const nearFire = fire && fireD < CFG.FIRE_WARMTH_RADIUS;
  const sheltered = inShelter(w);
  p.hunger = Math.max(0, p.hunger - CFG.HUNGER_DRAIN * dt);
  if (night && !nearFire && !sheltered) {
    p.warmth = Math.max(0, p.warmth - CFG.WARMTH_NIGHT_DRAIN * dt);
  } else if (nearFire) {
    p.warmth = Math.min(100, p.warmth + CFG.WARMTH_FIRE_RESTORE * dt);
  }
  if (w.storm.active && !nearFire) {
    p.warmth = Math.max(0, p.warmth - CFG.WARMTH_STORM_DRAIN * dt);
  }
  if (audio) audio.setNearFire(!!nearFire);

  // Health.
  if (p.hunger <= 0) p.hp -= CFG.HEALTH_STARVE_DRAIN * dt;
  if (p.warmth <= 0) p.hp -= CFG.HEALTH_FREEZE_DRAIN * dt;
  if (p.hunger > 30 && p.warmth > 30 && p.hp > 0) {
    p.hp = Math.min(100, p.hp + CFG.HEALTH_REGEN * dt);
  }
  if (p.hp <= 0) {
    p.hp = 0;
    w.screen = 'over';
    if (audio) audio.playLose();
    return;
  }

  // Wolves: chase, keep away from fire, bite, step on spikes.
  for (const wolf of [...w.wolves]) {
    wolf.biteCd = Math.max(0, wolf.biteCd - dt);
    wolf.slowT = Math.max(0, wolf.slowT - dt);
    const d = dist(wolf.x, wolf.y, p.x, p.y);
    // Spike traps.
    for (const b of [...w.buildings]) {
      if (b.kind !== 'spikes') continue;
      if (dist(wolf.x, wolf.y, b.x, b.y) < CFG.SPIKE_RADIUS + 10) {
        wolf.hp -= CFG.SPIKE_DAMAGE;
        wolf.slowT = 3;
        w.buildings = w.buildings.filter((x) => x !== b);
        w.built.spikes = Math.max(0, w.built.spikes - 1);
        if (wolf.hp <= 0) {
          killWolf(w, wolf, audio);
          break;
        }
      }
    }
    if (!w.wolves.includes(wolf)) continue;
    // Fire keep-out: stop at the edge of the fire's keep-out ring.
    let tx = p.x;
    let ty = p.y;
    if (fire) {
      const fd = dist(wolf.x, wolf.y, fire.x, fire.y);
      if (fd < CFG.WOLF_FIRE_KEEPOUT) {
        const away = Math.atan2(wolf.y - fire.y, wolf.x - fire.x);
        tx = fire.x + Math.cos(away) * (CFG.WOLF_FIRE_KEEPOUT + 30);
        ty = fire.y + Math.sin(away) * (CFG.WOLF_FIRE_KEEPOUT + 30);
      }
    }
    const dx = tx - wolf.x;
    const dy = ty - wolf.y;
    const dd = Math.hypot(dx, dy) || 1;
    const speed = wolf.slowT > 0 ? CFG.WOLF_SPEED * 0.5 : CFG.WOLF_SPEED;
    wolf.x += (dx / dd) * speed * dt;
    wolf.y += (dy / dd) * speed * dt;
    wolf.x = Math.max(20, Math.min(CFG.WORLD_W - 20, wolf.x));
    wolf.y = Math.max(20, Math.min(CFG.WORLD_H - 20, wolf.y));
    const biteD = dist(wolf.x, wolf.y, p.x, p.y);
    if (biteD < 32 && wolf.biteCd <= 0) {
      wolf.biteCd = CFG.WOLF_BITE_COOLDOWN;
      p.hp -= CFG.WOLF_BITE;
      p.hurtT = 0.4;
      if (audio) audio.playHurt();
      if (p.hp <= 0) {
        p.hp = 0;
        w.screen = 'over';
        if (audio) audio.playLose();
        return;
      }
    }
  }

  // Toast expiry.
  w.toasts = w.toasts.filter((t) => t.until > w.elapsed);
}
