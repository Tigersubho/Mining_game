/**
 * Short conversations with the people of Guwahati and the road to it. Pure data + a tiny state machine (no rendering).
 * Every job has its own greeting, three things you can ask about (each with its own answer) and a goodbye; the person's name, their mood and
 * the order of the questions differ from person to person, so no two conversations read the same.
 * A conversation is 3-4 turns back and forth: they greet you, you ask, they answer, you ask again, they answer, ... they say goodbye.
 */
const T = {
  receptionist: ['Welcome to the Grand Hotel. I am {n} on the front desk. How can I help?', [
    ['Do you have a room tonight?', 'We do: a quiet one on the fourth floor with a view of the plaza.'],
    ['What is there to do in Guwahati?', 'Walk the plaza, try the bakery, and ask the sheriff about the old highway.'],
    ['Is breakfast included?', 'From six to ten, in the garden by the pool. The bakery bread is the best part.']], 'Enjoy your stay.'],
  bellhop: ['Good day! {n}, bellhop. Shall I take your bags?', [
    ['Are the guests mostly travellers?', 'Mostly drivers from the highway, and the odd tourist with far too many suitcases.'],
    ['Heavy bags, huh?', 'Not as heavy as the last tourist. He brought three trunks and a kayak.'],
    ['Any tips for a visitor?', 'Always tip the bellhop. That is the first rule of Guwahati.']], 'Mind the step on your way out.'],
  housekeeper: ['Oh, hello. {n}. Careful, the floor is wet by the door.', [
    ['Busy day?', 'Forty rooms and one mop. Ask me again at lunch.'],
    ['How do you keep it so clean?', 'Vinegar, patience and a very large bucket.'],
    ['Do guests leave surprises?', 'Once I found a whole cheese in a wardrobe. Still wondering.']], 'Back to the rooms, then.'],
  chef: ['Welcome! I am chef {n}. Smell that? That is dinner.', [
    ['What is the best dish?', 'The slow-cooked lentils with fresh bread. No arguments.'],
    ['Where do you get ingredients?', 'The farms along the ring road. The butcher in the market does the rest.'],
    ['Is the kitchen always this hot?', 'Hot is how you know it is working.']], 'Come back hungry.'],
  waiter: ['Good evening. {n}, at your service. Table for one?', [
    ['What do you recommend?', 'Chef\'s lentils, and then the tea. People forget the tea.'],
    ['Is it always this busy?', 'On highway days we run out of chairs.'],
    ['Any famous guests?', 'A trucker once tipped in sweets. We accepted.']], 'Thank you. Do come again.'],
  barista: ['Hi there, {n}. One coffee coming up, or just browsing?', [
    ['What is your best coffee?', 'The dark roast from the highlands, a little sweet, a little smoky.'],
    ['Do you get regulars?', 'The office crowd at eight, the sheriff at ten, the tourists whenever.'],
    ['How long have you worked here?', 'Three years. I still burn the milk sometimes. Do not tell anyone.']], 'Have a lovely day.'],
  baker: ['Fresh bread! I am {n}, up since three this morning.', [
    ['What is baking now?', 'Crusty loaves, sweet buns and, if you are lucky, a little honey cake.'],
    ['Why so early?', 'Dough does not wait, and neither does the hotel breakfast.'],
    ['Can I try a bun?', 'Of course. First one is always free. Second one is not.']], 'Eat it while it is warm!'],
  butcher: ['Afternoon. {n}, the butcher. Looking for something special?', [
    ['Is the meat local?', 'Raised on the farms on the ring road. Never travels further than the truck.'],
    ['What sells best?', 'Sausages. Always sausages.'],
    ['Do you cook too?', 'Only on Sundays, and only for people who do not complain.']], 'Mind the sharp stuff on your way out.'],
  shopkeeper: ['Welcome in. {n}. Take your time, look around.', [
    ['What do you sell?', 'A bit of everything: rope, boots, tea, batteries, postcards.'],
    ['Is business good?', 'Highway traffic helps. A new bridge would help more.'],
    ['Anything for a surveyor?', 'Spare batteries. Always buy spare batteries.']], 'Thanks for stopping by.'],
  florist: ['Hello! I am {n}. Flowers for someone special?', [
    ['What is in season?', 'Marigolds and roses. The marigolds last, the roses sulk.'],
    ['Who buys flowers here?', 'Everyone, honestly. Weddings, apologies, the occasional mayor.'],
    ['Do you grow them yourself?', 'On the farm by the ring road. My hands smell of soil all year.']], 'Take a marigold, on the house.'],
  pharmacist: ['Good day. {n}, pharmacist. Are you feeling alright?', [
    ['Do you get many customers?', 'Hikers with blisters, drivers with headaches, children with questions.'],
    ['Any advice for travellers?', 'Water, sunscreen, and proper boots. In that order.'],
    ['Is it quiet at night?', 'Quiet, apart from the hospital siren once in a while.']], 'Look after yourself.'],
  teller: ['Good morning, {n} at the City Bank. Deposit or withdrawal?', [
    ['Is the bank busy?', 'Mining payroll days, yes. Otherwise it is very peaceful.'],
    ['Is it safe here?', 'Safest vault in the valley. And the guard is my cousin.'],
    ['Can I open an account?', 'With a name, an address and a good story. Mostly the story.']], 'Thank you for banking with us.'],
  clerk: ['Oh! Sorry, in a bit of a rush. {n}, Haven Tower, fourth floor.', [
    ['What does your office do?', 'Contracts, paperwork and a great deal of coffee.'],
    ['Do you like the city?', 'I like the lunch break. The rest is spreadsheets.'],
    ['Any good places to eat?', 'The restaurant on the plaza corner. Order whatever the chef shouts about.']], 'Right, back to the paperwork.'],
  doctor: ['Hello. I am Dr {n}. Nothing serious, I hope?', [
    ['Is the hospital busy?', 'Mostly sprains and sunburn. Occasionally a surprise.'],
    ['How do you stay calm?', 'Tea, routine and a very patient nurse.'],
    ['Any health tips?', 'Drink water, walk daily, and do not argue with the fire crew.']], 'Take care of yourself.'],
  nurse: ['Hi, I am nurse {n}. Looking for the clinic?', [
    ['Do you work nights?', 'Every other week. The corridors are very quiet at three in the morning.'],
    ['What is the hardest part?', 'Telling people to rest when they will not.'],
    ['Do you like Guwahati?', 'It is small, friendly and everyone waves at the ambulance.']], 'Mind the wet floor.'],
  firefighter: ['Afternoon! {n}, fire crew. Do not touch the truck, please.', [
    ['Do you get many fires?', 'Mostly kitchen smoke and the odd chimney. We are bored, which is good.'],
    ['What is the truck like?', 'Loud, heavy and prettier than it looks.'],
    ['Can I visit the station?', 'Any time. We always have tea, and the kettle is always hot.']], 'Stay safe out there.'],
  sheriff: ['Evening. Sheriff {n}. Anything I can help with?', [
    ['Is Guwahati safe?', 'Mostly petty stuff: a stray dog, a loud rooster, and a lost tourist.'],
    ['Any trouble on the highway?', 'Wildlife, mostly. And truckers who think speed limits are suggestions.'],
    ['Where should a visitor go?', 'The plaza at dusk. Lamps on, fountain running. Best view in town.']], 'Keep out of trouble.'],
  guard: ['Good day. {n}, security. All fine here, as you can see.', [
    ['What are you guarding?', 'Mostly the doors and a very expensive potted palm.'],
    ['Is it a quiet job?', 'Quiet is the whole point.'],
    ['Seen anything odd?', 'A dog that opens doors. Do not tell the manager.']], 'Move along safely.'],
  mailman: ['Morning! {n}, post. Anything for you? No? Sorry.', [
    ['How big is your round?', 'Every street in Guwahati twice a day, plus the highway on Fridays.'],
    ['Any funny letters?', 'A letter once addressed to "the nicest person in town". It came to me.'],
    ['Do dogs chase you?', 'The white one does. We have an arrangement, I give it biscuits.']], 'Post waits for no one!'],
  sweeper: ['Hello there. I am {n}. Mind the broom.', [
    ['Do you clean all the streets?', 'The plaza and the main roads. The highway has its own crew.'],
    ['What do people drop?', 'Wrappers, mostly. Sometimes a coin. I keep those for luck.'],
    ['Do you like the work?', 'Early mornings, no traffic, birds singing. Not bad at all.']], 'Cleaner than yesterday, I hope.'],
  builder: ['Careful, hard hats on! {n}, road works.', [
    ['What are you building?', 'Widening the west road. Lots of gravel, lots of patience.'],
    ['Is it hard work?', 'It builds character, and unfortunately blisters.'],
    ['When will it finish?', 'When the weather stops teasing us. Soon, maybe.']], 'Watch the machines.'],
  mechanic: ['Hey. {n}. Do not lean on the car, still has oil on it.', [
    ['What do you fix?', 'Cars, bikes, tuk-tuks, and one very stubborn generator.'],
    ['Is that engine OK?', 'It runs better than it sounds. Like most things in Guwahati.'],
    ['Can you fix a flat?', 'In ten minutes, with a good story included.']], 'Drive safe.'],
  tourist: ['Hi! I am {n}. This town is lovely, is it not?', [
    ['How did you get here?', 'By the long highway. Beautiful views, shocking potholes.'],
    ['What is your favourite spot?', 'The plaza fountain. I have fifty photos of it already.'],
    ['Any tips?', 'Try the bakery before it sells out. Trust me on this.']], 'Enjoy your trip!'],
  innkeeper: ['Welcome to the lodge. {n}. Are you after a room?', [
    ['Is there space tonight?', 'Plenty. The truckers mostly pass through before dark.'],
    ['Who stays here?', 'Drivers, honeymooners and one man who has been here since March.'],
    ['Is it far to Guwahati?', 'A short drive. You will see the arch from the last hill.']], 'Sleep well if you stay.'],
  roadcook: ['Order up when you are ready! {n}, cook.', [
    ['What is cooking?', 'Eggs, sausages, chips and a stew that has been going since morning.'],
    ['Who eats here?', 'Truckers, mostly. Big appetites, small tips.'],
    ['Is it open all night?', 'We never close. The kettle never cools.']], 'Eat well, drive safe.'],
  waitress: ['Hello, hon. {n}. Sit anywhere you like.', [
    ['What is good today?', 'Pancakes, always pancakes. And the pie, if there is any.'],
    ['Are you busy?', 'Rush at six, quiet at three. Right now is the in-between.'],
    ['Do you know the area?', 'Every road in the valley. Truckers talk, I listen.']], 'Come back soon.'],
  attendant: ['Fill it up? I am {n}. Cash or card? We only take cash.', [
    ['How much for fuel?', 'A fair price. Better than the next stop, anyway.'],
    ['Many customers?', 'Trucks, bikes, tuk-tuks and the odd lost cow.'],
    ['Is Guwahati far?', 'Straight on and you cannot miss it. Look for the big arch.']], 'Safe driving.'],
  storeclerk: ['Welcome! {n}. We have everything but a decent coffee machine.', [
    ['What do you stock?', 'Snacks, maps, batteries and local honey.'],
    ['Do many people stop?', 'Everyone who needs a break and a bag of crisps.'],
    ['Can I get a map?', 'Right there. The map is better than my directions.']], 'Thank you, come again.'],
  trucker: ['Mornin\'. {n}. Just taking a break, long haul today.', [
    ['Where are you headed?', 'City to Guwahati and back. Five loads a week.'],
    ['How is the road?', 'Smooth since they levelled it. Used to rattle my teeth.'],
    ['Any advice?', 'Watch out for dogs at dusk. And never skip the diner pie.']], 'Roll on, then.'],
  roadcrew: ['Evening. {n}, highway crew. Keep to the side, please.', [
    ['What do you do?', 'Mend the shoulders, mark the lines and fill the occasional hole.'],
    ['Is the highway busy?', 'Cars and trucks all day, but no one in a hurry.'],
    ['Long shift?', 'Dawn to dusk. The view is worth it.']], 'Drive carefully.'],
  trooper: ['Afternoon. Highway patrol, {n}. All well?', [
    ['Any trouble on the road?', 'Not today. A stray cow, a flat tyre and a lost map.'],
    ['What is the speed limit?', 'Sensible. Everyone knows what sensible is. Mostly.'],
    ['Where am I headed?', 'Straight on to Guwahati. You cannot miss it.']], 'Safe travels.'],
  vendor: ['Souvenirs! {n}, best prices on the road.', [
    ['What do you sell?', 'Hats, postcards, carved dogs and little bottles of honey.'],
    ['Is it good business?', 'On a busy weekend I sell out by noon.'],
    ['Any recommendation?', 'The carved dog. Everyone who buys one comes back for a cat.']], 'Thank you, friend.'],
};

