/**
 * The working people of City 2 and the roadside: every job has its own look (costume, hat, apron, tools in hand) and its own day
 * (which kinds of place it visits). Pure data: puppet.js merges JOB_COSTUMES into COSTUMES, brain.js merges JOB_ROLES into ROLES.
 *
 * costume keys: shirt pants jacket (a jacket or coat; `long` makes it a coat that reaches the knees) tie bowtie boots hair
 *   hat {kind: hard cap bucket safari chef pillbox beanie beret visor, color}  vest  apron  badge  belt  bag (a shoulder bag)  pack (a backpack)
 *   glasses  scarf  hold {kind, color}  (what the right hand carries: tray pan broom toolbox clipboard camera suitcase bag cone baguette
 *   flowers bucket axe radio cleaver cup letters hose)
 * role keys: visit (the node tags this person walks between: its workplace first), speed, dwell (seconds spent at a place)
 */
const W = 0xf4f4f2;

export const JOBS = {
  // ---- hotel
  receptionist: { title: 'Hotel receptionist', costume: { shirt: W, pants: 0x1b1b22, jacket: 0x7a1f2b, tie: 0xd4af37, badge: true, boots: 0x14141a, hair: 0x2a1d14 }, visit: ['reception', 'hotel_door'], dwell: [30, 70] },
  bellhop: { title: 'Bellhop', costume: { shirt: 0x8c1d1d, pants: 0x1b1b22, jacket: 0x8c1d1d, boots: 0x111111, hat: { kind: 'pillbox', color: 0x8c1d1d }, hold: { kind: 'suitcase', color: 0x5a3b22 }, hair: 0x2b1d14 }, visit: ['hotel_door', 'reception'], dwell: [20, 50] },
  housekeeper: { title: 'Hotel housekeeper', costume: { shirt: 0x3b6a8a, pants: 0x2d3440, apron: W, boots: 0x222222, hat: { kind: 'beanie', color: W }, hold: { kind: 'bucket', color: 0x2f9fd0 }, hair: 0x5a3b22 }, visit: ['hotel_door', 'reception'], dwell: [15, 40] },
  // ---- food
  chef: { title: 'Chef', costume: { shirt: W, pants: 0x3a3d44, jacket: W, apron: W, boots: 0x1a1a1a, hat: { kind: 'chef', color: W }, hold: { kind: 'pan', color: 0x2a2a2a }, hair: 0x2a1d14 }, visit: ['kitchen'], dwell: [25, 60] },
  waiter: { title: 'Waiter', costume: { shirt: W, pants: 0x14141a, vest: 0x1d1d22, bowtie: 0x111111, boots: 0x0f0f0f, hold: { kind: 'tray', color: 0xc9ccd0 }, hair: 0x2b1d14 }, visit: ['terrace', 'kitchen'], dwell: [10, 25] },
  barista: { title: 'Barista', costume: { shirt: 0xe8d5b5, pants: 0x3b2f2a, apron: 0x5a3d28, boots: 0x2a1f18, hat: { kind: 'beanie', color: 0x5a3d28 }, hold: { kind: 'cup', color: W }, hair: 0x3a2a1c }, visit: ['cafe2', 'terrace'], dwell: [20, 45] },
  baker: { title: 'Baker', costume: { shirt: W, pants: 0x4a4f58, apron: 0xf0e6d2, boots: 0x2a2a2a, hat: { kind: 'cap', color: W }, hold: { kind: 'baguette', color: 0xc8924a }, hair: 0x2e241c }, visit: ['bakery', 'counter'], dwell: [30, 70] },
  butcher: { title: 'Butcher', costume: { shirt: W, pants: 0x3a3a3f, apron: 0xb02a2a, boots: 0x1a1a1a, hat: { kind: 'cap', color: W }, hold: { kind: 'cleaver', color: 0xbfc4c9 }, hair: 0x2a1d14 }, visit: ['butcher', 'counter'], dwell: [30, 70] },
  // ---- shops and offices
  shopkeeper: { title: 'Shopkeeper', costume: { shirt: 0x4a8a6a, pants: 0x3a3f4a, apron: 0x2e6b4a, boots: 0x2a2420, glasses: true, hold: { kind: 'bag', color: 0xcaa874 }, hair: 0x3a2a1c }, visit: ['counter'], dwell: [30, 80] },
  florist: { title: 'Florist', costume: { shirt: 0xd9768f, pants: 0x4a5a4a, apron: 0x3f7a3f, boots: 0x3a2f20, hat: { kind: 'safari', color: 0xe3cf8a }, hold: { kind: 'flowers', color: 0xe8517a }, hair: 0x5a3b22 }, visit: ['florist', 'counter'], dwell: [30, 70] },
  pharmacist: { title: 'Pharmacist', costume: { shirt: 0x6fa0c8, pants: 0x2d3440, jacket: W, long: true, glasses: true, boots: 0x1a1a1a, hold: { kind: 'clipboard', color: 0x2f5f8a }, hair: 0x2a2a2a }, visit: ['pharmacy'], dwell: [40, 90] },
  teller: { title: 'Bank teller', costume: { shirt: W, pants: 0x1c2238, jacket: 0x1c2238, tie: 0x2f6f9f, badge: true, glasses: true, boots: 0x14141a, hair: 0x2a1d14 }, visit: ['bank'], dwell: [40, 90] },
  clerk: { title: 'Office clerk', costume: { shirt: 0xdde3e8, pants: 0x3a3f49, jacket: 0x4a4f58, tie: 0x7a2f2f, glasses: true, bag: 0x3b2f2a, boots: 0x15181c, hair: 0x3a2a1c }, visit: ['office2', 'cafe2', 'bank'], dwell: [15, 40] },
  // ---- public services
  doctor: { title: 'Doctor', costume: { shirt: 0x3ba0a8, pants: 0x3ba0a8, jacket: W, long: true, glasses: true, boots: 0xe8e8e8, scarf: 0x2a2a2a, hold: { kind: 'clipboard', color: 0x2f5f8a }, hair: 0x2a1d14 }, visit: ['clinic'], dwell: [20, 60] },
  nurse: { title: 'Nurse', costume: { shirt: 0x7fc4e0, pants: 0x7fc4e0, boots: 0xf0f0f0, hat: { kind: 'cap', color: W }, hold: { kind: 'clipboard', color: 0x8a5a2a }, hair: 0x5a3b22 }, visit: ['clinic'], dwell: [20, 60] },
  firefighter: { title: 'Firefighter', costume: { shirt: 0x2b2b2b, pants: 0x2b2b2b, jacket: 0x3a3a3a, long: true, vest: 0xd4d418, boots: 0x1a1a1a, hat: { kind: 'hard', color: 0xc42a1a }, hold: { kind: 'axe', color: 0xc42a1a }, hair: 0x2a1d14 }, visit: ['firehouse'], dwell: [30, 80] },
  sheriff: { title: 'Sheriff', costume: { shirt: 0x8a7a55, pants: 0x4a3f2a, boots: 0x2a1f14, hat: { kind: 'safari', color: 0x6a5230 }, badge: true, belt: true, hold: { kind: 'radio', color: 0x1a1a1a }, hair: 0x2a2a2a }, visit: ['station', 'plaza2', 'hall'], dwell: [15, 40] },
  guard: { title: 'Security guard', costume: { shirt: W, pants: 0x14141a, jacket: 0x1f242c, badge: true, belt: true, boots: 0x0f0f0f, hat: { kind: 'cap', color: 0x1f242c }, hold: { kind: 'radio', color: 0x1a1a1a }, hair: 0x2a1d14 }, visit: ['mall', 'bank', 'hall', 'hotel_door'], dwell: [20, 50] },
  mailman: { title: 'Mail carrier', costume: { shirt: 0x2a4d8f, pants: 0x3b3b3b, boots: 0x222222, hat: { kind: 'cap', color: 0x2a4d8f }, bag: 0x4a3a22, hold: { kind: 'letters', color: W }, hair: 0x3a2a1c }, visit: ['post', 'office2', 'apt', 'hotel_door', 'hall'], dwell: [10, 25] },
  sweeper: { title: 'Street sweeper', costume: { shirt: 0x4a5a6a, pants: 0x3b4a5a, vest: 0xff7a1a, boots: 0x2a2a2a, hat: { kind: 'beanie', color: 0xff7a1a }, hold: { kind: 'broom', color: 0x8a6a3a }, hair: 0x3a2a1c }, visit: ['plaza2', 'apt', 'terrace', 'pump'], dwell: [8, 18], speed: [0.8, 1.1] },
  builder: { title: 'Road worker', costume: { shirt: 0x6a6a72, pants: 0x3a4f6a, vest: 0xff7a1a, boots: 0x3a3228, hat: { kind: 'hard', color: 0xffc400 }, hold: { kind: 'toolbox', color: 0xc42a1a }, hair: 0x3a2a1c }, visit: ['works'], dwell: [20, 50] },
  mechanic: { title: 'Mechanic', costume: { shirt: 0x2c4a7a, pants: 0x2c4a7a, boots: 0x2a2420, hat: { kind: 'cap', color: 0xc42a1a }, hold: { kind: 'toolbox', color: 0x6a6f76 }, hair: 0x2a1d14 }, visit: ['garage'], dwell: [30, 80] },
  tourist: { title: 'Tourist', costume: { shirt: 0xe0584a, pants: 0xc9b98a, boots: 0x6a5a40, hat: { kind: 'bucket', color: 0xe8e0c8 }, pack: 0x2f6f9f, hold: { kind: 'camera', color: 0x1a1a1a }, glasses: true, hair: 0x5a3b22 }, visit: ['plaza2', 'terrace', 'hotel_door', 'cafe2', 'mall', 'hall'], dwell: [10, 30] },
  // ---- the roadside
  innkeeper: { title: 'Motel clerk', costume: { shirt: W, pants: 0x3b3f48, jacket: 0x6b4a3a, glasses: true, boots: 0x2a2420, hold: { kind: 'clipboard', color: 0x8a5a2a }, hair: 0x4a3a2a }, visit: ['rs_hotel'], dwell: [30, 80] },
  roadcook: { title: 'Diner cook', costume: { shirt: W, pants: 0x3a3d44, apron: 0xe8e0d0, boots: 0x1a1a1a, hat: { kind: 'cap', color: W }, hold: { kind: 'pan', color: 0x2a2a2a }, hair: 0x2e241c }, visit: ['rs_diner'], dwell: [30, 80] },
  waitress: { title: 'Diner waitress', costume: { shirt: 0xd9768f, pants: 0x2d3440, apron: W, boots: 0x2a2a2a, hat: { kind: 'beret', color: 0xd9768f }, hold: { kind: 'tray', color: 0xc9ccd0 }, hair: 0x5a3b22 }, visit: ['rs_diner'], dwell: [12, 30] },
  attendant: { title: 'Fuel attendant', costume: { shirt: 0xc42a1a, pants: 0x2d3440, boots: 0x222222, hat: { kind: 'cap', color: 0xc42a1a }, hold: { kind: 'hose', color: 0x1a1a1a }, hair: 0x3a2a1c }, visit: ['rs_pump', 'rs_shop'], dwell: [20, 50] },
  storeclerk: { title: 'Store clerk', costume: { shirt: 0xe8b030, pants: 0x3a3f4a, apron: 0x7a2f2f, boots: 0x2a2420, glasses: true, hold: { kind: 'bag', color: 0xcaa874 }, hair: 0x3a2a1c }, visit: ['rs_shop'], dwell: [30, 80] },
  trucker: { title: 'Truck driver', costume: { shirt: 0xa63a2a, pants: 0x3a4f6a, boots: 0x3a2f20, hat: { kind: 'visor', color: 0x2a4d8f }, vest: 0x5a6a4a, hold: { kind: 'cup', color: 0xf0f0f0 }, hair: 0x4a3a2a }, visit: ['rs_diner', 'rs_pump', 'rs_shop'], dwell: [20, 60] },
  roadcrew: { title: 'Highway crew', costume: { shirt: 0x5a5a62, pants: 0x3a4f6a, vest: 0xff7a1a, boots: 0x3a3228, hat: { kind: 'hard', color: 0xff7a1a }, hold: { kind: 'cone', color: 0xff6a1a }, hair: 0x3a2a1c }, visit: ['rs_road'], dwell: [20, 50] },
  trooper: { title: 'Highway patrol', costume: { shirt: 0x1c2f55, pants: 0x1c2f55, boots: 0x111111, hat: { kind: 'cap', color: 0x1c2f55 }, badge: true, belt: true, glasses: true, hold: { kind: 'radio', color: 0x1a1a1a }, hair: 0x2a2a2a }, visit: ['rs_road', 'rs_diner'], dwell: [15, 40] },
  vendor: { title: 'Souvenir vendor', costume: { shirt: 0x3aa0a0, pants: 0x6b5e3f, boots: 0x3a2f20, hat: { kind: 'bucket', color: 0xd9bf68 }, hold: { kind: 'bag', color: 0xc8924a }, hair: 0x5a3b22 }, visit: ['rs_shop', 'rs_road'], dwell: [20, 50] },
};

