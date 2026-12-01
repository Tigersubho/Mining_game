'use client';
import { useEffect, useRef } from 'react';
import { store, useGame } from '../ui/store';
import { engine } from '../ui/engine';
import { loadSettings } from '../ui/settings';
import Hud from './Hud';
import Touch from './Touch';
import { StartScreen, PauseMenu } from './Screens';
import { SurveyMenu, SurveyMap } from './Survey';
import { ShmsPanel } from './Shms';
import { AorvisPanel, FindingsReport } from './Aorvis';
import { TalkPanel } from './Talk';
import { AtsPanel, AtsHud } from './Ats';

/** the black screen of a trip through the tunnel (engine/gameplay/portals.js): fades in, says where you are going, fades out */
function FadeToBlack() {
  const fade = useGame('fade'), text = useGame('fadeText');
  if (!(fade > 0) && !text) return null;
  return <div className="fade-black" style={{ opacity: fade }} role="status" aria-live="polite"><b>{text}</b></div>;
}

/** ?perf: how long a frame takes on the CPU (simulation / preparing the draw / submitting it), how many draw calls and triangles the GPU gets */
function PerfReadout() {
  const p = useGame('perf'); if (!p) return null;
  return <div className="perf-readout" role="status"><b>{p.fps} FPS</b> · sim {p.sim} ms · prep {p.prep} ms · submit {p.submit} ms<br />{p.calls} draw calls · {(p.tris / 1000).toFixed(0)}k tris · {p.geos} geometries · {p.tex} textures · pixel ratio {p.pr}<br />{p.parts?.map(([k, v]) => `${k} ${v}`).join(' · ')}</div>;
}

export default function Game() {
  const canvas = useRef(null);
  const phase = useGame('phase');
  const touch = useGame('touch');

  useEffect(() => {
    let dead = false, handle = null;
    const coarse = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    store.set({ touch: coarse, helpOpen: !coarse, settings: loadSettings() });
    import('../engine')
      .then(({ startEngine }) => startEngine({ canvas: canvas.current, store, onProgress: (progress, bootLabel) => store.set({ progress, bootLabel }) }))
      .then((h) => {
        if (dead) return h.dispose();
        handle = h;
        engine.current = h;
        window.__game = Object.assign(h, { store }); // (assign, not spread: the handle has live getters)
        store.set({ phase: 'ready' });
      })
      .catch((e) => { console.error(e); store.set({ error: String(e?.message || e) }); });
    return () => { dead = true; engine.current = null; handle?.dispose(); };
  }, []);

  return (
    <main className="app" data-phase={phase}>
      <canvas ref={canvas} className="game-canvas" tabIndex={0} aria-label="Mining Haven 3D world" />
      {phase === 'playing' && <Hud />}
      {phase === 'playing' && <><SurveyMenu /><SurveyMap /><ShmsPanel /><AorvisPanel /><FindingsReport /><AtsPanel /><TalkPanel /></>}
      {phase === 'playing' && touch && <Touch />}
      <FadeToBlack /><PerfReadout />
      {phase === 'paused' && <PauseMenu />}
      {(phase === 'boot' || phase === 'ready') && <StartScreen />}
    </main>
  );
}
