'use client';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { store, useGame } from '../ui/store';
import { engine } from '../ui/engine';
import { fmtCoord } from '../ui/format';
import { SENSORS, SENSOR_IDS, MODES, footprint, canMountOn } from '../engine/survey/sensors';
import { paintBathyScan, paintEcho } from '../engine/survey/liveBathy';
import { Radargram, paintGpr, gameTrace } from '../engine/survey/liveGpr';
import { paintMap, paintProfile, paintScanner, paint25D, legend, paintWorld, layerView } from '../engine/survey/render';
import { paintOutput, lidarStats, LAYOUT, LIDAR_VIEWS } from '../engine/survey/sensorOutput';
import { islandImage } from '../ui/islandImage';
import { interpret } from '../engine/survey/analysis';
import { createHandSensor, createRover, createDrone, mountOn } from '../engine/survey/models';
import { DEPOSIT_MINERALS } from '../engine/survey/minerals';
import { createVehicleModel } from '../engine/agents/vehicleModels';
import { loadCar, CAR_MODELS } from '../engine/agents/vehicleGlb';
import { Puppet } from '../engine/agents/puppet';
import { GLOSSARY, tip, tipProduct } from '../ui/glossary';
import { OUTFITS, OUTFIT_IDS } from '../engine/player/outfits';
import { SKINS, SKIN_IDS } from '../engine/player/skins';
import { loadCharacter } from '../engine/player/loadCharacter';
import { SPECS } from '../engine/agents/drive';

const S_ = () => engine.current?.survey;
const Row = ({ k, v, accent, style, t }) => <div className="row" style={style} title={t || undefined}><span className="k">{k}{t ? <sup style={{ opacity: 0.55, marginLeft: 2, cursor: 'help' }}>?</sup> : null}</span><span className={`v ${accent ? 'accent' : ''}`}>{v}</span></div>;
const Bar = ({ value, warn, color }) => <div className={`bar-gauge ${warn ? 'warn' : ''}`}><i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} /></div>;
const sigColor = (p) => `hsl(${Math.round(120 - Math.min(1, p) * 120)}, 85%, 55%)`;
const LAYER_NAME = { surface: 'SURFACE', cave0: 'RIDGE MINE (UNDERGROUND)', cave1: 'SUNKEN GROTTO (FLOODED)', water: 'LAKE / RIVER / PIT BED' };
const mineralName = (k) => DEPOSIT_MINERALS[k]?.name.replace(/ \(.*\)$/, '') ?? k;

function useRaf(fn, on, every = 0) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    if (!on) return undefined;
    let id, last = 0;
    const loop = (t) => { if (t - last >= every) { last = t; ref.current(t); } id = requestAnimationFrame(loop); };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [on, every]);
}

// ---------------------------------------------------------------- live GPR radargram (any mount while the GPR is fitted)
function GprLive() {
  const cv = useRef(null), st = useRef(null), [min, setMin] = useState(false);
  useRaf((t) => {
    const S = S_(); if (!S?.geo || !cv.current) return;
    const g = (st.current ??= { rg: new Radargram(undefined, undefined, SENSORS.gpr.depth), fn: gameTrace(S), S });
    if (g.S !== S) { g.S = S; g.fn = gameTrace(S); g.rg.reset(); }
    if (S.collecting) g.rg.feed(S.recent, g.fn);   // distance-triggered: a still carrier adds no traces
    paintGpr(cv.current, g.rg, t);
  }, !min, 60);
  return (
    <section className="panel gpr-live" aria-label="Live GPR radargram">
      <h3 className="panel-title">LIVE GPR <small style={{ color: SENSORS.gpr.css }} title={tip('radargram')}>RADARGRAM</small>
        <button className="live gpr-min" aria-label={min ? 'Show radargram' : 'Minimise radargram'} aria-pressed={min} onClick={() => setMin((v) => !v)}>{min ? '+' : '-'}</button></h3>
      <canvas ref={cv} width={300} height={190} hidden={min} />
    </section>
  );
}

// ---------------------------------------------------------------- HUD: status panel + quick buttons
export function SurveyStatus() {
  const s = useGame('survey'), [info, setInfo] = useState(false);
  const dock = (
    <div className="sv-dock">
      <button className="live" onClick={() => store.set((st) => ({ surveyMenu: !st.surveyMenu, surveyMap: false }))}>U EQUIP</button>
      <button className="live" onClick={() => store.set((st) => ({ surveyMap: !st.surveyMap, surveyMenu: false }))}>Z MAP</button>
      <button className="live" onClick={() => S_()?.saveAlert()}>X SAVE</button>
      <button className="live" onClick={() => S_()?.callExcavator()}>Y DIG</button>
      <button className="live" style={{ flex: '0 0 26px' }} aria-label="What do these readings mean?" aria-pressed={info} title="Details for those who want to learn" onClick={() => setInfo((v) => !v)}>?</button>
    </div>
  );
  if (!s?.sensor) return null;   // the sensor panel shows only while an instrument is fitted (U > UNEQUIP takes it off)
  const sd = SENSORS[s.sensor], d = s.drone;
  return (<>
    <section className="panel survey-status">
      <h3 className="panel-title">GEOPHYSICS <small style={{ color: sd.css }} title={tip(s.sensor)}>{sd.short}</small></h3>
      <Row k="INSTRUMENT" v={sd.name} />
      <Row k="STATUS" v={s.status} accent={s.collecting} />
      <Row k="SIGNAL" v={`${Math.round(s.signal * 100)}%`} />
      <Bar value={s.signal} color={sigColor(s.signal)} />
      {s.value && <Row k="READ" v={s.value} />}
      <Row k="ANOMALIES" v={s.anomalies} accent />
      {d?.active && (
        <>
          <Row k="DRONE BAT" v={`${Math.round(d.battery)}%`} />
          <Bar value={d.battery / 100} warn={d.battery < 20} />
          <Row k="ALT / SPD" v={`${d.alt.toFixed(0)} m / ${(d.speed * 3.6).toFixed(0)} km/h`} />
        </>
      )}
      {s.excavator && <Row k="EXCAVATOR" v={s.excavator.state === 'digging' ? `DIGGING ${Math.round(s.excavator.progress * 100)}%` : s.excavator.state === 'done' ? 'ORE EXPOSED' : s.excavator.state === 'leaving' ? 'LEAVING' : `ETA ${Math.round(s.excavator.eta)} s`} accent />}
      {s.excavator?.state === 'digging' && <Bar value={s.excavator.progress} color="#f2b21c" />}
      {s.rover?.driving && <Row k="TERRAIN" v={`${s.rover.terrain} ${Math.round(s.rover.factor * 100)}%`} accent={s.rover.factor < 0.6} />}
      {d?.active && <button className="live drone-off" onClick={() => engine.current?.player.exitDrone()}>DRONE OFF / RETURN [O]</button>}
      {dock}
      {info && (   // the learner's view: every technical reading, with its explanation
        <div className="sv-info" style={{ padding: '6px 8px 4px', fontSize: 11, lineHeight: 1.35 }}>
          {[['INSTRUMENT', sd.name, tip(s.sensor)], ['MOUNT', MODES[s.mode].short, tip('mount')],
            ['FOOTPRINT', `${footprint(s.sensor, s.mode, s.heightNow ?? MODES[s.mode].height).toFixed(1)} m${s.heightNow != null ? ` @ ${s.heightNow.toFixed(0)} m high` : ''}`, tip('footprint')],
            ['DEPTH', `~${sd.depth} m`, tip('depth')],
            ['IDEAL SPEED', `${(sd.speed * MODES[s.mode].speedMul).toFixed(1)} m/s (now ${(s.speedNow ?? 0).toFixed(1)})`, tip('speed')],
            ['COVERAGE', `${Math.round(s.coverage * 100)}% / ${Math.round(s.area)} m2`, tip('coverage')],
            ['ANOMALIES', s.anomalies, tip('anomaly')], ['SENSOR BATTERY', `${Math.round(s.battery)}%`, null]].map(([k, v, t]) => (
            <p key={k} style={{ margin: '0 0 5px' }}><b>{k}</b> {v}{t && <><br /><span style={{ opacity: 0.7 }}>{t}</span></>}</p>))}
        </div>
      )}
    </section>
    {s.sensor === 'gpr' && <GprLive />}
  </>);
}

