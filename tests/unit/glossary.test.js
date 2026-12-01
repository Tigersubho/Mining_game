import { describe, it, expect } from 'vitest';
import { GLOSSARY, PRODUCT_KEY, tip, tipProduct } from '../../src/ui/glossary';
import { SENSORS, SENSOR_IDS } from '../../src/engine/survey/sensors';

describe('glossary', () => {
  it('has an entry for every sensor, channel and product', () => {
    for (const id of SENSOR_IDS) {
      expect(GLOSSARY[id], id).toBeTruthy();
      expect(tipProduct(SENSORS[id].product), SENSORS[id].product).toBeTruthy();
      for (const ch of SENSORS[id].channels) expect(GLOSSARY[ch.id], ch.id).toBeTruthy();
    }
  });
  it('has no empty or dangling entries', () => {
    for (const [k, v] of Object.entries(GLOSSARY)) { expect(typeof v, k).toBe('string'); expect(v.trim().length, k).toBeGreaterThan(10); }
    for (const k of Object.values(PRODUCT_KEY)) expect(GLOSSARY[k], k).toBeTruthy();
    for (const k of ['anomaly', 'finding', 'footprint', 'lineSpacing', 'coverage', 'deposit', 'decoy', 'prj']) expect(tip(k)).toBeTruthy();
    expect(tip('nope')).toBe('');
  });
});
