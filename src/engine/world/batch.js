import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { setRoadAttrs, cellRepeat, TILE_M } from './roadAtlas.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
let seed = 1337;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

/** road-atlas uv + aCell for a world-space primitive: horizontal faces use (x, z), walls (horizontal along the face, y) so the texture is not smeared */
function roadAttrs(g, cell) {
  const p = g.attributes.position, nrm = g.attributes.normal, n = p.count, uv = new Float32Array(n * 2), k = cellRepeat(cell) / TILE_M;
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = nrm ? Math.abs(nrm.getX(i)) : 0, ny = nrm ? Math.abs(nrm.getY(i)) : 1, nz = nrm ? Math.abs(nrm.getZ(i)) : 0;
    if (ny > 0.7) { uv[i * 2] = x * k; uv[i * 2 + 1] = z * k; } else { uv[i * 2] = (x * nz + z * nx) * k; uv[i * 2 + 1] = y * k; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aCell', new THREE.BufferAttribute(new Float32Array(n).fill(cell), 1));
}

/**
 * Collects many small coloured primitives and merges them into ONE mesh
 * (a single draw call, vertex colours). Positions are world-space.
 */
export class Batch {
  constructor({ uv = false, road = false } = {}) {
    this.road = road; this.cell = -1;       // road: every primitive also gets the road-atlas uv + aCell (cell = the current one, set it before adding); build it with getRoadMaterial
    this.geos = [];
    this.keepUV = uv;
    this.nSeed = 0;
  }

  add(g, matrix, color, jitter = 0.06) {
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(matrix);
    if (!this.keepUV) g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    _c.set(color);
    const f = 1 + (rnd() - 0.5) * 2 * jitter;
    for (let i = 0; i < n; i++) {
      arr[i * 3] = _c.r * f; arr[i * 3 + 1] = _c.g * f; arr[i * 3 + 2] = _c.b * f;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (this.road) roadAttrs(g, this.cell);
    if (this.keepUV) g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n).fill(1 + ((++this.nSeed * 2654435761) >>> 0) % 4093), 1));   // (a per-building number: the lit-window shader picks that building's windows with it)
    this.geos.push(g);
  }

  /** a loaded model (world/vcModels.js: non-indexed, position + color) placed at (x, y, z) turned by ry, scaled; its own vertex colours are kept (times `tint`, a small per-copy variation) */
  addVc(geo, x, y, z, ry = 0, s = 1, tint = 1) {
    const g = geo.clone(); g.applyMatrix4(this._mat(x, y, z, 0, ry, 0, s, s, s));
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
    if (tint !== 1) { const c = g.attributes.color; for (let i = 0; i < c.count * 3; i++) c.array[i] *= tint; }
    this.geos.push(g);
  }

  _mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
    return _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  }

  /** arbitrary geometry (fresh, un-shared!) at a position */
  geo(g, x, y, z, color, ry = 0, rx = 0, rz = 0) {
    this.add(g, this._mat(x, y, z, rx, ry, rz), color);
  }
  box(x, y, z, w, h, d, color, ry = 0, rx = 0, rz = 0) {
    this.add(new THREE.BoxGeometry(w, h, d), this._mat(x, y, z, rx, ry, rz), color);
  }
  cyl(x, y, z, rTop, rBot, h, color, seg = 8, ry = 0, rx = 0, rz = 0) {
    this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg), this._mat(x, y, z, rx, ry, rz), color);
  }
  cone(x, y, z, r, h, color, seg = 8, ry = 0, rx = 0, rz = 0) {
    this.cyl(x, y, z, 0, r, h, color, seg, ry, rx, rz);
  }
  sph(x, y, z, r, color, sx = 1, sy = 1, sz = 1, detail = 1) {
    this.add(new THREE.IcosahedronGeometry(r, detail), this._mat(x, y, z, 0, 0, 0, sx, sy, sz), color);
  }

  build(material, { castShadow = true, receiveShadow = true } = {}) {
    if (!this.geos.length) return null;
    const merged = mergeGeometries(this.geos, false);
    this.geos.forEach((g) => g.dispose());
    this.geos = [];
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    return mesh;
  }

  /**
   * Like build(), but returns a THREE.Group of one static mesh per `cell`-metre grid cell (a primitive belongs to the cell of its
   * bounding-box centre), so the camera and the sun's shadow pass can cull far / behind cells instead of drawing one huge mesh.
   * Same material, vertex colours, UVs and shadow flags as build(). Returns null when empty. `group.userData.chunks` = mesh count.
   */
  buildChunked(material, { cell = 150, castShadow = true, receiveShadow = true } = {}) {
    if (!this.geos.length) return null;
    const cells = new Map();
    for (const g of this.geos) {
      g.computeBoundingBox();
      const bb = g.boundingBox;
      const key = `${Math.floor((bb.min.x + bb.max.x) / 2 / cell)},${Math.floor((bb.min.z + bb.max.z) / 2 / cell)}`;
      let list = cells.get(key);
      if (!list) cells.set(key, (list = []));
      list.push(g);
    }
    const group = new THREE.Group();
    for (const list of cells.values()) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.matrixAutoUpdate = false;       // static: never moves
      group.add(mesh);
    }
    this.geos = [];
    group.matrixAutoUpdate = false;
    group.userData.chunks = group.children.length;
    return group;
  }
}

/**
 * flat horizontal quads (roads, markings) merged into one geometry. `cell` = the road-atlas cell its quads use (roadAtlas.js CELL; -1 = plain vertex colour),
 * `cellOf(color)` overrides it per quad (e.g. lawns on a pavement layer stay plain). Built with the shared road material the quads are textured in world metres.
 */
export class Flats {
  constructor({ cell = -1, cellOf = null } = {}) {
    this.pos = [];
    this.col = [];
    this.cells = [];
    this.cell = cell; this.cellOf = cellOf;
  }
  /** axis aligned rectangle at height y */
  rect(x0, z0, x1, z1, y, color) {
    this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], color);
  }
  /** rectangle centred at (cx,cz), length `len` along angle `phi`, width `w` */
  strip(cx, cz, len, w, phi, y, color) {
    const c = Math.cos(phi), s = Math.sin(phi);
    const hl = len / 2, hw = w / 2;
    const P = (a, b) => [cx + c * a - s * b, y, cz + s * a + c * b];
    this.quad(P(-hl, -hw), P(hl, -hw), P(hl, hw), P(-hl, hw), color);
  }
  quad(a, b, c, d, color) {
    _c.set(color);
    const cell = this.cellOf ? this.cellOf(color) : this.cell;
    // wound so the normal points up (+Y)
    for (const v of [a, d, b, b, d, c]) {
      this.pos.push(v[0], v[1], v[2]);
      this.col.push(_c.r, _c.g, _c.b);
      this.cells.push(cell);
    }
  }
  build(material) {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const n = new Float32Array(this.pos.length);
    for (let i = 1; i < n.length; i += 3) n[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    if (material.map || material.name === 'road atlas') setRoadAttrs(g, (i) => this.cells[i]);   // (uv + cell only for the road material: the plain ones have no use for them)
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    return mesh;
  }
}
