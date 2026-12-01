'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, store } from '../ui/store';
import { engine } from '../ui/engine';
import { islandImage } from '../ui/islandImage';
import { map2Image } from '../ui/map2Image';
import { MAP2, SEA, AIR, TUNNEL2 } from '../engine/world/map2Terrain';
import { TERRAIN_SIZE, WORLD_R } from '../engine/config';
import { lut, norm01, denorm, fmtValue, RAMP_OF } from '../engine/survey/sensors';
import { SENSORS, SENSOR_IDS, MODES, TERRITORY, MAX_PCT, MAPS, mapOf, normRect, validateArea, canMount, fmtEta } from '../engine/gameplay/aorvis/model';

const av = () => engine.current?.aorvis;
const km2 = (m2) => `${(m2 / 1e6).toFixed(3)} km²`;

/** the survey territory: drag a rectangle; what you draw IS the survey area (world metres), measured as you drag */
function AreaMap({ s, full, setFull }) {
  const locked = s.mapMin, map = locked && s.draft ? mapOf(s.draft) : s.drawMap ?? 1, T = MAPS[map].territory, size = T.x1 - T.x0, cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2;
  const img = useMemo(() => { const c = map === 2 ? map2Image() : islandImage(); return c ? c.toDataURL('image/jpeg', 0.85) : null; }, [map]);
  const svg = useRef(null), [drag, setDrag] = useState(null);
  const world = (e) => { const p = svg.current.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(svg.current.getScreenCTM().inverse()); return { x: q.x, z: q.y }; };
  const live = drag ? validateArea(normRect(drag.a, drag.b, map)) : s.draft;
  const colour = !live ? '#62d9ff' : live.ok ? '#4fd36b' : '#e8493f';
  const R = live && { x: live.x0, y: live.z0, w: live.x1 - live.x0, h: live.z1 - live.z0 };
  const grid = map === 2 ? [-2000, -1000, 0, 1000, 2000] : [-600, -300, 0, 300, 600], lw = Math.max(2, size / (full ? 500 : 300)), fs = size / 55;
  return (
    <div className={`av-map ${full ? 'full' : ''} ${locked ? 'min' : ''}`}>
      {!locked && <div className="av-tabs" role="tablist">{[1, 2].map((n) => <button key={n} role="tab" aria-selected={map === n} className={`btn ${map === n ? 'primary' : ''}`} onClick={() => av()?.setMap(n)}>MAP {n} · {MAPS[n].name}</button>)}</div>}
      <svg ref={svg} viewBox={`${T.x0} ${T.z0} ${size} ${size}`} role="img" aria-label={`${MAPS[map].name}: drag to select a survey area`}
        onPointerDown={(e) => { if (locked) return; e.currentTarget.setPointerCapture(e.pointerId); const a = world(e); setDrag({ a, b: a }); }}
        onPointerMove={(e) => { if (drag) setDrag({ ...drag, b: world(e) }); }}
        onPointerUp={() => { if (drag) { av()?.drawArea(drag.a, drag.b); setDrag(null); } }}>
        {img && <image href={img} x={T.x0} y={T.z0} width={size} height={size} />}
        {grid.map((v) => <g key={v}><line x1={cx + v} x2={cx + v} y1={T.z0} y2={T.z1} className="gl" /><line y1={cz + v} y2={cz + v} x1={T.x0} x2={T.x1} className="gl" /></g>)}
        {map === 1 && <circle cx={0} cy={0} r={WORLD_R} fill="none" stroke="#ffffff" strokeOpacity="0.7" strokeWidth={Math.max(2, TERRAIN_SIZE / 400)} strokeDasharray="14 8" />}
        {map === 2 && <g fill="#ffffff" fontSize={fs} fontFamily="monospace" stroke="#000" strokeWidth={fs / 14} paintOrder="stroke">
          <text x={MAP2.cx + AIR.x - 220} y={MAP2.cz + AIR.z + AIR.hz + fs * 1.4}>AIRBASE</text><circle cx={MAP2.cx + 0} cy={TUNNEL2.az} r={fs / 3} /><text x={MAP2.cx + fs} y={TUNNEL2.az}>TUNNEL TO MINING HAVEN</text>
          <circle cx={MAP2.cx + SEA.oil.x} cy={MAP2.cz + SEA.oil.z} r={fs / 3} /><text x={MAP2.cx + SEA.oil.x + fs} y={MAP2.cz + SEA.oil.z}>OIL RIG</text></g>}
        {R && R.w > 0 && <rect x={R.x} y={R.y} width={R.w} height={R.h} fill={colour} fillOpacity="0.28" stroke={colour} strokeWidth={lw} strokeDasharray={drag ? '10 6' : '0'} />}
      </svg>
      {live && <div className="av-live" style={{ borderColor: colour, color: colour }}><b>{live.pct.toFixed(1)}%</b> of {MAPS[mapOf(live)].what} · {km2(live.m2)}{live.ok ? '' : `  (limit ${MAX_PCT}%)`}</div>}
      {!locked && <button className="av-exp" onClick={() => setFull(!full)}>{full ? 'SHRINK MAP' : 'EXPAND MAP'}</button>}
      {!locked && <div className="av-hint">CLICK AND DRAG TO DRAW THE SURVEY AREA</div>}
    </div>
  );
}