// ---------------------------------------------------------------- HUD: anomaly alert (SAVE LOCATION / CONTINUE SURVEY)
export function AnomalyAlert() {
  const s = useGame('survey'), a = s?.alert;
  if (!a) return null;
  const c = fmtCoord(a.x, a.z), p = a.intensity / 100;
  return (
    <div className="anomaly-alert" role="alert" style={{ '--sig': sigColor(p) }}>
      <div className="aa-head"><span className="aa-dot" /> <b>{a.title}</b><em>{a.intensity}%</em></div>
      <div className="aa-bar"><i style={{ width: `${a.intensity}%` }} /></div>
      <p>{a.text}</p>
      <div className="aa-meta">{SENSORS[a.sensor].short} - E {c.e} N {c.n} - est. depth ~{a.depth.toFixed(1)} m - {Math.round(a.dist)} m from sensor</div>
      <div className="aa-btns">
        <button className="live" onClick={() => S_()?.saveAlert()}>[X] SAVE LOCATION</button>
        <button className="live" onClick={() => S_()?.skipAlert()}>[T] CONTINUE SURVEY</button>
      </div>
      <div className="aa-time"><i style={{ width: `${(a.t / 16) * 100}%` }} /></div>
    </div>
  );
}

// ---------------------------------------------------------------- HUD: navigation to the selected saved location
export function TargetNav() {
  const s = useGame('survey'), heading = useGame('heading'), t = s?.target;
  if (!t) return null;
  const rel = t.bearing - heading, here = t.dist < 6;
  return (
    <div className={`target-nav ${here ? 'here' : ''}`}>
      <i className="tn-arrow" style={{ transform: `rotate(${rel}deg)` }} />
      <div>
        <b>{here ? 'AT TARGET - DIG HERE' : `${Math.round(t.dist)} m`}</b> <span>{t.title}</span>
        <small>{t.sensor ? SENSORS[t.sensor].short : 'MARK'} - signal {t.intensity}%{t.depth != null ? ` - est. ${t.depth.toFixed(1)} m deep (${t.machine ? 'EXCAVATOR [Y]' : 'PICKAXE'})` : ''}{t.confirmed ? ` - ${t.confirmed === 'barren' ? 'BARREN' : `CONFIRMED ${mineralName(t.confirmed).toUpperCase()}`}` : ''}</small>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- drone views (upper right while flying)
export function DroneViews() {
  const s = useGame('survey'), boat = !!s?.boat, on = !!s?.drone?.active || boat, sc = useRef(null), iso = useRef(null);
  const sensor = boat ? s?.sensor : s?.drone?.sensor, water = !!(sensor && SENSORS[sensor].water);
  // the echosounders show a bathymetric plan view and the echo-sounder screen (from the boat or the submerged UAV); every other sensor keeps the radar scanner + 2.5D block
  const pos = () => { const S = S_(); if (!S) return null; return boat ? { x: S.surveyBoat.x, z: S.surveyBoat.z, yaw: S.surveyBoat.h, sensor, mode: 'boat' } : { x: S.drone.x, z: S.drone.z, yaw: S.drone.yaw, sensor, mode: 'drone' }; };
  useRaf((t) => { const S = S_(), d = pos(); if (S && d && sc.current) (water ? paintBathyScan(sc.current, S, t, d) : paintScanner(sc.current, S, t)); }, on);
  useRaf((t) => { const S = S_(), d = pos(); if (S && d && iso.current) (water ? paintEcho(iso.current, S, t, d) : paint25D(iso.current, S, t)); }, on, water ? 90 : 110);
  if (!on || !sensor) return null;
  const sd = SENSORS[sensor];
  return (
    <>
      <section className="panel scanner-panel" aria-label="Live survey scanner">
        <h3 className="panel-title">{water ? 'LIVE BATHYMETRY' : 'LIVE SCAN'} <small style={{ color: sd.css }}>{sd.short} - {boat ? 'UNDER THE BOAT' : water ? 'UNDER THE UAV' : 'BELOW DRONE'}</small></h3>
        <canvas ref={sc} width={260} height={260} />
      </section>
      <section className="panel iso-panel" aria-label={water ? 'Echo sounder' : '2.5D subsurface view'}>
        <h3 className="panel-title">{water ? 'ECHO SOUNDER' : 'SUBSURFACE 2.5D'} <small>{sd.product}</small></h3>
        <canvas ref={iso} width={340} height={290} />
      </section>
    </>
  );
}

// ---------------------------------------------------------------- 3D model preview (equipment menu)
function ModelPreview({ sensor, mode }) {
  const ref = useRef(null), gl = useRef(null);
  // one renderer for the life of the canvas (a canvas whose WebGL context was force-lost cannot get a new one) ...
  useEffect(() => {
    const cv = ref.current;
    let r;
    try { r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); } catch { return undefined; }
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.setSize(cv.clientWidth || 260, cv.clientHeight || 200, false);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdfe8f0, 0x3a3020, 1.8));
    const dl = new THREE.DirectionalLight(0xffffff, 2.4); dl.position.set(3, 5, 4); scene.add(dl);
    const cam = new THREE.PerspectiveCamera(32, (cv.clientWidth || 260) / (cv.clientHeight || 200), 0.05, 200);
    const pivot = new THREE.Group(); scene.add(pivot);
    gl.current = { pivot, cam, obj: null, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }) };
    let id;
    const loop = (t) => { pivot.rotation.y = t * 0.0007; r.render(scene, cam); id = requestAnimationFrame(loop); };
    id = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(id); r.dispose(); gl.current = null; };
  }, []);
  // ... and the model is swapped inside it
  useEffect(() => {
    const g = gl.current; if (!g) return;
    if (g.obj) g.pivot.remove(g.obj);
    const plane = MODES[mode]?.plane || mode === 'boat', obj = plane ? createVehicleModel(mode, g.mat) : mode === 'hand' ? createHandSensor(sensor) : mode === 'rover' ? createRover() : createDrone();
    if (mode !== 'hand' && !plane) mountOn(obj.userData.mount, sensor, SENSORS[sensor].color);
    const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()).length(), centre = box.getCenter(new THREE.Vector3());
    obj.position.sub(centre);
    g.pivot.add(obj); g.obj = obj;
    g.cam.position.set(size * 0.8, size * 0.45, size * 0.8); g.cam.lookAt(0, 0, 0);
  }, [sensor, mode]);
  return <canvas ref={ref} className="preview" aria-label={`${SENSORS[sensor].name}, ${MODES[mode].label}`} />;
}

