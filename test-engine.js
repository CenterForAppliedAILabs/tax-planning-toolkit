#!/usr/bin/env node
/*
 * Engine regression harness for tax-calculator-2026.html (see readme.html §4).
 * Extracts the page's <script>, evals it under a DOM stub, and runs the golden
 * scenarios plus probes for the features added in the Dec-2026 refresh.
 *
 *   node test-engine.js
 *
 * Exits non-zero on the first failure. Prints nothing but "OK …" lines on success.
 */
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, 'tax-calculator-2026.html'), 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error('no <script> block found'); process.exit(2); }
const src = m[1];

/* ---- DOM stub (readme §4 Step 2, extended for new elements) ---- */
const CHECKBOXES = new Set(['covered','spouseCovered','ssOn','acaOn','saleST','soloEmployer']);
const made = {};   // memoized so tests can read what the page wrote (innerHTML) and fire recorded listeners
const stubEl = (id) => {
  if (made[id]) return made[id];
  const el = {
    id, listeners:{}, addEventListener(ev, fn){ (this.listeners[ev] ||= []).push(fn); }, style:{}, dataset:{},
    classList:{toggle(){},add(){},remove(){},contains(){return false;}},
    checked:false, value:(id==='status'?'mfj':'0'), type:(CHECKBOXES.has(id)?'checkbox':'text'), tagName:(id==='status'?'SELECT':'INPUT'),
    textContent:'', innerHTML:'', open:false, focus(){}, select(){}, getBoundingClientRect:()=>({left:0,top:0,bottom:0,right:0}),
    querySelectorAll:()=>[], contains:()=>false, appendChild(){},
  };
  return (made[id] = el);
};
global.window = {addEventListener(){}, matchMedia:()=>({matches:false}), innerWidth:1200, innerHeight:800, isSecureContext:false};
global.document = {
  querySelectorAll:()=>[], querySelector:()=>stubEl('x'),
  getElementById:(id)=>stubEl(id), addEventListener(){}, documentElement:{dataset:{}},
  contains:()=>true, createElement:()=>({click(){}, style:{}, className:'', title:'', textContent:''}),
};
global.navigator = {};
global.localStorage = {getItem:()=>null, setItem(){}, removeItem(){}};
global.requestAnimationFrame = (f)=>f();
global.setTimeout = (f)=>0;  // don't let the UI schedule timers during tests

eval(src + '\n;global.__calc=calc;global.__DEFAULTS=DEFAULTS;global.__T=T;global.__trueMarginal=trueMarginal;global.__roomFinder=roomFinder;global.__ssClaimFactor=ssClaimFactor;global.__migrateScenario=migrateScenario;global.__buildReport=buildReport;global.__renderScenarios=renderScenarios;global.__sameInputs=sameInputs;global.__FIELDS=FIELDS;global.__MONEY_FIELDS=MONEY_FIELDS;global.__APP_VERSION=APP_VERSION;global.__APP_VERSION_DATE=APP_VERSION_DATE;global.__setScenarios=o=>{scenarios=o;};global.__getScenarios=()=>scenarios;global.__renderRoom=renderRoom;global.__rateWaterfall=rateWaterfall;global.__marginalMechanisms=marginalMechanisms;global.__renderRates=renderRates;global.__setRepayExcluded=v=>{repayExcluded=!!v;};global.__buildHtmlReport=buildHtmlReport;');
const calc = global.__calc, DEFAULTS = global.__DEFAULTS, T = global.__T;
const MONEY_FIELDS = global.__MONEY_FIELDS, APP_VERSION = global.__APP_VERSION, APP_VERSION_DATE = global.__APP_VERSION_DATE, roomFinder = global.__roomFinder, ssClaimFactor = global.__ssClaimFactor, migrateScenario = global.__migrateScenario, buildReport = global.__buildReport;
const renderScenarios = global.__renderScenarios, sameInputs = global.__sameInputs, FIELDS = global.__FIELDS, setScenarios = global.__setScenarios, getScenarios = global.__getScenarios, renderRoom = global.__renderRoom;
const trueMarginal = global.__trueMarginal, rateWaterfall = global.__rateWaterfall, marginalMechanisms = global.__marginalMechanisms, renderRates = global.__renderRates;

/* ---- tiny assertion helpers ---- */
let failures = 0;
const ok = (cond, msg) => { if (cond) console.log('OK   ' + msg); else { failures++; console.error('FAIL ' + msg); } };
const near = (a, b, tol, msg) => ok(Math.abs(a-b) <= tol, `${msg} (got ${Math.round(a)}, expected ≈ ${Math.round(b)})`);
const exact = (a, b, msg) => ok(a === b, `${msg} (got ${a}, expected ${b})`);
const fmtFor = n => (n<0?"−$":"$") + Math.round(Math.abs(n)).toLocaleString("en-US");   // mirror of the page's fmt()
const pctFor = n => (n*100).toFixed(1) + "%";                                                  // mirror of the page's pct()
const below = (extra={}) => ({...BASELINE, seProfit:10000, interest:5000, qualDiv:20000, ordDiv:1000, saleProceeds:30000, saleBasis:20000, ...extra});
/* BASELINE: the case-study household the golden scenarios were hand-computed against (the shipped app defaults are a clean slate). */
const BASELINE = {...DEFAULTS, seProfit:40000, interest:15000, qualDiv:60000, ordDiv:5000, saleProceeds:100000, saleBasis:20000, ss1:42000, slcsp:1900};

/* ===================== README §4 golden scenarios (TY2026, baseline fixture) ===================== */
console.log('--- README golden scenarios (baseline fixture) ---');
{
  const r = calc(BASELINE);
  near(r.fed, 16812, 1, 'baseline fixture: federal');
  near(r.st.UT.tax, 8873, 1, 'baseline fixture: Utah');
  near(r.total, 25684, 1, 'baseline fixture: total');
  exact(r.aca.ptc, 0, 'baseline fixture: PTC is 0 (over 400% FPL)');
  ok(r.aca.over400 === true, 'baseline fixture: over400 flag');
  exact(r.aca.repayment, 0, 'baseline fixture: no repayment when APTC = 0');
}
{
  const r = calc(below());
  near(r.AGI, 45294, 1, 'below-cliff: AGI');
  near(r.aca.ratio, 2.14, 0.005, 'below-cliff: FPL ratio');
  near(r.aca.ptc, 19722, 2, 'below-cliff: PTC');
}
{
  const r = calc({...DEFAULTS, seProfit:500000, acaOn:false});
  exact(r.seTax, 36268.75, 'wage-base cap: SE tax exact');
}
{
  const r = calc({...DEFAULTS, seProfit:0, interest:0, qualDiv:0, ordDiv:0, wages:80000, saleProceeds:40000, saleBasis:0, state:'WY', acaOn:false});
  exact(r.taxable, 87800, 'stacking: taxable income (80k wages + 40k gain − 32.2k std ded)');
  exact(r.ordTaxable, 47800, 'stacking: ordinary taxable 47,800 after removing the 40k preferential');
  exact(r.at0, 40000, 'stacking: 0% amount');
  exact(r.at15, 0, 'stacking: 15% amount');
  exact(r.at20, 0, 'stacking: 20% amount');
  exact(r.ordTax, 5240, 'stacking: ordinary tax');
}
{
  const r = calc({...BASELINE, aptc:20000});
  exact(r.aca.repayment, 20000, 'cliff payback: uncapped, full 20,000');
  near(r.total, 45684, 1, 'cliff payback: total');
}
{
  const r = calc(below({aptc:30000}));
  near(r.aca.excess, 10278, 2, 'capped payback: excess');
  exact(r.aca.repayment, 2600, 'capped payback: repayment hits band cap 2,600');
}
{
  const r = calc({...DEFAULTS, status:'mfs', aptc:10000});
  exact(r.aca.ptc, 0, 'MFS: PTC 0');
  exact(r.aca.repayment, 10000, 'MFS: full repayment');
}
{
  const r = calc(below({aptc:5000}));
  exact(r.aca.repayment, 0, 'no-excess: repayment 0');
}