function ContractDoc({ c, draft, sensor, mount, preview }) {
  const sd = SENSORS[sensor ?? c?.sensor], md = MODES[mount ?? c?.mount], a = c?.area ?? draft;
  return (
    <div className="av-doc">
      <header><b>AORVIS SURVEY CONTRACT</b><span>{c?.id ?? `AOR-2026-${String((store.get().aorvis?.contract?.seq ?? 0) + 1).padStart(4, '0')}`}</span></header>
      <div className="row"><span>SURVEY AREA</span><b>{km2(a.m2)}  ({(a.x1 - a.x0).toFixed(0)} m × {(a.z1 - a.z0).toFixed(0)} m)</b></div>
      <div className="row"><span>COVERAGE</span><b>{MAPS[mapOf(a)].name} · {a.pct.toFixed(2)}% of {MAPS[mapOf(a)].what} (limit {MAX_PCT}%)</b></div>
      <div className="row"><span>CORNERS</span><b>E {a.x0.toFixed(0)}…{a.x1.toFixed(0)}  ·  N {(-a.z1).toFixed(0)}…{(-a.z0).toFixed(0)}</b></div>
      <div className="row"><span>SENSOR</span><b>{sd.name} ({sd.short})</b></div>
      <div className="row"><span>MOUNTING</span><b>{md.label}</b></div>
      <div className="row"><span>ASSIGNMENT</span><b>Geophysical survey of the marked area and delivery of the raw data</b></div>
      <div className="row"><span>STATUS</span><b>{c ? c.status : preview ? 'AWAITING YOUR ACCEPTANCE' : ''}{c?.etaSec ? `  ·  ETA ${fmtEta(c.etaSec)}` : ''}</b></div>
    </div>
  );
}

/**
 * Director RJD's desk. RJD stays in view: only the territory map is full screen (while you draw); the equipment and the contract are small
 * docks at the side, and what RJD says is a compact line along the bottom.
 */
