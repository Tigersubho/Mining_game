'use client';
import { MUNICIPALITIES } from '../engine/world/municipal';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, store } from '../ui/store';
import { engine } from '../ui/engine';
import { islandImage } from '../ui/islandImage';
import { fmtCoord, cardinal } from '../ui/format';
import { TERRAIN_SIZE } from '../engine/config';
import { getTwin, EXTRA } from '../ui/bridgeTwin';
import { SENSORS, SENSOR_BY_ID, COMPONENTS, SEV_COLOR, LEVEL_COLOR, LIMITS, SEVERITY, maintenanceLabel } from '../engine/gameplay/shms/model';

export { SENSORS as SHMS_SENSORS };
const shms = () => engine.current?.shms;
const clock = (t) => `T+${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const LVL = (l) => LEVEL_COLOR[l] ?? '#6b7b89';

// ---------------------------------------------------------------- small drawing helpers
/** a line chart with optional limit lines: series = [{t, value|...}], field picks the number */
function Chart({ series, field = 'value', color, limits = null, unit = '', h = 92, min, max }) {
  const W = 300, v = series.map((q) => q[field] ?? q.value);
  if (v.length < 2) return <div className="sh-chart empty">collecting data…</div>;
  let lo = min ?? Math.min(...v), hi = max ?? Math.max(...v); if (hi - lo < 1e-6) { hi += 1; lo -= 1; } const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const X = (i) => (i / (v.length - 1)) * W, Y = (x) => h - 14 - ((x - lo) / (hi - lo)) * (h - 22);
  return (
    <svg className="sh-chart" viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" role="img" aria-label={`${field} history`}>
      {[0.25, 0.5, 0.75].map((k) => <line key={k} x1="0" x2={W} y1={Y(lo + (hi - lo) * k)} y2={Y(lo + (hi - lo) * k)} className="grid" />)}
      {limits?.map((l, i) => l > lo && l < hi && <line key={i} x1="0" x2={W} y1={Y(l)} y2={Y(l)} stroke={SEV_COLOR[i + 1]} strokeDasharray="4 3" strokeWidth="1" />)}
      <polyline fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" points={v.map((x, i) => `${X(i).toFixed(1)},${Y(x).toFixed(1)}`).join(' ')} />
      <circle cx={X(v.length - 1)} cy={Y(v[v.length - 1])} r="3" fill={color} />
      <text x="3" y="10" className="ax">{hi.toFixed(hi > 50 ? 0 : 1)} {unit}</text><text x="3" y={h - 3} className="ax">{lo.toFixed(lo > 50 ? 0 : 1)}</text>
    </svg>
  );
}
const Stat = ({ k, v, accent }) => <div className="row"><span className="k">{k}</span><span className={`v ${accent ? 'accent' : ''}`}>{v}</span></div>;
const Badge = ({ color, children }) => <span className="sh-badge" style={{ borderColor: color, color }}>{children}</span>;

/** status colour of a live reading against the engineering limits (0 normal .. 3 critical) */
function sensorState(id, r) {
  if (!r) return 0;
  const b = (v, l) => (v >= l[2] ? 3 : v >= l[1] ? 2 : v >= l[0] ? 1 : 0);
  switch (id) {
    case 'anemometer': return r.speed > 20 ? 2 : r.speed > 14 ? 1 : 0;
    case 'temperature': return r.value > 40 || r.value < 0 ? 2 : r.value > 35 || r.value < 5 ? 1 : 0;
    case 'humidity': return r.value > 92 ? 2 : r.value > 85 ? 1 : 0;
    case 'strain': return b(r.value, LIMITS.strain);
    case 'tilt': return b(r.value, LIMITS.tilt);
    default: return Math.max(b(r.loss, LIMITS.loss), b(r.rate, LIMITS.corrRate));
  }
}
const reading = (id, r) => {
  if (!r) return '—';
  switch (id) {
    case 'anemometer': return <>{r.speed.toFixed(1)} <small>m/s</small> · {String(r.dir).padStart(3, '0')}° <small>{cardinal(r.dir)}</small></>;
    case 'temperature': return <>{r.value.toFixed(1)} <small>°C</small></>;
    case 'humidity': return <>{r.value.toFixed(0)} <small>%RH</small></>;
    case 'strain': return <>{r.value} <small>µε</small></>;
    case 'tilt': return <>{r.value.toFixed(2)} <small>mrad</small> · {(r.value * 0.0573).toFixed(3)}°</>;
    default: return <>{r.rate.toFixed(1)} <small>µm/yr</small> · loss {r.loss} <small>µm</small></>;
  }
};

// ---------------------------------------------------------------- the 2D city map with every bridge highlighted
function CityMap({ bridges, selected, query, onSelect }) {
  const img = useMemo(() => { const c = islandImage(); return c ? c.toDataURL('image/jpeg', 0.85) : null; }, []);
  const [view, setView] = useState('network');
  const xs = bridges.map((b) => b.x), zs = bridges.map((b) => b.z);
  const box = view === 'city' ? { cx: -20, cz: 120, ext: 330 } : { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cz: (Math.min(...zs) + Math.max(...zs)) / 2, ext: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + 220 };
  const k = box.ext / 700, q = query.trim().toLowerCase(), hit = (b) => !q || b.name.toLowerCase().includes(q) || b.id.toLowerCase().includes(q);
  return (
    <div className="sh-map">
      <svg viewBox={`${box.cx - box.ext / 2} ${box.cz - box.ext / 2} ${box.ext} ${box.ext}`} role="img" aria-label="City map with bridges">
        {img && <image href={img} x={-TERRAIN_SIZE / 2} y={-TERRAIN_SIZE / 2} width={TERRAIN_SIZE} height={TERRAIN_SIZE} />}
        {bridges.map((b) => {
          const on = hit(b), sel = b.id === selected, col = b.level ? LVL(b.level) : b.monitored ? '#4fd36b' : b.installed.length ? '#e6cc3d' : '#8fa3b3', a = (Math.atan2(b.dirz, b.dirx) * 180) / Math.PI;
          return (
            <g key={b.id} className={`sh-br ${sel ? 'sel' : ''}`} opacity={on ? 1 : 0.25} onClick={() => onSelect(b.id)} style={{ cursor: 'pointer' }} role="button" aria-label={b.name}>
              <circle cx={b.x} cy={b.z} r={20 * k} fill={col} fillOpacity="0.22" stroke={col} strokeWidth={1.6 * k} />
              <g transform={`translate(${b.x} ${b.z}) rotate(${a})`}><rect x={-b.length / 2 * 0.5} y={-3 * k} width={b.length * 0.5} height={6 * k} fill="#fff" stroke="#000" strokeWidth={0.8 * k} /></g>
              {sel && <circle cx={b.x} cy={b.z} r={27 * k} fill="none" stroke="#fff" strokeWidth={2.4 * k} strokeDasharray={`${6 * k} ${4 * k}`} />}
              <text x={b.x} y={b.z - 26 * k} textAnchor="middle" fontSize={13 * k} fontWeight="700" fill="#fff" stroke="#000" strokeWidth={3 * k} paintOrder="stroke">{b.id}</text>
            </g>
          );
        })}
        <g transform="translate(-54 166)"><circle r={9 * k} fill="#62d9ff" stroke="#000" strokeWidth={1.4 * k} /><text y={-13 * k} textAnchor="middle" fontSize={12 * k} fontWeight="700" fill="#62d9ff" stroke="#000" strokeWidth={3 * k} paintOrder="stroke">SHMS</text></g>
      </svg>
      <div className="sh-mapbar"><button className={view === 'network' ? 'on' : ''} onClick={() => setView('network')}>ALL BRIDGES</button><button className={view === 'city' ? 'on' : ''} onClick={() => setView('city')}>CITY</button></div>
    </div>
  );
}

const ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
function Keyboard({ onKey }) {
  return (
    <div className="sh-kb" aria-label="Virtual keyboard">
      {ROWS.map((r) => <div key={r}>{r.split('').map((c) => <button key={c} onClick={() => onKey(c)}>{c}</button>)}</div>)}
      <div><button className="wide" onClick={() => onKey(' ')}>SPACE</button><button className="wide" onClick={() => onKey('-')}>-</button><button className="wide" onClick={() => onKey('BACK')}>⌫ BACK</button><button className="wide" onClick={() => onKey('CLEAR')}>CLEAR</button></div>
    </div>
  );
}

// ---------------------------------------------------------------- tabs
function MapTab({ s, goBridge }) {
  const [query, setQuery] = useState('');
  const type = (c) => setQuery((v) => (c === 'BACK' ? v.slice(0, -1) : c === 'CLEAR' ? '' : v + c));
  const list = s.bridges.filter((b) => !query.trim() || b.name.toLowerCase().includes(query.trim().toLowerCase()) || b.id.toLowerCase().includes(query.trim().toLowerCase()));
  const pick = (id) => { shms()?.select(id); };
  return (
    <div className="sh-split">
      <CityMap bridges={s.bridges} selected={s.selected} query={query} onSelect={pick} />
      <aside className="sh-side">
        <div className="lg-title">FIND A BRIDGE</div>
        <input className="sh-input" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && shms()?.closePanel()} placeholder="TYPE A NAME OR ID, E.G. RIVER BRIDGE II" aria-label="Search bridges" />
        <Keyboard onKey={type} />
        <div className="sh-list">
          {MUNICIPALITIES.map((m) => { const rows = list.filter((b) => b.city === m.id); return rows.length ? (
            <div key={m.id} className="sh-city"><div className="lg-title">{m.name} · {rows.length} BRIDGE{rows.length === 1 ? '' : 'S'}</div>
              {rows.map((b) => (
                <button key={b.id} className={`sh-li ${b.id === s.selected ? 'on' : ''}`} onClick={() => pick(b.id)} title={`${b.type}${b.contract ? ` · contract ${b.contract}` : ''}`}>
                  <i style={{ background: b.level ? LVL(b.level) : b.monitored ? '#4fd36b' : b.installed.length ? '#e6cc3d' : '#8fa3b3' }} /><b>{b.id}</b> {b.name}<small>{b.type}</small><em>{b.status}{b.contract ? ` · ${b.contract}` : ''}</em>
                </button>
              ))}</div>) : null; })}
          {!list.length && <p className="none">No bridge matches “{query}”.</p>}
        </div>
        {s.selected && <button className="btn primary" onClick={() => goBridge()}>SELECT & OPEN BRIDGE DETAILS</button>}
      </aside>
    </div>
  );
}

const usd = (v) => `$${Math.round(v).toLocaleString('en-US')}`;
/** the SENSOR STORE: the only place sensors are bought (prices, the cap of N per type, what you own, what the selected bridge still lacks) */
function StoreTab({ s }) {
  const sh = s.shop, names = Object.fromEntries(SENSORS.map((x) => [x.id, x]));
  return (
    <div className="sh-store">
      <div className="lg-title">SENSOR STORE · CASH {usd(sh.cash)} · YOU MAY OWN AT MOST {sh.N} OF EACH (ONE COMPLETE KIT FOR EVERY BRIDGE OF BOTH CITIES)</div>
      <table className="ats-tab"><thead><tr><th>SENSOR</th><th>PRICE</th><th>IN STOCK</th><th>OWNED</th><th /></tr></thead><tbody>
        {sh.counts.map((c) => <tr key={c.type}><td><i style={{ background: names[c.type].color, display: 'inline-block', width: 8, height: 8, marginRight: 6 }} />{names[c.type].name}</td><td className="r">{usd(c.price)}</td><td className="r">{c.stock}</td><td className="r">{c.owned} / {sh.N}</td>
          <td className="r"><button className="btn" disabled={c.room < 1 || sh.cash < c.price} onClick={() => shms()?.buy(c.type, 1)}>BUY 1</button></td></tr>)}
      </tbody></table>
      {sh.bridge ? <div className="ats-pending"><b>{sh.bridge.name} · {sh.bridge.id}</b>
        <span>{sh.bridge.missing.length ? `Missing sensors: ${sh.bridge.missing.map((t) => names[t].short).join(', ')}. ${sh.bridge.toBuy.length ? `Still to buy: ${sh.bridge.toBuy.map((t) => names[t].short).join(', ')} (${usd(sh.bridge.cost)}).` : 'All of them are already in stock.'}` : 'All six sensors are installed: nothing to buy.'}</span>
        <div className="menu-row"><button className="btn primary" disabled={!sh.bridge.toBuy.length || sh.cash < sh.bridge.cost} onClick={() => shms()?.buyMissing(sh.bridge.id)}>BUY WHAT THIS BRIDGE LACKS {sh.bridge.cost ? usd(sh.bridge.cost) : ''}</button></div></div>
        : <p className="fine">Select a bridge on the BRIDGE MAP to see which sensors it still needs. Sensors already installed on a bridge are never charged again.</p>}
      <p className="fine">A complete set of six costs {usd(sh.kitPrice)}. Reports, printing, hand-over to the City Council and its confirmation cost nothing: only the sensors are paid for.</p>
      {sh.purchases.length > 0 && <><div className="lg-title">RECENT PURCHASES</div><table className="ats-tab"><tbody>{sh.purchases.map((p) => <tr key={p.id}><td>{p.id}</td><td>{p.qty} × {names[p.type].short}</td><td className="r">{usd(p.cost)}</td></tr>)}</tbody></table></>}
    </div>
  );
}

function BridgeTab({ s, b, setTab }) {
  const c = fmtCoord(b.x, b.z), det = s.detail;
  return (
    <div className="sh-split one">
      <div className="sh-card">
        <h2>{b.name} <Badge color={LVL(b.level)}>{b.level ? `THREAT ${b.level}` : b.status}</Badge></h2>
        <div className="stats"><Stat k="IDENTIFICATION" v={b.id} accent /><Stat k="REGION" v={b.region} /><Stat k="POSITION" v={`E ${c.e} m  N ${c.n} m`} /><Stat k="SPAN / WIDTH" v={`${Math.round(b.length)} m / ${b.width} m`} /><Stat k="SENSORS INSTALLED" v={`${b.installed.length} / 6`} accent /><Stat k="MAINTENANCE" v={maintenanceLabel[b.maintenance]} /></div>
        <div className="lg-title">INSTRUMENT STATUS</div>
        <div className="sh-sensors">
          {SENSORS.map((x) => { const on = b.installed.includes(x.id), m = det?.sensors.find((q) => q.id === x.id)?.mount; return (
            <div key={x.id} className={`sh-s ${on ? 'on' : ''}`}><i style={{ background: x.color }} /><div><b>{x.name}</b><small>{on ? `INSTALLED${m ? ` · E ${fmtCoord(m.x, m.z).e} N ${fmtCoord(m.x, m.z).n} · ${m.y.toFixed(1)} m` : ''}` : `NOT INSTALLED · ${x.where}`}</small></div></div>
          ); })}
        </div>
        <div className="row-btns">
          <button className="btn primary" onClick={() => shms()?.navigate(b.id)}>NAVIGATE TO BRIDGE</button>
          {b.monitored ? <button className="btn" onClick={() => setTab('health')}>OPEN BRIDGE HEALTH MONITORING</button> : <button className="btn" disabled>HEALTH MONITORING LOCKED: INSTALL ALL 6 SENSORS</button>}
        </div>
        {!b.monitored && <p className="fine">Collect the DCU sensor kit from the case beside the bridge, then install each instrument at its marked point. Return here when all six are in.</p>}
      </div>
    </div>
  );
}

const ALERT = ['OK', 'WARNING', 'ANOMALY', 'CRITICAL'];
function HealthTab({ b, s }) {
  const d = s.detail, a = d?.assessment;
  if (!d) return null;
  const by = Object.fromEntries(d.sensors.map((q) => [q.id, q]));
  return (
    <div className="sh-dash">
      <div className="sh-head">
        <div><h2>{b.name} <small>{b.id}</small></h2><span className="live"><i /> LIVE · {clock(s.clock)}</span></div>
        <div className="sh-health"><span>OVERALL HEALTH</span><b style={{ color: LVL(a?.level) }}>{a?.ready ? a.level : 'ANALYSING…'}</b><small>{b.maintenance === 'COMPLETED' ? 'REPAIRED - post-maintenance monitoring' : maintenanceLabel[b.maintenance]}</small></div>
      </div>
      <div className="sh-cards">
        {SENSORS.map((x) => { const q = by[x.id], st = sensorState(x.id, q?.latest); return (
          <div key={x.id} className="sh-cardS" style={{ borderTopColor: x.color }}>
            <div className="t"><b>{x.name}</b><i style={{ background: SEV_COLOR[st] }} title={ALERT[st]} /></div>
            <div className="big" style={{ color: SEV_COLOR[st] }}>{reading(x.id, q?.latest)}</div>
            <Chart series={q?.series ?? []} field={x.id === 'corrosion' ? 'rate' : x.id === 'anemometer' ? 'speed' : 'value'} color={x.color} h={58} limits={x.id === 'strain' ? LIMITS.strain : x.id === 'tilt' ? LIMITS.tilt : x.id === 'corrosion' ? LIMITS.corrRate : null} />
            <small>{x.measures} · {q?.series.length ?? 0} samples</small>
          </div>
        ); })}
      </div>
      <div className="sh-trends">
        <div><div className="lg-title">GIRDER STRAIN (µε) — limits {LIMITS.strain.join(' / ')}</div><Chart series={by.strain?.series ?? []} color="#e7c84b" limits={LIMITS.strain} unit="µε" /></div>
        <div><div className="lg-title">PIER TILT (mrad) — limits {LIMITS.tilt.join(' / ')}</div><Chart series={by.tilt?.series ?? []} color="#b385ea" limits={LIMITS.tilt} unit="mrad" /></div>
        <div><div className="lg-title">WIND SPEED (m/s)</div><Chart series={by.anemometer?.series ?? []} field="speed" color="#48b9e8" unit="m/s" /></div>
        <div><div className="lg-title">TEMPERATURE (°C)</div><Chart series={by.temperature?.series ?? []} color="#f07a42" unit="°C" /></div>
        <div><div className="lg-title">RELATIVE HUMIDITY (%)</div><Chart series={by.humidity?.series ?? []} color="#5bcfba" unit="%" /></div>
        <div><div className="lg-title">CORROSION RATE (µm/yr)</div><Chart series={by.corrosion?.series ?? []} field="rate" color="#e0685a" limits={LIMITS.corrRate} unit="µm/y" /></div>
      </div>
      <div className="lg-title">ANOMALIES AND WARNINGS</div>
      <div className="sh-alerts">
        {a?.ready ? (a.anomalies.length ? a.anomalies.map((x, i) => <div key={i} style={{ borderLeftColor: SEV_COLOR[x.sev] }}><b style={{ color: SEV_COLOR[x.sev] }}>{ALERT[x.sev]}</b> {x.text}</div>) : <p className="none">No anomalies: every reading is inside its normal band.</p>) : <p className="none">Gathering the first minute of data…</p>}
      </div>
    </div>
  );
}

/** side elevation of the bridge: every pier, deck span, girder and bearing in the colour of its condition */
function Elevation({ a }) {
  const c = Object.fromEntries(a.comps.map((q) => [q.id, SEV_COLOR[q.severity]]));
  return (
    <svg className="sh-elev" viewBox="0 0 600 200" role="img" aria-label="Bridge health">
      <rect x="0" y="150" width="600" height="50" fill="#14425e" /><text x="8" y="190" className="ax">RIVER</text>
      {[['D1', 20, 120], ['D2', 140, 320], ['D3', 460, 120]].map(([id, x, w]) => <rect key={id} x={x} y="60" width={w} height="18" fill={c[id]} stroke="#0a1118" />)}
      {[['G1', 20, 560, 80], ['G2', 20, 560, 86]].map(([id, x, w, y]) => <rect key={id} x={x} y={y} width={w} height="5" fill={c[id]} stroke="#0a1118" />)}
      {[['P1', 150], ['P2', 440]].map(([id, x]) => <g key={id}><rect x={x - 12} y="92" width="24" height="76" fill={c[id]} stroke="#0a1118" /><rect x={x - 22} y="88" width="44" height="6" fill="#51606d" /></g>)}
      {[['M1', 150], ['M2', 440]].map(([id, x]) => <rect key={id} x={x - 9} y="80" width="18" height="8" fill={c[id]} stroke="#fff" strokeWidth="1" />)}
      {[['D1', 80], ['D2', 300], ['D3', 520]].map(([id, x]) => <text key={id} x={x} y="52" textAnchor="middle" className="lab">{id}</text>)}
      {[['P1', 150], ['P2', 440]].map(([id, x]) => <text key={id} x={x} y="186" textAnchor="middle" className="lab">{id}</text>)}
      <text x="8" y="112" className="ax">G = edge girders</text><text x="440" y="136" className="ax" textAnchor="start">M = bearings</text>
    </svg>
  );
}
function AssessTab({ s, b }) {
  const a = s.detail?.assessment;
  if (!a?.ready) return <div className="sh-card"><p className="none">The assessment needs a few seconds of monitoring data. {a ? `${a.samples} samples so far.` : ''}</p></div>;
  return (
    <div className="sh-split one">
      <div className="sh-card">
        <div className="sh-threat" style={{ borderColor: LVL(a.level) }}><span>BRIDGE THREAT LEVEL</span><b style={{ color: LVL(a.level) }}>{a.level}</b><small>score {a.score} · {a.samples} samples over {Math.round(a.window)} s</small></div>
        <Elevation a={a} />
        <div className="sh-legend">{SEVERITY.map((n, i) => <span key={n}><i style={{ background: SEV_COLOR[i] }} /> {['GREEN', 'YELLOW', 'ORANGE', 'RED'][i]}: {['normal', 'inspection recommended', 'maintenance required', 'urgent inspection'][i]}</span>)}</div>
        <table className="sh-table"><thead><tr><th>COMPONENT</th><th>STATE</th><th>MEASURED</th><th>FINDING</th></tr></thead><tbody>
          {a.comps.map((x) => <tr key={x.id}><td>{x.label}</td><td><Badge color={SEV_COLOR[x.severity]}>{x.state}</Badge></td><td>{x.measure}</td><td>{x.note}</td></tr>)}
        </tbody></table>
        <p className="fine">The same colours are painted on the bridge in the world while this assessment stands.</p>
        <div className="row-btns"><button className="btn primary" onClick={() => { shms()?.generate(); }}>GENERATE SHMS REPORT</button></div>
      </div>
    </div>
  );
}

function ReportTab({ s, b }) {
  const r = s.detail?.report, p = s.paper, c = s.council, mine = p.bridgeId === b.id;
  if (!r) return <div className="sh-card"><p className="none">No report yet. Open BRIDGE ASSESSMENT and press GENERATE SHMS REPORT.</p></div>;
  const step = (done, label) => <li className={done ? 'done' : ''}>{done ? '✔' : '○'} {label}</li>;
  return (
    <div className="sh-split">
      <div className="sh-paper">
        <header><b>STRUCTURAL HEALTH MONITORING REPORT</b><span>{r.id}</span></header>
        <div className="meta"><div><small>BRIDGE</small><b>{r.bridgeName}</b> ({r.bridgeId})</div>{r.cityName && <div><small>CITY</small><b>{r.cityName}</b></div>}{r.contract && <div><small>MAYOR CONTRACT</small><b>{r.contract}</b>{r.mayor ? ` · ${r.mayor}` : ''}</div>}<div><small>ISSUED</small>{clock(r.at)}</div><div><small>THREAT LEVEL</small><b className="stamp" style={{ borderColor: LVL(r.level), color: LVL(r.level) }}>{r.level}</b></div><div><small>MONITORING WINDOW</small>{Math.round(r.window)} s</div></div>
        <h4>1. INSTALLED SENSORS AND MEASUREMENTS</h4>
        <table><thead><tr><th>SENSOR</th><th>LOCATION (E, N, h)</th><th>LATEST</th><th>MIN</th><th>MEAN</th><th>MAX</th></tr></thead><tbody>
          {r.sensors.map((x) => <tr key={x.id}><td>{x.name}</td><td>{x.mount ? `${fmtCoord(x.mount.x, x.mount.z).e}, ${fmtCoord(x.mount.x, x.mount.z).n}, ${x.mount.y.toFixed(1)}` : '—'}</td><td>{x.latest ? (x.id === 'anemometer' ? `${x.latest.speed} m/s @ ${x.latest.dir}°` : `${x.latest.value} ${x.unit}`) : '—'}</td><td>{x.min}</td><td>{x.mean}</td><td>{x.max}</td></tr>)}
        </tbody></table>
        <h4>2. MONITORING HISTORY</h4>
        <div className="graphs">{r.sensors.map((x) => <div key={x.id}><small>{x.name}</small><Chart series={x.series.map((v) => ({ value: v }))} color={SENSOR_BY_ID[x.id].color} h={44} /></div>)}</div>
        <h4>3. STRUCTURAL CONDITION</h4>
        <table><thead><tr><th>COMPONENT</th><th>STATE</th><th>MEASURED</th></tr></thead><tbody>{r.comps.map((x) => <tr key={x.id}><td>{x.label}</td><td style={{ color: SEV_COLOR[x.severity], fontWeight: 700 }}>{x.state}</td><td>{x.measure}</td></tr>)}</tbody></table>
        <h4>4. ANOMALIES</h4>
        {r.anomalies.length ? <ul>{r.anomalies.map((x, i) => <li key={i}>{x.text}</li>)}</ul> : <p>None.</p>}
        <h4>5. RECOMMENDED INSPECTION AND MAINTENANCE</h4>
        <ul>{r.recs.map((x, i) => <li key={i}>{x}</li>)}</ul>
        <footer>Prepared by the SHMS Control Room · for the City Council</footer>
      </div>
      <aside className="sh-side">
        <div className="lg-title">WORKFLOW</div>
        <ul className="sh-steps">
          {step(true, 'Report generated')}
          {step(mine && ['printing', 'tray', 'carried', 'submitted'].includes(p.state), 'Printed')}
          {step(mine && ['carried', 'submitted'].includes(p.state), 'Collected from the printer')}
          {step(r.submitted, 'Submitted to the City Council')}
          {step(b.maintenance === 'COMPLETED', 'Maintenance completed')}
        </ul>
        {p.state === 'printing' && mine && <p className="fine">Printing…</p>}
        {p.state === 'tray' && mine && <p className="fine">The report is in the printer tray: close this screen and collect it.</p>}
        {c.phase === 'filed' && <p className="fine">Maintenance follow-up in about {Math.ceil(c.followIn ?? 0)} s.</p>}
        <div className="row-btns col">
          <button className="btn primary" disabled={r.submitted || (p.state === 'printing')} onClick={() => shms()?.print()}>PRINT REPORT</button>
          <button className="btn" disabled={!mine || !['tray', 'carried'].includes(p.state) || c.busy || r.submitted} onClick={() => shms()?.contact()}>CONTACT CITY COUNCIL</button>
        </div>
        {r.submitted && <p className="ok-line">Report submitted. {b.maintenance === 'COMPLETED' ? 'Maintenance completed: bridge cleared for normal use.' : 'Maintenance requested.'}</p>}
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- DIGITAL TWIN: the bridge in 3D, with problem areas highlighted
const ALL_COMPS = [...COMPONENTS, ...EXTRA];
function TwinTab({ s, b }) {
  const host = useRef(null), twin = useMemo(() => getTwin(), []);
  const a = s.detail?.assessment?.ready ? s.detail.assessment : null;
  const [sel, setSel] = useState(null), [o, setO] = useState({ explode: 0, cut: false, cutPos: 0, cutGap: 0.3, cutAxis: 'across', xray: false, sensors: true, isolate: null });
  const apply = (patch) => { setO((q) => ({ ...q, ...patch })); twin.set(patch); };
  // the sensors, in the bridge's own frame (x along the span, z across, y above the deck)
  const sensorKey = JSON.stringify(s.detail?.sensors.map((q) => q.mount && [q.id, q.mount.x, q.mount.y, q.mount.z]));
  useEffect(() => { twin.attach(host.current); twin.onSelect = setSel; return () => { twin.onSelect = null; twin.detach(); }; }, [twin]);
  useEffect(() => {
    const local = (s.detail?.sensors ?? []).filter((q) => q.mount).map((q) => { const dx = q.mount.x - b.x, dz = q.mount.z - b.z; return { id: q.id, x: dx * b.dirx + dz * b.dirz, y: q.mount.y - b.deckY, z: -dx * b.dirz + dz * b.dirx }; });
    twin.setBridge({ id: b.id, length: b.length, width: b.width }, local); setO((q) => ({ ...q, explode: 0, cut: false, isolate: null, xray: false })); setSel(null);
  }, [twin, b.id, sensorKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const sevKey = a ? a.comps.map((c) => c.severity).join('') : '';
  useEffect(() => { twin.setAssessment(a ? Object.fromEntries(a.comps.map((c) => [c.id, c.severity])) : null); }, [twin, sevKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const comp = a?.comps.find((c) => c.id === sel), def = ALL_COMPS.find((c) => c.id === sel);
  const pick = (id) => { twin.select(id); twin.focus(id); setSel(id); };
  const Slider = ({ label, k, min = 0, max = 1, step = 0.01, fmt = (v) => `${Math.round(v * 100)}%` }) => <label className="tw-sl"><span>{label}<em>{fmt(o[k])}</em></span><input type="range" min={min} max={max} step={step} value={o[k]} onChange={(e) => apply({ [k]: +e.target.value })} /></label>;
  return (
    <div className="tw">
      <div className="tw-stage">
        <div className="tw-view" ref={host} />
        <div className="tw-hint">DRAG: orbit · RIGHT-DRAG: pan · WHEEL: zoom · DRAG A PART: pull it out · DOUBLE-CLICK: isolate</div>
        <div className="tw-title"><b>{b.name}</b> <small>{b.id} · {a ? `THREAT ${a.level}` : 'not assessed yet'}</small></div>
      </div>
      <aside className="tw-side">
        <div className="lg-title">ANALYSIS TOOLS</div>
        <Slider label="EXPLODE" k="explode" />
        <div className="tw-cut"><label><input type="checkbox" checked={o.cut} onChange={(e) => apply({ cut: e.target.checked })} /> CUT THE BRIDGE APART</label>
          <div className="seg"><button className={o.cutAxis === 'across' ? 'on' : ''} onClick={() => apply({ cutAxis: 'across', cut: true })}>ACROSS THE SPAN</button><button className={o.cutAxis === 'along' ? 'on' : ''} onClick={() => apply({ cutAxis: 'along', cut: true })}>ALONG THE SPAN</button></div>
          <Slider label="CUT POSITION" k="cutPos" min={-0.5} max={0.5} fmt={(v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(0)}%`} /><Slider label="SEPARATE HALVES" k="cutGap" />
        </div>
        <div className="row-btns"><button className={o.xray ? 'on' : ''} onClick={() => apply({ xray: !o.xray })}>X-RAY</button><button className={o.sensors ? 'on' : ''} onClick={() => apply({ sensors: !o.sensors })}>SENSORS</button>
          <button disabled={!sel} onClick={() => apply({ isolate: o.isolate ? null : sel })}>{o.isolate ? 'SHOW ALL' : 'ISOLATE'}</button><button disabled={!sel} onClick={() => twin.focus(sel)}>FOCUS</button>
          <button onClick={() => { twin.resetView(); setO((q) => ({ ...q, explode: 0, cut: false, xray: false, isolate: null })); setSel(null); twin.select(null); }}>RESET</button></div>
        {sel && <div className="sh-card tw-info"><b>{def?.label ?? sel}</b>{comp ? <><Badge color={SEV_COLOR[comp.severity]}>{comp.state}</Badge><small>{comp.measure}</small><p>{comp.note}</p></> : <p className="fine">{a ? 'Not instrumented: a passive part of the structure.' : 'Install all six sensors to assess this structure.'}</p>}</div>}
        <div className="lg-title">COMPONENTS {a ? '' : '(not assessed)'}</div>
        <div className="sh-list">{ALL_COMPS.map((c) => { const x = a?.comps.find((q) => q.id === c.id); return <button key={c.id} className={`sh-li ${sel === c.id ? 'on' : ''}`} onClick={() => pick(c.id)}><i style={{ background: x ? SEV_COLOR[x.severity] : '#6b7b89' }} /><b>{c.id}</b> {c.label}<em>{x ? x.state : '—'}</em></button>; })}</div>
        <div className="sh-legend">{SEVERITY.map((n, i) => <span key={n}><i style={{ background: SEV_COLOR[i] }} /> {n}</span>)}</div>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- the giant monitor
