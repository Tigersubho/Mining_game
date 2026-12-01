'use client';
import { useGame } from '../ui/store';
import { engine } from '../ui/engine';

/** the conversation box: who is speaking, what they said, and what you can answer (click, or press 1-4) */
export function TalkPanel() {
  const t = useGame('talk');
  if (!t) return null;
  const T = () => engine.current?.talk;
  return (
    <div className="talk" role="dialog" aria-label={`Talking to ${t.name}`}>
      <div className="talk-who"><b>{t.name}</b><span>{t.job}</span></div>
      <p>{t.line}</p>
      <div className="talk-choices">
        {t.choices.map((c, i) => <button key={c.id} className="btn" onClick={() => T()?.choose(i)}><kbd>{i + 1}</kbd>{c.text}</button>)}
        {t.done && <button className="btn primary" onClick={() => T()?.close()}>CLOSE (I)</button>}
      </div>
    </div>
  );
}