export function AorvisPanel() {
  const s = useGame('aorvis'), [full, setFull] = useState(true), [pick, setPick] = useState(null);
  if (!s?.open || s.reportOpen) return null;
  const A = av(), c = s.contract, drawing = s.step === 'map';
  const close = () => { setFull(true); A?.closePanel(); };
  return (
    <div className="av-modal" role="dialog" aria-label="Director RJD">
      {drawing && (
        <div className={`av-mapstage ${full ? 'full' : 'dock'}`}>
          <AreaMap s={s} full={full} setFull={setFull} />
          <div className="av-bar"><span>At most <b>{MAX_PCT}%</b> of the territory per contract.</span>
            <button className="btn" onClick={close}>CLOSE</button>
            {s.hasArchived && <button className="btn" onClick={() => A?.referArchived()}>EXCAVATE AN ARCHIVED REPORT</button>}
            <button className="btn primary" disabled={!s.draft?.ok} onClick={() => { setFull(false); A?.confirmArea(); }}>CONFIRM THIS AREA</button></div>
        </div>
      )}
      {!drawing && (
        <div className="av-dock">
          <h3>AORVIS · SURVEY CONTRACT<button className="x" onClick={close}>CLOSE</button></h3>
          {s.step === 'study' && <div className="av-mini"><AreaMap s={s} full={false} setFull={() => {}} /></div>}
          {s.step === 'active' && c && (<><ContractDoc c={c} /><div className="row-btns"><button className="btn" onClick={close}>KEEP</button>{!c.flow?.finalSubmitted && <button className="btn primary" onClick={() => A?.cancelContract()}>CANCEL CONTRACT</button>}</div></>)}
          {s.step === 'unpaid' && (<div className="av-choice"><div className="lg-title">AORVIS ACCOUNT UNPAID: NO NEW SURVEYS</div>{s.hasArchived && <button className="btn primary" onClick={() => A?.referArchived()}><b>EXCAVATE AN ARCHIVED REPORT</b><small>RJD sends you to CAT (if ATS Mining is paid up)</small></button>}<button className="btn" onClick={close}><b>CLOSE</b></button></div>)}
          {s.step === 'pickjob' && s.pickJobs && (<div className="av-choice"><div className="lg-title">WHICH SURVEY?</div>
            {s.pickJobs.map((j) => <button key={j.id} className="btn primary" onClick={() => A?.pickJob(j.id)}><b>{j.company.toUpperCase()}: {j.mineral.toUpperCase()}</b><small>{j.name} · {(j.area.m2 / 1e6).toFixed(2)} km2 ({j.area.pct.toFixed(1)}% of the island) · pays ${j.reward.toLocaleString('en-US')} after the excavation and his final report</small></button>)}
            <button className="btn" onClick={() => A?.pickJob(null)}><b>DIRECT JOB</b><small>mark your own area on the map</small></button></div>)}
          {s.step === 'choice' && s.choice && (<div className="av-choice"><div className="lg-title">REPORT {s.choice.reportId}: WHAT NEXT?</div>
            <button className="btn" onClick={() => A?.chooseOption('archive')}><b>ARCHIVE REPORT</b><small>file it at ATS Mining; its deposits stay protected</small></button>
            <button className="btn" onClick={() => A?.chooseOption('new')}><b>NEW PROJECT</b><small>archive it and start a new survey contract</small></button>
            <button className="btn primary" onClick={() => A?.chooseOption('excavate')}><b>EXCAVATE MINERALS</b><small>RJD refers you to CAT at ATS Mining</small></button></div>)}
          {s.step === 'equip' && (<div className="av-equip">
            <div className="lg-title">INSTRUMENT (same list as the equipment menu, U)</div>
            <div className="av-sensors">{SENSOR_IDS.filter((id) => !SENSORS[id].noAnom).map((id) => <button key={id} className={`av-sen ${pick === id ? 'on' : ''}`} onClick={() => setPick(id)} style={{ '--c': SENSORS[id].css }} title={SENSORS[id].desc}><b>{SENSORS[id].short}</b>{SENSORS[id].name}</button>)}</div>
            {pick && (<div className="av-mounts"><div className="lg-title">MOUNTING</div>
              {Object.values(MODES).filter((m) => m.id !== 'boat').map((m) => <button key={m.id} className="btn" disabled={!canMount(pick, m.id)} title={!canMount(pick, m.id) ? `${SENSORS[pick].short} needs ground contact: it cannot fly on the drone` : m.desc} onClick={() => A?.chooseEquipment(pick, m.id)}>{m.short}</button>)}
              {!canMount(pick, 'drone') && <p className="fine">{SENSORS[pick].mounts ? `${SENSORS[pick].short} rides the rover or a plane only.` : `${SENSORS[pick].short} needs ground contact: no drone, no plane.`}</p>}</div>)}
          </div>)}
          {s.step === 'contract' && s.draft && s.pickSensor && (<><ContractDoc draft={s.draft} sensor={s.pickSensor} mount={s.pickMount} preview />
            <div className="row-btns"><button className="btn" onClick={() => A?.backToEquipment()}>CHANGE</button><button className="btn primary" onClick={() => { setPick(null); A?.accept(); }}>ACCEPT</button></div></>)}
        </div>
      )}
      <div className="av-rjdline"><b>RJD</b><p>{s.rjdLine}</p></div>
    </div>
  );
}

