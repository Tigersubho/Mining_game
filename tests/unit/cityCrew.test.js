import { describe, expect, it } from 'vitest';
import { buildWalkWorld } from '../../src/engine/agents/walkWorld.js';
import { CITY_JOBS, CITY_CREW, CITY_CREW_SIZE, JOBS } from '../../src/engine/agents/jobs.js';
import { COSTUMES } from '../../src/engine/agents/puppet.js';
import { ROLES } from '../../src/engine/agents/brain.js';
import { conversation, TALK_JOBS, openTalk, choose } from '../../src/engine/agents/talk.js';
import { inCity } from '../../src/engine/world/city.js';

const W = buildWalkWorld();
describe('City 1: working people with their own jobs and dress', () => {
  it('16 people of 16 jobs (one of each: a quieter city), each with a distinctive costume, a trade marker, a role and a conversation', () => {
    expect(CITY_CREW_SIZE).toBe(16); expect(W.cityCrew).toHaveLength(16); expect(Object.keys(CITY_JOBS)).toHaveLength(16); expect(new Set(W.cityCrew.map((c) => c.name)).size).toBe(16);
    const seen = new Set();
    for (const j of Object.keys(CITY_JOBS)) {
      const c = COSTUMES[j]; expect(c, j).toBeDefined(); expect(ROLES[j], j).toBeDefined(); expect(JOBS[j].title).toBeTruthy(); const k = JSON.stringify(c); expect(seen.has(k), `${j} looks like another job`).toBe(false); seen.add(k);
      expect(!!(c.hat || c.hold || c.apron || c.vest || c.long || c.badge || c.tie || c.pack || c.bag), `${j} has no trade marker`).toBe(true); expect(TALK_JOBS).toContain(j);
    }
    W.cityCrew.forEach((p, i) => { const conv = conversation(p.type, p.name, i); expect(conv, p.type).toBeTruthy(); let s = openTalk(conv, p.name), n = 0; while (!s.done && n++ < 10) s = choose(s, s.choices[0].id); expect(s.done).toBe(true); });
  });
  it('they start at a post of their trade, inside the city, and have somewhere else to go', () => {
    for (const p of W.cityCrew) {
      const n = W.graph.nodes[p.node], role = ROLES[p.type], comp = W.graph.component(p.node);
      expect(inCity(n.x, n.z, 0) || Math.hypot(n.x, n.z) < 60, `${p.type} starts in the city or on the hub plaza`).toBe(true); expect(role.visit.includes(n.tag), `${p.type} at ${n.tag}`).toBe(true);
      expect(W.graph.nodes.some((q) => role.visit.includes(q.tag) && comp.has(q.id) && q.id !== p.node), `${p.type} has nowhere to go`).toBe(true);
    }
    expect(CITY_CREW.map((c) => c[0]).every((j) => CITY_JOBS[j])).toBe(true);
  });
});