/** ---- the working people of City 1: sixteen jobs, two of each, each with its own dress and its own beat through the streets, blocks and plaza */
export const CITY_JOBS = {
  banker: { title: 'Banker', costume: { shirt: W, pants: 0x1b2430, jacket: 0x1b2430, tie: 0x2f6f9f, badge: true, glasses: true, boots: 0x111111, hold: { kind: 'suitcase', color: 0x3b2f2a }, hair: 0x2a1d14 }, visit: ['office', 'cafe'], dwell: [20, 50] },
  lawyer: { title: 'Lawyer', costume: { shirt: 0xe8ecef, pants: 0x2a2f3a, jacket: 0x2a2f3a, long: true, tie: 0x7a1f2b, glasses: true, boots: 0x15181c, hold: { kind: 'clipboard', color: 0x3b2f2a }, hair: 0x5a5a5e }, visit: ['office', 'bench'], dwell: [20, 50] },
  architect: { title: 'Architect', costume: { shirt: 0xcfe0ee, pants: 0x4a4a52, vest: 0x8a9a6a, hat: { kind: 'hard', color: 0xffffff }, glasses: true, boots: 0x3a2f20, hold: { kind: 'clipboard', color: 0x2f6f9f }, hair: 0x3a2a1c }, visit: ['office', 'plaza'], dwell: [15, 40] },
  journalist: { title: 'Journalist', costume: { shirt: 0xb8a77a, pants: 0x3a3f49, jacket: 0x5a4a30, pack: 0x2f3640, boots: 0x2a2a2a, hold: { kind: 'camera', color: 0x1a1a1a }, hair: 0x5a3b22 }, visit: ['plaza', 'cafe', 'patrol'], dwell: [10, 30] },
  courier: { title: 'Courier', costume: { shirt: 0xd8e04a, pants: 0x2d3440, hat: { kind: 'cap', color: 0x1a1a1e }, pack: 0xc42a1a, boots: 0x222222, hold: { kind: 'letters', color: 0xe8d8a8 }, hair: 0x2a1d14 }, visit: ['patrol', 'office'], speed: [1.7, 2.2], dwell: [4, 12] },
  newsvendor: { title: 'Newspaper vendor', costume: { shirt: 0x6a8a6a, pants: 0x4a4636, apron: 0x2f3640, hat: { kind: 'bucket', color: 0xb8a880 }, boots: 0x3a3228, hold: { kind: 'bag', color: 0xcaa874 }, hair: 0x6a5a4a }, visit: ['bench', 'plaza'], dwell: [30, 80] },
  citybarista: { title: 'Barista', costume: { shirt: 0xf2e6e0, pants: 0x2d3440, apron: 0x5a3a22, hat: { kind: 'beret', color: 0x5a3a22 }, boots: 0x2a2a2a, hold: { kind: 'cup', color: 0xf4f4f4 }, hair: 0x2a1d14 }, visit: ['cafe'], dwell: [30, 70] },
  streetsweeper: { title: 'Street sweeper', costume: { shirt: 0x5a5a62, pants: 0x3a4f6a, vest: 0x62d96a, hat: { kind: 'cap', color: 0x3a4f6a }, boots: 0x3a3228, hold: { kind: 'broom', color: 0x8a6a45 }, hair: 0x3a2a1c }, visit: ['patrol'], speed: [0.8, 1.1], dwell: [10, 30] },
  warden: { title: 'Traffic warden', costume: { shirt: 0xf2f2ee, pants: 0x1c2f55, vest: 0xffe14a, hat: { kind: 'visor', color: 0x1c2f55 }, badge: true, belt: true, boots: 0x111111, hold: { kind: 'radio', color: 0x222222 }, hair: 0x2a1d14 }, visit: ['patrol'], dwell: [20, 50] },
  secguard: { title: 'Security guard', costume: { shirt: 0x2b3340, pants: 0x1c2230, hat: { kind: 'cap', color: 0x1c2230 }, badge: true, belt: true, boots: 0x111111, hold: { kind: 'radio', color: 0x222222 }, hair: 0x2a2a2a }, visit: ['office', 'patrol'], dwell: [30, 70] },
  windowcleaner: { title: 'Window cleaner', costume: { shirt: 0x6fa0c8, pants: 0x3a3f4a, vest: 0xff7a1a, scarf: 0xe8e8e8, hat: { kind: 'hard', color: 0xffffff }, boots: 0x2a2a2a, hold: { kind: 'bucket', color: 0x2e6da4 }, hair: 0x3a2a1c }, visit: ['office', 'patrol'], dwell: [30, 70] },
  lineman: { title: 'Power lineman', costume: { shirt: 0x3a5a78, pants: 0x3d3a36, vest: 0xffc400, hat: { kind: 'hard', color: 0xff7a1a }, boots: 0x2b2420, hold: { kind: 'toolbox', color: 0xc42a1a }, hair: 0x2b1d14 }, visit: ['patrol', 'office'], dwell: [20, 50] },
  student: { title: 'Student', costume: { shirt: 0x9a5a8a, pants: 0x3a5a8a, hat: { kind: 'beanie', color: 0x2f6f9f }, pack: 0x3a3f4a, boots: 0xe8e8e8, hair: 0x4a2a1c }, visit: ['bench', 'cafe', 'plaza'], speed: [1.2, 1.7], dwell: [20, 60] },
  jogger: { title: 'Jogger', costume: { shirt: 0xe0584a, pants: 0x2a2f3a, hat: { kind: 'visor', color: 0xe8e8e8 }, boots: 0xf2f2ee, hold: { kind: 'cup', color: 0x62d9ff }, hair: 0x2a1d14 }, visit: ['plaza', 'patrol'], speed: [2.0, 2.6], dwell: [3, 8] },
  cityguide: { title: 'City guide', costume: { shirt: 0xd9bf68, pants: 0x4a4636, hat: { kind: 'safari', color: 0xa38a58 }, vest: 0x2f7a4a, boots: 0x3a2f20, hold: { kind: 'flowers', color: 0xe8517a }, hair: 0x5a3b22 }, visit: ['plaza', 'bench'], dwell: [20, 50] },
  foodvendor: { title: 'Street food vendor', costume: { shirt: W, pants: 0x3a3f4a, apron: 0xc42a1a, hat: { kind: 'chef', color: W }, boots: 0x2a2a2a, hold: { kind: 'baguette', color: 0xc8924a }, hair: 0x3a2a1c }, visit: ['bench', 'plaza'], dwell: [30, 80] },
};
Object.assign(JOBS, CITY_JOBS);
/** who works where in City 1: [job, node tag they start at, how many] (16 people: one of each job) */
export const CITY_CREW = [
  ['banker', 'office', 1], ['lawyer', 'office', 1], ['architect', 'office', 1], ['secguard', 'office', 1], ['windowcleaner', 'office', 1],
  ['journalist', 'plaza', 1], ['jogger', 'plaza', 1], ['cityguide', 'plaza', 1], ['citybarista', 'cafe', 1], ['student', 'bench', 1], ['newsvendor', 'bench', 1], ['foodvendor', 'bench', 1],
  ['courier', 'patrol', 1], ['streetsweeper', 'patrol', 1], ['warden', 'patrol', 1], ['lineman', 'patrol', 1],
];
export const CITY_CREW_SIZE = CITY_CREW.reduce((n, c) => n + c[2], 0);
export const CITY_NAMES = ['Anil', 'Bhavna', 'Chetan', 'Deepa', 'Esha', 'Farhan', 'Gauri', 'Harsh', 'Indira', 'Jatin', 'Kavya', 'Lakshman', 'Manisha', 'Nikhil', 'Ojas', 'Pooja', 'Qadir', 'Rhea', 'Sanjay', 'Tanvi', 'Uday', 'Vidya', 'Waseem', 'Xena', 'Yash', 'Zoya', 'Aditi', 'Bharat', 'Charu', 'Dhruv', 'Eshaan', 'Fatima'];

