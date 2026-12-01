import { LAND_Y } from '../config.js';
import { signMesh } from './textures.js';
import { hallFront, litPane } from './siteLights.js';
import { MOODS, roomLamps, roomLamp, exitSign, deskLamp, screenSpill, counterGlow } from './interiorLights.js';

/**
 * The SHMS CONTROL ROOM: a real walk-in building on the city block at x -69..-39, z 153..183 (the city grid's centre-west block).
 * Door in the south wall (towards the hub); the giant monitor fills the north wall; the printer stands on the east wall.
 * Every coordinate the gameplay needs (monitor, desk, printer, door) is exported from here so building and gameplay agree.
 */
const Y = LAND_Y;
export const HALL = {
  block: { cx: -54, cz: 168 },
  x0: -64, x1: -44, z0: 157, z1: 175, cx: -54, cz: 166, wall: 0.4,
  ceiling: 7.6,   // inside the ground floor is a double-height hall
  height: 12.6,   // outside: a second storey on top (not accessible), then the roof
  door: { x: -54, z: 157, w: 3.6, h: 3.4 },
  monitor: { x: -54, y: Y + 3.9, z: 174.5, w: 12, h: 5.2 },
  desk: { x: -54, z: 170.4 },
  use: { x: -54, z: 168.9, r: 3.6 },                 // stand here to operate the monitor
  printer: { x: -46.3, y: Y + 1.0, z: 164 },         // paper comes out of its west face
  rack: { x: -62.9, z: 163 },
  light: { x: -54, y: Y + 6.9, z: 166 },
  front: { x: -54, z: 153.6 },                       // the pavement outside the door
  spawn: { x: -54, z: 152 },                         // where the council representative steps off the street
  inside: (x, z, pad = 0) => x > -64 + pad && x < -44 - pad && z > 157 + pad && z < 175 - pad,
};

