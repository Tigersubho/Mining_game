'use client';
import { useEffect, useRef } from 'react';
import { store, useGame, dismiss } from '../ui/store';
import { cashLine } from '../ui/noticeTray';
import { engine } from '../ui/engine';
import { cardinal, fmtCoord, kmh, fmtElev, compassMarks } from '../ui/format';
import { MINERALS } from '../engine/gameplay/ore';
import { SurveyStatus, AnomalyAlert, TargetNav, DroneViews, FindingsPanel } from './Survey';
import { SENSORS } from '../engine/survey/sensors';
import { ShmsHud } from './Shms';
import { AorvisHud } from './Aorvis';
import { AtsHud } from './Ats';
import Casino from './Casino';

export const Panel = ({ title, className = '', children, ...rest }) => (
  <section className={`panel ${className}`} {...rest}>
    {title && <h3 className="panel-title">{title}</h3>}
    {children}
  </section>
);

const Row = ({ k, v, accent }) => (
  <div className="row"><span className="k">{k}</span><span className={`v ${accent ? 'accent' : ''}`}>{v}</span></div>
);

// ---------------------------------------------------------------- compass tape
const MARKS = compassMarks();
const PX = 4; // px per degree
function SitPrompt() {
  const sit = useGame('sit'), uiOpen = useGame('surveyMenu'); if (!sit || uiOpen) return null;
  return <button className="shms-prompt sit-prompt" onClick={() => engine.current?.sit?.toggle()}><kbd>1</kbd> {sit.text}</button>;
}

function Compass() {
  const h = useGame('heading');
  return (
    <div className="compass" role="img" aria-label={`Heading ${Math.round(h)} degrees ${cardinal(h)}`}>
      <div className="tape" style={{ transform: `translateX(${-(h + 360) * PX}px)` }}>
        {MARKS.map((m) => (
          <i key={m.deg} className={`tick ${m.label ? 'card' : m.major ? 'major' : ''}`} style={{ left: m.deg * PX }}>{m.label && <b>{m.label}</b>}</i>
        ))}
      </div>
      <span className="needle" />
      <span className="bearing">{String(Math.round(h) % 360).padStart(3, '0')} {cardinal(h)}</span>
    </div>
  );
}

// ---------------------------------------------------------------- site map
function Minimap() {
  const bg = useRef(null), fg = useRef(null);
  const open = useGame('mapOpen');
  useEffect(() => {
    engine.current?.attachMinimap(bg.current, fg.current);
    return () => engine.current?.detachMinimap();
  }, []);
  return (
    <Panel title="SITE MAP" className={`map ${open ? 'big' : ''}`}>
      <button className="map-body" onClick={() => store.set((s) => ({ mapOpen: !s.mapOpen }))} aria-label="Toggle large map">
        <canvas ref={bg} width={512} height={512} />
        <canvas ref={fg} width={512} height={512} />
        <span className="north">N</span>
      </button>
    </Panel>
  );
}

// ---------------------------------------------------------------- readouts
function Readouts() {
  const s = { region: useGame('region'), x: useGame('x'), z: useGame('z'), elev: useGame('elev'), speed: useGame('speed'), state: useGame('state') };
  const c = fmtCoord(s.x, s.z);
  const ats = useGame('ats'), cash = cashLine(ats?.wallet, ats?.bills);
  const chips = useGame('casino')?.chips;
  return (
    <Panel title="SITE DATA" className="readouts">
      <Row k="ZONE" v={s.region} accent />
      <Row k="E" v={`${c.e} m`} />
      <Row k="N" v={`${c.n} m`} />
      <Row k="ELEV" v={`${fmtElev(s.elev)} m`} />
      <Row k="SPEED" v={`${kmh(s.speed)} km/h`} />
      <Row k="STATUS" v={s.state} />
      {cash && <Row k="CASH" v={cash.replace(/^cash /, '')} accent={cash.includes('owed')} />}
      {chips > 0 && <Row k="CHIPS" v={chips.toLocaleString('en-US')} />}
    </Panel>
  );
}