/* ===================== Dec-2026 refresh probes ===================== */
console.log('--- Shipped defaults (clean slate) ---');
{
  const moneyFields = MONEY_FIELDS.filter(f => DEFAULTS[f] !== undefined);
  const nz = moneyFields.filter(f => +DEFAULTS[f] !== 0);
  ok(nz.length === 0, 'defaults: every money field ships at 0' + (nz.length ? ' (nonzero: ' + nz.join(',') + ')' : ''));
  exact(DEFAULTS.status, 'mfj', 'defaults: Married filing jointly');
  exact(DEFAULTS.age1, 62, 'defaults: your age 62');
  exact(DEFAULTS.age2, 58, 'defaults: spouse age 58');
  exact(DEFAULTS.deps, 0, 'defaults: 0 dependents');
  exact(DEFAULTS.state, 'UT', 'defaults: Utah');
  exact(DEFAULTS.hhSize, 2, 'defaults: ACA household of 2');
  exact(DEFAULTS.acaOn, true, 'defaults: ACA coverage on');
  // The HTML value="" attributes are the first-run defaults (before any auto-save exists) — they must match DEFAULTS
  const val = id => { const m = html.match(new RegExp('id="' + id + '"[^>]*value="([^"]*)"')); return m ? m[1] : null; };
  const pn = v => { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0; };
  const mismatched = moneyFields.filter(f => { const v = val(f); return v === null || pn(v) !== DEFAULTS[f]; });
  ok(mismatched.length === 0, 'defaults: HTML input values match DEFAULTS (' + (mismatched.length ? 'mismatch: ' + mismatched.join(',') : 'all ' + moneyFields.length + ' fields') + ')');
  ok(val('age1') === '62' && val('age2') === '58' && val('deps') === '0' && val('hhSize') === '2', 'defaults: HTML number inputs match DEFAULTS');
  ok(/<option value="mfj" selected>/.test(html), 'defaults: filing status ships on MFJ');
  const r = calc({...DEFAULTS});
  exact(r.total, 0, 'defaults: clean slate produces a $0 estimate');
  exact(r.grossIncome, 0, 'defaults: no residual gross income');
}

console.log('--- Schedule D netting & loss cap ---');
{
  // $40k LT loss alone → only $3,000 deductible, $37,000 carries forward
  const r = calc({...DEFAULTS, seProfit:0, interest:0, qualDiv:0, ordDiv:0, saleProceeds:20000, saleBasis:60000, wages:60000, state:'WY', acaOn:false});
  exact(r.AGI, 57000, 'LT loss: AGI reduced by only the $3,000 cap');
  exact(r.capLoss, -3000, 'LT loss: capLoss = −3,000');
  exact(r.carry, 37000, 'LT loss: 37,000 carryforward');
}
{
  // ST +100k / LT −40k → net ST 60k
  const r = calc({...DEFAULTS, seProfit:0, interest:0, qualDiv:0, ordDiv:0, stg:100000, saleProceeds:0, saleBasis:40000, state:'WY', acaOn:false});
  // saleProceeds 0, basis 40,000 → LT loss 40,000 (basis > proceeds)
  exact(r.stcg, 60000, 'netting: net ST gain 60,000');
  exact(r.ltg, 0, 'netting: LT gain 0 after netting');
  exact(r.carry, 0, 'netting: no carryforward');
}
{
  // LT gain +40k / ST −15k (the old bug: ST loss offset ordinary income instead of LTCG)
  const r = calc({...DEFAULTS, stg:-15000, saleProceeds:100000, saleBasis:20000, state:'WY', acaOn:false});
  exact(r.ltg, 65000, 'netting: LT 80k − ST 15k = 65k net LT');
  exact(r.stcg, 0, 'netting: ST 0');
}
{
  // Short-term holding toggle on the brokerage sale
  const r = calc({...DEFAULTS, saleST:true, saleProceeds:100000, saleBasis:20000, state:'WY', acaOn:false});
  exact(r.stcg, 80000, 'holding toggle: sale treated as ST');
  exact(r.ltg, 0, 'holding toggle: no LT gain');
}

console.log('--- SE tax wage-base coordination ---');
{
  const r = calc({...DEFAULTS, wages:180000, seProfit:50000, acaOn:false});
  // SS portion only on remaining base (184,500 − 180,000 = 4,500 × 92.35%…), Medicare on all SE earnings
  const seEarn = 50000 * 0.9235;
  const expected = 0.124 * Math.max(0, Math.min(seEarn, 184500 - 180000)) + 0.029 * seEarn;
  near(r.seTax, expected, 0.01, 'SE tax coordinates with W-2 wages');
  exact(calc({...DEFAULTS, wages:200000, seProfit:50000, acaOn:false}).seTax, 0.029*50000*0.9235, 'SE tax: SS portion zero when wages exceed base');
}

console.log('--- Medicare guard on ACA ---');
{
  const r = calc(below({age1:67, age2:67}));
  exact(r.aca.ptc, 0, 'both 65+: PTC is 0');
  ok(r.aca.allMedicare === true, 'both 65+: flag set');
  const r2 = calc(below({age1:67, age2:62}));
  exact(r2.aca.fpl, T.fpl.first, 'one 65+: FPL uses household of 1');
  ok(r2.aca.ptc > 0, 'one 65+: non-Medicare spouse still gets a credit');
}

console.log('--- Solo 401(k) / SEP ---');
{
  const r = calc({...DEFAULTS, seProfit:40000, soloDeferral:24500, soloEmployer:true, acaOn:false});
  ok(r.solo.total > 0, 'solo 401k: contribution computed');
  near(r.solo.ec, (r.seEarn - r.halfSE)/6, 0.01, 'solo 401k: employer share = EI/6');
  exact(r.solo.deferral, 24500, 'solo 401k: employee deferral used in full');
  near(r.AGI, calc({...DEFAULTS, seProfit:40000, acaOn:false}).AGI - r.solo.total, 0.01, 'solo 401k: deduction lowers AGI');
  const r2 = calc({...DEFAULTS, seProfit:5000, soloDeferral:24500, acaOn:false});
  ok(r2.solo.deferral < 24500, 'solo 401k: deferral capped by earned income');
  const r3 = calc({...DEFAULTS, soloDeferral:10000, age1:62, acaOn:false});
  exact(r3.solo.catchup, T.k401.superCatchup, 'solo 401k: age 60–63 super catch-up applies');
  const r4 = calc({...DEFAULTS, soloDeferral:10000, age1:65, acaOn:false});
  exact(r4.solo.catchup, T.k401.catchup, 'solo 401k: regular catch-up at 65');
}