// ---------------------------------------------------------------- GEOPHYSICAL FINDINGS REPORT (full screen, drawn from the persistent survey record)
const fmt2 = (x, z) => ({ e: x.toFixed(0), n: (-z).toFixed(0) });
const CLASS_COLOR = { 'Strong mineralisation indicator': '#4fd36b', 'Possible mineralisation': '#e6cc3d', 'Geological anomaly requiring further investigation': '#f08a2c', 'Low-confidence target': '#8fa3b3' };

/** marching squares: iso-lines of a gridded field, drawn as short segments */
function contour(g, vals, w, h, level, px, py) {
  const at = (i, j) => vals[j * w + i];
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    if (a == null || b == null || c == null || d == null) continue;
    const code = (a > level) * 8 + (b > level) * 4 + (c > level) * 2 + (d > level) * 1; if (code === 0 || code === 15) continue;
    const lerp = (p, q) => (level - p) / (q - p || 1e-9), E = { t: [i + lerp(a, b), j], r: [i + 1, j + lerp(b, c)], b: [i + lerp(d, c), j + 1], l: [i, j + lerp(a, d)] };
    const segs = { 1: ['l', 'b'], 2: ['b', 'r'], 3: ['l', 'r'], 4: ['t', 'r'], 5: ['l', 't', 'b', 'r'], 6: ['t', 'b'], 7: ['l', 't'], 8: ['l', 't'], 9: ['t', 'b'], 10: ['l', 'b', 't', 'r'], 11: ['t', 'r'], 12: ['l', 'r'], 13: ['b', 'r'], 14: ['l', 'b'] }[code];
    for (let k = 0; k < segs.length; k += 2) { const p = E[segs[k]], q = E[segs[k + 1]]; g.moveTo(px(p[0] + 0.5), py(p[1] + 0.5)); g.lineTo(px(q[0] + 0.5), py(q[1] + 0.5)); }
  }
}