// ---------------------------------------------------------------- field kit
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function FieldKit() {
  const lamp = useGame('lamp'), spread = useGame('spread');
  const equipped = useGame('equipped'), ore = useGame('ore'), samples = useGame('samples'), tool = useGame('tool'), survey = useGame('survey');
  const sensor = survey?.sensor && SENSORS[survey.sensor];
  const sensorInHand = equipped && tool === 'sensor';
  return (
    <Panel title="FIELD KIT" className="kit">
      <Row k="PICKAXE" v={<span className={`pill ${equipped && !sensorInHand ? 'on' : ''}`}>{equipped && !sensorInHand ? 'READY' : 'STOWED'}</span>} />
      {sensor && <Row k={sensor.short} v={<span className={`pill ${sensorInHand || survey.mode !== 'hand' ? 'on' : ''}`}>{survey.mode !== 'hand' ? survey.mode.toUpperCase() : sensorInHand ? 'IN HAND' : 'STOWED'}</span>} />}
      <Row k="HEADLAMP [L]" v={<span className={`pill ${lamp.on ? 'on' : ''}`}>{lamp.on ? 'ON' : 'OFF'} {Math.round(lamp.battery)}%</span>} />
      {spread && <Row k="MINERALS SHIFT" v={mmss(spread.left)} />}
      <Row k="SAMPLES" v={ore} accent />
      <div className="minerals">
        {Object.entries(MINERALS).filter(([key]) => samples[key]).map(([key, m]) => (
          <div key={key} className={`mineral ${samples[key] ? 'has' : ''}`}>
            <i style={{ background: `#${m.color.toString(16).padStart(6, '0')}` }} />
            <span>{m.name}</span><b>{samples[key] || 0}</b>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------- dive gauges
const Bar = ({ value, warn }) => <div className={`bar-gauge ${warn ? 'warn' : ''}`}><i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} /></div>;
function DriveGauge() {
  const d = useGame('drive');
  if (!d) return null;
  return (
    <Panel title="VEHICLE" className="dive">
      <Row k="MODEL" v={d.name} accent />
      <Row k="SPEED" v={`${kmh(d.speed)} km/h`} />
      <Row k="TOP / BOOST" v={`${kmh(d.top)} / ${kmh(d.boostTop)}`} />
      <Row k="BOOST" v={d.boosting ? 'ACTIVE' : `${Math.round(d.boost * 100)} %`} />
      <Bar value={d.boost} warn={d.boost < 0.2} />
    </Panel>
  );
}
function DiveGauge() {
  const d = useGame('dive');
  if (!d) return null;
  const scuba = d.mode === 'scuba';
  const supply = scuba ? d.tank / 100 : d.air;
  return (
    <Panel title="DIVE" className="dive">
      <Row k="DEPTH" v={`${d.depth.toFixed(1)} m`} accent />
      <Row k="PRESSURE" v={`${d.atm.toFixed(1)} atm`} />
      <Row k={scuba ? 'TANK' : 'BREATH'} v={scuba ? `${Math.round(d.tank)} %` : `${Math.ceil(d.airSec)} s`} />
      <Bar value={supply} warn={supply < 0.25} />
    </Panel>
  );
}

// ---------------------------------------------------------------- notices + prompt
function Notice({ n }) {
  const ms = n.kind === 'zone' ? 3200 : n.next ? 4200 : 2800;
  useEffect(() => { const t = setTimeout(() => dismiss(store, n.id), ms); return () => clearTimeout(t); }, [n.id, ms, n.bump]);
  return <div key={n.bump} className={`notice ${n.kind}`} style={{ animationDelay: `0s, ${ms - 500}ms` }} role="status">{n.kind === 'zone' && <small>ENTERING</small>}{n.text}{n.next && <span className="next">Next: {n.next}</span>}</div>;
}
const Notices = () => <div className="notices">{useGame('notices').map((n) => <Notice key={n.id} n={n} />)}</div>;
const NpcTag = () => { const t = useGame('npcLabel'); return t ? <div className="npctag">{t}</div> : null; };
const Prompt = () => { const h = useGame('hint'); return <div className={`prompt ${h ? 'show' : ''}`} aria-live="polite">{h}</div>; };

// ---------------------------------------------------------------- controls reference (desktop)
const KEYS = [['W A S D', 'Move'], ['SHIFT', 'Sprint'], ['SPACE', 'Jump / swim up'], ['C', 'Dive / swim down'], ['G', 'Scuba gear'], ['K', 'Drive car / rover, launch drone'], ['SHIFT', 'Boost (in a car)'], ['L', 'Headlamp'], ['F', 'Equip / stow tool'], ['E  /  CLICK', 'Use pickaxe (dig) / mark'], ['U', 'Geophysical equipment'], ['J', 'Work orders, bills and Mayors'], ['F6', 'Time of day: day / midday / night / auto'], ['1', 'Sit on a free seat / stand up'], ['Z', 'Geophysical map'], ['Q', 'Swap pickaxe / sensor'], ['X', 'Save anomaly location'], ['Y', 'Call an excavator (deep ore)'], ['T', 'Continue survey (dismiss)'], ['O', 'Drone off'], ['MOUSE', 'Look'], ['M', 'Large map'], ['R', 'Return to hub'], ['H', 'Show / hide this panel'], ['ESC', 'Pause']];
function Help() {
  const open = useGame('controlsOpen'), touch = useGame('touch');
  useEffect(() => {
    const f = (e) => { if (e.code === 'KeyH' && !e.repeat && !/INPUT|SELECT|TEXTAREA/.test(e.target?.tagName ?? '')) store.set((s) => ({ controlsOpen: !s.controlsOpen })); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);
  if (touch) return null;
  if (!open) return <button type="button" className="help-chip" onClick={() => store.set({ controlsOpen: true })}><kbd>H</kbd> CONTROLS</button>;
  return <Panel title="CONTROLS" className="help">{KEYS.map(([k, v], i) => <Row key={`${k}-${i}`} k={k} v={v} />)}</Panel>;
}

// ---------------------------------------------------------------- clock / day phase + photo mode
const ClockIcon = ({ icon }) => icon === 'moon'
  ? <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M11.5 10.6A5.6 5.6 0 0 1 5.4 2.2a6 6 0 1 0 8.4 8.4 5.6 5.6 0 0 1-2.3 0z" fill="currentColor" /></svg>
  : icon === 'dusk'
    ? <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 11a4.5 4.5 0 0 1 9 0z" fill="currentColor" /><path d="M1 13.5h14M8 2v2.2M2.8 5.6l1.5 1.5M13.2 5.6l-1.5 1.5" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" /></svg>
    : <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="3.2" fill="currentColor" /><path d="M8 1.2v2M8 12.8v2M1.2 8h2M12.8 8h2M3.2 3.2l1.4 1.4M11.4 11.4l1.4 1.4M12.8 3.2l-1.4 1.4M4.6 11.4l-1.4 1.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>;
function ClockBadge() {
  const c = useGame('clock'); if (!c) return null;
  return (
    <div className={`clock-badge ${c.icon}`} role="status" aria-label={`Time of day: ${c.phase}${c.time ? ` ${c.time}` : ''}`}>
      <ClockIcon icon={c.icon} /><b>{c.phase}</b>{c.time && <span>{c.time}</span>}
      <button type="button" className="photo-btn" title="Photo mode (F7)" aria-label="Photo mode" onClick={() => engine.current?.togglePhoto?.()}>PHOTO <kbd>F7</kbd></button>
    </div>
  );
}

export default function Hud() {
  const sv = useGame('survey'), flying = !!(sv?.drone?.active || sv?.boat), photo = useGame('photo');   // (one hook call: a second one behind `||` is skipped once the drone is active and React crashes)
  if (photo) return <div className="hud"><div className="photo-hint" role="status"><b>PHOTO MODE</b> F6 look, F7 back{' '}</div></div>;
  return (
    <div className="hud">
      <Compass />
      <TargetNav />
      <ShmsHud />
      <AorvisHud />
      <AtsHud />
      <Casino />
      <SitPrompt />
      <Notices />
      <div className="col tl"><ClockBadge /><Minimap /><SurveyStatus /><DiveGauge /><DriveGauge /></div>
      <div className="col tr">{flying ? <DroneViews /> : <><Readouts /><FieldKit /></>}</div>
      {!flying && <Help />}
      <FindingsPanel />
      <AnomalyAlert />
      <Prompt />
      <NpcTag />
    </div>
  );
}