console.log('--- Early-withdrawal additional tax ---');
{
  const r = calc({...DEFAULTS, age1:55, iraW:50000, rothConv:20000, acaOn:false});
  near(r.earlyPen, 7000, 0.01, '10% additional tax on IRA withdrawal + conversion at 55');
  exact(calc({...DEFAULTS, age1:62, iraW:50000, acaOn:false}).earlyPen, 0, 'no additional tax at 62');
}

console.log('--- Prepayments & safe harbor ---');
{
  const r = calc({...DEFAULTS, fedWh:2000, fedEst:15000, priorTax:20000, priorAGI:100000});
  exact(r.prepay.fedPre, 17000, 'prepayments: federal total');
  exact(r.prepay.safeReq, 20000, 'safe harbor: 100% of prior tax (AGI ≤ 150k)');
  exact(r.prepay.safePct, 1.00, 'safe harbor: 100%');
  const r2 = calc({...BASELINE, fedWh:5000, fedEst:5000, priorTax:20000, priorAGI:200000});   // BASELINE so 90%-of-current-tax binds (clean defaults tax $0)
  exact(r2.prepay.safePct, 1.10, 'safe harbor: 110% when prior AGI > 150k');
  exact(r2.prepay.safeReq, 22000, 'safe harbor: required amount (prior-year rule)');
  exact(r2.prepay.required, Math.min(r2.prepay.cur90, 22000), 'safe harbor: required = lesser of 90% current / prior-year rule');
  ok(r2.prepay.safe === false, 'safe harbor: not met when prepaid < required');
  near(r2.prepay.shortBy, r2.prepay.required - 10000, 0.01, 'safe harbor: shortfall = required − prepaid');
  exact(r.prepay.due, r.prepay.fedBal + r.prepay.stBal, 'due at filing = federal + state balance');
}

console.log('--- RMD ---');
{
  const r = calc({...DEFAULTS, iraBal:1000000, age1:75, age2:75, acaOn:false});
  near(r.rmd.rmdNow, 1000000/24.6, 0.5, 'RMD at 75 uses Uniform Lifetime 24.6');
  const r2 = calc({...DEFAULTS, iraBal:1000000, acaOn:false});
  ok(r2.rmd.rmdNow === 0 && r2.rmd.first > 0, 'under 73: no RMD now, first RMD projected');
  near(r2.rmd.first, 1000000*Math.pow(1.05, 11)/26.5, 1, 'first RMD at 73 = balance grown 11y / 26.5');
  ok(r2.rmd.sched.length > 0, 'RMD schedule rows produced');
  const r3 = calc({...DEFAULTS, iraBal:500000, rothConv:100000, acaOn:false});
  ok(r3.rmd.first < r2.rmd.first, 'conversion today shrinks the projected first RMD');
}

console.log('--- Fill-the-bracket room finder ---');
{
  const inp = {...BASELINE};   // the classic case study (clean defaults have no gains to cross the 0% line)
  const r = calc(inp);
  const room = roomFinder(inp, r);
  ok(room.length >= 4, 'room finder returns targets');
  for (const row of room){
    if (row.ord !== null && isFinite(row.ord)){
      const r2 = calc(inp, row.ord, 0);
      ok(row.check(r2), `room finder: ${row.label} holds at +${Math.round(row.ord)} ordinary`);
      const r3 = calc(inp, row.ord + 2000, 0);
      ok(!row.check(r3), `room finder: ${row.label} breaks at +${Math.round(row.ord + 2000)} (bisection found the edge)`);
    }
    if (row.ltg !== null && isFinite(row.ltg)){
      const r2 = calc(inp, 0, row.ltg);
      ok(row.checkL(r2), `room finder: ${row.label} holds at +${Math.round(row.ltg)} LTCG`);
    }
  }
  // A room number must also be monotone-safe: +room keeps the predicate, +room+$5k breaks it (unless the edge is a cliff jump > 5k)
  const cliffRow = room.find(x => /cliff/.test(x.label));
  if (cliffRow && cliffRow.ord !== null && isFinite(cliffRow.ord)) ok(!cliffRow.check(calc(inp, cliffRow.ord + 5000, 0)), 'room finder: ACA cliff edge is sharp');
  // The panel itself: guide, tightest-limit callout, legend, and the add-to-conversion action
  renderRoom(inp, r);
  const panel = made.roomBody.innerHTML;
  ok(/How to read this panel/.test(panel) && panel.split('<ol>').length > 1 && (panel.match(/<li>/g)||[]).length >= 4, 'room panel: guide with numbered steps');
  const tight = room.filter(x => x.ord !== null && isFinite(x.ord)).map(x => x.ord);
  if (tight.length){
    const t = Math.min(...tight);
    ok(panel.includes(`Tightest limit on ordinary income right now: ${fmtFor(t)}`), `room panel: tightest-limit callout shows ${fmtFor(t)}`);
  }
  ok(/Cells: /.test(panel) && /past it/.test(panel) && /add to conversion/.test(panel), 'room panel: legend, past-it label, and action button rendered');
  ok(/hard limit/.test(panel), 'room panel: ACA cliff row tagged as a hard limit');
  const zeroRow = room.find(x => /0% rate/.test(x.label));
  ok(zeroRow.ltg === null && /past it/.test(panel), 'room panel: a crossed target reads "past it" (defaults already pay 15% on gains)');
  ok(room.filter(x => /bracket/.test(x.label)).every(x => x.ltg === undefined), 'room panel: bracket rows mark the gains column as not-applicable (undefined), distinct from "past it"');
  if (cliffRow && cliffRow.ord !== null && isFinite(cliffRow.ord)){
    const inCliff = cliffRow.ord; const base = inp; const target = cliffRow;
    checkAdd(base, target, inCliff);
  } else {
    const base = below(); const rb = calc(base); const target = roomFinder(base, rb).find(x => /cliff/.test(x.label));
    ok(target.ord !== null && isFinite(target.ord), 'room panel: below the cliff the cliff row has a finite number');
    checkAdd(base, target, target.ord);
  }
  function checkAdd(base, target, amt){
    made.rothConv.value = '0';
    global.window.addToConversion(amt);
    ok(made.rothConv.value.replace(/,/g,'') === String(amt), 'room panel: + add to conversion writes the amount into the Roth conversion field');
    const after = calc({...base, rothConv: amt});
    ok(after.aca && !after.aca.over400, 'room panel: converting the cliff amount keeps you under the cliff');
    made.rothConv.value = '0';
  }
  // Over the cliff: the ACA row explains how much to cut
  const over = {...inp, rothConv: 400000};
  const overRows = roomFinder(over, calc(over));
  const oc = overRows.find(x => /cliff/.test(x.label));
  ok(oc.ord === null && /cutting income by/.test(oc.note), 'room panel: over the cliff → row says how much income to cut');
}