// ---------------------------------------------------------------- the Vehicles tab: your own bike, tuktuk and pickup truck
const VEHICLES = [
  { id: 'bike', name: 'MOTORBIKE', seats: 'rider', blurb: 'Light, nimble and quick to turn. The rider sits on the seat with both hands on the bars.' },
  { id: 'tuktuk', name: 'TUK-TUK', seats: 'driver + 2 passengers', blurb: 'A three-wheeled open taxi: slow, sturdy and easy to steer through narrow streets.' },
  { id: 'heli', name: 'HELICOPTER', seats: 'pilot', blurb: 'A light helicopter you fly yourself: lift off, then cruise at up to 100 km/h over the whole island. It can only be left once it has landed on dry ground.' },
  { id: 'ptruck', name: 'PICKUP TRUCK', seats: 'driver + 1', blurb: 'A light pickup with a load bed: the fastest of the three and the best on rough roads.' },
];

function VehiclePreview({ kind }) {
  const ref = useRef(null), gl = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    let r;
    try { r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); } catch { return undefined; }
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.setSize(cv.clientWidth || 260, cv.clientHeight || 200, false);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdfe8f0, 0x3a3020, 1.8));
    const dl = new THREE.DirectionalLight(0xffffff, 2.4); dl.position.set(3, 5, 4); scene.add(dl);
    const cam = new THREE.PerspectiveCamera(32, (cv.clientWidth || 260) / (cv.clientHeight || 200), 0.05, 200);
    const pivot = new THREE.Group(); scene.add(pivot);
    gl.current = { pivot, cam, obj: null, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }) };
    let id;
    const loop = (t) => { pivot.rotation.y = t * 0.0006; r.render(scene, cam); id = requestAnimationFrame(loop); };
    id = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(id); r.dispose(); gl.current = null; };
  }, []);
  useEffect(() => {
    const g = gl.current; if (!g) return;
    if (g.obj) g.pivot.remove(g.obj);
    const show = (obj) => {
      if (obj.userData.rider) obj.userData.rider.visible = true;           // show the rider in the preview too
      const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()).length(), centre = box.getCenter(new THREE.Vector3());
      obj.position.sub(centre);
      if (g.obj) g.pivot.remove(g.obj);
      g.pivot.add(obj); g.obj = obj;
      g.cam.position.set(size * 0.8, size * 0.45, size * 0.8); g.cam.lookAt(0, 0, 0);
    };
    show(createVehicleModel(kind, g.mat));                                  // (the stand-in at once; the 3D model replaces it when it has loaded)
    let live = true;
    if (CAR_MODELS[kind]) loadCar(kind).then((m) => { if (live && gl.current === g) show(m); }).catch(() => {});
    return () => { live = false; };
  }, [kind]);
  return <canvas ref={ref} className="preview" aria-label={SPECS[kind].name} />;
}

function VehicleTab({ close }) {
  const [sel, setSel] = useState('bike'), v = VEHICLES.find((q) => q.id === sel), sp = SPECS[sel];
  const spawn = () => { if (engine.current?.player.spawnVehicle(sel)) close(); };
  return (
    <div className="sm-body">
      <ul className="sm-list">
        {VEHICLES.map((q) => (
          <li key={q.id}><button className={`sm-item ${sel === q.id ? 'on' : ''}`} onClick={() => setSel(q.id)}><i style={{ background: '#f2b705' }} /><b>{{ ptruck: 'PU', bike: 'MB', heli: 'HC', plane2: 'P2', plane6: 'P6', cargoheli: 'CH' }[q.id] ?? 'TT'}</b><span>{q.name}</span></button></li>
        ))}
      </ul>
      <div className="sm-detail">
        <div className="sm-top">
          <VehiclePreview kind={sel} />
          <div><h2 style={{ color: '#f2b705' }}>{v.name}</h2><p>{v.blurb}</p><div className="sm-detects"><span>{v.seats}</span><span>low-poly</span></div></div>
        </div>
        <div className="sm-specs">
          <Spec k="TOP SPEED" v={`${Math.round(sp.top * 3.6)} km/h`} f={sp.top / 28} />
          {sp.flies ? <Spec k="CLIMB RATE" v={`${sp.climb} m/s`} f={sp.climb / 8} /> : <Spec k="WITH BOOST (SHIFT)" v={`${Math.round(sp.boost * 3.6)} km/h`} f={sp.boost / 28} />}
          <Spec k="ACCELERATION" v={`${sp.accel} m/s2`} f={sp.accel / 10} />
          <Spec k="HANDLING" v={`${sp.turn.toFixed(1)}`} f={sp.turn / 2.4} />
          <Spec k="LENGTH" v={`${sp.len} m`} f={sp.len / 6} />
        </div>
        <div className="sm-actions"><button className="btn primary" onClick={spawn}>CALL {v.name}</button></div>
        {sp.plane ? <p className="fine">It appears just ahead of you. Walk up and press K to climb in. W/S raise / lower the power (S also brakes on the ground), A/D turn, hold Space above {Math.round(sp.rotate * 3.6)} km/h to take off, Space nose up / C nose down. Below {Math.round(sp.stall * 3.6)} km/h it stalls and sinks. Land, stop and press K to get out. Choosing another vehicle replaces it.</p> : sp.flies ? <p className="fine">It appears just ahead of you. Walk up and press K to climb in. Space lifts off and climbs, C descends, W/S fly forward and back ({Math.round(sp.top * 3.6)} km/h at most), A/D turn. Land on the ground to get out with K. Choosing another vehicle replaces it.</p> : null}
        {sp.flies ? null : <p className="fine">It appears just ahead of you and stays where you leave it. Walk up and press K to ride it (W/S throttle, A/D steer, Shift boost +5 km/h, Space brake, K to get off). Choosing another one replaces it.</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the Closet tab: miner, suit, casual or camouflage army dress
function OutfitPreview({ kind, skin = 'classic' }) {
  const ref = useRef(null), gl = useRef(null);
  useEffect(() => {
    const cv = ref.current; let r;
    try { r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); } catch { return undefined; }
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); r.setSize(cv.clientWidth || 220, cv.clientHeight || 260, false);
    const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xdfe8f0, 0x3a3020, 1.9)); const dl = new THREE.DirectionalLight(0xffffff, 2.4); dl.position.set(3, 5, 4); scene.add(dl);
    const cam = new THREE.PerspectiveCamera(30, (cv.clientWidth || 220) / (cv.clientHeight || 260), 0.05, 50); cam.position.set(0, 1.0, 4.3); cam.lookAt(0, 0.95, 0);
    const pivot = new THREE.Group(); scene.add(pivot); gl.current = { pivot, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }) };
    let id, last = 0; const loop = (t) => { pivot.rotation.y = t * 0.0008; gl.current?.char?.update(Math.min(0.05, (t - last) / 1000), { speed: 0, grounded: true, vy: 0, swimming: false }); last = t; r.render(scene, cam); id = requestAnimationFrame(loop); }; id = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(id); r.dispose(); gl.current = null; };
  }, []);
  useEffect(() => {
    const g = gl.current; if (!g) return undefined; g.pivot.clear(); g.char = null; let dead = false;
    if (skin !== 'classic') loadCharacter(g.mat, skin).then((c) => { if (dead || !gl.current) return; c.setOutfit(kind); c.pick.visible = false; g.pivot.add(c.root); g.char = c; });   // (the rigged man, idling; the classic puppet if hero.glb is missing)
    else { const p = new Puppet(OUTFITS[kind].costume, g.mat, 0); g.pivot.add(p.root); p.place(0, 0, 0, 0); p.animate(0.016, 'idle', 0); }
    return () => { dead = true; };
  }, [kind, skin]);
  return <canvas ref={ref} className="preview closet-preview" aria-label={`${OUTFITS[kind].name} outfit`} />;
}

