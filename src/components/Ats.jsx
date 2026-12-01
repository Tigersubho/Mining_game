'use client';
import { useEffect, useState } from 'react';
import { useGame, store } from '../ui/store';
import { engine } from '../ui/engine';
import { SENSORS, MODES } from '../engine/gameplay/aorvis/model';
import { REPORT } from '../engine/gameplay/ats/model';
import { PRICE_BASIS, CURRENCY } from '../engine/gameplay/ats/pricing';

const ats = () => engine.current?.ats;
const money = (v) => `$${Math.round(v).toLocaleString('en-US')}`;
const clock = (s) => `T+${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const dur = (s) => `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
const STATUS_COLOR = { [REPORT.SUBMITTED]: '#e6cc3d', [REPORT.ARCHIVED]: '#8fa3b3', [REPORT.SELECTED]: '#62d9ff', [REPORT.ORDER]: '#ff9a3c', [REPORT.IN_PROGRESS]: '#ff7a1a', [REPORT.DONE]: '#4fd36b' };
const Badge = ({ color, children }) => <span className="sh-badge" style={{ borderColor: color, color }}>{children}</span>;
const Row = ({ k, v }) => <div className="row"><span className="k">{k}</span><span className="v">{v}</span></div>;

/** CAT's desk: the reports on file, what is in each, and (only when RJD has referred you) the choice to excavate */
function CatPanel({ s }) {
  const c = s.cat; if (!c) return null;
  const A = ats(), d = c.detail, r = d?.report;
  return (
    <div className="ats-modal" role="dialog" aria-label="CAT, ATS Mining">
      <div className="ats-card">
        <header><div><small>ATS MINING · EXECUTIVE OFFICE</small><h2>CAT</h2></div><button className="btn" onClick={() => A?.closePanel()}>CLOSE</button></header>
        <p className="ats-line"><b>CAT</b>{c.line}</p>
        <div className="ats-cols">
          <section className="ats-list">
            <div className="lg-title">REPORTS ON FILE ({c.reports.length})</div>
            <div className="sh-list">
              {c.reports.map((q) => (
                <button key={q.id} className={`sh-li ${q.id === c.selectedId ? 'on' : ''}`} onClick={() => A?.selectReport(q.id)}>
                  <i style={{ background: STATUS_COLOR[q.status] }} /><b>{q.contractId}</b> {q.available}/{q.deposits} deposits<em>{q.referred ? 'RJD' : q.status === REPORT.DONE ? 'DONE' : ''}</em>
                </button>
              ))}
              {!c.reports.length && <p className="none">No reports yet. Finish an AORVIS survey and submit the findings to RJD.</p>}
            </div>
          </section>
          <section className="ats-detail">
            {r ? (
              <>
                <div className="lg-title">REPORT {r.id} <Badge color={STATUS_COLOR[r.status]}>{r.status}</Badge></div>
                <div className="stats">
                  <Row k="CONTRACT" v={r.contractId} />
                  <Row k="SURVEY LOCATION" v={r.location} />
                  <Row k="SENSOR" v={`${SENSORS[r.sensor]?.short ?? r.sensor} · ${MODES[r.mount]?.short ?? r.mount} · ${r.areaKm2} km²`} />
                  <Row k="FINDINGS" v={`${r.findings} anomalies`} />
                  <Row k="MINERAL DEPOSITS" v={`${r.available} available of ${r.deposits} identified`} />
                  <Row k="MINERALS" v={r.minerals.length ? r.minerals.join(' · ') : 'none identified'} />
                  <Row k="EXCAVATION" v={r.eligible ? 'eligible' : r.note || 'not eligible'} />
                  {d.estimateText && r.eligible && <Row k="ESTIMATED TIME" v={d.estimateText} />}
                </div>
                <div className="lg-title">DEPOSITS</div>
                <table className="ats-tab"><thead><tr><th>ID</th><th>MINERAL</th><th>E</th><th>N</th><th>DEPTH</th><th>STATE</th></tr></thead><tbody>
                  {d.deposits.map((x) => <tr key={x.id} className={x.state}><td>{x.id.split('-').slice(-1)[0]}</td><td>{x.name}</td><td>{x.x}</td><td>{x.n}</td><td>{x.depth != null ? `${(+x.depth).toFixed(1)} m` : ''}</td><td>{x.state}</td></tr>)}
                  {!d.deposits.length && <tr><td colSpan={6}>No mineral deposit lies under this report's findings.</td></tr>}
                </tbody></table>
                {engine.current?.aorvis?.hasContract?.(r.contractId) && <button className="btn" onClick={() => { A?.closePanel(); A?.viewReport(r.id); }}>OPEN THE FULL FINDINGS REPORT</button>}
              </>
            ) : <p className="none">Select a report.</p>}
          </section>
        </div>
        <footer>
          {c.canConfirm && <button className="btn primary" onClick={() => A?.confirm()}>CONFIRM EXCAVATION</button>}
          {c.mode === 'authorised' && <button className="btn" onClick={() => A?.decline()}>NOT NOW</button>}
          {c.canCancel && <button className="btn" onClick={() => A?.cancelOrder()}>CANCEL WORK ORDER {c.order?.id}</button>}
          {c.mode === 'review' && <span className="fine">REVIEW ONLY: excavation needs RJD's referral.</span>}
        </footer>
      </div>
    </div>
  );
}

/** the two documents: the work order and the invoices (branded, pending payment, nothing paid) */
function DocPanel({ s }) {
  const d = s.doc; if (!d) return null; const A = ats(), x = d.data;
  if (d.kind === 'workorder') {
    return (
      <div className="ats-modal" role="dialog" aria-label="Work order">
        <div className="ats-card doc">
          <header className="ats"><div><small>ATS MINING · MINERAL EXTRACTION &amp; EXCAVATION</small><h2>EXCAVATION WORK ORDER</h2></div><b>{x.id}</b></header>
          <div className="stats">
            <Row k="REPORT" v={x.reportId} /><Row k="AORVIS CONTRACT" v={x.contractId} /><Row k="SURVEY LOCATION" v={x.location} />
            <Row k="SURVEY BOUNDARY" v={`E ${x.boundary.x0.toFixed(0)} → ${x.boundary.x1.toFixed(0)}  ·  N ${(-x.boundary.z1).toFixed(0)} → ${(-x.boundary.z0).toFixed(0)} m  (${(x.boundary.m2 / 1e6).toFixed(3)} km²)`} />
            <Row k="ELIGIBLE DEPOSITS" v={x.depositCount} /><Row k="ESTIMATED DURATION" v={dur(x.estimateSec)} /><Row k="ISSUED" v={`game time ${clock(x.issuedAt)}`} /><Row k="STATUS" v={x.status} />
          </div>
          <div className="lg-title">DEPOSITS TO EXCAVATE</div>
          <table className="ats-tab"><thead><tr><th>ID</th><th>MINERAL / CLASS</th><th>E</th><th>N</th><th>DEPTH</th><th>ORE</th></tr></thead><tbody>
            {x.deposits.map((q) => <tr key={q.id} className={q.extracted ? 'extracted' : ''}><td>{q.id.split('-').slice(-1)[0]}</td><td>{q.name}{q.class ? ` · ${q.class}` : ''}</td><td>{Math.round(q.x)}</td><td>{Math.round(-q.z)}</td><td>{q.depth != null ? `${(+q.depth).toFixed(1)} m` : ''}</td><td>{q.extracted ? `${q.units} (taken)` : q.unavailable ? 'unavailable' : q.qty}</td></tr>)}
          </tbody></table>
          <footer><button className="btn primary" onClick={() => A?.closePanel()}>CLOSE</button></footer>
        </div>
      </div>
    );
  }
  const av = x.kind === 'AORVIS';
  return (
    <div className="ats-modal" role="dialog" aria-label="Invoice">
      <div className={`ats-card doc ${av ? 'cyan' : ''}`}>
        <header className={av ? 'av' : 'ats'}><div><small>{av ? 'AORVIS · GEOPHYSICAL EXPLORATION & TECHNOLOGY' : 'ATS MINING · MINERAL EXTRACTION & EXCAVATION'}</small><h2>INVOICE</h2></div><b>{x.id}</b></header>
        <div className="stats">
          <Row k="INVOICE ID" v={x.id} /><Row k="WORK ORDER" v={x.woId} /><Row k="REPORT" v={x.reportId} /><Row k="AORVIS CONTRACT" v={x.contractId} />
          <Row k={av ? 'SURVEY LOCATION' : 'EXCAVATION LOCATION'} v={x.location} />
          {av ? <><Row k="SENSOR" v={`${SENSORS[x.sensor]?.name ?? x.sensor} · ${MODES[x.mount]?.label ?? x.mount}`} /><Row k="SERVICE" v={`Geophysical survey of ${x.areaKm2} km² and the findings report`} /></>
            : <><Row k="DEPOSITS EXCAVATED" v={x.deposits} /><Row k="SERVICE" v="Excavation of the mineral deposits named in the work order" /></>}
        </div>
        <table className="ats-tab"><tbody>{x.lines.map((l, i) => <tr key={i}><td>{l.text}</td><td className="r">{money(l.amount)}</td></tr>)}<tr className="total"><td>AMOUNT DUE ({x.currency ?? CURRENCY})</td><td className="r">{money(x.amount)}</td></tr></tbody></table>
        <div className="ats-pending"><b>{x.status}</b><span>No money has been paid or moved. Payment will be handled in a later update; this bill only records what is owed.</span></div>
        <footer><button className="btn primary" onClick={() => A?.closePanel()}>CLOSE</button></footer>
      </div>
    </div>
  );
}

/** the completion popup: what came out of the ground, and what it is worth on paper */
function ResultPanel({ s }) {
  const r = s.result; if (!r) return null; const A = ats();
  return (
    <div className="ats-modal" role="dialog" aria-label="Excavation complete">
      <div className="ats-card doc">
        <header className="ats"><div><small>ATS MINING · EXCAVATION RESULT</small><h2>EXCAVATION COMPLETED</h2></div><b>{r.woId}</b></header>
        <div className="stats"><Row k="WORK ORDER" v={r.woId} /><Row k="REPORT" v={r.reportId} /><Row k="SURVEY LOCATION" v={r.location} /><Row k="DEPOSITS EXCAVATED" v={r.deposits} /><Row k="STATUS" v="COMPLETED" /></div>
        <div className="lg-title">RECOVERED</div>
        <table className="ats-tab"><thead><tr><th>MINERAL</th><th>DEPOSITS</th><th>ORE</th><th>PRODUCT</th><th>UNIT PRICE</th><th>EST. VALUE</th></tr></thead><tbody>
          {r.rows.map((x) => <tr key={x.type}><td>{x.name}</td><td>{x.deposits}</td><td>{x.units}</td><td>{x.qty} {x.unit}<small>{x.product}</small></td><td>{money(x.unitPrice)} / {x.unit}</td><td className="r">{money(x.value)}</td></tr>)}
          <tr className="total"><td>TOTAL</td><td>{r.deposits}</td><td>{r.totalUnits}</td><td /><td /><td className="r">{money(r.totalValue)}</td></tr>
        </tbody></table>
        <div className="ats-pending"><b>{r.label}</b><span>{PRICE_BASIS} Price assumptions live in one configuration file.</span></div>
        <footer><button className="btn primary" onClick={() => A?.closePanel()}>CONTINUE: THE INVOICES FOLLOW</button></footer>
      </div>
    </div>
  );
}

/** the Accounts desk (ATS Mining's or AORVIS's): the bills of that company, paid from your cash */
function AccountsPanel({ s }) {
  const a = s.accounts; if (!a) return null; const A = ats(), av = a.office === 'AORVIS';
  return (
    <div className="ats-modal" role="dialog" aria-label="Accounts">
      <div className={`ats-card doc ${av ? 'cyan' : ''}`}>
        <header className={av ? 'av' : 'ats'}><div><small>{av ? 'AORVIS' : 'ATS MINING'} · ACCOUNTS DESK</small><h2>PAY YOUR BILLS</h2></div><b>CASH {money(a.wallet)}</b></header>
        <p className="ats-line"><b>{av ? 'NITISH' : 'ANITA'}</b>{a.line}</p>
        <table className="ats-tab"><thead><tr><th>INVOICE</th><th>FOR</th><th>AMOUNT</th><th>STATUS</th><th /></tr></thead><tbody>
          {a.invoices.map((i) => <tr key={i.id} className={i.status === 'PAID' ? 'extracted' : ''}><td>{i.id}</td><td>{i.woId} · {i.reportId}{i.capped ? <small>billed at the 25% cap (list price {money(i.rawAmount)})</small> : null}</td><td className="r">{money(i.amount)}</td><td>{i.status}</td><td className="r">{i.status !== 'PAID' && <button className="btn primary" disabled={a.wallet < i.amount} onClick={() => A?.payInvoice(i.id)}>PAY {money(i.amount)}</button>}</td></tr>)}
          {!a.invoices.length && <tr><td colSpan={5}>No invoices.</td></tr>}
        </tbody></table>
        {a.ledger.length > 0 && <><div className="lg-title">RECENT MOVEMENTS</div><table className="ats-tab"><tbody>{a.ledger.map((l, k) => <tr key={k}><td>{l.text}</td><td className="r" style={{ color: l.amount < 0 ? '#e5484d' : '#4fd36b' }}>{l.amount < 0 ? '-' : '+'}{money(Math.abs(l.amount))}</td></tr>)}</tbody></table></>}
        <footer><button className="btn primary" onClick={() => A?.closePanel()}>CLOSE</button></footer>
      </div>
    </div>
  );
}

/** the Income Tax Department counter: submit the tax report, then pay (2% of each project's earning, accumulating) */
function TaxPanel({ s }) {
  const t = s.taxp; if (!t) return null; const A = ats();
  return (
    <div className="ats-modal" role="dialog" aria-label="Income Tax Department">
      <div className="ats-card doc">
        <header className="ats"><div><small>GOVERNMENT · INCOME TAX DEPARTMENT</small><h2>INCOME TAX RETURN</h2></div><b>CASH {money(t.wallet)}</b></header>
        <p className="ats-line"><b>MR VERMA</b>{t.line}</p>
        <table className="ats-tab"><thead><tr><th>PROJECT / SOURCE</th><th>EARNING</th><th>TAX ({(t.rate * 100).toFixed(0)}%)</th><th>REPORT</th><th>STATUS</th></tr></thead><tbody>
          {t.records.map((r) => <tr key={r.id} className={r.paid ? 'extracted' : ''}><td>{r.woId}<small>{r.reportId}{r.kind === 'SHMS' ? ' · bridge monitoring payment' : ''}</small></td><td className="r">{money(r.earning)}</td><td className="r">{money(r.tax)}</td><td>{r.filed ? 'SUBMITTED' : 'NOT SUBMITTED'}</td><td>{r.paid ? 'PAID' : `DUE ${money(r.due)}`}</td></tr>)}
          {!t.records.length && <tr><td colSpan={5}>No taxable projects yet.</td></tr>}
          <tr className="total"><td>TOTAL DUE</td><td /><td className="r">{money(t.due)}</td><td /><td /></tr>
        </tbody></table>
        {t.warning && <div className="ats-pending"><b>POLICE DEADLINE: {String(Math.floor(t.warning.left / 60)).padStart(2, '0')}:{String(Math.floor(t.warning.left % 60)).padStart(2, '0')}</b><span>Pay before it runs out or you are held in the cell: the whole bill is taken and the gate opens 25 seconds later.</span></div>}
        <footer><button className="btn" disabled={!t.canFile} onClick={() => A?.fileTax()}>SUBMIT TAX REPORT</button><button className="btn primary" disabled={!t.canPay} onClick={() => A?.payTax()}>PAY TAX {money(t.due)}</button><button className="btn" onClick={() => A?.closePanel()}>CLOSE</button></footer>
      </div>
    </div>
  );
}

const stateColor = { ACTIVE: '#4fd36b', 'AWAITING EXECUTION': '#e6cc3d', 'REPORT READY': '#62d9ff', 'SENSORS INSTALLED': '#62d9ff', AGREED: '#ff9a3c', NEGOTIATING: '#ff7a1a' };
/** the rate box of a contract in negotiation */
function RateBox({ c, A }) {
  const [rate, setRate] = useState('150'); const n = c.negotiation;
  return (
    <div className="ats-pending"><b>{c.mayor.name} · {c.bridge}</b><span>{n.line}</span>
      {n.counter != null ? <div className="menu-row"><button className="btn primary" onClick={() => A?.mayors?.answerCounter(c.id, true)}>ACCEPT ${n.counter}</button><button className="btn" onClick={() => A?.mayors?.answerCounter(c.id, false)}>REFUSE</button></div>
        : <div className="menu-row"><input className="sh-input" style={{ width: 110 }} value={rate} onChange={(e) => setRate(e.target.value.replace(/[^0-9]/g, ''))} aria-label="Rate in dollars per 10 minutes" /><button className="btn primary" onClick={() => A?.mayors?.propose(c.id, rate)}>PROPOSE ${rate || 0} / 10 MIN</button><button className="btn" onClick={() => A?.mayors?.decline(c.id)}>WALK AWAY</button></div>}
    </div>
  );
}
/** the two Mayors' bridge-monitoring offers, negotiations, contracts and messages (one tab for both cities) */
function MayorSection({ mg, A }) {
  if (!mg) return null; const t = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  return (
    <>
      {mg.offer && <><div className="lg-title">MAYOR OFFER · {mg.offer.mayor.city}</div>
        <p className="ats-line"><b>{mg.offer.mayor.name}</b>{mg.offer.line}</p>
        <footer><button className="btn" onClick={() => A?.mayors?.respond(mg.offer.id, 'reject')}>REJECT</button><button className="btn" onClick={() => A?.mayors?.respond(mg.offer.id, 'delay')}>DELAY (10 MIN)</button><button className="btn primary" onClick={() => A?.mayors?.respond(mg.offer.id, 'accept')}>ACCEPT</button></footer></>}
      {mg.contracts.filter((c) => c.negotiation).map((c) => <RateBox key={c.id} c={c} A={A} />)}
      {mg.contracts.filter((c) => !c.negotiation).length > 0 && <><div className="lg-title">BRIDGE CONTRACTS</div><table className="ats-tab"><tbody>{mg.contracts.filter((c) => !c.negotiation).map((c) => <tr key={c.id}><td>{c.id}<small>{c.mayor.city}</small></td><td>{c.bridge}</td><td className="r">{money(c.rate)} / {c.interval / 60} min</td><td style={{ color: stateColor[c.state] ?? '#fff' }}>{c.state}{c.next != null ? ` · next ${t(c.next)}` : ''}</td><td className="r">{money(c.total)}</td></tr>)}</tbody></table></>}
      {mg.delayed.length > 0 && <p className="fine">Delayed: {mg.delayed.map((d) => `${d.mayor.name} (${d.bridge}) back in ${t(d.back)}`).join(' · ')}</p>}
      {mg.notes.length > 0 && <><div className="lg-title">MESSAGES</div><table className="ats-tab"><tbody>{mg.notes.map((n) => <tr key={n.id}><td style={{ whiteSpace: 'nowrap' }}>{clock(n.at)}</td><td>{n.city ? `[${n.city}${n.mayor ? ` · ${n.mayor}` : ''}] ` : ''}{n.text}<small>{[n.bridge, n.contract, n.status].filter(Boolean).join(' · ')}</small></td></tr>)}</tbody></table></>}
    </>
  );
}

/** a businessman's offer: survey it yourself, or give it to AORVIS (he pays 1.5 times the usual value if the ore is really there) */
function ClientPanel({ s }) {
  const mg = s.mayors, mayorHas = !!(mg && (mg.offer || mg.contracts?.length || mg.notes?.length || mg.delayed?.length)), nBills = s.bills?.length ?? 0;
  const first = s.client?.offer || s.client?.jobs?.length ? 'offers' : s.field ? 'survey' : nBills ? 'bills' : mayorHas ? 'mayors' : 'offers';
  const [tab, setTab] = useState(first), offerId = s.client?.offer?.id, mayorOffer = mg?.offer?.id;
  useEffect(() => { if (offerId) setTab('offers'); }, [offerId]);
  useEffect(() => { if (mayorOffer) setTab('mayors'); }, [mayorOffer]);                      // (a new client offer takes you to the offers tab)
  const c = s.client; if (!c) return null; const A = ats(), o = c.offer;
  const tabs = [['offers', 'WORK ORDERS', (o ? 1 : 0) + (c.jobs?.length ?? 0)], ['survey', 'FIELD SURVEY', s.field ? 1 : 0], ['bills', 'BILLS', nBills], ['mayors', 'MAYORS', mg ? (mg.offer ? 1 : 0) + (mg.contracts?.length ?? 0) + (mg.notes?.length ?? 0) : 0]];
  const f = s.field, mm = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  const loc = (a) => `E ${a.x0.toFixed(0)}…${a.x1.toFixed(0)} · N ${(-a.z1).toFixed(0)}…${(-a.z0).toFixed(0)} m`;
  return (
    <div className="ats-modal" role="dialog" aria-label="Client messages">
      <div className="ats-card doc">
        <header className="ats"><div><small>BUSINESSMEN · PRESS J TO CLOSE</small><h2>WORK ORDERS AND PROJECTS</h2></div><b>{c.done} DONE · {money(c.earned)}</b></header>
        <div className="ats-cashbar"><span>YOUR CASH</span><b>{money(s.wallet ?? 0)}</b></div>
        <div className="ats-subtabs" role="tablist">{tabs.map(([id, label, n]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}{n > 0 && <i>{n}</i>}</button>)}</div>
        {tab === 'offers' && o && <>
          <p className="ats-line"><b>{o.name}</b>{c.line}</p>
          <div className="stats"><Row k="COMPANY" v={o.company} /><Row k="MINERAL" v={o.mineral} /><Row k="AREA" v={`${(o.area.m2 / 1e6).toFixed(2)} km2 · ${o.area.pct.toFixed(1)}% of the island (his limit ${c.maxPct}%)`} /><Row k="LOCATION" v={loc(o.area)} /><Row k="PAYS" v={`${money(o.reward)}: ${c.premium}× the value of the ore, at his accounts desk`} /></div>
          <p className="fine">HOW IT WORKS: take the work order, then ask RJD at AORVIS to survey it (the area is pre-drawn; you pay AORVIS as usual). Have the ore excavated at ATS Mining. Take the final report to {o.name}, then collect your payment at his accounts desk.</p>
          <footer><button className="btn" onClick={() => A?.clientChoose('decline')}>DECLINE</button><button className="btn primary" onClick={() => A?.clientChoose('accept')}>ACCEPT THE WORK ORDER</button></footer>
        </>}
        {tab === 'offers' && c.jobs.length > 0 && <><div className="lg-title">YOUR WORK ORDERS</div><table className="ats-tab"><tbody>{c.jobs.map((j) => <tr key={j.id}><td>{j.company}<small>{j.name} · {j.id}</small></td><td>{j.mineral}<small>{(j.area.m2 / 1e6).toFixed(2)} km2 · {loc(j.area)}</small></td><td className="r">{money(j.reward)}</td><td><b>{j.status}</b><small>{j.next}</small></td></tr>)}</tbody></table></>}
        {tab === 'bills' && s.bills?.length > 0 && <><div className="lg-title">UNPAID BILLS</div><table className="ats-tab"><tbody>{s.bills.map((q) => <tr key={q.id}><td>{q.company} INVOICE<small>{q.id} {q.ref}</small></td><td className="r">{money(q.amount)}</td><td className="r"><button className="btn" onClick={() => A?.openDoc(q.id)}>READ</button></td></tr>)}</tbody></table><p className="fine">Pay at the Accounts desk of the company that sent it. Unpaid bills block that company's next job.</p></>}
        {tab === 'mayors' && <MayorSection mg={s.mayors} A={A} />}
        {tab === 'survey' && f && <><div className="lg-title">AORVIS FIELD SURVEY · {f.contract}</div><div className="stats"><Row k="STATUS" v={f.label} /><Row k="TIME LEFT" v={mm(f.left)} />{f.phase === 'survey' && <Row k="AREA COVERED" v={`${Math.round(f.survey * 100)}%`} />}{f.dist != null && <Row k="SG IS" v={`${Math.round(f.dist)} m from you`} />}</div>
          <p className="fine">SG, Nikhil and Soel are out in the AORVIS pickup; the vehicle, the drone / rover and the sensor run at 3× speed. Follow them to watch, or skip: SG then comes straight to you with the report.</p>
          <footer><button className={`btn ${f.nav ? 'primary' : ''}`} onClick={() => A?.navToSg(!f.nav)}>{f.nav ? 'NAVIGATOR ON: FOLLOW SG' : 'FIND SG (NAVIGATOR)'}</button><button className="btn" onClick={() => { A?.skipSurvey(); A?.closePanel(); }}>SKIP SURVEY</button></footer></>}
        {tab === 'offers' && !o && !c.jobs?.length && <p className="fine">No work orders. Visit a businessman at his office (Mehta Metals and D’Souza Industries in City 1, Iyer &amp; Sons and Khan Resources in Guwahati) and ask for a survey job.</p>}
        {tab === 'survey' && !f && <p className="fine">No AORVIS field survey is running. Hire AORVIS (RJD) to survey an area: yours, or a businessman's work order.</p>}
        {tab === 'bills' && !s.bills?.length && <p className="fine">Nothing to pay: no unpaid invoices. Paid invoices are filed at the Accounts desks.</p>}
        {tab === 'mayors' && !mayorHas && <p className="fine">No messages from the Mayors. Their offers and payments appear here.</p>}
        {tab === 'offers' && c.history.length > 0 && <><div className="lg-title">EARLIER</div><table className="ats-tab"><tbody>{c.history.map((h, k) => <tr key={k}><td>{h.name}: {h.mineral}</td><td className="r">{money(h.reward)}</td><td>{h.outcome}</td></tr>)}</tbody></table></>}
        {!o && <footer><button className="btn primary" onClick={() => A?.closePanel()}>CLOSE</button></footer>}
      </div>
    </div>
  );
}

export function AtsPanel() {
  const s = useGame('ats'); if (!s?.panel) return null;
  if (s.panel === 'client') return <ClientPanel s={s} />;
  return s.panel === 'accounts' ? <AccountsPanel s={s} /> : s.panel === 'tax' ? <TaxPanel s={s} /> : s.panel === 'cat' ? <CatPanel s={s} /> : s.panel === 'doc' ? <DocPanel s={s} /> : s.panel === 'result' ? <ResultPanel s={s} /> : null;
}

/** on screen: the excavation countdown with Skip, the objective, what you are carrying, the prompt, the dialogue */
export function AtsHud() {
  const s = useGame('ats'), h = useGame('heading'); if (!s) return null;
  const A = ats(), o = s.objective, op = s.op;
  const turn = o?.x != null ? ((((Math.atan2(o.x - store.get().x, -(o.z - store.get().z)) * 180) / Math.PI + 360) % 360) - h + 540) % 360 - 180 : 0;
  const mm = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  return (
    <>
      {s.jail && <div className="ats-jail" role="alert"><div className="bars" /><b>IN JAIL</b><span>Released in {mm(s.jail.left)}</span><small>Unpaid income tax. The whole bill has been taken from your cash. The gate opens when the time is up.</small></div>}
      {(s.wallet !== 0 || s.tax?.open > 0 || s.overdue?.ats || s.overdue?.aorvis) && !s.jail && <div className="ats-wallet" aria-label="Cash"><b>CASH {money(s.wallet)}</b>{s.tax?.open > 0 && <span>TAX DUE {money(s.tax.due)}</span>}{s.overdue?.aorvis && <span className="bad">AORVIS BILL UNPAID: NO SURVEYS</span>}{s.overdue?.ats && <span className="bad">ATS BILL UNPAID: NO EXCAVATION</span>}</div>}
      {s.tax?.warning && !s.jail && <div className="ats-taxclock" role="status"><small>POLICE DEADLINE · INCOME TAX DEPARTMENT, CITY 1</small><b>PAY TAX WITHIN {mm(s.tax.warning.left)}</b></div>}
      {op && !s.panel && (
        <div className="ats-op" role="status">
          <div><small>ATS MINING · {op.woId}</small><b>Excavation in Progress — {op.left} Remaining</b>
            <span>{op.done}/{op.count} deposits · {op.mode === 'dig' ? 'digging' : op.mode === 'home' ? 'returning to the yard' : `driving ${op.speedKmh} km/h`}</span></div>
          <i><u style={{ width: `${Math.round(100 * (1 - op.remaining / op.total))}%` }} /></i>
          <button className="btn" onClick={() => A?.skip()}>SKIP EXCAVATION</button>
        </div>
      )}
      {s.field && !s.panel && !op && <div className="ats-op av-field" role="status"><div><small>AORVIS · FIELD SURVEY {s.field.contract}</small><b>{s.field.label} — {mm(s.field.left)} left</b><span>{s.field.phase === 'survey' ? `${Math.round(s.field.survey * 100)}% covered · ` : ''}press J to find SG</span></div><i><u style={{ width: `${Math.round(100 * s.field.progress)}%` }} /></i><button className="btn" onClick={() => A?.skipSurvey()}>SKIP SURVEY</button></div>}
      {o && !s.panel && !op && !s.field && <div className="av-obj ats-obj"><small>ATS MINING</small><b>{o.text}</b>{o.x != null && o.dist > 3 && <span><i style={{ transform: `rotate(${turn}deg)` }}>▲</i> {Math.round(o.dist)} m · {o.label}</span>}</div>}
      {s.items.length > 0 && <div className="av-items ats-items" aria-label="Documents">{s.items.map((q) => <button key={q.id} className="av-usb doc ats-doc" onClick={() => A?.openDoc(q.id)} title="Click to read"><i /><b>{q.kind === 'workorder' ? 'ORDER' : 'BILL'}</b><span>{q.label}<small>{q.sub}</small></span></button>)}</div>}
      {s.prompt && !s.dialog && !s.panel && <button className="shms-prompt ats-prompt" onClick={() => A?.interact()}><kbd>I</kbd> {s.prompt.text}</button>}
      {s.dialog && !s.panel && <div className="shms-dialog ats-dialog" role="dialog"><b>{s.dialog.speaker}</b><p>{s.dialog.text}</p><button className="btn primary" onClick={() => A?.advance()}><kbd>I</kbd> {s.dialog.more ? 'CONTINUE' : 'OK'}</button></div>}
    </>
  );
}