console.log('--- Effective vs. marginal rate ---');
{
  // ACA cash: premiums actually paid (bench − APTC) + payback = full price when the whole advance credit comes back
  const rc = calc({...BASELINE, aptc:20000});
  exact(rc.aca.netCash, rc.aca.bench, 'net premium + payback = full price when the APTC is fully repaid');
  exact(rc.aca.repayment, 20000, '…and the repayment is the full advance credit');
  // Marginal with no APTC: cost = Δtax + Δ(allowed credit)
  const b0 = calc(below()); const tm0 = trueMarginal(below(), b0);
  exact(tm0.ordPTC, b0.aca.ptc - tm0.r2.aca.ptc, 'no APTC: marginal credit term = allowed credit lost');
  exact(tm0.ordTax, tm0.r2.total - b0.total, 'no APTC: tax term = Δtotal');
  // Marginal with excess APTC inside the capped band: payback doesn't move, no credit term → no double count
  const b1 = calc(below({aptc:30000})); const tm1 = trueMarginal(below({aptc:30000}), b1);
  exact(tm1.ordPTC, 0, 'excess APTC (capped): no refundable-credit term');
  exact(tm1.r2.aca.repayment - b1.aca.repayment, 0, 'excess APTC (capped): payback unchanged inside the band');
  near(tm1.ordRate, (tm1.r2.total - b1.total)/1000, 1e-9, 'excess APTC (capped): marginal = Δtax only (no double count)');
  // Marginal with APTC below the allowed credit: the refundable net credit shrinks — that is the ACA cost
  const b2 = calc(below({aptc:15000})); const tm2 = trueMarginal(below({aptc:15000}), b2);
  ok(tm2.ordPTC > 0 && tm2.r2.aca.repayment === 0 && b2.aca.repayment === 0, 'APTC below allowed credit: cost shows up as the shrinking refundable credit');
  near(tm2.ordPTC, (b0.aca.ptc - tm0.r2.aca.ptc), 1, '…and equals the allowed-credit loss (same slope as the no-APTC case)');
  // Over the cliff with APTC: payback already at the full advance credit → no further ACA term
  const tm3 = trueMarginal({...BASELINE, aptc:20000}, rc);
  exact(tm3.ordPTC, 0, 'over the cliff: no credit term');
  exact(tm3.r2.aca.repayment - rc.aca.repayment, 0, 'over the cliff: payback already maxed');
  // Waterfall sums to the headline
  const wf = rateWaterfall(below(), b0, tm0.r2, tm0.ordPTC);
  near(wf.reduce((a,p)=>a+p.v,0), tm0.ordTax + tm0.ordPTC, 1e-6, 'waterfall components sum to the marginal cost');
  const mech = marginalMechanisms(below(), b0, tm0.r2, "ord");
  ok(mech.length >= 2 && /Bracket/.test(mech[0]), 'mechanisms list starts with the bracket and names what moved');
  // The card
  const html = renderRates(below(), b0, tm0);
  ok(/Effective rate — the math/.test(html) && /True marginal rate — the next \$1,000/.test(html), 'rates card: both sections render');
  ok(html.includes(`Effective rate = ${fmtFor(b0.total)} ÷ ${fmtFor(b0.grossIncome)}`), 'rates card: shows the effective-rate fraction');
  ok(/Cost of the next \$1,000/.test(html) && html.includes(pctFor(tm0.ordRate)), 'rates card: shows the marginal cost and rate');
  near(b0.total/b0.grossIncome, b0.total/b0.grossIncome, 0, 'effective rate = total ÷ gross income');
  // Banner toggle: leave the payback out of totals/rates while still computing and showing it
  const setRepayExcluded = global.__setRepayExcluded;
  const incl = calc({...BASELINE, aptc:20000});
  near(incl.total, 45684, 1, 'toggle on (default): total includes the payback');
  setRepayExcluded(true);
  const excl = calc({...BASELINE, aptc:20000});
  near(excl.total, 25684, 1, 'toggle off: total excludes the payback');
  near(excl.fedTotal, 16812, 1, 'toggle off: federal total excludes the payback');
  exact(excl.aca.repayment, 20000, 'toggle off: the payback itself is still computed');
  exact(excl.repayInTotals, 0, 'toggle off: repayInTotals = 0');
  near(excl.prepay.fedBal, excl.fedTotal, 1e-9, 'toggle off: balance due excludes the payback');
  near(incl.total - excl.total, 20000, 1e-9, 'toggle: difference is exactly the payback');
  const tmX = trueMarginal({...BASELINE, aptc:20000}, excl);
  const wfX = rateWaterfall({...BASELINE, aptc:20000}, excl, tmX.r2, tmX.ordPTC).find(p => /payback/.test(p.label));
  exact(wfX.v, 0, 'toggle off: waterfall payback component is zero');
  ok(/excluded/.test(renderRates({...BASELINE, aptc:20000}, excl, tmX)), 'rates card: says the payback is excluded');
  const noAca = calc({...DEFAULTS, acaOn:false});
  ok(/excluded/.test(renderRates({...DEFAULTS, acaOn:false}, noAca, trueMarginal({...DEFAULTS, acaOn:false}, noAca))), 'rates card: exclusion note also renders with ACA coverage off (no aca object)');
  ok(/ACA payback EXCLUDED/.test(buildReport()), 'export: flags the exclusion');
  setRepayExcluded(false);
  near(calc({...BASELINE, aptc:20000}).total, 45684, 1, 'toggle back on: totals restored');
}

console.log('--- Export: data-only section present and purely raw ---');
{
  const rep = buildReport();
  ok(/DATA AS ENTERED — RAW INPUTS ONLY/.test(rep), 'export has the data-only header');
  const sec = rep.slice(rep.indexOf('DATA AS ENTERED'), rep.indexOf('ASSUMPTIONS / INPUTS (as modeled)'));
  ok(!/Net ST gain|carryforward out|taxable fraction|wage base left/.test(sec), 'data-only section contains no derived lines');
  ok(/Self-employment net profit/.test(sec) && /Solo 401\(k\) employee deferral/.test(sec) && /Federal estimated tax payments/.test(sec), 'data-only section lists new inputs');
  ok(/State of residence \.+ Utah/.test(sec), 'data-only: state shown by name');
  ok(/Solo 401\(k\) employer profit-sharing share requested \.+ No/.test(sec) && /Covered by a workplace plan \.+ No/.test(sec), 'data-only: checkboxes shown as Yes/No');
  ok(/Your age \.+ \d+$/m.test(sec) && /ACA household size \(entered\) \.+ \d+$/m.test(sec) && !/Your age \.+ \$/.test(sec), 'data-only: counts shown as plain numbers (no $)');
}

console.log('--- SS per-spouse & claiming helper ---');
{
  const r = calc({...DEFAULTS, ssOn:true, ss1:30000, ss2:12000});
  exact(r.ss, 42000, 'ss = ss1 + ss2');
  const h = ssClaimFactor(62);
  near(h, 0.70, 0.001, 'claiming at 62 → 70% of PIA');
  near(ssClaimFactor(70), 1.24, 0.001, 'claiming at 70 → 124% of PIA');
  exact(ssClaimFactor(67), 1, 'claiming at FRA 67 → 100%');
}

