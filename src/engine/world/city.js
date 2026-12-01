import * as THREE from 'three';
import { DEG, LAND_Y } from '../config.js';
import { clamp } from '../math.js';
import { mulberry32 } from '../noise.js';
import { riverS, heightAt } from './terrain.js';
import { nearRoad } from './layout.js';
import { Batch } from './batch.js';
import { makeViaduct } from './structures.js';
import { CELL } from './roadAtlas.js';
import { lamp, treeSmall, bench, car } from './props.js';
import { signMesh } from './textures.js';
import { HALL, buildShmsHall } from './shmsHall.js';
import { AV, buildAorvis } from './aorvisHall.js';
import { ATS, buildAts } from './atsHall.js';
import { TAX, buildTaxHall } from './taxHall.js';
import { buildTownHall } from './townHall.js';
import { buildBiz } from './bizHall.js';
import { hash2, shopFront, porchLight } from './cityLights.js';

// street grid ------------------------------------------------------
const XS = [-108, -72, -36, 0, 36, 72, 108];
const XW = [6, 6, 6, 12, 6, 6, 6]; // x = 0 is the main avenue
const ZS = [42, 78, 114, 150, 186, 222];
const ZW = [6, 6, 14, 6, 6, 6]; // z = 114 is the boulevard under the highway

export const CITY_GRID = { XS, XW, ZS, ZW };
const INFILL_CORNERS = [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];
/** how many extra buildings the infill pass put up (set while the city is built) */
export const CITY_INFILL = { count: 0 };
// the elevated road: a level deck over x = -flat .. flat, then a long approach ramp each way down to the street level (7 m of rise in 94 m: 7.9 % at its steepest, vertical curves at both ends).
// The ramps stand on piers (an open viaduct) so the cross streets and the ring road pass under them; the piers sit clear of the cross streets (x = +-72, +-108).
export const HIGHWAY = { z: 114, H: 8.6, flat: 50, ramp: 94, w: 12, piers: [14, 28, 42, 54, 68, 82] };

/** is (x,z) inside the flat, drawn part of the city? */
export function inCity(x, z, pad = 0) {
  const r = Math.hypot(x, z);
  if (r < 31 || r > 226) return false;
  if ((Math.abs(Math.atan2(x, z)) / DEG) > 38) return false;
  return riverS(x, z) > 9 + pad;
}

const ASPH = 0x3b3d42, LINE = 0xece8d8, YEL = 0xe8b92e, WALK = 0xc2bfb6, GRASS = 0x6aa357;
const PALETTE = [0xdacbb5, 0xc9b8a0, 0xb7bec6, 0xa7b1ba, 0xd3d8dc, 0xb7593f, 0x9c6c54, 0xe2dacb, 0x8fa5b5, 0xc7c0b2];
const CAR_COLORS = [0xc0392b, 0x2471a3, 0xf4d03f, 0xecf0f1, 0x2c3e50, 0x27ae60, 0xe67e22, 0x7f8c8d];

