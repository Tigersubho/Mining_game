// The Highlands' terrain, computed off the main thread (see world/map2Terrain.js): the page keeps painting the loading screen while this runs.
import { computeGrids } from './map2Terrain.js';

self.onmessage = async () => {
  try {
    const { heights, colors, N } = await computeGrids((p, label) => self.postMessage({ type: 'progress', p, label }));
    self.postMessage({ type: 'done', heights, colors, N }, [heights.buffer, colors.buffer]);
  } catch (e) { self.postMessage({ type: 'error', message: String(e?.message ?? e) }); }
};
