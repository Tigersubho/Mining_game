// The bar: drinks are bought with chips (api.purse: the casino's one money, in the visit ledger; cash becomes chips at the cashier).
// Drinking is animation only: no meter, no effects.
export const DRINKS = [
  { id: 'beer', name: 'Draught beer', price: 15, prop: 'mug' },
  { id: 'lager', name: 'Lager', price: 15, prop: 'mug' },
  { id: 'whisky', name: 'Whisky', price: 40, prop: 'glass' },
  { id: 'vodka', name: 'Vodka', price: 30, prop: 'glass' },
  { id: 'rum', name: 'Dark rum', price: 30, prop: 'glass' },
  { id: 'gintonic', name: 'Gin and tonic', price: 35, prop: 'glass' },
  { id: 'margarita', name: 'Margarita', price: 45, prop: 'cocktail' },
  { id: 'martini', name: 'Martini', price: 50, prop: 'cocktail' },
  { id: 'mojito', name: 'Mojito', price: 45, prop: 'cocktail' },
  { id: 'champagne', name: 'Champagne', price: 80, prop: 'cocktail' },
  { id: 'mocktail', name: 'Mocktail', price: 25, prop: 'cocktail' },
  { id: 'coffee', name: 'Coffee', price: 10, prop: 'mug' },
  { id: 'water', name: 'Water', price: 5, prop: 'glass' },
];
export const SIPS = 4, SIP_S = 4, DELIVERY_MAX = 40;
const HELLO = ['What can I get you?', 'Evening. Name your poison, or a water.', 'Fresh ice, clean glasses. What will it be?'];

export function createBar({ purse, player, npcs = null, publish = () => {} }) {
  let order = null, drink = null, line = HELLO[0], n = 0, key = '';
  const view = () => ({
    line, ordered: order ? order.drink.name : null,
    holding: drink ? { name: drink.d.name, sips: Math.ceil(drink.left / SIP_S) } : null,
  });
  const emit = () => { const v = view(), k = JSON.stringify(v); if (k !== key) { key = k; publish(v); } };
  const stop = (text) => { if (!drink) return; drink = null; player.char.drink(false); line = text; };
  const serve = (d) => { drink = { d, left: SIPS * SIP_S }; player.char.drink(true, d.prop); line = `Your ${d.name.toLowerCase()}. Enjoy.`; };

  const api = {
    view,
    greet() { if (!order && !drink) line = HELLO[n++ % HELLO.length]; emit(); },
    /** false if refused (unknown drink, an order on its way, or not enough chips) */
    buy(id) {
      const d = DRINKS.find((q) => q.id === id);
      if (!d || order) return false;
      if (!purse.bet(d.price)) { line = 'Not enough chips. The cashier is across the hall.'; emit(); return false; }
      stop('');
      const seat = player.seat;
      // seated at a table or booth: a waitress carries it over; at a bar stool or standing, the bartender hands it across
      // approach from behind a table chair, from the front of a booth sofa (its back is the wall)
      if (seat && seat.game !== 'bar' && npcs?.sendWaitress(player.pos, seat.game === 'booth' ? seat.h : seat.h + Math.PI)) {
        order = { drink: d, t: 0 }; line = `One ${d.name.toLowerCase()}. A waitress will bring it to your seat.`;
      } else serve(d);
      emit(); return true;
    },
    update(dt) {
      if (order) {
        order.t += dt;
        if (npcs.waitressArrived() || order.t > DELIVERY_MAX) { const d = order.drink; order = null; npcs.releaseWaitress(); serve(d); }
      }
      if (drink) {
        if (Math.hypot(player.vx ?? 0, player.vz ?? 0) > 0.3 || player.car || player.drone || player.swimming) stop('You put the drink down.');
        else if ((drink.left -= dt) <= 0) stop('Glass empty. Another?');
      }
      emit();
    },
  };
  return api;
}