/** casino roles (casinoPoses.js CASINO_ROLES names the animation and hand props of each); extra keys: female skirt buttons nametag sequin headphones updo earpiece jewel, hats top and feathers */
const GOLD = 0xd4af37, BLK = 0x14141a;
export const CASINO_COSTUMES = {
  dealer: { shirt: W, pants: BLK, vest: 0x15151a, bowtie: 0x111111, boots: 0x0f0f0f, hat: { kind: 'visor', color: 0x1f7a3a }, hair: 0x2a1d14 },
  croupier: { shirt: W, pants: BLK, vest: 0x5a1020, bowtie: 0xc42a1a, boots: 0x0f0f0f, hair: 0x3a2a1c },
  cocktailWaitress: { female: true, shirt: 0x1a1a20, pants: 0x3a2a2e, skirt: 0x1a1a20, apron: W, boots: 0x14141a, hair: 0x5a2a1c },
  showgirl: { female: true, shirt: 0xc2185b, pants: 0x4a2a34, skirt: 0xd4a017, sequin: 0xffe27a, boots: 0xd4af37, hat: { kind: 'feathers', colors: [0xe8517a, 0xf2c230, 0x2fb5a8, 0xf2c230, 0xe8517a] }, jewel: GOLD, hair: 0x2a1d14 },
  bartender: { shirt: W, pants: 0x1c1c22, vest: 0x2a2a30, apron: 0x2a1d14, bowtie: 0x8c1d1d, boots: 0x111111, hair: 0x2a1d14 },
  valet: { shirt: 0x8c1d1d, pants: 0x1b1b22, jacket: 0x8c1d1d, buttons: GOLD, boots: 0x111111, hat: { kind: 'pillbox', color: 0x8c1d1d }, hair: 0x2b1d14 },
  securityGuard: { shirt: W, pants: 0x0e0e12, jacket: 0x0e0e12, tie: 0x111111, belt: true, earpiece: true, glasses: true, boots: 0x0a0a0a, hair: 0x1a1a1a },
  doorman: { shirt: W, pants: 0x1b1b22, jacket: 0x2a2f45, long: true, buttons: GOLD, scarf: 0xb02a2a, boots: 0x0f0f0f, hat: { kind: 'top', color: 0x14141a }, hair: 0x3a2a1c },
  cashier: { shirt: 0xdde3e8, pants: 0x2a2f3a, jacket: 0x7a1f2b, nametag: true, boots: 0x14141a, hair: 0x3a2a1c },
  highRoller: { female: true, shirt: 0x3a0f5a, pants: 0x3a0f5a, jacket: 0x3a0f5a, long: true, jewel: 0xffd23a, updo: true, boots: GOLD, hair: 0xe8d8a8 },
  gamblerMan1: { shirt: 0xe8ecef, pants: 0x3a3f4a, jacket: 0x4a5a7a, tie: 0xc42a1a, boots: 0x222222, hair: 0x2a1d14 },
  gamblerMan2: { shirt: 0x7a2f4a, pants: 0x1b1b22, jacket: 0x1b1b22, boots: 0x111111, glasses: true, hair: 0x8a8a8e },
  gamblerWoman1: { female: true, shirt: 0xc42a5a, pants: 0x3a1a2a, skirt: 0xc42a5a, boots: 0x2a1a1a, hair: 0x7a3a1c },
  gamblerWoman2: { female: true, shirt: 0x2f7a8a, pants: 0x2a3a4a, skirt: 0x1f5a6a, jewel: 0xe8e8f0, boots: 0x1a1a22, hair: 0x14141a },
  dj: { shirt: 0x14141a, pants: 0x2a2f3a, jacket: 0x2a2f3a, headphones: 0xe8517a, hat: { kind: 'cap', color: 0x14141a }, boots: 0xe8e8e8, hair: 0x2a1d14 },
  crooner: { shirt: W, pants: BLK, jacket: BLK, bowtie: 0x111111, buttons: 0x222228, boots: 0x0a0a0a, hair: 0x14141a },
};