// ---------------------------------------------------------------- the Skin tab: the blocky classic body or a rigged 3D character
function SkinTab({ close }) {
  const worn = useGame('skin') ?? 'classic', outfit = useGame('outfit') ?? 'miner', [sel, setSel] = useState(worn), [busy, setBusy] = useState(false), k = SKINS[sel];
  const use = async () => { setBusy(true); const got = await engine.current?.setSkin(sel); setBusy(false); if (got === sel) close(); else setSel(got ?? 'classic'); };
  return (
    <div className="sm-body">
      <ul className="sm-list" style={{ overflowY: 'auto' }}>
        {SKIN_IDS.map((id) => (
          <li key={id}><button className={`sm-item ${sel === id ? 'on' : ''}`} onClick={() => setSel(id)}><b>{SKINS[id].badge ?? 'BL'}</b><span>{SKINS[id].name}</span>{worn === id && <em>USING</em>}</button></li>
        ))}
      </ul>
      <div className="sm-detail">
        <div className="sm-top">
          <OutfitPreview kind={outfit} skin={sel} />
          <div><h2 style={{ color: '#f2b705' }}>{k.name}</h2><p>{k.blurb}</p></div>
        </div>
        <div className="sm-actions"><button className="btn primary" disabled={worn === sel || busy} onClick={use}>{worn === sel ? 'YOU ARE USING THIS SKIN' : busy ? 'LOADING...' : 'USE THIS SKIN'}</button></div>
        <p className="fine">The skin changes at once and is remembered the next time you play. Your outfit (CLOSET tab), pickaxe, instruments, scuba gear and headlamp work on every skin (the 3D characters keep their own clothes).</p>
      </div>
    </div>
  );
}

function ClosetTab({ close }) {
  const worn = useGame('outfit') ?? 'miner', [sel, setSel] = useState(worn), o = OUTFITS[sel];
  const wear = () => { if (engine.current?.setOutfit(sel)) close(); };
  return (
    <div className="sm-body">
      <ul className="sm-list">
        {OUTFIT_IDS.map((id) => (
          <li key={id}><button className={`sm-item ${sel === id ? 'on' : ''}`} onClick={() => setSel(id)}><i style={{ background: OUTFITS[id].swatch[0] }} /><b>{id === 'army' ? 'AR' : id.slice(0, 2).toUpperCase()}</b><span>{OUTFITS[id].name}</span>{worn === id && <em>WEARING</em>}</button></li>
        ))}
      </ul>
      <div className="sm-detail">
        <div className="sm-top">
          <OutfitPreview kind={sel} skin={useGame('skin') ?? 'classic'} />
          <div><h2 style={{ color: '#f2b705' }}>{o.name}</h2><p>{o.blurb}</p><div className="closet-sw">{o.swatch.map((c) => <i key={c} style={{ background: c }} />)}</div></div>
        </div>
        <div className="sm-actions"><button className="btn primary" disabled={worn === sel} onClick={wear}>{worn === sel ? 'YOU ARE WEARING THIS' : `WEAR ${o.name}`}</button></div>
        <p className="fine">Your clothes change at once and are remembered the next time you play. Your pickaxe, scuba gear, headlamp and instruments stay with you whatever you wear.</p>
      </div>
    </div>
  );
}

const Spec = ({ k, v, f, t }) => <div className="spec" title={t || undefined}><span>{k}{t ? <sup style={{ opacity: 0.55, marginLeft: 2, cursor: 'help' }}>?</sup> : null}</span><i><b style={{ width: `${Math.max(4, Math.min(1, f) * 100)}%` }} /></i><em>{v}</em></div>;