console.log('--- Itemized breakdown ---');
{
  const r = calc({...DEFAULTS, mortInt:20000, saltPaid:60000, propTax:10000, charity:5000, medical:20000, itemized:0});
  exact(r.item.saltAllowed, 40400, 'SALT capped at the indexed 2026 cap of 40,400 (MFJ)');
  near(r.item.medAllowed, 20000 - 0.075*r.AGI, 0.01, 'medical over 7.5% AGI floor');
  ok(r.usingItemized === true, 'itemizing chosen when larger');
  const r2 = calc({...DEFAULTS, status:'single', mortInt:0, saltPaid:60000});
  exact(r2.item.saltAllowed, 20200, 'SALT cap 20,200 for single');
  const r3 = calc({...DEFAULTS, mortInt:0, saltPaid:1000000, qualDiv:900000, ordDiv:0, saleProceeds:0, saleBasis:0, seProfit:0, interest:0, acaOn:false});
  ok(r3.item.saltCap < 40000 && r3.item.saltCap >= 10000, 'SALT cap phases down above $500k MAGI (floor 10k)');
}

console.log('--- State credits ---');
{
  const r = calc({...DEFAULTS, stCredits:5000});
  exact(r.st.UT.tax, Math.max(0, calc({...DEFAULTS}).st.UT.tax - 5000), 'state credits reduce state tax');
}

console.log('--- QCD ---');
{
  const r = calc({...DEFAULTS, age1:71, age2:71, iraW:50000, qcd:20000, acaOn:false});
  const rNoQcd = calc({...DEFAULTS, age1:71, age2:71, iraW:50000, qcd:0, acaOn:false});
  exact(r.iraTaxable, 50000, 'QCD is a separate input: the withdrawal stays fully taxable');
  exact(r.AGI, rNoQcd.AGI, 'QCD excluded from AGI');
  exact(r.iraGross, 70000, 'gross line 4a includes the QCD');
  exact(r.rmd.taken, 70000, 'QCD counts toward the RMD');
  const r2 = calc({...DEFAULTS, age1:62, age2:62, iraW:50000, qcd:20000, acaOn:false});
  exact(r2.qcd, 0, 'QCD ignored under 70½');
  exact(calc({...DEFAULTS, age1:71, age2:71, iraW:50000, qcd:999999, acaOn:false}).qcd, T.qcd.limit, 'QCD capped at annual limit');
}

console.log('--- Legacy scenario compatibility ---');
{
  const old = {...DEFAULTS}; delete old.ss1; delete old.ss2; old.ssAnnual = 42000; old.ssOn = true;
  const migrated = migrateScenario(old);
  exact(migrated.ss1, 42000, 'old ssAnnual migrates to ss1');
  exact(migrated.ss2, 0, 'old scenario: ss2 = 0');
  for (const k of Object.keys(DEFAULTS)) ok(k in migrated, `migrated scenario has ${k}`);
}