export const JOB_COSTUMES = Object.fromEntries(Object.entries(JOBS).map(([k, j]) => [k, j.costume]));
export const JOB_ROLES = Object.fromEntries(Object.entries(JOBS).map(([k, j]) => [k, { visit: j.visit, rides: [], pRide: 0, speed: j.speed ?? [1.0, 1.4], dwell: j.dwell ?? [15, 40] }]));

/** who works where: [job, node tag where they start, how many] (City 2: 42 people; the roadside: 10) */
export const CREW = [
  ['receptionist', 'reception', 1], ['bellhop', 'hotel_door', 1], ['housekeeper', 'hotel_door', 1],
  ['chef', 'kitchen', 2], ['waiter', 'terrace', 2], ['barista', 'cafe2', 1], ['baker', 'bakery', 1], ['butcher', 'butcher', 1],
  ['shopkeeper', 'counter', 1], ['florist', 'florist', 1], ['pharmacist', 'pharmacy', 1], ['teller', 'bank', 1], ['clerk', 'office2', 1],
  ['doctor', 'clinic', 1], ['nurse', 'clinic', 1], ['firefighter', 'firehouse', 1], ['sheriff', 'station', 1], ['guard', 'mall', 1],
  ['mailman', 'post', 1], ['sweeper', 'plaza2', 1], ['builder', 'works', 1], ['mechanic', 'garage', 1], ['tourist', 'plaza2', 1],
  ['innkeeper', 'rs_hotel', 1], ['roadcook', 'rs_diner', 1], ['waitress', 'rs_diner', 1], ['attendant', 'rs_pump', 1], ['storeclerk', 'rs_shop', 1],
  ['trucker', 'rs_pump', 1], ['roadcrew', 'rs_road', 1], ['trooper', 'rs_road', 1], ['vendor', 'rs_shop', 1],
];
export const CREW_SIZE = CREW.reduce((n, c) => n + c[2], 0);

export const NAMES = ['Aarav', 'Maya', 'Liam', 'Sofia', 'Noah', 'Priya', 'Mateo', 'Zara', 'Ethan', 'Leila', 'Omar', 'Chloe', 'Ravi', 'Ines', 'Kofi', 'Hana', 'Diego', 'Anika', 'Felix', 'Nadia', 'Tomas', 'Isha', 'Jonas', 'Amara', 'Yusuf', 'Elena', 'Kenji', 'Rosa', 'Arjun', 'Greta', 'Samir', 'Lucia', 'Dev', 'Mina', 'Hugo', 'Tara', 'Ivan', 'Nora', 'Karan', 'Alma', 'Bruno', 'Selin', 'Rohan', 'Ada', 'Jamal', 'Vera', 'Pablo', 'Asha', 'Theo', 'Lina', 'Marco', 'Iris'];