export function buildCity(ctx) {
  const rngMain = mulberry32(2024), rng = rngMain;
  const { col, flats } = ctx;
  const B = ctx.b.city;
  const Y = LAND_Y;

  // ---- roads ---------------------------------------------------
  // a street piece is drawn only where it lies inside the city, clear of the ring / spoke roads (so two asphalt ribbons never overlap or
  // z-fight), and as part of a run long enough to be a real street (no little stubs poking out at the edge). The main avenue and the
  // boulevard under the highway are always kept whole.
  const trimRuns = (flags, min) => { const out = flags.slice(); for (let a = 0; a < flags.length;) { if (!flags[a]) { a++; continue; } let b = a; while (b < flags.length && flags[b]) b++; if (b - a < min) for (let k = a; k < b; k++) out[k] = false; a = b; } return out; };
  const vOk = XS.map((xv, i) => { const f = []; for (let z = 30; z < 232; z += 6) f.push(inCity(xv, z + 3) && (i === 3 || nearRoad(xv, z + 3) > XW[i] / 2 + 0.6)); return trimRuns(f, i === 3 ? 1 : 4); });
  const hOk = ZS.map((zv, j) => { const f = []; for (let x = -114; x < 114; x += 6) f.push(inCity(x + 3, zv) && (j === 2 || nearRoad(x + 3, zv) > ZW[j] / 2 + 0.6)); return trimRuns(f, j === 2 ? 1 : 4); });
  for (let i = 0; i < XS.length; i++) {
    for (let z = 30, k = 0; z < 232; z += 6, k++) {
      if (vOk[i][k]) flats.road.rect(XS[i] - XW[i] / 2, z, XS[i] + XW[i] / 2, z + 6, Y + 0.05, ASPH);
    }
  }
  for (let j = 0; j < ZS.length; j++) {
    for (let x = -114, k = 0; x < 114; x += 6, k++) {
      if (hOk[j][k]) flats.road.rect(x, ZS[j] - ZW[j] / 2, x + 6, ZS[j] + ZW[j] / 2, Y + 0.05, ASPH);
    }
  }
  // lane markings
  const inIntersection = (x, z) => {
    for (let i = 0; i < XS.length; i++) if (Math.abs(x - XS[i]) < XW[i] / 2 + 1.2) return true;
    for (let j = 0; j < ZS.length; j++) if (Math.abs(z - ZS[j]) < ZW[j] / 2 + 1.2) return true;
    return false;
  };
  for (let i = 0; i < XS.length; i++) {
    for (let z = 32; z < 230; z += 6) {
      if (!inCity(XS[i], z + 1.5, 1) || !vOk[i][Math.floor((z - 30) / 6)]) continue;
      if (ZS.some((q, j) => Math.abs(z + 1.5 - q) < ZW[j] / 2 + 1.5)) continue;
      flats.mark.rect(XS[i] - 0.1, z, XS[i] + 0.1, z + 3, Y + 0.07, i === 3 ? YEL : LINE);
    }
  }
  for (let j = 0; j < ZS.length; j++) {
    for (let x = -112; x < 112; x += 6) {
      if (!inCity(x + 1.5, ZS[j], 1) || !hOk[j][Math.floor((x + 114) / 6)]) continue;
      if (XS.some((q, i) => Math.abs(x + 1.5 - q) < XW[i] / 2 + 1.5)) continue;
      flats.mark.rect(x, ZS[j] - 0.1, x + 3, ZS[j] + 0.1, Y + 0.07, j === 2 ? YEL : LINE);
    }
  }
  // crosswalks
  for (let i = 0; i < XS.length; i++) {
    for (let j = 0; j < ZS.length; j++) {
      if (!inCity(XS[i], ZS[j], 2) || !vOk[i][Math.floor((ZS[j] - 30) / 6)] || !hOk[j][Math.floor((XS[i] + 114) / 6)]) continue;
      const hx = XW[i] / 2, hz = ZW[j] / 2;
      for (let k = -hx + 0.6; k < hx - 0.3; k += 1.0) {
        for (const sg of [-1, 1]) flats.mark.rect(XS[i] + k, ZS[j] + sg * (hz + 1.8), XS[i] + k + 0.5, ZS[j] + sg * (hz + 0.4), Y + 0.07, LINE);
      }
      for (let k = -hz + 0.6; k < hz - 0.3; k += 1.0) {
        for (const sg of [-1, 1]) flats.mark.rect(XS[i] + sg * (hx + 0.4), ZS[j] + k, XS[i] + sg * (hx + 1.8), ZS[j] + k + 0.5, Y + 0.07, LINE);
      }
    }
  }

  // ---- blocks: sidewalks + buildings ---------------------------------
  const winMat = ctx.windowMat;
  const BLD = ctx.buildings; // Batch with uv
  const hq = { cx: 21, cz: 168, s: 24 };
  const tiers = [];

  const addBuilding = (cx, cz, w, d, h, color, rng = rngMain) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const uo = Math.floor(rng() * 4) / 4;
    for (let v = 0; v < uv.count; v++) {
      const face = Math.floor(v / 4);
      const u0 = uv.getX(v), v0 = uv.getY(v);
      if (face === 0 || face === 1) uv.setXY(v, u0 * (d / 12) + uo, v0 * (h / 14.4));
      else if (face === 4 || face === 5) uv.setXY(v, u0 * (w / 12) + uo, v0 * (h / 14.4));
      else uv.setXY(v, 0.004, 0.004);
    }
    const m = new THREE.Matrix4().makeTranslation(cx, Y + h / 2, cz);
    BLD.add(g, m, color, 0.05);
    col.addBox(cx, cz, w / 2, d / 2, 0, -10, Y + h);
    // a lit shop front on the wall that faces the nearest street (its own hash: the build's random stream is untouched)
    const hh = hash2(cx, cz);
    if (hh < 0.78) {
      let bi = 0, bx = 1e9, bj = 0, bz = 1e9;
      XS.forEach((xv, i) => { const e = Math.abs(cx - xv) - XW[i] / 2; if (e < bx) { bx = e; bi = i; } });
      ZS.forEach((zv, j) => { const e = Math.abs(cz - zv) - ZW[j] / 2; if (e < bz) { bz = e; bj = j; } });
      const alongX = bx <= bz;
      shopFront(ctx, { cx, cz, v: alongX ? w / 2 : d / 2, width: alongX ? d : w, y0: Y, ry: alongX ? (XS[bi] > cx ? Math.PI / 2 : -Math.PI / 2) : (ZS[bj] > cz ? 0 : Math.PI), h: hash2(cz, cx) });
    }
    // roof
    const top = Y + h;
    B.box(cx, top + 0.25, cz, w + 0.5, 0.5, d + 0.5, 0x8d8a82);
    const n = 1 + Math.floor(rng() * 3);
    for (let k = 0; k < n; k++) {
      const rx = cx + (rng() - 0.5) * (w - 4), rz = cz + (rng() - 0.5) * (d - 4);
      if (rng() < 0.5) B.box(rx, top + 1.2, rz, 2.4, 1.4, 2.0, 0xb5b8bb);
      else { B.cyl(rx, top + 2.0, rz, 1.3, 1.3, 2.4, 0x8a6a45, 10); B.cone(rx, top + 3.7, rz, 1.5, 1.0, 0x5d4630, 10); }
    }
    if (h > 40) B.cyl(cx, top + 5, cz, 0.08, 0.14, 9, 0xcfcfcf, 5);
  };

  let buildBizDone = false;
  for (let i = 0; i < XS.length - 1; i++) {
    for (let j = 0; j < ZS.length - 1; j++) {
      const x0 = XS[i] + XW[i] / 2, x1 = XS[i + 1] - XW[i + 1] / 2;
      const z0 = ZS[j] + ZW[j] / 2, z1 = ZS[j + 1] - ZW[j + 1] / 2;
      if (![[x0, z0], [x1, z0], [x0, z1], [x1, z1]].every(([x, z]) => inCity(x, z))) continue;
      flats.walk.rect(x0, z0, x1, z1, Y + 0.03, WALK);

      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      if (Math.abs(cx - AV.block.cx) < 1 && Math.abs(cz - AV.block.cz) < 1) { // AORVIS takes this whole block
        buildAorvis(ctx);
        for (const [tx, tz] of [[43, 179.6], [64.5, 179.6], [40.6, 157.4], [67.4, 157.4]]) treeSmall(B, col, tx, tz, Y, 1.2);
        bench(B, col, 54, 179.8, 0, Y);
        continue;
      }
      if (Math.abs(cx + 90) < 1 && Math.abs(cz - 168) < 1) { // City 1's Town Hall takes this whole block (the west end of the main row)
        buildTownHall(ctx, 'city1');
        for (const [tx, tz] of [[-104, 181.6], [-76, 181.6], [-104, 154.2], [-76, 154.2]]) treeSmall(B, col, tx, tz, Y, 1.2);
        bench(B, col, -90, 181.9, 0, Y);
        continue;
      }
      if (Math.abs(cx - TAX.block.cx) < 1 && Math.abs(cz - TAX.block.cz) < 1) { // the Income Tax Department takes this whole block
        buildTaxHall(ctx);
        for (const [tx, tz] of [[-31.8, 181.6], [-7.2, 181.6], [-31.8, 154.2], [-7.2, 154.2]]) treeSmall(B, col, tx, tz, Y, 1.2);
        bench(B, col, -19.5, 181.9, 0, Y);
        continue;
      }
      for (const [bk, bcx] of [['mehta', -19.5], ['dsouza', 19.5]]) {
        if (Math.abs(cx - bcx) < 1 && Math.abs(cz - 204) < 1) { // a businessman's company takes this whole block (south of the boulevard, below the Income Tax Department / the HQ tower)
          buildBiz(ctx, bk);
          for (const [tx, tz] of [[bcx - 11.8, 211.6], [bcx + 11.8, 211.6], [bcx - 11.8, 217], [bcx + 11.8, 217]]) treeSmall(B, col, tx, tz, Y, 1.2);
          bench(B, col, bcx, 214.5, 0, Y);
          buildBizDone = true;
        }
      }
      if (buildBizDone) { buildBizDone = false; continue; }
      if (Math.abs(cx - 54) < 1 && Math.abs(cz - 134) < 1) { // NHIDCL (the highways agency) takes this whole block
        buildBiz(ctx, 'nhidcl');
        for (const [tx, tz] of [[42.2, 143.6], [65.8, 143.6]]) treeSmall(B, col, tx, tz, Y, 1.2);
        bench(B, col, 54, 142.6, 0, Y);
        continue;
      }
      if (Math.abs(cx - ATS.block.cx) < 1 && Math.abs(cz - ATS.block.cz) < 1) { // ATS Mining takes this whole block (east of AORVIS)
        buildAts(ctx);
        for (const [tx, tz] of [[76.2, 181.6], [103.8, 181.6], [76.2, 154.2], [103.8, 154.2]]) treeSmall(B, col, tx, tz, Y, 1.2);
        bench(B, col, 89, 181.9, 0, Y);
        continue;
      }
      if (Math.abs(cx - HALL.block.cx) < 1 && Math.abs(cz - HALL.block.cz) < 1) { // the SHMS Control Room takes this whole block
        buildShmsHall(ctx);
        for (const [tx, tz] of [[-61, 178.4], [-47, 178.4], [-65.4, 156.5], [-42.6, 156.5]]) treeSmall(B, col, tx, tz, Y, 1.2);
        bench(B, col, -54, 178.2, 0, Y);
        continue;
      }
      if (Math.abs(cx - hq.cx) < 18 && Math.abs(cz - hq.cz) < 18) {
        tiers.push({ x: cx, z: cz });
        continue;
      }
      const ix0 = x0 + 2.4, ix1 = x1 - 2.4, iz0 = z0 + 2.4, iz1 = z1 - 2.4;
      const lw = (ix1 - ix0 - 1.2) / 2, ld = (iz1 - iz0 - 1.2) / 2;
      for (let a = 0; a < 2; a++) {
        for (let c = 0; c < 2; c++) {
          const lx = ix0 + lw / 2 + a * (lw + 1.2), lz = iz0 + ld / 2 + c * (ld + 1.2);
          const kind = rng();
          if (nearRoad(lx, lz) < lw * 0.8) continue;
          if (kind < 0.05) {
            // pocket park
            flats.walk.rect(lx - lw / 2, lz - ld / 2, lx + lw / 2, lz + ld / 2, Y + 0.045, GRASS);
            treeSmall(B, col, lx - 2.5, lz - 2.5, Y, 1.3);
            treeSmall(B, col, lx + 2.5, lz + 2.2, Y, 1.1);
            bench(B, col, lx, lz + 3.5, 0, Y);
            continue;
          }
          if (kind > 0.99) continue;   // (denser than before: almost every lot is built on)
          const dist = Math.hypot(lx, lz - 135);
          const tall = clamp(1 - dist / 120, 0, 1);
          const h = 10 + rng() * 16 + tall * (8 + rng() * 40);
          const sw = lw - rng() * 1.8, sd = ld - rng() * 1.8;
          addBuilding(lx, lz, sw, sd, h, PALETTE[Math.floor(rng() * PALETTE.length)]);
        }
      }
    }
  }

  // ---- infill: the blocks along the edge of the city that the corner test skipped, built lot by lot wherever the lot is clear of the ring roads ----
  {
    const r2 = mulberry32(8123); let count = 0;
    for (let i = 0; i < XS.length - 1; i++) {
      for (let j = 0; j < ZS.length - 1; j++) {
        const x0 = XS[i] + XW[i] / 2, x1 = XS[i + 1] - XW[i + 1] / 2, z0 = ZS[j] + ZW[j] / 2, z1 = ZS[j + 1] - ZW[j + 1] / 2;
        if ([[x0, z0], [x1, z0], [x0, z1], [x1, z1]].every(([x, z]) => inCity(x, z))) continue;
        const ix0 = x0 + 2.4, ix1 = x1 - 2.4, iz0 = z0 + 2.4, iz1 = z1 - 2.4, lw = (ix1 - ix0 - 1.2) / 2, ld = (iz1 - iz0 - 1.2) / 2;
        for (let a = 0; a < 2; a++) for (let c = 0; c < 2; c++) {
          const lx = ix0 + lw / 2 + a * (lw + 1.2), lz = iz0 + ld / 2 + c * (ld + 1.2);
          if (!INFILL_CORNERS.every(([sx, sz]) => { const x = lx + (sx * lw) / 2, z = lz + (sz * ld) / 2; return inCity(x, z, 0) && nearRoad(x, z) > 2; })) continue;
          flats.walk.rect(lx - lw / 2 - 1.2, lz - ld / 2 - 1.2, lx + lw / 2 + 1.2, lz + ld / 2 + 1.2, Y + 0.03, WALK);
          const dist = Math.hypot(lx, lz - 135), tall = clamp(1 - dist / 120, 0, 1), h = 10 + r2() * 16 + tall * (6 + r2() * 24);
          addBuilding(lx, lz, lw - r2() * 1.8, ld - r2() * 1.8, h, PALETTE[Math.floor(r2() * PALETTE.length)], r2); count++;
        }
      }
    }
    CITY_INFILL.count = count;
  }

  // ---- HQ tower ----------------------------------------------------
  {
    const T = [[hq.s, 54], [hq.s - 7, 78], [hq.s - 14, 98]];
    T.forEach(([s, h], k) => {
      const g = new THREE.BoxGeometry(s, h, s);
      const uv = g.attributes.uv;
      for (let v = 0; v < uv.count; v++) {
        const face = Math.floor(v / 4);
        if (face < 2 || (face > 3)) uv.setXY(v, uv.getX(v) * (s / 12), uv.getY(v) * (h / 14.4));
        else uv.setXY(v, 0.004, 0.004);
      }
      BLD.add(g, new THREE.Matrix4().makeTranslation(hq.cx, Y + h / 2, hq.cz), k === 0 ? 0xaab4bd : k === 1 ? 0x95a3b0 : 0x7f92a3, 0);
    });
    col.addBox(hq.cx, hq.cz, hq.s / 2, hq.s / 2, 0, -10, Y + 98);
    B.cone(hq.cx, Y + 98 + 9, hq.cz, 1.2, 18, 0xd8d8d8, 6);
    B.box(hq.cx, Y + 54.3, hq.cz, hq.s + 1, 0.8, hq.s + 1, 0x6e7378);
    B.box(hq.cx, Y + 78.3, hq.cz, hq.s - 6, 0.8, hq.s - 6, 0x6e7378);
    const sign = signMesh([{ text: 'MINING HAVEN', size: 150 }, { text: 'HEADQUARTERS', size: 90, color: '#ffffff' }], 22, 6.6, { w: 1024, h: 307 });
    sign.position.set(hq.cx, Y + 40, hq.cz - hq.s / 2 - 0.1);
    sign.rotation.y = Math.PI;
    ctx.scene.add(sign);
    porchLight(ctx, hq.cx, Y + 40, hq.cz - hq.s / 2 - 1.5, { color: 0xffe2a8, intensity: 40, range: 14, size: 7, prio: 1.8, onAt: 0.08 });
    // lobby canopy
    B.box(hq.cx, Y + 4, hq.cz - hq.s / 2 - 2, 14, 0.4, 4.4, 0xf2b705);
  }

  // ---- elevated highway -----------------------------------------------
  {
    const { z: Z, H, flat, ramp, w: W } = HIGHWAY;
    const th = 0.08;
    const R = ctx.b.bridgeRoad ?? B;   // (the textured road-material batch: deck body concrete, driving surface asphalt, parapets concrete)
    R.cell = CELL.CONCRETE; R.box(0, H - 0.55 - th, Z, flat * 2, 1.1, W, 0xa09e95);
    R.cell = CELL.ASPHALT; R.box(0, H - th / 2, Z, flat * 2, th, W - 1.4, ASPH);
    col.addDeck({ x: 0, z: Z, ux: 1, uz: 0, hl: flat, hw: W / 2 - 0.2, hA: H, hB: H });
    for (const sg of [-1, 1]) {
      R.cell = CELL.CONCRETE;
      R.box(0, H + 0.45, Z + sg * (W / 2 - 0.2), flat * 2, 0.9, 0.4, 0xbdb9ae);
      R.box(0, H + 0.95, Z + sg * (W / 2 - 0.2), flat * 2, 0.08, 0.5, 0x8e8b82);
      col.addBox(0, Z + sg * (W / 2 - 0.2), flat, 0.22, 0, H - 0.4, H + 0.95);
    }
    for (let x = -flat + 3; x < flat - 2; x += 6) {
      B.box(x, H + 0.015, Z, 3, 0.02, 0.2, LINE);
    }
    B.box(0, H + 0.015, Z - 3.4, flat * 2, 0.02, 0.16, LINE);
    B.box(0, H + 0.015, Z + 3.4, flat * 2, 0.02, 0.16, LINE);
    for (let x = -flat; x <= flat; x += 20) {
      R.cell = CELL.CONCRETE;
      R.box(x, (H - 1.1 + Y) / 2, Z, 1.7, H - 1.1 - Y, 1.7, 0xa09e95);   // (the piers and cap beams too: the pillars in the screenshots were flat grey)
      R.box(x, H - 1.3, Z, 2.4, 0.8, W - 2.5, 0xa09e95);
      col.addCircle(x, Z, 1.15, -5, H - 1.0);
    }
    for (let x = -flat + 8; x < flat; x += 16) {
      for (const sg of [-1, 1]) lamp(B, ctx.glow, col, x, Z + sg * (W / 2 - 0.9), H, { h: 7, arm: 1.2, ry: sg > 0 ? Math.PI : 0 });
    }
    for (const sg of [-1, 1]) makeViaduct(B, col, { x: sg * flat, z: Z, dx: sg, dz: 0, L: ramp, W, hHigh: H, hLow: Y + 0.08, ground: Y, piers: HIGHWAY.piers, road: ctx.b.bridgeRoad });
    // "HIGH ROAD" gantry at the entry
    for (const sg of [-1, 1]) {
      const gx = sg * (flat + ramp - 6);
      const [gy] = [Y + 4.6];
      B.box(gx, gy, Z - 7.2, 0.5, 9, 0.5, 0x5b6068);
      B.box(gx, gy, Z + 7.2, 0.5, 9, 0.5, 0x5b6068);
      col.addCircle(gx, Z - 7.2, 0.4, -5, Y + 9);
      col.addCircle(gx, Z + 7.2, 0.4, -5, Y + 9);
      B.box(gx, Y + 9, Z, 0.6, 0.6, 15, 0x5b6068);
      const s = signMesh(['HIGH ROAD', { text: sg < 0 ? '→ EAST' : '← WEST', size: 70, color: '#ffffff' }], 8, 2.4, { w: 640, h: 192, bg: '#1d6b3a', fg: '#ffffff', border: '#ffffff' }, true);
      s.position.set(gx, Y + 7.8, Z);
      s.rotation.y = Math.PI / 2;
      ctx.scene.add(s);
    }
  }

  // ---- street furniture ---------------------------------------------------
  for (let i = 0; i < XS.length; i++) {
    for (let z = 36; z < 228; z += 24) {
      if (!inCity(XS[i], z, 3) || ZS.some((q, j) => Math.abs(z - q) < ZW[j] / 2 + 3)) continue;
      for (const sg of [-1, 1]) {
        lamp(B, ctx.glow, col, XS[i] + sg * (XW[i] / 2 + 0.7), z, Y, { h: 8, arm: 1.2, ry: sg > 0 ? -Math.PI / 2 : Math.PI / 2 });
      }
      if (rng() < 0.5) treeSmall(B, col, XS[i] + (rng() < 0.5 ? -1 : 1) * (XW[i] / 2 + 1.0), z + 12, Y, 1);
    }
  }
  for (let j = 0; j < ZS.length; j++) {
    for (let x = -108; x < 108; x += 24) {
      if (!inCity(x, ZS[j], 3) || XS.some((q, i) => Math.abs(x - q) < XW[i] / 2 + 3)) continue;
      lamp(B, ctx.glow, col, x, ZS[j] + ZW[j] / 2 + 0.7, Y, { h: 8, arm: 1.2, ry: Math.PI });
    }
  }

  // (no parked cars: every car in the world is driving somewhere)
}
