/** Pure logic of the one message tray: at most MAX notices, identical ones merged (timer extended), oldest dropped first. */
export const MAX_NOTICES = 3;

/** Add a notice to the list. A notice with the same text and kind is not repeated: it moves to the newest slot and its `bump` grows (the timer restarts). */
export function addNotice(list = [], n, max = MAX_NOTICES) {
  list ??= [];
  const same = list.find((q) => q.text === n.text && q.kind === n.kind);
  let out;
  if (same) out = [...list.filter((q) => q !== same), { ...same, next: n.next ?? same.next, bump: (same.bump ?? 0) + 1 }];
  else out = [...list, { ...n, bump: 0 }];
  return out.length > max ? out.slice(out.length - max) : out;
}

/** The id kept by addNotice for a message (the existing one when it was merged). */
export function noticeId(list, text, kind, fallback) {
  const same = (list ?? []).find((q) => q.text === text && q.kind === kind);
  return same ? same.id : fallback;
}

/** Cash line: 'cash $X' or 'cash $X - owed $Y' when invoices are unpaid. */
export function cashLine(wallet, bills) {
  if (wallet == null) return null;
  const m = (v) => `$${Math.round(v).toLocaleString('en-US')}`;
  const owed = (bills ?? []).reduce((t, b) => t + (b.amount || 0), 0);
  return owed > 0 ? `cash ${m(wallet)} - owed ${m(owed)}` : `cash ${m(wallet)}`;
}