// ---------------------------------------------------------------- GEOPHYSICAL EQUIPMENT menu
export function SurveyMenu() {
  const open = useGame('surveyMenu'), s = useGame('survey');
  const [sel, setSel] = useState('mag'), [mode, setMode] = useState('hand'), [tab, setTab] = useState('sensors');
  useEffect(() => { if (open && s?.sensor) { setSel(s.sensor); setMode(s.mode); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const sd = SENSORS[sel], ok = canMountOn(sel, mode), close = () => store.set({ surveyMenu: false });
  const deploy = () => { if (S_()?.deploy(sel, mode)) close(); };
  return (
    <div className="survey-modal" role="dialog" aria-label="Geophysical equipment">
      <div className="panel sm-wrap">
        <h3 className="panel-title">GEOPHYSICAL EQUIPMENT <small>{tab === 'sensors' ? 'SELECT INSTRUMENT - MOUNTING - DEPLOY' : tab === 'closet' ? 'CHOOSE YOUR CLOTHES' : tab === 'skin' ? 'CHOOSE YOUR LOOK' : 'CHOOSE YOUR VEHICLE'}</small><button className="x" onClick={close} aria-label="Close">U / ESC</button></h3>
        <div className="sm-tabs" role="tablist"><button role="tab" aria-selected={tab === 'sensors'} className={tab === 'sensors' ? 'on' : ''} onClick={() => setTab('sensors')}>SENSORS</button><button role="tab" aria-selected={tab === 'vehicles'} className={tab === 'vehicles' ? 'on' : ''} onClick={() => setTab('vehicles')}>VEHICLES</button><button role="tab" aria-selected={tab === 'closet'} className={tab === 'closet' ? 'on' : ''} onClick={() => setTab('closet')}>CLOSET</button><button role="tab" aria-selected={tab === 'skin'} className={tab === 'skin' ? 'on' : ''} onClick={() => setTab('skin')}>SKIN</button></div>
        {tab === 'skin' ? <SkinTab close={close} /> : tab === 'closet' ? <ClosetTab close={close} /> : tab === 'vehicles' ? <VehicleTab close={close} /> : (
        <div className="sm-body">
          <ul className="sm-list">
            {SENSOR_IDS.map((id) => {
              const d = SENSORS[id];
              return (
                <li key={id}>
                  <button className={`sm-item ${sel === id ? 'on' : ''}`} onClick={() => setSel(id)}>
                    <i style={{ background: d.css }} /><b title={tip(id)}>{d.short}</b><span title={tip(id)}>{d.name}</span>
                    {s?.sensor === id && <em>FITTED</em>}
                    <small>{Math.round(s?.batteries?.[id] ?? 100)}%</small>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="sm-detail">
            <div className="sm-top">
              <ModelPreview sensor={sel} mode={ok ? mode : sd.water ? 'drone' : 'hand'} />
              <div>
                <h2 style={{ color: sd.css }} title={tip(sel)}>{sd.name}</h2>
                <p>{sd.desc}</p>
                <div className="sm-detects">{sd.detects.map((t) => <span key={t}>{t}</span>)}</div>
              </div>
            </div>
            <div className="sm-specs">
              <Spec k="INVESTIGATION DEPTH" v={`${sd.depth} m`} f={sd.depth / 30} t={tip('depth')} />
              <Spec k="FOOTPRINT (HAND / DRONE @12 m)" v={`${footprint(sel, 'hand').toFixed(1)} / ${sd.noDrone ? '--' : footprint(sel, 'drone', 12).toFixed(1)} m`} f={footprint(sel, 'hand') / 5} t={tip('footprint')} />
              <Spec k="SURVEY SPEED (ON FOOT)" v={`${sd.speed} m/s`} f={sd.speed / 2} t={tip('speed')} />
              <Spec k="ACCURACY" v={`${Math.round(sd.accuracy * 100)}%`} f={sd.accuracy} />
              <Spec k="SENSITIVITY" v={`${Math.round(sd.sensitivity * 100)}%`} f={sd.sensitivity} />
              <Spec k="DATA RATE" v={`${sd.rate} Hz`} f={sd.rate / 10} />
              <Spec k="POWER DRAW" v={`${sd.drain} %/min`} f={sd.drain / 6} />
              <Spec k="OUTPUT" v={sd.product} f={1} t={tipProduct(sd.product)} />
              <Spec k="READS" v={sd.channels.map((c) => c.id === 'tmi' ? 'TMI (nT)' : c.unit).join(' / ')} f={1} t={sd.channels.map((c) => GLOSSARY[c.id]).filter(Boolean).join(' ')} />
            </div>
            <div className="sm-modes">
              {Object.values(MODES).map((m) => {
                const dis = !canMountOn(sel, m.id);
                return (
                  <button key={m.id} className={`sm-mode ${mode === m.id ? 'on' : ''}`} disabled={dis} onClick={() => setMode(m.id)}>
                    <b>{m.label}{sel === 'grav' && !dis && (m.id === 'rover' || m.plane) && <em title="Real gravity needs levelling, drift correction and a base-station loop: simplified here." style={{ marginLeft: 6, fontSize: '0.7em', padding: '1px 5px', border: '1px solid #ff8fd8', color: '#ff8fd8', borderRadius: 3, fontStyle: 'normal', letterSpacing: '0.05em' }}>EXPERIMENTAL</em>}</b><span>{dis ? (sd.water ? 'An echosounder works only in water: fit it to the survey boat or the submersible UAV.' : sd.mounts ? 'Too delicate for this: it rides the rover or a plane.' : 'Needs ground contact: electrodes / geophones cannot fly.') : m.desc}</span>
                  </button>
                );
              })}
            </div>
            <div className="sm-actions">
              <button className="btn primary" disabled={!ok} onClick={deploy}>DEPLOY {sd.short} - {MODES[mode].short}</button>
              {s?.sensor && <button className="btn" onClick={() => { S_()?.unequip(); }}>UNEQUIP {SENSORS[s.sensor].short}</button>}
              {s?.drone && <button className="btn" onClick={() => { S_()?.recallDrone(); }}>RECALL DRONE ({Math.round(s.drone.dist)} m)</button>}
            </div>
            <p className="fine">Rover and drone appear next to you; walk up and press K to drive / launch. A plane mount is fitted to the airbase plane: board it (K) and fly, it records while airborne. Readings are saved per instrument and kept when you switch platforms.</p>
          </div>
        </div>)}
      </div>
    </div>
  );
}


// ---------------------------------------------------------------- WORLD COVERAGE: the complete 2D map of what is mapped, per sensor
const LAYERS_UI = [['surface', 'ISLAND SURFACE'], ['cave0', 'RIDGE MINE'], ['cave1', 'SUNKEN GROTTO'], ['water', 'LAKE / RIVER / PIT BEDS']];
function WorldCoverage({ S, s }) {
  const [layer, setLayer] = useState(S.layerNow()), [on, setOn] = useState(() => new Set(SENSOR_IDS)), [zoom, setZoom] = useState(1), [pan, setPan] = useState([0, 0]);
  const cv = useRef(null), drag = useRef(null), viewRef = useRef(null);
  const base = layerView(S, layer), ext = base.extent / zoom, cx = base.cx + pan[0], cz = base.cz + pan[1];
  useRaf(() => {
    const Sx = S_(); if (!Sx || !cv.current) return;
    viewRef.current = { cx, cz, extent: ext };
    paintWorld(cv.current, Sx, { layer, sensors: on, cx, cz, extent: ext, base: islandImage(), pose: Sx.pose() });
  }, true);
  const cov = S.coverage(layer), toggle = (id) => setOn((q) => { const n = new Set(q); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pickLayer = (l) => { setLayer(l); setZoom(1); setPan([0, 0]); };
  const onDown = (e) => { drag.current = { x: e.clientX, y: e.clientY, pan: [...pan] }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onMove = (e) => {
    const d = drag.current; if (!d || !cv.current) return;
    const k = ext / cv.current.getBoundingClientRect().width;
    setPan([d.pan[0] - (e.clientX - d.x) * k, d.pan[1] - (e.clientY - d.y) * k]);
  };
  const onUp = () => { drag.current = null; };
  const onWheel = (e) => setZoom((z) => Math.max(1, Math.min(14, z * (e.deltaY > 0 ? 1 / 1.25 : 1.25))));
  const km2 = (m2) => (m2 >= 1e6 ? `${(m2 / 1e6).toFixed(2)} km2` : `${Math.round(m2).toLocaleString()} m2`);
  const unmapped = Math.max(0, cov.area - cov.union.m2);
  return (
    <div className="smap-body">
      <div className="smap-view">
        <canvas ref={cv} width={760} height={760} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel} aria-label="World coverage map" />
      </div>
      <aside className="smap-side">
        <div className="seg wrap">{LAYERS_UI.map(([k, l]) => <button key={k} className={layer === k ? 'on' : ''} onClick={() => pickLayer(k)}>{l}</button>)}</div>
        <div className="lg-title">MAPPED BY SENSOR <em>{km2(cov.area)} surveyable</em></div>
        <div className="cov-list">
          {SENSOR_IDS.map((id) => {
            const c = cov.sensors[id], d = SENSORS[id];
            return (
              <button key={id} className={`cov-row ${on.has(id) ? 'on' : ''}`} onClick={() => toggle(id)} aria-pressed={on.has(id)}>
                <i style={{ background: d.css }} /><b>{d.short}</b><span className="cov-bar"><u style={{ width: `${Math.min(100, c.pct * 4)}%`, background: d.css }} /></span><em>{c.pct < 10 ? c.pct.toFixed(2) : c.pct.toFixed(1)}%</em>
                <small>{km2(c.m2)}</small>
              </button>
            );
          })}
        </div>
        <div className="stats">
          <Row k="ANY SENSOR" v={`${cov.union.pct.toFixed(2)}%  (${km2(cov.union.m2)})`} accent />
          <Row k="NOT YET MAPPED" v={`${(100 - cov.union.pct).toFixed(2)}%  (${km2(unmapped)})`} />
        </div>
        <div className="legend">
          <div className="lg-title">HOW TO READ IT</div>
          <p className="none"><b style={{ color: '#fff' }}>Dim ground</b> has never been measured by the sensors you have switched on. <b style={{ color: '#fff' }}>Bright, tinted ground</b> is mapped: the tint is the colour of the instrument. Click a sensor to show or hide it.</p>
          <p className="none">Surveyed lines are only 1-4 m wide on a 1.7 km map: zoom in (wheel) to see them; drag to pan. Yellow rings are anomalies, diamonds are saved locations, green stars are confirmed ore.</p>
        </div>
        <div className="row-btns"><button onClick={() => setOn(new Set(SENSOR_IDS))}>ALL SENSORS</button><button onClick={() => setOn(new Set())}>NONE</button><button onClick={() => { setZoom(1); setPan([0, 0]); }}>RESET VIEW</button></div>
        <div className="lst"><div className="lg-title">THIS LAYER NOW</div><p className="none">You are in: {s?.layer === layer ? 'this layer' : LAYERS_UI.find(([k]) => k === (s?.layer ?? 'surface'))?.[1]}. The map shows the layer you pick; your position appears only on your own layer.</p></div>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- LAST SENSOR tab: what this instrument's output is, and the LiDAR numbers
function OutputInfo({ S, sens, view }) {
  const sd = SENSORS[sens], st = sens === 'lidar' && S && view ? lidarStats(S, view.cx, view.cz, view.extent) : null;
  return (
    <div className="stats out-info">
      <Row k="INSTRUMENT" v={sd.name} accent />
      <Row k="PRODUCT" v={sd.product} />
      {sens === 'lidar' && (st
        ? <><Row k="AREA FLOWN" v={`${Math.round(st.area)} m2`} /><Row k="GROUND (DTM)" v={`${st.lo.toFixed(1)} to ${st.hi.toFixed(1)} m`} /><Row k="SURFACE MAX (DSM)" v={`${st.dsmHi.toFixed(1)} m`} /><Row k="MEAN CANOPY" v={`${st.canopy.toFixed(1)} m`} accent /></>
        : <Row k="RETURNS" v="none in this view" />)}
      <p className="none">{sd.desc}</p>
    </div>
  );
}

// ---------------------------------------------------------------- GEOPHYSICAL MAP (MAG_MAP)
export function SurveyMap() {
  const open = useGame('surveyMap'), s = useGame('survey');
  const [sensor, setSensor] = useState(null), [ch, setCh] = useState(null), [tab, setTab] = useState('plan');
  const [ext, setExt] = useState(220), [follow, setFollow] = useState(true), [centre, setCentre] = useState(null);
  const [opts, setOpts] = useState({ contours: true, shade: true, points: true }), [mark, setMark] = useState(false), [sel, setSel] = useState(null);
  const [lsub, setLsub] = useState('cloud'), [yaw, setYaw] = useState(35);
  const cv = useRef(null), pf = useRef(null), view = useRef(null), drag = useRef(null);
  const outSens = s?.lastSensor ?? s?.sensor ?? null, outLay = outSens ? LAYOUT[outSens] : null;   // (LAST SENSOR tab: the instrument fitted most recently, even after it is taken off)
  const sens = sensor ?? s?.sensor ?? 'mag', sd = SENSORS[sens];
  const chan = ch === 'ternary' && sens === 'gamma' ? 'ternary' : ch && sd.channels.some((c) => c.id === ch) ? ch : sens === 'gamma' ? 'ternary' : sd.channels[0].id;
  useRaf(() => {
    const S = S_(); if (!S) return;
    const pose = S.pose(), c = follow || !centre ? pose : centre;
    view.current = { sensor: sens, ch: chan, cx: c.x, cz: c.z, extent: ext, ...opts };
    if (tab === 'plan' && cv.current) paintMap(cv.current, S, view.current, pose);
    if (tab === 'profile' && pf.current) paintProfile(pf.current, S, sens);
    if (tab === 'out' && outSens) { view.current = { cx: c.x, cz: c.z, extent: ext }; paintOutput(cv.current, pf.current, S, outSens, { cx: c.x, cz: c.z, extent: ext, yaw, lidar: lsub }, pose); }
  }, open);
  if (!open) return null;
  const S = S_();
  const close = () => store.set({ surveyMap: false });
  const toWorld = (e) => { const r = cv.current.getBoundingClientRect(), v = view.current; return [v.cx - v.extent / 2 + ((e.clientX - r.left) / r.width) * v.extent, v.cz - v.extent / 2 + ((e.clientY - r.top) / r.height) * v.extent, r.width]; };
  const onDown = (e) => { drag.current = { x: e.clientX, y: e.clientY, cx: view.current?.cx, cz: view.current?.cz, moved: false }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onMove = (e) => {
    const d = drag.current; if (!d) return;
    const r = cv.current.getBoundingClientRect(), k = view.current.extent / r.width, dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) > 4) { d.moved = true; setFollow(false); setCentre({ x: d.cx - dx * k, z: d.cz - dy * k }); }
  };
  const onUp = (e) => {
    const d = drag.current; drag.current = null;
    if (!d || d.moved || !S || tab === 'out') return;
    const [x, z, w] = toWorld(e), tol = (14 / w) * view.current.extent;
    if (mark) { S.addMarker(x, z); setMark(false); return; }
    const near = [...S.waypoints.filter((q) => q.status === 'active' || q.status === 'empty').map((q) => ({ kind: 'w', id: q.id, x: q.x, z: q.z })), ...S.anomalies.filter((a) => a.sensor === sens && (!a.status || a.status === 'active')).map((a) => ({ kind: 'a', id: a.id, x: a.x, z: a.z }))]
      .map((q) => ({ ...q, d: Math.hypot(q.x - x, q.z - z) })).filter((q) => q.d < tol).sort((a, b) => a.d - b.d)[0];
    setSel(near ? { kind: near.kind, id: near.id, x: near.x, z: near.z } : { kind: 'p', x, z });
  };
  const onWheel = (e) => setExt((v) => Math.max(40, Math.min(1400, v * (e.deltaY > 0 ? 1.2 : 1 / 1.2))));
  const lg = S ? legend(S, sens, chan) : null, st = S && chan !== 'ternary' ? S.chan(sens, chan).stats : null, chanObj = S && S.chan(sens, chan === 'ternary' ? 'Th' : chan);
  const surveyed = SENSOR_IDS.filter((id) => id === s?.sensor || (S && SENSORS[id].channels.some((c) => S.channels.get(`${S.layer === 'surface' ? '' : S.layer + ':'}${id}.${c.id}`)?.count)));
  const it = sel && S ? interpret(S.anomalies, sel.x, sel.z, 28, S.layer) : null;
  const selA = sel?.kind === 'a' ? S?.anomalies.find((a) => a.id === sel.id) : null;
  const list = (s?.list ?? []).filter((a) => a.sensor === sens && a.layer === S?.layer);
  const saved = (s?.waypoints ?? []).filter((w) => w.layer === S?.layer && w.status !== 'dismissed' && w.status !== 'resolved');
  const navigate = (a) => { const w = a.saved ? S.waypoints.find((q) => q.anomalyId === a.id) : S.saveAnomaly(a.id); if (w && S.target !== w.id) S.setTarget(w.id); };
  return (
    <div className="survey-modal" role="dialog" aria-label="Geophysical map">
      <div className="panel smap">
        <h3 className="panel-title">GEOPHYSICAL MAP <small>{sd.short === 'MAG' ? 'MAG_MAP' : `${sd.short}_MAP`} - {sd.product} - {LAYER_NAME[s?.layer] ?? 'SURFACE'}</small><button className="x" onClick={close} aria-label="Close">Z / ESC</button></h3>
        <div className="smap-bar">
          {tab !== 'world' && tab !== 'out' && <div className="seg">{(surveyed.length ? surveyed : [sens]).map((id) => <button key={id} className={id === sens ? 'on' : ''} style={{ '--c': SENSORS[id].css }} onClick={() => { setSensor(id); setCh(null); }}>{SENSORS[id].short}</button>)}</div>}
          {tab !== 'world' && tab !== 'out' && sens === 'gamma' && <div className="seg">{['ternary', 'K', 'U', 'Th'].map((c) => <button key={c} className={chan === c ? 'on' : ''} onClick={() => setCh(c)}>{c === 'ternary' ? 'K-Th-U' : c}</button>)}</div>}
          <div className="seg">{[['plan', 'PLAN MAP'], ['profile', 'LINE PROFILE'], ['out', outSens ? `LAST SENSOR: ${SENSORS[outSens].short}` : 'LAST SENSOR'], ['world', 'WORLD COVERAGE']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
          {tab === 'out' && outSens === 'lidar' && <div className="seg">{LIDAR_VIEWS.map(([k, l]) => <button key={k} className={lsub === k ? 'on' : ''} onClick={() => setLsub(k)}>{l}</button>)}{lsub === 'cloud' && <><button onClick={() => setYaw((y) => y - 30)} aria-label="Rotate left">&lt;</button><button onClick={() => setYaw((y) => y + 30)} aria-label="Rotate right">&gt;</button></>}</div>}
          {tab === 'out' && outLay?.main && <div className="seg"><button className={follow ? 'on' : ''} onClick={() => { setFollow(true); setCentre(null); }}>FOLLOW</button><button onClick={() => setExt((v) => Math.max(40, v / 1.4))}>+</button><button onClick={() => setExt((v) => Math.min(1400, v * 1.4))}>-</button></div>}
          {tab === 'plan' && (
            <div className="seg">
              {[['contours', 'CONTOURS'], ['shade', 'SUN-SHADE'], ['points', 'STATIONS']].map(([k, l]) => <button key={k} className={opts[k] ? 'on' : ''} onClick={() => setOpts((o) => ({ ...o, [k]: !o[k] }))}>{l}</button>)}
              <button className={follow ? 'on' : ''} onClick={() => { setFollow(true); setCentre(null); }}>FOLLOW</button>
              <button onClick={() => setExt((v) => Math.max(40, v / 1.4))}>+</button><button onClick={() => setExt((v) => Math.min(1400, v * 1.4))}>-</button>
              <button className={mark ? 'on' : ''} onClick={() => setMark((m) => !m)}>PLACE MARKER</button>
            </div>
          )}
        </div>
        {tab === 'world' ? <WorldCoverage S={S} s={s} /> : (
        <div className="smap-body">
          <div className={`smap-view ${tab === 'out' ? 'out' : ''}`}>
            {tab === 'out' ? (!outSens ? <p className="none">Fit an instrument (U) and survey: its own output (radargram, spectrum, point cloud...) appears here and stays after you take it off.</p> : <>
              {outLay.main && <canvas ref={cv} width={600} height={600} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onWheel={onWheel} aria-label={`${SENSORS[outSens].short} output map`} />}
              {outLay.sub && <canvas ref={pf} width={760} height={460} aria-label={`${SENSORS[outSens].short} output`} />}</>)
              : tab === 'plan'
              ? <canvas ref={cv} width={600} height={600} className={mark ? 'marking' : ''} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onWheel={onWheel} aria-label="Geophysical plan map" />
              : <canvas ref={pf} width={760} height={460} aria-label="Line profile" />}
          </div>
          <aside className="smap-side">
            {tab === 'out' && outSens && <OutputInfo S={S} sens={outSens} view={view.current} />}
            {tab !== 'out' && lg && (
              <div className="legend">
                <div className="lg-title" title={tip(chan === 'ternary' ? 'radiometric' : chan)}>{chan === 'ternary' ? 'RADIOMETRIC TERNARY (R=K G=Th B=U)' : `${lg.label} (${lg.unit})`}</div>
                <div className="lg-ramp" style={{ background: lg.css }} />
                <div className="lg-ticks">{lg.ticks.map((t) => <span key={t.t} style={{ left: `${t.t * 100}%` }}>{t.label}</span>)}</div>
              </div>
            )}
            <div className="stats">
              <Row k="READINGS" v={chanObj?.count ?? 0} />
              <Row k="AREA" v={`${Math.round(chanObj?.measuredArea() ?? 0)} m2`} />
              {st?.n ? <Row k="BACKGROUND" v={`${(sd.channels.find((c) => c.id === chan)?.mode === 'log' ? Math.pow(10, st.bg) : st.bg).toFixed(sd.channels[0].digits)} ${sd.channels.find((c) => c.id === chan)?.unit}`} /> : <Row k="BACKGROUND" v="need more data" />}
              <Row k="ANOMALIES" v={list.length} accent t={tip('anomaly')} />
            </div>
            {it && (
              <div className="interp">
                <div className="lg-title">{selA ? `A${selA.id} ` : ''}INTERPRETATION <em>{it.confidence ? `${it.confidence}% conf.` : ''}</em></div>
                <b>{it.title ?? 'NO ANOMALY HERE'}</b>
                <p>{it.text || 'No anomalous readings near this point. Survey more lines or try another instrument.'}</p>
                {it.targets?.length > 0 && <p className="tg">Possible: {it.targets.map(mineralName).join(', ')}. <i>Unconfirmed until excavated.</i></p>}
                {it.sensors?.length > 0 && <p className="tg">Evidence: {it.sensors.map((x) => SENSORS[x].short).join(' + ')}</p>}
                <div className="row-btns">
                  {selA && <button onClick={() => S.saveAnomaly(selA.id)} disabled={selA.saved}>{selA.saved ? 'SAVED' : 'SAVE LOCATION'}</button>}
                  {sel.kind === 'p' && <button onClick={() => { S.addMarker(sel.x, sel.z); setSel(null); }}>MARK HERE</button>}
                </div>
              </div>
            )}
            <div className="lst">
              <div className="lg-title">ANOMALIES ({sd.short})</div>
              {list.length ? list.slice(0, 14).map((a) => (
                <div key={a.id} className={`li ${sel?.id === a.id && sel.kind === 'a' ? 'on' : ''}`} onClick={() => { setSel({ kind: 'a', id: a.id, x: a.x, z: a.z }); setFollow(false); setCentre({ x: a.x, z: a.z }); }}>
                  <i style={{ background: sigColor(a.intensity / 100) }} /><span><b>A{a.id}</b> {a.title}</span><em>{a.intensity}% ~{a.depth.toFixed(1)}m {Math.round(a.dist)}m</em>
                  <button onClick={(e) => { e.stopPropagation(); navigate(a); }}>GO</button>
                </div>
              )) : <p className="none">None yet. Walk / drive / fly parallel lines over the area.</p>}
            </div>
            <div className="lst">
              <div className="lg-title">SAVED LOCATIONS ({saved.length})</div>
              {saved.map((w) => (
                <div key={w.id} className={`li ${s.target?.id === w.id ? 'on' : ''}`}>
                  <i style={{ background: w.sensor ? SENSORS[w.sensor].css : '#fff' }} />
                  <span><b>W{w.id}</b> {w.title}</span>
                  <em title="Marker status">{w.state}{w.status === 'empty' ? ' - CLEAR IT WITH X' : ''} - {Math.round(w.dist)}m</em>
                  {w.status === 'active' && <button onClick={() => S.setTarget(w.id)}>{s.target?.id === w.id ? 'ON' : 'NAV'}</button>}
                  {w.status === 'active' && w.layer === 'surface' && <button title={w.water ? 'Ore under water: send the dredge boat' : w.machine ? 'Estimated too deep for a pickaxe: send the excavator' : 'Estimated within pickaxe reach (1.5 m); the excavator works too'} className={w.machine || w.water ? 'need' : ''} onClick={() => S.callExcavator(S.waypoints.find((q) => q.id === w.id))}>{w.water ? 'DREDGE' : 'EXCAVATE'}</button>}
                  {w.status === 'empty' && <button className="need" onClick={() => S.dismissWaypoint(w.id)} aria-label="Dismiss empty anomaly" title="Remove this marker: nothing was found here">X</button>}
                </div>
              ))}
            </div>
          </aside>
        </div>)}
        <p className="fine smap-foot">Drag to pan - wheel to zoom - click an anomaly to interpret it - X saves the alerted anomaly - Z closes. The WORLD COVERAGE tab shows everything you have mapped, per sensor.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- FINDINGS / PROJECTS tab on the right (P)
const SHORT = { mag: 'MAG', emi: 'EMI', ip: 'IP', res: 'RES', seis: 'SEIS', gpr: 'GPR', gamma: 'GAMMA', grav: 'GRAV' };
export function FindingsPanel() {
  const open = useGame('findingsOpen'), s = useGame('survey');
  const [tab, setTab] = useState('findings');
  if (!open) return null;
  const S = S_(), list = s?.findings ?? [], projects = s?.projects ?? [], raw = s?.list ?? [];
  return (
    <aside className="panel findings-panel live" aria-label="Findings and projects">
      <h3 className="panel-title">{tab === 'findings' ? 'FINDINGS' : 'PROJECTS'} <small>P TO HIDE</small></h3>
      <div className="sm-tabs"><button title={tip('finding')} className={tab === 'findings' ? 'on' : ''} onClick={() => setTab('findings')}>FINDINGS ({list.length})</button><button title={tip('prj')} className={tab === 'projects' ? 'on' : ''} onClick={() => setTab('projects')}>PROJECTS ({projects.length})</button></div>
      {tab === 'findings' ? (
        <div className="fp-list">
          {!list.length && <p className="fine">Nothing yet. Survey with any instrument (hand, rover, drone or plane): every anomaly is georeferenced and instruments that overlap are read together. A finding can be saved to a project; a bare anomaly cannot.</p>}
          {list.map((f) => (
            <div key={f.id} className={`fp-item ${f.barren ? 'barren' : ''}`}>
              <div className="fp-h"><b>{f.title}</b><em title="Confidence: how strongly the readings point to a real, interpretable target. It is not proof of ore.">{f.confidence}%</em></div>
              <div className="fp-chips">{f.sensors.map((q) => <span key={q} title={tip(q)}>{SHORT[q] ?? q}</span>)}<span className="lv" title="How many different instruments agree on this spot: more instruments means more confidence.">{f.level === 'single' ? 'SINGLE' : f.level === 'dual' ? 'DUAL' : 'MULTI'}</span>{f.layer !== 'surface' && <span>{f.layer.toUpperCase()}</span>}</div>
              <p>{f.text}</p>
              {f.candidates.length > 0 && <div className="fp-cand">{f.candidates.map((c) => <span key={c.name} className={c.barren ? 'b' : ''}>{c.name}</span>)}</div>}
              {f.more.length > 0 && <p className="fine">Narrow it down with: {f.more.map((q) => SHORT[q]).join(', ')}</p>}
              <div className="fp-row"><small title="Distance from you, then map coordinates (easting, northing)">{Math.round(f.dist)} m · E {f.x.toFixed(0)} N {(-f.z).toFixed(0)}{f.x > 10000 ? ' · MAP 2' : ''}</small>{f.prj ? <span className="saved" title={tip('prj')}>IN {f.prj} (project)</span> : null}</div>
              <div className="fp-act">
                {projects.map((q) => <button key={q.id} className={`btn ${f.prj === q.id ? 'primary' : ''}`} onClick={() => S?.saveFinding(f.id, q.id)}>{f.prj === q.id ? '' : f.prj ? 'MOVE TO ' : 'SAVE TO '}{q.name}</button>)}
                <button className="btn" onClick={() => S?.saveFinding(f.id, 'new')}>+ NEW PROJECT</button>
              </div>
            </div>
          ))}
          {raw.length > 0 && <details className="fp-raw"><summary title={tip('anomaly')}>RAW ANOMALIES ({raw.length}) - not saveable</summary>{raw.slice(0, 30).map((a) => <div key={a.id} className="fp-a"><span>{SHORT[a.sensor] ?? a.sensor}</span><span>{a.title}</span><em>{a.intensity}%</em></div>)}</details>}
        </div>
      ) : (
        <div className="fp-list">
          <div className="fp-act"><button className="btn" onClick={() => S?.newProject()}>+ NEW PROJECT</button></div>
          {!projects.length && <p className="fine">No project yet. Save findings from the FINDINGS tab; then send the project to ATS Mining and CAT will excavate every location, in both maps.</p>}
          {projects.map((q) => (
            <div key={q.id} className="fp-item">
              <div className="fp-h"><input defaultValue={q.name} maxLength={24} onBlur={(e) => S?.renameProject(q.id, e.target.value)} aria-label="Project name" /><em>{q.items.length}</em></div>
              {q.items.map((i) => (
                <div key={i.id} className="fp-sub">
                  <input defaultValue={i.label} maxLength={60} onBlur={(e) => S?.editItem(i.id, { label: e.target.value })} aria-label="Finding label" />
                  <small>E {i.x.toFixed(0)} N {(-i.z).toFixed(0)} · MAP {i.map} · {i.sensors.map((x) => SHORT[x]).join('+')} · {i.ore ? 'ORE UNDER IT' : 'NO ORE FOUND HERE'}</small>
                  <div className="fp-act">
                    <select value={q.id} onChange={(e) => S?.moveItem(i.id, e.target.value)} aria-label="Move to project">{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="new">+ new project</option></select>
                    <button className="btn" onClick={() => S?.removeItem(i.id)}>REMOVE</button>
                  </div>
                </div>
              ))}
              <div className="fp-act">
                <button className="btn primary" disabled={!q.items.some((i) => i.ore && i.layer === 'surface')} onClick={() => S?.sendProject(q.id)}>{q.sent ? 'RESEND TO ATS MINING' : 'SEND TO ATS MINING'}</button>
                <button className="btn" onClick={() => S?.removeProject(q.id)}>DELETE</button>
              </div>
              {q.sent && <p className="fine">Sent: go to CAT on the top floor of ATS Mining to confirm the excavation.</p>}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