/** sensor-specific colour map of the REAL gridded readings, with contours, unclassified ground left blank, and the findings */
function FieldMap({ rep, chId, sel, onPick }) {
  const ref = useRef(null), sv = rep.survey, ch = sv.channels.find((c) => c.id === chId), st = sv.stats[chId], sd = SENSORS[sv.sensor];
  useEffect(() => {
    const cv = ref.current; if (!cv) return; const g = cv.getContext('2d'), N = sv.raster.w, S = cv.width, vals = sv.rasters[chId], L = lut(RAMP_OF[sv.sensor]);
    g.fillStyle = '#0a1218'; g.fillRect(0, 0, S, S);
    const img = g.createImageData(S, S), stt = { bg: st.bg, sd: st.sd };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const v = vals[Math.floor((y / S) * N) * N + Math.floor((x / S) * N)], o = (y * S + x) * 4;
      if (v == null) { const hatch = ((x + y) >> 3) & 1; img.data[o] = img.data[o + 1] = img.data[o + 2] = hatch ? 26 : 16; img.data[o + 3] = 255; continue; }
      const t = Math.round(norm01(ch, v, stt) * 255); img.data[o] = L[t * 3]; img.data[o + 1] = L[t * 3 + 1]; img.data[o + 2] = L[t * 3 + 2]; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const px = (i) => (i / N) * S; g.strokeStyle = '#ffffff55'; g.lineWidth = 1; g.beginPath(); for (let t = 0.1; t < 0.95; t += 0.1) contour(g, vals, N, N, denorm(ch, t, stt), px, px); g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.strokeRect(1, 1, S - 2, S - 2);
    const A = sv.area, X = (x) => ((x - A.x0) / (A.x1 - A.x0)) * S, Z = (z) => ((z - A.z0) / (A.z1 - A.z0)) * S;
    for (const f of rep.findings) { const on = f.id === sel, r = Math.max(9, Math.min(34, (Math.sqrt(f.extent.area) / (A.x1 - A.x0)) * S * 1.2)); g.strokeStyle = on ? '#ffffff' : '#ffe14a'; g.lineWidth = on ? 3 : 2; g.beginPath(); g.arc(X(f.x), Z(f.z), r, 0, 7); g.stroke(); g.fillStyle = '#000c'; g.fillRect(X(f.x) - 11, Z(f.z) - 7, 22, 14); g.fillStyle = on ? '#fff' : '#ffe14a'; g.font = 'bold 11px monospace'; g.textAlign = 'center'; g.fillText(String(f.n).padStart(2, '0'), X(f.x), Z(f.z) + 4); }
    g.textAlign = 'left'; g.fillStyle = '#000b'; g.fillRect(6, S - 22, 250, 17); g.fillStyle = '#fff'; g.font = '11px monospace'; g.fillText(`N ↑   E ${A.x0.toFixed(0)}…${A.x1.toFixed(0)} m   N ${(-A.z1).toFixed(0)}…${(-A.z0).toFixed(0)} m`, 10, S - 9);
  }, [rep, chId, sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const click = (e) => { const r = e.currentTarget.getBoundingClientRect(), A = sv.area, x = A.x0 + ((e.clientX - r.left) / r.width) * (A.x1 - A.x0), z = A.z0 + ((e.clientY - r.top) / r.height) * (A.z1 - A.z0); const f = rep.findings.map((q) => ({ q, d: Math.hypot(q.x - x, q.z - z) })).sort((a, b) => a.d - b.d)[0]; if (f && f.d < (A.x1 - A.x0) * 0.08) onPick(f.q.id); };
  const bar = Array.from({ length: 24 }, (_, i) => i / 23), L = lut(RAMP_OF[sv.sensor]);
  return (
    <div className="fr-map"><canvas ref={ref} width={640} height={640} onClick={click} aria-label={`${sd.product} - ${ch.label}`} />
      <div className="fr-legend"><span>{fmtValue(ch, denorm(ch, 0.02, st))}</span><i style={{ background: `linear-gradient(90deg,${bar.map((t) => { const k = Math.round(t * 255) * 3; return `rgb(${L[k]},${L[k + 1]},${L[k + 2]})`; }).join(',')})` }} /><span>{fmtValue(ch, denorm(ch, 0.98, st))} {ch.unit}</span></div></div>
  );
}

/** a radar section along an east-west line through the selected finding: reflections from the findings, texture from the gridded reflectivity */
function RadarProfile({ rep, sel }) {
  const ref = useRef(null), sv = rep.survey, f0 = rep.findings.find((f) => f.id === sel) ?? rep.findings[0];
  useEffect(() => {
    const cv = ref.current; if (!cv) return; const g = cv.getContext('2d'), W = cv.width, H = cv.height, A = sv.area, z = f0 ? f0.z : (A.z0 + A.z1) / 2, depthMax = SENSORS.gpr.depth;
    g.fillStyle = '#05070a'; g.fillRect(0, 0, W, H);
    const N = sv.raster.w, row = Math.min(N - 1, Math.max(0, Math.floor(((z - A.z0) / (A.z1 - A.z0)) * N))), vals = sv.rasters.refl, st = sv.stats.refl;
    for (let x = 0; x < W; x++) { const v = vals[row * N + Math.min(N - 1, Math.floor((x / W) * N))]; if (v == null) { g.fillStyle = '#10161c'; g.fillRect(x, 0, 1, H); continue; } const a = Math.max(-1, Math.min(1, (v - st.bg) / (3 * st.sd)));
      for (let y = 0; y < H; y += 2) { const d = (y / H) * depthMax, tex = Math.sin(y * 0.35 + x * 0.05) * 0.18 + Math.sin(y * 0.9 + x * 0.13) * 0.1, k = Math.exp(-d / 3.2); const c = Math.round(110 + 110 * (tex * k + a * 0.4 * k)); g.fillStyle = `rgb(${c},${c},${c})`; g.fillRect(x, y, 1, 2); } }
    for (const f of rep.findings) { if (Math.abs(f.z - z) > 30 || f.depth.lo == null) continue; const x0 = ((f.x - A.x0) / (A.x1 - A.x0)) * W, y0 = (((f.depth.lo + f.depth.hi) / 2) / depthMax) * H; g.strokeStyle = f.id === f0?.id ? '#ffffff' : '#ffe14a'; g.lineWidth = 2; g.beginPath(); for (let dx = -90; dx <= 90; dx += 3) { const yy = y0 + Math.sqrt(dx * dx * 0.012 + 0) * 6 - 0; if (dx === -90) g.moveTo(x0 + dx, yy); else g.lineTo(x0 + dx, yy); } g.stroke(); g.fillStyle = '#ffe14a'; g.font = '11px monospace'; g.fillText(`F${String(f.n).padStart(2, '0')}`, x0 - 8, Math.max(12, y0 - 6)); }
    g.fillStyle = '#9fb3c4'; g.font = '11px monospace'; for (let d = 0; d <= depthMax; d++) g.fillText(`${d} m`, 4, (d / depthMax) * H + 12);
    g.fillText(`E ${A.x0.toFixed(0)} → ${A.x1.toFixed(0)} m, line N ${(-z).toFixed(0)}`, W - 230, H - 6);
  }, [rep, sel]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas className="fr-radar" ref={ref} width={760} height={230} aria-label="GPR radar profile" />;
}

/** the findings map: the survey boundary, what was actually covered, every finding and its intensity */
function FindingsMap({ rep, sel, onPick }) {
  const ref = useRef(null), sv = rep.survey;
  useEffect(() => {
    const cv = ref.current; if (!cv) return; const g = cv.getContext('2d'), S = cv.width, N = sv.raster.w, A = sv.area, first = sv.rasters[sv.channels[0].id];
    g.fillStyle = '#0a1218'; g.fillRect(0, 0, S, S);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { g.fillStyle = first[j * N + i] == null ? ((i + j) % 2 ? '#141c24' : '#10171e') : '#1e4a3a'; g.fillRect((i / N) * S, (j / N) * S, S / N + 1, S / N + 1); }
    const X = (x) => ((x - A.x0) / (A.x1 - A.x0)) * S, Z = (z) => ((z - A.z0) / (A.z1 - A.z0)) * S;
    for (const f of rep.findings) { const r = 16 + f.intensity * 0.5, gr = g.createRadialGradient(X(f.x), Z(f.z), 2, X(f.x), Z(f.z), r); gr.addColorStop(0, `rgba(255,${Math.round(220 - f.intensity * 1.6)},40,0.9)`); gr.addColorStop(1, 'rgba(255,120,40,0)'); g.fillStyle = gr; g.beginPath(); g.arc(X(f.x), Z(f.z), r, 0, 7); g.fill(); }
    g.strokeStyle = '#62d9ff'; g.lineWidth = 3; g.setLineDash([10, 6]); g.strokeRect(2, 2, S - 4, S - 4); g.setLineDash([]);
    for (const f of rep.findings) { const on = f.id === sel, target = f.minerals.length && f.class !== 'Low-confidence target'; g.fillStyle = on ? '#fff' : target ? '#4fd36b' : '#ffe14a'; g.strokeStyle = '#000'; g.lineWidth = 1.5; g.beginPath(); if (target) { g.moveTo(X(f.x), Z(f.z) - 8); g.lineTo(X(f.x) + 7, Z(f.z)); g.lineTo(X(f.x), Z(f.z) + 8); g.lineTo(X(f.x) - 7, Z(f.z)); g.closePath(); } else g.arc(X(f.x), Z(f.z), 5, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.font = 'bold 11px monospace'; g.textAlign = 'left'; g.fillText(`F${String(f.n).padStart(2, '0')}`, X(f.x) + 9, Z(f.z) - 6); }
    g.fillStyle = '#000b'; g.fillRect(6, S - 40, 330, 34); g.fillStyle = '#9fb3c4'; g.font = '11px monospace'; g.fillText('green = surveyed ground · hatched = unclassified (not surveyed)', 10, S - 25); g.fillText('◆ potential mineral target · ● anomaly · dashed = contract boundary', 10, S - 11);
  }, [rep, sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const click = (e) => { const r = e.currentTarget.getBoundingClientRect(), A = sv.area, x = A.x0 + ((e.clientX - r.left) / r.width) * (A.x1 - A.x0), z = A.z0 + ((e.clientY - r.top) / r.height) * (A.z1 - A.z0); const f = rep.findings.map((q) => ({ q, d: Math.hypot(q.x - x, q.z - z) })).sort((a, b) => a.d - b.d)[0]; if (f && f.d < (A.x1 - A.x0) * 0.08) onPick(f.q.id); };
  return <div className="fr-map"><canvas ref={ref} width={640} height={640} onClick={click} aria-label="Findings map" /></div>;
}

function FindingCard({ f }) {
  const c = fmt2(f.x, f.z), d = f.depth;
  return (
    <div className="sh-card fr-card">
      <h3>{f.id} <Badge2 color={CLASS_COLOR[f.class]}>{f.class}</Badge2></h3>
      <div className="stats">
        <div className="row"><span className="k">COORDINATES</span><span className="v">E {c.e} m · N {c.n} m</span></div>
        <div className="row"><span className="k">ANOMALY TYPE</span><span className="v">{f.type}</span></div>
        <div className="row"><span className="k">SIGNAL</span><span className="v">peak {f.peak} · z {f.zscore} · intensity {f.intensity}%</span></div>
        <div className="row"><span className="k">SPATIAL EXTENT</span><span className="v">{f.extent.length} × {f.extent.width} m ({f.extent.area} m²)</span></div>
        <div className="row"><span className="k">SENSOR</span><span className="v">{SENSORS[f.sensor].short} ({f.channels.join(', ')}) · {MODES[f.mount].short}</span></div>
        <div className="row"><span className="k">CONFIDENCE</span><span className="v">{f.confidence}%  ·  assistant rank {f.aiRank}</span></div>
      </div>
      <p>{f.interpretation}</p>
      <div className="lg-title">POTENTIAL MINERAL ASSOCIATION (unconfirmed)</div>
      <p>{f.minerals.length ? f.minerals.map((m) => m.name).join(' · ') : 'No specific mineral association: geological anomaly only.'}</p>
      <div className="lg-title">ESTIMATED DEPTH</div>
      <p>{d.lo != null ? `${d.lo}-${d.hi} m below ground (${d.approx ? 'approximate' : 'good'}; ${d.basis})` : d.basis}</p>
      <div className="lg-title">ESTIMATED BODY</div>
      <p>{f.volume != null ? `${f.extent.length} × ${f.extent.width} m laterally, about ${f.thickness} m thick: ≈ ${f.volume.toLocaleString()} m³ anomalous body. ` : ''}{f.volumeNote}.</p>
      <p className="fine">The mineral stays unconfirmed until it has been excavated or verified another way.</p>
    </div>
  );
}
const Badge2 = ({ color, children }) => <span className="sh-badge" style={{ borderColor: color, color }}>{children}</span>;

export function FindingsReport() {
  const s = useGame('aorvis'), [sel, setSel] = useState(null), [tab, setTab] = useState(0);
  const rep = useMemo(() => (s?.reportOpen ? av()?.reportData() : null), [s?.reportOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s?.reportOpen || !rep) return null;
  const sv = rep.survey, sd = SENSORS[sv.sensor], A = sv.area, chans = sv.channels, ch = chans[Math.min(tab, chans.length - 1)], f = rep.findings.find((q) => q.id === sel) ?? rep.findings[0];
  return (
    <div className="fr" role="dialog" aria-label="Geophysical findings report">
      <header><div><small>AORVIS · INTERPRETATION ASSISTANT</small><h2>GEOPHYSICAL FINDINGS REPORT</h2></div><button className="btn primary" onClick={() => av()?.closeReport()}><kbd>I</kbd> CLOSE REPORT</button></header>
      <div className="fr-body">
        <section className="fr-over">
          {[['CONTRACT', rep.contractId], ['SURVEY AREA', `E ${A.x0.toFixed(0)}…${A.x1.toFixed(0)} · N ${(-A.z1).toFixed(0)}…${(-A.z0).toFixed(0)} m`], ['AREA / COVERAGE', `${(A.m2 / 1e6).toFixed(3)} km² (${A.pct.toFixed(1)}% of the map)`], ['SURVEYED', `${(rep.coverage.surveyedM2 / 1e6).toFixed(3)} km² (${(rep.coverage.fraction * 100).toFixed(0)}% of the area; the rest is unclassified)`], ['SENSOR', `${sd.name} (${sd.short})`], ['MOUNTING', MODES[rep.mount].label], ['READINGS', `${rep.samples.toLocaleString()} on lines ${sv.lineSpacing} m apart`], ['DETECTED ANOMALIES', rep.anomalies], ['POTENTIAL MINERAL TARGETS', rep.potentialTargets], ['SURVEY STATUS', rep.status]].map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}
        </section>
        <div className="fr-cols">
          <section>
            <div className="lg-title">{sd.product} · {ch.label}</div>
            {chans.length > 1 && <div className="seg">{chans.map((c, i) => <button key={c.id} className={i === tab ? 'on' : ''} onClick={() => setTab(i)}>{c.id.toUpperCase()}</button>)}</div>}
            <FieldMap rep={rep} chId={ch.id} sel={f?.id} onPick={setSel} />
            {sv.sensor === 'gpr' && <><div className="lg-title">RADAR PROFILE through {f?.id}</div><RadarProfile rep={rep} sel={f?.id} /></>}
          </section>
          <section>
            <div className="lg-title">FINDINGS MAP</div>
            <FindingsMap rep={rep} sel={f?.id} onPick={setSel} />
          </section>
          <section className="fr-list">
            <div className="lg-title">FINDINGS ({rep.findings.length})</div>
            <div className="sh-list">{rep.findings.map((q) => <button key={q.id} className={`sh-li ${q.id === f?.id ? 'on' : ''}`} onClick={() => setSel(q.id)}><i style={{ background: CLASS_COLOR[q.class] }} /><b>F{String(q.n).padStart(2, '0')}</b> {q.type}<em>{q.intensity}%</em></button>)}{!rep.findings.length && <p className="none">The detector found no anomalies in the surveyed ground.</p>}</div>
            {f && <FindingCard f={f} />}
          </section>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- on screen: objective, prompt, dialogue, the USB drive
export function AorvisHud() {
  const s = useGame('aorvis'), h = useGame('heading');
  if (!s) return null;
  const o = s.objective, turn = o?.x != null ? ((((Math.atan2(o.x - store.get().x, -(o.z - store.get().z)) * 180) / Math.PI + 360) % 360) - h + 540) % 360 - 180 : 0;
  return (
    <>
      {o && !s.open && <div className="av-obj" style={o.id === 'field' ? { top: 'calc(var(--safe-t) + 132px)' } : undefined}><small>CONTRACT {s.contract?.id}</small><b>{o.text}</b>{o.x != null && o.dist > 3 && <span><i style={{ transform: `rotate(${turn}deg)` }}>▲</i> {Math.round(o.dist)} m · {o.label}</span>}</div>}
      {s.items.length > 0 && <div className="av-items" aria-label="Inventory">{s.items.map((q) => <div key={q.id} className={`av-usb ${q.type === 'doc' ? 'doc' : ''}`} title={`${q.contractId}`}><i />{q.type === 'usb' ? <b>USB</b> : <b>{q.stamped ? 'STAMPED' : 'DOC'}</b>}<span>{q.label}</span></div>)}</div>}
      {s.prompt && !s.dialog && !s.open && <button className="shms-prompt" onClick={() => av()?.interact()}><kbd>I</kbd> {s.prompt.text}</button>}
      {s.dialog && !s.open && <div className="shms-dialog" role="dialog"><b>{s.dialog.speaker}</b><p>{s.dialog.text}</p><button className="btn primary" onClick={() => av()?.advance()}><kbd>I</kbd> {s.dialog.more ? 'CONTINUE' : 'OK'}</button></div>}
    </>
  );
}