export function buildShmsHall(ctx) {
  const { col, scene } = ctx, B = ctx.b.city, G = ctx.glow, H = HALL, W = H.wall;
  const WALL = 0xd6dbe0, TRIM = 0x3b4a58, DARK = 0x1a2027, STEEL = 0x8b95a0, CYAN = 0x62d9ff;
  const wallBox = (cx, cz, hx, hz, y0 = 0, y1 = H.height) => { B.box(cx, Y + (y0 + y1) / 2, cz, hx * 2, y1 - y0, hz * 2, WALL); col.addBox(cx, cz, hx, hz, 0, Y + y0 - 0.2, Y + y1); };
  const dx0 = H.door.x - H.door.w / 2, dx1 = H.door.x + H.door.w / 2;
  // walls: south has the door; north, east, west solid
  wallBox((H.x0 + dx0) / 2, H.z0, (dx0 - H.x0) / 2 + W / 2, W / 2);
  wallBox((dx1 + H.x1) / 2, H.z0, (H.x1 - dx1) / 2 + W / 2, W / 2);
  wallBox(H.door.x, H.z0, H.door.w / 2, W / 2, H.door.h, H.height);           // lintel over the door
  wallBox(H.cx, H.z1, (H.x1 - H.x0) / 2 + W / 2, W / 2);
  wallBox(H.x0, H.cz, W / 2, (H.z1 - H.z0) / 2);
  wallBox(H.x1, H.cz, W / 2, (H.z1 - H.z0) / 2);
  // upper storey: a glazed band with a slab between the floors, a deep cornice, then the roof, parapet and plant
  const C = H.ceiling, T = H.height;
  B.box(H.cx, Y + C + 0.25, H.cz, 21.4, 0.5, 19.4, TRIM);                                    // floor slab / projecting band between the storeys
  B.box(H.cx, Y + T + 0.2, H.cz, 21.2, 0.4, 19.2, 0x6e7378);                                  // roof slab
  col.addBox(H.cx, H.cz, 10.6, 9.6, 0, Y + T, Y + T + 0.4);                                    // the roof is solid: a helicopter lands on it, nothing passes through
  col.addBox(H.cx, H.cz, 10.7, 9.7, 0, Y + C, Y + C + 0.5);                                     // and so is the slab between the storeys (the ceiling of the hall)
  for (const [px, pz, hx, hz] of [[H.cx, H.z0 - 0.1, 10.7, 0.2], [H.cx, H.z1 + 0.1, 10.7, 0.2], [H.x0 - 0.1, H.cz, 0.2, 9.6], [H.x1 + 0.1, H.cz, 0.2, 9.6]]) col.addBox(px, pz, hx, hz, 0, Y + T + 0.3, Y + T + 1.2);   // the parapet
  B.box(H.cx, Y + T + 0.75, H.z0 - 0.1, 21.4, 0.9, 0.4, TRIM); B.box(H.cx, Y + T + 0.75, H.z1 + 0.1, 21.4, 0.9, 0.4, TRIM);
  B.box(H.x0 - 0.1, Y + T + 0.75, H.cz, 0.4, 0.9, 19.2, TRIM); B.box(H.x1 + 0.1, Y + T + 0.75, H.cz, 0.4, 0.9, 19.2, TRIM);
  B.box(H.cx, Y + 0.25, H.z0 - 0.25, 20.8, 0.5, 0.3, TRIM);                                    // plinth
  hallFront(ctx, { x: H.door.x, z: H.z0, Y, w: H.door.w, h: H.door.h, signY: Y + 5.7, color: 0xcdeeff });
  for (const x of [-61.6, -58.2, -49.8, -46.4]) litPane(ctx, x, Y + 3.9, H.z0 - 0.25, 2.2, 4.0, 0.03, 0, 0xbfe6ff);
  G.box(H.cx, Y + C - 0.35, H.z0 - 0.24, 20.4, 0.16, 0.06, CYAN); G.box(H.cx, Y + T - 0.4, H.z0 - 0.24, 20.4, 0.14, 0.06, CYAN); // light bands
  // ground-floor glazing: tall panes either side of the door, with mullions
  for (const x of [-61.6, -58.2, -49.8, -46.4]) { G.box(x, Y + 3.9, H.z0 - 0.22, 2.6, 4.6, 0.05, 0x2b6f88); }
  for (const x of [-63.2, -59.9, -56.5, -51.5, -48.1, -44.8]) B.box(x, Y + 3.9, H.z0 - 0.26, 0.14, 4.8, 0.14, TRIM);
  for (const z of [160.5, 166, 171.5]) for (const sx of [H.x0 - 0.22, H.x1 + 0.22]) G.box(sx, Y + 3.9, z, 0.05, 4.4, 3.4, 0x2b6f88);
  // second storey (closed offices): a row of windows on every face
  for (let k = 0; k < 6; k++) { const x = -62 + k * 3.6; G.box(x, Y + C + 2.7, H.z0 - 0.22, 2.3, 2.4, 0.05, k % 2 ? 0x24627a : 0x2b6f88); G.box(x, Y + C + 2.7, H.z1 + 0.22, 2.3, 2.4, 0.05, 0x24627a); }
  for (let k = 0; k < 4; k++) { const z = 159.5 + k * 4.6; for (const sx of [H.x0 - 0.22, H.x1 + 0.22]) G.box(sx, Y + C + 2.7, z, 0.05, 2.4, 2.6, 0x2b6f88); }
  for (let k = 0; k <= 6; k++) B.box(-63.8 + k * 3.6, Y + C + 2.7, H.z0 - 0.26, 0.16, 2.8, 0.16, TRIM);
  // roof plant: satellite dish, antenna mast and a lift-motor room
  B.box(-48.5, Y + T + 2.0, 170, 4.2, 2.2, 3.6, 0xb5b8bb); B.cyl(-60, Y + T + 1.7, 171, 0.09, 0.12, 2.4, STEEL, 6); B.cone(-60, Y + T + 3.2, 171, 1.2, 0.7, 0xdfe4e8, 10, 0, 2.5, 0);
  B.cyl(-55, Y + T + 4.6, 172.5, 0.05, 0.08, 7, 0xcfcfcf, 5);
  col.addBox(-48.5, 170, 2.1, 1.8, 0, Y + T, Y + T + 3.1); col.addCircle(-60, 171, 0.2, Y + T, Y + T + 3.9); col.addCircle(-55, 172.5, 0.15, Y + T, Y + T + 8);   // the lift-motor room, the dish and the mast
  // canopy + the sign over the door
  B.box(H.door.x, Y + 3.9, H.z0 - 1.5, 7.2, 0.22, 3.0, 0xf2b705);
  col.addBox(H.door.x, H.z0 - 1.5, 3.6, 1.5, 0, Y + 3.8, Y + 4.02);                           // the canopy over the door
  for (const sx of [-1, 1]) B.box(H.door.x + sx * 3.4, Y + 1.95, H.z0 - 2.8, 0.22, 3.9, 0.22, STEEL);
  const sign = signMesh([{ text: 'SHMS', size: 170, color: '#62d9ff' }, { text: 'CONTROL ROOM', size: 95, color: '#ffffff' }], 10, 2.6, { w: 1024, h: 266 });
  sign.position.set(H.door.x, Y + 5.7, H.z0 - 0.28); sign.rotation.y = Math.PI; scene.add(sign);
  // ---- interior --------------------------------------------------------------------------
  B.box(H.cx, Y + 0.05, H.cz, 19.4, 0.02, 17.4, 0x3a424b);                                  // floor
  B.box(H.door.x, Y + 0.065, 160, 1.2, 0.01, 7, 0xe8b92e);                                  // guide line from the door to the desk
  B.box(H.cx, Y + H.ceiling - 0.05, H.cz, 19.4, 0.1, 17.4, 0xe9edf0);                        // ceiling of the double-height hall
  for (const x of [-60, -54, -48]) for (const z of [161, 167, 172]) G.box(x, Y + H.ceiling - 0.12, z, 3.4, 0.05, 0.7, MOODS.shms.panel); // light panels
  roomLamps(ctx, 'shms', Y + H.ceiling - 0.8, [[-58, 161], [-50, 161], [-54, 166], [-58, 171], [-50, 171], [-54, 160, 0.8]]);      // clean white, lit day and night (the pool is distance limited)
  screenSpill(ctx, 'shms', H.monitor.x, Y + 3.6, 173.4, { k: 0.9, range: 12 });                                       // the giant monitor lights the hall
  screenSpill(ctx, 'shms', -45.4, Y + 3.6, 170, { k: 0.4 }); exitSign(ctx, H.door.x, Y + 3.85, H.z0 + 0.3, 0);
  deskLamp(ctx, H.desk.x - 1.2, Y + 0.95, H.desk.z, { k: 0.3, color: 0xeaf2ff });
  // monitor wall: frame + (the screen itself is a live texture added by the gameplay)
  B.box(H.monitor.x, H.monitor.y, H.monitor.z + 0.12, H.monitor.w + 0.8, H.monitor.h + 0.8, 0.24, DARK);
  B.box(H.monitor.x, Y + 0.6, H.monitor.z + 0.1, H.monitor.w + 1.2, 1.2, 0.2, TRIM);
  for (const sx of [-1, 1]) B.box(H.monitor.x + sx * (H.monitor.w / 2 + 1.6), Y + 3.6, H.monitor.z + 0.1, 0.6, 7.2, 0.2, TRIM); // tall pilasters either side
  // the control desk, two workstations and the keyboard
  B.box(H.desk.x, Y + 0.55, H.desk.z, 7.2, 1.1, 1.3, 0x2b333b); B.box(H.desk.x, Y + 1.12, H.desk.z, 7.4, 0.07, 1.5, 0x59636d);
  for (const sx of [-2.4, 0, 2.4]) { B.box(H.desk.x + sx, Y + 1.62, H.desk.z + 0.42, 1.3, 0.8, 0.07, DARK); G.box(H.desk.x + sx, Y + 1.62, H.desk.z + 0.37, 1.2, 0.7, 0.02, 0x2a7fa8); B.box(H.desk.x + sx, Y + 1.3, H.desk.z + 0.42, 0.14, 0.3, 0.1, DARK); }
  B.box(H.desk.x, Y + 1.17, H.desk.z - 0.3, 1.5, 0.04, 0.45, 0xb7bec6);                        // keyboard
  for (let r = 0; r < 3; r++) B.box(H.desk.x, Y + 1.2, H.desk.z - 0.42 + r * 0.14, 1.36, 0.02, 0.1, 0x6f7983);
  for (const sx of [-1.8, 1.8]) { B.cyl(H.desk.x + sx, Y + 0.45, H.desk.z - 1.5, 0.28, 0.28, 0.1, DARK, 8); B.cyl(H.desk.x + sx, Y + 0.25, H.desk.z - 1.5, 0.04, 0.04, 0.5, STEEL, 5); B.box(H.desk.x + sx, Y + 0.85, H.desk.z - 1.75, 0.55, 0.7, 0.08, DARK); }
  // printer on a stand against the east wall
  const P = H.printer;
  B.box(P.x + 0.2, Y + 0.45, P.z, 1.5, 0.9, 1.1, 0x59636d);
  B.box(P.x + 0.1, P.y + 0.2, P.z, 1.0, 0.4, 0.8, 0xe3e7ea); B.box(P.x - 0.4, P.y + 0.05, P.z, 0.2, 0.05, 0.6, DARK); G.box(P.x - 0.41, P.y + 0.3, P.z + 0.3, 0.04, 0.04, 0.04, 0x58e07a);
  col.addBox(P.x + 0.2, P.z, 0.75, 0.55, 0, Y - 0.2, Y + 1.0);
  col.addBox(H.desk.x, H.desk.z, 3.7, 0.75, 0, Y - 0.2, Y + 1.2);
  // server racks and the DCU sensor cabinet along the west wall
  for (let k = 0; k < 3; k++) { const z = H.rack.z + k * 1.15; B.box(H.rack.x, Y + 1.6, z, 0.9, 3.2, 1.0, 0x20262c); for (let l = 0; l < 9; l++) G.box(H.rack.x + 0.46, Y + 0.5 + l * 0.3, z, 0.02, 0.05, 0.6, l % 2 ? 0x58e07a : 0x62d9ff); col.addBox(H.rack.x, z, 0.45, 0.5, 0, Y - 0.2, Y + 3.2); }
  B.box(-62.9, Y + 1.0, 168.2, 0.9, 2.0, 2.4, 0x3f4a55);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) B.box(-62.35, Y + 0.35 + r * 0.45, 167.4 + c * 0.8, 0.12, 0.28, 0.5, [0x48b9e8, 0xf07a42, 0x5bcfba, 0xe7c84b, 0xb385ea, 0xe0685a][(r * 3 + c) % 6]);
  col.addBox(-62.9, 168.2, 0.5, 1.2, 0, Y - 0.2, Y + 2.0);
  // framed bridge map on the east wall and warning stripes by the door
  B.box(-44.3, Y + 3.6, 170, 0.1, 2.4, 3.8, DARK); G.box(-44.37, Y + 3.6, 170, 0.04, 2.2, 3.6, 0x2a7fa8);
  for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) B.box(H.door.x + sx * 2.1, Y + 0.1 + k * 0.2, H.z0 + 0.3, 0.12, 0.1, 0.1, k % 2 ? 0xf2b705 : DARK);
}
