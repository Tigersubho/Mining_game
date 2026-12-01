/** the closet: what the player can wear (each is a costume of the Puppet that draws every person in the game) */
export const OUTFITS = {
  miner: { name: 'MINER', costume: 'miner', blurb: 'Hard hat, hi-vis vest and work boots: the working clothes of Mining Haven.', swatch: ['#ffc400', '#ff7a1a', '#3a5a78', '#3d3a36'] },
  suit: { name: 'SUIT', costume: 'closetSuit', blurb: 'A dark business suit with a white shirt and a red tie, for the offices and the boardroom.', swatch: ['#1b2430', '#f2f4f6', '#b03a2e', '#111111'] },
  casual: { name: 'CASUAL', costume: 'closetCasual', blurb: 'An orange tee, jeans, white trainers and a cap: for a day off in the city.', swatch: ['#d9633a', '#3a5a8a', '#e8e8e8', '#2a2a2a'] },
  army: { name: 'CAMOUFLAGE ARMY', costume: 'closetArmy', blurb: 'Olive camouflage fatigues with a tactical vest, belt, boots and a field helmet.', swatch: ['#55663a', '#2f3a1e', '#6b5a36', '#8a8f5a'] },
};
export const OUTFIT_IDS = Object.keys(OUTFITS);
export const OUTFIT_KEY = 'mining-haven-outfit';
