import { conversation, openTalk, choose } from './talk.js';

const REACH = 3.4;   // metres: how close you have to stand to talk

/** the I key near a person: starts a conversation, answers are picked with the mouse or the keys 1-4, I (or Esc) closes it */
export function createTalk({ store, npcs, player }) {
  let cur = null;   // { person, state }
  const api = {
    get active() { return !!cur; },
    /** the closest person within reach who has something to say */
    nearest() {
      let best = null, bd = REACH;
      for (const p of npcs.people) {
        if (!p.job || !p.puppet.root.visible) continue;
        const d = Math.hypot(p.brain.x - player.pos.x, p.brain.z - player.pos.z);
        if (d < bd) { bd = d; best = p; }
      }
      return best;
    },
    start() {
      const p = api.nearest(); if (!p) return false;
      const conv = conversation(p.brain.type, p.name, p.index); if (!conv) return false;
      p.talking = true; p.brain.mode = 'idle'; p.brain.timer = 4; p.brain.speed = 0;
      cur = { person: p, state: openTalk(conv, p.name) }; publish(); return true;
    },
    choose(i) { if (!cur) return; const c = cur.state.choices[i]; if (!c) return; cur.state = choose(cur.state, c.id); publish(); },
    /** I: closes the conversation once it has ended, otherwise says goodbye */
    interact() { if (!cur) return false; if (cur.state.done) api.close(); else { cur.state = choose(cur.state, -1); publish(); } return true; },
    close() { if (!cur) return; cur.person.talking = false; cur.person.brain.timer = 3; cur = null; publish(); },
    update() { if (cur && Math.hypot(cur.person.brain.x - player.pos.x, cur.person.brain.z - player.pos.z) > REACH + 3) api.close(); },
  };
  function publish() {
    store.set({ talk: cur ? { name: cur.person.name, job: cur.person.job, line: cur.state.line, choices: cur.state.choices, done: cur.state.done } : null });
  }
  return api;
}
