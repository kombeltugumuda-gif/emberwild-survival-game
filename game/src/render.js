// All canvas drawing: terrain, river, trees, rocks, the player, wolves,
// buildings, fire glow, night darkness, ash storms, the HUD and every screen.
import { CFG, PALETTE } from './config.js';
import { RIVER_X0, RIVER_X1, isNight, nightFactor, nearestFire } from './world.js';

const SERIF = 'Georgia, "Times New Roman", serif';

function bar(ctx, x, y, w, h, frac, fill, label) {
  ctx.fillStyle = PALETTE.hudBg;
  ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  ctx.fillStyle = '#20241f';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px ' + SERIF;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 6, y + h / 2 + 1);
}

function drawTree(ctx, x, y, s) {
  ctx.fillStyle = PALETTE.trunk;
  ctx.fillRect(x - 3 * s, y, 6 * s, 12 * s);
  ctx.fillStyle = PALETTE.tree;
  ctx.beginPath();
  ctx.moveTo(x, y - 34 * s);
  ctx.lineTo(x - 16 * s, y + 2 * s);
  ctx.lineTo(x + 16 * s, y + 2 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.treeLight;
  ctx.beginPath();
  ctx.moveTo(x, y - 26 * s);
  ctx.lineTo(x - 11 * s, y - 2 * s);
  ctx.lineTo(x + 11 * s, y - 2 * s);
  ctx.closePath();
  ctx.fill();
}

function drawRock(ctx, x, y, s) {
  ctx.fillStyle = PALETTE.rockDark;
  ctx.beginPath();
  ctx.ellipse(x, y, 16 * s, 12 * s, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.rock;
  ctx.beginPath();
  ctx.ellipse(x - 3 * s, y - 3 * s, 12 * s, 9 * s, 0.3, 0, Math.PI * 2);
  ctx.fill();
}

function drawBush(ctx, x, y, s, hits) {
  ctx.fillStyle = PALETTE.bush;
  ctx.beginPath();
  ctx.arc(x, y, 15 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x - 10 * s, y + 4 * s, 10 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 10 * s, y + 4 * s, 10 * s, 0, Math.PI * 2);
  ctx.fill();
  if (hits > 0) {
    ctx.fillStyle = PALETTE.berry;
    for (let i = 0; i < hits; i++) {
      const a = (i / 3) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 8 * s, y + Math.sin(a) * 6 * s, 3 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPlayer(ctx, p) {
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.hurtT > 0 && Math.floor(p.hurtT * 12) % 2 === 0) ctx.globalAlpha = 0.45;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak body.
  ctx.fillStyle = PALETTE.player;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.quadraticCurveTo(13, -4, 12, 12);
  ctx.quadraticCurveTo(0, 16, -12, 12);
  ctx.quadraticCurveTo(-13, -4, 0, -14);
  ctx.fill();
  // Hood + face.
  ctx.fillStyle = PALETTE.playerDark;
  ctx.beginPath();
  ctx.arc(0, -8, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2d8a8';
  ctx.beginPath();
  ctx.arc(Math.cos(p.face) * 3, -8 + Math.sin(p.face) * 3, 5.5, 0, Math.PI * 2);
  ctx.fill();
  // Axe, raised while swinging.
  const swing = p.swingT > 0 ? Math.sin((p.swingT / 0.25) * Math.PI) * 0.9 : 0;
  const axeAngle = p.face - 0.7 + swing;
  ctx.strokeStyle = '#7a5a34';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(Math.cos(p.face) * 10, Math.sin(p.face) * 10);
  ctx.lineTo(Math.cos(axeAngle) * 26, Math.sin(axeAngle) * 26);
  ctx.stroke();
  ctx.fillStyle = '#c9c9cf';
  ctx.beginPath();
  ctx.arc(Math.cos(axeAngle) * 26, Math.sin(axeAngle) * 26, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawWolf(ctx, wolf) {
  ctx.save();
  ctx.translate(wolf.x, wolf.y);
  const dir = Math.atan2(0, 1);
  void dir;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 10, 16, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.wolf;
  // Tail.
  ctx.beginPath();
  ctx.ellipse(-20, -2, 10, 4, 0.5, 0, Math.PI * 2);
  ctx.fill();
  // Body.
  ctx.beginPath();
  ctx.ellipse(0, 0, 20, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  // Head.
  ctx.beginPath();
  ctx.arc(18, -3, 9, 0, Math.PI * 2);
  ctx.fill();
  // Ears.
  ctx.beginPath();
  ctx.moveTo(13, -10);
  ctx.lineTo(15, -17);
  ctx.lineTo(19, -10);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(20, -11);
  ctx.lineTo(23, -17);
  ctx.lineTo(25, -10);
  ctx.closePath();
  ctx.fill();
  // Ember eyes.
  ctx.fillStyle = PALETTE.wolfEye;
  ctx.beginPath();
  ctx.arc(21, -5, 2, 0, Math.PI * 2);
  ctx.arc(16, -6, 2, 0, Math.PI * 2);
  ctx.fill();
  // Ember stripe along the back.
  ctx.fillStyle = '#ff7a2e';
  ctx.beginPath();
  ctx.ellipse(-2, -8, 10, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFire(ctx, b, t) {
  const flicker = 1 + Math.sin(t * 9 + b.phase) * 0.12 + Math.sin(t * 23 + b.phase * 2) * 0.06;
  // Stone ring.
  ctx.fillStyle = '#6e6e76';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * 16, b.y + Math.sin(a) * 12, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Glow.
  const glow = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, CFG.FIRE_LIGHT_RADIUS * flicker);
  glow.addColorStop(0, 'rgba(255, 170, 60, 0.5)');
  glow.addColorStop(0.4, 'rgba(255, 130, 40, 0.18)');
  glow.addColorStop(1, 'rgba(255, 130, 40, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(b.x - CFG.FIRE_LIGHT_RADIUS, b.y - CFG.FIRE_LIGHT_RADIUS, CFG.FIRE_LIGHT_RADIUS * 2, CFG.FIRE_LIGHT_RADIUS * 2);
  // Flames.
  ctx.fillStyle = PALETTE.fire;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y - 22 * flicker);
  ctx.quadraticCurveTo(b.x + 10, b.y - 4, b.x + 4, b.y + 4);
  ctx.quadraticCurveTo(b.x - 4, b.y + 4, b.x - 8, b.y - 2);
  ctx.quadraticCurveTo(b.x - 6, b.y - 12, b.x, b.y - 22 * flicker);
  ctx.fill();
  ctx.fillStyle = PALETTE.fireCore;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y - 12 * flicker);
  ctx.quadraticCurveTo(b.x + 5, b.y - 2, b.x, b.y + 4);
  ctx.quadraticCurveTo(b.x - 5, b.y - 2, b.x, b.y - 12 * flicker);
  ctx.fill();
}

export function renderWorld(ctx, w) {
  const cw = CFG.VIEW_W;
  const ch = CFG.VIEW_H;
  const p = w.player;
  const camX = Math.max(0, Math.min(CFG.WORLD_W - cw, p.x - cw / 2));
  const camY = Math.max(0, Math.min(CFG.WORLD_H - ch, p.y - ch / 2));
  ctx.save();
  ctx.translate(-camX, -camY);

  // Grass base + patches.
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(camX, camY, cw, ch);
  for (const patch of w.patches) {
    if (patch.x + patch.r < camX || patch.x - patch.r > camX + cw) continue;
    if (patch.y + patch.r < camY || patch.y - patch.r > camY + ch) continue;
    ctx.fillStyle = patch.shade;
    ctx.beginPath();
    ctx.ellipse(patch.x, patch.y, patch.r, patch.r * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Ash patches.
  for (const a of w.ashPatches) {
    ctx.fillStyle = 'rgba(90, 90, 88, 0.35)';
    ctx.beginPath();
    ctx.ellipse(a.x, a.y, a.r, a.r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // River with banks.
  ctx.fillStyle = PALETTE.riverBank;
  ctx.fillRect(RIVER_X0 - 8, camY, RIVER_X1 - RIVER_X0 + 16, ch);
  ctx.fillStyle = PALETTE.river;
  ctx.fillRect(RIVER_X0, camY, RIVER_X1 - RIVER_X0, ch);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  for (let y = Math.floor(camY / 90) * 90; y < camY + ch; y += 90) {
    ctx.beginPath();
    ctx.moveTo(RIVER_X0 + 22, y + 12);
    ctx.lineTo(RIVER_X0 + 62, y + 12);
    ctx.stroke();
  }

  // Stumps left by felled trees.
  for (const s of w.stumps) {
    ctx.fillStyle = '#6b4a2a';
    ctx.beginPath();
    ctx.arc(s.x, s.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a87c4a';
    ctx.beginPath();
    ctx.arc(s.x, s.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Resources (sorted so nearer things draw over farther ones).
  const drawables = [...w.resources].sort((a, b) => a.y - b.y);
  for (const r of drawables) {
    if (r.x < camX - 60 || r.x > camX + cw + 60 || r.y < camY - 60 || r.y > camY + ch + 60) continue;
    if (r.kind === 'tree') drawTree(ctx, r.x, r.y, r.hits === 3 ? 1 : 0.9);
    else if (r.kind === 'rock') drawRock(ctx, r.x, r.y, 1);
    else if (r.kind === 'bush') drawBush(ctx, r.x, r.y, 1, r.hits);
    else if (r.kind === 'shroom') {
      ctx.fillStyle = '#e8e0d0';
      ctx.fillRect(r.x - 2, r.y, 4, 8);
      ctx.fillStyle = PALETTE.mushroom;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 8, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(r.x - 3, r.y - 4, 1.5, 0, Math.PI * 2);
      ctx.arc(r.x + 3, r.y - 5, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (r.kind === 'fiber') {
      ctx.strokeStyle = PALETTE.fiber;
      ctx.lineWidth = 2;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(r.x + i * 4, r.y + 6);
        ctx.quadraticCurveTo(r.x + i * 5, r.y - 6, r.x + i * 7, r.y - 12);
        ctx.stroke();
      }
    }
  }

  // Buildings.
  for (const b of w.buildings) {
    if (b.kind === 'fire') drawFire(ctx, b, w.elapsed);
    else if (b.kind === 'spikes') {
      ctx.fillStyle = '#8a6a3a';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, 18, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d8d8de';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(b.x + i * 10 - 4, b.y + 6);
        ctx.lineTo(b.x + i * 10, b.y - 12);
        ctx.lineTo(b.x + i * 10 + 4, b.y + 6);
        ctx.closePath();
        ctx.fill();
      }
    } else if (b.kind === 'shelter') {
      ctx.fillStyle = '#7a5a34';
      ctx.fillRect(b.x - 26, b.y - 20, 52, 6);
      ctx.fillStyle = '#4a6b34';
      ctx.beginPath();
      ctx.moveTo(b.x - 28, b.y - 20);
      ctx.lineTo(b.x + 28, b.y - 20);
      ctx.lineTo(b.x + 20, b.y + 14);
      ctx.lineTo(b.x - 20, b.y + 14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#5a3d24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(b.x - 24, b.y - 18);
      ctx.lineTo(b.x - 24, b.y + 14);
      ctx.moveTo(b.x + 24, b.y - 18);
      ctx.lineTo(b.x + 24, b.y + 14);
      ctx.stroke();
    }
  }

  for (const wolf of w.wolves) drawWolf(ctx, wolf);
  drawPlayer(ctx, p);

  // Night darkness: a cool wash that deepens away from the player.
  const nf = nightFactor(w);
  if (nf > 0) {
    const g = ctx.createRadialGradient(p.x, p.y, 60, p.x, p.y, 560);
    g.addColorStop(0, `rgba(8, 14, 34, ${0.25 * nf})`);
    g.addColorStop(1, `rgba(8, 14, 34, ${0.62 * nf})`);
    ctx.fillStyle = g;
    ctx.fillRect(camX, camY, cw, ch);
  }

  // Ash storm: grey wash + drifting ash flecks.
  if (w.storm.active) {
    ctx.fillStyle = 'rgba(120, 118, 112, 0.22)';
    ctx.fillRect(camX, camY, cw, ch);
    ctx.fillStyle = 'rgba(220, 215, 200, 0.8)';
    for (let i = 0; i < 90; i++) {
      const sx = ((i * 173 + w.elapsed * (30 + (i % 5) * 12)) % (cw + 40)) + camX - 20;
      const sy = ((i * 311 + w.elapsed * 55) % (ch + 40)) + camY - 20;
      ctx.fillRect(sx, sy, 2.5, 2.5);
    }
  }

  ctx.restore();

  drawHud(ctx, w);
  if (w.screen === 'title') drawTitle(ctx, w);
  else if (w.screen === 'pause') drawCenterPanel(ctx, 'PAUSED', 'Press P to keep surviving');
  else if (w.screen === 'over') {
    drawCenterPanel(ctx, 'YOU DID NOT SURVIVE', `You fell on day ${w.day} of 5 — the valley keeps your fire.\nPress R to try again`);
  } else if (w.screen === 'win') {
    drawCenterPanel(ctx, 'DAWN OF DAY 5 — YOU SURVIVED', 'Five days in Emberwild, and the valley is yours.\nWolves beaten: ' + w.wolvesBeaten + ' · Press R to play again');
  }
}

function drawHud(ctx, w) {
  const p = w.player;
  ctx.textBaseline = 'alphabetic';
  // Top-left stat bars.
  bar(ctx, 16, 16, 220, 18, p.hp / 100, '#d94f3d', `HEALTH ${Math.ceil(p.hp)}`);
  bar(ctx, 16, 42, 220, 18, p.hunger / 100, '#e8a13a', `HUNGER ${Math.ceil(p.hunger)}`);
  bar(ctx, 16, 68, 220, 18, p.warmth / 100, '#5aa9e8', `WARMTH ${Math.ceil(p.warmth)}`);
  ctx.fillStyle = PALETTE.hudBg;
  ctx.fillRect(12, 94, 228, 24);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 14px ' + SERIF;
  ctx.textAlign = 'left';
  ctx.fillText(`Day ${w.day} of 5 — survive to dawn`, 16, 111);

  // Top-centre day/night dial.
  const cx = CFG.VIEW_W / 2;
  const cy = 34;
  ctx.fillStyle = PALETTE.hudBg;
  ctx.beginPath();
  ctx.arc(cx, cy, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f2e8c9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 26, 0, Math.PI * 2);
  ctx.stroke();
  const frac = w.time / CFG.DAY_LENGTH;
  const ang = -Math.PI / 2 + frac * Math.PI * 2;
  const mx = cx + Math.cos(ang) * 26;
  const my = cy + Math.sin(ang) * 26;
  ctx.fillStyle = isNight(w) ? '#d8d8e8' : '#ffd94d';
  ctx.beginPath();
  ctx.arc(mx, my, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 14px ' + SERIF;
  ctx.textAlign = 'center';
  ctx.fillText(isNight(w) ? 'NIGHT' : 'DAY', cx, cy + 48);

  // Top-right wolves + built.
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.hudBg;
  ctx.fillRect(CFG.VIEW_W - 268, 12, 256, 46);
  ctx.fillStyle = '#ff9a5a';
  ctx.font = 'bold 15px ' + SERIF;
  ctx.fillText(`Wolves beaten: ${w.wolvesBeaten}`, CFG.VIEW_W - 20, 30);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '14px ' + SERIF;
  ctx.fillText(`Built: ${w.built.fires} fires  ${w.built.spikes} spikes  ${w.built.shelters} shelters`, CFG.VIEW_W - 20, 50);

  // Bottom-centre inventory.
  const items = [
    ['WOOD', w.inv.wood],
    ['STONE', w.inv.stone],
    ['BERRY', w.inv.berry],
    ['SHROOM', w.inv.shroom],
    ['FIBER', w.inv.fiber],
  ];
  const slotW = 104;
  const totalW = items.length * slotW + (items.length - 1) * 8;
  let sx = (CFG.VIEW_W - totalW) / 2;
  const sy = CFG.VIEW_H - 52;
  ctx.textAlign = 'left';
  for (const [name, count] of items) {
    ctx.fillStyle = PALETTE.hudBg;
    ctx.fillRect(sx, sy, slotW, 36);
    ctx.strokeStyle = 'rgba(242, 232, 201, 0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx, sy, slotW, 36);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 13px ' + SERIF;
    ctx.fillText(name, sx + 8, sy + 22);
    ctx.textAlign = 'right';
    ctx.fillText('x' + count, sx + slotW - 8, sy + 22);
    ctx.textAlign = 'left';
    sx += slotW + 8;
  }

  // Bottom-left build hints.
  ctx.fillStyle = PALETTE.hudBg;
  ctx.fillRect(12, CFG.VIEW_H - 58, 330, 46);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '13px ' + SERIF;
  ctx.fillText('1 Campfire (5 wood 3 stone)   2 Spikes (4 wood)', 18, CFG.VIEW_H - 40);
  ctx.fillText('4 Lean-to (8 wood 4 fiber)   3 Eat   E Gather', 18, CFG.VIEW_H - 22);

  // Centre toasts.
  ctx.textAlign = 'center';
  ctx.font = 'bold 17px ' + SERIF;
  const visible = w.toasts.filter((t) => t.until > w.elapsed);
  visible.forEach((t, i) => {
    const ty = 120 + i * 26;
    ctx.fillStyle = 'rgba(12, 18, 12, 0.78)';
    const tw = ctx.measureText(t.text).width + 24;
    ctx.fillRect(CFG.VIEW_W / 2 - tw / 2, ty - 18, tw, 26);
    ctx.fillStyle = '#ffd94d';
    ctx.fillText(t.text, CFG.VIEW_W / 2, ty);
  });
}

function drawCenterPanel(ctx, title, body) {
  ctx.fillStyle = 'rgba(10, 16, 10, 0.72)';
  ctx.fillRect(0, 0, CFG.VIEW_W, CFG.VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.title;
  ctx.font = 'bold 44px ' + SERIF;
  ctx.fillText(title, CFG.VIEW_W / 2, CFG.VIEW_H / 2 - 30);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '18px ' + SERIF;
  for (const [i, line] of body.split('\n').entries()) {
    ctx.fillText(line, CFG.VIEW_W / 2, CFG.VIEW_H / 2 + 14 + i * 28);
  }
}

function drawTitle(ctx, w) {
  ctx.fillStyle = 'rgba(10, 16, 10, 0.78)';
  ctx.fillRect(0, 0, CFG.VIEW_W, CFG.VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.title;
  ctx.font = 'bold 84px ' + SERIF;
  ctx.fillText('EMBERWILD', CFG.VIEW_W / 2, 250);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '20px ' + SERIF;
  ctx.fillText('Survive the long night in the ash valley.', CFG.VIEW_W / 2, 300);
  ctx.fillText('Gather wood and stone by day. Build a campfire before dark.', CFG.VIEW_W / 2, 332);
  ctx.fillText('The ember wolves hunt at night — and hunger never sleeps.', CFG.VIEW_W / 2, 364);
  ctx.font = '18px ' + SERIF;
  ctx.fillText('WASD move · Mouse / Space swing axe · E gather · 1/2/4 build · 3 eat', CFG.VIEW_W / 2, 424);
  ctx.fillText('Press SPACE or click to begin', CFG.VIEW_W / 2, 470);
  ctx.fillText('Survive 5 days to win', CFG.VIEW_W / 2, 502);
  void w;
}