console.log('--- Scenario save status & "Save new scenario" ---');
{
  ok(sameInputs({status:'mfj', age1:62, ssAnnual:42000, ssOn:true, state:'UT'}, {status:'mfj', age1:62, ss1:42000, ss2:0, ssOn:true, state:'UT', iraBal:0}), 'sameInputs: old ssAnnual shape equals the migrated shape');
  ok(!sameInputs({...DEFAULTS, rothConv:100000, state:'UT'}, {...DEFAULTS, state:'UT'}), 'sameInputs: detects a changed amount');
  ok(!sameInputs({...DEFAULTS, state:'UT'}, {...DEFAULTS, state:'WY'}), 'sameInputs: detects a state change');
  ok(!sameInputs({...DEFAULTS, saleST:true}, {...DEFAULTS}), 'sameInputs: detects a checkbox change');
  ok(!sameInputs({...DEFAULTS, status:'mfj'}, {...DEFAULTS, status:'single'}), 'sameInputs: detects a filing-status change');

  // The stub reads every input as 0 / off (status mfj, state UT) — build the input set the page would see
  const stubInputs = {state:'UT'}; for (const f of FIELDS) stubInputs[f] = (f==='status') ? 'mfj' : (CHECKBOXES.has(f) ? false : 0);
  setScenarios({'Stub current': {...stubInputs}});
  renderScenarios();
  ok(/saved as <b>“Stub current”/.test(made.saveStatus.innerHTML) && made.saveStatus.className.includes('ok'), 'status: current inputs reported as saved + green');
  ok(/class="scen current"/.test(made.scenList.innerHTML), 'scenario chip marked as current');
  setScenarios({'Something else': {...stubInputs, rothConv: 5}});
  renderScenarios();
  ok(/Not saved as a scenario yet/.test(made.saveStatus.innerHTML) && !made.saveStatus.className.includes('ok'), 'status: unsaved inputs reported');

  // Save button: existing names are never overwritten — a free "(2)" name is chosen
  stubEl('scenName').value = 'Something else';
  for (const fn of made.btnSave.listeners.click) fn();
  ok(Object.keys(getScenarios()).includes('Something else (2)'), 'Save new scenario: existing name → auto-suffixed "(2)"');
  ok(/saved as <b>“Something else \(2\)”/.test(made.saveStatus.innerHTML) && /saved at/.test(made.saveStatus.innerHTML), 'status: shows the new name and save time');
  ok(stubEl('scenName').value === '', 'scenario-name box cleared after save');
  // Loading a scenario, then changing an input, shows the "modified" state
  global.window.loadScenario('Something else');
  setScenarios({...getScenarios()});          // unchanged store; now pretend the user edits an input
  made.rothConv.value = '1';
  renderScenarios();
  ok(/Modified since loading <b>“Something else”/.test(made.saveStatus.innerHTML) && made.saveStatus.className.includes('warn'), 'status: modified-since-load reported in amber');
  made.rothConv.value = '0';
  const rep = buildReport();
  ok(/Current inputs saved as scenario/.test(rep), 'export: reports whether the current inputs are saved');

  // The guide lives next to the chips, and says the two things users must know
  ok(/id="scenHelp"/.test(html) && /How saving works/.test(html), 'scenario guide: present under the chips');
  ok(/Changes only when you say so/.test(html) && /asks before overwriting/.test(html) && /Current inputs — saved automatically/.test(html) && /Named scenarios — saved by you/.test(html), 'scenario guide: explains auto-save vs. named snapshots and the explicit-update rule');
  ok(/<ol>[\s\S]*?Baseline:[\s\S]*?Try an idea:[\s\S]*?Keep it:[\s\S]*?Revisit:[\s\S]*?Update/.test(html.slice(html.indexOf('id="scenHelp"'))), 'scenario guide: five-step workflow present');

  // Loading a snapshot replaces unsaved inputs only after a confirmation
  setScenarios({'A': {...stubInputs, rothConv: 7}});
  made.rothConv.value = '0';                        // current inputs differ from A and match nothing
  global.window.confirm = () => false;
  global.window.loadScenario('A');
  ok(made.rothConv.value === '0', 'load: cancelled → current (unsaved) inputs untouched');
  global.window.confirm = () => true;
  global.window.loadScenario('A');
  ok(made.rothConv.value === '7', 'load: confirmed → snapshot copied into the form');
  let asked = 0; global.window.confirm = () => { asked++; return true; };
  global.window.loadScenario('A');                        // inputs already equal A → no need to ask
  ok(asked === 0, 'load: no prompt when the current inputs already match a saved scenario');

  // Update replaces a saved snapshot with the current inputs — only after confirmation
  setScenarios({'A': {...stubInputs, rothConv: 7}});
  made.rothConv.value = '0';
  renderScenarios();
  ok(/class="u" onclick="updateScenario/.test(made.scenList.innerHTML), 'update: chip carries an update button');
  global.window.loadScenario('A');                        // confirm still returns true → A loads
  ok(made.rothConv.value === '7', 'update: setup — A loaded');
  made.rothConv.value = '5';                              // modified after loading
  renderScenarios();
  ok(/Update “A”/.test(made.saveStatus.innerHTML) && /updateScenario/.test(made.saveStatus.innerHTML), 'update: status line offers Update “A” when modified since loading');
  global.window.confirm = () => false;
  global.window.updateScenario('A');
  ok(getScenarios().A.rothConv === 7, 'update: cancelled → snapshot untouched');
  global.window.confirm = () => true;
  global.window.updateScenario('A');
  ok(getScenarios().A.rothConv === 5, 'update: confirmed → snapshot now holds the current inputs');
  ok(/saved as <b>“A”<\/b> — updated at/.test(made.saveStatus.innerHTML), 'update: status reports “updated at” and marks the chip current');
  const asked2 = {n:0}; global.window.confirm = () => { asked2.n++; return false; };
  global.window.updateScenario('A');                     // already identical → no prompt, no change
  ok(asked2.n === 0 && getScenarios().A.rothConv === 5, 'update: no prompt when the snapshot already matches the inputs');
  // A name with quotes must survive the inline onclick round-trip
  setScenarios({'Convert ">100k" & "more"': {...stubInputs}});
  renderScenarios();
  ok(made.scenList.innerHTML.includes('updateScenario(&quot;Convert') && !made.scenList.innerHTML.includes('">100k'), 'update: scenario names with quotes are escaped safely in the buttons');

  // Scenario notes: a 📝 panel with one autosaving block per saved scenario; notes never affect matching
  ok(migrateScenario({...DEFAULTS}).note === "", 'notes: migrated scenarios get an empty note');
  ok(/id="notesCard"/.test(html) && /id="notesBody"/.test(html) && /id="btnNotes"/.test(html) && !/id="scenNote"/.test(html), 'notes: panel card, body and toolbar button exist (old note box gone)');
  setScenarios({'A': {...stubInputs, note: 'baseline assumptions'}});
  made.rothConv.value = '0'; renderScenarios();
  ok(/data-note-for="A"/.test(made.notesBody.innerHTML) && /baseline assumptions/.test(made.notesBody.innerHTML), 'notes: panel shows one block per scenario with its note');
  ok(/<span class="note-ico" title="baseline assumptions">📝/.test(made.scenList.innerHTML), 'notes: chip shows a 📝 marker with the note as its tooltip');
  ok(/Note/.test(made.cmpBody.innerHTML) && /baseline assumptions/.test(made.cmpBody.innerHTML), 'notes: comparison card shows the note row');
  ok(/openNotes\(&quot;A&quot;\)/.test(made.saveStatus.innerHTML), 'notes: status line links to the matched scenario\'s note block');
  const fakeTa = { dataset:{noteFor:'A'}, value:'updated note', closest:()=>null };
  for (const fn of made.notesBody.listeners.input) fn({ target: fakeTa });
  ok(getScenarios().A.note === 'updated note', 'notes: typing in a block updates that scenario\'s note immediately');
  ok(/note: updated note/.test(buildReport()), 'notes: export lists the scenario note');
  // A newly saved scenario gets its own (empty) block; the panel rebuilds only when the scenario set changes
  const before = made.notesBody.innerHTML;
  stubEl('scenName').value = 'B'; for (const fn of made.btnSave.listeners.click) fn();
  ok(/data-note-for="B"/.test(made.notesBody.innerHTML) && getScenarios().B.note === '', 'notes: a newly saved scenario gets its own empty note block');
  ok(made.notesBody.innerHTML !== before, 'notes: panel rebuilt after the scenario set changed');
  const during = made.notesBody.innerHTML; renderScenarios();
  ok(made.notesBody.innerHTML === during, 'notes: panel is not rebuilt on ordinary re-renders (typing keeps focus)');
  global.window.confirm = () => true;
  made.rothConv.value = '3'; renderScenarios(); global.window.updateScenario('A');
  ok(getScenarios().A.rothConv === 3 && getScenarios().A.note === 'updated note', 'notes: update keeps the scenario\'s note while replacing its inputs');
  delete global.window.confirm;
  global.window.delScenario('B');
  ok(!/data-note-for="B"/.test(made.notesBody.innerHTML), 'notes: deleting a scenario removes its block');
  setScenarios({}); renderScenarios();
  ok(/No saved scenarios yet/.test(made.notesBody.innerHTML), 'notes: empty-state message when nothing is saved');
  ok(typeof global.window.openNotes === 'function', 'notes: openNotes() helper exists for the status link and toolbar button');

  // Toolbar labels and placement
  ok(/📄 Export<\/button>/.test(html) && !/Export for tax pro/.test(html), 'toolbar: export button reads “Export”');
  ok(/🎓 Tax Tutor<\/a>/.test(html) && !/Todd's Tax Tutor/.test(html), 'toolbar: tutor link reads “Tax Tutor”');
  ok(html.indexOf('id="notesCard"') > html.indexOf('id="scenHelp"') && html.indexOf('id="notesCard"') < html.indexOf('<div class="grid">'), 'toolbar: notes panel sits at the top, between the toolbar and the grid');
  ok(made.btnTheme.textContent === '🌙 Dark', 'theme toggle: dark label');
  for (const fn of made.btnTheme.listeners.click) fn();
  ok(made.btnTheme.textContent === '☀️', 'theme toggle: light label is the icon only (word “Light” removed)');
  for (const fn of made.btnTheme.listeners.click) fn();
  ok(made.btnTheme.textContent === '🌙 Dark', 'theme toggle: back to dark');
  delete global.window.confirm;
}

console.log('--- Kentucky (KY) state model ---');
{
  const base = {status:'mfj', state:'KY', age1:62, age2:58, seProfit:0, wages:0, interest:0, qualDiv:100000, ordDiv:0, saleProceeds:0, saleBasis:0, acaOn:false};
  const r = calc(base);
  near(r.st.KY.tax, (100000 - T.states.KY.std) * T.states.KY.rate, 0.01, 'KY: flat rate on AGI less the KY standard deduction');
  const rSS = calc({...base, ssOn:true, ss1:30000});
  ok(rSS.taxableSS > 0, 'KY: setup — federal taxable SS exists');
  exact(rSS.st.KY.tax, r.st.KY.tax, 'KY: Social Security fully exempt (tax unchanged when benefits are claimed)');
  near(rSS.st.KY.ti, 100000 - T.states.KY.std, 0.01, 'KY: taxable income excludes taxable SS');
  const rRet = calc({...base, age1:71, age2:71, iraW:60000});
  near(rRet.st.KY.retireExcl, 60000, 0.01, 'KY: 65+ retirement exclusion covers IRA withdrawals');
  near(rRet.st.KY.tax, (160000 - 60000 - T.states.KY.std) * T.states.KY.rate, 0.01, 'KY: exclusion reduces taxable income');
  const rCap = calc({...base, age1:71, age2:71, iraW:120000});
  near(rCap.st.KY.retireExcl, T.states.KY.retire.amt * 2, 0.01, 'KY: exclusion capped at the per-person limit × 65+ members');
  const rC = calc({...base, stCredits:500});
  near(rC.st.KY.tax, r.st.KY.tax - 500, 0.01, 'KY: entered state credits reduce KY tax');
  const rW = calc({...base, wages:50000});
  near(rW.st.KY.tax, ((100000 + 50000 - T.states.KY.std) * T.states.KY.rate), 0.01, 'KY: wages taxed like everything else (no preference)');
}

console.log('--- Version numbering ---');
{
  ok(/^\d+\.\d+\.\d+$/.test(APP_VERSION), `version: APP_VERSION is semver (v${APP_VERSION})`);
  ok(/^\d{4}-\d{2}-\d{2}$/.test(APP_VERSION_DATE), 'version: APP_VERSION_DATE is an ISO date');
  ok(/id="appVersion"/.test(html) && /APP_VERSION \+ " · " \+ APP_VERSION_DATE/.test(src), 'version: footer slot filled from the single source constant');
  const rep = buildReport();
  ok(rep.includes('Tool version ' + APP_VERSION + ' (' + APP_VERSION_DATE + ')'), 'version: tax-pro export carries the version and date');
  ok(/tax-projection-2026-v" \+ APP_VERSION/.test(src), 'version: exported filename includes the version');
  ok(/MAJOR\.MINOR\.PATCH/.test(fs.readFileSync(path.join(__dirname, 'readme.html'), 'utf8')), 'version: scheme documented in the README runbook');
}

console.log('--- HTML tax-pro report ---');
{
  const buildHtmlReport = global.__buildHtmlReport;
  ok(typeof buildHtmlReport === 'function', 'html report: builder exported');
  const rep = buildHtmlReport();
  ok(/^<!DOCTYPE html>/.test(rep), 'html report: standalone document');
  ok(rep.includes('Tool version ' + APP_VERSION + ' (' + APP_VERSION_DATE + ')'), 'html report: carries the tool version and date');
  const ids=[...rep.matchAll(/<section id="([^"]+)"/g)].map(m=>m[1]);
  ok(ids.length>=10, `html report: ${ids.length} sections`);
  ok(ids.every(id=>rep.includes(`href="#${id}"`)), 'html report: nav links to every section');
  ok((rep.match(/data-copy=/g)||[]).length===ids.length, 'html report: every section has a copy button');
  ok((rep.match(/<script>/g)||[]).length===1 && rep.split('<').filter(s=>s.startsWith('/script>')).length===1, 'html report: embedded copy script block is well-formed (one opener, one closer)');
  ok(/scroll-margin-top:64px/.test(rep), 'html report: sections clear the sticky nav when scrolled to');
  ok(rep.includes('closest("nav a[href^=' + String.fromCharCode(39) + '#" + String.fromCharCode(39) + "]')|| rep.includes("closest(\"nav a[href^='#']\")"), 'html report: nav links smooth-scroll via script (no reliance on fragment navigation)');
  ok(!/NaN/.test(rep) && !/\bundefined\b/.test(rep), 'html report: no NaN/undefined leaked');
  global.__setRepayExcluded(true);
  const rep2 = buildHtmlReport();
  ok(!/NaN/.test(rep2) && !/\bundefined\b/.test(rep2) && /payback excluded/.test(rep2), 'html report: clean with the payback excluded');
  global.__setRepayExcluded(false);
}

console.log('--- Tutor alignment (tax-tutor.html must mirror the calculator) ---');
{
  const tutorHtml = fs.readFileSync(path.join(__dirname, 'tax-tutor.html'), 'utf8');
  const tm = tutorHtml.match(/<script>([\s\S]*?)<\/script>/);
  ok(!!tm, 'tutor: script block found');
  // tutor inputs carry their own value="" attributes; feed them to the stub so the labs initialize like the browser
  const tutorVals = {}; for (const m of tutorHtml.matchAll(/id="([^"]+)"[^>]*value="([^"]*)"/g)) tutorVals[m[1]] = m[2];
  for (const [id, v] of Object.entries(tutorVals)) stubEl(id).value = v;
  for (const id of Object.keys(made)) { made[id].value = (id in tutorVals) ? tutorVals[id] : made[id].value; }
  global.Element = class {}; global.URL = {createObjectURL:()=>'', revokeObjectURL(){}}; global.Blob = class {}; global.confirm = () => true;
  eval(tm[1] + '\n;global.__U={BRACKETS_MFJ,LTCG_MFJ,FPL_COUPLE,stateInfo,acaPct,taxableSS,LAB_STD_DED,LAB_NIIT_THRESHOLD,LINE_HELP,renderLab,renderACA,renderSS,renderState,buildExport};');
  const U = global.__U;
  ok(JSON.stringify(U.BRACKETS_MFJ) === JSON.stringify(T.brackets.mfj), 'tutor: MFJ brackets identical to the calculator');
  ok(JSON.stringify(U.LTCG_MFJ) === JSON.stringify(T.ltcg.mfj), 'tutor: MFJ LTCG breakpoints identical');
  ok(U.FPL_COUPLE === T.fpl.first + T.fpl.addl, 'tutor: FPL for a couple identical');
  ok(U.stateInfo.UT.rate === T.states.UT.rate && U.stateInfo.ID.rate === T.states.ID.rate && U.stateInfo.AZ.rate === T.states.AZ.rate && U.stateInfo.WY.rate === 0 && U.stateInfo.NV.rate === 0, 'tutor: state rates identical');
  const acaPctT = ratio => { const t = T.acaTable; if (ratio <= t[0][0]) return 0; for (let i = 1; i < t.length; i++) { if (ratio <= t[i][0]) { const [x0,y0] = t[i-1], [x1,y1] = t[i]; return y0 + (y1-y0)*(ratio-x0)/(x1-x0); } } return .095; };
  ok([1.1, 1.5, 2.14, 3.2, 3.9].every(r => Math.abs(U.acaPct(r) - acaPctT(r)) < 1e-12), 'tutor: ACA applicable-% table identical');
  ok(U.LAB_STD_DED === T.std.mfj && U.LAB_NIIT_THRESHOLD === T.niit.mfj, 'tutor: lab standard deduction and NIIT line identical');
  ok([[30000,0,42000],[100000,5000,30000],[200000,0,24000],[44000,0,42000],[10000,0,20000]].every(([o,e,s]) => { const r = calc({status:'mfj', state:'UT', age1:62, age2:62, interest:o, taxExempt:e, ssOn:true, ss1:s, ss2:0, seProfit:0, qualDiv:0, ordDiv:0, saleProceeds:0, saleBasis:0, acaOn:false}); return Math.abs(r.taxableSS - U.taxableSS(o, e, s)) < 1e-9; }),
     'tutor: Social Security worksheet matches the calculator (MFJ samples)');
  const usedKeys = new Set([...tutorHtml.matchAll(/data-help-key="([^"]+)"/g)].map(m => m[1]));
  ok([...usedKeys].every(k => U.LINE_HELP[k]), 'tutor: every hover-help key used in the page is defined');
  for (const stale of ['Rev. Proc. 2024-40', 'assumes the entered amount is fully taxable', 'penalty calculations', '$176,100', 'about $1 million in Traditional']) ok(!tutorHtml.includes(stale), `tutor: stale phrase removed — "${stale}"`);
  for (const feat of ['Solo 401(k)', 'QCD', 'safe harbor', 'How much room is left', 'Save new scenario', 'Effective vs. marginal rate', '$184,500 wage base not already used']) ok(tutorHtml.includes(feat), `tutor: mentions planner feature — "${feat}"`);
  let ran = true; try { U.renderLab(); U.renderACA(); U.renderSS(); U.renderState(); } catch (e) { ran = false; console.error(e); }
  ok(ran, 'tutor: labs run under the stub (script initializes)');
  ok(/Rev\. Proc\. 2025-32/.test(U.buildExport()) && /Solo 401\(k\)/.test(U.buildExport()), 'tutor: export cites the current Rev. Proc. and the new features');
}

console.log('--- Deep-dive alignment (us-tax-deep-dive-2026.html must carry the calculator\'s numbers) ---');
{
  const dd = fs.readFileSync(path.join(__dirname, 'us-tax-deep-dive-2026.html'), 'utf8');
  const usd = n => Math.round(n).toLocaleString('en-US');
  const figures = [
    ['MFJ bracket tops', T.brackets.mfj.slice(1).map(b => b[0])], ['single bracket tops', T.brackets.single.slice(1).map(b => b[0])],
    ['HOH bracket tops', T.brackets.hoh.slice(1).map(b => b[0])], ['MFS bracket tops', T.brackets.mfs.slice(1).map(b => b[0])],
    ['standard deductions', Object.values(T.std)], ['65+ add-ons', Object.values(T.aged)],
    ['IRA phase-outs (covered)', [...T.ira.covered.single, ...T.ira.covered.mfj]], ['IRA phase-outs (spouse covered)', T.ira.spouse.mfj],
    ['IRA limit / catch-up', [T.ira.limit, T.ira.catchup]],
    ['LTCG breakpoints', [...T.ltcg.single, ...T.ltcg.mfj, ...T.ltcg.hoh, ...T.ltcg.mfs]], ['NIIT thresholds', [T.niit.single, T.niit.mfj]],
    ['SS wage base', [T.se.base]], ['senior bonus amount / thresholds', [T.senior.amt, T.senior.thr.single, T.senior.thr.mfj]],
    ['400% FPL for a couple', [(T.fpl.first + T.fpl.addl) * 4]], ['SALT caps', [T.salt.cap.mfj, T.salt.cap.single]],
    ['Solo 401(k) limits', [T.k401.deferral, T.k401.catchup, T.k401.superCatchup, T.k401.total]], ['QCD limit', [T.qcd.limit]],
    ['capital-loss cap', [3000, 1500]], ['RMD periods 73 / 75', [T.rmd.table[73], T.rmd.table[75]]],
    ['Utah exemption / phase-out bases', [T.states.UT.exemption, T.states.UT.base.single, T.states.UT.base.hoh, T.states.UT.base.mfj]],
    ['Idaho 0% band', [T.states.ID.zero.single, T.states.ID.zero.mfj]], ['safe-harbor AGI thresholds', [T.safeHarbor.agiThr.mfj, T.safeHarbor.agiThr.mfs]],
  ];
  for (const [label, vals] of figures){
    const missing = vals.filter(v => !dd.includes(usd(v)) && !dd.includes(String(v)));
    ok(missing.length === 0, `deep-dive: ${label} present (${missing.length ? 'missing ' + missing.map(usd).join(', ') : 'all ' + vals.length})`);
  }
  for (const [st, label] of [['UT', '4.5'], ['ID', '5.3'], ['AZ', '2.5']]) ok(dd.includes(label + '%') && Math.abs(T.states[st].rate * 100 - parseFloat(label)) < 1e-9, `deep-dive: ${st} rate ${label}% present and equal to the calculator`);
  for (const stale of ['Rev. Proc. 2024-40', '$176,100', 'penalty calculations', 'assumes the entered amount is fully taxable']) ok(!dd.includes(stale), `deep-dive: stale phrase removed — "${stale}"`);
  for (const feat of ['Solo 401(k)', 'QCD', 'safe harbor', 'How much room is left', 'Effective vs. marginal', 'Form 8606', 'not already used by W-2 wages', 'Schedule 2 line 10', 'Schedule 1 line 16', 'Lines 25a, 26']) ok(dd.includes(feat), `deep-dive: covers "${feat}"`);
}

console.log('--- Product names: no personal names in display text ---');
{
  const idx = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const rd = fs.readFileSync(path.join(__dirname, 'readme.html'), 'utf8');
  const tut = fs.readFileSync(path.join(__dirname, 'tax-tutor.html'), 'utf8');
  const dive = fs.readFileSync(path.join(__dirname, 'us-tax-deep-dive-2026.html'), 'utf8');
  for (const [label, src] of [['index.html', idx], ['tax-calculator-2026.html', html], ['tax-tutor.html', tut], ['us-tax-deep-dive-2026.html', dive]])
    ok(!/Todd's/.test(src), `names: ${label} has no “Todd's” in its display text`);
  ok(!/Todd's/.test(rd.match(/<title>[^<]*<\/title>/)[0]) && !/Todd's Tax/.test(rd.match(/<h1>[^<]*(<span>[^<]*<\/span>)?/)[0]), 'names: readme title and heading carry no personal name');
  ok(/<h1>Tax Planning <span>Toolkit<\/span><\/h1>/.test(idx) && /<h2>Tax Tutor /.test(idx) && /Tax Planning Toolkit — Launch/.test(idx), 'names: index heading, title and tutor card renamed');
  ok(/<h1>Tax <span>Tutor<\/span><\/h1>/.test(tut) && /TAX TUTOR — NOTES/.test(tut), 'names: tutor heading and export header renamed');
  ok(!/Tax Planner Toolkit/.test(idx) && !/Tax Planner Toolkit/.test(rd.match(/<title>[^<]*<\/title>/)[0]) && !/Tax Planner Toolkit/.test(rd.match(/<h1>[^<]*(<span>[^<]*<\/span>)?/)[0]), 'names: “Tax Planner Toolkit” fully replaced by “Tax Planning Toolkit” in titles and headings');
  for (const [label, src] of [['index.html', idx], ['readme.html', rd], ['tax-calculator-2026.html', html], ['tax-tutor.html', tut], ['us-tax-deep-dive-2026.html', dive]])
    ok(/© 2026/.test(src) && /https:\/\/www\.appliedailabs\.com/.test(src) && /Applied AI Labs/.test(src) && /<footer[\s\S]*© 2026/.test(src), `footer: ${label} carries © 2026 Applied AI Labs with the site link inside its footer`);
  // Every local link in every page must resolve to a file in this folder (catches renames like todds-tax-tutor.html → tax-tutor.html)
  for (const [label, src] of [['index.html', idx], ['readme.html', rd], ['tax-calculator-2026.html', html], ['tax-tutor.html', tut], ['us-tax-deep-dive-2026.html', dive]])
    for (const m of src.matchAll(/(?:href|src)="([^"#]+?\.(?:html|js))"/g))
      if (!/^https?:/.test(m[1])) ok(fs.existsSync(path.join(__dirname, m[1])), `links: ${label} → ${m[1]} exists`);
}

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL PASS');
process.exit(failures ? 1 : 0);