export function ShmsPanel() {
  const s = useGame('shms'), [tab, setTab] = useState('map');
  if (!s?.open) return null;
  const b = s.bridges.find((q) => q.id === s.selected), t = !b && tab !== 'map' && tab !== 'store' ? 'map' : tab === 'health' && b && !b.monitored ? 'bridge' : tab;
  const tabs = [['map', 'BRIDGE MAP', true], ['store', 'SENSOR STORE', true], ['bridge', 'BRIDGE STATUS', !!b], ['twin', 'DIGITAL TWIN', !!b], ['health', 'BRIDGE HEALTH MONITORING', !!b?.monitored], ['assess', 'BRIDGE HEALTH ASSESSMENT', !!b?.monitored], ['report', 'SHMS REPORT', !!b?.report]];
  return (
    <div className="survey-modal sh-modal" role="dialog" aria-label="SHMS control room monitor">
      <div className="panel sm-wrap sh-wrap">
        <h3 className="panel-title">SHMS CONTROL ROOM <span className="sub">STRUCTURAL HEALTH MONITORING · {clock(s.clock)}</span><button className="x" onClick={() => shms()?.closePanel()}>CLOSE (ESC)</button></h3>
        <div className="seg sh-tabs">{tabs.map(([k, l, on]) => <button key={k} className={t === k ? 'on' : ''} disabled={!on} onClick={() => setTab(k)} title={!on ? (k === 'health' || k === 'assess' ? 'Available once all six sensors are installed' : k === 'report' ? 'Generate a report first' : 'Select a bridge first') : ''}>{l}{!on && (k === 'health' || k === 'assess') ? ' 🔒' : ''}</button>)}</div>
        <div className="sh-body">
          {t === 'map' && <MapTab s={s} goBridge={() => setTab('bridge')} />}
          {t === 'store' && <StoreTab s={s} />}
          {t === 'bridge' && b && <BridgeTab s={s} b={b} setTab={setTab} />}
          {t === 'twin' && b && <TwinTab s={s} b={b} />}
          {t === 'health' && b && <HealthTab s={s} b={b} />}
          {t === 'assess' && b && <AssessTab s={s} b={b} />}
          {t === 'report' && b && <ReportTab s={s} b={b} />}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- on-screen: navigation, instrument kit, prompt, dialogue
export function ShmsHud() {
  const s = useGame('shms'), h = useGame('heading');
  if (!s) return null;
  const n = s.nav, b = s.bridges.find((q) => q.id === s.selected);
  const turn = n ? ((((Math.atan2(n.x - store.get().x, -(n.z - store.get().z)) * 180) / Math.PI + 360) % 360) - h + 540) % 360 - 180 : 0;
  return (
    <>
      {n && !s.open && <div className="target-nav shms-nav"><i style={{ transform: `rotate(${turn}deg)` }}>▲</i><div><b>{Math.round(n.dist)} m</b> <span>{n.label}</span><small>{n.name}</small></div></div>}
      {(s.inventory.length > 0 || s.held) && !s.open && (
        <div className="shms-kit" aria-label="DCU sensor kit">
          {SENSORS.map((x, i) => { const inKit = s.inventory.includes(x.id), done = b?.installed.includes(x.id), held = s.held === x.id; return (
            <button key={x.id} className={`${held ? 'held' : ''} ${done ? 'done' : ''}`} disabled={!inKit && !held} onClick={() => shms()?.pick(i + 1)} title={x.name}><i style={{ background: x.color }} /><b>{i + 1}</b><span>{x.short}</span></button>
          ); })}
          {s.held && <button className="stow" onClick={() => shms()?.stow()}><b>0</b><span>STOW</span></button>}
        </div>
      )}
      {s.prompt && !s.dialog && !s.open && <button className="shms-prompt" onClick={() => shms()?.interact()}><kbd>I</kbd> {s.prompt.text}</button>}
      {s.dialog && !s.open && (
        <div className="shms-dialog" role="dialog"><b>{s.dialog.speaker}</b><p>{s.dialog.text}</p><button className="btn primary" onClick={() => shms()?.advance()}><kbd>I</kbd> {s.dialog.more ? 'CONTINUE' : 'OK'}</button></div>
      )}
    </>
  );
}