/** the people of City 1 */
Object.assign(T, {
  banker: ["Good morning. {n}, City Bank. Are you here about a loan?", [
    ["How is the mining business?", "Steady. ATS Mining pays its bills; surveys are the risky part."],
    ["Is the bank busy?", "Payroll days, yes. The rest of the week it is very civilised."],
    ["Any advice for a newcomer?", "Pay your bills on time and keep your tax receipts. In that order."]], "Mind the revolving door."],
  lawyer: ["{n}, counsel. If it is a contract, read it twice first.", [
    ["Do you work with the mining companies?", "Mostly the paperwork around surveys and excavation orders."],
    ["What is the most common mistake?", "Signing before reading, and filing tax after the police arrive."],
    ["Are you always this busy?", "Only on weekdays, and weekends, and holidays."]], "Good day to you."],
  architect: ["Hello! {n}, architect. Mind the plans: they are drying.", [
    ["What are you building?", "More of this city, as the pit keeps paying for it."],
    ["Which building is your favourite?", "The HQ tower. Three tiers and a very serious wind problem."],
    ["Where will the next district go?", "Outwards, along the railway towards the jungle halt."]], "Hard hats on, please."],
  journalist: ["{n}, City Herald. Anything newsworthy? Even a little?", [
    ["What is the big story?", "The railway: City 1 to Guwahati, past a village and under two mountains."],
    ["Any gossip?", "A surveyor found nothing under a whole square kilometre and sent a bill anyway."],
    ["Can I be in the paper?", "Dig up something big and I will put you on the front page."]], "Remember the name: {n}."],
  courier: ["Parcel! Oh, not for you. {n}, express courier. Hold on, I am late.", [
    ["Where are you rushing?", "Every office on this street before the lunch bell."],
    ["Do you deliver to Guwahati?", "By train now. The old highway used to eat my whole morning."],
    ["Any tips for getting around?", "Walk the avenue, take the taxis, avoid the boulevard at noon."]], "Gotta run!"],
  newsvendor: ["Paper? {n}, fresh print, fresh gossip.", [
    ["What is in today's paper?", "Tax warnings, a new train timetable and a missing hard hat."],
    ["How much is it?", "Pocket change, and I do not charge for the weather."],
    ["Who reads the most?", "The lawyers. They read everything, even the small print on my stand."]], "Come back tomorrow for more."],
  citybarista: ["Hi there, {n}. One flat white, or are you just browsing the menu?", [
    ["What is the best seller?", "The mining roast: strong, black and slightly gritty."],
    ["Who comes in?", "Surveyors at seven, accountants at nine, sleepy engineers all day."],
    ["Do you ever get a break?", "Between the first and second rush. About four minutes."]], "Enjoy it hot."],
  streetsweeper: ["Morning. {n}. Watch the floor, I have just done it.", [
    ["Is it a big job?", "Every avenue and every plaza, twice, and the leaves never listen."],
    ["What do people drop?", "Receipts. Mostly receipts. Ask the tax office."],
    ["Do you like the work?", "It is quiet, and the city looks better when I have finished."]], "Thank you for keeping it tidy."],
  warden: ["Excuse me, {n}, traffic warden. Please use the crossing.", [
    ["Is traffic bad?", "The taxis behave. The tuk-tuks and the bikes are the real test."],
    ["What is the speed limit?", "Whatever you can safely manage. Do not test me."],
    ["Do the police help you?", "They have two patrol cars on the grid. We wave at each other."]], "Cross with care."],
  secguard: ["{n}, building security. Everything is fine, as you can see.", [
    ["What are you guarding?", "Lobbies, lifts and a lot of tall glass."],
    ["Any trouble here?", "A pigeon, a stuck door and a man who lost his tax receipt."],
    ["Is it a boring job?", "Boring is the aim. It means nothing happened."]], "Move along safely."],
  windowcleaner: ["Careful, wet glass! {n}. Do not stand under the bucket.", [
    ["How high do you go?", "As high as my boss allows, which is lower than I would like."],
    ["Which building is hardest?", "The HQ tower. Three tiers of windows and a lot of wind."],
    ["Any good views?", "The whole city and the railway line, on a clear day."]], "Mind the drips."],
  lineman: ["{n}, power crew. Do not touch the cables. Or the box. Or me.", [
    ["What are you fixing?", "A flickering street lamp. Again."],
    ["Does the city have power cuts?", "Only when somebody digs where they should not."],
    ["Is it dangerous?", "Only if you stop paying attention. So never stop."]], "Stay clear of the cables."],
  student: ["Hi! {n}. Sorry, I am late for the geology lecture.", [
    ["What do you study?", "Geophysics. Magnetometers, resistivity, why the mineral map keeps shifting."],
    ["Is mining a good career?", "If you can survey, excavate and keep the tax office happy."],
    ["Where do students hang out?", "The cafes. Anywhere with sockets for laptops."]], "See you in class!"],
  jogger: ["{n}. Sorry, I cannot stop: my heart rate will drop.", [
    ["Where do you run?", "Round the plaza, then down the avenue and back."],
    ["How far is that?", "Far enough that the baker knows my face."],
    ["Do you run at night?", "Never. The patrol cars are very strict about that."]], "Keep moving!"],
  cityguide: ["Welcome to City 1! {n}, official guide. Camera ready?", [
    ["What should I see?", "The hub plaza, the HQ tower, AORVIS, ATS Mining and the tax office, in that order."],
    ["Is there a train?", "Yes! From the station just outside the city, to the jungle village and on to Guwahati."],
    ["Where can I eat?", "Anywhere with a queue. Follow the lawyers."]], "Enjoy your visit!"],
  foodvendor: ["Hot food! {n}, best street stall in City 1.", [
    ["What is on the menu?", "Fresh bread, spiced rolls and a sauce I will never explain."],
    ["Who are the regulars?", "Miners on break, surveyors on deadline, and the mayor in disguise."],
    ["Is it expensive?", "Cheaper than a tax fine. Take two."]], "Eat while it is hot."],
});

