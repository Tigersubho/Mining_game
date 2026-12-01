/**
 * The people of ATS Mining and their costumes (pure data). Every person exists ONCE: CAT and Harshit are single persistent characters,
 * and nobody here is also in the AORVIS office or the city's crowd.
 *   role: typist (works at a desk, now and then looks up) | reception | chat (talks with a colleague) | patrol (walks the room) | roam (walks between
 *   desk and the model table) | boss (CAT, seated) | assistant (Harshit) | operator (the excavator operator at the construction site)
 * `desk` names a desk of ATS.desks (world/atsHall.js); `at` is a fixed spot for people who do not sit.
 */
const W = 0xf4f1ea, DARK = 0x20242c, ORG = 0xff7a1a, AX = 86.4;   // AX: the central aisle
export const ATS_COSTUMES = {
  atsCaptain: { shirt: 0xf2f2ee, pants: 0x1f2a3a, vest: 0x2a6f9e, boots: 0x15181c, hat: { kind: 'cap', color: 0x1f2a3a }, hold: { kind: 'radio', color: 0x222222 }, hair: 0x2a1d14 },
  atsReception: { shirt: W, pants: DARK, jacket: 0x2f3640, tie: ORG, badge: true, boots: 0x15181c, hair: 0x2a1d14 },
  atsGeo: { shirt: 0xb8a77a, pants: 0x3d4a3a, boots: 0x3a2f20, glasses: true, hair: 0x2b1d14, bag: 0x5a4a30 },
  atsEng: { shirt: 0xe8ecef, pants: 0x2c3340, vest: ORG, boots: 0x222222, glasses: true, hair: 0x1f1610, hat: { kind: 'hard', color: 0xffffff } },
  atsDispatch: { shirt: 0x6a8aa8, pants: 0x30363f, tie: 0x2f3640, boots: 0x15181c, hair: 0x3a2a1c, hold: { kind: 'radio', color: 0x222222 } },
  atsAcct: { shirt: 0xf2e6e0, pants: 0x3a2f3a, jacket: 0x5a3a4a, glasses: true, boots: 0x1a1a1c, hair: 0x2a1d14 },
  atsSafety: { shirt: 0x3a5a78, pants: 0x3d3a36, vest: 0xc6f03a, boots: 0x2b2420, hat: { kind: 'hard', color: 0xffffff }, hold: { kind: 'clipboard', color: 0xff7a1a }, hair: 0x2a1d14 },
  atsSurvey: { shirt: 0x8a9a6a, pants: 0x3a3f36, vest: 0xd8e04a, boots: 0x2b2420, pack: 0x2f3640, hat: { kind: 'cap', color: 0x2f3640 }, hair: 0x3a2a1c },
  atsManager: { shirt: 0xdde3e8, pants: 0x1f2630, jacket: 0x2f3640, tie: ORG, badge: true, glasses: true, boots: 0x111111, hair: 0x2a1d14, hold: { kind: 'clipboard', color: 0x2f3640 } },
  atsPlanner: { shirt: 0xcfe0ee, pants: 0x33404f, boots: 0x1a1a1c, glasses: true, hair: 0x1a1410, bag: 0x2f3640 },
  atsGeotech: { shirt: 0xe3d8c0, pants: 0x4a4636, vest: ORG, boots: 0x3a2f20, hair: 0x4a2a1c },
  atsConsole: { shirt: 0x39424f, pants: 0x20242c, tie: ORG, boots: 0x15181c, hair: 0x2a2a2a },
  cat: { shirt: W, pants: 0x111317, jacket: 0x111317, tie: 0xd4af37, badge: true, glasses: true, boots: 0x0a0a0c, hair: 0xa4a4a8, long: true },
  harshit: { shirt: 0xe7eef6, pants: 0x232b3d, jacket: 0x2b3650, tie: 0x2f6f9f, glasses: true, boots: 0x15181c, hair: 0x1a1410, bag: 0x3b2f2a },
  atsOperator: { shirt: 0x5a5f66, pants: 0x2f3a4c, vest: ORG, boots: 0x2b2420, hat: { kind: 'hard', color: 0xffc400 }, hold: { kind: 'radio', color: 0x222222 }, glasses: true, hair: 0x2a1d14 },
};

export const CREW = [
  // ---- ground floor: the basement operations office (a small team now: fewer people to simulate; Harshit is NOT one of them: he works on the top floor)
  { key: 'meera', name: 'MEERA', title: 'Receptionist', costume: 'atsReception', level: 0, role: 'reception', at: { x: 82.2, z: 159.3, h: Math.PI } },
  { key: 'arjun', name: 'ARJUN', title: 'Geologist', costume: 'atsGeo', level: 0, role: 'typist', desk: 'geo' },
  { key: 'anita', name: 'ANITA', title: 'Accounts', costume: 'atsAcct', level: 0, role: 'typist', desk: 'acct' },
  // ---- first floor: mine operations
  { key: 'divya', name: 'DIVYA', title: 'Operations Manager', costume: 'atsManager', level: 1, role: 'roam', desk: 'ops', visit: [[AX - 2.4, 169.9], [AX - 2.4, 174.8]] },
  { key: 'dev', name: 'DEV', title: 'Control Room Operator', costume: 'atsConsole', level: 1, role: 'typist', desk: 'con1' },
  // ---- top floor: the executive office
  { key: 'cat', name: 'CAT', title: 'Chief Executive, ATS Mining', costume: 'cat', level: 2, role: 'boss' },
  { key: 'harshit', name: 'HARSHIT', title: 'Executive Assistant to CAT', costume: 'harshit', level: 2, role: 'assistant', desk: 'harshit' },
  // ---- the construction site
  { key: 'operator', name: 'RAVI', title: 'Excavator Operator', costume: 'atsOperator', level: 0, role: 'operator' },
  // ---- the boat quay beside the spawn: the dredge boat's captain (ore under water; see survey/boatExcavator.js)
  { key: 'captain', name: 'MARCO', title: 'Dredge Boat Captain', costume: 'atsCaptain', level: 0, role: 'captain' },
];
/** the government's people: the tax officer behind the counter, and the police officer who brings the warning (hidden until needed) */
export const GOV_CREW = [
  { key: 'taxofficer', name: 'MR VERMA', title: 'Income Tax Officer', costume: 'official', level: 0, role: 'officer' },
  { key: 'police', name: 'OFFICER RANA', title: 'Police', costume: 'police', level: 0, role: 'police' },
];
/** Harshit's walk from his chair to CAT's side of the desk and back (down the free strip along the east wall) */
export const harshitRoute = (seat, wait) => ({ there: [[seat.x + 2.0, seat.z], [seat.x + 2.0, wait.z], [wait.x, wait.z]], back: [[seat.x + 2.0, wait.z], [seat.x + 2.0, seat.z], [seat.x, seat.z]] });
export const crewOf = (key) => CREW.find((c) => c.key === key) ?? null;
