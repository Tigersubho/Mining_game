import { SITES, RIDGE, GROTTO, PIT, DIVE, consLoc, CITY2 } from '../config.js';
import { BUILDINGS2 } from './city2Grid.js';
import { STOPS } from '../agents/fleet.js';
import { RAIL } from './railway.js';
import { EXPRESSWAY } from './highways.js';

/**
 * Every important place, for the site map: [id, label, kind, x, z].
 * kinds: cave (cave entrance), port (boat landing / pier), temple, camp, building, site (works / mine surface plant), pit
 */
export const KINDS = {
  cave: { letter: 'C', color: '#ff9f2a', name: 'Cave entrance' },
  port: { letter: 'P', color: '#4fb3e8', name: 'Port / pier' },
  temple: { letter: 'T', color: '#d9c06a', name: 'Jungle temple' },
  camp: { letter: 'S', color: '#7fae4a', name: 'Safari camp / jungle mine' },
  building: { letter: 'B', color: '#62d9ff', name: 'Special building' },
  site: { letter: 'W', color: '#f2b705', name: 'Mine works' },
  pit: { letter: 'O', color: '#c9783a', name: 'Open pit' },
  town: { letter: 'X', color: '#e8e0c8', name: 'Guwahati' },
  station: { letter: 'R', color: '#ff8a3a', name: 'Railway station' },
};

export const LANDMARKS = [
  { id: 'hq', label: 'HQ TOWER', kind: 'building', at: [21, 168] },
  { id: 'aorvis', label: 'AORVIS OFFICE', kind: 'building', at: [54, 167] },
  { id: 'ats', label: 'ATS MINING', kind: 'building', at: [90, 167] },
  { id: 'tax', label: 'INCOME TAX DEPT', kind: 'building', at: [-19.5, 167] },
  { id: 'shms', label: 'SHMS CONTROL ROOM', kind: 'building', at: [-54, 166] },
  { id: 'nhidcl', label: 'NHIDCL', kind: 'building', at: [54, 131.6] },
  { id: 'biz-mehta', label: 'MEHTA METALS', kind: 'building', at: [-19.5, 199.6] },
  { id: 'biz-dsouza', label: 'D’SOUZA INDUSTRIES', kind: 'building', at: [19.5, 199.6] },
  { id: 'gate', label: 'MINE GATE', kind: 'site', at: consLoc(58, 0) },
  { id: 'offices', label: 'SITE OFFICES', kind: 'site', at: consLoc(72, 19) },
  { id: 'excavator', label: 'EXCAVATION YARD', kind: 'site', at: consLoc(88, -62) },
  { id: 'crane', label: 'TOWER CRANE', kind: 'site', at: consLoc(114, 12) },
  { id: 'headframe', label: 'HEADFRAME', kind: 'site', at: consLoc(152, 76) },
  { id: 'pit', label: 'OPEN PIT', kind: 'pit', at: [PIT.x, PIT.z] },
  { id: 'camp', label: 'SAFARI CAMP', kind: 'camp', at: SITES.camp },
  { id: 'temple', label: 'JUNGLE TEMPLE', kind: 'temple', at: SITES.temple },
  { id: 'jmine', label: 'JUNGLE MINE ENTRANCE', kind: 'cave', at: SITES.mine },
  { id: 'ridge', label: 'RIDGE MINE PORTAL', kind: 'cave', at: [RIDGE.mouth.x, RIDGE.mouth.z] },
  { id: 'grotto', label: 'SUNKEN GROTTO ENTRANCE', kind: 'cave', at: [GROTTO.mouth.x, GROTTO.mouth.z] },
  { id: 'quay', label: 'HUB QUAY', kind: 'port', at: STOPS.quay.at },
  { id: 'landing', label: 'JUNGLE LANDING', kind: 'port', at: STOPS.landing.at },
  { id: 'pier', label: 'DIVE BASE PIER', kind: 'port', at: STOPS.pier.at },
  { id: 'dive', label: 'DIVE BASE', kind: 'building', at: [DIVE.x, DIVE.z] },
  ...RAIL.stations.map((s) => ({ id: `rail-${s.id}`, label: `${s.name} STATION`, kind: 'station', at: [s.x, s.z] })),
  { id: 'city2', label: 'GUWAHATI', kind: 'town', at: [CITY2.x, CITY2.z] },
  { id: 'tunnel', label: 'HIGHLANDS TUNNEL', kind: 'site', at: [EXPRESSWAY.tunnel.ax, EXPRESSWAY.tunnel.az] },
  ...['iyer', 'khan'].map((k) => { const b = BUILDINGS2.find((q) => q.id === `biz_${k}`); return { id: `biz-${k}`, label: b.name, kind: 'building', at: [b.cx, b.cz] }; }),
  ...['hotel', 'hospital', 'hall'].map((id) => { const b = BUILDINGS2.find((q) => q.id === id); return { id: `c2-${id}`, label: b.name, kind: 'building', at: [b.cx, b.cz] }; }),
];