const MOODS = ['Lovely day for it.', 'Bit of a busy morning, to be honest.', 'Quiet today, which suits me.', 'I have not had my tea yet.', 'Nothing like a breeze to wake you up.', 'Slept badly, but I am fine.'];
const BYES = ['See you around.', 'Come back any time.', 'Take care now.', 'Good luck out there.', 'Bye for now.'];

/** every conversation is built per person: their own greeting, a rotated order of questions, their own farewell */
export function conversation(job, name, index = 0) {
  const t = T[job]; if (!t) return null;
  const [greet, qa, bye] = t, k = index % qa.length, order = [...qa.slice(k), ...qa.slice(0, k)];
  return { greet: `${greet.replace('{n}', name)} ${MOODS[index % MOODS.length]}`, qa: order, bye: `${bye} ${BYES[(index + 2) % BYES.length]}` };
}
export const TALK_JOBS = Object.keys(T);

/**
 * The state machine. start(conv, who) -> state; choose(i) answers the i-th question on the list; the person replies; after the third answer
 * (or when you say goodbye) they say farewell and the next press closes it.
 * state: { who, job, name, line, choices: [{ id, text }], stage, asked: [] }
 */
export function openTalk(conv, who) {
  return { who, line: conv.greet, choices: conv.qa.map((q, i) => ({ id: i, text: q[0] })).concat([{ id: -1, text: 'Goodbye.' }]), stage: 0, asked: [], bye: conv.bye, qa: conv.qa, done: false };
}
export function choose(s, id) {
  if (s.done) return s;
  if (id === -1 || s.asked.length >= s.qa.length) return { ...s, line: s.bye, choices: [], done: true };
  if (s.asked.includes(id)) return s;
  const asked = [...s.asked, id], more = asked.length < s.qa.length;
  const choices = s.qa.map((q, i) => ({ id: i, text: q[0] })).filter((c) => !asked.includes(c.id)).concat([{ id: -1, text: 'Goodbye.' }]);
  return { ...s, line: s.qa[id][1], asked, stage: s.stage + 1, choices: more ? choices : [{ id: -1, text: 'Thank you. Goodbye.' }] };
}
