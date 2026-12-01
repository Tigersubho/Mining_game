/**
 * Plain-language one-liners for survey jargon. Used as `title` tooltips next to the technical names in the UI.
 * Keys: sensor ids (SENSORS), channel ids, product names and general survey terms. Never reveals where deposits are.
 */
export const GLOSSARY = {
  // ---- instruments (by sensor id)
  radargram: 'A radargram stacks one radar echo per step along the line: flat bands are layers, curved hyperbolas are buried objects (the tip of the curve is the object), dark streaks are where the ground ate the signal. Newest trace is on the right.',
  gpr: 'Ground Penetrating Radar: sends radar pulses down and records the echoes, like an ultrasound of the shallow ground.',
  mag: 'Magnetometer: measures tiny changes in the Earth\'s magnetic field caused by magnetic rock and minerals.',
  gamma: 'Gamma ray spectrometer: counts natural radioactivity (potassium, uranium, thorium) in the top half metre of soil.',
  emi: 'Electromagnetic induction: induces currents in the ground to see how well it conducts electricity, without touching it.',
  res: 'Electrical resistivity: pushes current through electrodes to see how strongly the ground resists it.',
  ip: 'Induced polarisation: measures how well the ground stores electrical charge; disseminated sulphides stand out.',
  seis: 'Seismic: listens to sound waves travelling through the ground to find layers and bedrock depth.',
  grav: 'Gravimeter: feels the tiny extra pull of dense buried rock (gravity high) or the lack of it over voids and clay (gravity low).',
  // ---- channels
  tmi: 'TMI (total magnetic intensity): the strength of the magnetic field in nanotesla (nT). Highs and lows hint at magnetic rock.',
  K: 'Potassium (K) radiometric channel, in % K. Often higher over granite and altered rock.',
  U: 'Uranium (U) radiometric channel, in ppm equivalent uranium (eU). Highlights radioactive mineralisation.',
  Th: 'Thorium (Th) radiometric channel, in ppm equivalent thorium (eTh). Often higher over weathered or REE-bearing rock.',
  ec: 'Apparent conductivity (EMI): how easily the ground carries current, in mS/m. High over wet clay, metal and conductive ore.',
  rho: 'Apparent resistivity: how strongly the ground resists current, in ohm.m. Low over wet or clay-rich ground, high over dry hard rock.',
  chg: 'Chargeability (IP): how much charge the ground stores, in mV/V. High over disseminated sulphides.',
  vp: 'Seismic velocity: how fast sound travels through the rock, in m/s. Faster means harder, more solid rock.',
  bg: 'Bouguer gravity: gravity after removing the effect of height and terrain, in mGal. Highs mean dense rock, lows mean light rock or voids.',
  refl: 'Reflection strength: how strongly a radar echo came back (relative units). Strong echoes mark layer boundaries and objects.',
  // ---- products
  radargram: 'GPR radargram: a vertical slice showing radar echoes against depth along your survey line.',
  tmiMap: 'TMI map: a colour map of the magnetic field; blue is low, red is strong.',
  radiometric: 'Radiometric map: colour maps of potassium, uranium and thorium (K, U, Th), also shown as a combined K-Th-U image.',
  conductivityMap: 'Conductivity map: a colour map of how well the ground conducts electricity.',
  resistivitySection: 'Resistivity section: a vertical slice of how strongly the ground resists current at depth.',
  chargeabilityMap: 'Chargeability map: a colour map of where the ground stores charge.',
  velocitySection: 'Velocity section: a vertical slice of seismic wave speed, showing soil, rock and bedrock layers.',
  gravityMap: 'Bouguer gravity map: a colour map of the pull of buried mass.',
  // ---- survey terms
  anomaly: 'Anomaly: a spot where readings differ clearly from the surrounding background. It may or may not be ore.',
  finding: 'Finding: one or more anomalies merged by location, ranked by confidence. Only findings can be saved to a project.',
  footprint: 'Footprint: the ground radius one reading represents. Higher flying means a wider but blurrier footprint.',
  lineSpacing: 'Line spacing: the distance between neighbouring survey lines. Wide spacing is faster but can miss small targets.',
  coverage: 'Coverage: how much of the area has been measured so far.',
  depth: 'Investigation depth: roughly how far below the surface this instrument can sense.',
  speed: 'Survey speed: the ideal speed for this instrument and platform. Walking or driving much faster than this makes the data noisy (drones and boats are fine at any speed).',
  mount: 'Mount: the platform carrying the instrument (hand, rover, drone or plane).',
  deposit: 'Deposit: a body of ore in the ground. You only find out by excavating; surveys give hints, not proof.',
  decoy: 'Some anomalies are false targets: they look promising but hold no ore. Confirm before committing.',
  prj: 'PRJ: a project, a named set of saved findings that you send to ATS Mining to be excavated.',
  cat: 'CAT: the excavation contractor at ATS Mining that digs the locations in your project.',
};

/** channel id -> glossary key (channels share ids with nothing else, so identity) and product name -> key */
export const PRODUCT_KEY = {
  'RADARGRAM': 'radargram', 'TMI MAP': 'tmiMap', 'RADIOMETRIC MAP': 'radiometric', 'CONDUCTIVITY MAP': 'conductivityMap',
  'RESISTIVITY SECTION': 'resistivitySection', 'CHARGEABILITY MAP': 'chargeabilityMap', 'VELOCITY SECTION': 'velocitySection', 'BOUGUER GRAVITY MAP': 'gravityMap',
};

/** tooltip text for a key; '' when unknown so it is safe to spread into a `title` prop */
export const tip = (key) => GLOSSARY[key] ?? '';
export const tipProduct = (product) => tip(PRODUCT_KEY[product]);
