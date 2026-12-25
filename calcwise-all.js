/*!
 * Calcwise v1.0.0 — Complete 204-Calculator Hub
 * Self-contained, zero-dependency, offline-capable IIFE bundle.
 * Exposes only window.Calcwise.
 */
(function (globalScope) {
'use strict';

/* ===== src/helpers.js ===== */
// Shared pure helpers for Calcwise calculators (browser + Node VM safe, zero dependencies)

const COLORS = [
  '#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
  '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#6366f1'
];

function num(v, fallback = 0) {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : fallback;
}

function clamp(v, min, max) {
  return Math.min(Math.max(v, min), max);
}

function roundTo(v, decimals = 2) {
  if (!Number.isFinite(v)) return 0;
  const p = Math.pow(10, decimals);
  return Math.round((v + Number.EPSILON) * p) / p;
}

function safeFinite(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

function fmtNum(v, decimals = 2) {
  if (!Number.isFinite(v)) return '0';
  const abs = Math.abs(v);
  if (abs !== 0 && (abs >= 1e12 || abs < 1e-6)) {
    return v.toExponential(Math.min(Math.max(decimals, 2), 6));
  }
  return v.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals
  });
}

function fmtFixed(v, decimals = 2) {
  if (!Number.isFinite(v)) return (0).toFixed(decimals);
  return v.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function fmtMoney(v, symbol = '$', decimals = 2) {
  if (!Number.isFinite(v)) return `${symbol}0.00`;
  const sign = v < 0 ? '-' : '';
  return `${sign}${symbol}${Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;
}

function fmtPct(v, decimals = 2) {
  if (!Number.isFinite(v)) return '0%';
  return `${roundTo(v, decimals).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals
  })}%`;
}

function fmtInt(v) {
  if (!Number.isFinite(v)) return '0';
  return Math.round(v).toLocaleString('en-US');
}

function fmtDuration(seconds) {
  const s = Math.max(0, Math.round(safeFinite(seconds)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function parseNumberList(str) {
  if (Array.isArray(str)) return str.map(x => num(x, NaN)).filter(Number.isFinite);
  return String(str ?? '')
    .split(/[\s,;]+/)
    .map(t => t.trim())
    .filter(Boolean)
    .map(t => Number(t))
    .filter(Number.isFinite);
}

// Standard loan payment (monthly or periodic)
function pmt(principal, periodicRate, periods) {
  const P = num(principal);
  const r = num(periodicRate);
  const n = num(periods);
  if (n <= 0 || P <= 0) return 0;
  if (Math.abs(r) < 1e-12) return P / n;
  const f = Math.pow(1 + r, n);
  return P * (r * f) / (f - 1);
}

// Present value of an annuity
function pvAnnuity(payment, periodicRate, periods) {
  const C = num(payment);
  const r = num(periodicRate);
  const n = num(periods);
  if (n <= 0) return 0;
  if (Math.abs(r) < 1e-12) return C * n;
  return C * (1 - Math.pow(1 + r, -n)) / r;
}

// Future value of an annuity + lump sum
function fvCompound(pv, pmtAmt, periodicRate, periods, due = false) {
  const P = num(pv);
  const C = num(pmtAmt);
  const r = num(periodicRate);
  const n = num(periods);
  if (n <= 0) return P;
  if (Math.abs(r) < 1e-12) return P + C * n;
  const f = Math.pow(1 + r, n);
  const ann = C * ((f - 1) / r) * (due ? (1 + r) : 1);
  return P * f + ann;
}

// Solve monthly interest rate given P, monthly payment, n months via bisection
function solveRate(principal, payment, periods) {
  if (principal <= 0 || payment <= 0 || periods <= 0) return 0;
  if (payment * periods <= principal) return 0;
  let lo = 0;
  let hi = 1; // 100% per period
  while (pmt(principal, hi, periods) < payment && hi < 10) hi *= 2;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (pmt(principal, mid, periods) > payment) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

// Build amortization schedule (returns yearly summary + first N months + totals)
function buildAmortization(principal, annualRatePct, months, extraMonthly = 0, startYear = 2026) {
  const P = Math.max(0, num(principal));
  const r = Math.max(0, num(annualRatePct)) / 100 / 12;
  const n = Math.max(1, Math.round(num(months)));
  const extra = Math.max(0, num(extraMonthly));
  const basePay = pmt(P, r, n);
  let bal = P;
  let totalInterest = 0;
  let totalPaid = 0;
  let actualMonths = 0;
  const yearly = [];
  const sample = [];
  let yrInt = 0;
  let yrPrin = 0;
  for (let m = 1; m <= n && bal > 0.005; m++) {
    const interest = bal * r;
    let princ = basePay - interest + extra;
    if (princ > bal) princ = bal;
    const paid = princ + interest;
    bal = Math.max(0, bal - princ);
    totalInterest += interest;
    totalPaid += paid;
    yrInt += interest;
    yrPrin += princ;
    actualMonths = m;
    if (m <= 12 || (m % 12 === 0 && m <= 60)) {
      sample.push([m, fmtMoney(paid), fmtMoney(princ), fmtMoney(interest), fmtMoney(bal)]);
    }
    if (m % 12 === 0 || bal <= 0.005 || m === n) {
      const yrIndex = Math.ceil(m / 12);
      yearly.push({
        year: startYear + yrIndex - 1,
        yearNum: yrIndex,
        principal: yrPrin,
        interest: yrInt,
        balance: bal
      });
      yrInt = 0;
      yrPrin = 0;
    }
  }
  return { basePayment: basePay, totalInterest, totalPaid, months: actualMonths, yearly, sample };
}

// Compute NPV and IRR (Newton + bisection fallback)
function npv(rate, cashflows) {
  return cashflows.reduce((sum, cf, t) => sum + cf / Math.pow(1 + rate, t), 0);
}

function solveIRR(cashflows) {
  const hasPos = cashflows.some(c => c > 0);
  const hasNeg = cashflows.some(c => c < 0);
  if (!hasPos || !hasNeg) return NaN;
  let r = 0.1;
  for (let i = 0; i < 60; i++) {
    let f = 0;
    let df = 0;
    for (let t = 0; t < cashflows.length; t++) {
      const denom = Math.pow(1 + r, t);
      f += cashflows[t] / denom;
      if (t > 0) df -= t * cashflows[t] / (denom * (1 + r));
    }
    if (Math.abs(f) < 1e-8) return r;
    if (Math.abs(df) < 1e-12) break;
    const next = r - f / df;
    if (!Number.isFinite(next) || next <= -0.999) break;
    r = next;
  }
  // Bisection fallback
  let lo = -0.95;
  let hi = 5;
  let flo = npv(lo, cashflows);
  let fhi = npv(hi, cashflows);
  if (flo * fhi > 0) {
    hi = 50;
    fhi = npv(hi, cashflows);
    if (flo * fhi > 0) return NaN;
  }
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    const fm = npv(mid, cashflows);
    if (Math.abs(fm) < 1e-8) return mid;
    if (flo * fm < 0) { hi = mid; fhi = fm; }
    else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}

// Normal distribution PDF, CDF (Abramowitz & Stegun), and inverse CDF (Beasley-Springer/Moro approx)
function normalPDF(x) {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

function erf(x) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sign * y;
}

function normalCDF(x) {
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

function invNormalCDF(p) {
  const q = clamp(p, 1e-12, 1 - 1e-12);
  // Peter John Acklam rational approximation
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const plow = 0.02425;
  const phigh = 1 - plow;
  if (q < plow) {
    const r = Math.sqrt(-2 * Math.log(q));
    return (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1);
  }
  if (q <= phigh) {
    const u = q - 0.5;
    const r = u * u;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * u / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const r = Math.sqrt(-2 * Math.log(1 - q));
  return -(((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1);
}

// Factorial & combinatorics
function factorial(n) {
  const k = Math.floor(n);
  if (k < 0) return NaN;
  if (k > 170) return Infinity;
  let res = 1;
  for (let i = 2; i <= k; i++) res *= i;
  return res;
}

function nCr(n, r) {
  n = Math.floor(n); r = Math.floor(r);
  if (r < 0 || r > n || n < 0) return 0;
  if (r === 0 || r === n) return 1;
  r = Math.min(r, n - r);
  let res = 1;
  for (let i = 1; i <= r; i++) {
    res = res * (n - r + i) / i;
  }
  return Math.round(res);
}

function nPr(n, r) {
  n = Math.floor(n); r = Math.floor(r);
  if (r < 0 || r > n || n < 0) return 0;
  let res = 1;
  for (let i = 0; i < r; i++) res *= (n - i);
  return res;
}

function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

function lcm(a, b) {
  const x = Math.abs(Math.round(a));
  const y = Math.abs(Math.round(b));
  if (x === 0 || y === 0) return 0;
  return (x / gcd(x, y)) * y;
}

function primeFactors(n) {
  let numVal = Math.abs(Math.floor(n));
  const factors = [];
  if (numVal < 2) return factors;
  while (numVal % 2 === 0) { factors.push(2); numVal /= 2; }
  for (let d = 3; d * d <= numVal; d += 2) {
    while (numVal % d === 0) { factors.push(d); numVal /= d; }
  }
  if (numVal > 1) factors.push(numVal);
  return factors;
}

function getDivisors(n) {
  const x = Math.abs(Math.floor(n));
  if (x < 1) return [];
  const low = [];
  const high = [];
  const cap = Math.min(Math.floor(Math.sqrt(x)), 100000);
  for (let i = 1; i <= cap; i++) {
    if (x % i === 0) {
      low.push(i);
      if (i !== x / i) high.push(x / i);
    }
  }
  return low.concat(high.reverse());
}

// Fraction reduction
function reduceFraction(n, d) {
  if (d === 0) return [0, 1];
  const sign = d < 0 ? -1 : 1;
  const nn = Math.round(n * sign);
  const dd = Math.round(d * sign);
  const g = gcd(nn, dd) || 1;
  return [nn / g, dd / g];
}

// Safe recursive-descent math expression evaluator (NO eval / NO Function)
function evalMathExpr(expr, angleMode = 'deg') {
  const raw = String(expr ?? '').trim()
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/gi, 'pi');
  if (!raw) throw new Error('Enter an expression.');

  const tokens = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let s = '';
      while (i < raw.length && /[0-9.]/.test(raw[i])) s += raw[i++];
      if (i < raw.length && (raw[i] === 'e' || raw[i] === 'E')) {
        const next = raw[i + 1];
        if (/[0-9+-]/.test(next || '')) {
          s += raw[i++];
          if (raw[i] === '+' || raw[i] === '-') s += raw[i++];
          while (i < raw.length && /[0-9]/.test(raw[i])) s += raw[i++];
        }
      }
      const val = Number(s);
      if (!Number.isFinite(val)) throw new Error(`Invalid number: ${s}`);
      tokens.push({ t: 'num', v: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < raw.length && /[a-zA-Z0-9_]/.test(raw[i])) id += raw[i++];
      tokens.push({ t: 'id', v: id.toLowerCase() });
      continue;
    }
    if ('+-*/^()%!'.includes(ch)) {
      tokens.push({ t: 'op', v: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character: "${ch}"`);
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const eat = () => tokens[pos++];
  const toRad = x => angleMode === 'deg' ? x * Math.PI / 180 : x;
  const fromRad = x => angleMode === 'deg' ? x * 180 / Math.PI : x;

  const funcs = {
    sin: x => Math.sin(toRad(x)),
    cos: x => Math.cos(toRad(x)),
    tan: x => Math.tan(toRad(x)),
    asin: x => fromRad(Math.asin(x)),
    acos: x => fromRad(Math.acos(x)),
    atan: x => fromRad(Math.atan(x)),
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    sqrt: Math.sqrt,
    cbrt: Math.cbrt,
    abs: Math.abs,
    ln: Math.log,
    log: Math.log10,
    log10: Math.log10,
    log2: Math.log2,
    exp: Math.exp,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    fact: factorial
  };

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = eat().v;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv() {
    let left = parseUnary();
    while (peek()) {
      const tk = peek();
      if (tk.t === 'op' && (tk.v === '*' || tk.v === '/')) {
        eat();
        const right = parseUnary();
        if (tk.v === '/') {
          if (right === 0) throw new Error('Division by zero.');
          left /= right;
        } else left *= right;
      } else if (tk.t === 'num' || tk.t === 'id' || (tk.t === 'op' && tk.v === '(')) {
        // Implicit multiplication (e.g. 2pi, 3(4+1))
        left *= parseUnary();
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = eat().v;
      const v = parseUnary();
      return op === '-' ? -v : v;
    }
    return parsePow();
  }

  function parsePow() {
    let base = parsePostfix();
    if (peek() && peek().t === 'op' && peek().v === '^') {
      eat();
      const exp = parseUnary();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parsePostfix() {
    let val = parsePrimary();
    while (peek() && peek().t === 'op' && (peek().v === '!' || peek().v === '%')) {
      const op = eat().v;
      val = op === '!' ? factorial(val) : val / 100;
    }
    return val;
  }

  function parsePrimary() {
    const tk = peek();
    if (!tk) throw new Error('Unexpected end of expression.');
    if (tk.t === 'num') { eat(); return tk.v; }
    if (tk.t === 'op' && tk.v === '(') {
      eat();
      const val = parseAddSub();
      if (!peek() || peek().t !== 'op' || peek().v !== ')') throw new Error('Missing closing parenthesis.');
      eat();
      return val;
    }
    if (tk.t === 'id') {
      eat();
      if (tk.v === 'pi') return Math.PI;
      if (tk.v === 'e') return Math.E;
      if (tk.v === 'phi') return (1 + Math.sqrt(5)) / 2;
      if (funcs[tk.v]) {
        if (!peek() || peek().t !== 'op' || peek().v !== '(') throw new Error(`Expected "(" after ${tk.v}.`);
        eat();
        const arg = parseAddSub();
        if (!peek() || peek().t !== 'op' || peek().v !== ')') throw new Error(`Missing ")" after ${tk.v}(...).`);
        eat();
        return funcs[tk.v](arg);
      }
      throw new Error(`Unknown identifier: "${tk.v}"`);
    }
    throw new Error(`Unexpected token: "${tk.v}"`);
  }

  const result = parseAddSub();
  if (pos < tokens.length) throw new Error(`Unexpected token: "${tokens[pos].v}"`);
  if (!Number.isFinite(result)) throw new Error('Result is undefined or infinite.');
  return result;
}

// Date helpers (UTC-safe to avoid DST off-by-one)
function parseISODate(str, fallback = '2026-01-01') {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str ?? '').trim());
  const src = m ? m : /^(\d{4})-(\d{2})-(\d{2})$/.exec(fallback);
  return new Date(Date.UTC(Number(src[1]), Number(src[2]) - 1, Number(src[3])));
}

function formatISODate(d) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function formatReadableDate(d) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return `${days[d.getUTCDay()]}, ${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

function addDaysUTC(d, days) {
  return new Date(d.getTime() + days * 86400000);
}

function diffDaysUTC(d1, d2) {
  return Math.round((d2.getTime() - d1.getTime()) / 86400000);
}

function dateYMD(dStart, dEnd) {
  let a = dStart, b = dEnd, sign = 1;
  if (b < a) { a = dEnd; b = dStart; sign = -1; }
  let years = b.getUTCFullYear() - a.getUTCFullYear();
  let months = b.getUTCMonth() - a.getUTCMonth();
  let days = b.getUTCDate() - a.getUTCDate();
  if (days < 0) {
    months--;
    const prevMonth = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), 0));
    days += prevMonth.getUTCDate();
  }
  if (months < 0) { years--; months += 12; }
  return { years, months, days, sign, totalDays: diffDaysUTC(a, b) };
}

// Compute stats for numeric array
function calcStats(arr) {
  const n = arr.length;
  if (n === 0) return null;
  const sorted = arr.slice().sort((a, b) => a - b);
  const sum = arr.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const mid = Math.floor(n / 2);
  const median = n % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const min = sorted[0];
  const max = sorted[n - 1];
  const range = max - min;
  const ss = arr.reduce((a, x) => a + (x - mean) * (x - mean), 0);
  const popVar = ss / n;
  const sampVar = n > 1 ? ss / (n - 1) : 0;
  const freq = new Map();
  let maxFreq = 0;
  for (const x of arr) {
    const f = (freq.get(x) || 0) + 1;
    freq.set(x, f);
    if (f > maxFreq) maxFreq = f;
  }
  const modes = maxFreq > 1 ? [...freq.entries()].filter(([, f]) => f === maxFreq).map(([v]) => v) : [];
  const q1 = sorted[Math.floor((n - 1) * 0.25)];
  const q3 = sorted[Math.floor((n - 1) * 0.75)];
  const geo = arr.every(x => x > 0) ? Math.exp(arr.reduce((a, x) => a + Math.log(x), 0) / n) : NaN;
  return {
    n, sorted, sum, mean, median, modes, maxFreq, min, max, range,
    popVar, sampVar, popSD: Math.sqrt(popVar), sampSD: Math.sqrt(sampVar),
    q1, q3, iqr: q3 - q1, geo
  };
}

// US 2025 Federal income tax progressive brackets helper
const US_TAX_BRACKETS = {
  single: [
    [11925, 0.10], [48475, 0.12], [103350, 0.22], [197300, 0.24],
    [250525, 0.32], [626350, 0.35], [Infinity, 0.37]
  ],
  married: [
    [23850, 0.10], [96950, 0.12], [206700, 0.22], [394600, 0.24],
    [501050, 0.32], [751600, 0.35], [Infinity, 0.37]
  ],
  hoh: [
    [17000, 0.10], [64850, 0.12], [103350, 0.22], [197300, 0.24],
    [250500, 0.32], [626350, 0.35], [Infinity, 0.37]
  ]
};
const US_STD_DEDUCTION = { single: 15000, married: 30000, hoh: 22500 };

function calcUSFederalTax(taxableIncome, status = 'single') {
  const brackets = US_TAX_BRACKETS[status] || US_TAX_BRACKETS.single;
  let tax = 0;
  let prev = 0;
  let marginal = 0.10;
  const rows = [];
  for (const [cap, rate] of brackets) {
    if (taxableIncome <= prev) break;
    const slice = Math.min(taxableIncome, cap) - prev;
    const sliceTax = slice * rate;
    tax += sliceTax;
    marginal = rate;
    rows.push([`${fmtPct(rate * 100, 0)}`, `${fmtMoney(prev, '$', 0)} – ${cap === Infinity ? '∞' : fmtMoney(cap, '$', 0)}`, fmtMoney(slice, '$', 0), fmtMoney(sliceTax)]);
    prev = cap;
  }
  return { tax, marginal, rows };
}

// Parse matrix string like "1, 2; 3, 4"
function parseMatrix(str) {
  const rows = String(str ?? '').trim().split(/[;\n]+/).map(r => r.trim()).filter(Boolean);
  if (!rows.length) return null;
  const mat = rows.map(r => r.split(/[,\s]+/).map(Number).filter(Number.isFinite));
  const cols = mat[0].length;
  if (cols === 0 || mat.some(r => r.length !== cols)) return null;
  return mat;
}

function formatMatrix(mat) {
  return mat.map(r => '[ ' + r.map(v => fmtNum(v, 3)).join(', ') + ' ]').join('\n');
}

function errResult(msg) {
  return { error: msg, primary: { label: 'Error', value: '—', raw: 0 }, metrics: [], details: [msg], chart: null, table: null };
}

function okResult(primary, metrics = [], details = [], chart = null, table = null, copyText = '') {
  return { error: null, primary, metrics, details, chart, table, copyText };
}

// Deterministic hash (used for Love Calculator)
function simpleHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Reference FX rates relative to 1 USD (bundled offline snapshot, manual override supported)
const FX_RATES = {
  USD: 1, EUR: 0.92, GBP: 0.79, JPY: 154.5, CAD: 1.39, AUD: 1.54, CHF: 0.88,
  CNY: 7.24, INR: 84.4, MXN: 20.1, BRL: 5.78, KRW: 1395, SGD: 1.34, HKD: 7.78,
  SEK: 10.75, NOK: 10.95, DKK: 6.86, NZD: 1.68, ZAR: 18.1, TRY: 34.4, PLN: 4.03,
  THB: 34.6, IDR: 15850, MYR: 4.44, PHP: 58.6, VND: 25350, AED: 3.6725, SAR: 3.75,
  EGP: 49.4, MAD: 9.95
};

const FX_OPTIONS = Object.keys(FX_RATES).map(c => ({ value: c, label: c }));

// Make sure exported/shared in module context


/* ===== src/categories.js ===== */
// 7 calculator categories matching the exact 204-calculator specification

const CATEGORIES = [
  {
    id: 'real-estate',
    name: 'Real Estate & Mortgage',
    shortName: 'Real Estate',
    count: 16,
    color: '#2563eb',
    icon: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'
  },
  {
    id: 'loans-credit',
    name: 'Loans, Debt & Credit',
    shortName: 'Loans & Debt',
    count: 17,
    color: '#0ea5e9',
    icon: '<rect x="2.5" y="5" width="19" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2.5 10h19M7 15h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
  },
  {
    id: 'investment-business',
    name: 'Investment, Interest & Business',
    shortName: 'Investing',
    count: 22,
    color: '#10b981',
    icon: '<path d="M3 17l6-6 4 4 7.5-8M15 7h5.5v5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'
  },
  {
    id: 'retirement-tax',
    name: 'Retirement, Tax, Income & Budget',
    shortName: 'Tax & Budget',
    count: 20,
    color: '#8b5cf6',
    icon: '<path d="M12 3v18M16.5 7.5c0-1.93-2.01-3.5-4.5-3.5S7.5 5.57 7.5 7.5s2.01 3 4.5 3 4.5 1.07 4.5 3.5-2.01 3.5-4.5 3.5-4.5-1.57-4.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
  },
  {
    id: 'fitness-health',
    name: 'Fitness & Health',
    shortName: 'Health',
    count: 31,
    color: '#ef4444',
    icon: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'
  },
  {
    id: 'math',
    name: 'Math',
    shortName: 'Math',
    count: 44,
    color: '#f59e0b',
    icon: '<rect x="4" y="3" width="16" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
  },
  {
    id: 'utilities',
    name: 'Other Utilities',
    shortName: 'Utilities',
    count: 54,
    color: '#06b6d4',
    icon: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'
  }
];


/* ===== src/tools/real-estate.js ===== */
// Real Estate & Mortgage (16 calculators)
const TOOLS_REAL_ESTATE = [
  {
    slug: 'mortgage-calculator',
    name: 'Mortgage Calculator',
    category: 'real-estate',
    shortDesc: 'Estimate monthly mortgage payments including principal, interest, property tax, insurance, PMI, and HOA.',
    keywords: ['home loan', 'piti', 'house payment', 'pmi', 'hoa'],
    assumptions: 'Fixed-rate mortgage with monthly compounding. PMI applies automatically when down payment is under 20%.',
    inputs: [
      { id: 'homePrice', label: 'Home Price', type: 'number', default: 400000, min: 1000, step: 1000, unit: '$' },
      { id: 'downPayment', label: 'Down Payment', type: 'number', default: 80000, min: 0, step: 1000, unit: '$' },
      { id: 'rate', label: 'Interest Rate (APR)', type: 'number', default: 6.5, min: 0, max: 30, step: 0.05, unit: '%' },
      { id: 'termYears', label: 'Loan Term', type: 'number', default: 30, min: 1, max: 50, step: 1, unit: 'yrs' },
      { id: 'propertyTax', label: 'Annual Property Tax', type: 'number', default: 4800, min: 0, step: 100, unit: '$/yr' },
      { id: 'insurance', label: 'Home Insurance', type: 'number', default: 1500, min: 0, step: 50, unit: '$/yr' },
      { id: 'hoa', label: 'Monthly HOA Fee', type: 'number', default: 0, min: 0, step: 10, unit: '$/mo' },
      { id: 'pmiRate', label: 'PMI Rate (if <20% down)', type: 'number', default: 0.5, min: 0, max: 5, step: 0.05, unit: '%' }
    ],
    compute(v) {
      const price = num(v.homePrice);
      const down = clamp(num(v.downPayment), 0, price);
      const loan = Math.max(0, price - down);
      const months = Math.max(1, Math.round(num(v.termYears) * 12));
      const r = Math.max(0, num(v.rate));
      if (price <= 0) return errResult('Home price must be greater than 0.');
      const amort = buildAmortization(loan, r, months);
      const pi = amort.basePayment;
      const taxMo = Math.max(0, num(v.propertyTax)) / 12;
      const insMo = Math.max(0, num(v.insurance)) / 12;
      const hoaMo = Math.max(0, num(v.hoa));
      const ltv = price > 0 ? loan / price : 0;
      const pmiMo = ltv > 0.8 ? (loan * Math.max(0, num(v.pmiRate)) / 100) / 12 : 0;
      const totalMo = pi + taxMo + insMo + hoaMo + pmiMo;
      return okResult(
        { label: 'Total Monthly Payment', value: fmtMoney(totalMo), raw: totalMo, unit: '/month' },
        [
          { label: 'Principal & Interest', value: fmtMoney(pi), raw: pi },
          { label: 'Loan Amount', value: fmtMoney(loan, '$', 0), raw: loan },
          { label: 'Total Interest', value: fmtMoney(amort.totalInterest, '$', 0), raw: amort.totalInterest },
          { label: 'Down Payment %', value: fmtPct((down / price) * 100, 1), raw: (down / price) * 100 },
          { label: 'Property Tax / mo', value: fmtMoney(taxMo), raw: taxMo },
          { label: 'Insurance / mo', value: fmtMoney(insMo), raw: insMo },
          { label: 'PMI / mo', value: fmtMoney(pmiMo), raw: pmiMo },
          { label: 'Total Cost (P&I + Down)', value: fmtMoney(amort.totalPaid + down, '$', 0), raw: amort.totalPaid + down }
        ],
        [`LTV ratio is ${fmtPct(ltv * 100, 1)}.`, pmiMo > 0 ? 'PMI applies because LTV exceeds 80%.' : 'No PMI required (20%+ down payment).'],
        {
          type: 'donut',
          title: 'Monthly Payment Breakdown',
          items: [
            { label: 'Principal & Interest', value: roundTo(pi, 2), color: COLORS[0] },
            { label: 'Property Tax', value: roundTo(taxMo, 2), color: COLORS[1] },
            { label: 'Insurance', value: roundTo(insMo, 2), color: COLORS[2] },
            { label: 'PMI', value: roundTo(pmiMo, 2), color: COLORS[3] },
            { label: 'HOA', value: roundTo(hoaMo, 2), color: COLORS[4] }
          ].filter(x => x.value > 0)
        },
        {
          title: 'Yearly Amortization Summary',
          columns: ['Year', 'Principal Paid', 'Interest Paid', 'Ending Balance'],
          rows: amort.yearly.slice(0, 30).map(y => [y.yearNum, fmtMoney(y.principal, '$', 0), fmtMoney(y.interest, '$', 0), fmtMoney(y.balance, '$', 0)])
        }
      );
    }
  },
  {
    slug: 'house-affordability-calculator',
    name: 'House Affordability Calculator',
    category: 'real-estate',
    shortDesc: 'Calculate how much house you can afford using the 28/36 debt-to-income rule.',
    keywords: ['how much house', 'buying budget', '28/36 rule', 'dti'],
    assumptions: 'Uses conservative front-end (28%) and back-end (36%) DTI limits against gross monthly income.',
    inputs: [
      { id: 'annualIncome', label: 'Gross Annual Income', type: 'number', default: 110000, min: 1000, step: 1000, unit: '$/yr' },
      { id: 'monthlyDebts', label: 'Monthly Debt Payments', type: 'number', default: 500, min: 0, step: 50, unit: '$/mo' },
      { id: 'downPayment', label: 'Down Payment Cash', type: 'number', default: 60000, min: 0, step: 1000, unit: '$' },
      { id: 'rate', label: 'Mortgage Interest Rate', type: 'number', default: 6.5, min: 0, max: 25, step: 0.05, unit: '%' },
      { id: 'termYears', label: 'Loan Term', type: 'number', default: 30, min: 5, max: 40, step: 1, unit: 'yrs' },
      { id: 'taxInsPct', label: 'Tax & Insurance (% of Home/yr)', type: 'number', default: 1.5, min: 0, max: 8, step: 0.1, unit: '%' },
      { id: 'frontDti', label: 'Front-End DTI Limit', type: 'number', default: 28, min: 10, max: 50, step: 1, unit: '%' },
      { id: 'backDti', label: 'Back-End DTI Limit', type: 'number', default: 36, min: 15, max: 60, step: 1, unit: '%' }
    ],
    compute(v) {
      const incomeMo = Math.max(0, num(v.annualIncome)) / 12;
      if (incomeMo <= 0) return errResult('Annual income must be positive.');
      const debts = Math.max(0, num(v.monthlyDebts));
      const down = Math.max(0, num(v.downPayment));
      const maxHousing = Math.max(0, Math.min(incomeMo * (num(v.frontDti) / 100), incomeMo * (num(v.backDti) / 100) - debts));
      const r = Math.max(0, num(v.rate)) / 100 / 12;
      const n = Math.max(1, Math.round(num(v.termYears) * 12));
      const tiFactor = Math.max(0, num(v.taxInsPct)) / 100 / 12;
      const pmtPerDollar = pmt(1, r, n);
      // maxHousing = (price - down)*pmtPerDollar + price*tiFactor
      const maxPrice = Math.max(0, (maxHousing + down * pmtPerDollar) / (pmtPerDollar + tiFactor));
      const loan = Math.max(0, maxPrice - down);
      const pi = pmt(loan, r, n);
      const ti = maxPrice * tiFactor;
      return okResult(
        { label: 'Max Affordable Home Price', value: fmtMoney(maxPrice, '$', 0), raw: maxPrice },
        [
          { label: 'Max Loan Amount', value: fmtMoney(loan, '$', 0), raw: loan },
          { label: 'Max Monthly Housing Budget', value: fmtMoney(maxHousing), raw: maxHousing },
          { label: 'Est. P&I / mo', value: fmtMoney(pi), raw: pi },
          { label: 'Est. Tax & Insurance / mo', value: fmtMoney(ti), raw: ti },
          { label: 'Down Payment %', value: fmtPct(maxPrice > 0 ? (down / maxPrice) * 100 : 0, 1), raw: maxPrice > 0 ? (down / maxPrice) * 100 : 0 },
          { label: 'Back-End DTI Used', value: fmtPct(((maxHousing + debts) / incomeMo) * 100, 1), raw: ((maxHousing + debts) / incomeMo) * 100 }
        ],
        [`Monthly gross income: ${fmtMoney(incomeMo)}. Debt payments reduce borrowing power by ${fmtMoney(debts)}/mo.`],
        {
          type: 'donut',
          title: 'Monthly Gross Income Allocation',
          items: [
            { label: 'P&I Payment', value: roundTo(pi, 2), color: COLORS[0] },
            { label: 'Tax & Insurance', value: roundTo(ti, 2), color: COLORS[1] },
            { label: 'Other Debts', value: roundTo(debts, 2), color: COLORS[3] },
            { label: 'Remaining Income', value: roundTo(Math.max(0, incomeMo - pi - ti - debts), 2), color: COLORS[5] }
          ]
        }
      );
    }
  },
  {
    slug: 'rent-calculator',
    name: 'Rent Calculator',
    category: 'real-estate',
    shortDesc: 'Determine a comfortable monthly rent budget based on your income, debts, and housing ratio.',
    keywords: ['rent affordability', '30% rule', 'apartment budget'],
    assumptions: 'Recommends keeping total housing costs between 25% and 35% of gross monthly income (30% default).',
    inputs: [
      { id: 'annualIncome', label: 'Gross Annual Income', type: 'number', default: 72000, min: 1000, step: 1000, unit: '$/yr' },
      { id: 'monthlyDebts', label: 'Monthly Debt Payments', type: 'number', default: 300, min: 0, step: 25, unit: '$/mo' },
      { id: 'utilities', label: 'Estimated Monthly Utilities', type: 'number', default: 180, min: 0, step: 10, unit: '$/mo' },
      { id: 'ratio', label: 'Target Income Ratio', type: 'number', default: 30, min: 10, max: 60, step: 1, unit: '%' }
    ],
    compute(v) {
      const moIncome = Math.max(0, num(v.annualIncome)) / 12;
      if (moIncome <= 0) return errResult('Annual income must be positive.');
      const debts = Math.max(0, num(v.monthlyDebts));
      const util = Math.max(0, num(v.utilities));
      const ratio = clamp(num(v.ratio), 5, 80) / 100;
      const targetHousing = moIncome * ratio;
      const recRent = Math.max(0, targetHousing - util);
      const lowRent = Math.max(0, moIncome * 0.25 - util);
      const highRent = Math.max(0, moIncome * 0.35 - util);
      const annualRent = recRent * 12;
      const leftover = moIncome - recRent - util - debts;
      return okResult(
        { label: 'Recommended Monthly Rent', value: fmtMoney(recRent, '$', 0), raw: recRent, unit: '/month' },
        [
          { label: 'Conservative (25%)', value: fmtMoney(lowRent, '$', 0), raw: lowRent },
          { label: 'Stretch (35%)', value: fmtMoney(highRent, '$', 0), raw: highRent },
          { label: 'Annual Rent Cost', value: fmtMoney(annualRent, '$', 0), raw: annualRent },
          { label: 'Total Housing (incl. Utilities)', value: fmtMoney(targetHousing, '$', 0), raw: targetHousing },
          { label: 'Pre-Tax Leftover / mo', value: fmtMoney(leftover, '$', 0), raw: leftover }
        ],
        [`Based on ${fmtMoney(moIncome, '$', 0)}/mo gross income and ${fmtPct(ratio * 100, 0)} housing guideline.`],
        {
          type: 'hbar',
          title: 'Rent Affordability Range',
          items: [
            { label: 'Conservative (25%)', value: roundTo(lowRent, 0), color: COLORS[1] },
            { label: `Target (${fmtPct(ratio * 100, 0)})`, value: roundTo(recRent, 0), color: COLORS[0] },
            { label: 'Stretch (35%)', value: roundTo(highRent, 0), color: COLORS[2] }
          ]
        }
      );
    }
  },
  {
    slug: 'real-estate-calculator',
    name: 'Real Estate Calculator',
    category: 'real-estate',
    shortDesc: 'Analyze a property investment purchase including appreciation, holding costs, and total ROI.',
    keywords: ['property return', 'home appreciation', 'flip', 'equity'],
    assumptions: 'Compounds property value annually and deducts buying, holding, and selling closing costs.',
    inputs: [
      { id: 'purchasePrice', label: 'Purchase Price', type: 'number', default: 350000, min: 1000, step: 1000, unit: '$' },
      { id: 'downPct', label: 'Down Payment %', type: 'number', default: 20, min: 0, max: 100, step: 1, unit: '%' },
      { id: 'rate', label: 'Mortgage Rate', type: 'number', default: 6.5, min: 0, max: 25, step: 0.05, unit: '%' },
      { id: 'years', label: 'Holding Period', type: 'number', default: 10, min: 1, max: 40, step: 1, unit: 'yrs' },
      { id: 'appreciation', label: 'Annual Appreciation', type: 'number', default: 4, min: -10, max: 25, step: 0.25, unit: '%' },
      { id: 'closingBuyPct', label: 'Buying Closing Costs', type: 'number', default: 3, min: 0, max: 15, step: 0.25, unit: '%' },
      { id: 'closingSellPct', label: 'Selling Costs', type: 'number', default: 6, min: 0, max: 15, step: 0.25, unit: '%' },
      { id: 'annualCosts', label: 'Annual Tax/Ins/Maint.', type: 'number', default: 6500, min: 0, step: 250, unit: '$/yr' }
    ],
    compute(v) {
      const price = num(v.purchasePrice);
      if (price <= 0) return errResult('Purchase price must be greater than 0.');
      const down = price * clamp(num(v.downPct), 0, 100) / 100;
      const loan = price - down;
      const buyCost = price * num(v.closingBuyPct) / 100;
      const yrs = Math.max(1, num(v.years));
      const futureVal = price * Math.pow(1 + num(v.appreciation) / 100, yrs);
      const sellCost = futureVal * num(v.closingSellPct) / 100;
      const r = Math.max(0, num(v.rate)) / 100 / 12;
      const nTotal = 360;
      const moPay = pmt(loan, r, nTotal);
      let bal = loan;
      let interestPaid = 0;
      const holdMonths = Math.min(Math.round(yrs * 12), nTotal);
      for (let m = 0; m < holdMonths; m++) {
        const intr = bal * r;
        const princ = Math.min(bal, moPay - intr);
        bal -= princ;
        interestPaid += intr;
      }
      const holdCosts = num(v.annualCosts) * yrs;
      const netProceeds = futureVal - sellCost - bal;
      const cashInvested = down + buyCost;
      const totalExpenses = cashInvested + interestPaid + (loan - bal) + holdCosts;
      const profit = netProceeds - (cashInvested + interestPaid + holdCosts + (loan - bal));
      const equityGain = netProceeds - cashInvested;
      const roi = cashInvested > 0 ? (equityGain / cashInvested) * 100 : 0;
      const totalProfit = futureVal - sellCost - price - buyCost - interestPaid - holdCosts;
      return okResult(
        { label: 'Projected Sale Value', value: fmtMoney(futureVal, '$', 0), raw: futureVal },
        [
          { label: 'Net Equity at Sale', value: fmtMoney(netProceeds, '$', 0), raw: netProceeds },
          { label: 'Initial Cash Invested', value: fmtMoney(cashInvested, '$', 0), raw: cashInvested },
          { label: 'Remaining Loan Balance', value: fmtMoney(bal, '$', 0), raw: bal },
          { label: 'Net Profit (After All Costs)', value: fmtMoney(totalProfit, '$', 0), raw: totalProfit },
          { label: 'Equity Return on Down+Close', value: fmtPct(roi, 1), raw: roi },
          { label: 'Total Interest Paid', value: fmtMoney(interestPaid, '$', 0), raw: interestPaid }
        ],
        [`Total carrying costs over ${yrs} years: ${fmtMoney(holdCosts, '$', 0)} (excluding mortgage payments).`],
        {
          type: 'bar',
          title: 'Sale Snapshot Comparison',
          items: [
            { label: 'Purchase', value: roundTo(price, 0), color: COLORS[4] },
            { label: 'Future Value', value: roundTo(futureVal, 0), color: COLORS[0] },
            { label: 'Loan Bal.', value: roundTo(bal, 0), color: COLORS[3] },
            { label: 'Net Equity', value: roundTo(Math.max(0, netProceeds), 0), color: COLORS[1] }
          ]
        }
      );
    }
  },
  {
    slug: 'va-mortgage-calculator',
    name: 'VA Mortgage Calculator',
    category: 'real-estate',
    shortDesc: 'Estimate VA home loan payments including the VA funding fee and zero-PMI savings.',
    keywords: ['veteran loan', 'va funding fee', 'military mortgage'],
    assumptions: 'VA loans do not require monthly PMI. Funding fee can be financed into the loan or waived if exempt.',
    inputs: [
      { id: 'homePrice', label: 'Home Price', type: 'number', default: 380000, min: 1000, step: 1000, unit: '$' },
      { id: 'downPayment', label: 'Down Payment', type: 'number', default: 0, min: 0, step: 1000, unit: '$' },
      { id: 'rate', label: 'Interest Rate', type: 'number', default: 6.0, min: 0, max: 25, step: 0.05, unit: '%' },
      { id: 'termYears', label: 'Loan Term', type: 'number', default: 30, min: 10, max: 40, step: 5, unit: 'yrs' },
      { id: 'useType', label: 'VA Loan Usage', type: 'select', default: 'first', options: [
        { value: 'first', label: 'First-Time Use' },
        { value: 'subsequent', label: 'Subsequent Use' },
        { value: 'exempt', label: 'Disabled Veteran (Exempt)' }
      ]},
      { id: 'propertyTax', label: 'Annual Property Tax', type: 'number', default: 4200, min: 0, step: 100, unit: '$/yr' },
      { id: 'insurance', label: 'Home Insurance', type: 'number', default: 1400, min: 0, step: 50, unit: '$/yr' }
    ],
    compute(v) {
      const price = num(v.homePrice);
      const down = clamp(num(v.downPayment), 0, price);
      const baseLoan = price - down;
      const downPct = price > 0 ? (down / price) * 100 : 0;
      let feePct = 0;
      if (v.useType === 'first') feePct = downPct >= 10 ? 1.25 : downPct >= 5 ? 1.5 : 2.15;
      else if (v.useType === 'subsequent') feePct = downPct >= 10 ? 1.25 : downPct >= 5 ? 1.5 : 3.3;
      const fundingFee = baseLoan * (feePct / 100);
      const financedLoan = baseLoan + fundingFee;
      const n = Math.max(1, Math.round(num(v.termYears) * 12));
      const amort = buildAmortization(financedLoan, num(v.rate), n);
      const taxMo = num(v.propertyTax) / 12;
      const insMo = num(v.insurance) / 12;
      const totalMo = amort.basePayment + taxMo + insMo;
      return okResult(
        { label: 'Total Monthly VA Payment', value: fmtMoney(totalMo), raw: totalMo, unit: '/month' },
        [
          { label: 'Principal & Interest', value: fmtMoney(amort.basePayment), raw: amort.basePayment },
          { label: 'VA Funding Fee', value: `${fmtMoney(fundingFee, '$', 0)} (${fmtPct(feePct, 2)})`, raw: fundingFee },
          { label: 'Total Financed Loan', value: fmtMoney(financedLoan, '$', 0), raw: financedLoan },
          { label: 'Monthly PMI', value: '$0.00', raw: 0 },
          { label: 'Total Interest Paid', value: fmtMoney(amort.totalInterest, '$', 0), raw: amort.totalInterest }
        ],
        ['VA funding fee is rolled into the loan balance. No monthly mortgage insurance (PMI) is charged.'],
        {
          type: 'donut',
          title: 'Monthly Payment Breakdown',
          items: [
            { label: 'P&I', value: roundTo(amort.basePayment, 2), color: COLORS[0] },
            { label: 'Property Tax', value: roundTo(taxMo, 2), color: COLORS[1] },
            { label: 'Insurance', value: roundTo(insMo, 2), color: COLORS[2] }
          ]
        }
      );
    }
  },
  {
    slug: 'heloc-calculator',
    name: 'HELOC Calculator',
    category: 'real-estate',
    shortDesc: 'Estimate available home equity line of credit, draw-period interest, and repayment-period payment.',
    keywords: ['home equity line of credit', 'second mortgage', 'cltv'],
    assumptions: 'Interest-only payments during draw period; full principal + interest amortization during repayment period.',
    inputs: [
      { id: 'homeValue', label: 'Current Home Value', type: 'number', default: 500000, min: 1000, step: 5000, unit: '$' },
      { id: 'mortgageBal', label: 'Current Mortgage Balance', type: 'number', default: 280000, min: 0, step: 1000, unit: '$' },
      { id: 'maxLtv', label: 'Max Combined LTV', type: 'number', default: 85, min: 50, max: 100, step: 1, unit: '%' },
      { id: 'drawAmt', label: 'Amount You Plan to Draw', type: 'number', default: 75000, min: 0, step: 1000, unit: '$' },
      { id: 'rate', label: 'HELOC Interest Rate (APR)', type: 'number', default: 8.25, min: 0, max: 25, step: 0.1, unit: '%' },
      { id: 'drawYears', label: 'Draw Period', type: 'number', default: 10, min: 1, max: 15, step: 1, unit: 'yrs' },
      { id: 'repayYears', label: 'Repayment Period', type: 'number', default: 15, min: 1, max: 30, step: 1, unit: 'yrs' }
    ],
    compute(v) {
      const val = num(v.homeValue);
      const bal = num(v.mortgageBal);
      const maxLine = Math.max(0, val * (num(v.maxLtv) / 100) - bal);
      const draw = clamp(num(v.drawAmt), 0, maxLine > 0 ? maxLine : num(v.drawAmt));
      const r = Math.max(0, num(v.rate)) / 100 / 12;
      const drawInterestMo = draw * r;
      const repayMonths = Math.max(1, Math.round(num(v.repayYears) * 12));
      const repayMo = pmt(draw, r, repayMonths);
      const totalInterest = drawInterestMo * num(v.drawYears) * 12 + (repayMo * repayMonths - draw);
      return okResult(
        { label: 'Max Available HELOC Limit', value: fmtMoney(maxLine, '$', 0), raw: maxLine },
        [
          { label: 'Draw-Period Payment (Interest Only)', value: fmtMoney(drawInterestMo), raw: drawInterestMo },
          { label: 'Repayment-Period Payment (P&I)', value: fmtMoney(repayMo), raw: repayMo },
          { label: 'Planned Draw Amount', value: fmtMoney(draw, '$', 0), raw: draw },
          { label: 'Current Home Equity', value: fmtMoney(Math.max(0, val - bal), '$', 0), raw: Math.max(0, val - bal) },
          { label: 'Total Lifetime Interest', value: fmtMoney(Math.max(0, totalInterest), '$', 0), raw: Math.max(0, totalInterest) }
        ],
        [num(v.drawAmt) > maxLine ? `Requested draw capped at max eligible credit line (${fmtMoney(maxLine, '$', 0)}).` : `At ${fmtPct(num(v.maxLtv), 0)} CLTV, you retain ${fmtPct(100 - num(v.maxLtv), 0)} equity buffer.`],
        {
          type: 'bar',
          title: 'HELOC Payment Phases',
          items: [
            { label: 'Draw (Interest Only)', value: roundTo(drawInterestMo, 2), color: COLORS[2] },
            { label: 'Repayment (P&I)', value: roundTo(repayMo, 2), color: COLORS[0] }
          ]
        }
      );
    }
  },
  {
    slug: 'rent-vs-buy-calculator',
    name: 'Rent vs. Buy Calculator',
    category: 'real-estate',
    shortDesc: 'Compare the total net cost of renting versus buying a home over your planned stay.',
    keywords: ['buy or rent', 'breakeven', 'homeownership comparison'],
    assumptions: 'Invests the down payment and closing cost difference at the expected investment return for the renting scenario.',
    inputs: [
      { id: 'homePrice', label: 'Home Price', type: 'number', default: 400000, min: 10000, step: 5000, unit: '$' },
      { id: 'downPct', label: 'Down Payment %', type: 'number', default: 20, min: 0, max: 100, step: 1, unit: '%' },
      { id: 'rate', label: 'Mortgage Rate', type: 'number', default: 6.5, min: 0, max: 20, step: 0.05, unit: '%' },
      { id: 'monthlyRent', label: 'Current Monthly Rent', type: 'number', default: 2200, min: 100, step: 50, unit: '$/mo' },
      { id: 'years', label: 'Years You Will Stay', type: 'number', default: 7, min: 1, max: 30, step: 1, unit: 'yrs' },
      { id: 'homeGrowth', label: 'Home Appreciation / yr', type: 'number', default: 3.5, min: -5, max: 15, step: 0.25, unit: '%' },
      { id: 'rentGrowth', label: 'Rent Increase / yr', type: 'number', default: 3, min: 0, max: 15, step: 0.25, unit: '%' },
      { id: 'investReturn', label: 'Investment Return / yr', type: 'number', default: 6.5, min: 0, max: 20, step: 0.25, unit: '%' }
    ],
    compute(v) {
      const price = num(v.homePrice);
      const down = price * num(v.downPct) / 100;
      const buyClose = price * 0.03;
      const yrs = Math.max(1, Math.round(num(v.years)));
      const loan = price - down;
      const rM = Math.max(0, num(v.rate)) / 100 / 12;
      const moPI = pmt(loan, rM, 360);
      const invR = num(v.investReturn) / 100;
      let bal = loan;
      let buyCashOut = down + buyClose;
      let rentCashOut = 0;
      let rentPortfolio = down + buyClose;
      let curRent = num(v.monthlyRent);
      let homeVal = price;
      for (let y = 1; y <= yrs; y++) {
        const annualTaxMaint = homeVal * 0.022;
        const annualBuy = moPI * 12 + annualTaxMaint;
        const annualRent = curRent * 12;
        buyCashOut += annualBuy;
        rentCashOut += annualRent;
        rentPortfolio = rentPortfolio * (1 + invR) + (annualBuy - annualRent);
        for (let m = 0; m < 12; m++) {
          const intr = bal * rM;
          bal = Math.max(0, bal - (moPI - intr));
        }
        homeVal *= (1 + num(v.homeGrowth) / 100);
        curRent *= (1 + num(v.rentGrowth) / 100);
      }
      const buyNetWealth = homeVal * 0.94 - bal; // 6% selling cost
      const netDiff = buyNetWealth - rentPortfolio; // >0 favors buying
      const winner = netDiff >= 0 ? 'Buying' : 'Renting';
      return okResult(
        { label: `Better Option (${yrs} yrs)`, value: `${winner} (+${fmtMoney(Math.abs(netDiff), '$', 0)})`, raw: Math.abs(netDiff) },
        [
          { label: 'Buyer Net Equity (After Sale)', value: fmtMoney(buyNetWealth, '$', 0), raw: buyNetWealth },
          { label: 'Renter Investment Portfolio', value: fmtMoney(rentPortfolio, '$', 0), raw: rentPortfolio },
          { label: 'Total Buy Outflows', value: fmtMoney(buyCashOut, '$', 0), raw: buyCashOut },
          { label: 'Total Rent Paid', value: fmtMoney(rentCashOut, '$', 0), raw: rentCashOut },
          { label: 'Projected Home Value', value: fmtMoney(homeVal, '$', 0), raw: homeVal },
          { label: 'Buyer Mortgage Payment', value: fmtMoney(moPI), raw: moPI }
        ],
        [`${winner} leaves you ahead by ${fmtMoney(Math.abs(netDiff), '$', 0)} in net wealth after ${yrs} years (includes 3% buy / 6% sell costs and 2.2%/yr tax & maintenance).`],
        {
          type: 'bar',
          title: `Net Wealth After ${yrs} Years`,
          items: [
            { label: 'Buy (Net Equity)', value: roundTo(Math.max(0, buyNetWealth), 0), color: COLORS[0] },
            { label: 'Rent (Portfolio)', value: roundTo(Math.max(0, rentPortfolio), 0), color: COLORS[1] }
          ]
        }
      );
    }
  },
  {
    slug: 'canadian-mortgage-calculator',
    name: 'Canadian Mortgage Calculator',
    category: 'real-estate',
    shortDesc: 'Calculate Canadian mortgage payments using statutory semi-annual compounding.',
    keywords: ['canada mortgage', 'semi-annual compounding', 'cmhc', 'cad'],
    assumptions: 'Per the Canada Interest Act, fixed-rate mortgages compound semi-annually, not monthly.',
    inputs: [
      { id: 'homePrice', label: 'Home Price (CAD)', type: 'number', default: 650000, min: 10000, step: 5000, unit: 'C$' },
      { id: 'downPayment', label: 'Down Payment (CAD)', type: 'number', default: 130000, min: 0, step: 5000, unit: 'C$' },
      { id: 'rate', label: 'Nominal Annual Rate', type: 'number', default: 5.25, min: 0, max: 20, step: 0.05, unit: '%' },
      { id: 'amortYears', label: 'Amortization Period', type: 'number', default: 25, min: 5, max: 30, step: 1, unit: 'yrs' },
      { id: 'freq', label: 'Payment Frequency', type: 'select', default: 'monthly', options: [
        { value: 'monthly', label: 'Monthly (12/yr)' },
        { value: 'biweekly', label: 'Bi-Weekly (26/yr)' },
        { value: 'accel-biweekly', label: 'Accelerated Bi-Weekly' },
        { value: 'weekly', label: 'Weekly (52/yr)' }
      ]}
    ],
    compute(v) {
      const price = num(v.homePrice);
      const down = clamp(num(v.downPayment), 0, price);
      const loanBase = price - down;
      const downPct = price > 0 ? (down / price) * 100 : 0;
      let cmhcRate = 0;
      if (downPct < 20) {
        if (downPct >= 15) cmhcRate = 0.028;
        else if (downPct >= 10) cmhcRate = 0.031;
        else cmhcRate = 0.04;
      }
      const cmhc = loanBase * cmhcRate;
      const loan = loanBase + cmhc;
      const nom = Math.max(0, num(v.rate)) / 100;
      const ear = Math.pow(1 + nom / 2, 2) - 1;
      const monthlyRate = Math.pow(1 + ear, 1 / 12) - 1;
      const nMonths = Math.max(1, Math.round(num(v.amortYears) * 12));
      const monthlyPay = pmt(loan, monthlyRate, nMonths);
      let pay = monthlyPay;
      let label = 'Monthly Payment';
      let ppy = 12;
      if (v.freq === 'biweekly') { pay = (monthlyPay * 12) / 26; label = 'Bi-Weekly Payment'; ppy = 26; }
      else if (v.freq === 'accel-biweekly') { pay = monthlyPay / 2; label = 'Accelerated Bi-Weekly'; ppy = 26; }
      else if (v.freq === 'weekly') { pay = (monthlyPay * 12) / 52; label = 'Weekly Payment'; ppy = 52; }
      const totalPaid = monthlyPay * nMonths;
      const totalInterest = totalPaid - loan;
      return okResult(
        { label, value: fmtMoney(pay, 'C$'), raw: pay },
        [
          { label: 'Effective Annual Rate (EAR)', value: fmtPct(ear * 100, 3), raw: ear * 100 },
          { label: 'Equivalent Monthly Rate', value: fmtPct(monthlyRate * 100, 4), raw: monthlyRate * 100 },
          { label: 'CMHC Insurance', value: fmtMoney(cmhc, 'C$', 0), raw: cmhc },
          { label: 'Total Mortgage Principal', value: fmtMoney(loan, 'C$', 0), raw: loan },
          { label: 'Total Interest (Monthly Basis)', value: fmtMoney(totalInterest, 'C$', 0), raw: totalInterest },
          { label: 'Payments per Year', value: String(ppy), raw: ppy }
        ],
        [cmhc > 0 ? `CMHC mortgage default insurance (${fmtPct(cmhcRate * 100, 1)}) added because down payment is under 20%.` : 'No CMHC insurance required (20%+ down payment).']
      );
    }
  },
  {
    slug: 'mortgage-payoff-calculator',
    name: 'Mortgage Payoff Calculator',
    category: 'real-estate',
    shortDesc: 'See how extra monthly or lump-sum payments shorten your mortgage and save interest.',
    keywords: ['early payoff', 'extra payments', 'interest savings'],
    assumptions: 'Extra payments apply directly to principal reduction each period with no prepayment penalty.',
    inputs: [
      { id: 'balance', label: 'Current Loan Balance', type: 'number', default: 280000, min: 100, step: 1000, unit: '$' },
      { id: 'rate', label: 'Interest Rate', type: 'number', default: 6.25, min: 0, max: 25, step: 0.05, unit: '%' },
      { id: 'remYears', label: 'Remaining Term', type: 'number', default: 25, min: 1, max: 40, step: 1, unit: 'yrs' },
      { id: 'extraMonthly', label: 'Extra Monthly Payment', type: 'number', default: 300, min: 0, step: 25, unit: '$/mo' },
      { id: 'lumpSum', label: 'One-Time Lump Sum Now', type: 'number', default: 0, min: 0, step: 500, unit: '$' }
    ],
    compute(v) {
      const bal = Math.max(0, num(v.balance));
      const r = Math.max(0, num(v.rate));
      const months = Math.max(1, Math.round(num(v.remYears) * 12));
      const extra = Math.max(0, num(v.extraMonthly));
      const lump = clamp(num(v.lumpSum), 0, bal);
      const base = buildAmortization(bal, r, months, 0);
      const fast = buildAmortization(bal - lump, r, months, extra);
      const savedInt = Math.max(0, base.totalInterest - fast.totalInterest);
      const savedMonths = Math.max(0, base.months - fast.months);
      return okResult(
        { label: 'Total Interest Saved', value: fmtMoney(savedInt, '$', 0), raw: savedInt },
        [
          { label: 'Time Saved', value: `${Math.floor(savedMonths / 12)}y ${savedMonths % 12}m`, raw: savedMonths },
          { label: 'New Payoff Duration', value: `${Math.floor(fast.months / 12)}y ${fast.months % 12}m`, raw: fast.months },
          { label: 'Original Total Interest', value: fmtMoney(base.totalInterest, '$', 0), raw: base.totalInterest },
          { label: 'New Total Interest', value: fmtMoney(fast.totalInterest, '$', 0), raw: fast.totalInterest },
          { label: 'Base Monthly P&I', value: fmtMoney(base.basePayment), raw: base.basePayment },
          { label: 'New Monthly Payment', value: fmtMoney(base.basePayment + extra), raw: base.basePayment + extra }
        ],
        [`Paying ${fmtMoney(extra)}/mo extra cuts ${savedMonths} months off your mortgage.`],
        {
          type: 'bar',
          title: 'Total Interest Comparison',
          items: [
            { label: 'Original Plan', value: roundTo(base.totalInterest, 0), color: COLORS[3] },
            { label: 'With Extra Pay', value: roundTo(fast.totalInterest, 0), color: COLORS[1] }
          ]
        }
      );
    }
  },
  {
    slug: 'refinance-calculator',
    name: 'Refinance Calculator',
    category: 'real-estate',
    shortDesc: 'Evaluate monthly savings, break-even timeline, and lifetime interest change from refinancing.',
    keywords: ['refi', 'break-even', 'lower rate'],
    assumptions: 'Compares remaining balance interest under current loan versus the new loan plus closing costs.',
    inputs: [
      { id: 'currentBal', label: 'Current Mortgage Balance', type: 'number', default: 300000, min: 1000, step: 1000, unit: '$' },
      { id: 'currentRate', label: 'Current Interest Rate', type: 'number', default: 7.25, min: 0, max: 25, step: 0.05, unit: '%' },
      { id: 'remYears', label: 'Remaining Term', type: 'number', default: 27, min: 1, max: 40, step: 1, unit: 'yrs' },
      { id: 'newRate', label: 'New Interest Rate', type: 'number', default: 5.75, min: 0, max: 25, step: 0.05, unit: '%' },
      { id: 'newTerm', label: 'New Loan Term', type: 'number', default: 30, min: 5, max: 40, step: 1, unit: 'yrs' },
      { id: 'closingCosts', label: 'Refinance Closing Costs', type: 'number', default: 4500, min: 0, step: 250, unit: '$' }
    ],
    compute(v) {
      const bal = Math.max(0, num(v.currentBal));
      const cur = buildAmortization(bal, num(v.currentRate), Math.max(1, num(v.remYears) * 12));
      const nw = buildAmortization(bal, num(v.newRate), Math.max(1, num(v.newTerm) * 12));
      const costs = Math.max(0, num(v.closingCosts));
      const monthlySavings = cur.basePayment - nw.basePayment;
      const breakEvenMonths = monthlySavings > 0 ? costs / monthlySavings : 0;
      const lifetimeSavings = (cur.totalInterest - nw.totalInterest) - costs;
      return okResult(
        { label: 'Monthly Payment Savings', value: fmtMoney(monthlySavings), raw: monthlySavings, unit: '/month' },
        [
          { label: 'Break-Even Point', value: monthlySavings > 0 ? `${fmtNum(breakEvenMonths, 1)} months` : 'Never', raw: breakEvenMonths },
          { label: 'Current Payment (P&I)', value: fmtMoney(cur.basePayment), raw: cur.basePayment },
          { label: 'New Payment (P&I)', value: fmtMoney(nw.basePayment), raw: nw.basePayment },
          { label: 'Lifetime Net Savings', value: fmtMoney(lifetimeSavings, '$', 0), raw: lifetimeSavings },
          { label: 'Closing Costs', value: fmtMoney(costs, '$', 0), raw: costs }
        ],
        [monthlySavings > 0 ? `You recover ${fmtMoney(costs, '$', 0)} in closing costs after ${fmtNum(breakEvenMonths, 1)} months.` : 'The new payment is higher than your current payment; evaluate shorter-term interest savings.'],
        {
          type: 'bar',
          title: 'Monthly Payment Comparison',
          items: [
            { label: 'Current Loan', value: roundTo(cur.basePayment, 2), color: COLORS[3] },
            { label: 'Refinanced Loan', value: roundTo(nw.basePayment, 2), color: COLORS[1] }
          ]
        }
      );
    }
  },
  {
    slug: 'rental-property-calculator',
    name: 'Rental Property Calculator',
    category: 'real-estate',
    shortDesc: 'Compute NOI, Cap Rate, Cash-on-Cash return, DSCR, and monthly cash flow for a rental property.',
    keywords: ['cap rate', 'cash on cash', 'noi', 'dscr', 'landlord'],
    assumptions: 'Vacancy rate reduces gross rental income before deducting operating expenses and mortgage debt service.',
    inputs: [
      { id: 'price', label: 'Purchase Price', type: 'number', default: 300000, min: 10000, step: 5000, unit: '$' },
      { id: 'downPct', label: 'Down Payment %', type: 'number', default: 25, min: 0, max: 100, step: 1, unit: '%' },
      { id: 'rate', label: 'Loan Interest Rate', type: 'number', default: 6.75, min: 0, max: 20, step: 0.05, unit: '%' },
      { id: 'termYears', label: 'Loan Term', type: 'number', default: 30, min: 5, max: 40, step: 1, unit: 'yrs' },
      { id: 'monthlyRent', label: 'Gross Monthly Rent', type: 'number', default: 2600, min: 0, step: 50, unit: '$/mo' },
      { id: 'vacancyPct', label: 'Vacancy Rate', type: 'number', default: 5, min: 0, max: 50, step: 1, unit: '%' },
      { id: 'annualOpEx', label: 'Annual Operating Expenses', type: 'number', default: 7800, min: 0, step: 200, unit: '$/yr' },
      { id: 'closingCosts', label: 'Closing & Rehab Cash', type: 'number', default: 9000, min: 0, step: 500, unit: '$' }
    ],
    compute(v) {
      const price = num(v.price);
      if (price <= 0) return errResult('Purchase price must be positive.');
      const down = price * num(v.downPct) / 100;
      const loan = price - down;
      const cashInvested = down + num(v.closingCosts);
      const grossAnnual = num(v.monthlyRent) * 12;
      const effGross = grossAnnual * (1 - clamp(num(v.vacancyPct), 0, 100) / 100);
      const opEx = num(v.annualOpEx);
      const noi = effGross - opEx;
      const annualDebt = pmt(loan, Math.max(0, num(v.rate)) / 100 / 12, Math.max(1, num(v.termYears) * 12)) * 12;
      const annualCF = noi - annualDebt;
      const moCF = annualCF / 12;
      const capRate = (noi / price) * 100;
      const coc = cashInvested > 0 ? (annualCF / cashInvested) * 100 : 0;
      const dscr = annualDebt > 0 ? noi / annualDebt : 0;
      return okResult(
        { label: 'Monthly Cash Flow', value: fmtMoney(moCF), raw: moCF, unit: '/month' },
        [
          { label: 'Cap Rate', value: fmtPct(capRate, 2), raw: capRate },
          { label: 'Cash-on-Cash Return', value: fmtPct(coc, 2), raw: coc },
          { label: 'Net Operating Income (NOI)', value: fmtMoney(noi, '$', 0), raw: noi },
          { label: 'DSCR Ratio', value: fmtNum(dscr, 2), raw: dscr },
          { label: 'Total Cash Invested', value: fmtMoney(cashInvested, '$', 0), raw: cashInvested },
          { label: 'Annual Mortgage Debt', value: fmtMoney(annualDebt, '$', 0), raw: annualDebt }
        ],
        [`1% rule check: ${fmtPct((num(v.monthlyRent) / price) * 100, 2)} of purchase price per month.`],
        {
          type: 'bar',
          title: 'Annual Rental Breakdown',
          items: [
            { label: 'Eff. Rent', value: roundTo(effGross, 0), color: COLORS[1] },
            { label: 'OpEx', value: roundTo(opEx, 0), color: COLORS[2] },
            { label: 'Debt Service', value: roundTo(annualDebt, 0), color: COLORS[3] },
            { label: 'Cash Flow', value: roundTo(Math.max(0, annualCF), 0), color: COLORS[0] }
          ]
        }
      );
    }
  },
  {
    slug: 'fha-loan-calculator',
    name: 'FHA Loan Calculator',
    category: 'real-estate',
    shortDesc: 'Calculate FHA mortgage payments with 1.75% upfront MIP and monthly mortgage insurance.',
    keywords: ['fha mortgage', 'mip', 'first time buyer', '3.5% down'],
    assumptions: 'Upfront MIP is 1.75% (typically financed). Annual MIP defaults to 0.55% for standard 30-year FHA loans.',
    inputs: [
      { id: 'homePrice', label: 'Home Price', type: 'number', default: 320000, min: 10000, step: 1000, unit: '$' },
      { id: 'downPct', label: 'Down Payment %', type: 'number', default: 3.5, min: 3.5, max: 50, step: 0.5, unit: '%' },
      { id: 'rate', label: 'Interest Rate', type: 'number', default: 6.25, min: 0, max: 25, step: 0.05, unit: '%' },
      { id: 'termYears', label: 'Loan Term', type: 'number', default: 30, min: 15, max: 30, step: 5, unit: 'yrs' },
      { id: 'annualMipPct', label: 'Annual MIP Rate', type: 'number', default: 0.55, min: 0, max: 2, step: 0.05, unit: '%' },
      { id: 'propertyTax', label: 'Annual Property Tax', type: 'number', default: 3600, min: 0, step: 100, unit: '$/yr' },
      { id: 'insurance', label: 'Home Insurance', type: 'number', default: 1300, min: 0, step: 50, unit: '$/yr' }
    ],
    compute(v) {
      const price = num(v.homePrice);
      const down = price * clamp(num(v.downPct), 3.5, 90) / 100;
      const baseLoan = price - down;
      const ufmip = baseLoan * 0.0175;
      const totalLoan = baseLoan + ufmip;
      const amort = buildAmortization(totalLoan, num(v.rate), Math.max(1, num(v.termYears) * 12));
      const mipMo = (baseLoan * num(v.annualMipPct) / 100) / 12;
      const taxMo = num(v.propertyTax) / 12;
      const insMo = num(v.insurance) / 12;
      const totalMo = amort.basePayment + mipMo + taxMo + insMo;
      return okResult(
        { label: 'Total Monthly FHA Payment', value: fmtMoney(totalMo), raw: totalMo, unit: '/month' },
        [
          { label: 'Principal & Interest', value: fmtMoney(amort.basePayment), raw: amort.basePayment },
          { label: 'Upfront MIP (1.75%)', value: fmtMoney(ufmip, '$', 0), raw: ufmip },
          { label: 'Monthly MIP', value: fmtMoney(mipMo), raw: mipMo },
          { label: 'Financed Loan Amount', value: fmtMoney(totalLoan, '$', 0), raw: totalLoan },
          { label: 'Down Payment Cash', value: fmtMoney(down, '$', 0), raw: down },
          { label: 'Total Interest', value: fmtMoney(amort.totalInterest, '$', 0), raw: amort.totalInterest }
        ],
        ['FHA requires a minimum 3.5% down payment with a 580+ credit score.'],
        {
          type: 'donut',
          title: 'FHA Monthly Breakdown',
          items: [
            { label: 'P&I', value: roundTo(amort.basePayment, 2), color: COLORS[0] },
            { label: 'Monthly MIP', value: roundTo(mipMo, 2), color: COLORS[3] },
            { label: 'Property Tax', value: roundTo(taxMo, 2), color: COLORS[1] },
            { label: 'Insurance', value: roundTo(insMo, 2), color: COLORS[2] }
          ]
        }
      );
    }
  },
  {
    slug: 'home-equity-loan-calculator',
    name: 'Home Equity Loan Calculator',
    category: 'real-estate',
    shortDesc: 'Estimate fixed-rate home equity loan payments and maximum borrowable equity.',
    keywords: ['fixed home equity', 'second mortgage', 'equity cash out'],
    assumptions: 'Fixed-rate lump-sum second mortgage amortized evenly over the chosen loan term.',
    inputs: [
      { id: 'homeValue', label: 'Home Market Value', type: 'number', default: 480000, min: 10000, step: 5000, unit: '$' },
      { id: 'mortgageBal', label: 'First Mortgage Balance', type: 'number', default: 260000, min: 0, step: 1000, unit: '$' },
      { id: 'loanAmt', label: 'Home Equity Loan Amount', type: 'number', default: 60000, min: 1000, step: 1000, unit: '$' },
      { id: 'rate', label: 'Fixed Interest Rate', type: 'number', default: 7.75, min: 0, max: 25, step: 0.05, unit: '%' },
      { id: 'termYears', label: 'Loan Term', type: 'number', default: 15, min: 3, max: 30, step: 1, unit: 'yrs' }
    ],
    compute(v) {
      const val = num(v.homeValue);
      const bal = num(v.mortgageBal);
      const loan = num(v.loanAmt);
      const max80 = Math.max(0, val * 0.80 - bal);
      const max85 = Math.max(0, val * 0.85 - bal);
      const cltv = val > 0 ? ((bal + loan) / val) * 100 : 0;
      const amort = buildAmortization(loan, num(v.rate), Math.max(1, num(v.termYears) * 12));
      return okResult(
        { label: 'Monthly Payment', value: fmtMoney(amort.basePayment), raw: amort.basePayment, unit: '/month' },
        [
          { label: 'Combined LTV (CLTV)', value: fmtPct(cltv, 1), raw: cltv },
          { label: 'Total Interest Paid', value: fmtMoney(amort.totalInterest, '$', 0), raw: amort.totalInterest },
          { label: 'Total Repayment', value: fmtMoney(amort.totalPaid, '$', 0), raw: amort.totalPaid },
          { label: 'Max Borrowable (80% CLTV)', value: fmtMoney(max80, '$', 0), raw: max80 },
          { label: 'Max Borrowable (85% CLTV)', value: fmtMoney(max85, '$', 0), raw: max85 }
        ],
        [cltv > 85 ? 'Warning: CLTV exceeds 85%, which may be rejected by standard lenders.' : 'CLTV is within typical lender guidelines (≤85%).'],
        {
          type: 'donut',
          title: 'Loan Cost Split',
          items: [
            { label: 'Principal', value: roundTo(loan, 0), color: COLORS[0] },
            { label: 'Total Interest', value: roundTo(amort.totalInterest, 0), color: COLORS[3] }
          ]
        }
      );
    }
  },
  {
    slug: 'down-payment-calculator',
    name: 'Down Payment Calculator',
    category: 'real-estate',
    shortDesc: 'Calculate your down payment dollar amount, upfront closing cash, and months to save.',
    keywords: ['house deposit', 'closing cash', 'savings timeline'],
    assumptions: 'Assumes closing costs are added to upfront cash needed and existing savings earn interest monthly.',
    inputs: [
      { id: 'homePrice', label: 'Target Home Price', type: 'number', default: 400000, min: 10000, step: 5000, unit: '$' },
      { id: 'downPct', label: 'Down Payment %', type: 'number', default: 20, min: 0, max: 100, step: 0.5, unit: '%' },
      { id: 'closingPct', label: 'Est. Closing Costs %', type: 'number', default: 3, min: 0, max: 15, step: 0.25, unit: '%' },
      { id: 'currentSaved', label: 'Current Savings', type: 'number', default: 25000, min: 0, step: 500, unit: '$' },
      { id: 'monthlySave', label: 'Monthly Contribution', type: 'number', default: 1500, min: 0, step: 50, unit: '$/mo' },
      { id: 'apy', label: 'Savings Account APY', type: 'number', default: 4.5, min: 0, max: 20, step: 0.1, unit: '%' }
    ],
    compute(v) {
      const price = num(v.homePrice);
      const downAmt = price * num(v.downPct) / 100;
      const closeAmt = price * num(v.closingPct) / 100;
      const totalNeeded = downAmt + closeAmt;
      let bal = num(v.currentSaved);
      const add = Math.max(0, num(v.monthlySave));
      const r = Math.max(0, num(v.apy)) / 100 / 12;
      let months = 0;
      while (bal < totalNeeded && months < 600) {
        bal = bal * (1 + r) + add;
        months++;
      }
      const gap = Math.max(0, totalNeeded - num(v.currentSaved));
      return okResult(
        { label: 'Total Upfront Cash Needed', value: fmtMoney(totalNeeded, '$', 0), raw: totalNeeded },
        [
          { label: 'Down Payment Amount', value: fmtMoney(downAmt, '$', 0), raw: downAmt },
          { label: 'Closing Costs', value: fmtMoney(closeAmt, '$', 0), raw: closeAmt },
          { label: 'Remaining Gap', value: fmtMoney(gap, '$', 0), raw: gap },
          { label: 'Time to Reach Goal', value: months >= 600 ? '50+ yrs' : `${Math.floor(months / 12)}y ${months % 12}m`, raw: months },
          { label: 'Loan Amount After Down', value: fmtMoney(price - downAmt, '$', 0), raw: price - downAmt }
        ],
        [num(v.downPct) < 20 ? 'Putting under 20% down usually adds monthly PMI.' : '20%+ down eliminates conventional PMI.'],
        {
          type: 'hbar',
          title: 'Goal Progress',
          items: [
            { label: 'Current Savings', value: roundTo(num(v.currentSaved), 0), color: COLORS[1] },
            { label: 'Down Payment', value: roundTo(downAmt, 0), color: COLORS[0] },
            { label: 'Total Cash Needed', value: roundTo(totalNeeded, 0), color: COLORS[4] }
          ]
        }
      );
    }
  },
  {
    slug: 'mortgage-calculator-uk',
    name: 'Mortgage Calculator UK',
    category: 'real-estate',
    shortDesc: 'Calculate UK monthly mortgage repayments, Stamp Duty (SDLT), and total interest in GBP.',
    keywords: ['uk mortgage', 'gbp', 'stamp duty', 'sdlt', 'england'],
    assumptions: 'Repayment mortgage in GBP. SDLT uses simplified 2025 standard England residential bands.',
    inputs: [
      { id: 'price', label: 'Property Price (£)', type: 'number', default: 350000, min: 10000, step: 5000, unit: '£' },
      { id: 'deposit', label: 'Deposit (£)', type: 'number', default: 52500, min: 0, step: 2500, unit: '£' },
      { id: 'rate', label: 'Interest Rate', type: 'number', default: 4.75, min: 0, max: 20, step: 0.05, unit: '%' },
      { id: 'termYears', label: 'Mortgage Term', type: 'number', default: 25, min: 5, max: 40, step: 1, unit: 'yrs' },
      { id: 'type', label: 'Mortgage Type', type: 'select', default: 'repayment', options: [
        { value: 'repayment', label: 'Capital & Interest (Repayment)' },
        { value: 'interest-only', label: 'Interest Only' }
      ]}
    ],
    compute(v) {
      const price = num(v.price);
      const dep = clamp(num(v.deposit), 0, price);
      const loan = price - dep;
      const ltv = price > 0 ? (loan / price) * 100 : 0;
      const r = Math.max(0, num(v.rate)) / 100 / 12;
      const n = Math.max(1, num(v.termYears) * 12);
      const moPay = v.type === 'interest-only' ? loan * r : pmt(loan, r, n);
      const totalRepay = v.type === 'interest-only' ? moPay * n + loan : moPay * n;
      const totalInt = totalRepay - loan;
      // Simplified England SDLT bands (April 2025)
      let sdlt = 0;
      const bands = [[125000, 0], [250000, 0.02], [925000, 0.05], [1500000, 0.10], [Infinity, 0.12]];
      let prev = 0;
      for (const [cap, rate] of bands) {
        if (price <= prev) break;
        sdlt += (Math.min(price, cap) - prev) * rate;
        prev = cap;
      }
      return okResult(
        { label: 'Monthly UK Repayment', value: fmtMoney(moPay, '£'), raw: moPay, unit: '/month' },
        [
          { label: 'Loan Amount', value: fmtMoney(loan, '£', 0), raw: loan },
          { label: 'Loan-to-Value (LTV)', value: fmtPct(ltv, 1), raw: ltv },
          { label: 'Est. Stamp Duty (SDLT)', value: fmtMoney(sdlt, '£', 0), raw: sdlt },
          { label: 'Total Interest Paid', value: fmtMoney(totalInt, '£', 0), raw: totalInt },
          { label: 'Total Amount Repaid', value: fmtMoney(totalRepay, '£', 0), raw: totalRepay }
        ],
        ['SDLT reflects standard England/NI residential bands; first-time buyer relief may reduce SDLT.']
      );
    }
  },
  {
    slug: 'mortgage-amortization-calculator',
    name: 'Mortgage Amortization Calculator',
    category: 'real-estate',
    shortDesc: 'Generate a full principal vs. interest amortization schedule with balance payoff chart.',
    keywords: ['amortization schedule', 'principal interest', 'balance table'],
    assumptions: 'Standard monthly amortization with optional extra monthly principal payment.',
    inputs: [
      { id: 'loanAmount', label: 'Mortgage Loan Amount', type: 'number', default: 320000, min: 1000, step: 1000, unit: '$' },
      { id: 'rate', label: 'Interest Rate', type: 'number', default: 6.5, min: 0, max: 25, step: 0.05, unit: '%' },
      { id: 'termYears', label: 'Loan Term', type: 'number', default: 30, min: 1, max: 40, step: 1, unit: 'yrs' },
      { id: 'extraMonthly', label: 'Extra Monthly Principal', type: 'number', default: 0, min: 0, step: 50, unit: '$/mo' }
    ],
    compute(v) {
      const loan = Math.max(0, num(v.loanAmount));
      const amort = buildAmortization(loan, num(v.rate), Math.max(1, num(v.termYears) * 12), num(v.extraMonthly));
      return okResult(
        { label: 'Monthly P&I Payment', value: fmtMoney(amort.basePayment), raw: amort.basePayment, unit: '/month' },
        [
          { label: 'Total Interest Paid', value: fmtMoney(amort.totalInterest, '$', 0), raw: amort.totalInterest },
          { label: 'Total Payments Made', value: fmtMoney(amort.totalPaid, '$', 0), raw: amort.totalPaid },
          { label: 'Interest % of Total', value: fmtPct(amort.totalPaid > 0 ? (amort.totalInterest / amort.totalPaid) * 100 : 0, 1), raw: amort.totalPaid > 0 ? (amort.totalInterest / amort.totalPaid) * 100 : 0 },
          { label: 'Payoff Time', value: `${Math.floor(amort.months / 12)}y ${amort.months % 12}m`, raw: amort.months }
        ],
        ['First 12 months plus annual balance summary are shown below.'],
        {
          type: 'line',
          title: 'Remaining Balance Over Time',
          items: amort.yearly.map(y => ({ label: `Y${y.yearNum}`, value: roundTo(y.balance, 0), color: COLORS[0] }))
        },
        {
          title: 'Annual Amortization Schedule',
          columns: ['Year', 'Principal Paid', 'Interest Paid', 'Remaining Balance'],
          rows: amort.yearly.map(y => [y.yearNum, fmtMoney(y.principal, '$', 0), fmtMoney(y.interest, '$', 0), fmtMoney(y.balance, '$', 0)])
        }
      );
    }
  }
];


/* ===== src/tools/loans-credit.js ===== */
// Loans, Debt & Credit (17 calculators)
const TOOLS_LOANS_CREDIT = [
  {
    slug: 'auto-loan-calculator',
    name: 'Auto Loan Calculator',
    category: 'loans-credit',
    shortDesc: 'Calculate monthly car payments including down payment, trade-in value, and sales tax.',
    keywords: ['car loan', 'vehicle payment', 'auto financing'],
    assumptions: 'Sales tax applies to vehicle price minus trade-in allowance (most US states).',
    inputs: [
      { id: 'price', label: 'Vehicle Price', type: 'number', default: 32000, min: 1000, step: 500, unit: '$' },
      { id: 'down', label: 'Down Payment', type: 'number', default: 5000, min: 0, step: 250, unit: '$' },
      { id: 'tradeIn', label: 'Trade-In Value', type: 'number', default: 3000, min: 0, step: 250, unit: '$' },
      { id: 'taxRate', label: 'Sales Tax Rate', type: 'number', default: 6.5, min: 0, max: 20, step: 0.1, unit: '%' },
      { id: 'fees', label: 'Title & Registration Fees', type: 'number', default: 500, min: 0, step: 50, unit: '$' },
      { id: 'rate', label: 'Interest Rate (APR)', type: 'number', default: 6.9, min: 0, max: 35, step: 0.1, unit: '%' },
      { id: 'months', label: 'Loan Term', type: 'number', default: 60, min: 12, max: 96, step: 6, unit: 'mo' }
    ],
    compute(v) {
      const price = num(v.price);
      const taxable = Math.max(0, price - num(v.tradeIn));
      const tax = taxable * num(v.taxRate) / 100;
      const loan = Math.max(0, price + tax + num(v.fees) - num(v.down) - num(v.tradeIn));
      const amort = buildAmortization(loan, num(v.rate), Math.max(1, num(v.months)));
      return okResult(
        { label: 'Monthly Auto Payment', value: fmtMoney(amort.basePayment), raw: amort.basePayment, unit: '/month' },
        [
          { label: 'Total Loan Amount', value: fmtMoney(loan, '$', 0), raw: loan },
          { label: 'Sales Tax', value: fmtMoney(tax), raw: tax },
          { label: 'Total Interest', value: fmtMoney(amort.totalInterest), raw: amort.totalInterest },
          { label: 'Total Loan Cost', value: fmtMoney(amort.totalPaid), raw: amort.totalPaid },
          { label: 'Total Vehicle Cost', value: fmtMoney(amort.totalPaid + num(v.down) + num(v.tradeIn)), raw: amort.totalPaid + num(v.down) + num(v.tradeIn) }
        ],
        ['Includes trade-in deduction before sales tax.'],
        {
          type: 'donut',
          title: 'Loan Breakdown',
          items: [
            { label: 'Principal', value: roundTo(loan, 0), color: COLORS[0] },
            { label: 'Interest', value: roundTo(amort.totalInterest, 0), color: COLORS[3] }
          ]
        }
      );
    }
  },
  {
    slug: 'payment-calculator',
    name: 'Payment Calculator',
    category: 'loans-credit',
    shortDesc: 'Compute the fixed monthly payment required to pay off any loan amount over a given term.',
    keywords: ['monthly payment', 'installment', 'pmt'],
    assumptions: 'Fixed interest rate with equal monthly installments.',
    inputs: [
      { id: 'amount', label: 'Loan Amount', type: 'number', default: 25000, min: 100, step: 500, unit: '$' },
      { id: 'rate', label: 'Annual Interest Rate', type: 'number', default: 7.5, min: 0, max: 50, step: 0.1, unit: '%' },
      { id: 'years', label: 'Loan Term (Years)', type: 'number', default: 5, min: 0.5, max: 40, step: 0.5, unit: 'yrs' }
    ],
    compute(v) {
      const loan = Math.max(0, num(v.amount));
      const months = Math.max(1, Math.round(num(v.years) * 12));
      const amort = buildAmortization(loan, num(v.rate), months);
      return okResult(
        { label: 'Monthly Payment', value: fmtMoney(amort.basePayment), raw: amort.basePayment, unit: '/month' },
        [
          { label: 'Number of Payments', value: String(months), raw: months },
          { label: 'Total Interest', value: fmtMoney(amort.totalInterest), raw: amort.totalInterest },
          { label: 'Total Paid', value: fmtMoney(amort.totalPaid), raw: amort.totalPaid }
        ],
        [`${fmtPct(amort.totalPaid > 0 ? (amort.totalInterest / amort.totalPaid) * 100 : 0, 1)} of total payments go toward interest.`],
        {
          type: 'donut',
          title: 'Principal vs. Interest',
          items: [
            { label: 'Principal', value: roundTo(loan, 0), color: COLORS[0] },
            { label: 'Interest', value: roundTo(amort.totalInterest, 0), color: COLORS[2] }
          ]
        }
      );
    }
  },
  {
    slug: 'amortization-calculator',
    name: 'Amortization Calculator',
    category: 'loans-credit',
    shortDesc: 'Build a complete annual and monthly amortization schedule for any fixed-rate loan.',
    keywords: ['loan schedule', 'principal interest table', 'balance curve'],
    assumptions: 'Monthly compounding with optional extra monthly principal payment.',
    inputs: [
      { id: 'principal', label: 'Loan Principal', type: 'number', default: 50000, min: 100, step: 500, unit: '$' },
      { id: 'rate', label: 'Annual Interest Rate', type: 'number', default: 7.0, min: 0, max: 40, step: 0.1, unit: '%' },
      { id: 'years', label: 'Loan Term', type: 'number', default: 10, min: 1, max: 40, step: 1, unit: 'yrs' },
      { id: 'extra', label: 'Extra Monthly Payment', type: 'number', default: 0, min: 0, step: 25, unit: '$/mo' }
    ],
    compute(v) {
      const amort = buildAmortization(num(v.principal), num(v.rate), Math.max(1, num(v.years) * 12), num(v.extra));
      return okResult(
        { label: 'Scheduled Monthly Payment', value: fmtMoney(amort.basePayment), raw: amort.basePayment, unit: '/month' },
        [
          { label: 'Total Interest', value: fmtMoney(amort.totalInterest), raw: amort.totalInterest },
          { label: 'Total Paid', value: fmtMoney(amort.totalPaid), raw: amort.totalPaid },
          { label: 'Actual Payoff Time', value: `${Math.floor(amort.months / 12)}y ${amort.months % 12}m`, raw: amort.months }
        ],
        [],
        {
          type: 'line',
          title: 'Loan Balance Curve',
          items: amort.yearly.map(y => ({ label: `Y${y.yearNum}`, value: roundTo(y.balance, 0), color: COLORS[0] }))
        },
        {
          title: 'Amortization Table (Yearly)',
          columns: ['Year', 'Principal', 'Interest', 'Ending Balance'],
          rows: amort.yearly.map(y => [y.yearNum, fmtMoney(y.principal), fmtMoney(y.interest), fmtMoney(y.balance)])
        }
      );
    }
  },
  {
    slug: 'credit-cards-payoff-calculator',
    name: 'Credit Cards Payoff Calculator',
    category: 'loans-credit',
    shortDesc: 'Plan payoff timelines across multiple credit cards using Avalanche or Snowball strategy.',
    keywords: ['multiple cards', 'avalanche', 'snowball', 'debt free'],
    assumptions: 'Enter one card per line as: Balance, APR%, Minimum. Avalanche targets highest APR first.',
    inputs: [
      { id: 'cards', label: 'Cards (Balance, APR%, Min per line)', type: 'textarea', default: '4500, 22.9, 120\n2200, 18.5, 65\n7800, 24.9, 200' },
      { id: 'monthlyBudget', label: 'Total Monthly Payment Budget', type: 'number', default: 600, min: 10, step: 25, unit: '$/mo' },
      { id: 'strategy', label: 'Payoff Strategy', type: 'select', default: 'avalanche', options: [
        { value: 'avalanche', label: 'Avalanche (Highest APR First)' },
        { value: 'snowball', label: 'Snowball (Lowest Balance First)' }
      ]}
    ],
    compute(v) {
      const lines = String(v.cards ?? '').split(/\n+/).map(l => l.trim()).filter(Boolean);
      const cards = lines.map((line, i) => {
        const parts = line.split(/[,\s]+/).map(Number);
        return { name: `Card ${i + 1}`, bal: Math.max(0, parts[0] || 0), apr: Math.max(0, parts[1] || 0), min: Math.max(0, parts[2] || 0) };
      }).filter(c => c.bal > 0);
      if (!cards.length) return errResult('Enter at least one valid card (Balance, APR%, Min).');
      const totalDebt = cards.reduce((s, c) => s + c.bal, 0);
      const totalMin = cards.reduce((s, c) => s + c.min, 0);
      const budget = Math.max(totalMin, num(v.monthlyBudget));
      const sim = cards.map(c => ({ ...c }));
      let totalInterest = 0;
      let months = 0;
      while (sim.some(c => c.bal > 0.01) && months < 600) {
        months++;
        let avail = budget;
        // Accrue interest
        for (const c of sim) {
          if (c.bal > 0) {
            const intr = c.bal * (c.apr / 100 / 12);
            c.bal += intr;
            totalInterest += intr;
          }
        }
        // Pay minimums
        for (const c of sim) {
          if (c.bal > 0) {
            const pay = Math.min(c.bal, c.min, avail);
            c.bal -= pay;
            avail -= pay;
          }
        }
        // Extra to priority card
        const active = sim.filter(c => c.bal > 0.01);
        active.sort((a, b) => v.strategy === 'snowball' ? a.bal - b.bal : b.apr - a.apr);
        for (const c of active) {
          if (avail <= 0.005) break;
          const extra = Math.min(c.bal, avail);
          c.bal -= extra;
          avail -= extra;
        }
      }
      return okResult(
        { label: 'Debt-Free In', value: `${months} months`, raw: months, unit: `(${fmtNum(months / 12, 1)} yrs)` },
        [
          { label: 'Total Starting Debt', value: fmtMoney(totalDebt), raw: totalDebt },
          { label: 'Total Interest Paid', value: fmtMoney(totalInterest), raw: totalInterest },
          { label: 'Total Amount Paid', value: fmtMoney(totalDebt + totalInterest), raw: totalDebt + totalInterest },
          { label: 'Monthly Budget Used', value: fmtMoney(budget), raw: budget },
          { label: 'Strategy', value: v.strategy === 'snowball' ? 'Snowball' : 'Avalanche', raw: cards.length }
        ],
        [`Minimum payments sum to ${fmtMoney(totalMin)}/mo. Extra ${fmtMoney(budget - totalMin)}/mo accelerates payoff.`]
      );
    }
  },
  {
    slug: 'debt-consolidation-calculator',
    name: 'Debt Consolidation Calculator',
    category: 'loans-credit',
    shortDesc: 'Compare combining high-interest debts into a single lower-rate consolidation loan.',
    keywords: ['consolidate debt', 'refinance debt', 'lower apr'],
    assumptions: 'Compares blended current debt APR and payoff term against one new fixed consolidation loan.',
    inputs: [
      { id: 'totalDebt', label: 'Total Debt to Consolidate', type: 'number', default: 24000, min: 100, step: 500, unit: '$' },
      { id: 'currentApr', label: 'Current Weighted Avg APR', type: 'number', default: 21.5, min: 0, max: 50, step: 0.25, unit: '%' },
      { id: 'currentPayment', label: 'Current Combined Monthly Pay', type: 'number', default: 750, min: 10, step: 25, unit: '$/mo' },
      { id: 'newApr', label: 'New Consolidation Loan APR', type: 'number', default: 10.5, min: 0, max: 40, step: 0.25, unit: '%' },
      { id: 'newMonths', label: 'New Loan Term (Months)', type: 'number', default: 48, min: 6, max: 120, step: 6, unit: 'mo' },
      { id: 'origFeePct', label: 'Origination Fee %', type: 'number', default: 3, min: 0, max: 12, step: 0.5, unit: '%' }
    ],
    compute(v) {
      const debt = num(v.totalDebt);
      const curR = num(v.currentApr) / 100 / 12;
      const curPay = num(v.currentPayment);
      let bal = debt;
      let curInt = 0;
      let curMo = 0;
      while (bal > 0.01 && curMo < 600) {
        const intr = bal * curR;
        if (curPay <= intr) { curMo = 600; break; }
        const pay = Math.min(bal + intr, curPay);
        bal = bal + intr - pay;
        curInt += intr;
        curMo++;
      }
      const fee = debt * num(v.origFeePct) / 100;
      const nw = buildAmortization(debt + fee, num(v.newApr), Math.max(1, num(v.newMonths)));
      const savedInt = curInt - (nw.totalInterest + fee);
      const moSavings = curPay - nw.basePayment;
      return okResult(
        { label: 'Total Net Savings', value: fmtMoney(savedInt), raw: savedInt },
        [
          { label: 'New Monthly Payment', value: fmtMoney(nw.basePayment), raw: nw.basePayment },
          { label: 'Monthly Cash-Flow Change', value: fmtMoney(moSavings), raw: moSavings },
          { label: 'Current Interest Cost', value: fmtMoney(curInt), raw: curInt },
          { label: 'New Interest + Fee', value: fmtMoney(nw.totalInterest + fee), raw: nw.totalInterest + fee },
          { label: 'Origination Fee', value: fmtMoney(fee), raw: fee }
        ],
        [savedInt > 0 ? 'Consolidating saves money over the life of your debt.' : 'Consider a shorter term or lower APR to achieve net savings.'],
        {
          type: 'bar',
          title: 'Total Interest + Fee Comparison',
          items: [
            { label: 'Current Path', value: roundTo(curInt, 0), color: COLORS[3] },
            { label: 'Consolidation', value: roundTo(nw.totalInterest + fee, 0), color: COLORS[1] }
          ]
        }
      );
    }
  },
  {
    slug: 'student-loan-calculator',
    name: 'Student Loan Calculator',
    category: 'loans-credit',
    shortDesc: 'Estimate student loan monthly payments, interest accrual, and extra payment savings.',
    keywords: ['college loan', 'tuition debt', 'repayment plan'],
    assumptions: 'Standard 10-year fixed repayment default with optional extra monthly principal payment.',
    inputs: [
      { id: 'balance', label: 'Loan Balance', type: 'number', default: 38000, min: 100, step: 500, unit: '$' },
      { id: 'rate', label: 'Interest Rate', type: 'number', default: 5.5, min: 0, max: 20, step: 0.1, unit: '%' },
      { id: 'years', label: 'Repayment Term', type: 'number', default: 10, min: 1, max: 30, step: 1, unit: 'yrs' },
      { id: 'extra', label: 'Extra Monthly Payment', type: 'number', default: 0, min: 0, step: 25, unit: '$/mo' }
    ],
    compute(v) {
      const bal = num(v.balance);
      const base = buildAmortization(bal, num(v.rate), Math.max(1, num(v.years) * 12), 0);
      const fast = buildAmortization(bal, num(v.rate), Math.max(1, num(v.years) * 12), num(v.extra));
      return okResult(
        { label: 'Monthly Payment', value: fmtMoney(base.basePayment + num(v.extra)), raw: base.basePayment + num(v.extra), unit: '/month' },
        [
          { label: 'Required Minimum', value: fmtMoney(base.basePayment), raw: base.basePayment },
          { label: 'Total Interest', value: fmtMoney(fast.totalInterest), raw: fast.totalInterest },
          { label: 'Interest Saved by Extra', value: fmtMoney(Math.max(0, base.totalInterest - fast.totalInterest)), raw: Math.max(0, base.totalInterest - fast.totalInterest) },
          { label: 'Payoff Timeline', value: `${Math.floor(fast.months / 12)}y ${fast.months % 12}m`, raw: fast.months }
        ],
        ['Adding even $50–$100/mo extra significantly reduces federal/private student loan interest.'],
        {
          type: 'line',
          title: 'Remaining Loan Balance',
          items: fast.yearly.map(y => ({ label: `Y${y.yearNum}`, value: roundTo(y.balance, 0), color: COLORS[0] }))
        }
      );
    }
  },
  {
    slug: 'business-loan-calculator',
    name: 'Business Loan Calculator',
    category: 'loans-credit',
    shortDesc: 'Compute business loan monthly payments, true effective APR with origination fees, and total cost.',
    keywords: ['sba loan', 'commercial loan', 'working capital'],
    assumptions: 'Origination fee is deducted upfront from net proceeds while payments amortize the full face value.',
    inputs: [
      { id: 'amount', label: 'Loan Amount', type: 'number', default: 100000, min: 1000, step: 1000, unit: '$' },
      { id: 'rate', label: 'Interest Rate', type: 'number', default: 9.5, min: 0, max: 40, step: 0.1, unit: '%' },
      { id: 'years', label: 'Loan Term', type: 'number', default: 5, min: 0.5, max: 25, step: 0.5, unit: 'yrs' },
      { id: 'origFeePct', label: 'Origination Fee %', type: 'number', default: 2.5, min: 0, max: 15, step: 0.25, unit: '%' }
    ],
    compute(v) {
      const loan = num(v.amount);
      const fee = loan * num(v.origFeePct) / 100;
      const netProceeds = Math.max(1, loan - fee);
      const months = Math.max(1, Math.round(num(v.years) * 12));
      const amort = buildAmortization(loan, num(v.rate), months);
      const effApr = solveRate(netProceeds, amort.basePayment, months) * 12 * 100;
      return okResult(
        { label: 'Monthly Payment', value: fmtMoney(amort.basePayment), raw: amort.basePayment, unit: '/month' },
        [
          { label: 'Net Loan Proceeds', value: fmtMoney(netProceeds, '$', 0), raw: netProceeds },
          { label: 'Origination Fee', value: fmtMoney(fee), raw: fee },
          { label: 'True Effective APR', value: fmtPct(effApr, 2), raw: effApr },
          { label: 'Total Interest', value: fmtMoney(amort.totalInterest, '$', 0), raw: amort.totalInterest },
          { label: 'Total Cost (Int + Fee)', value: fmtMoney(amort.totalInterest + fee, '$', 0), raw: amort.totalInterest + fee }
        ],
        ['Effective APR incorporates the upfront origination fee into borrowing cost.']
      );
    }
  },
  {
    slug: 'personal-loan-calculator',
    name: 'Personal Loan Calculator',
    category: 'loans-credit',
    shortDesc: 'Estimate fixed monthly personal loan payments, origination fee impact, and payoff cost.',
    keywords: ['unsecured loan', 'installment loan', 'signature loan'],
    assumptions: 'Fixed-rate personal loan with monthly compounding.',
    inputs: [
      { id: 'amount', label: 'Borrow Amount', type: 'number', default: 15000, min: 500, step: 500, unit: '$' },
      { id: 'rate', label: 'APR (%)', type: 'number', default: 11.2, min: 0, max: 45, step: 0.1, unit: '%' },
      { id: 'months', label: 'Loan Term (Months)', type: 'number', default: 36, min: 6, max: 84, step: 6, unit: 'mo' },
      { id: 'feePct', label: 'Origination Fee %', type: 'number', default: 2, min: 0, max: 10, step: 0.5, unit: '%' }
    ],
    compute(v) {
      const loan = num(v.amount);
      const fee = loan * num(v.feePct) / 100;
      const amort = buildAmortization(loan, num(v.rate), Math.max(1, num(v.months)));
      return okResult(
        { label: 'Monthly Payment', value: fmtMoney(amort.basePayment), raw: amort.basePayment, unit: '/month' },
        [
          { label: 'Cash Received', value: fmtMoney(loan - fee), raw: loan - fee },
          { label: 'Origination Fee', value: fmtMoney(fee), raw: fee },
          { label: 'Total Interest', value: fmtMoney(amort.totalInterest), raw: amort.totalInterest },
          { label: 'Total Repaid', value: fmtMoney(amort.totalPaid), raw: amort.totalPaid }
        ],
        [],
        {
          type: 'donut',
          title: 'Total Borrowing Cost',
          items: [
            { label: 'Principal', value: roundTo(loan, 0), color: COLORS[0] },
            { label: 'Interest', value: roundTo(amort.totalInterest, 0), color: COLORS[3] },
            { label: 'Fee', value: roundTo(fee, 0), color: COLORS[2] }
          ]
        }
      );
    }
  },
  {
    slug: 'lease-calculator',
    name: 'Lease Calculator',
    category: 'loans-credit',
    shortDesc: 'Calculate monthly equipment or asset lease payments from residual value and interest rate.',
    keywords: ['equipment lease', 'asset financing', 'residual value'],
    assumptions: 'Payment equals depreciation fee plus finance fee based on average capitalized balance.',
    inputs: [
      { id: 'assetValue', label: 'Asset Value', type: 'number', default: 40000, min: 100, step: 500, unit: '$' },
      { id: 'residual', label: 'Residual Value at End', type: 'number', default: 16000, min: 0, step: 500, unit: '$' },
      { id: 'months', label: 'Lease Term (Months)', type: 'number', default: 36, min: 6, max: 120, step: 6, unit: 'mo' },
      { id: 'rate', label: 'Annual Interest Rate', type: 'number', default: 6.0, min: 0, max: 30, step: 0.1, unit: '%' }
    ],
    compute(v) {
      const av = num(v.assetValue);
      const res = clamp(num(v.residual), 0, av);
      const n = Math.max(1, num(v.months));
      const mf = Math.max(0, num(v.rate)) / 2400; // Money factor equivalent
      const depFee = (av - res) / n;
      const finFee = (av + res) * mf;
      const totalMo = depFee + finFee;
      return okResult(
        { label: 'Monthly Lease Payment', value: fmtMoney(totalMo), raw: totalMo, unit: '/month' },
        [
          { label: 'Monthly Depreciation', value: fmtMoney(depFee), raw: depFee },
          { label: 'Monthly Finance Charge', value: fmtMoney(finFee), raw: finFee },
          { label: 'Total Lease Cost', value: fmtMoney(totalMo * n), raw: totalMo * n },
          { label: 'Residual %', value: fmtPct(av > 0 ? (res / av) * 100 : 0, 1), raw: av > 0 ? (res / av) * 100 : 0 }
        ],
        [`Equivalent money factor: ${mf.toFixed(5)}.`]
      );
    }
  },
  {
    slug: 'loan-calculator',
    name: 'Loan Calculator',
    category: 'loans-credit',
    shortDesc: 'General-purpose loan calculator with monthly, bi-weekly, or weekly payment options.',
    keywords: ['general loan', 'interest', 'installments'],
    assumptions: 'Supports fixed-rate amortized loans with flexible payment frequencies.',
    inputs: [
      { id: 'amount', label: 'Loan Amount', type: 'number', default: 20000, min: 100, step: 500, unit: '$' },
      { id: 'rate', label: 'Interest Rate', type: 'number', default: 6.8, min: 0, max: 40, step: 0.1, unit: '%' },
      { id: 'years', label: 'Term (Years)', type: 'number', default: 5, min: 0.5, max: 40, step: 0.5, unit: 'yrs' },
      { id: 'freq', label: 'Payment Frequency', type: 'select', default: '12', options: [
        { value: '12', label: 'Monthly (12/yr)' },
        { value: '26', label: 'Bi-Weekly (26/yr)' },
        { value: '52', label: 'Weekly (52/yr)' },
        { value: '4', label: 'Quarterly (4/yr)' }
      ]}
    ],
    compute(v) {
      const ppy = Number(v.freq) || 12;
      const loan = num(v.amount);
      const n = Math.max(1, Math.round(num(v.years) * ppy));
      const r = Math.max(0, num(v.rate)) / 100 / ppy;
      const pay = pmt(loan, r, n);
      const total = pay * n;
      const intr = total - loan;
      return okResult(
        { label: `Payment (${ppy}/yr)`, value: fmtMoney(pay), raw: pay },
        [
          { label: 'Total Payments', value: String(n), raw: n },
          { label: 'Total Interest', value: fmtMoney(intr), raw: intr },
          { label: 'Total Repaid', value: fmtMoney(total), raw: total }
        ],
        []
      );
    }
  },
  {
    slug: 'credit-card-calculator',
    name: 'Credit Card Calculator',
    category: 'loans-credit',
    shortDesc: 'Calculate how long it takes to pay off a single credit card and how much interest you will pay.',
    keywords: ['credit card interest', 'minimum payment', 'apr'],
    assumptions: 'Assumes fixed monthly payment with no new charges added to the card.',
    inputs: [
      { id: 'balance', label: 'Current Balance', type: 'number', default: 6500, min: 10, step: 100, unit: '$' },
      { id: 'apr', label: 'Interest Rate (APR)', type: 'number', default: 21.99, min: 0, max: 50, step: 0.25, unit: '%' },
      { id: 'monthlyPay', label: 'Monthly Payment', type: 'number', default: 250, min: 10, step: 10, unit: '$/mo' }
    ],
    compute(v) {
      let bal = num(v.balance);
      const r = Math.max(0, num(v.apr)) / 100 / 12;
      const pay = num(v.monthlyPay);
      const minCover = bal * r;
      if (pay <= minCover) return errResult(`Payment must exceed first month's interest (${fmtMoney(minCover)}).`);
      let months = 0;
      let totalInt = 0;
      while (bal > 0.01 && months < 600) {
        const intr = bal * r;
        const p = Math.min(bal + intr, pay);
        bal = bal + intr - p;
        totalInt += intr;
        months++;
      }
      return okResult(
        { label: 'Months to Pay Off', value: `${months} months`, raw: months, unit: `(${fmtNum(months / 12, 1)} yrs)` },
        [
          { label: 'Total Interest Paid', value: fmtMoney(totalInt), raw: totalInt },
          { label: 'Total Amount Paid', value: fmtMoney(num(v.balance) + totalInt), raw: num(v.balance) + totalInt },
          { label: 'First Month Interest', value: fmtMoney(minCover), raw: minCover }
        ],
        [`Doubling extra payment substantially reduces the ${fmtMoney(totalInt)} interest cost.`]
      );
    }
  },
  {
    slug: 'debt-payoff-calculator',
    name: 'Debt Payoff Calculator',
    category: 'loans-credit',
    shortDesc: 'Calculate the exact monthly payment needed to become debt-free by a target deadline.',
    keywords: ['debt free date', 'target payoff', 'loan payoff'],
    assumptions: 'Compounds monthly at the blended interest rate with fixed monthly installments.',
    inputs: [
      { id: 'debt', label: 'Total Debt Balance', type: 'number', default: 18000, min: 100, step: 250, unit: '$' },
      { id: 'apr', label: 'Average APR (%)', type: 'number', default: 15.5, min: 0, max: 50, step: 0.25, unit: '%' },
      { id: 'targetMonths', label: 'Target Payoff (Months)', type: 'number', default: 24, min: 1, max: 360, step: 1, unit: 'mo' }
    ],
    compute(v) {
      const n = Math.max(1, Math.round(num(v.targetMonths)));
      const amort = buildAmortization(num(v.debt), num(v.apr), n);
      return okResult(
        { label: 'Required Monthly Payment', value: fmtMoney(amort.basePayment), raw: amort.basePayment, unit: '/month' },
        [
          { label: 'Total Interest', value: fmtMoney(amort.totalInterest), raw: amort.totalInterest },
          { label: 'Total Paid', value: fmtMoney(amort.totalPaid), raw: amort.totalPaid },
          { label: 'Payoff Term', value: `${Math.floor(n / 12)}y ${n % 12}m`, raw: n }
        ],
        []
      );
    }
  },
  {
    slug: 'repayment-calculator',
    name: 'Repayment Calculator',
    category: 'loans-credit',
    shortDesc: 'Determine total repayment amount and monthly payment from loan balance, fee, and interest rate.',
    keywords: ['loan repayment', 'installment payoff', 'total cost'],
    assumptions: 'Upfront fees are added to principal if financed.',
    inputs: [
      { id: 'balance', label: 'Loan Balance', type: 'number', default: 12000, min: 100, step: 250, unit: '$' },
      { id: 'rate', label: 'Interest Rate', type: 'number', default: 8.5, min: 0, max: 40, step: 0.1, unit: '%' },
      { id: 'years', label: 'Repayment Period', type: 'number', default: 3, min: 0.5, max: 30, step: 0.5, unit: 'yrs' },
      { id: 'fee', label: 'Upfront Fee (Optional)', type: 'number', default: 0, min: 0, step: 50, unit: '$' }
    ],
    compute(v) {
      const principal = num(v.balance) + num(v.fee);
      const amort = buildAmortization(principal, num(v.rate), Math.max(1, num(v.years) * 12));
      return okResult(
        { label: 'Monthly Repayment', value: fmtMoney(amort.basePayment), raw: amort.basePayment, unit: '/month' },
        [
          { label: 'Total Repaid', value: fmtMoney(amort.totalPaid), raw: amort.totalPaid },
          { label: 'Total Interest', value: fmtMoney(amort.totalInterest), raw: amort.totalInterest },
          { label: 'Financed Balance', value: fmtMoney(principal), raw: principal }
        ],
        []
      );
    }
  },
  {
    slug: 'auto-lease-calculator',
    name: 'Auto Lease Calculator',
    category: 'loans-credit',
    shortDesc: 'Calculate monthly car lease payments using MSRP, negotiated cap cost, residual %, money factor, and tax.',
    keywords: ['car lease', 'money factor', 'residual percentage'],
    assumptions: 'Standard US automotive lease formula: (Cap − Residual)/Term + (Cap + Residual)×MoneyFactor, plus sales tax.',
    inputs: [
      { id: 'msrp', label: 'MSRP (Sticker Price)', type: 'number', default: 38000, min: 5000, step: 500, unit: '$' },
      { id: 'negPrice', label: 'Negotiated Price', type: 'number', default: 36000, min: 5000, step: 500, unit: '$' },
      { id: 'down', label: 'Down Payment / Trade-In', type: 'number', default: 3000, min: 0, step: 250, unit: '$' },
      { id: 'residualPct', label: 'Residual Value % of MSRP', type: 'number', default: 58, min: 10, max: 90, step: 1, unit: '%' },
      { id: 'apr', label: 'Implied APR (%)', type: 'number', default: 5.5, min: 0, max: 25, step: 0.1, unit: '%' },
      { id: 'months', label: 'Lease Term (Months)', type: 'number', default: 36, min: 12, max: 60, step: 6, unit: 'mo' },
      { id: 'taxRate', label: 'Sales Tax Rate', type: 'number', default: 7.0, min: 0, max: 20, step: 0.1, unit: '%' }
    ],
    compute(v) {
      const msrp = num(v.msrp);
      const netCap = Math.max(0, num(v.negPrice) - num(v.down));
      const residual = msrp * (num(v.residualPct) / 100);
      const mf = Math.max(0, num(v.apr)) / 2400;
      const n = Math.max(1, num(v.months));
      const dep = (netCap - residual) / n;
      const rentCharge = (netCap + residual) * mf;
      const preTax = dep + rentCharge;
      const tax = preTax * (num(v.taxRate) / 100);
      const totalMo = preTax + tax;
      return okResult(
        { label: 'Monthly Lease Payment', value: fmtMoney(totalMo), raw: totalMo, unit: '/month' },
        [
          { label: 'Pre-Tax Payment', value: fmtMoney(preTax), raw: preTax },
          { label: 'Monthly Tax', value: fmtMoney(tax), raw: tax },
          { label: 'Money Factor', value: mf.toFixed(5), raw: mf },
          { label: 'Residual Value', value: fmtMoney(residual, '$', 0), raw: residual },
          { label: 'Total Lease Outlay (incl. Down)', value: fmtMoney(totalMo * n + num(v.down), '$', 0), raw: totalMo * n + num(v.down) }
        ],
        [`Depreciation fee: ${fmtMoney(dep)}/mo; Rent charge: ${fmtMoney(rentCharge)}/mo.`]
      );
    }
  },
  {
    slug: 'debt-to-income-ratio-calculator',
    name: 'Debt-to-Income Ratio Calculator',
    category: 'loans-credit',
    shortDesc: 'Compute your front-end (housing) and back-end (total) debt-to-income ratios for mortgage approval.',
    keywords: ['dti', 'mortgage qualification', '28/36'],
    assumptions: 'Lenders generally prefer back-end DTI under 36% (max ~43% for qualified mortgages).',
    inputs: [
      { id: 'grossIncome', label: 'Gross Monthly Income', type: 'number', default: 7500, min: 100, step: 100, unit: '$/mo' },
      { id: 'housing', label: 'Monthly Rent / Mortgage (PITI)', type: 'number', default: 1950, min: 0, step: 50, unit: '$/mo' },
      { id: 'auto', label: 'Auto Loan Payments', type: 'number', default: 420, min: 0, step: 25, unit: '$/mo' },
      { id: 'student', label: 'Student Loan Payments', type: 'number', default: 280, min: 0, step: 25, unit: '$/mo' },
      { id: 'creditCards', label: 'Credit Card Minimums', type: 'number', default: 150, min: 0, step: 25, unit: '$/mo' },
      { id: 'otherDebt', label: 'Other Monthly Debts', type: 'number', default: 0, min: 0, step: 25, unit: '$/mo' }
    ],
    compute(v) {
      const inc = num(v.grossIncome);
      if (inc <= 0) return errResult('Gross monthly income must be greater than 0.');
      const h = num(v.housing);
      const other = num(v.auto) + num(v.student) + num(v.creditCards) + num(v.otherDebt);
      const total = h + other;
      const front = (h / inc) * 100;
      const back = (total / inc) * 100;
      const status = back <= 36 ? 'Healthy' : back <= 43 ? 'Manageable (Near QM Limit)' : 'High Risk';
      return okResult(
        { label: 'Back-End DTI Ratio', value: fmtPct(back, 1), raw: back },
        [
          { label: 'Front-End (Housing) DTI', value: fmtPct(front, 1), raw: front },
          { label: 'Total Monthly Debts', value: fmtMoney(total), raw: total },
          { label: 'Remaining Gross Income', value: fmtMoney(inc - total), raw: inc - total },
          { label: 'Rating', value: status, raw: back }
        ],
        [`Status: ${status}. Standard lender benchmark is ≤28% front-end and ≤36% back-end.`],
        {
          type: 'hbar',
          title: 'DTI vs. Lender Guidelines',
          items: [
            { label: 'Your Front-End', value: roundTo(front, 1), color: front <= 28 ? COLORS[1] : COLORS[2] },
            { label: 'Your Back-End', value: roundTo(back, 1), color: back <= 36 ? COLORS[0] : COLORS[3] },
            { label: 'QM Max Limit', value: 43, color: COLORS[4] }
          ]
        }
      );
    }
  },
  {
    slug: 'boat-loan-calculator',
    name: 'Boat Loan Calculator',
    category: 'loans-credit',
    shortDesc: 'Estimate monthly marine financing payments including down payment, trade-in, and sales tax.',
    keywords: ['marine loan', 'yacht financing', 'watercraft'],
    assumptions: 'Fixed-rate boat loan with typical 10–20 year marine amortization terms.',
    inputs: [
      { id: 'price', label: 'Boat Price', type: 'number', default: 65000, min: 1000, step: 1000, unit: '$' },
      { id: 'down', label: 'Down Payment', type: 'number', default: 13000, min: 0, step: 500, unit: '$' },
      { id: 'taxRate', label: 'Sales Tax Rate', type: 'number', default: 6.0, min: 0, max: 20, step: 0.1, unit: '%' },
      { id: 'rate', label: 'Interest Rate', type: 'number', default: 7.99, min: 0, max: 25, step: 0.1, unit: '%' },
      { id: 'years', label: 'Loan Term', type: 'number', default: 15, min: 2, max: 25, step: 1, unit: 'yrs' }
    ],
    compute(v) {
      const price = num(v.price);
      const tax = price * num(v.taxRate) / 100;
      const loan = Math.max(0, price + tax - num(v.down));
      const amort = buildAmortization(loan, num(v.rate), Math.max(1, num(v.years) * 12));
      return okResult(
        { label: 'Monthly Boat Payment', value: fmtMoney(amort.basePayment), raw: amort.basePayment, unit: '/month' },
        [
          { label: 'Total Financed Amount', value: fmtMoney(loan, '$', 0), raw: loan },
          { label: 'Sales Tax', value: fmtMoney(tax, '$', 0), raw: tax },
          { label: 'Total Interest', value: fmtMoney(amort.totalInterest, '$', 0), raw: amort.totalInterest },
          { label: 'Total Ownership Payment', value: fmtMoney(amort.totalPaid + num(v.down), '$', 0), raw: amort.totalPaid + num(v.down) }
        ],
        []
      );
    }
  },
  {
    slug: 'cash-back-or-low-interest-calculator',
    name: 'Cash Back or Low Interest Calculator',
    category: 'loans-credit',
    shortDesc: 'Decide whether a dealer cash-back rebate with higher bank APR beats promotional low-APR financing.',
    keywords: ['auto rebate', '0% apr', 'dealer incentive'],
    assumptions: 'Compares total payments across both loan options over the exact same loan term.',
    inputs: [
      { id: 'price', label: 'Vehicle Price (incl. Tax/Fees)', type: 'number', default: 36000, min: 1000, step: 500, unit: '$' },
      { id: 'down', label: 'Down Payment', type: 'number', default: 4000, min: 0, step: 500, unit: '$' },
      { id: 'months', label: 'Loan Term (Months)', type: 'number', default: 60, min: 12, max: 84, step: 6, unit: 'mo' },
      { id: 'cashBack', label: 'Cash Back Rebate', type: 'number', default: 3000, min: 0, step: 250, unit: '$' },
      { id: 'highApr', label: 'APR with Cash Back', type: 'number', default: 6.9, min: 0, max: 30, step: 0.1, unit: '%' },
      { id: 'lowApr', label: 'Promotional Low APR', type: 'number', default: 1.9, min: 0, max: 30, step: 0.1, unit: '%' }
    ],
    compute(v) {
      const base = Math.max(0, num(v.price) - num(v.down));
      const n = Math.max(1, num(v.months));
      const optCash = buildAmortization(Math.max(0, base - num(v.cashBack)), num(v.highApr), n);
      const optLow = buildAmortization(base, num(v.lowApr), n);
      const diff = optLow.totalPaid - optCash.totalPaid;
      const winner = diff >= 0 ? 'Cash Back Rebate' : 'Low APR Financing';
      return okResult(
        { label: 'Better Deal', value: `${winner} (saves ${fmtMoney(Math.abs(diff))})`, raw: Math.abs(diff) },
        [
          { label: 'Cash Back Monthly', value: fmtMoney(optCash.basePayment), raw: optCash.basePayment },
          { label: 'Cash Back Total Paid', value: fmtMoney(optCash.totalPaid), raw: optCash.totalPaid },
          { label: 'Low APR Monthly', value: fmtMoney(optLow.basePayment), raw: optLow.basePayment },
          { label: 'Low APR Total Paid', value: fmtMoney(optLow.totalPaid), raw: optLow.totalPaid }
        ],
        [`${winner} saves ${fmtMoney(Math.abs(diff))} over ${n} months.`],
        {
          type: 'bar',
          title: 'Total Loan Payments',
          items: [
            { label: 'Cash Back + High APR', value: roundTo(optCash.totalPaid, 0), color: COLORS[0] },
            { label: 'Low APR Offer', value: roundTo(optLow.totalPaid, 0), color: COLORS[1] }
          ]
        }
      );
    }
  }
];


/* ===== src/tools/investment-business.js ===== */
// Investment, Interest & Business (22 calculators)
const TOOLS_INVESTMENT_BUSINESS = [
  {
    slug: 'currency-calculator',
    name: 'Currency Calculator',
    category: 'investment-business',
    shortDesc: 'Convert between 30 world currencies using bundled reference rates with an optional manual rate override.',
    keywords: ['fx', 'exchange rate', 'forex', 'usd', 'eur', 'gbp'],
    assumptions: 'Uses bundled offline reference rates relative to USD. Enter a custom rate (>0) to override with today’s live spot rate.',
    inputs: [
      { id: 'amount', label: 'Amount', type: 'number', default: 1000, min: 0, step: 10 },
      { id: 'from', label: 'From Currency', type: 'select', default: 'USD', options: FX_OPTIONS },
      { id: 'to', label: 'To Currency', type: 'select', default: 'EUR', options: FX_OPTIONS },
      { id: 'customRate', label: 'Manual Rate Override (Optional)', type: 'number', default: 0, min: 0, step: 0.0001, help: 'Leave 0 to use bundled reference rate.' }
    ],
    compute(v) {
      const amt = Math.max(0, num(v.amount));
      const from = v.from || 'USD';
      const to = v.to || 'EUR';
      const refRate = (FX_RATES[to] || 1) / (FX_RATES[from] || 1);
      const override = num(v.customRate);
      const rate = override > 0 ? override : refRate;
      const converted = amt * rate;
      const inv = rate > 0 ? 1 / rate : 0;
      return okResult(
        { label: `Converted (${from} → ${to})`, value: `${fmtNum(converted, 2)} ${to}`, raw: converted },
        [
          { label: `1 ${from} =`, value: `${fmtNum(rate, 4)} ${to}`, raw: rate },
          { label: `1 ${to} =`, value: `${fmtNum(inv, 4)} ${from}`, raw: inv },
          { label: 'Rate Source', value: override > 0 ? 'Manual Override' : 'Bundled Reference', raw: override > 0 ? 1 : 0 }
        ],
        [override > 0 ? 'Using your manual exchange rate override.' : 'Using bundled reference FX rates (offline snapshot). Enter a custom rate for live quotes.']
      );
    }
  },
  {
    slug: 'finance-calculator',
    name: 'Finance Calculator',
    category: 'investment-business',
    shortDesc: 'Classic Time Value of Money (TVM) solver for FV, PV, PMT, or total periods (N).',
    keywords: ['tvm', 'time value of money', 'financial calculator'],
    assumptions: 'Compounds once per period with ordinary annuity (end-of-period) or annuity-due timing.',
    inputs: [
      { id: 'solveFor', label: 'Solve For', type: 'select', default: 'fv', options: [
        { value: 'fv', label: 'Future Value (FV)' },
        { value: 'pv', label: 'Present Value (PV)' },
        { value: 'pmt', label: 'Payment per Period (PMT)' }
      ]},
      { id: 'n', label: 'Periods (N)', type: 'number', default: 120, min: 1, step: 1 },
      { id: 'rate', label: 'Rate per Year (I/Y %)', type: 'number', default: 7, min: 0, max: 100, step: 0.1, unit: '%' },
      { id: 'ppy', label: 'Compounds / Year', type: 'number', default: 12, min: 1, max: 365, step: 1 },
      { id: 'pv', label: 'Present Value (PV)', type: 'number', default: 10000, step: 500, unit: '$' },
      { id: 'pmt', label: 'Periodic Payment (PMT)', type: 'number', default: 300, step: 25, unit: '$' },
      { id: 'fv', label: 'Future Value (FV)', type: 'number', default: 100000, step: 1000, unit: '$' }
    ],
    compute(v) {
      const n = Math.max(1, num(v.n));
      const ppy = Math.max(1, num(v.ppy));
      const r = num(v.rate) / 100 / ppy;
      const pv = num(v.pv), pm = num(v.pmt), fv = num(v.fv);
      if (v.solveFor === 'fv') {
        const res = fvCompound(pv, pm, r, n);
        const contrib = pv + pm * n;
        return okResult({ label: 'Future Value (FV)', value: fmtMoney(res), raw: res }, [
          { label: 'Total Contributions', value: fmtMoney(contrib), raw: contrib },
          { label: 'Total Interest Earned', value: fmtMoney(res - contrib), raw: res - contrib }
        ]);
      }
      if (v.solveFor === 'pv') {
        const f = Math.pow(1 + r, n);
        const ann = Math.abs(r) < 1e-12 ? pm * n : pm * ((1 - Math.pow(1 + r, -n)) / r);
        const res = fv / f - ann;
        return okResult({ label: 'Present Value (PV)', value: fmtMoney(res), raw: res }, [
          { label: 'Target FV', value: fmtMoney(fv), raw: fv },
          { label: 'Discount Factor', value: fmtNum(1 / f, 4), raw: 1 / f }
        ]);
      }
      const f = Math.pow(1 + r, n);
      const rem = fv - pv * f;
      const res = Math.abs(r) < 1e-12 ? rem / n : rem * r / (f - 1);
      return okResult({ label: 'Required Payment (PMT)', value: fmtMoney(res), raw: res }, [
        { label: 'Total Periodic Payments', value: fmtMoney(res * n), raw: res * n },
        { label: 'Ending Target FV', value: fmtMoney(fv), raw: fv }
      ]);
    }
  },
  {
    slug: 'interest-rate-calculator',
    name: 'Interest Rate Calculator',
    category: 'investment-business',
    shortDesc: 'Solve for the effective interest rate of a loan from its principal, monthly payment, and term.',
    keywords: ['find apr', 'implied interest rate', 'loan rate solver'],
    assumptions: 'Uses binary search to solve the standard fixed-payment amortization equation.',
    inputs: [
      { id: 'loan', label: 'Loan Amount', type: 'number', default: 25000, min: 100, step: 500, unit: '$' },
      { id: 'monthlyPay', label: 'Monthly Payment', type: 'number', default: 500, min: 1, step: 10, unit: '$/mo' },
      { id: 'months', label: 'Loan Term (Months)', type: 'number', default: 60, min: 1, max: 480, step: 1, unit: 'mo' }
    ],
    compute(v) {
      const P = num(v.loan), pay = num(v.monthlyPay), n = Math.max(1, num(v.months));
      if (pay * n < P) return errResult('Total payments must be at least the loan principal.');
      const rMo = solveRate(P, pay, n);
      const apr = rMo * 12 * 100;
      const ear = (Math.pow(1 + rMo, 12) - 1) * 100;
      return okResult(
        { label: 'Annual Interest Rate (APR)', value: fmtPct(apr, 2), raw: apr },
        [
          { label: 'Effective Annual Rate (EAR)', value: fmtPct(ear, 2), raw: ear },
          { label: 'Total Paid', value: fmtMoney(pay * n), raw: pay * n },
          { label: 'Total Interest', value: fmtMoney(pay * n - P), raw: pay * n - P }
        ],
        []
      );
    }
  },
  {
    slug: 'simple-interest-calculator',
    name: 'Simple Interest Calculator',
    category: 'investment-business',
    shortDesc: 'Calculate simple interest earned or owed using I = P × r × t.',
    keywords: ['i=prt', 'flat interest', 'non-compounding'],
    assumptions: 'Interest accrues strictly on the original principal without compounding.',
    inputs: [
      { id: 'principal', label: 'Principal Amount', type: 'number', default: 10000, min: 0, step: 250, unit: '$' },
      { id: 'rate', label: 'Annual Interest Rate', type: 'number', default: 6.0, min: 0, max: 100, step: 0.1, unit: '%' },
      { id: 'years', label: 'Time Period (Years)', type: 'number', default: 5, min: 0, max: 100, step: 0.5, unit: 'yrs' }
    ],
    compute(v) {
      const P = num(v.principal), r = num(v.rate) / 100, t = num(v.years);
      const interest = P * r * t;
      const total = P + interest;
      return okResult(
        { label: 'Total Ending Balance', value: fmtMoney(total), raw: total },
        [
          { label: 'Total Interest', value: fmtMoney(interest), raw: interest },
          { label: 'Interest per Year', value: fmtMoney(P * r), raw: P * r },
          { label: 'Principal', value: fmtMoney(P), raw: P }
        ],
        [`Formula: I = ${fmtMoney(P)} × ${fmtPct(r * 100, 2)} × ${t} = ${fmtMoney(interest)}.`],
        {
          type: 'donut',
          title: 'Principal vs. Simple Interest',
          items: [
            { label: 'Principal', value: roundTo(P, 2), color: COLORS[0] },
            { label: 'Interest', value: roundTo(interest, 2), color: COLORS[1] }
          ]
        }
      );
    }
  },
  {
    slug: 'bond-calculator',
    name: 'Bond Calculator',
    category: 'investment-business',
    shortDesc: 'Price a fixed-coupon bond from yield to maturity (YTM), or estimate current yield.',
    keywords: ['bond pricing', 'ytm', 'coupon', 'par value'],
    assumptions: 'Semi-annual or annual coupon payments discounted at the stated yield to maturity.',
    inputs: [
      { id: 'faceValue', label: 'Face (Par) Value', type: 'number', default: 1000, min: 100, step: 100, unit: '$' },
      { id: 'couponRate', label: 'Annual Coupon Rate', type: 'number', default: 5.0, min: 0, max: 30, step: 0.125, unit: '%' },
      { id: 'ytm', label: 'Yield to Maturity (YTM)', type: 'number', default: 6.0, min: 0, max: 30, step: 0.125, unit: '%' },
      { id: 'years', label: 'Years to Maturity', type: 'number', default: 10, min: 0.5, max: 50, step: 0.5, unit: 'yrs' },
      { id: 'freq', label: 'Coupon Frequency', type: 'select', default: '2', options: [
        { value: '2', label: 'Semi-Annual (2/yr)' },
        { value: '1', label: 'Annual (1/yr)' },
        { value: '4', label: 'Quarterly (4/yr)' }
      ]}
    ],
    compute(v) {
      const F = num(v.faceValue);
      const m = Number(v.freq) || 2;
      const n = Math.max(1, num(v.years) * m);
      const c = F * (num(v.couponRate) / 100) / m;
      const y = num(v.ytm) / 100 / m;
      const pvCoupons = pvAnnuity(c, y, n);
      const pvFace = F / Math.pow(1 + y, n);
      const price = pvCoupons + pvFace;
      const curYield = price > 0 ? ((c * m) / price) * 100 : 0;
      const status = Math.abs(price - F) < 0.01 ? 'Par Bond' : price < F ? 'Discount Bond' : 'Premium Bond';
      return okResult(
        { label: 'Bond Fair Price', value: fmtMoney(price), raw: price },
        [
          { label: 'Current Yield', value: fmtPct(curYield, 2), raw: curYield },
          { label: 'Coupon Payment', value: fmtMoney(c), raw: c },
          { label: 'PV of Coupons', value: fmtMoney(pvCoupons), raw: pvCoupons },
          { label: 'PV of Face Value', value: fmtMoney(pvFace), raw: pvFace },
          { label: 'Trading Status', value: status, raw: price - F }
        ],
        [`Total coupons received over life of bond: ${fmtMoney(c * n)}.`]
      );
    }
  },
  {
    slug: 'depreciation-calculator',
    name: 'Depreciation Calculator',
    category: 'investment-business',
    shortDesc: 'Generate depreciation schedules using Straight-Line, Double Declining, or Sum-of-Years-Digits.',
    keywords: ['asset depreciation', 'straight line', 'ddb', 'syd'],
    assumptions: 'Book value never depreciates below the specified salvage value.',
    inputs: [
      { id: 'cost', label: 'Asset Cost', type: 'number', default: 50000, min: 100, step: 500, unit: '$' },
      { id: 'salvage', label: 'Salvage Value', type: 'number', default: 5000, min: 0, step: 250, unit: '$' },
      { id: 'life', label: 'Useful Life (Years)', type: 'number', default: 5, min: 1, max: 50, step: 1, unit: 'yrs' },
      { id: 'method', label: 'Method', type: 'select', default: 'sl', options: [
        { value: 'sl', label: 'Straight-Line (SL)' },
        { value: 'ddb', label: 'Double Declining Balance (DDB)' },
        { value: 'syd', label: 'Sum-of-Years-Digits (SYD)' }
      ]}
    ],
    compute(v) {
      const cost = num(v.cost), salvage = clamp(num(v.salvage), 0, cost), life = Math.max(1, Math.round(num(v.life)));
      const depBase = cost - salvage;
      const rows = [];
      let book = cost;
      const sydSum = (life * (life + 1)) / 2;
      const lineItems = [];
      for (let yr = 1; yr <= life; yr++) {
        let dep = 0;
        if (v.method === 'sl') dep = depBase / life;
        else if (v.method === 'ddb') {
          dep = book * (2 / life);
          if (book - dep < salvage) dep = Math.max(0, book - salvage);
        } else {
          dep = depBase * ((life - yr + 1) / sydSum);
        }
        book = Math.max(salvage, book - dep);
        rows.push([yr, fmtMoney(dep), fmtMoney(cost - book), fmtMoney(book)]);
        lineItems.push({ label: `Y${yr}`, value: roundTo(book, 0), color: COLORS[0] });
      }
      return okResult(
        { label: 'Year 1 Depreciation', value: rows[0][1], raw: parseFloat(rows[0][1].replace(/[$,]/g, '')) || 0 },
        [
          { label: 'Total Depreciable Base', value: fmtMoney(depBase), raw: depBase },
          { label: 'Final Book Value', value: fmtMoney(book), raw: book },
          { label: 'Avg Annual Depreciation', value: fmtMoney(depBase / life), raw: depBase / life }
        ],
        [],
        { type: 'line', title: 'Book Value Schedule', items: lineItems },
        { title: 'Depreciation Schedule', columns: ['Year', 'Depreciation', 'Accumulated', 'Ending Book Value'], rows }
      );
    }
  },
  {
    slug: 'margin-calculator',
    name: 'Margin Calculator',
    category: 'investment-business',
    shortDesc: 'Calculate gross profit margin, markup percentage, profit dollars, and selling price from cost.',
    keywords: ['gross margin', 'markup', 'profitability', 'pricing'],
    assumptions: 'Margin = Profit / Revenue; Markup = Profit / Cost.',
    inputs: [
      { id: 'cost', label: 'Cost of Goods', type: 'number', default: 65, min: 0, step: 1, unit: '$' },
      { id: 'revenue', label: 'Selling Price (Revenue)', type: 'number', default: 100, min: 0, step: 1, unit: '$' }
    ],
    compute(v) {
      const cost = num(v.cost), rev = num(v.revenue);
      const profit = rev - cost;
      const margin = rev > 0 ? (profit / rev) * 100 : 0;
      const markup = cost > 0 ? (profit / cost) * 100 : 0;
      return okResult(
        { label: 'Gross Profit Margin', value: fmtPct(margin, 2), raw: margin },
        [
          { label: 'Gross Profit', value: fmtMoney(profit), raw: profit },
          { label: 'Markup Percentage', value: fmtPct(markup, 2), raw: markup },
          { label: 'Cost Ratio', value: fmtPct(rev > 0 ? (cost / rev) * 100 : 0, 2), raw: rev > 0 ? (cost / rev) * 100 : 0 }
        ],
        [],
        {
          type: 'donut',
          title: 'Revenue Composition',
          items: [
            { label: 'Cost', value: roundTo(Math.max(0, cost), 2), color: COLORS[3] },
            { label: 'Gross Profit', value: roundTo(Math.max(0, profit), 2), color: COLORS[1] }
          ]
        }
      );
    }
  },
  {
    slug: 'irr-calculator',
    name: 'IRR Calculator',
    category: 'investment-business',
    shortDesc: 'Calculate Internal Rate of Return (IRR) and Net Present Value (NPV) for periodic cash flows.',
    keywords: ['internal rate of return', 'npv', 'dcf', 'cash flow'],
    assumptions: 'First value is Year 0 (typically negative initial investment). Comma-separated annual cash flows.',
    inputs: [
      { id: 'cashflows', label: 'Cash Flows (Year 0, 1, 2, ...)', type: 'textarea', default: '-100000, 25000, 32000, 38000, 42000' },
      { id: 'discountRate', label: 'Discount Rate (for NPV)', type: 'number', default: 10, min: -50, max: 100, step: 0.5, unit: '%' }
    ],
    compute(v) {
      const cfs = parseNumberList(v.cashflows);
      if (cfs.length < 2) return errResult('Enter at least two cash flow values.');
      const irr = solveIRR(cfs);
      if (!Number.isFinite(irr)) return errResult('IRR requires both positive and negative cash flows.');
      const npvVal = npv(num(v.discountRate) / 100, cfs);
      const totalNet = cfs.reduce((a, b) => a + b, 0);
      return okResult(
        { label: 'Internal Rate of Return (IRR)', value: fmtPct(irr * 100, 2), raw: irr * 100 },
        [
          { label: `NPV @ ${fmtPct(num(v.discountRate), 1)}`, value: fmtMoney(npvVal), raw: npvVal },
          { label: 'Total Net Cash Flow', value: fmtMoney(totalNet), raw: totalNet },
          { label: 'Periods Analyzed', value: String(cfs.length - 1), raw: cfs.length - 1 }
        ],
        [npvVal >= 0 ? 'Project creates value (NPV ≥ 0) at your discount rate.' : 'Project destroys value (NPV < 0) at your discount rate.'],
        {
          type: 'bar',
          title: 'Cash Flow Timeline',
          items: cfs.map((cf, i) => ({ label: `Y${i}`, value: roundTo(cf, 0), color: cf < 0 ? COLORS[3] : COLORS[1] }))
        }
      );
    }
  },
  {
    slug: 'apr-calculator',
    name: 'APR Calculator',
    category: 'investment-business',
    shortDesc: 'Calculate the true Annual Percentage Rate (APR) of a loan including upfront fees and points.',
    keywords: ['effective apr', 'closing costs', 'loan fees'],
    assumptions: 'Finds the annualized internal rate of return equating net proceeds received to scheduled loan payments.',
    inputs: [
      { id: 'loan', label: 'Loan Amount', type: 'number', default: 300000, min: 100, step: 1000, unit: '$' },
      { id: 'rate', label: 'Stated Interest Rate', type: 'number', default: 6.5, min: 0, max: 40, step: 0.05, unit: '%' },
      { id: 'years', label: 'Loan Term', type: 'number', default: 30, min: 1, max: 40, step: 1, unit: 'yrs' },
      { id: 'fees', label: 'Upfront Fees / Points', type: 'number', default: 6000, min: 0, step: 250, unit: '$' }
    ],
    compute(v) {
      const loan = num(v.loan), fees = num(v.fees), n = Math.max(1, Math.round(num(v.years) * 12));
      const net = Math.max(1, loan - fees);
      const moPay = pmt(loan, Math.max(0, num(v.rate)) / 100 / 12, n);
      const apr = solveRate(net, moPay, n) * 12 * 100;
      return okResult(
        { label: 'True Loan APR', value: fmtPct(apr, 3), raw: apr },
        [
          { label: 'Stated Note Rate', value: fmtPct(num(v.rate), 3), raw: num(v.rate) },
          { label: 'APR Spread', value: `+${fmtPct(apr - num(v.rate), 3)}`, raw: apr - num(v.rate) },
          { label: 'Monthly Payment', value: fmtMoney(moPay), raw: moPay },
          { label: 'Total Interest + Fees', value: fmtMoney(moPay * n - loan + fees, '$', 0), raw: moPay * n - loan + fees }
        ],
        ['APR reflects both interest rate and financed/upfront origination fees.']
      );
    }
  },
  {
    slug: 'present-value-calculator',
    name: 'Present Value Calculator',
    category: 'investment-business',
    shortDesc: 'Discount a future lump sum and/or series of periodic payments back to today’s value.',
    keywords: ['pv', 'discounting', 'dcf'],
    assumptions: 'Ordinary annuity (payments at end of period).',
    inputs: [
      { id: 'fv', label: 'Future Value Lump Sum', type: 'number', default: 50000, min: 0, step: 500, unit: '$' },
      { id: 'pmt', label: 'Periodic Cash Flow (Optional)', type: 'number', default: 0, min: 0, step: 100, unit: '$' },
      { id: 'rate', label: 'Annual Discount Rate', type: 'number', default: 6.5, min: 0, max: 50, step: 0.25, unit: '%' },
      { id: 'years', label: 'Number of Years', type: 'number', default: 10, min: 0, max: 100, step: 1, unit: 'yrs' }
    ],
    compute(v) {
      const r = num(v.rate) / 100, n = num(v.years);
      const pvFv = num(v.fv) / Math.pow(1 + r, n);
      const pvPm = pvAnnuity(num(v.pmt), r, n);
      const total = pvFv + pvPm;
      return okResult(
        { label: 'Present Value (PV)', value: fmtMoney(total), raw: total },
        [
          { label: 'PV of Lump Sum', value: fmtMoney(pvFv), raw: pvFv },
          { label: 'PV of Annuity', value: fmtMoney(pvPm), raw: pvPm },
          { label: 'Total Discount Amount', value: fmtMoney((num(v.fv) + num(v.pmt) * n) - total), raw: (num(v.fv) + num(v.pmt) * n) - total }
        ],
        []
      );
    }
  },
  {
    slug: 'commission-calculator',
    name: 'Commission Calculator',
    category: 'investment-business',
    shortDesc: 'Compute sales commission earnings, base + commission total pay, or required sales quota.',
    keywords: ['sales commission', 'bonus', 'payout'],
    assumptions: 'Simple percentage of gross sales price plus optional base salary.',
    inputs: [
      { id: 'sales', label: 'Total Sales Revenue', type: 'number', default: 150000, min: 0, step: 1000, unit: '$' },
      { id: 'commRate', label: 'Commission Rate', type: 'number', default: 6.0, min: 0, max: 100, step: 0.25, unit: '%' },
      { id: 'basePay', label: 'Base Salary (Optional)', type: 'number', default: 0, min: 0, step: 250, unit: '$' }
    ],
    compute(v) {
      const sales = num(v.sales), rate = num(v.commRate) / 100, base = num(v.basePay);
      const comm = sales * rate;
      const total = comm + base;
      return okResult(
        { label: 'Commission Earned', value: fmtMoney(comm), raw: comm },
        [
          { label: 'Total Compensation', value: fmtMoney(total), raw: total },
          { label: 'Effective Rate on Sales', value: fmtPct(sales > 0 ? (total / sales) * 100 : 0, 2), raw: sales > 0 ? (total / sales) * 100 : 0 },
          { label: 'Net Revenue After Comm.', value: fmtMoney(sales - comm), raw: sales - comm }
        ],
        []
      );
    }
  },
  {
    slug: 'interest-calculator',
    name: 'Interest Calculator',
    category: 'investment-business',
    shortDesc: 'Project interest earned over time with initial deposit, recurring additions, and taxes.',
    keywords: ['savings growth', 'after-tax interest', 'compound'],
    assumptions: 'Monthly contributions compounded according to selected frequency; optional tax deducted from interest.',
    inputs: [
      { id: 'initial', label: 'Starting Principal', type: 'number', default: 10000, min: 0, step: 500, unit: '$' },
      { id: 'monthly', label: 'Monthly Contribution', type: 'number', default: 250, min: 0, step: 25, unit: '$/mo' },
      { id: 'rate', label: 'Annual Interest Rate', type: 'number', default: 5.5, min: 0, max: 40, step: 0.1, unit: '%' },
      { id: 'years', label: 'Time Horizon (Years)', type: 'number', default: 10, min: 1, max: 60, step: 1, unit: 'yrs' },
      { id: 'taxRate', label: 'Tax Rate on Interest', type: 'number', default: 0, min: 0, max: 60, step: 1, unit: '%' }
    ],
    compute(v) {
      const yrs = Math.max(1, Math.round(num(v.years)));
      const r = num(v.rate) / 100 / 12;
      const tax = clamp(num(v.taxRate), 0, 100) / 100;
      let bal = num(v.initial), contrib = bal, totalInt = 0;
      const pts = [];
      for (let y = 1; y <= yrs; y++) {
        for (let m = 0; m < 12; m++) {
          const intr = bal * r * (1 - tax);
          bal += intr + num(v.monthly);
          contrib += num(v.monthly);
          totalInt += intr;
        }
        pts.push({ label: `Y${y}`, value: roundTo(bal, 0), color: COLORS[1] });
      }
      return okResult(
        { label: 'Ending Balance', value: fmtMoney(bal), raw: bal },
        [
          { label: 'Total Contributions', value: fmtMoney(contrib), raw: contrib },
          { label: 'Net Interest Earned', value: fmtMoney(totalInt), raw: totalInt },
          { label: 'Initial Principal', value: fmtMoney(num(v.initial)), raw: num(v.initial) }
        ],
        [],
        { type: 'line', title: 'Growth Over Time', items: pts }
      );
    }
  },
  {
    slug: 'investment-calculator',
    name: 'Investment Calculator',
    category: 'investment-business',
    shortDesc: 'Project long-term portfolio value with recurring contributions and expected annual return.',
    keywords: ['portfolio growth', 'wealth', 'stocks', 'etf'],
    assumptions: 'Compounds monthly using nominal annual return rate.',
    inputs: [
      { id: 'initial', label: 'Starting Amount', type: 'number', default: 25000, min: 0, step: 1000, unit: '$' },
      { id: 'monthly', label: 'Monthly Contribution', type: 'number', default: 500, min: 0, step: 50, unit: '$/mo' },
      { id: 'rate', label: 'Expected Annual Return', type: 'number', default: 8.0, min: -10, max: 35, step: 0.25, unit: '%' },
      { id: 'years', label: 'Years to Grow', type: 'number', default: 20, min: 1, max: 60, step: 1, unit: 'yrs' }
    ],
    compute(v) {
      const yrs = Math.max(1, Math.round(num(v.years)));
      const r = num(v.rate) / 100 / 12;
      let bal = num(v.initial), contrib = bal;
      const pts = [];
      for (let y = 1; y <= yrs; y++) {
        for (let m = 0; m < 12; m++) {
          bal = bal * (1 + r) + num(v.monthly);
          contrib += num(v.monthly);
        }
        pts.push({ label: `Y${y}`, value: roundTo(bal, 0), color: COLORS[0] });
      }
      const gain = bal - contrib;
      return okResult(
        { label: 'Projected Portfolio Value', value: fmtMoney(bal, '$', 0), raw: bal },
        [
          { label: 'Total Contributions', value: fmtMoney(contrib, '$', 0), raw: contrib },
          { label: 'Investment Gains', value: fmtMoney(gain, '$', 0), raw: gain },
          { label: 'Return Multiple', value: `${fmtNum(contrib > 0 ? bal / contrib : 0, 2)}x`, raw: contrib > 0 ? bal / contrib : 0 }
        ],
        [],
        { type: 'line', title: 'Portfolio Projection', items: pts }
      );
    }
  },
  {
    slug: 'inflation-calculator',
    name: 'Inflation Calculator',
    category: 'investment-business',
    shortDesc: 'Measure future cost equivalence and purchasing power erosion at any annual inflation rate.',
    keywords: ['cpi', 'purchasing power', 'future dollars'],
    assumptions: 'Compounds average annual inflation rate steadily over the chosen number of years.',
    inputs: [
      { id: 'amount', label: 'Amount in Today’s Dollars', type: 'number', default: 1000, min: 0, step: 100, unit: '$' },
      { id: 'inflationRate', label: 'Annual Inflation Rate', type: 'number', default: 3.0, min: -5, max: 50, step: 0.1, unit: '%' },
      { id: 'years', label: 'Number of Years', type: 'number', default: 20, min: 1, max: 100, step: 1, unit: 'yrs' }
    ],
    compute(v) {
      const a = num(v.amount), r = num(v.inflationRate) / 100, t = num(v.years);
      const futureCost = a * Math.pow(1 + r, t);
      const realValue = a / Math.pow(1 + r, t);
      const cumPct = (Math.pow(1 + r, t) - 1) * 100;
      return okResult(
        { label: 'Equivalent Future Cost', value: fmtMoney(futureCost), raw: futureCost },
        [
          { label: 'Future Purchasing Power of Same $', value: fmtMoney(realValue), raw: realValue },
          { label: 'Cumulative Inflation', value: fmtPct(cumPct, 1), raw: cumPct },
          { label: 'Purchasing Power Lost', value: fmtPct(a > 0 ? ((a - realValue) / a) * 100 : 0, 1), raw: a > 0 ? ((a - realValue) / a) * 100 : 0 }
        ],
        [`What costs ${fmtMoney(a)} today will require ${fmtMoney(futureCost)} in ${t} years.`]
      );
    }
  },
  {
    slug: 'compound-interest-calculator',
    name: 'Compound Interest Calculator',
    category: 'investment-business',
    shortDesc: 'Compute compound interest with selectable compounding frequency (daily, monthly, quarterly, annual).',
    keywords: ['compounding', 'apy', 'exponential growth'],
    assumptions: 'Regular monthly contributions grow alongside the chosen compounding frequency.',
    inputs: [
      { id: 'principal', label: 'Initial Investment', type: 'number', default: 10000, min: 0, step: 500, unit: '$' },
      { id: 'monthly', label: 'Monthly Contribution', type: 'number', default: 200, min: 0, step: 25, unit: '$/mo' },
      { id: 'rate', label: 'Nominal Annual Rate', type: 'number', default: 7.0, min: 0, max: 50, step: 0.1, unit: '%' },
      { id: 'years', label: 'Years', type: 'number', default: 15, min: 1, max: 60, step: 1, unit: 'yrs' },
      { id: 'freq', label: 'Compounding Frequency', type: 'select', default: '12', options: [
        { value: '1', label: 'Annually (1/yr)' },
        { value: '4', label: 'Quarterly (4/yr)' },
        { value: '12', label: 'Monthly (12/yr)' },
        { value: '365', label: 'Daily (365/yr)' }
      ]}
    ],
    compute(v) {
      const m = Number(v.freq) || 12;
      const rNom = num(v.rate) / 100;
      const apy = (Math.pow(1 + rNom / m, m) - 1) * 100;
      const rEffMo = Math.pow(1 + apy / 100, 1 / 12) - 1;
      const yrs = Math.max(1, Math.round(num(v.years)));
      let bal = num(v.principal), contrib = bal;
      const pts = [];
      for (let y = 1; y <= yrs; y++) {
        for (let i = 0; i < 12; i++) {
          bal = bal * (1 + rEffMo) + num(v.monthly);
          contrib += num(v.monthly);
        }
        pts.push({ label: `Y${y}`, value: roundTo(bal, 0), color: COLORS[1] });
      }
      return okResult(
        { label: 'Future Balance', value: fmtMoney(bal), raw: bal },
        [
          { label: 'Effective APY', value: fmtPct(apy, 2), raw: apy },
          { label: 'Total Principal Contributed', value: fmtMoney(contrib), raw: contrib },
          { label: 'Total Compound Interest', value: fmtMoney(bal - contrib), raw: bal - contrib }
        ],
        [],
        { type: 'line', title: 'Compounding Growth Curve', items: pts }
      );
    }
  },
  {
    slug: 'savings-calculator',
    name: 'Savings Calculator',
    category: 'investment-business',
    shortDesc: 'Plan your savings balance growth with recurring deposits and high-yield APY.',
    keywords: ['hysa', 'emergency fund', 'savings goal'],
    assumptions: 'Compounds monthly using the stated annual APY.',
    inputs: [
      { id: 'initial', label: 'Starting Savings', type: 'number', default: 5000, min: 0, step: 250, unit: '$' },
      { id: 'monthly', label: 'Monthly Deposit', type: 'number', default: 400, min: 0, step: 25, unit: '$/mo' },
      { id: 'apy', label: 'Annual Interest (APY)', type: 'number', default: 4.5, min: 0, max: 25, step: 0.1, unit: '%' },
      { id: 'years', label: 'Years to Save', type: 'number', default: 5, min: 1, max: 50, step: 1, unit: 'yrs' }
    ],
    compute(v) {
      const r = num(v.apy) / 100 / 12;
      const n = Math.max(1, Math.round(num(v.years) * 12));
      const fv = fvCompound(num(v.initial), num(v.monthly), r, n);
      const contrib = num(v.initial) + num(v.monthly) * n;
      const interest = fv - contrib;
      return okResult(
        { label: 'Total Savings Balance', value: fmtMoney(fv), raw: fv },
        [
          { label: 'Total Deposits', value: fmtMoney(contrib), raw: contrib },
          { label: 'Interest Earned', value: fmtMoney(interest), raw: interest },
          { label: 'Final Year Monthly Interest', value: fmtMoney(fv * r), raw: fv * r }
        ],
        [],
        {
          type: 'donut',
          title: 'Deposits vs. Interest',
          items: [
            { label: 'Total Deposits', value: roundTo(contrib, 0), color: COLORS[0] },
            { label: 'Interest Earned', value: roundTo(interest, 0), color: COLORS[1] }
          ]
        }
      );
    }
  },
  {
    slug: 'cd-calculator',
    name: 'CD Calculator',
    category: 'investment-business',
    shortDesc: 'Compute Certificate of Deposit (CD) maturity value, APY, and interest earned.',
    keywords: ['certificate of deposit', 'fixed deposit', 'maturity'],
    assumptions: 'Assumes no early withdrawals and interest stays reinvested until maturity.',
    inputs: [
      { id: 'deposit', label: 'Initial Deposit', type: 'number', default: 10000, min: 100, step: 500, unit: '$' },
      { id: 'rate', label: 'Interest Rate (Nominal)', type: 'number', default: 4.85, min: 0, max: 25, step: 0.05, unit: '%' },
      { id: 'months', label: 'CD Term (Months)', type: 'number', default: 18, min: 1, max: 120, step: 1, unit: 'mo' },
      { id: 'comp', label: 'Compounding', type: 'select', default: '365', options: [
        { value: '365', label: 'Daily' },
        { value: '12', label: 'Monthly' },
        { value: '4', label: 'Quarterly' },
        { value: '1', label: 'Annually' }
      ]}
    ],
    compute(v) {
      const P = num(v.deposit), r = num(v.rate) / 100, t = num(v.months) / 12, m = Number(v.comp) || 365;
      const total = P * Math.pow(1 + r / m, m * t);
      const apy = (Math.pow(1 + r / m, m) - 1) * 100;
      return okResult(
        { label: 'CD Maturity Value', value: fmtMoney(total), raw: total },
        [
          { label: 'Interest Earned', value: fmtMoney(total - P), raw: total - P },
          { label: 'Effective APY', value: fmtPct(apy, 2), raw: apy },
          { label: 'Term Length', value: `${num(v.months)} months`, raw: num(v.months) }
        ],
        []
      );
    }
  },
  {
    slug: 'mutual-fund-calculator',
    name: 'Mutual Fund Calculator',
    category: 'investment-business',
    shortDesc: 'Estimate mutual fund returns net of expense ratio and front-end sales load.',
    keywords: ['expense ratio', 'fund fees', 'etf fees', 'load'],
    assumptions: 'Expense ratio reduces annual compounding return; front-end load deducts from initial & ongoing deposits.',
    inputs: [
      { id: 'initial', label: 'Initial Investment', type: 'number', default: 15000, min: 0, step: 500, unit: '$' },
      { id: 'monthly', label: 'Monthly Investment', type: 'number', default: 300, min: 0, step: 50, unit: '$/mo' },
      { id: 'grossReturn', label: 'Gross Annual Return', type: 'number', default: 8.5, min: -10, max: 30, step: 0.25, unit: '%' },
      { id: 'expenseRatio', label: 'Annual Expense Ratio', type: 'number', default: 0.75, min: 0, max: 5, step: 0.05, unit: '%' },
      { id: 'frontLoad', label: 'Front-End Load %', type: 'number', default: 0, min: 0, max: 10, step: 0.25, unit: '%' },
      { id: 'years', label: 'Holding Period', type: 'number', default: 20, min: 1, max: 50, step: 1, unit: 'yrs' }
    ],
    compute(v) {
      const n = Math.max(1, Math.round(num(v.years) * 12));
      const loadFactor = 1 - clamp(num(v.frontLoad), 0, 20) / 100;
      const rGross = num(v.grossReturn) / 100 / 12;
      const rNet = (num(v.grossReturn) - num(v.expenseRatio)) / 100 / 12;
      const grossBal = fvCompound(num(v.initial), num(v.monthly), rGross, n);
      const netBal = fvCompound(num(v.initial) * loadFactor, num(v.monthly) * loadFactor, rNet, n);
      const feeDrag = Math.max(0, grossBal - netBal);
      const contrib = num(v.initial) + num(v.monthly) * n;
      return okResult(
        { label: 'Net Ending Value (After Fees)', value: fmtMoney(netBal, '$', 0), raw: netBal },
        [
          { label: 'Value Without Fees', value: fmtMoney(grossBal, '$', 0), raw: grossBal },
          { label: 'Total Fee Drag', value: fmtMoney(feeDrag, '$', 0), raw: feeDrag },
          { label: 'Total Contributions', value: fmtMoney(contrib, '$', 0), raw: contrib },
          { label: 'Net Profit', value: fmtMoney(netBal - contrib, '$', 0), raw: netBal - contrib }
        ],
        [`Fees consume ${fmtPct(grossBal > 0 ? (feeDrag / grossBal) * 100 : 0, 1)} of your gross ending portfolio.`],
        {
          type: 'bar',
          title: 'Impact of Fund Fees',
          items: [
            { label: 'No Fees', value: roundTo(grossBal, 0), color: COLORS[1] },
            { label: 'After Fees', value: roundTo(netBal, 0), color: COLORS[0] },
            { label: 'Lost to Fees', value: roundTo(feeDrag, 0), color: COLORS[3] }
          ]
        }
      );
    }
  },
  {
    slug: 'average-return-calculator',
    name: 'Average Return Calculator',
    category: 'investment-business',
    shortDesc: 'Compute both arithmetic mean return and geometric CAGR from a series of annual % returns.',
    keywords: ['cagr', 'annualized return', 'geometric mean'],
    assumptions: 'Enter percentage returns separated by commas (e.g. 10, -5, 18, 7).',
    inputs: [
      { id: 'returns', label: 'Annual Returns (%)', type: 'textarea', default: '12, -8, 15, 9, 21, -3' }
    ],
    compute(v) {
      const rets = parseNumberList(v.returns);
      if (!rets.length) return errResult('Enter at least one annual return percentage.');
      const arith = rets.reduce((a, b) => a + b, 0) / rets.length;
      const growthFactor = rets.reduce((prod, r) => prod * (1 + r / 100), 1);
      if (growthFactor <= 0) return errResult('Cumulative loss reached or exceeded 100%.');
      const geo = (Math.pow(growthFactor, 1 / rets.length) - 1) * 100;
      const cumRet = (growthFactor - 1) * 100;
      return okResult(
        { label: 'Geometric Avg Return (CAGR)', value: fmtPct(geo, 2), raw: geo },
        [
          { label: 'Arithmetic Mean Return', value: fmtPct(arith, 2), raw: arith },
          { label: 'Cumulative Total Return', value: fmtPct(cumRet, 2), raw: cumRet },
          { label: '$10,000 Grows To', value: fmtMoney(10000 * growthFactor), raw: 10000 * growthFactor },
          { label: 'Periods Count', value: String(rets.length), raw: rets.length }
        ],
        ['Geometric CAGR captures volatility drag and represents true compounded performance.']
      );
    }
  },
  {
    slug: 'roi-calculator',
    name: 'ROI Calculator',
    category: 'investment-business',
    shortDesc: 'Calculate Return on Investment (ROI), net profit, and annualized CAGR.',
    keywords: ['return on investment', 'cagr', 'profit'],
    assumptions: 'ROI = (Returned − Invested) / Invested × 100%.',
    inputs: [
      { id: 'invested', label: 'Amount Invested', type: 'number', default: 10000, min: 1, step: 500, unit: '$' },
      { id: 'returned', label: 'Amount Returned', type: 'number', default: 16500, min: 0, step: 500, unit: '$' },
      { id: 'years', label: 'Investment Length (Years)', type: 'number', default: 4, min: 0.1, max: 100, step: 0.5, unit: 'yrs' }
    ],
    compute(v) {
      const inv = num(v.invested), ret = num(v.returned), yrs = Math.max(0.01, num(v.years));
      if (inv <= 0) return errResult('Amount invested must be positive.');
      const gain = ret - inv;
      const roi = (gain / inv) * 100;
      const cagr = ret > 0 ? (Math.pow(ret / inv, 1 / yrs) - 1) * 100 : -100;
      return okResult(
        { label: 'Total ROI', value: fmtPct(roi, 2), raw: roi },
        [
          { label: 'Net Gain / Loss', value: fmtMoney(gain), raw: gain },
          { label: 'Annualized ROI (CAGR)', value: fmtPct(cagr, 2), raw: cagr },
          { label: 'Multiple', value: `${fmtNum(ret / inv, 2)}x`, raw: ret / inv }
        ],
        [],
        {
          type: 'bar',
          title: 'Invested vs. Returned',
          items: [
            { label: 'Invested', value: roundTo(inv, 0), color: COLORS[4] },
            { label: 'Returned', value: roundTo(ret, 0), color: gain >= 0 ? COLORS[1] : COLORS[3] }
          ]
        }
      );
    }
  },
  {
    slug: 'payback-period-calculator',
    name: 'Payback Period Calculator',
    category: 'investment-business',
    shortDesc: 'Calculate simple and discounted payback periods for a capital investment.',
    keywords: ['breakeven time', 'capital budgeting', 'discounted payback'],
    assumptions: 'Assumes level annual net cash inflows after the initial investment.',
    inputs: [
      { id: 'initialCost', label: 'Initial Investment', type: 'number', default: 80000, min: 100, step: 1000, unit: '$' },
      { id: 'annualInflow', label: 'Annual Cash Inflow', type: 'number', default: 22000, min: 1, step: 500, unit: '$/yr' },
      { id: 'discountRate', label: 'Discount Rate (for Discounted)', type: 'number', default: 8, min: 0, max: 50, step: 0.5, unit: '%' }
    ],
    compute(v) {
      const cost = num(v.initialCost), inflow = num(v.annualInflow), r = num(v.discountRate) / 100;
      if (inflow <= 0) return errResult('Annual cash inflow must be positive.');
      const simpleYrs = cost / inflow;
      let cumPV = 0, discYrs = 0;
      for (let t = 1; t <= 100; t++) {
        const pv = inflow / Math.pow(1 + r, t);
        if (cumPV + pv >= cost) {
          discYrs = (t - 1) + (cost - cumPV) / pv;
          break;
        }
        cumPV += pv;
      }
      if (discYrs === 0) discYrs = 100;
      return okResult(
        { label: 'Simple Payback Period', value: `${fmtNum(simpleYrs, 2)} years`, raw: simpleYrs },
        [
          { label: 'In Months', value: `${fmtNum(simpleYrs * 12, 1)} months`, raw: simpleYrs * 12 },
          { label: 'Discounted Payback', value: discYrs >= 100 ? 'Never (>100 yrs)' : `${fmtNum(discYrs, 2)} years`, raw: discYrs },
          { label: 'Annual Cash Yield', value: fmtPct((inflow / cost) * 100, 1), raw: (inflow / cost) * 100 }
        ],
        []
      );
    }
  },
  {
    slug: 'future-value-calculator',
    name: 'Future Value Calculator',
    category: 'investment-business',
    shortDesc: 'Calculate the future value of an initial deposit plus regular periodic contributions.',
    keywords: ['fv', 'projection', 'growth'],
    assumptions: 'Compounds once per period with optional beginning-of-period (annuity due) deposits.',
    inputs: [
      { id: 'pv', label: 'Starting Value (PV)', type: 'number', default: 5000, min: 0, step: 250, unit: '$' },
      { id: 'pmt', label: 'Periodic Deposit (PMT)', type: 'number', default: 250, min: 0, step: 25, unit: '$' },
      { id: 'rate', label: 'Annual Interest Rate', type: 'number', default: 7.0, min: 0, max: 50, step: 0.1, unit: '%' },
      { id: 'years', label: 'Number of Years', type: 'number', default: 10, min: 1, max: 60, step: 1, unit: 'yrs' },
      { id: 'timing', label: 'Deposit Timing', type: 'select', default: 'end', options: [
        { value: 'end', label: 'End of Period (Ordinary)' },
        { value: 'start', label: 'Start of Period (Due)' }
      ]}
    ],
    compute(v) {
      const n = Math.max(1, Math.round(num(v.years) * 12));
      const r = num(v.rate) / 100 / 12;
      const due = v.timing === 'start';
      const fv = fvCompound(num(v.pv), num(v.pmt), r, n, due);
      const contrib = num(v.pv) + num(v.pmt) * n;
      return okResult(
        { label: 'Future Value (FV)', value: fmtMoney(fv), raw: fv },
        [
          { label: 'Total Contributions', value: fmtMoney(contrib), raw: contrib },
          { label: 'Total Interest Earned', value: fmtMoney(fv - contrib), raw: fv - contrib }
        ],
        []
      );
    }
  }
];


/* ===== src/tools/retirement-tax.js ===== */
// Retirement, Tax, Income & Budget (20 calculators)
const TOOLS_RETIREMENT_TAX = [
  {
    slug: 'income-tax-calculator',
    name: 'Income Tax Calculator',
    category: 'retirement-tax',
    shortDesc: 'Estimate 2025 US federal income tax, FICA payroll taxes, effective rate, and marginal bracket.',
    keywords: ['federal tax', 'tax bracket', 'effective tax rate', 'irs'],
    assumptions: 'Uses 2025 US federal progressive tax brackets, standard deduction, and FICA (6.2% SS + 1.45% Medicare).',
    inputs: [
      { id: 'grossIncome', label: 'Annual Gross Income', type: 'number', default: 95000, min: 0, step: 1000, unit: '$/yr' },
      { id: 'status', label: 'Filing Status', type: 'select', default: 'single', options: [
        { value: 'single', label: 'Single' },
        { value: 'married', label: 'Married Filing Jointly' },
        { value: 'hoh', label: 'Head of Household' }
      ]},
      { id: 'preTax', label: 'Pre-Tax Deductions (401k/HSA)', type: 'number', default: 6000, min: 0, step: 500, unit: '$/yr' },
      { id: 'stateTaxPct', label: 'Flat State Tax Rate (Est.)', type: 'number', default: 4.5, min: 0, max: 15, step: 0.25, unit: '%' }
    ],
    compute(v) {
      const gross = Math.max(0, num(v.grossIncome));
      const preTax = Math.min(gross, Math.max(0, num(v.preTax)));
      const stdDed = US_STD_DEDUCTION[v.status] || 15000;
      const taxable = Math.max(0, gross - preTax - stdDed);
      const fed = calcUSFederalTax(taxable, v.status);
      const ss = Math.min(gross, 176100) * 0.062;
      const medicare = gross * 0.0145 + (gross > (v.status === 'married' ? 250000 : 200000) ? (gross - (v.status === 'married' ? 250000 : 200000)) * 0.009 : 0);
      const state = taxable * (num(v.stateTaxPct) / 100);
      const totalTax = fed.tax + ss + medicare + state;
      const net = gross - preTax - totalTax;
      return okResult(
        { label: 'Estimated Total Tax', value: fmtMoney(totalTax, '$', 0), raw: totalTax },
        [
          { label: 'Federal Income Tax', value: fmtMoney(fed.tax, '$', 0), raw: fed.tax },
          { label: 'FICA (SS + Medicare)', value: fmtMoney(ss + medicare, '$', 0), raw: ss + medicare },
          { label: 'State Tax (Est.)', value: fmtMoney(state, '$', 0), raw: state },
          { label: 'Effective Tax Rate', value: fmtPct(gross > 0 ? (totalTax / gross) * 100 : 0, 1), raw: gross > 0 ? (totalTax / gross) * 100 : 0 },
          { label: 'Marginal Federal Bracket', value: fmtPct(fed.marginal * 100, 0), raw: fed.marginal * 100 },
          { label: 'Annual Take-Home', value: fmtMoney(net, '$', 0), raw: net }
        ],
        [`Taxable income after ${fmtMoney(stdDed, '$', 0)} standard deduction and ${fmtMoney(preTax, '$', 0)} pre-tax deductions: ${fmtMoney(taxable, '$', 0)}.`],
        {
          type: 'donut',
          title: 'Gross Income Breakdown',
          items: [
            { label: 'Take-Home', value: roundTo(Math.max(0, net), 0), color: COLORS[1] },
            { label: 'Federal Tax', value: roundTo(fed.tax, 0), color: COLORS[0] },
            { label: 'FICA', value: roundTo(ss + medicare, 0), color: COLORS[2] },
            { label: 'State Tax', value: roundTo(state, 0), color: COLORS[3] },
            { label: 'Pre-Tax Savings', value: roundTo(preTax, 0), color: COLORS[4] }
          ].filter(x => x.value > 0)
        },
        { title: 'Federal Tax Bracket Breakdown', columns: ['Rate', 'Bracket', 'Income in Bracket', 'Tax'], rows: fed.rows }
      );
    }
  },
  {
    slug: 'salary-calculator',
    name: 'Salary Calculator',
    category: 'retirement-tax',
    shortDesc: 'Convert between hourly, daily, weekly, bi-weekly, monthly, and annual gross pay.',
    keywords: ['hourly to salary', 'wage converter', 'paycheck frequency'],
    assumptions: 'Standard 52 work weeks per year unless adjusted for unpaid holidays or vacation.',
    inputs: [
      { id: 'amount', label: 'Pay Amount', type: 'number', default: 35, min: 0, step: 1, unit: '$' },
      { id: 'period', label: 'Pay Period', type: 'select', default: 'hourly', options: [
        { value: 'hourly', label: 'Per Hour' },
        { value: 'daily', label: 'Per Day' },
        { value: 'weekly', label: 'Per Week' },
        { value: 'biweekly', label: 'Bi-Weekly' },
        { value: 'monthly', label: 'Per Month' },
        { value: 'annual', label: 'Per Year' }
      ]},
      { id: 'hoursPerWeek', label: 'Hours per Week', type: 'number', default: 40, min: 1, max: 100, step: 1 },
      { id: 'daysPerWeek', label: 'Days per Week', type: 'number', default: 5, min: 1, max: 7, step: 1 },
      { id: 'weeksPerYear', label: 'Paid Weeks per Year', type: 'number', default: 52, min: 1, max: 52, step: 1 }
    ],
    compute(v) {
      const a = num(v.amount), hpw = Math.max(1, num(v.hoursPerWeek)), dpw = Math.max(1, num(v.daysPerWeek)), wpy = Math.max(1, num(v.weeksPerYear));
      let annual = 0;
      if (v.period === 'hourly') annual = a * hpw * wpy;
      else if (v.period === 'daily') annual = a * dpw * wpy;
      else if (v.period === 'weekly') annual = a * wpy;
      else if (v.period === 'biweekly') annual = a * (wpy / 2);
      else if (v.period === 'monthly') annual = a * 12;
      else annual = a;
      const hourly = annual / (hpw * wpy);
      return okResult(
        { label: 'Annual Gross Salary', value: fmtMoney(annual), raw: annual, unit: '/year' },
        [
          { label: 'Monthly', value: fmtMoney(annual / 12), raw: annual / 12 },
          { label: 'Bi-Weekly (26/yr)', value: fmtMoney(annual / 26), raw: annual / 26 },
          { label: 'Weekly', value: fmtMoney(annual / wpy), raw: annual / wpy },
          { label: 'Daily', value: fmtMoney(annual / (dpw * wpy)), raw: annual / (dpw * wpy) },
          { label: 'Hourly Rate', value: fmtMoney(hourly), raw: hourly }
        ],
        [`Based on ${hpw * wpy} total working hours per year.`]
      );
    }
  },
  {
    slug: 'estate-tax-calculator',
    name: 'Estate Tax Calculator',
    category: 'retirement-tax',
    shortDesc: 'Estimate potential US federal estate tax above the federal exemption threshold.',
    keywords: ['inheritance tax', 'federal estate exemption', 'wealth transfer'],
    assumptions: 'Uses 2025 US federal estate exemption (~$13.99M individual, $27.98M married) with 40% top marginal rate.',
    inputs: [
      { id: 'grossEstate', label: 'Gross Estate Value', type: 'number', default: 16000000, min: 0, step: 250000, unit: '$' },
      { id: 'debts', label: 'Debts, Expenses & Charity', type: 'number', default: 500000, min: 0, step: 50000, unit: '$' },
      { id: 'exemption', label: 'Federal Exemption Amount', type: 'number', default: 13990000, min: 0, step: 100000, unit: '$' },
      { id: 'taxRate', label: 'Estate Tax Rate', type: 'number', default: 40, min: 0, max: 60, step: 1, unit: '%' }
    ],
    compute(v) {
      const netEstate = Math.max(0, num(v.grossEstate) - num(v.debts));
      const taxable = Math.max(0, netEstate - num(v.exemption));
      const tax = taxable * (num(v.taxRate) / 100);
      const afterTax = netEstate - tax;
      return okResult(
        { label: 'Estimated Federal Estate Tax', value: fmtMoney(tax, '$', 0), raw: tax },
        [
          { label: 'Net Estate Before Tax', value: fmtMoney(netEstate, '$', 0), raw: netEstate },
          { label: 'Taxable Estate (Above Exemption)', value: fmtMoney(taxable, '$', 0), raw: taxable },
          { label: 'Net Inheritance to Heirs', value: fmtMoney(afterTax, '$', 0), raw: afterTax },
          { label: 'Effective Estate Tax Rate', value: fmtPct(netEstate > 0 ? (tax / netEstate) * 100 : 0, 2), raw: netEstate > 0 ? (tax / netEstate) * 100 : 0 }
        ],
        ['Exemption amounts change by legislation; consult an estate attorney for state-level estate taxes.']
      );
    }
  },
  {
    slug: 'social-security-calculator',
    name: 'Social Security Calculator',
    category: 'retirement-tax',
    shortDesc: 'Compare monthly Social Security benefits when claiming early (62), at FRA (67), or delaying to 70.',
    keywords: ['ss benefit', 'fra', 'retirement claiming age'],
    assumptions: 'Full Retirement Age (FRA) = 67. Early reduction: 5/9% per mo (first 36 mo), 5/12% thereafter. Delayed credit: +8%/yr.',
    inputs: [
      { id: 'fraMonthly', label: 'Est. Benefit at FRA (Age 67)', type: 'number', default: 2400, min: 100, step: 50, unit: '$/mo' },
      { id: 'claimAge', label: 'Planned Claiming Age', type: 'number', default: 67, min: 62, max: 70, step: 1, unit: 'yrs' },
      { id: 'lifeExpectancy', label: 'Life Expectancy', type: 'number', default: 85, min: 65, max: 105, step: 1, unit: 'yrs' }
    ],
    compute(v) {
      const fra = num(v.fraMonthly);
      const calcAt = age => {
        const diffMo = (age - 67) * 12;
        if (diffMo >= 0) return fra * (1 + (diffMo / 12) * 0.08);
        const early = Math.abs(diffMo);
        const red = Math.min(early, 36) * (5 / 900) + Math.max(0, early - 36) * (5 / 1200);
        return fra * (1 - red);
      };
      const age = clamp(num(v.claimAge), 62, 70);
      const life = Math.max(age, num(v.lifeExpectancy));
      const ben = calcAt(age);
      const ben62 = calcAt(62), ben67 = calcAt(67), ben70 = calcAt(70);
      const lifetime = ben * (life - age) * 12;
      return okResult(
        { label: `Monthly Benefit at Age ${age}`, value: fmtMoney(ben), raw: ben, unit: '/month' },
        [
          { label: 'Claim at 62 (Early)', value: fmtMoney(ben62), raw: ben62 },
          { label: 'Claim at 67 (FRA)', value: fmtMoney(ben67), raw: ben67 },
          { label: 'Claim at 70 (Max)', value: fmtMoney(ben70), raw: ben70 },
          { label: `Lifetime Total (to ${life})`, value: fmtMoney(lifetime, '$', 0), raw: lifetime }
        ],
        ['Delaying from 62 to 70 raises your monthly benefit by ~77% before COLA adjustments.'],
        {
          type: 'bar',
          title: 'Monthly Benefit by Claiming Age',
          items: [
            { label: 'Age 62', value: roundTo(ben62, 0), color: COLORS[3] },
            { label: 'Age 67', value: roundTo(ben67, 0), color: COLORS[0] },
            { label: 'Age 70', value: roundTo(ben70, 0), color: COLORS[1] }
          ]
        }
      );
    }
  },
  {
    slug: 'annuity-payout-calculator',
    name: 'Annuity Payout Calculator',
    category: 'retirement-tax',
    shortDesc: 'Calculate how much periodic income a lump-sum annuity produces over a fixed payout term.',
    keywords: ['income annuity', 'payout phase', 'retirement drawdown'],
    assumptions: 'Depletes principal and earned interest evenly to $0 over the payout period.',
    inputs: [
      { id: 'principal', label: 'Starting Annuity Balance', type: 'number', default: 500000, min: 1000, step: 5000, unit: '$' },
      { id: 'rate', label: 'Annual Interest Rate', type: 'number', default: 5.0, min: 0, max: 20, step: 0.1, unit: '%' },
      { id: 'years', label: 'Payout Length (Years)', type: 'number', default: 25, min: 1, max: 60, step: 1, unit: 'yrs' }
    ],
    compute(v) {
      const n = Math.max(1, Math.round(num(v.years) * 12));
      const r = Math.max(0, num(v.rate)) / 100 / 12;
      const moPay = pmt(num(v.principal), r, n);
      const total = moPay * n;
      return okResult(
        { label: 'Monthly Annuity Payout', value: fmtMoney(moPay), raw: moPay, unit: '/month' },
        [
          { label: 'Annual Income', value: fmtMoney(moPay * 12), raw: moPay * 12 },
          { label: 'Total Lifetime Payouts', value: fmtMoney(total, '$', 0), raw: total },
          { label: 'Total Interest Included', value: fmtMoney(total - num(v.principal), '$', 0), raw: total - num(v.principal) }
        ],
        []
      );
    }
  },
  {
    slug: 'roth-ira-calculator',
    name: 'Roth IRA Calculator',
    category: 'retirement-tax',
    shortDesc: 'Project tax-free Roth IRA balance at retirement versus a taxable brokerage account.',
    keywords: ['tax free retirement', 'roth growth', 'ira'],
    assumptions: '2025 contribution limit is $7,000/yr ($8,000 if age 50+). Growth and withdrawals are tax-free.',
    inputs: [
      { id: 'currentAge', label: 'Current Age', type: 'number', default: 30, min: 18, max: 80, step: 1 },
      { id: 'retireAge', label: 'Retirement Age', type: 'number', default: 65, min: 25, max: 90, step: 1 },
      { id: 'balance', label: 'Current Roth IRA Balance', type: 'number', default: 15000, min: 0, step: 1000, unit: '$' },
      { id: 'annualContrib', label: 'Annual Contribution', type: 'number', default: 7000, min: 0, step: 500, unit: '$/yr' },
      { id: 'rate', label: 'Expected Annual Return', type: 'number', default: 7.5, min: 0, max: 25, step: 0.25, unit: '%' },
      { id: 'taxRate', label: 'Comparison Taxable Drag %', type: 'number', default: 15, min: 0, max: 40, step: 1, unit: '%' }
    ],
    compute(v) {
      const yrs = Math.max(1, Math.round(num(v.retireAge) - num(v.currentAge)));
      const r = num(v.rate) / 100;
      const bal = fvCompound(num(v.balance), num(v.annualContrib), r, yrs);
      const contrib = num(v.balance) + num(v.annualContrib) * yrs;
      const gain = bal - contrib;
      const taxableEnd = contrib + gain * (1 - num(v.taxRate) / 100);
      return okResult(
        { label: 'Tax-Free Roth IRA Balance', value: fmtMoney(bal, '$', 0), raw: bal },
        [
          { label: 'Total Contributions', value: fmtMoney(contrib, '$', 0), raw: contrib },
          { label: 'Tax-Free Growth', value: fmtMoney(gain, '$', 0), raw: gain },
          { label: 'Est. Tax Saved vs. Taxable', value: fmtMoney(bal - taxableEnd, '$', 0), raw: bal - taxableEnd },
          { label: 'Years to Grow', value: String(yrs), raw: yrs }
        ],
        ['All qualified Roth IRA withdrawals after age 59½ are 100% tax-free.']
      );
    }
  },
  {
    slug: 'rmd-calculator',
    name: 'RMD Calculator',
    category: 'retirement-tax',
    shortDesc: 'Calculate your IRS Required Minimum Distribution (RMD) from traditional retirement accounts.',
    keywords: ['required minimum distribution', 'irs uniform lifetime', 'age 73'],
    assumptions: 'Uses the IRS Uniform Lifetime Table (ages 72–100) for single or married owners with <10yr age gap.',
    inputs: [
      { id: 'age', label: 'Your Age (This Year)', type: 'number', default: 75, min: 72, max: 100, step: 1 },
      { id: 'balance', label: 'Account Balance (Dec 31 Prior Yr)', type: 'number', default: 500000, min: 0, step: 5000, unit: '$' }
    ],
    compute(v) {
      const table = {
        72: 27.4, 73: 26.5, 74: 25.5, 75: 24.6, 76: 23.7, 77: 22.9, 78: 22.0, 79: 21.1,
        80: 20.2, 81: 19.4, 82: 18.5, 83: 17.7, 84: 16.8, 85: 16.0, 86: 15.2, 87: 14.4,
        88: 13.7, 89: 12.9, 90: 12.2, 91: 11.5, 92: 10.8, 93: 10.1, 94: 9.5, 95: 8.9,
        96: 8.4, 97: 7.8, 98: 7.3, 99: 6.8, 100: 6.4
      };
      const age = clamp(Math.round(num(v.age)), 72, 100);
      const factor = table[age] || 24.6;
      const rmd = num(v.balance) / factor;
      return okResult(
        { label: `Annual RMD (Age ${age})`, value: fmtMoney(rmd), raw: rmd },
        [
          { label: 'Monthly Equivalent', value: fmtMoney(rmd / 12), raw: rmd / 12 },
          { label: 'IRS Distribution Period', value: fmtNum(factor, 1), raw: factor },
          { label: 'Withdrawal % of Balance', value: fmtPct((1 / factor) * 100, 2), raw: (1 / factor) * 100 }
        ],
        ['RMDs begin at age 73 under SECURE 2.0 rules (75 for those born 1960+).']
      );
    }
  },
  {
    slug: 'budget-calculator',
    name: 'Budget Calculator',
    category: 'retirement-tax',
    shortDesc: 'Plan your monthly spending with the 50/30/20 rule across needs, wants, and savings.',
    keywords: ['50/30/20', 'monthly budget', 'expense tracker'],
    assumptions: 'Compares your actual expenses against the 50% Needs / 30% Wants / 20% Savings guideline.',
    inputs: [
      { id: 'income', label: 'Monthly Take-Home Income', type: 'number', default: 5500, min: 100, step: 100, unit: '$/mo' },
      { id: 'needs', label: 'Needs (Housing, Food, Bills)', type: 'number', default: 2800, min: 0, step: 50, unit: '$/mo' },
      { id: 'wants', label: 'Wants (Dining, Fun, Travel)', type: 'number', default: 1400, min: 0, step: 50, unit: '$/mo' },
      { id: 'savings', label: 'Savings & Extra Debt Pay', type: 'number', default: 1300, min: 0, step: 50, unit: '$/mo' }
    ],
    compute(v) {
      const inc = num(v.income);
      if (inc <= 0) return errResult('Monthly income must be positive.');
      const n = num(v.needs), w = num(v.wants), s = num(v.savings);
      const total = n + w + s;
      const diff = inc - total;
      return okResult(
        { label: diff >= 0 ? 'Unallocated Cash' : 'Budget Deficit', value: fmtMoney(diff), raw: diff },
        [
          { label: 'Needs % (Goal 50%)', value: fmtPct((n / inc) * 100, 1), raw: (n / inc) * 100 },
          { label: 'Wants % (Goal 30%)', value: fmtPct((w / inc) * 100, 1), raw: (w / inc) * 100 },
          { label: 'Savings % (Goal 20%)', value: fmtPct((s / inc) * 100, 1), raw: (s / inc) * 100 },
          { label: 'Annual Savings', value: fmtMoney(s * 12, '$', 0), raw: s * 12 }
        ],
        [`50/30/20 target: ${fmtMoney(inc * 0.5, '$', 0)} needs, ${fmtMoney(inc * 0.3, '$', 0)} wants, ${fmtMoney(inc * 0.2, '$', 0)} savings.`],
        {
          type: 'donut',
          title: 'Monthly Budget Split',
          items: [
            { label: 'Needs', value: roundTo(n, 0), color: COLORS[0] },
            { label: 'Wants', value: roundTo(w, 0), color: COLORS[2] },
            { label: 'Savings', value: roundTo(s, 0), color: COLORS[1] }
          ]
        }
      );
    }
  },
  {
    slug: 'percent-off-calculator',
    name: 'Percent Off Calculator',
    category: 'retirement-tax',
    shortDesc: 'Calculate final sale price, savings amount, and optional stacked discount + sales tax.',
    keywords: ['sale price', 'coupon', 'stacked discount'],
    assumptions: 'Applies optional second discount sequentially to the already-discounted price.',
    inputs: [
      { id: 'price', label: 'Original Price', type: 'number', default: 120, min: 0, step: 1, unit: '$' },
      { id: 'disc1', label: 'Discount %', type: 'number', default: 25, min: 0, max: 100, step: 1, unit: '%' },
      { id: 'disc2', label: 'Extra Coupon % (Optional)', type: 'number', default: 0, min: 0, max: 100, step: 1, unit: '%' },
      { id: 'tax', label: 'Sales Tax %', type: 'number', default: 0, min: 0, max: 30, step: 0.25, unit: '%' }
    ],
    compute(v) {
      const orig = num(v.price);
      const after1 = orig * (1 - clamp(num(v.disc1), 0, 100) / 100);
      const after2 = after1 * (1 - clamp(num(v.disc2), 0, 100) / 100);
      const saved = orig - after2;
      const taxAmt = after2 * (num(v.tax) / 100);
      const finalTotal = after2 + taxAmt;
      return okResult(
        { label: 'Final Price', value: fmtMoney(finalTotal), raw: finalTotal },
        [
          { label: 'You Save', value: fmtMoney(saved), raw: saved },
          { label: 'Effective Discount %', value: fmtPct(orig > 0 ? (saved / orig) * 100 : 0, 1), raw: orig > 0 ? (saved / orig) * 100 : 0 },
          { label: 'Sales Tax', value: fmtMoney(taxAmt), raw: taxAmt }
        ],
        []
      );
    }
  },
  {
    slug: 'retirement-calculator',
    name: 'Retirement Calculator',
    category: 'retirement-tax',
    shortDesc: 'Estimate your retirement nest egg needed (4% rule) and whether current savings keep you on track.',
    keywords: ['fire', 'nest egg', '4% rule', 'retirement gap'],
    assumptions: 'Compounds real/nominal return until retirement and checks against 25× target annual spending.',
    inputs: [
      { id: 'currentAge', label: 'Current Age', type: 'number', default: 32, min: 18, max: 80, step: 1 },
      { id: 'retireAge', label: 'Retirement Age', type: 'number', default: 65, min: 25, max: 85, step: 1 },
      { id: 'currentSaved', label: 'Current Savings', type: 'number', default: 80000, min: 0, step: 5000, unit: '$' },
      { id: 'monthlyContrib', label: 'Monthly Contribution', type: 'number', default: 1200, min: 0, step: 50, unit: '$/mo' },
      { id: 'annualReturn', label: 'Expected Annual Return', type: 'number', default: 7.0, min: 0, max: 20, step: 0.25, unit: '%' },
      { id: 'desiredIncome', label: 'Target Annual Spending', type: 'number', default: 75000, min: 10000, step: 2500, unit: '$/yr' }
    ],
    compute(v) {
      const yrs = Math.max(1, Math.round(num(v.retireAge) - num(v.currentAge)));
      const r = num(v.annualReturn) / 100 / 12;
      const projected = fvCompound(num(v.currentSaved), num(v.monthlyContrib), r, yrs * 12);
      const target = num(v.desiredIncome) * 25;
      const gap = projected - target;
      const safeMo = (projected * 0.04) / 12;
      return okResult(
        { label: 'Projected Nest Egg', value: fmtMoney(projected, '$', 0), raw: projected },
        [
          { label: 'Target Needed (4% Rule)', value: fmtMoney(target, '$', 0), raw: target },
          { label: 'Surplus / Shortfall', value: fmtMoney(gap, '$', 0), raw: gap },
          { label: 'Safe Monthly Withdrawal', value: fmtMoney(safeMo), raw: safeMo },
          { label: 'Years to Retirement', value: String(yrs), raw: yrs }
        ],
        [gap >= 0 ? 'On track! Projected savings exceed your 4%-rule target.' : `Increase monthly savings or extend timeline to close the ${fmtMoney(Math.abs(gap), '$', 0)} gap.`],
        {
          type: 'bar',
          title: 'Projected vs. Target Nest Egg',
          items: [
            { label: 'Projected', value: roundTo(projected, 0), color: gap >= 0 ? COLORS[1] : COLORS[2] },
            { label: 'Target (25×)', value: roundTo(target, 0), color: COLORS[0] }
          ]
        }
      );
    }
  },
  {
    slug: '401k-calculator',
    name: '401K Calculator',
    category: 'retirement-tax',
    shortDesc: 'Project your 401(k) balance at retirement including employer match and annual salary raises.',
    keywords: ['employer match', '401(k)', 'retirement savings'],
    assumptions: 'Employer match applies up to the specified salary cap percentage. Contributions grow annually with raises.',
    inputs: [
      { id: 'currentAge', label: 'Current Age', type: 'number', default: 30, min: 18, max: 75, step: 1 },
      { id: 'retireAge', label: 'Retirement Age', type: 'number', default: 65, min: 25, max: 85, step: 1 },
      { id: 'balance', label: 'Current 401(k) Balance', type: 'number', default: 35000, min: 0, step: 1000, unit: '$' },
      { id: 'salary', label: 'Annual Salary', type: 'number', default: 90000, min: 1000, step: 1000, unit: '$/yr' },
      { id: 'contribPct', label: 'Your Contribution %', type: 'number', default: 10, min: 0, max: 50, step: 0.5, unit: '%' },
      { id: 'matchPct', label: 'Employer Match % of Salary', type: 'number', default: 4, min: 0, max: 20, step: 0.5, unit: '%' },
      { id: 'raisePct', label: 'Annual Salary Raise %', type: 'number', default: 2.5, min: 0, max: 15, step: 0.25, unit: '%' },
      { id: 'annualReturn', label: 'Expected Annual Return', type: 'number', default: 7.5, min: 0, max: 20, step: 0.25, unit: '%' }
    ],
    compute(v) {
      const yrs = Math.max(1, Math.round(num(v.retireAge) - num(v.currentAge)));
      let bal = num(v.balance), sal = num(v.salary);
      let empTotal = 0, matchTotal = 0;
      const r = num(v.annualReturn) / 100;
      const pts = [];
      for (let y = 1; y <= yrs; y++) {
        const emp = Math.min(23500, sal * (num(v.contribPct) / 100));
        const mat = sal * (Math.min(num(v.contribPct), num(v.matchPct)) / 100);
        bal = bal * (1 + r) + emp + mat;
        empTotal += emp;
        matchTotal += mat;
        sal *= (1 + num(v.raisePct) / 100);
        pts.push({ label: `A${Math.round(num(v.currentAge)) + y}`, value: roundTo(bal, 0), color: COLORS[0] });
      }
      const growth = bal - num(v.balance) - empTotal - matchTotal;
      return okResult(
        { label: 'Projected 401(k) Balance', value: fmtMoney(bal, '$', 0), raw: bal },
        [
          { label: 'Your Contributions', value: fmtMoney(empTotal, '$', 0), raw: empTotal },
          { label: 'Employer Match Total', value: fmtMoney(matchTotal, '$', 0), raw: matchTotal },
          { label: 'Investment Growth', value: fmtMoney(growth, '$', 0), raw: growth },
          { label: 'Safe 4% Annual Income', value: fmtMoney(bal * 0.04, '$', 0), raw: bal * 0.04 }
        ],
        ['Employee contributions are capped at the 2025 IRS deferral limit of $23,500/yr.'],
        { type: 'line', title: '401(k) Balance Projection', items: pts }
      );
    }
  },
  {
    slug: 'sales-tax-calculator',
    name: 'Sales Tax Calculator',
    category: 'retirement-tax',
    shortDesc: 'Calculate sales tax forward (before → after tax) or reverse (total → pre-tax price).',
    keywords: ['retail tax', 'reverse tax', 'receipt'],
    assumptions: 'Reverse mode divides total price by (1 + taxRate).',
    inputs: [
      { id: 'mode', label: 'Direction', type: 'select', default: 'add', options: [
        { value: 'add', label: 'Add Tax to Price' },
        { value: 'extract', label: 'Extract Tax from Total' }
      ]},
      { id: 'price', label: 'Price Amount', type: 'number', default: 199.99, min: 0, step: 1, unit: '$' },
      { id: 'rate', label: 'Sales Tax Rate', type: 'number', default: 8.25, min: 0, max: 40, step: 0.05, unit: '%' }
    ],
    compute(v) {
      const p = num(v.price), r = num(v.rate) / 100;
      const before = v.mode === 'extract' ? p / (1 + r) : p;
      const tax = before * r;
      const total = before + tax;
      return okResult(
        { label: v.mode === 'extract' ? 'Pre-Tax Price' : 'Total After Tax', value: fmtMoney(v.mode === 'extract' ? before : total), raw: v.mode === 'extract' ? before : total },
        [
          { label: 'Before Tax', value: fmtMoney(before), raw: before },
          { label: 'Sales Tax Amount', value: fmtMoney(tax), raw: tax },
          { label: 'After Tax Total', value: fmtMoney(total), raw: total }
        ],
        []
      );
    }
  },
  {
    slug: 'marriage-tax-calculator',
    name: 'Marriage Tax Calculator',
    category: 'retirement-tax',
    shortDesc: 'Estimate whether filing jointly creates a marriage tax penalty or bonus compared to two single returns.',
    keywords: ['marriage penalty', 'joint vs single', 'federal tax'],
    assumptions: 'Uses 2025 US federal brackets and standard deductions for both spouses.',
    inputs: [
      { id: 'income1', label: 'Spouse 1 Annual Income', type: 'number', default: 95000, min: 0, step: 2500, unit: '$/yr' },
      { id: 'income2', label: 'Spouse 2 Annual Income', type: 'number', default: 65000, min: 0, step: 2500, unit: '$/yr' }
    ],
    compute(v) {
      const i1 = num(v.income1), i2 = num(v.income2);
      const t1 = calcUSFederalTax(Math.max(0, i1 - US_STD_DEDUCTION.single), 'single').tax;
      const t2 = calcUSFederalTax(Math.max(0, i2 - US_STD_DEDUCTION.single), 'single').tax;
      const combinedSingle = t1 + t2;
      const jointTax = calcUSFederalTax(Math.max(0, i1 + i2 - US_STD_DEDUCTION.married), 'married').tax;
      const diff = jointTax - combinedSingle; // negative = bonus
      const label = diff < -1 ? 'Marriage Tax Bonus' : diff > 1 ? 'Marriage Tax Penalty' : 'Neutral';
      return okResult(
        { label, value: fmtMoney(Math.abs(diff), '$', 0), raw: Math.abs(diff) },
        [
          { label: 'Combined Single Taxes', value: fmtMoney(combinedSingle, '$', 0), raw: combinedSingle },
          { label: 'Married Joint Tax', value: fmtMoney(jointTax, '$', 0), raw: jointTax },
          { label: 'Spouse 1 Single Tax', value: fmtMoney(t1, '$', 0), raw: t1 },
          { label: 'Spouse 2 Single Tax', value: fmtMoney(t2, '$', 0), raw: t2 }
        ],
        [diff < 0 ? 'Filing jointly saves money—common when spouses have unequal incomes.' : diff > 0 ? 'High dual incomes can trigger slightly higher joint marginal brackets.' : 'Identical tax under both filing statuses.']
      );
    }
  },
  {
    slug: 'pension-calculator',
    name: 'Pension Calculator',
    category: 'retirement-tax',
    shortDesc: 'Estimate your annual defined-benefit pension payout and equivalent lump-sum value.',
    keywords: ['defined benefit', 'retirement pension', 'cola'],
    assumptions: 'Formula: Years of Service × Benefit Multiplier % × Final Average Salary.',
    inputs: [
      { id: 'yearsService', label: 'Years of Service', type: 'number', default: 25, min: 1, max: 60, step: 1, unit: 'yrs' },
      { id: 'multiplier', label: 'Benefit Multiplier %', type: 'number', default: 1.8, min: 0.1, max: 5, step: 0.1, unit: '%' },
      { id: 'finalSalary', label: 'Final Average Salary', type: 'number', default: 85000, min: 1000, step: 1000, unit: '$/yr' },
      { id: 'payoutYears', label: 'Est. Retirement Years', type: 'number', default: 25, min: 5, max: 50, step: 1, unit: 'yrs' },
      { id: 'discountRate', label: 'Discount Rate (for Lump Sum)', type: 'number', default: 5.0, min: 0, max: 15, step: 0.25, unit: '%' }
    ],
    compute(v) {
      const replacePct = num(v.yearsService) * num(v.multiplier);
      const annual = num(v.finalSalary) * (replacePct / 100);
      const mo = annual / 12;
      const pv = pvAnnuity(annual, num(v.discountRate) / 100, num(v.payoutYears));
      return okResult(
        { label: 'Monthly Pension Benefit', value: fmtMoney(mo), raw: mo, unit: '/month' },
        [
          { label: 'Annual Pension', value: fmtMoney(annual, '$', 0), raw: annual },
          { label: 'Salary Replacement %', value: fmtPct(replacePct, 1), raw: replacePct },
          { label: 'Equivalent Lump-Sum PV', value: fmtMoney(pv, '$', 0), raw: pv }
        ],
        []
      );
    }
  },
  {
    slug: 'annuity-calculator',
    name: 'Annuity Calculator',
    category: 'retirement-tax',
    shortDesc: 'Calculate the accumulated future value of a deferred annuity during the contribution phase.',
    keywords: ['deferred annuity', 'fixed annuity', 'growth'],
    assumptions: 'Compounds annually or monthly with optional tax-deferred growth.',
    inputs: [
      { id: 'initial', label: 'Starting Principal', type: 'number', default: 25000, min: 0, step: 1000, unit: '$' },
      { id: 'annualAdd', label: 'Annual Contribution', type: 'number', default: 5000, min: 0, step: 500, unit: '$/yr' },
      { id: 'rate', label: 'Annual Growth Rate', type: 'number', default: 6.0, min: 0, max: 20, step: 0.25, unit: '%' },
      { id: 'years', label: 'Years Until Payout', type: 'number', default: 15, min: 1, max: 50, step: 1, unit: 'yrs' }
    ],
    compute(v) {
      const yrs = Math.max(1, num(v.years));
      const fv = fvCompound(num(v.initial), num(v.annualAdd), num(v.rate) / 100, yrs);
      const contrib = num(v.initial) + num(v.annualAdd) * yrs;
      return okResult(
        { label: 'Accumulated Annuity Value', value: fmtMoney(fv, '$', 0), raw: fv },
        [
          { label: 'Total Contributions', value: fmtMoney(contrib, '$', 0), raw: contrib },
          { label: 'Tax-Deferred Earnings', value: fmtMoney(fv - contrib, '$', 0), raw: fv - contrib }
        ],
        []
      );
    }
  },
  {
    slug: 'college-cost-calculator',
    name: 'College Cost Calculator',
    category: 'retirement-tax',
    shortDesc: 'Estimate future college tuition costs with education inflation and required monthly 529 savings.',
    keywords: ['529 plan', 'tuition inflation', 'education savings'],
    assumptions: 'Compounds tuition cost during both pre-college years and each year of attendance.',
    inputs: [
      { id: 'currentCost', label: 'Current Annual Tuition & Board', type: 'number', default: 28000, min: 1000, step: 1000, unit: '$/yr' },
      { id: 'yearsAttend', label: 'Years of College', type: 'number', default: 4, min: 1, max: 8, step: 1, unit: 'yrs' },
      { id: 'yearsUntil', label: 'Years Until Enrollment', type: 'number', default: 10, min: 1, max: 25, step: 1, unit: 'yrs' },
      { id: 'inflation', label: 'Tuition Inflation % / yr', type: 'number', default: 4.5, min: 0, max: 15, step: 0.25, unit: '%' },
      { id: 'currentSaved', label: 'Current 529 Savings', type: 'number', default: 10000, min: 0, step: 500, unit: '$' },
      { id: 'returnRate', label: 'Expected Investment Return', type: 'number', default: 6.5, min: 0, max: 20, step: 0.25, unit: '%' }
    ],
    compute(v) {
      const inf = num(v.inflation) / 100;
      const startYr = Math.max(1, Math.round(num(v.yearsUntil)));
      const dur = Math.max(1, Math.round(num(v.yearsAttend)));
      let totalFuture = 0;
      for (let i = 0; i < dur; i++) totalFuture += num(v.currentCost) * Math.pow(1 + inf, startYr + i);
      const rMo = num(v.returnRate) / 100 / 12;
      const nMo = startYr * 12;
      const savedGrowth = num(v.currentSaved) * Math.pow(1 + rMo, nMo);
      const gap = Math.max(0, totalFuture - savedGrowth);
      const reqMonthly = Math.abs(rMo) < 1e-12 ? gap / nMo : gap * rMo / (Math.pow(1 + rMo, nMo) - 1);
      return okResult(
        { label: 'Projected Total College Cost', value: fmtMoney(totalFuture, '$', 0), raw: totalFuture },
        [
          { label: 'Required Monthly Savings', value: fmtMoney(reqMonthly), raw: reqMonthly },
          { label: 'Projected Current Savings', value: fmtMoney(savedGrowth, '$', 0), raw: savedGrowth },
          { label: 'Funding Gap at Enrollment', value: fmtMoney(gap, '$', 0), raw: gap },
          { label: 'Today’s Equivalent Total', value: fmtMoney(num(v.currentCost) * dur, '$', 0), raw: num(v.currentCost) * dur }
        ],
        []
      );
    }
  },
  {
    slug: 'ira-calculator',
    name: 'IRA Calculator',
    category: 'retirement-tax',
    shortDesc: 'Compare a Traditional IRA (tax-deferred) with a Roth IRA (tax-free) based on current vs. retirement tax rates.',
    keywords: ['traditional ira', 'roth vs traditional', 'tax deferral'],
    assumptions: 'Assumes identical pre-tax funding capacity so tax differences are compared apples-to-apples.',
    inputs: [
      { id: 'currentBalance', label: 'Current IRA Balance', type: 'number', default: 20000, min: 0, step: 1000, unit: '$' },
      { id: 'annualContrib', label: 'Annual Contribution', type: 'number', default: 7000, min: 0, step: 500, unit: '$/yr' },
      { id: 'years', label: 'Years to Retirement', type: 'number', default: 25, min: 1, max: 55, step: 1, unit: 'yrs' },
      { id: 'rate', label: 'Annual Return Rate', type: 'number', default: 7.0, min: 0, max: 20, step: 0.25, unit: '%' },
      { id: 'currentTax', label: 'Current Marginal Tax %', type: 'number', default: 22, min: 0, max: 50, step: 1, unit: '%' },
      { id: 'retireTax', label: 'Expected Retirement Tax %', type: 'number', default: 18, min: 0, max: 50, step: 1, unit: '%' }
    ],
    compute(v) {
      const yrs = Math.max(1, num(v.years)), r = num(v.rate) / 100;
      const tradGross = fvCompound(num(v.currentBalance), num(v.annualContrib), r, yrs);
      const tradNet = tradGross * (1 - num(v.retireTax) / 100);
      const rothNet = fvCompound(num(v.currentBalance) * (1 - num(v.currentTax) / 100), num(v.annualContrib) * (1 - num(v.currentTax) / 100), r, yrs);
      const winner = tradNet >= rothNet ? 'Traditional IRA' : 'Roth IRA';
      return okResult(
        { label: 'After-Tax Winner', value: `${winner}`, raw: Math.max(tradNet, rothNet) },
        [
          { label: 'Traditional (Pre-Tax Balance)', value: fmtMoney(tradGross, '$', 0), raw: tradGross },
          { label: 'Traditional (After-Tax)', value: fmtMoney(tradNet, '$', 0), raw: tradNet },
          { label: 'Roth (After-Tax Equiv.)', value: fmtMoney(rothNet, '$', 0), raw: rothNet },
          { label: 'After-Tax Advantage', value: fmtMoney(Math.abs(tradNet - rothNet), '$', 0), raw: Math.abs(tradNet - rothNet) }
        ],
        ['If your retirement tax rate is lower than today, Traditional wins; if higher, Roth wins.']
      );
    }
  },
  {
    slug: 'vat-calculator',
    name: 'VAT Calculator',
    category: 'retirement-tax',
    shortDesc: 'Add or remove Value-Added Tax (VAT / GST) instantly for international invoices and pricing.',
    keywords: ['gst', 'value added tax', 'net gross'],
    assumptions: 'Removing VAT divides the gross total by (1 + VAT%).',
    inputs: [
      { id: 'mode', label: 'Calculation Mode', type: 'select', default: 'add', options: [
        { value: 'add', label: 'Add VAT (Net → Gross)' },
        { value: 'remove', label: 'Remove VAT (Gross → Net)' }
      ]},
      { id: 'amount', label: 'Amount', type: 'number', default: 500, min: 0, step: 10, unit: '$' },
      { id: 'vatRate', label: 'VAT / GST Rate', type: 'number', default: 20, min: 0, max: 50, step: 0.5, unit: '%' }
    ],
    compute(v) {
      const a = num(v.amount), r = num(v.vatRate) / 100;
      const net = v.mode === 'remove' ? a / (1 + r) : a;
      const vat = net * r;
      const gross = net + vat;
      return okResult(
        { label: v.mode === 'remove' ? 'Net Amount (Excl. VAT)' : 'Gross Amount (Incl. VAT)', value: fmtMoney(v.mode === 'remove' ? net : gross), raw: v.mode === 'remove' ? net : gross },
        [
          { label: 'Net Price', value: fmtMoney(net), raw: net },
          { label: 'VAT Amount', value: fmtMoney(vat), raw: vat },
          { label: 'Gross Price', value: fmtMoney(gross), raw: gross }
        ],
        []
      );
    }
  },
  {
    slug: 'discount-calculator',
    name: 'Discount Calculator',
    category: 'retirement-tax',
    shortDesc: 'Compute sale price and dollar savings using either a percentage off or fixed dollar discount.',
    keywords: ['markdown', 'coupon', 'savings'],
    assumptions: 'Fixed discounts are capped at the original price.',
    inputs: [
      { id: 'price', label: 'Original Price', type: 'number', default: 89.99, min: 0, step: 1, unit: '$' },
      { id: 'type', label: 'Discount Type', type: 'select', default: 'percent', options: [
        { value: 'percent', label: 'Percentage (%)' },
        { value: 'fixed', label: 'Fixed Amount ($)' }
      ]},
      { id: 'discount', label: 'Discount Value', type: 'number', default: 20, min: 0, step: 1 }
    ],
    compute(v) {
      const p = num(v.price), d = num(v.discount);
      const saved = v.type === 'fixed' ? Math.min(p, d) : p * (clamp(d, 0, 100) / 100);
      const finalP = p - saved;
      return okResult(
        { label: 'Sale Price', value: fmtMoney(finalP), raw: finalP },
        [
          { label: 'Total Saved', value: fmtMoney(saved), raw: saved },
          { label: 'Discount %', value: fmtPct(p > 0 ? (saved / p) * 100 : 0, 1), raw: p > 0 ? (saved / p) * 100 : 0 }
        ],
        []
      );
    }
  },
  {
    slug: 'take-home-paycheck-calculator',
    name: 'Take-Home-Paycheck Calculator',
    category: 'retirement-tax',
    shortDesc: 'Estimate your net paycheck per pay period after federal, FICA, state tax, and benefit deductions.',
    keywords: ['net pay', 'paycheck', 'biweekly take home'],
    assumptions: 'Uses 2025 US federal tax brackets and FICA rates. Adjust state % and deductions to match your paystub.',
    inputs: [
      { id: 'annualSalary', label: 'Gross Annual Salary', type: 'number', default: 85000, min: 0, step: 1000, unit: '$/yr' },
      { id: 'frequency', label: 'Pay Frequency', type: 'select', default: '26', options: [
        { value: '52', label: 'Weekly (52)' },
        { value: '26', label: 'Bi-Weekly (26)' },
        { value: '24', label: 'Semi-Monthly (24)' },
        { value: '12', label: 'Monthly (12)' }
      ]},
      { id: 'status', label: 'Filing Status', type: 'select', default: 'single', options: [
        { value: 'single', label: 'Single' },
        { value: 'married', label: 'Married Filing Jointly' },
        { value: 'hoh', label: 'Head of Household' }
      ]},
      { id: 'statePct', label: 'State Income Tax %', type: 'number', default: 4.5, min: 0, max: 15, step: 0.25, unit: '%' },
      { id: 'preTaxMo', label: 'Pre-Tax Benefits / 401k (mo)', type: 'number', default: 400, min: 0, step: 50, unit: '$/mo' }
    ],
    compute(v) {
      const gross = num(v.annualSalary);
      const ppy = Number(v.frequency) || 26;
      const preTaxYr = Math.min(gross, num(v.preTaxMo) * 12);
      const taxable = Math.max(0, gross - preTaxYr - (US_STD_DEDUCTION[v.status] || 15000));
      const fedYr = calcUSFederalTax(taxable, v.status).tax;
      const ficaYr = Math.min(gross, 176100) * 0.062 + gross * 0.0145;
      const stateYr = taxable * (num(v.statePct) / 100);
      const netYr = gross - preTaxYr - fedYr - ficaYr - stateYr;
      return okResult(
        { label: `Net Take-Home (${ppy}/yr)`, value: fmtMoney(netYr / ppy), raw: netYr / ppy, unit: '/paycheck' },
        [
          { label: 'Gross Paycheck', value: fmtMoney(gross / ppy), raw: gross / ppy },
          { label: 'Federal Tax / check', value: fmtMoney(fedYr / ppy), raw: fedYr / ppy },
          { label: 'FICA / check', value: fmtMoney(ficaYr / ppy), raw: ficaYr / ppy },
          { label: 'State Tax / check', value: fmtMoney(stateYr / ppy), raw: stateYr / ppy },
          { label: 'Annual Net Pay', value: fmtMoney(netYr, '$', 0), raw: netYr }
        ],
        [],
        {
          type: 'donut',
          title: 'Paycheck Allocation',
          items: [
            { label: 'Net Pay', value: roundTo(Math.max(0, netYr / ppy), 2), color: COLORS[1] },
            { label: 'Federal Tax', value: roundTo(fedYr / ppy, 2), color: COLORS[0] },
            { label: 'FICA', value: roundTo(ficaYr / ppy, 2), color: COLORS[2] },
            { label: 'State Tax', value: roundTo(stateYr / ppy, 2), color: COLORS[3] },
            { label: 'Pre-Tax Benefits', value: roundTo(preTaxYr / ppy, 2), color: COLORS[4] }
          ].filter(x => x.value > 0)
        }
      );
    }
  }
];


/* ===== src/tools/fitness-health.js ===== */
// Fitness & Health (31 calculators)
const TOOLS_FITNESS_HEALTH = [
  {
    slug: 'bmi-calculator',
    name: 'BMI Calculator',
    category: 'fitness-health',
    shortDesc: 'Calculate Body Mass Index (BMI), WHO weight category, and healthy weight range.',
    keywords: ['body mass index', 'weight category', 'obesity', 'healthy bmi'],
    assumptions: 'WHO adult BMI ranges: <18.5 Underweight, 18.5–24.9 Normal, 25–29.9 Overweight, ≥30 Obese.',
    inputs: [
      { id: 'weightKg', label: 'Weight (kg)', type: 'number', default: 72, min: 15, max: 350, step: 0.5, unit: 'kg' },
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 175, min: 80, max: 250, step: 1, unit: 'cm' }
    ],
    compute(v) {
      const w = num(v.weightKg), h = num(v.heightCm) / 100;
      if (w <= 0 || h <= 0) return errResult('Height and weight must be positive.');
      const bmi = w / (h * h);
      const cat = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal Weight' : bmi < 30 ? 'Overweight' : 'Obese';
      const minW = 18.5 * h * h, maxW = 24.9 * h * h;
      const pi = w / Math.pow(h, 3);
      return okResult(
        { label: 'Body Mass Index (BMI)', value: fmtNum(bmi, 1), raw: bmi, unit: cat },
        [
          { label: 'Category', value: cat, raw: bmi },
          { label: 'Healthy Weight Range', value: `${fmtNum(minW, 1)} – ${fmtNum(maxW, 1)} kg`, raw: (minW + maxW) / 2 },
          { label: 'Ponderal Index', value: `${fmtNum(pi, 1)} kg/m³`, raw: pi }
        ],
        ['BMI does not distinguish muscle mass from body fat.'],
        {
          type: 'hbar',
          title: 'Your BMI vs. WHO Thresholds',
          items: [
            { label: 'Underweight Max', value: 18.5, color: COLORS[5] },
            { label: 'Your BMI', value: roundTo(bmi, 1), color: bmi < 18.5 ? COLORS[5] : bmi < 25 ? COLORS[1] : bmi < 30 ? COLORS[2] : COLORS[3] },
            { label: 'Normal Max', value: 24.9, color: COLORS[1] },
            { label: 'Overweight Max', value: 29.9, color: COLORS[2] }
          ]
        }
      );
    }
  },
  {
    slug: 'body-fat-calculator',
    name: 'Body Fat Calculator',
    category: 'fitness-health',
    shortDesc: 'Estimate body fat percentage using the US Navy circumference method.',
    keywords: ['navy body fat', 'fat mass', 'lean mass'],
    assumptions: 'US Navy equation using waist, neck, (and hip for women) circumferences in centimeters.',
    inputs: [
      { id: 'sex', label: 'Sex', type: 'select', default: 'male', options: [
        { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }
      ]},
      { id: 'weightKg', label: 'Weight (kg)', type: 'number', default: 78, min: 20, max: 300, step: 0.5, unit: 'kg' },
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 178, min: 100, max: 250, step: 1, unit: 'cm' },
      { id: 'neckCm', label: 'Neck (cm)', type: 'number', default: 38, min: 20, max: 70, step: 0.5, unit: 'cm' },
      { id: 'waistCm', label: 'Waist at Navel (cm)', type: 'number', default: 86, min: 40, max: 200, step: 0.5, unit: 'cm' },
      { id: 'hipCm', label: 'Hip (cm, women only)', type: 'number', default: 96, min: 50, max: 200, step: 0.5, unit: 'cm' }
    ],
    compute(v) {
      const h = num(v.heightCm), n = num(v.neckCm), wa = num(v.waistCm), hi = num(v.hipCm), wt = num(v.weightKg);
      let bf = 0;
      if (v.sex === 'male') {
        if (wa <= n) return errResult('Waist must be larger than neck circumference.');
        bf = 495 / (1.0324 - 0.19077 * Math.log10(wa - n) + 0.15456 * Math.log10(h)) - 450;
      } else {
        if (wa + hi <= n) return errResult('Waist + hip must exceed neck circumference.');
        bf = 495 / (1.29579 - 0.35004 * Math.log10(wa + hi - n) + 0.22100 * Math.log10(h)) - 450;
      }
      bf = clamp(bf, 2, 65);
      const fatMass = wt * bf / 100;
      const leanMass = wt - fatMass;
      const cat = v.sex === 'male'
        ? (bf < 6 ? 'Essential Fat' : bf < 14 ? 'Athletes' : bf < 18 ? 'Fitness' : bf < 25 ? 'Average' : 'Obese')
        : (bf < 14 ? 'Essential Fat' : bf < 21 ? 'Athletes' : bf < 25 ? 'Fitness' : bf < 32 ? 'Average' : 'Obese');
      return okResult(
        { label: 'Estimated Body Fat', value: fmtPct(bf, 1), raw: bf, unit: cat },
        [
          { label: 'Category', value: cat, raw: bf },
          { label: 'Body Fat Mass', value: `${fmtNum(fatMass, 1)} kg`, raw: fatMass },
          { label: 'Lean Body Mass', value: `${fmtNum(leanMass, 1)} kg`, raw: leanMass }
        ],
        [],
        {
          type: 'donut',
          title: 'Body Composition',
          items: [
            { label: 'Lean Mass (kg)', value: roundTo(leanMass, 1), color: COLORS[1] },
            { label: 'Fat Mass (kg)', value: roundTo(fatMass, 1), color: COLORS[3] }
          ]
        }
      );
    }
  },
  {
    slug: 'healthy-weight-calculator',
    name: 'Healthy Weight Calculator',
    category: 'fitness-health',
    shortDesc: 'Determine your healthy weight range based on height using WHO BMI guidelines.',
    keywords: ['normal weight', 'bmi range', 'target weight'],
    assumptions: 'Healthy BMI span is 18.5 to 24.9 kg/m².',
    inputs: [
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 172, min: 90, max: 250, step: 1, unit: 'cm' }
    ],
    compute(v) {
      const h = num(v.heightCm) / 100;
      if (h <= 0) return errResult('Height must be positive.');
      const low = 18.5 * h * h, mid = 22 * h * h, high = 24.9 * h * h;
      return okResult(
        { label: 'Healthy Weight Range', value: `${fmtNum(low, 1)} – ${fmtNum(high, 1)} kg`, raw: mid },
        [
          { label: 'Lower Bound (BMI 18.5)', value: `${fmtNum(low, 1)} kg (${fmtNum(low * 2.20462, 1)} lb)`, raw: low },
          { label: 'Midpoint (BMI 22.0)', value: `${fmtNum(mid, 1)} kg (${fmtNum(mid * 2.20462, 1)} lb)`, raw: mid },
          { label: 'Upper Bound (BMI 24.9)', value: `${fmtNum(high, 1)} kg (${fmtNum(high * 2.20462, 1)} lb)`, raw: high }
        ],
        []
      );
    }
  },
  {
    slug: 'body-surface-area-calculator',
    name: 'Body Surface Area Calculator',
    category: 'fitness-health',
    shortDesc: 'Calculate Body Surface Area (BSA) using Mosteller, Du Bois, and Haycock clinical formulas.',
    keywords: ['bsa', 'mosteller', 'dubois', 'clinical dosing'],
    assumptions: 'BSA is commonly used in medicine to normalize chemotherapy dosing and cardiac index.',
    inputs: [
      { id: 'weightKg', label: 'Weight (kg)', type: 'number', default: 75, min: 5, max: 300, step: 0.5, unit: 'kg' },
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 175, min: 40, max: 250, step: 1, unit: 'cm' }
    ],
    compute(v) {
      const w = num(v.weightKg), h = num(v.heightCm);
      if (w <= 0 || h <= 0) return errResult('Weight and height must be positive.');
      const mosteller = Math.sqrt((h * w) / 3600);
      const dubois = 0.007184 * Math.pow(w, 0.425) * Math.pow(h, 0.725);
      const haycock = 0.024265 * Math.pow(w, 0.5378) * Math.pow(h, 0.3964);
      return okResult(
        { label: 'BSA (Mosteller Formula)', value: `${fmtNum(mosteller, 2)} m²`, raw: mosteller },
        [
          { label: 'Du Bois Formula', value: `${fmtNum(dubois, 2)} m²`, raw: dubois },
          { label: 'Haycock Formula', value: `${fmtNum(haycock, 2)} m²`, raw: haycock }
        ],
        ['Average adult BSA is approximately 1.7 m² (women ~1.6 m², men ~1.9 m²).']
      );
    }
  },
  {
    slug: 'anorexic-bmi-calculator',
    name: 'Anorexic BMI Calculator',
    category: 'fitness-health',
    shortDesc: 'Check underweight BMI severity thresholds per WHO and DSM-5 clinical classifications.',
    keywords: ['underweight bmi', 'dsm-5', 'anorexia threshold'],
    assumptions: 'Educational screening only—not a medical diagnosis. DSM-5 severity: Mild 17–18.49, Moderate 16–16.99, Severe 15–15.99, Extreme <15.',
    inputs: [
      { id: 'weightKg', label: 'Weight (kg)', type: 'number', default: 52, min: 15, max: 200, step: 0.5, unit: 'kg' },
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 170, min: 100, max: 240, step: 1, unit: 'cm' }
    ],
    compute(v) {
      const h = num(v.heightCm) / 100;
      const bmi = num(v.weightKg) / (h * h);
      const level = bmi < 15 ? 'Extreme Underweight (<15)' : bmi < 16 ? 'Severe Underweight (15–15.9)' : bmi < 17 ? 'Moderate Underweight (16–16.9)' : bmi < 18.5 ? 'Mild Underweight (17–18.4)' : 'Not Underweight (≥18.5)';
      const minHealthy = 18.5 * h * h;
      return okResult(
        { label: 'BMI Screening Result', value: fmtNum(bmi, 1), raw: bmi, unit: level },
        [
          { label: 'DSM-5 Severity Band', value: level, raw: bmi },
          { label: 'Min Healthy Weight (18.5)', value: `${fmtNum(minHealthy, 1)} kg`, raw: minHealthy },
          { label: 'Weight Below Healthy Min', value: `${fmtNum(Math.max(0, minHealthy - num(v.weightKg)), 1)} kg`, raw: Math.max(0, minHealthy - num(v.weightKg)) }
        ],
        ['If you are concerned about weight or disordered eating, please consult a licensed healthcare professional.']
      );
    }
  },
  {
    slug: 'overweight-calculator',
    name: 'Overweight Calculator',
    category: 'fitness-health',
    shortDesc: 'Check how far current weight is above or within the healthy BMI range.',
    keywords: ['excess weight', 'weight loss target', 'bmi'],
    assumptions: 'Compares current weight against BMI 24.9 (upper healthy weight limit).',
    inputs: [
      { id: 'weightKg', label: 'Weight (kg)', type: 'number', default: 88, min: 20, max: 350, step: 0.5, unit: 'kg' },
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 175, min: 90, max: 250, step: 1, unit: 'cm' }
    ],
    compute(v) {
      const w = num(v.weightKg), h = num(v.heightCm) / 100;
      const bmi = w / (h * h);
      const maxNormal = 24.9 * h * h;
      const excess = Math.max(0, w - maxNormal);
      const status = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Healthy Weight' : bmi < 30 ? 'Overweight' : bmi < 35 ? 'Obese Class I' : bmi < 40 ? 'Obese Class II' : 'Obese Class III';
      return okResult(
        { label: 'Status', value: status, raw: bmi, unit: `BMI ${fmtNum(bmi, 1)}` },
        [
          { label: 'Excess Above Normal Max', value: `${fmtNum(excess, 1)} kg`, raw: excess },
          { label: 'Normal Max Weight (24.9)', value: `${fmtNum(maxNormal, 1)} kg`, raw: maxNormal },
          { label: '10% Reduction Goal', value: `${fmtNum(w * 0.9, 1)} kg`, raw: w * 0.9 }
        ],
        ['Even a 5–10% reduction in excess body weight can meaningfully improve metabolic markers.']
      );
    }
  },
  {
    slug: 'ideal-weight-calculator',
    name: 'Ideal Weight Calculator',
    category: 'fitness-health',
    shortDesc: 'Estimate ideal body weight using Devine, Robinson, Miller, and Hamwi clinical equations.',
    keywords: ['devine formula', 'ibw', 'robinson', 'hamwi'],
    assumptions: 'Equations compute ideal weight for adults ≥60 inches (152.4 cm) tall.',
    inputs: [
      { id: 'sex', label: 'Sex', type: 'select', default: 'male', options: [
        { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }
      ]},
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 175, min: 130, max: 240, step: 1, unit: 'cm' }
    ],
    compute(v) {
      const over5ft = Math.max(0, num(v.heightCm) / 2.54 - 60);
      const m = v.sex === 'male';
      const devine = (m ? 50 : 45.5) + 2.3 * over5ft;
      const robinson = (m ? 52 : 49) + (m ? 1.9 : 1.7) * over5ft;
      const miller = (m ? 56.2 : 53.1) + (m ? 1.41 : 1.36) * over5ft;
      const hamwi = (m ? 48 : 45.5) + (m ? 2.7 : 2.2) * over5ft;
      const avg = (devine + robinson + miller + hamwi) / 4;
      return okResult(
        { label: 'Average Ideal Weight', value: `${fmtNum(avg, 1)} kg`, raw: avg, unit: `(${fmtNum(avg * 2.20462, 1)} lb)` },
        [
          { label: 'Devine (1974)', value: `${fmtNum(devine, 1)} kg`, raw: devine },
          { label: 'Robinson (1983)', value: `${fmtNum(robinson, 1)} kg`, raw: robinson },
          { label: 'Miller (1983)', value: `${fmtNum(miller, 1)} kg`, raw: miller },
          { label: 'Hamwi (1964)', value: `${fmtNum(hamwi, 1)} kg`, raw: hamwi }
        ],
        []
      );
    }
  },
  {
    slug: 'army-body-fat-calculator',
    name: 'Army Body Fat Calculator',
    category: 'fitness-health',
    shortDesc: 'Check estimated body fat % against US Army AR 600-9 age/sex fitness standards.',
    keywords: ['military body fat', 'ar 600-9', 'tape test'],
    assumptions: 'Uses US Army circumference equation and compares against maximum allowable percentages.',
    inputs: [
      { id: 'sex', label: 'Sex', type: 'select', default: 'male', options: [
        { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }
      ]},
      { id: 'age', label: 'Age', type: 'number', default: 26, min: 17, max: 65, step: 1 },
      { id: 'heightIn', label: 'Height (inches)', type: 'number', default: 70, min: 55, max: 90, step: 0.5, unit: 'in' },
      { id: 'neckIn', label: 'Neck (inches)', type: 'number', default: 15.5, min: 8, max: 25, step: 0.25, unit: 'in' },
      { id: 'waistIn', label: 'Waist (inches)', type: 'number', default: 34, min: 20, max: 65, step: 0.25, unit: 'in' },
      { id: 'hipIn', label: 'Hip (inches, women)', type: 'number', default: 37, min: 24, max: 65, step: 0.25, unit: 'in' }
    ],
    compute(v) {
      const h = num(v.heightIn), n = num(v.neckIn), w = num(v.waistIn), hi = num(v.hipIn), age = num(v.age);
      const bf = v.sex === 'male'
        ? 86.010 * Math.log10(Math.max(0.5, w - n)) - 70.041 * Math.log10(h) + 36.76
        : 163.205 * Math.log10(Math.max(0.5, w + hi - n)) - 97.684 * Math.log10(h) - 78.387;
      const clamped = clamp(bf, 2, 65);
      const maxAllowed = v.sex === 'male'
        ? (age <= 20 ? 20 : age <= 27 ? 22 : age <= 39 ? 24 : 26)
        : (age <= 20 ? 30 : age <= 27 ? 32 : age <= 39 ? 34 : 36);
      const pass = clamped <= maxAllowed;
      return okResult(
        { label: 'Army Body Fat %', value: fmtPct(clamped, 1), raw: clamped, unit: pass ? 'PASS' : 'EXCEEDS LIMIT' },
        [
          { label: 'Max Allowed (AR 600-9)', value: fmtPct(maxAllowed, 0), raw: maxAllowed },
          { label: 'Margin', value: `${pass ? '-' : '+'}${fmtPct(Math.abs(clamped - maxAllowed), 1)}`, raw: clamped - maxAllowed },
          { label: 'Result', value: pass ? 'Meets Standard' : 'Above Standard', raw: pass ? 1 : 0 }
        ],
        []
      );
    }
  },
  {
    slug: 'lean-body-mass-calculator',
    name: 'Lean Body Mass Calculator',
    category: 'fitness-health',
    shortDesc: 'Compute Lean Body Mass (LBM) using Boer, James, and Hume formulas.',
    keywords: ['lbm', 'fat free mass', 'boer', 'hume'],
    assumptions: 'Estimates non-fat weight (muscle, bone, organs, water) from height, weight, and sex.',
    inputs: [
      { id: 'sex', label: 'Sex', type: 'select', default: 'male', options: [
        { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }
      ]},
      { id: 'weightKg', label: 'Weight (kg)', type: 'number', default: 78, min: 20, max: 300, step: 0.5, unit: 'kg' },
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 178, min: 100, max: 250, step: 1, unit: 'cm' }
    ],
    compute(v) {
      const w = num(v.weightKg), h = num(v.heightCm);
      const m = v.sex === 'male';
      const boer = m ? 0.407 * w + 0.267 * h - 19.2 : 0.252 * w + 0.473 * h - 48.3;
      const james = m ? 1.1 * w - 128 * Math.pow(w / h, 2) : 1.07 * w - 148 * Math.pow(w / h, 2);
      const hume = m ? 0.32810 * w + 0.33929 * h - 29.5336 : 0.29569 * w + 0.41813 * h - 43.2933;
      const fatPct = w > 0 ? ((w - boer) / w) * 100 : 0;
      return okResult(
        { label: 'Lean Body Mass (Boer)', value: `${fmtNum(boer, 1)} kg`, raw: boer, unit: `(${fmtPct((boer / w) * 100, 1)} of wt)` },
        [
          { label: 'James Formula', value: `${fmtNum(james, 1)} kg`, raw: james },
          { label: 'Hume Formula', value: `${fmtNum(hume, 1)} kg`, raw: hume },
          { label: 'Implied Body Fat %', value: fmtPct(clamp(fatPct, 0, 80), 1), raw: clamp(fatPct, 0, 80) }
        ],
        []
      );
    }
  },
  {
    slug: 'body-type-calculator',
    name: 'Body Type Calculator',
    category: 'fitness-health',
    shortDesc: 'Classify body shape (Hourglass, Pear, Inverted Triangle, Rectangle, Apple) and WHR.',
    keywords: ['body shape', 'waist to hip ratio', 'whr'],
    assumptions: 'Compares bust/chest, waist, and hip measurements in cm or inches (consistent units).',
    inputs: [
      { id: 'bust', label: 'Bust / Chest', type: 'number', default: 94, min: 40, max: 200, step: 0.5, unit: 'cm' },
      { id: 'waist', label: 'Waist', type: 'number', default: 70, min: 30, max: 200, step: 0.5, unit: 'cm' },
      { id: 'hip', label: 'Hips', type: 'number', default: 97, min: 40, max: 200, step: 0.5, unit: 'cm' }
    ],
    compute(v) {
      const b = num(v.bust), w = num(v.waist), h = num(v.hip);
      if (h <= 0 || b <= 0 || w <= 0) return errResult('All measurements must be positive.');
      const whr = w / h;
      const bhr = b / h;
      let shape = 'Rectangle';
      if (w >= b * 0.9 && w >= h * 0.9) shape = 'Apple (Round)';
      else if (Math.abs(b - h) <= Math.max(b, h) * 0.05 && w <= Math.min(b, h) * 0.78) shape = 'Hourglass';
      else if (h > b * 1.05) shape = 'Pear (Triangle)';
      else if (b > h * 1.05) shape = 'Inverted Triangle';
      return okResult(
        { label: 'Body Shape', value: shape, raw: whr, unit: `WHR ${fmtNum(whr, 2)}` },
        [
          { label: 'Waist-to-Hip Ratio', value: fmtNum(whr, 2), raw: whr },
          { label: 'Bust-to-Hip Ratio', value: fmtNum(bhr, 2), raw: bhr },
          { label: 'Waist-to-Bust Ratio', value: fmtNum(w / b, 2), raw: w / b }
        ],
        ['WHR below 0.85 (women) or 0.90 (men) is associated with lower cardiometabolic risk.']
      );
    }
  },
  {
    slug: 'macro-calculator',
    name: 'Macro Calculator',
    category: 'fitness-health',
    shortDesc: 'Split daily calorie targets into protein, carbohydrates, and fat grams based on your fitness goal.',
    keywords: ['macronutrients', 'iifym', 'protein carbs fat'],
    assumptions: 'Protein & Carbs = 4 kcal/g; Fat = 9 kcal/g.',
    inputs: [
      { id: 'calories', label: 'Daily Calorie Target', type: 'number', default: 2200, min: 800, max: 8000, step: 50, unit: 'kcal' },
      { id: 'preset', label: 'Diet Split', type: 'select', default: 'balanced', options: [
        { value: 'balanced', label: 'Balanced (30P / 40C / 30F)' },
        { value: 'high-protein', label: 'High Protein (40P / 35C / 25F)' },
        { value: 'low-carb', label: 'Low Carb (35P / 20C / 45F)' },
        { value: 'keto', label: 'Keto (25P / 5C / 70F)' }
      ]}
    ],
    compute(v) {
      const kcal = num(v.calories);
      const splits = { balanced: [0.30, 0.40, 0.30], 'high-protein': [0.40, 0.35, 0.25], 'low-carb': [0.35, 0.20, 0.45], keto: [0.25, 0.05, 0.70] };
      const [pPct, cPct, fPct] = splits[v.preset] || splits.balanced;
      const pG = (kcal * pPct) / 4, cG = (kcal * cPct) / 4, fG = (kcal * fPct) / 9;
      return okResult(
        { label: 'Daily Protein / Carbs / Fat', value: `${Math.round(pG)}g / ${Math.round(cG)}g / ${Math.round(fG)}g`, raw: kcal },
        [
          { label: `Protein (${Math.round(pPct * 100)}%)`, value: `${Math.round(pG)} g (${Math.round(kcal * pPct)} kcal)`, raw: pG },
          { label: `Carbs (${Math.round(cPct * 100)}%)`, value: `${Math.round(cG)} g (${Math.round(kcal * cPct)} kcal)`, raw: cG },
          { label: `Fat (${Math.round(fPct * 100)}%)`, value: `${Math.round(fG)} g (${Math.round(kcal * fPct)} kcal)`, raw: fG }
        ],
        [],
        {
          type: 'donut',
          title: 'Calorie Share by Macro',
          items: [
            { label: 'Protein', value: roundTo(kcal * pPct, 0), color: COLORS[0] },
            { label: 'Carbs', value: roundTo(kcal * cPct, 0), color: COLORS[1] },
            { label: 'Fat', value: roundTo(kcal * fPct, 0), color: COLORS[2] }
          ]
        }
      );
    }
  },
  {
    slug: 'carbohydrate-calculator',
    name: 'Carbohydrate Calculator',
    category: 'fitness-health',
    shortDesc: 'Estimate recommended daily carbohydrate grams from your calorie target and activity level.',
    keywords: ['carbs', 'daily carbs', 'net carbs'],
    assumptions: 'Carbohydrates supply 4 kcal per gram. Standard dietary guideline is 45–65% of calories.',
    inputs: [
      { id: 'calories', label: 'Daily Calories', type: 'number', default: 2000, min: 800, max: 7000, step: 50, unit: 'kcal' },
      { id: 'carbPct', label: 'Carb % of Calories', type: 'number', default: 45, min: 5, max: 75, step: 1, unit: '%' }
    ],
    compute(v) {
      const kcal = num(v.calories), pct = clamp(num(v.carbPct), 1, 90);
      const g = (kcal * pct / 100) / 4;
      return okResult(
        { label: 'Daily Carbohydrates', value: `${Math.round(g)} g/day`, raw: g },
        [
          { label: 'Calories from Carbs', value: `${Math.round(kcal * pct / 100)} kcal`, raw: kcal * pct / 100 },
          { label: 'Low-Carb Range (20%)', value: `${Math.round(kcal * 0.2 / 4)} g`, raw: kcal * 0.2 / 4 },
          { label: 'Athletic Range (60%)', value: `${Math.round(kcal * 0.6 / 4)} g`, raw: kcal * 0.6 / 4 }
        ],
        []
      );
    }
  },
  {
    slug: 'protein-calculator',
    name: 'Protein Calculator',
    category: 'fitness-health',
    shortDesc: 'Calculate optimal daily protein intake in grams based on weight and training goal.',
    keywords: ['daily protein', 'muscle gain', 'nutrition'],
    assumptions: 'Ranges from 0.8 g/kg (RDA sedentary minimum) to 2.2 g/kg (active strength training).',
    inputs: [
      { id: 'weightKg', label: 'Body Weight (kg)', type: 'number', default: 75, min: 20, max: 250, step: 0.5, unit: 'kg' },
      { id: 'goal', label: 'Activity / Goal', type: 'select', default: 'fitness', options: [
        { value: 'sedentary', label: 'Sedentary (0.8 g/kg)' },
        { value: 'fitness', label: 'General Fitness (1.2 g/kg)' },
        { value: 'endurance', label: 'Endurance Athlete (1.5 g/kg)' },
        { value: 'muscle', label: 'Muscle Gain / Cutting (2.0 g/kg)' }
      ]}
    ],
    compute(v) {
      const mults = { sedentary: 0.8, fitness: 1.2, endurance: 1.5, muscle: 2.0 };
      const mult = mults[v.goal] || 1.2;
      const g = num(v.weightKg) * mult;
      return okResult(
        { label: 'Daily Protein Target', value: `${Math.round(g)} g/day`, raw: g },
        [
          { label: 'Calories from Protein', value: `${Math.round(g * 4)} kcal`, raw: g * 4 },
          { label: 'Per Meal (3 meals)', value: `${Math.round(g / 3)} g`, raw: g / 3 },
          { label: 'Per lb of Body Weight', value: `${fmtNum(mult / 2.20462, 2)} g/lb`, raw: mult / 2.20462 }
        ],
        []
      );
    }
  },
  {
    slug: 'tdee-calculator',
    name: 'TDEE Calculator',
    category: 'fitness-health',
    shortDesc: 'Compute Total Daily Energy Expenditure (TDEE) and calories for cutting, maintenance, or bulking.',
    keywords: ['maintenance calories', 'mifflin st jeor', 'energy expenditure'],
    assumptions: 'Uses Mifflin-St Jeor BMR multiplied by standard PAL activity factors.',
    inputs: [
      { id: 'sex', label: 'Sex', type: 'select', default: 'male', options: [
        { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }
      ]},
      { id: 'age', label: 'Age', type: 'number', default: 30, min: 15, max: 100, step: 1 },
      { id: 'weightKg', label: 'Weight (kg)', type: 'number', default: 75, min: 25, max: 300, step: 0.5, unit: 'kg' },
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 175, min: 100, max: 240, step: 1, unit: 'cm' },
      { id: 'activity', label: 'Activity Level', type: 'select', default: '1.55', options: [
        { value: '1.2', label: 'Sedentary (desk job)' },
        { value: '1.375', label: 'Light Exercise (1–3 days/wk)' },
        { value: '1.55', label: 'Moderate Exercise (3–5 days/wk)' },
        { value: '1.725', label: 'Heavy Exercise (6–7 days/wk)' },
        { value: '1.9', label: 'Athlete / Physical Job' }
      ]}
    ],
    compute(v) {
      const bmr = 10 * num(v.weightKg) + 6.25 * num(v.heightCm) - 5 * num(v.age) + (v.sex === 'male' ? 5 : -161);
      const tdee = bmr * (Number(v.activity) || 1.55);
      return okResult(
        { label: 'Maintenance Calories (TDEE)', value: `${fmtInt(tdee)} kcal/day`, raw: tdee },
        [
          { label: 'Basal Metabolic Rate (BMR)', value: `${fmtInt(bmr)} kcal`, raw: bmr },
          { label: 'Mild Loss (−250 kcal)', value: `${fmtInt(tdee - 250)} kcal`, raw: tdee - 250 },
          { label: 'Fat Loss (−500 kcal)', value: `${fmtInt(tdee - 500)} kcal`, raw: tdee - 500 },
          { label: 'Lean Bulk (+300 kcal)', value: `${fmtInt(tdee + 300)} kcal`, raw: tdee + 300 }
        ],
        ['A 500 kcal daily deficit approximates ~0.45 kg (1 lb) of weight loss per week.'],
        {
          type: 'bar',
          title: 'Daily Calorie Targets',
          items: [
            { label: 'Cut (−500)', value: Math.round(tdee - 500), color: COLORS[1] },
            { label: 'Maintain', value: Math.round(tdee), color: COLORS[0] },
            { label: 'Bulk (+300)', value: Math.round(tdee + 300), color: COLORS[2] }
          ]
        }
      );
    }
  },
  {
    slug: 'calorie-calculator',
    name: 'Calorie Calculator',
    category: 'fitness-health',
    shortDesc: 'Plan daily calories needed to lose, maintain, or gain weight at your chosen weekly pace.',
    keywords: ['calorie deficit', 'weight loss', 'daily kcal'],
    assumptions: 'Uses Mifflin-St Jeor BMR; 1 kg body weight ≈ 7,700 kcal (1 lb ≈ 3,500 kcal).',
    inputs: [
      { id: 'sex', label: 'Sex', type: 'select', default: 'female', options: [
        { value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }
      ]},
      { id: 'age', label: 'Age', type: 'number', default: 28, min: 15, max: 100, step: 1 },
      { id: 'weightKg', label: 'Weight (kg)', type: 'number', default: 65, min: 25, max: 300, step: 0.5, unit: 'kg' },
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 165, min: 100, max: 240, step: 1, unit: 'cm' },
      { id: 'activity', label: 'Activity Factor', type: 'select', default: '1.375', options: [
        { value: '1.2', label: 'Sedentary' }, { value: '1.375', label: 'Lightly Active' },
        { value: '1.55', label: 'Moderately Active' }, { value: '1.725', label: 'Very Active' }
      ]},
      { id: 'weeklyChangeKg', label: 'Weekly Goal (kg/wk, − for loss)', type: 'number', default: -0.5, min: -1.5, max: 1.5, step: 0.25, unit: 'kg' }
    ],
    compute(v) {
      const bmr = 10 * num(v.weightKg) + 6.25 * num(v.heightCm) - 5 * num(v.age) + (v.sex === 'male' ? 5 : -161);
      const tdee = bmr * (Number(v.activity) || 1.375);
      const adj = (num(v.weeklyChangeKg) * 7700) / 7;
      const target = Math.max(1200, tdee + adj);
      return okResult(
        { label: 'Target Daily Calories', value: `${fmtInt(target)} kcal/day`, raw: target },
        [
          { label: 'Maintenance (TDEE)', value: `${fmtInt(tdee)} kcal`, raw: tdee },
          { label: 'Daily Adjustment', value: `${adj >= 0 ? '+' : ''}${fmtInt(adj)} kcal`, raw: adj },
          { label: 'Weekly Total', value: `${fmtInt(target * 7)} kcal`, raw: target * 7 }
        ],
        ['Target is floored at 1,200 kcal/day for general nutritional safety.']
      );
    }
  },
  {
    slug: 'bmr-calculator',
    name: 'BMR Calculator',
    category: 'fitness-health',
    shortDesc: 'Calculate Basal Metabolic Rate (BMR) using Mifflin-St Jeor and Revised Harris-Benedict formulas.',
    keywords: ['basal metabolic rate', 'resting calories', 'metabolism'],
    assumptions: 'BMR estimates calories burned at complete rest over 24 hours.',
    inputs: [
      { id: 'sex', label: 'Sex', type: 'select', default: 'male', options: [
        { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }
      ]},
      { id: 'age', label: 'Age', type: 'number', default: 30, min: 10, max: 110, step: 1 },
      { id: 'weightKg', label: 'Weight (kg)', type: 'number', default: 75, min: 20, max: 300, step: 0.5, unit: 'kg' },
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 175, min: 80, max: 250, step: 1, unit: 'cm' }
    ],
    compute(v) {
      const w = num(v.weightKg), h = num(v.heightCm), a = num(v.age), m = v.sex === 'male';
      const msj = 10 * w + 6.25 * h - 5 * a + (m ? 5 : -161);
      const hb = m ? 88.362 + 13.397 * w + 4.799 * h - 5.677 * a : 447.593 + 9.247 * w + 3.098 * h - 4.330 * a;
      return okResult(
        { label: 'BMR (Mifflin-St Jeor)', value: `${fmtInt(msj)} kcal/day`, raw: msj },
        [
          { label: 'Harris-Benedict (Revised)', value: `${fmtInt(hb)} kcal/day`, raw: hb },
          { label: 'Calories per Hour at Rest', value: `${fmtNum(msj / 24, 1)} kcal/hr`, raw: msj / 24 }
        ],
        []
      );
    }
  },
  {
    slug: 'fat-intake-calculator',
    name: 'Fat Intake Calculator',
    category: 'fitness-health',
    shortDesc: 'Compute daily dietary fat grams and saturated fat upper limit based on calories.',
    keywords: ['dietary fat', 'saturated fat', 'lipids'],
    assumptions: 'Fat provides 9 kcal/g. AHA recommends keeping saturated fat under 10% (ideally 6%) of calories.',
    inputs: [
      { id: 'calories', label: 'Daily Calorie Intake', type: 'number', default: 2000, min: 800, max: 7000, step: 50, unit: 'kcal' },
      { id: 'fatPct', label: 'Total Fat % of Calories', type: 'number', default: 30, min: 10, max: 80, step: 1, unit: '%' }
    ],
    compute(v) {
      const kcal = num(v.calories), pct = clamp(num(v.fatPct), 5, 85);
      const totalG = (kcal * pct / 100) / 9;
      const satLimitG = (kcal * 0.10) / 9;
      const satIdealG = (kcal * 0.06) / 9;
      return okResult(
        { label: 'Daily Total Fat', value: `${Math.round(totalG)} g/day`, raw: totalG },
        [
          { label: 'Max Saturated Fat (10%)', value: `${Math.round(satLimitG)} g`, raw: satLimitG },
          { label: 'Heart-Healthy Limit (6%)', value: `${Math.round(satIdealG)} g`, raw: satIdealG },
          { label: 'Calories from Fat', value: `${Math.round(kcal * pct / 100)} kcal`, raw: kcal * pct / 100 }
        ],
        []
      );
    }
  },
  {
    slug: 'weight-watcher-points-calculator',
    name: 'Weight Watcher Points Calculator',
    category: 'fitness-health',
    shortDesc: 'Estimate food SmartPoints-style value from calories, saturated fat, sugar, and protein.',
    keywords: ['points', 'smartpoints', 'diet tracker'],
    assumptions: 'Approximation based on the published SmartPoints-style formula: (kcal×0.0305) + (satFat×0.275) + (sugar×0.12) − (protein×0.098).',
    inputs: [
      { id: 'calories', label: 'Calories', type: 'number', default: 250, min: 0, step: 10, unit: 'kcal' },
      { id: 'satFat', label: 'Saturated Fat (g)', type: 'number', default: 3, min: 0, step: 0.5, unit: 'g' },
      { id: 'sugar', label: 'Added / Total Sugar (g)', type: 'number', default: 8, min: 0, step: 1, unit: 'g' },
      { id: 'protein', label: 'Protein (g)', type: 'number', default: 12, min: 0, step: 1, unit: 'g' }
    ],
    compute(v) {
      const raw = num(v.calories) * 0.0305 + num(v.satFat) * 0.275 + num(v.sugar) * 0.12 - num(v.protein) * 0.098;
      const pts = Math.max(0, Math.round(raw));
      return okResult(
        { label: 'Estimated Points', value: `${pts} pts`, raw: pts },
        [
          { label: 'Exact Score', value: fmtNum(raw, 2), raw },
          { label: 'Protein Offset', value: `−${fmtNum(num(v.protein) * 0.098, 2)}`, raw: num(v.protein) * 0.098 }
        ],
        ['Unofficial estimate for educational meal comparison (WW trademarks belong to WW International).']
      );
    }
  },
  {
    slug: 'pace-calculator',
    name: 'Pace Calculator',
    category: 'fitness-health',
    shortDesc: 'Calculate running/walking pace per km or mile, average speed, and race split times.',
    keywords: ['running pace', '5k', 'marathon', 'min/km', 'min/mile'],
    assumptions: 'Linear even-split pacing across the chosen race distance.',
    inputs: [
      { id: 'distance', label: 'Distance', type: 'number', default: 10, min: 0.1, step: 0.5 },
      { id: 'unit', label: 'Unit', type: 'select', default: 'km', options: [
        { value: 'km', label: 'Kilometers (km)' }, { value: 'mi', label: 'Miles (mi)' }
      ]},
      { id: 'hours', label: 'Hours', type: 'number', default: 0, min: 0, max: 48, step: 1 },
      { id: 'minutes', label: 'Minutes', type: 'number', default: 50, min: 0, max: 59, step: 1 },
      { id: 'seconds', label: 'Seconds', type: 'number', default: 0, min: 0, max: 59, step: 1 }
    ],
    compute(v) {
      const totalSec = num(v.hours) * 3600 + num(v.minutes) * 60 + num(v.seconds);
      const distKm = v.unit === 'mi' ? num(v.distance) * 1.60934 : num(v.distance);
      if (totalSec <= 0 || distKm <= 0) return errResult('Distance and time must be positive.');
      const secPerKm = totalSec / distKm;
      const secPerMi = secPerKm * 1.60934;
      const kph = distKm / (totalSec / 3600);
      const fmtP = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
      return okResult(
        { label: `Pace (per ${v.unit})`, value: `${fmtP(v.unit === 'mi' ? secPerMi : secPerKm)} /${v.unit}`, raw: v.unit === 'mi' ? secPerMi : secPerKm },
        [
          { label: 'Pace per km', value: `${fmtP(secPerKm)} /km`, raw: secPerKm },
          { label: 'Pace per mile', value: `${fmtP(secPerMi)} /mi`, raw: secPerMi },
          { label: 'Speed', value: `${fmtNum(kph, 2)} km/h (${fmtNum(kph / 1.60934, 2)} mph)`, raw: kph },
          { label: 'Projected 5K', value: fmtDuration(secPerKm * 5), raw: secPerKm * 5 },
          { label: 'Projected Half Marathon', value: fmtDuration(secPerKm * 21.0975), raw: secPerKm * 21.0975 },
          { label: 'Projected Marathon', value: fmtDuration(secPerKm * 42.195), raw: secPerKm * 42.195 }
        ],
        []
      );
    }
  },
  {
    slug: 'one-rep-max-calculator',
    name: 'One Rep Max Calculator',
    category: 'fitness-health',
    shortDesc: 'Estimate your 1RM lift capacity and training load percentages using Epley and Brzycki formulas.',
    keywords: ['1rm', 'bench press', 'squat', 'strength'],
    assumptions: 'Most accurate for sets of 1–10 repetitions.',
    inputs: [
      { id: 'weight', label: 'Weight Lifted', type: 'number', default: 100, min: 1, step: 2.5, unit: 'kg/lb' },
      { id: 'reps', label: 'Repetitions', type: 'number', default: 5, min: 1, max: 30, step: 1 }
    ],
    compute(v) {
      const w = num(v.weight), r = Math.max(1, num(v.reps));
      const epley = r === 1 ? w : w * (1 + r / 30);
      const brzycki = r === 1 ? w : w * (36 / (37 - Math.min(r, 36)));
      const avg = (epley + brzycki) / 2;
      const pcts = [95, 90, 85, 80, 75, 70, 65, 60];
      return okResult(
        { label: 'Estimated 1 Rep Max', value: fmtNum(avg, 1), raw: avg, unit: 'same unit' },
        [
          { label: 'Epley Formula', value: fmtNum(epley, 1), raw: epley },
          { label: 'Brzycki Formula', value: fmtNum(brzycki, 1), raw: brzycki }
        ],
        [],
        null,
        {
          title: 'Training Load Chart',
          columns: ['% of 1RM', 'Weight', 'Typical Reps'],
          rows: pcts.map((p, i) => [`${p}%`, fmtNum(avg * p / 100, 1), ['2', '3–4', '5–6', '7–8', '9–10', '11–12', '13–15', '15–20'][i]])
        }
      );
    }
  },
  {
    slug: 'calories-burned-calculator',
    name: 'Calories Burned Calculator',
    category: 'fitness-health',
    shortDesc: 'Estimate calories burned during exercise using MET (Metabolic Equivalent of Task) values.',
    keywords: ['exercise calories', 'met', 'workout burn'],
    assumptions: 'Formula: Calories = MET × 3.5 × weight(kg) / 200 × minutes.',
    inputs: [
      { id: 'activity', label: 'Activity', type: 'select', default: '9.8', options: [
        { value: '3.5', label: 'Walking, brisk (MET 3.5)' },
        { value: '6.0', label: 'Strength Training (MET 6.0)' },
        { value: '7.5', label: 'Cycling, moderate (MET 7.5)' },
        { value: '8.0', label: 'Swimming, laps (MET 8.0)' },
        { value: '9.8', label: 'Running, 6 mph / 10 kph (MET 9.8)' },
        { value: '11.5', label: 'Jump Rope (MET 11.5)' },
        { value: '3.0', label: 'Yoga (MET 3.0)' }
      ]},
      { id: 'weightKg', label: 'Body Weight (kg)', type: 'number', default: 75, min: 20, max: 250, step: 0.5, unit: 'kg' },
      { id: 'minutes', label: 'Duration (Minutes)', type: 'number', default: 45, min: 1, max: 600, step: 5, unit: 'min' }
    ],
    compute(v) {
      const met = Number(v.activity) || 6;
      const kcalPerMin = (met * 3.5 * num(v.weightKg)) / 200;
      const total = kcalPerMin * num(v.minutes);
      return okResult(
        { label: 'Calories Burned', value: `${fmtInt(total)} kcal`, raw: total },
        [
          { label: 'Burn Rate', value: `${fmtNum(kcalPerMin, 1)} kcal/min`, raw: kcalPerMin },
          { label: 'Per Hour Equivalent', value: `${fmtInt(kcalPerMin * 60)} kcal/hr`, raw: kcalPerMin * 60 },
          { label: 'MET Value', value: fmtNum(met, 1), raw: met }
        ],
        []
      );
    }
  },
  {
    slug: 'target-heart-rate-calculator',
    name: 'Target Heart Rate Calculator',
    category: 'fitness-health',
    shortDesc: 'Calculate maximum heart rate and Zones 1–5 training BPM using the Karvonen heart rate reserve formula.',
    keywords: ['karvonen', 'hr zones', 'max heart rate', 'vo2'],
    assumptions: 'Max HR estimated via Tanaka (208 − 0.7 × age) and Fox (220 − age). Zones use Karvonen reserve.',
    inputs: [
      { id: 'age', label: 'Age', type: 'number', default: 32, min: 10, max: 100, step: 1 },
      { id: 'restingHr', label: 'Resting Heart Rate (bpm)', type: 'number', default: 62, min: 30, max: 120, step: 1, unit: 'bpm' }
    ],
    compute(v) {
      const age = num(v.age), rest = num(v.restingHr);
      const maxHr = Math.round(208 - 0.7 * age);
      const hrr = Math.max(0, maxHr - rest);
      const zone = (lo, hi) => `${Math.round(rest + hrr * lo)} – ${Math.round(rest + hrr * hi)} bpm`;
      return okResult(
        { label: 'Max Heart Rate (Tanaka)', value: `${maxHr} bpm`, raw: maxHr },
        [
          { label: 'Fox Formula (220−age)', value: `${Math.round(220 - age)} bpm`, raw: 220 - age },
          { label: 'Heart Rate Reserve', value: `${hrr} bpm`, raw: hrr },
          { label: 'Fat Burn Zone (60–70%)', value: zone(0.6, 0.7), raw: rest + hrr * 0.65 },
          { label: 'Cardio Zone (70–80%)', value: zone(0.7, 0.8), raw: rest + hrr * 0.75 }
        ],
        [],
        null,
        {
          title: '5-Zone Training Chart (Karvonen)',
          columns: ['Zone', 'Intensity', 'BPM Range', 'Primary Benefit'],
          rows: [
            ['Zone 1', '50–60%', zone(0.5, 0.6), 'Warm-up & recovery'],
            ['Zone 2', '60–70%', zone(0.6, 0.7), 'Aerobic base & fat burn'],
            ['Zone 3', '70–80%', zone(0.7, 0.8), 'Endurance & aerobic fitness'],
            ['Zone 4', '80–90%', zone(0.8, 0.9), 'Lactate threshold'],
            ['Zone 5', '90–100%', zone(0.9, 1.0), 'Peak power / VO2 max']
          ]
        }
      );
    }
  },
  {
    slug: 'gfr-calculator',
    name: 'GFR Calculator',
    category: 'fitness-health',
    shortDesc: 'Estimate kidney function (eGFR) using the race-free 2021 CKD-EPI creatinine equation.',
    keywords: ['egfr', 'kidney function', 'creatinine', 'ckd-epi'],
    assumptions: 'Educational estimate using the 2021 CKD-EPI creatinine equation (mL/min/1.73m²). Always confirm with your physician.',
    inputs: [
      { id: 'creatinine', label: 'Serum Creatinine (mg/dL)', type: 'number', default: 1.0, min: 0.1, max: 20, step: 0.05, unit: 'mg/dL' },
      { id: 'age', label: 'Age', type: 'number', default: 45, min: 18, max: 110, step: 1 },
      { id: 'sex', label: 'Sex', type: 'select', default: 'male', options: [
        { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }
      ]}
    ],
    compute(v) {
      const scr = Math.max(0.1, num(v.creatinine)), age = num(v.age);
      const isF = v.sex === 'female';
      const kappa = isF ? 0.7 : 0.9;
      const alpha = isF ? -0.241 : -0.302;
      const ratio = scr / kappa;
      const egfr = 142 * Math.pow(Math.min(ratio, 1), alpha) * Math.pow(Math.max(ratio, 1), -1.200) * Math.pow(0.9938, age) * (isF ? 1.012 : 1);
      const stage = egfr >= 90 ? 'G1 (Normal)' : egfr >= 60 ? 'G2 (Mildly decreased)' : egfr >= 45 ? 'G3a (Mild–moderate)' : egfr >= 30 ? 'G3b (Moderate–severe)' : egfr >= 15 ? 'G4 (Severely decreased)' : 'G5 (Kidney failure)';
      return okResult(
        { label: 'Estimated GFR (2021 CKD-EPI)', value: `${fmtNum(egfr, 1)} mL/min/1.73m²`, raw: egfr, unit: stage },
        [
          { label: 'CKD Stage', value: stage, raw: egfr },
          { label: 'Creatinine', value: `${fmtNum(scr, 2)} mg/dL`, raw: scr }
        ],
        ['For informational use only. Clinical interpretation requires urine albumin and physician review.']
      );
    }
  },
  {
    slug: 'bac-calculator',
    name: 'BAC Calculator',
    category: 'fitness-health',
    shortDesc: 'Estimate Blood Alcohol Content (BAC %) using the Widmark formula and time to sober.',
    keywords: ['blood alcohol', 'widmark', 'drinks'],
    assumptions: 'Uses standard drink = 14 g pure alcohol; elimination rate = 0.015% BAC/hr. Estimates vary widely by individual.',
    inputs: [
      { id: 'sex', label: 'Sex', type: 'select', default: 'male', options: [
        { value: 'male', label: 'Male (r = 0.68)' }, { value: 'female', label: 'Female (r = 0.55)' }
      ]},
      { id: 'weightKg', label: 'Body Weight (kg)', type: 'number', default: 78, min: 30, max: 250, step: 1, unit: 'kg' },
      { id: 'drinks', label: 'Standard Drinks (14g alc each)', type: 'number', default: 3, min: 0, max: 30, step: 0.5 },
      { id: 'hours', label: 'Hours Since First Drink', type: 'number', default: 2, min: 0, max: 48, step: 0.5, unit: 'hrs' }
    ],
    compute(v) {
      const r = v.sex === 'male' ? 0.68 : 0.55;
      const grams = num(v.drinks) * 14;
      const weightG = num(v.weightKg) * 1000;
      const bac = Math.max(0, (grams / (weightG * r)) * 100 - 0.015 * num(v.hours));
      const hrsToZero = bac / 0.015;
      const note = bac >= 0.08 ? 'Above typical 0.08% legal driving limit.' : bac >= 0.05 ? 'Impaired coordination likely.' : bac > 0 ? 'Trace alcohol in system.' : 'Estimated 0.00% BAC.';
      return okResult(
        { label: 'Estimated BAC', value: `${bac.toFixed(3)}%`, raw: bac },
        [
          { label: 'Est. Hours to 0.00%', value: `${fmtNum(hrsToZero, 1)} hrs`, raw: hrsToZero },
          { label: 'Pure Alcohol Consumed', value: `${fmtNum(grams, 0)} g`, raw: grams },
          { label: 'Assessment', value: note, raw: bac }
        ],
        ['Never rely on an online estimator to decide whether it is safe to drive.']
      );
    }
  },
  {
    slug: 'pregnancy-calculator',
    name: 'Pregnancy Calculator',
    category: 'fitness-health',
    shortDesc: 'Estimate current gestational week, trimester, and expected due date from LMP.',
    keywords: ['gestation', 'trimester', 'due date', 'lmp'],
    assumptions: 'Naegele’s rule: Due date = First day of Last Menstrual Period (LMP) + 280 days (40 weeks).',
    inputs: [
      { id: 'lmpDate', label: 'First Day of Last Period (LMP)', type: 'date', default: '2026-08-01' },
      { id: 'asOfDate', label: 'Reference Date (Today)', type: 'date', default: '2026-12-25' }
    ],
    compute(v) {
      const lmp = parseISODate(v.lmpDate, '2026-08-01');
      const now = parseISODate(v.asOfDate, '2026-12-25');
      const due = addDaysUTC(lmp, 280);
      const elapsed = Math.max(0, diffDaysUTC(lmp, now));
      const weeks = Math.floor(elapsed / 7);
      const days = elapsed % 7;
      const remDays = Math.max(0, diffDaysUTC(now, due));
      const tri = weeks < 13 ? '1st Trimester' : weeks < 27 ? '2nd Trimester' : '3rd Trimester';
      return okResult(
        { label: 'Estimated Due Date', value: formatReadableDate(due), raw: remDays, unit: `${remDays} days left` },
        [
          { label: 'Gestational Age', value: `${weeks}w ${days}d`, raw: weeks },
          { label: 'Trimester', value: tri, raw: weeks < 13 ? 1 : weeks < 27 ? 2 : 3 },
          { label: 'Progress', value: fmtPct(clamp((elapsed / 280) * 100, 0, 100), 1), raw: clamp((elapsed / 280) * 100, 0, 100) }
        ],
        []
      );
    }
  },
  {
    slug: 'pregnancy-conception-calculator',
    name: 'Pregnancy Conception Calculator',
    category: 'fitness-health',
    shortDesc: 'Estimate your likely conception window from your due date or last menstrual period.',
    keywords: ['conception window', 'fertilization date', 'due date'],
    assumptions: 'Estimated conception occurs roughly 266 days before due date (±2 days fertile window).',
    inputs: [
      { id: 'dueDate', label: 'Expected Due Date', type: 'date', default: '2027-05-08' }
    ],
    compute(v) {
      const due = parseISODate(v.dueDate, '2027-05-08');
      const conc = addDaysUTC(due, -266);
      const lmp = addDaysUTC(due, -280);
      const winStart = addDaysUTC(conc, -4);
      const winEnd = addDaysUTC(conc, 1);
      return okResult(
        { label: 'Estimated Conception Date', value: formatReadableDate(conc), raw: 266 },
        [
          { label: 'Likely Fertile Window', value: `${formatISODate(winStart)} to ${formatISODate(winEnd)}`, raw: 5 },
          { label: 'Estimated LMP Date', value: formatReadableDate(lmp), raw: 280 }
        ],
        []
      );
    }
  },
  {
    slug: 'conception-calculator',
    name: 'Conception Calculator',
    category: 'fitness-health',
    shortDesc: 'Identify the probable conception dates from the first day of your last period and cycle length.',
    keywords: ['fertile days', 'ovulation conception', 'cycle'],
    assumptions: 'Ovulation typically occurs ~14 days before the next expected period.',
    inputs: [
      { id: 'lmpDate', label: 'First Day of Last Period', type: 'date', default: '2026-12-01' },
      { id: 'cycleLen', label: 'Average Cycle Length (days)', type: 'number', default: 28, min: 20, max: 45, step: 1 }
    ],
    compute(v) {
      const lmp = parseISODate(v.lmpDate, '2026-12-01');
      const ovDay = clamp(num(v.cycleLen), 20, 45) - 14;
      const conc = addDaysUTC(lmp, ovDay);
      const fertileStart = addDaysUTC(conc, -5);
      const due = addDaysUTC(conc, 266);
      return okResult(
        { label: 'Most Likely Conception', value: formatReadableDate(conc), raw: ovDay },
        [
          { label: 'Fertile Window', value: `${formatISODate(fertileStart)} – ${formatISODate(conc)}`, raw: 5 },
          { label: 'Projected Due Date', value: formatReadableDate(due), raw: 266 + ovDay }
        ],
        []
      );
    }
  },
  {
    slug: 'pregnancy-weight-gain-calculator',
    name: 'Pregnancy Weight Gain Calculator',
    category: 'fitness-health',
    shortDesc: 'Check IOM-recommended pregnancy weight gain ranges by pre-pregnancy BMI and week.',
    keywords: ['iom guidelines', 'prenatal weight', 'pregnancy week'],
    assumptions: 'Uses Institute of Medicine (IOM) singleton pregnancy guidelines.',
    inputs: [
      { id: 'preWeightKg', label: 'Pre-Pregnancy Weight (kg)', type: 'number', default: 62, min: 30, max: 200, step: 0.5, unit: 'kg' },
      { id: 'heightCm', label: 'Height (cm)', type: 'number', default: 165, min: 120, max: 220, step: 1, unit: 'cm' },
      { id: 'week', label: 'Current Week (1–40)', type: 'number', default: 22, min: 1, max: 40, step: 1 }
    ],
    compute(v) {
      const w = num(v.preWeightKg), h = num(v.heightCm) / 100, wk = clamp(num(v.week), 1, 40);
      const bmi = w / (h * h);
      const [loTot, hiTot, loWk, hiWk] = bmi < 18.5 ? [12.5, 18, 0.44, 0.58] : bmi < 25 ? [11.5, 16, 0.35, 0.50] : bmi < 30 ? [7, 11.5, 0.23, 0.33] : [5, 9, 0.17, 0.27];
      const curLo = wk <= 13 ? (wk / 13) * 0.5 : 0.5 + (wk - 13) * loWk;
      const curHi = wk <= 13 ? (wk / 13) * 2.0 : 2.0 + (wk - 13) * hiWk;
      return okResult(
        { label: `Target Gain at Week ${wk}`, value: `${fmtNum(curLo, 1)} – ${fmtNum(curHi, 1)} kg`, raw: (curLo + curHi) / 2 },
        [
          { label: 'Pre-Pregnancy BMI', value: fmtNum(bmi, 1), raw: bmi },
          { label: 'Full-Term Total Gain', value: `${loTot} – ${hiTot} kg`, raw: (loTot + hiTot) / 2 },
          { label: 'Target Weight Now', value: `${fmtNum(w + curLo, 1)} – ${fmtNum(w + curHi, 1)} kg`, raw: w + (curLo + curHi) / 2 }
        ],
        ['Twin/multiple pregnancies have higher recommended targets. Consult your OB-GYN.']
      );
    }
  },
  {
    slug: 'due-date-calculator',
    name: 'Due Date Calculator',
    category: 'fitness-health',
    shortDesc: 'Estimate your baby’s expected due date from Last Menstrual Period (LMP) and cycle length.',
    keywords: ['edd', 'baby due date', 'naegele'],
    assumptions: 'Adjusts Naegele’s 280-day rule by (cycleLength − 28) days.',
    inputs: [
      { id: 'lmpDate', label: 'First Day of Last Period', type: 'date', default: '2026-10-01' },
      { id: 'cycleLen', label: 'Cycle Length (days)', type: 'number', default: 28, min: 20, max: 45, step: 1 }
    ],
    compute(v) {
      const lmp = parseISODate(v.lmpDate, '2026-10-01');
      const offset = 280 + (clamp(num(v.cycleLen), 20, 45) - 28);
      const due = addDaysUTC(lmp, offset);
      return okResult(
        { label: 'Expected Due Date', value: formatReadableDate(due), raw: offset },
        [
          { label: 'End of 1st Trimester (13w)', value: formatReadableDate(addDaysUTC(lmp, 91)), raw: 91 },
          { label: 'End of 2nd Trimester (27w)', value: formatReadableDate(addDaysUTC(lmp, 189)), raw: 189 },
          { label: 'Full Term Window (39–41w)', value: `${formatISODate(addDaysUTC(due, -7))} to ${formatISODate(addDaysUTC(due, 7))}`, raw: offset }
        ],
        []
      );
    }
  },
  {
    slug: 'ovulation-calculator',
    name: 'Ovulation Calculator',
    category: 'fitness-health',
    shortDesc: 'Predict your next ovulation day, peak fertile window, and next period start date.',
    keywords: ['fertile window', 'ttc', 'ovulation day'],
    assumptions: 'Assumes standard 14-day luteal phase prior to next period onset.',
    inputs: [
      { id: 'lmpDate', label: 'First Day of Last Period', type: 'date', default: '2026-12-10' },
      { id: 'cycleLen', label: 'Average Cycle Length (days)', type: 'number', default: 28, min: 21, max: 45, step: 1 }
    ],
    compute(v) {
      const lmp = parseISODate(v.lmpDate, '2026-12-10');
      const len = clamp(num(v.cycleLen), 21, 45);
      const ov = addDaysUTC(lmp, len - 14);
      const nextPeriod = addDaysUTC(lmp, len);
      return okResult(
        { label: 'Estimated Ovulation Day', value: formatReadableDate(ov), raw: len - 14 },
        [
          { label: 'Fertile Window (5d before)', value: `${formatISODate(addDaysUTC(ov, -5))} – ${formatISODate(addDaysUTC(ov, 1))}`, raw: 6 },
          { label: 'Next Expected Period', value: formatReadableDate(nextPeriod), raw: len },
          { label: 'Earliest Pregnancy Test', value: formatReadableDate(addDaysUTC(ov, 12)), raw: len - 2 }
        ],
        []
      );
    }
  },
  {
    slug: 'period-calculator',
    name: 'Period Calculator',
    category: 'fitness-health',
    shortDesc: 'Forecast your next 6 menstrual period start and end dates based on average cycle length.',
    keywords: ['menstrual cycle', 'period tracker', 'next period'],
    assumptions: 'Projects steady cycle lengths forward from your last period start date.',
    inputs: [
      { id: 'lastStart', label: 'Last Period Start Date', type: 'date', default: '2026-12-15' },
      { id: 'cycleLen', label: 'Cycle Length (days)', type: 'number', default: 28, min: 21, max: 45, step: 1 },
      { id: 'periodLen', label: 'Period Duration (days)', type: 'number', default: 5, min: 1, max: 10, step: 1 }
    ],
    compute(v) {
      const start = parseISODate(v.lastStart, '2026-12-15');
      const cLen = clamp(num(v.cycleLen), 21, 45);
      const pLen = clamp(num(v.periodLen), 1, 10);
      const rows = [];
      for (let i = 1; i <= 6; i++) {
        const s = addDaysUTC(start, cLen * i);
        const e = addDaysUTC(s, pLen - 1);
        const ov = addDaysUTC(s, -14);
        rows.push([`Cycle ${i}`, formatISODate(s), formatISODate(e), formatISODate(ov)]);
      }
      return okResult(
        { label: 'Next Period Start Date', value: formatReadableDate(addDaysUTC(start, cLen)), raw: cLen },
        [
          { label: 'Cycle Length', value: `${cLen} days`, raw: cLen },
          { label: 'Expected Duration', value: `${pLen} days`, raw: pLen }
        ],
        [],
        null,
        { title: 'Next 6 Cycles Forecast', columns: ['Cycle', 'Start Date', 'End Date', 'Est. Ovulation'], rows }
      );
    }
  }
];


/* ===== src/tools/math.js ===== */
// Math (44 calculators)
const TOOLS_MATH = [
  {
    slug: 'scientific-calculator',
    name: 'Scientific Calculator',
    category: 'math',
    ui: 'keypad-sci',
    shortDesc: 'Evaluate full scientific expressions with trig, log, powers, factorials, pi, e, and parentheses.',
    keywords: ['expression', 'trig', 'sin', 'cos', 'log', 'sqrt', 'scientific'],
    assumptions: 'Safe recursive-descent math parser (no eval). Supports DEG/RAD modes.',
    inputs: [
      { id: 'expression', label: 'Expression', type: 'text', default: 'sin(30) + sqrt(144) * 2^3 - log(100)' },
      { id: 'angleMode', label: 'Angle Mode', type: 'select', default: 'deg', options: [
        { value: 'deg', label: 'Degrees (DEG)' }, { value: 'rad', label: 'Radians (RAD)' }
      ]}
    ],
    compute(v) {
      try {
        const res = evalMathExpr(v.expression, v.angleMode || 'deg');
        return okResult(
          { label: 'Result', value: fmtNum(res, 10), raw: res },
          [
            { label: 'Scientific Notation', value: res.toExponential(6), raw: res },
            { label: 'Angle Mode', value: (v.angleMode || 'deg').toUpperCase(), raw: v.angleMode === 'rad' ? 1 : 0 }
          ],
          ['Functions: sin, cos, tan, asin, acos, atan, sqrt, cbrt, abs, ln, log, log2, exp, fact, pi, e.']
        );
      } catch (e) {
        return errResult(e.message);
      }
    }
  },
  {
    slug: 'basic-calculator',
    name: 'Basic Calculator',
    category: 'math',
    ui: 'keypad-basic',
    shortDesc: 'Fast everyday arithmetic calculator with keypad input for +, −, ×, ÷, %, and parentheses.',
    keywords: ['arithmetic', 'four function', 'add subtract multiply divide'],
    assumptions: 'Follows standard order of operations (PEMDAS).',
    inputs: [
      { id: 'expression', label: 'Expression', type: 'text', default: '(245 + 155) * 3 / 4' }
    ],
    compute(v) {
      try {
        const res = evalMathExpr(v.expression, 'deg');
        return okResult(
          { label: 'Answer', value: fmtNum(res, 8), raw: res },
          [
            { label: 'Rounded (2 dp)', value: fmtFixed(res, 2), raw: roundTo(res, 2) },
            { label: 'As Percentage', value: fmtPct(res * 100, 2), raw: res * 100 }
          ],
          []
        );
      } catch (e) {
        return errResult(e.message);
      }
    }
  },
  {
    slug: 'percentage-calculator',
    name: 'Percentage Calculator',
    category: 'math',
    shortDesc: 'Compute X% of Y, what percent X is of Y, and percentage increase/decrease between two values.',
    keywords: ['percent', 'percent change', 'percent increase'],
    assumptions: 'Displays all three common percentage calculations at once.',
    inputs: [
      { id: 'x', label: 'Value X', type: 'number', default: 25, step: 1 },
      { id: 'y', label: 'Value Y', type: 'number', default: 200, step: 1 }
    ],
    compute(v) {
      const x = num(v.x), y = num(v.y);
      const xPctOfY = (x / 100) * y;
      const xIsWhatPctOfY = y !== 0 ? (x / y) * 100 : 0;
      const pctChange = x !== 0 ? ((y - x) / Math.abs(x)) * 100 : 0;
      return okResult(
        { label: `${fmtNum(x)}% of ${fmtNum(y)}`, value: fmtNum(xPctOfY, 4), raw: xPctOfY },
        [
          { label: `${fmtNum(x)} is what % of ${fmtNum(y)}?`, value: fmtPct(xIsWhatPctOfY, 2), raw: xIsWhatPctOfY },
          { label: `% Change (${fmtNum(x)} → ${fmtNum(y)})`, value: `${pctChange >= 0 ? '+' : ''}${fmtPct(pctChange, 2)}`, raw: pctChange },
          { label: `Difference (Y − X)`, value: fmtNum(y - x, 4), raw: y - x }
        ],
        []
      );
    }
  },
  {
    slug: 'percent-error-calculator',
    name: 'Percent Error Calculator',
    category: 'math',
    shortDesc: 'Measure absolute, relative, and percentage error between observed and true accepted values.',
    keywords: ['experimental error', 'relative error', 'lab math'],
    assumptions: 'Percent Error = |Observed − True| / |True| × 100%.',
    inputs: [
      { id: 'observed', label: 'Observed (Measured) Value', type: 'number', default: 9.65, step: 0.01 },
      { id: 'exact', label: 'True (Accepted) Value', type: 'number', default: 9.81, step: 0.01 }
    ],
    compute(v) {
      const obs = num(v.observed), ex = num(v.exact);
      if (ex === 0) return errResult('True value cannot be zero.');
      const absErr = Math.abs(obs - ex);
      const relErr = absErr / Math.abs(ex);
      const pctErr = relErr * 100;
      return okResult(
        { label: 'Percent Error', value: fmtPct(pctErr, 3), raw: pctErr },
        [
          { label: 'Absolute Error', value: fmtNum(absErr, 6), raw: absErr },
          { label: 'Signed Error (Obs − True)', value: fmtNum(obs - ex, 6), raw: obs - ex },
          { label: 'Relative Error', value: fmtNum(relErr, 6), raw: relErr }
        ],
        []
      );
    }
  },
  {
    slug: 'ratio-calculator',
    name: 'Ratio Calculator',
    category: 'math',
    shortDesc: 'Simplify ratios, solve proportions (A : B = C : D), and compute equivalent decimal values.',
    keywords: ['proportion', 'simplify ratio', 'aspect ratio'],
    assumptions: 'Solves for missing value D when A : B = C : D.',
    inputs: [
      { id: 'a', label: 'A', type: 'number', default: 16, step: 1 },
      { id: 'b', label: 'B', type: 'number', default: 9, step: 1 },
      { id: 'c', label: 'C (to scale to D)', type: 'number', default: 1920, step: 1 }
    ],
    compute(v) {
      const a = num(v.a), b = num(v.b), c = num(v.c);
      if (a === 0 || b === 0) return errResult('A and B must be non-zero.');
      const [sa, sb] = reduceFraction(a * 1000, b * 1000);
      const d = (c * b) / a;
      return okResult(
        { label: `Solved Proportion (${fmtNum(a)}:${fmtNum(b)} = ${fmtNum(c)}:D)`, value: `D = ${fmtNum(d, 4)}`, raw: d },
        [
          { label: 'Simplified Ratio', value: `${sa} : ${sb}`, raw: sa / sb },
          { label: 'Decimal A / B', value: fmtNum(a / b, 6), raw: a / b },
          { label: 'A % of (A+B)', value: fmtPct((a / (a + b)) * 100, 2), raw: (a / (a + b)) * 100 }
        ],
        []
      );
    }
  },
  {
    slug: 'root-calculator',
    name: 'Root Calculator',
    category: 'math',
    shortDesc: 'Compute square roots, cube roots, or any n-th root with high precision.',
    keywords: ['nth root', 'square root', 'cube root', 'radical'],
    assumptions: 'Supports odd roots of negative numbers as real numbers.',
    inputs: [
      { id: 'radicand', label: 'Number (x)', type: 'number', default: 256, step: 1 },
      { id: 'degree', label: 'Root Degree (n)', type: 'number', default: 4, min: 1, max: 100, step: 1 }
    ],
    compute(v) {
      const x = num(v.radicand), n = num(v.degree);
      if (n === 0) return errResult('Root degree cannot be zero.');
      if (x < 0 && Math.abs(n % 2) !== 1) return errResult('Even root of a negative number is imaginary.');
      const res = x < 0 ? -Math.pow(-x, 1 / n) : Math.pow(x, 1 / n);
      return okResult(
        { label: `${n}-th Root of ${fmtNum(x)}`, value: fmtNum(res, 8), raw: res },
        [
          { label: 'Square Root (√x)', value: x >= 0 ? fmtNum(Math.sqrt(x), 6) : 'Complex', raw: x >= 0 ? Math.sqrt(x) : 0 },
          { label: 'Cube Root (∛x)', value: fmtNum(Math.cbrt(x), 6), raw: Math.cbrt(x) }
        ],
        []
      );
    }
  },
  {
    slug: 'exponent-calculator',
    name: 'Exponent Calculator',
    category: 'math',
    shortDesc: 'Calculate powers x^n for positive, negative, and fractional exponents.',
    keywords: ['power', 'exponentiation', 'x to the n'],
    assumptions: 'Uses IEEE 754 floating-point exponentiation.',
    inputs: [
      { id: 'base', label: 'Base (x)', type: 'number', default: 2, step: 1 },
      { id: 'exp', label: 'Exponent (n)', type: 'number', default: 16, step: 1 }
    ],
    compute(v) {
      const b = num(v.base), e = num(v.exp);
      const res = Math.pow(b, e);
      if (!Number.isFinite(res)) return errResult('Result overflows floating-point range.');
      return okResult(
        { label: `${fmtNum(b)} ^ ${fmtNum(e)}`, value: fmtNum(res, 8), raw: res },
        [
          { label: 'Scientific Form', value: res.toExponential(6), raw: res },
          { label: 'Natural Log of |Result|', value: res !== 0 ? fmtNum(Math.log(Math.abs(res)), 6) : '—', raw: res !== 0 ? Math.log(Math.abs(res)) : 0 }
        ],
        []
      );
    }
  },
  {
    slug: 'log-calculator',
    name: 'Log Calculator',
    category: 'math',
    shortDesc: 'Calculate logarithms of any positive number to any custom base (including ln, log10, log2).',
    keywords: ['logarithm', 'ln', 'log10', 'log2', 'change of base'],
    assumptions: 'Uses change-of-base formula log_b(x) = ln(x) / ln(b).',
    inputs: [
      { id: 'value', label: 'Number (x > 0)', type: 'number', default: 1024, min: 0.000001, step: 1 },
      { id: 'base', label: 'Base (b > 0, b ≠ 1)', type: 'number', default: 2, min: 0.000001, step: 1 }
    ],
    compute(v) {
      const x = num(v.value), b = num(v.base);
      if (x <= 0 || b <= 0 || b === 1) return errResult('Requires x > 0, base > 0, and base ≠ 1.');
      const res = Math.log(x) / Math.log(b);
      return okResult(
        { label: `log base ${fmtNum(b)} of ${fmtNum(x)}`, value: fmtNum(res, 8), raw: res },
        [
          { label: 'Natural Log ln(x)', value: fmtNum(Math.log(x), 8), raw: Math.log(x) },
          { label: 'Common Log log₁₀(x)', value: fmtNum(Math.log10(x), 8), raw: Math.log10(x) },
          { label: 'Binary Log log₂(x)', value: fmtNum(Math.log2(x), 8), raw: Math.log2(x) }
        ],
        []
      );
    }
  },
  {
    slug: 'quadratic-formula-calculator',
    name: 'Quadratic Formula Calculator',
    category: 'math',
    shortDesc: 'Solve ax² + bx + c = 0 with real or complex roots, discriminant, and parabola vertex.',
    keywords: ['ax^2+bx+c', 'roots', 'discriminant', 'vertex'],
    assumptions: 'Handles both real (Δ ≥ 0) and complex conjugate roots (Δ < 0).',
    inputs: [
      { id: 'a', label: 'Coefficient a (x²)', type: 'number', default: 1, step: 0.5 },
      { id: 'b', label: 'Coefficient b (x)', type: 'number', default: -5, step: 0.5 },
      { id: 'c', label: 'Constant c', type: 'number', default: 6, step: 0.5 }
    ],
    compute(v) {
      const a = num(v.a), b = num(v.b), c = num(v.c);
      if (a === 0) return errResult('Coefficient "a" must be non-zero for a quadratic equation.');
      const disc = b * b - 4 * a * c;
      const vx = -b / (2 * a);
      const vy = a * vx * vx + b * vx + c;
      if (disc >= 0) {
        const s = Math.sqrt(disc);
        const r1 = (-b + s) / (2 * a), r2 = (-b - s) / (2 * a);
        return okResult(
          { label: disc === 0 ? 'Double Real Root' : 'Real Roots (x₁, x₂)', value: disc === 0 ? fmtNum(r1, 6) : `${fmtNum(r1, 6)}, ${fmtNum(r2, 6)}`, raw: r1 },
          [
            { label: 'Discriminant (Δ)', value: fmtNum(disc, 4), raw: disc },
            { label: 'Vertex (h, k)', value: `(${fmtNum(vx, 4)}, ${fmtNum(vy, 4)})`, raw: vy },
            { label: 'Y-Intercept', value: fmtNum(c, 4), raw: c }
          ],
          [`Opens ${a > 0 ? 'upward (minimum at vertex)' : 'downward (maximum at vertex)'}.`]
        );
      }
      const real = -b / (2 * a), imag = Math.sqrt(-disc) / Math.abs(2 * a);
      return okResult(
        { label: 'Complex Conjugate Roots', value: `${fmtNum(real, 4)} ± ${fmtNum(imag, 4)}i`, raw: real },
        [
          { label: 'Discriminant (Δ)', value: fmtNum(disc, 4), raw: disc },
          { label: 'Vertex (h, k)', value: `(${fmtNum(vx, 4)}, ${fmtNum(vy, 4)})`, raw: vy }
        ],
        ['Negative discriminant produces two complex conjugate roots.']
      );
    }
  },
  {
    slug: 'fraction-calculator',
    name: 'Fraction Calculator',
    category: 'math',
    shortDesc: 'Add, subtract, multiply, or divide two fractions with automatic simplification and mixed numbers.',
    keywords: ['fractions', 'mixed number', 'lcd', 'simplify'],
    assumptions: 'Outputs reduced improper fraction, mixed number, and decimal equivalent.',
    inputs: [
      { id: 'n1', label: 'Numerator 1', type: 'number', default: 3, step: 1 },
      { id: 'd1', label: 'Denominator 1', type: 'number', default: 4, step: 1 },
      { id: 'op', label: 'Operation', type: 'select', default: '+', options: [
        { value: '+', label: 'Add (+)' }, { value: '-', label: 'Subtract (−)' },
        { value: '*', label: 'Multiply (×)' }, { value: '/', label: 'Divide (÷)' }
      ]},
      { id: 'n2', label: 'Numerator 2', type: 'number', default: 5, step: 1 },
      { id: 'd2', label: 'Denominator 2', type: 'number', default: 6, step: 1 }
    ],
    compute(v) {
      const n1 = Math.round(num(v.n1)), d1 = Math.round(num(v.d1)), n2 = Math.round(num(v.n2)), d2 = Math.round(num(v.d2));
      if (d1 === 0 || d2 === 0) return errResult('Denominators cannot be zero.');
      let rn = 0, rd = 1;
      if (v.op === '+') { rn = n1 * d2 + n2 * d1; rd = d1 * d2; }
      else if (v.op === '-') { rn = n1 * d2 - n2 * d1; rd = d1 * d2; }
      else if (v.op === '*') { rn = n1 * n2; rd = d1 * d2; }
      else { if (n2 === 0) return errResult('Cannot divide by zero fraction.'); rn = n1 * d2; rd = d1 * n2; }
      const [sn, sd] = reduceFraction(rn, rd);
      const dec = sn / sd;
      const whole = Math.trunc(sn / sd), rem = Math.abs(sn % sd);
      const mixed = Math.abs(sn) >= sd && rem > 0 ? `${whole} ${rem}/${sd}` : `${sn}/${sd}`;
      return okResult(
        { label: 'Simplified Fraction', value: sd === 1 ? String(sn) : `${sn} / ${sd}`, raw: dec },
        [
          { label: 'Mixed Number', value: mixed, raw: dec },
          { label: 'Decimal Value', value: fmtNum(dec, 6), raw: dec },
          { label: 'Percentage', value: fmtPct(dec * 100, 2), raw: dec * 100 }
        ],
        []
      );
    }
  },
  {
    slug: 'rounding-calculator',
    name: 'Rounding Calculator',
    category: 'math',
    shortDesc: 'Round any number to decimal places, nearest integer, ten, hundred, thousand, or floor/ceil.',
    keywords: ['round', 'floor', 'ceiling', 'truncate'],
    assumptions: 'Standard half-away-from-zero rounding to chosen decimal place.',
    inputs: [
      { id: 'value', label: 'Number to Round', type: 'number', default: 1234.5678, step: 0.01 },
      { id: 'decimals', label: 'Decimal Places', type: 'number', default: 2, min: 0, max: 12, step: 1 }
    ],
    compute(v) {
      const x = num(v.value), d = clamp(Math.round(num(v.decimals)), 0, 12);
      const rounded = roundTo(x, d);
      return okResult(
        { label: `Rounded (${d} dp)`, value: rounded.toFixed(d), raw: rounded },
        [
          { label: 'Nearest Integer', value: String(Math.round(x)), raw: Math.round(x) },
          { label: 'Floor (Down)', value: String(Math.floor(x)), raw: Math.floor(x) },
          { label: 'Ceiling (Up)', value: String(Math.ceil(x)), raw: Math.ceil(x) },
          { label: 'Nearest Ten', value: String(Math.round(x / 10) * 10), raw: Math.round(x / 10) * 10 },
          { label: 'Nearest Hundred', value: String(Math.round(x / 100) * 100), raw: Math.round(x / 100) * 100 }
        ],
        []
      );
    }
  },
  {
    slug: 'scientific-notation-calculator',
    name: 'Scientific Notation Calculator',
    category: 'math',
    shortDesc: 'Convert between decimal, scientific notation (a × 10^b), E-notation, and engineering notation.',
    keywords: ['e notation', 'significant figures', 'mantissa', 'exponent'],
    assumptions: 'Accepts standard decimal or E-notation input (e.g. 6.022e23).',
    inputs: [
      { id: 'input', label: 'Number (Decimal or E-notation)', type: 'text', default: '299792458' },
      { id: 'sigFigs', label: 'Significant Figures', type: 'number', default: 4, min: 1, max: 15, step: 1 }
    ],
    compute(v) {
      const x = Number(String(v.input).trim());
      if (!Number.isFinite(x)) return errResult('Enter a valid number (e.g., 299792458 or 6.022e23).');
      const sf = clamp(Math.round(num(v.sigFigs)), 1, 15);
      const exp = x === 0 ? 0 : Math.floor(Math.log10(Math.abs(x)));
      const mant = x === 0 ? 0 : x / Math.pow(10, exp);
      const engExp = Math.floor(exp / 3) * 3;
      const engMant = x === 0 ? 0 : x / Math.pow(10, engExp);
      return okResult(
        { label: 'Scientific Notation', value: `${mant.toPrecision(sf)} × 10^${exp}`, raw: exp },
        [
          { label: 'E-Notation', value: x.toExponential(Math.max(0, sf - 1)), raw: x },
          { label: 'Engineering Notation', value: `${engMant.toPrecision(sf)} × 10^${engExp}`, raw: engExp },
          { label: 'Order of Magnitude', value: `10^${exp}`, raw: exp }
        ],
        []
      );
    }
  },
  {
    slug: 'big-number-calculator',
    name: 'Big Number Calculator (BigInt)',
    category: 'math',
    shortDesc: 'Perform exact arbitrary-precision integer arithmetic (+, −, ×, ÷, mod, power) with native BigInt.',
    keywords: ['bigint', 'arbitrary precision', 'huge integers', 'crypto'],
    assumptions: 'Pure exact integer math using JavaScript BigInt. Exponentiation capped at exponent 5000 for browser safety.',
    inputs: [
      { id: 'a', label: 'Integer A', type: 'text', default: '987654321098765432109876543210' },
      { id: 'op', label: 'Operation', type: 'select', default: '*', options: [
        { value: '+', label: 'Add (+)' }, { value: '-', label: 'Subtract (−)' },
        { value: '*', label: 'Multiply (×)' }, { value: '/', label: 'Integer Divide (÷)' },
        { value: '%', label: 'Modulo (mod)' }, { value: '^', label: 'Power (A^B)' }
      ]},
      { id: 'b', label: 'Integer B', type: 'text', default: '123456789012345678901234567890' }
    ],
    compute(v) {
      try {
        const a = BigInt(String(v.a).replace(/[,\s]/g, ''));
        const b = BigInt(String(v.b).replace(/[,\s]/g, ''));
        let res = 0n;
        if (v.op === '+') res = a + b;
        else if (v.op === '-') res = a - b;
        else if (v.op === '*') res = a * b;
        else if (v.op === '/') { if (b === 0n) return errResult('Division by zero.'); res = a / b; }
        else if (v.op === '%') { if (b === 0n) return errResult('Modulo by zero.'); res = a % b; }
        else if (v.op === '^') {
          if (b < 0n || b > 5000n) return errResult('Exponent must be between 0 and 5000.');
          res = a ** b;
        }
        const s = res.toString();
        const digits = s.startsWith('-') ? s.length - 1 : s.length;
        const preview = s.length > 80 ? `${s.slice(0, 40)}…${s.slice(-20)}` : s;
        return okResult(
          { label: 'Exact BigInt Result', value: preview, raw: digits, unit: `${digits} digits` },
          [
            { label: 'Digit Count', value: String(digits), raw: digits },
            { label: 'Sign', value: res < 0n ? 'Negative' : res > 0n ? 'Positive' : 'Zero', raw: res < 0n ? -1 : res > 0n ? 1 : 0 }
          ],
          [`Full result: ${s.slice(0, 300)}${s.length > 300 ? '…' : ''}`]
        );
      } catch (e) {
        return errResult('Enter valid integers (digits and optional leading minus sign).');
      }
    }
  },
  {
    slug: 'long-division-calculator',
    name: 'Long Division Calculator',
    category: 'math',
    shortDesc: 'Compute integer quotient, remainder, mixed number, and decimal result with step breakdown.',
    keywords: ['quotient', 'remainder', 'euclidean division'],
    assumptions: 'Performs standard Euclidean division on integers.',
    inputs: [
      { id: 'dividend', label: 'Dividend (Top)', type: 'number', default: 1234, step: 1 },
      { id: 'divisor', label: 'Divisor (Bottom)', type: 'number', default: 17, step: 1 }
    ],
    compute(v) {
      const a = Math.trunc(num(v.dividend)), b = Math.trunc(num(v.divisor));
      if (b === 0) return errResult('Divisor cannot be zero.');
      const q = Math.trunc(a / b);
      const r = a - q * b;
      const [sn, sd] = reduceFraction(r, b);
      return okResult(
        { label: `${a} ÷ ${b}`, value: `${q} R ${r}`, raw: q },
        [
          { label: 'Quotient', value: String(q), raw: q },
          { label: 'Remainder', value: String(r), raw: r },
          { label: 'Decimal Result', value: fmtNum(a / b, 8), raw: a / b },
          { label: 'Mixed Form', value: r === 0 ? String(q) : `${q} ${Math.abs(sn)}/${Math.abs(sd)}`, raw: a / b }
        ],
        [`Check: (${q} × ${b}) + ${r} = ${q * b + r}.`]
      );
    }
  },
  {
    slug: 'number-sequence-calculator',
    name: 'Number Sequence Calculator',
    category: 'math',
    shortDesc: 'Generate arithmetic or geometric sequences, compute the n-th term, and sum the first n terms.',
    keywords: ['arithmetic progression', 'geometric progression', 'series'],
    assumptions: 'Shows up to the first 15 terms in a table.',
    inputs: [
      { id: 'type', label: 'Sequence Type', type: 'select', default: 'arithmetic', options: [
        { value: 'arithmetic', label: 'Arithmetic (a + (n−1)d)' },
        { value: 'geometric', label: 'Geometric (a × r^(n−1))' }
      ]},
      { id: 'first', label: 'First Term (a₁)', type: 'number', default: 3, step: 1 },
      { id: 'step', label: 'Common Diff (d) / Ratio (r)', type: 'number', default: 4, step: 1 },
      { id: 'n', label: 'Number of Terms (n)', type: 'number', default: 10, min: 1, max: 100, step: 1 }
    ],
    compute(v) {
      const a = num(v.first), k = num(v.step), n = clamp(Math.round(num(v.n)), 1, 100);
      const isArith = v.type === 'arithmetic';
      const nth = isArith ? a + (n - 1) * k : a * Math.pow(k, n - 1);
      const sum = isArith ? (n * (2 * a + (n - 1) * k)) / 2 : (k === 1 ? a * n : a * (1 - Math.pow(k, n)) / (1 - k));
      const rows = [];
      for (let i = 1; i <= Math.min(n, 15); i++) {
        const val = isArith ? a + (i - 1) * k : a * Math.pow(k, i - 1);
        rows.push([`n = ${i}`, fmtNum(val, 4)]);
      }
      return okResult(
        { label: `Sum of First ${n} Terms (Sₙ)`, value: fmtNum(sum, 4), raw: sum },
        [
          { label: `${n}-th Term (aₙ)`, value: fmtNum(nth, 4), raw: nth },
          { label: 'Preview Terms', value: rows.slice(0, 6).map(r => r[1]).join(', ') + (n > 6 ? '…' : ''), raw: n }
        ],
        [],
        null,
        { title: 'Sequence Terms', columns: ['Index', 'Value'], rows }
      );
    }
  },
  {
    slug: 'random-number-generator',
    name: 'Random Number Generator',
    category: 'math',
    shortDesc: 'Generate random integers within a custom range with optional uniqueness.',
    keywords: ['rng', 'random int', 'picker', 'raffle'],
    assumptions: 'Uses Math.random() for general sampling.',
    inputs: [
      { id: 'min', label: 'Minimum Value', type: 'number', default: 1, step: 1 },
      { id: 'max', label: 'Maximum Value', type: 'number', default: 100, step: 1 },
      { id: 'count', label: 'How Many Numbers', type: 'number', default: 5, min: 1, max: 50, step: 1 },
      { id: 'unique', label: 'Unique Only?', type: 'checkbox', default: true }
    ],
    compute(v) {
      let lo = Math.round(num(v.min)), hi = Math.round(num(v.max));
      if (lo > hi) [lo, hi] = [hi, lo];
      const count = clamp(Math.round(num(v.count)), 1, 50);
      const span = hi - lo + 1;
      const out = [];
      if (v.unique && count <= span) {
        const set = new Set();
        while (set.size < count) set.add(lo + Math.floor(Math.random() * span));
        out.push(...set);
      } else {
        for (let i = 0; i < count; i++) out.push(lo + Math.floor(Math.random() * span));
      }
      return okResult(
        { label: `Generated (${out.length})`, value: out.join(', '), raw: out[0] },
        [
          { label: 'Range', value: `${lo} to ${hi}`, raw: span },
          { label: 'Sum', value: String(out.reduce((a, b) => a + b, 0)), raw: out.reduce((a, b) => a + b, 0) },
          { label: 'Average', value: fmtNum(out.reduce((a, b) => a + b, 0) / out.length, 2), raw: out.reduce((a, b) => a + b, 0) / out.length }
        ],
        ['Click Calculate again to draw a fresh set of numbers.']
      );
    }
  },
  {
    slug: 'probability-calculator',
    name: 'Probability Calculator',
    category: 'math',
    shortDesc: 'Compute independent-event probabilities: P(A and B), P(A or B), P(neither), and XOR.',
    keywords: ['p(a and b)', 'p(a or b)', 'odds', 'independent events'],
    assumptions: 'Assumes events A and B are statistically independent (0 ≤ P ≤ 1).',
    inputs: [
      { id: 'pA', label: 'Probability of A (0–1)', type: 'number', default: 0.4, min: 0, max: 1, step: 0.05 },
      { id: 'pB', label: 'Probability of B (0–1)', type: 'number', default: 0.5, min: 0, max: 1, step: 0.05 }
    ],
    compute(v) {
      const a = clamp(num(v.pA), 0, 1), b = clamp(num(v.pB), 0, 1);
      const both = a * b;
      const either = a + b - both;
      const neither = (1 - a) * (1 - b);
      const xor = a + b - 2 * both;
      return okResult(
        { label: 'P(A and B)', value: fmtPct(both * 100, 2), raw: both },
        [
          { label: 'P(A or B)', value: fmtPct(either * 100, 2), raw: either },
          { label: 'P(Neither A nor B)', value: fmtPct(neither * 100, 2), raw: neither },
          { label: 'P(Exactly one / XOR)', value: fmtPct(xor * 100, 2), raw: xor },
          { label: 'P(not A)', value: fmtPct((1 - a) * 100, 2), raw: 1 - a }
        ],
        []
      );
    }
  },
  {
    slug: 'mean-median-mode-range-calculator',
    name: 'Mean/Median/Mode/Range Calculator',
    category: 'math',
    shortDesc: 'Compute mean, median, mode, range, min, max, and sorted list for any dataset.',
    keywords: ['central tendency', 'dataset', 'average', 'mode'],
    assumptions: 'Enter numbers separated by commas, spaces, or line breaks.',
    inputs: [
      { id: 'data', label: 'Data Values', type: 'textarea', default: '12, 15, 18, 12, 22, 25, 30, 12, 18' }
    ],
    compute(v) {
      const arr = parseNumberList(v.data);
      const s = calcStats(arr);
      if (!s) return errResult('Enter at least one valid number.');
      return okResult(
        { label: 'Mean (Average)', value: fmtNum(s.mean, 4), raw: s.mean },
        [
          { label: 'Median', value: fmtNum(s.median, 4), raw: s.median },
          { label: 'Mode', value: s.modes.length ? `${s.modes.join(', ')} (×${s.maxFreq})` : 'None', raw: s.modes[0] ?? s.median },
          { label: 'Range', value: fmtNum(s.range, 4), raw: s.range },
          { label: 'Min / Max', value: `${fmtNum(s.min)} / ${fmtNum(s.max)}`, raw: s.max },
          { label: 'Count (N)', value: String(s.n), raw: s.n }
        ],
        [`Sorted: ${s.sorted.slice(0, 25).join(', ')}${s.n > 25 ? '…' : ''}`]
      );
    }
  },
  {
    slug: 'z-score-calculator',
    name: 'Z-score Calculator',
    category: 'math',
    shortDesc: 'Standardize a value into a z-score and find its normal distribution percentile and tail probabilities.',
    keywords: ['standard score', 'normal distribution', 'percentile'],
    assumptions: 'Uses standard normal CDF approximation (Abramowitz & Stegun).',
    inputs: [
      { id: 'x', label: 'Raw Score (x)', type: 'number', default: 115, step: 1 },
      { id: 'mean', label: 'Population Mean (μ)', type: 'number', default: 100, step: 1 },
      { id: 'sd', label: 'Standard Deviation (σ)', type: 'number', default: 15, min: 0.0001, step: 1 }
    ],
    compute(v) {
      const sd = num(v.sd);
      if (sd <= 0) return errResult('Standard deviation must be greater than 0.');
      const z = (num(v.x) - num(v.mean)) / sd;
      const pBelow = normalCDF(z);
      const pAbove = 1 - pBelow;
      return okResult(
        { label: 'Z-Score', value: fmtNum(z, 4), raw: z },
        [
          { label: 'P(X < x) Percentile', value: fmtPct(pBelow * 100, 2), raw: pBelow * 100 },
          { label: 'P(X > x) Right Tail', value: fmtPct(pAbove * 100, 2), raw: pAbove * 100 },
          { label: 'Two-Tailed Area', value: fmtPct(Math.min(1, 2 * Math.min(pBelow, pAbove)) * 100, 2), raw: 2 * Math.min(pBelow, pAbove) * 100 }
        ],
        []
      );
    }
  },
  {
    slug: 'average-calculator',
    name: 'Average Calculator',
    category: 'math',
    shortDesc: 'Calculate arithmetic average, geometric mean, sum, count, and midpoint of a number list.',
    keywords: ['mean', 'sum', 'geometric mean'],
    assumptions: 'Geometric mean is computed when all values are positive.',
    inputs: [
      { id: 'data', label: 'Numbers (comma or space separated)', type: 'textarea', default: '10, 20, 30, 40, 50' }
    ],
    compute(v) {
      const s = calcStats(parseNumberList(v.data));
      if (!s) return errResult('Enter at least one number.');
      return okResult(
        { label: 'Arithmetic Average', value: fmtNum(s.mean, 4), raw: s.mean },
        [
          { label: 'Sum', value: fmtNum(s.sum, 4), raw: s.sum },
          { label: 'Count', value: String(s.n), raw: s.n },
          { label: 'Geometric Mean', value: Number.isFinite(s.geo) ? fmtNum(s.geo, 4) : 'N/A (≤0 present)', raw: Number.isFinite(s.geo) ? s.geo : 0 },
          { label: 'Median', value: fmtNum(s.median, 4), raw: s.median }
        ],
        []
      );
    }
  },
  {
    slug: 'standard-deviation-calculator',
    name: 'Standard Deviation Calculator',
    category: 'math',
    shortDesc: 'Calculate both sample (s) and population (σ) standard deviation, variance, and standard error.',
    keywords: ['variance', 'dispersion', 'std dev', 'sigma'],
    assumptions: 'Sample variance divides by (n − 1); population variance divides by n.',
    inputs: [
      { id: 'data', label: 'Dataset', type: 'textarea', default: '14, 18, 20, 22, 24, 28, 30' }
    ],
    compute(v) {
      const s = calcStats(parseNumberList(v.data));
      if (!s || s.n < 2) return errResult('Enter at least two numbers.');
      const sem = s.sampSD / Math.sqrt(s.n);
      return okResult(
        { label: 'Sample Std. Dev (s)', value: fmtNum(s.sampSD, 4), raw: s.sampSD },
        [
          { label: 'Population Std. Dev (σ)', value: fmtNum(s.popSD, 4), raw: s.popSD },
          { label: 'Sample Variance (s²)', value: fmtNum(s.sampVar, 4), raw: s.sampVar },
          { label: 'Population Variance (σ²)', value: fmtNum(s.popVar, 4), raw: s.popVar },
          { label: 'Mean', value: fmtNum(s.mean, 4), raw: s.mean },
          { label: 'Standard Error (SEM)', value: fmtNum(sem, 4), raw: sem }
        ],
        []
      );
    }
  },
  {
    slug: 'sample-size-calculator',
    name: 'Sample Size Calculator',
    category: 'math',
    shortDesc: 'Determine the minimum survey sample size needed for a desired confidence level and margin of error.',
    keywords: ['survey', 'margin of error', 'power', 'research'],
    assumptions: 'Uses Cochran’s formula with optional finite population correction (0 = infinite population).',
    inputs: [
      { id: 'confidence', label: 'Confidence Level', type: 'select', default: '1.96', options: [
        { value: '1.6449', label: '90%' }, { value: '1.96', label: '95%' }, { value: '2.5758', label: '99%' }
      ]},
      { id: 'marginPct', label: 'Margin of Error (±%)', type: 'number', default: 5, min: 0.1, max: 25, step: 0.5, unit: '%' },
      { id: 'proportion', label: 'Expected Proportion (%)', type: 'number', default: 50, min: 1, max: 99, step: 1, unit: '%' },
      { id: 'population', label: 'Population Size (0 = unlimited)', type: 'number', default: 0, min: 0, step: 100 }
    ],
    compute(v) {
      const z = Number(v.confidence) || 1.96;
      const e = Math.max(0.001, num(v.marginPct) / 100);
      const p = clamp(num(v.proportion), 1, 99) / 100;
      const n0 = (z * z * p * (1 - p)) / (e * e);
      const N = Math.round(num(v.population));
      const n = N > 0 ? Math.ceil(n0 / (1 + (n0 - 1) / N)) : Math.ceil(n0);
      return okResult(
        { label: 'Required Sample Size', value: `${fmtInt(n)} respondents`, raw: n },
        [
          { label: 'Infinite Pop. Sample (n₀)', value: fmtInt(Math.ceil(n0)), raw: Math.ceil(n0) },
          { label: 'Z Critical Value', value: fmtNum(z, 3), raw: z }
        ],
        []
      );
    }
  },
  {
    slug: 'statistics-calculator',
    name: 'Statistics Calculator',
    category: 'math',
    shortDesc: 'Full descriptive statistics summary: mean, median, quartiles, IQR, variance, and std. deviation.',
    keywords: ['quartiles', 'iqr', 'five number summary', 'descriptive stats'],
    assumptions: 'Computes full summary metrics from raw comma/space-separated observations.',
    inputs: [
      { id: 'data', label: 'Data Observations', type: 'textarea', default: '4, 8, 15, 16, 23, 42, 18, 25, 31' }
    ],
    compute(v) {
      const s = calcStats(parseNumberList(v.data));
      if (!s) return errResult('Enter valid numbers.');
      return okResult(
        { label: 'Mean / Median', value: `${fmtNum(s.mean, 2)} / ${fmtNum(s.median, 2)}`, raw: s.mean },
        [
          { label: 'Count / Sum', value: `${s.n} / ${fmtNum(s.sum, 2)}`, raw: s.sum },
          { label: 'Q1 / Q3', value: `${fmtNum(s.q1, 2)} / ${fmtNum(s.q3, 2)}`, raw: s.q3 },
          { label: 'IQR (Q3 − Q1)', value: fmtNum(s.iqr, 2), raw: s.iqr },
          { label: 'Min / Max', value: `${fmtNum(s.min, 2)} / ${fmtNum(s.max, 2)}`, raw: s.max },
          { label: 'Sample SD', value: fmtNum(s.sampSD, 4), raw: s.sampSD },
          { label: 'Population SD', value: fmtNum(s.popSD, 4), raw: s.popSD }
        ],
        []
      );
    }
  },
  {
    slug: 'permutation-and-combination-calculator',
    name: 'Permutation and Combination Calculator',
    category: 'math',
    shortDesc: 'Calculate nPr (order matters) and nCr (order doesn’t matter) combinatorics counts.',
    keywords: ['npr', 'ncr', 'binomial', 'combinatorics'],
    assumptions: 'Requires integers 0 ≤ r ≤ n.',
    inputs: [
      { id: 'n', label: 'Total Items (n)', type: 'number', default: 10, min: 0, max: 170, step: 1 },
      { id: 'r', label: 'Items Chosen (r)', type: 'number', default: 3, min: 0, max: 170, step: 1 }
    ],
    compute(v) {
      const n = Math.floor(num(v.n)), r = Math.floor(num(v.r));
      if (n < 0 || r < 0 || r > n) return errResult('Requires integers 0 ≤ r ≤ n.');
      const perm = nPr(n, r), comb = nCr(n, r);
      return okResult(
        { label: `Combinations C(${n}, ${r})`, value: fmtInt(comb), raw: Number.isFinite(comb) ? comb : 0 },
        [
          { label: `Permutations P(${n}, ${r})`, value: fmtInt(perm), raw: Number.isFinite(perm) ? perm : 0 },
          { label: 'Factorial r!', value: fmtInt(factorial(r)), raw: Number.isFinite(factorial(r)) ? factorial(r) : 0 }
        ],
        []
      );
    }
  },
  {
    slug: 'confidence-interval-calculator',
    name: 'Confidence Interval Calculator',
    category: 'math',
    shortDesc: 'Compute the confidence interval around a sample mean using the normal (Z) distribution.',
    keywords: ['margin of error', 'ci', '95% interval'],
    assumptions: 'Uses Z-interval: x̄ ± z × (s / √n).',
    inputs: [
      { id: 'mean', label: 'Sample Mean (x̄)', type: 'number', default: 50, step: 0.5 },
      { id: 'sd', label: 'Standard Deviation (s)', type: 'number', default: 8, min: 0, step: 0.5 },
      { id: 'n', label: 'Sample Size (n)', type: 'number', default: 40, min: 1, step: 1 },
      { id: 'conf', label: 'Confidence Level', type: 'select', default: '0.95', options: [
        { value: '0.90', label: '90%' }, { value: '0.95', label: '95%' }, { value: '0.99', label: '99%' }
      ]}
    ],
    compute(v) {
      const n = Math.max(1, Math.round(num(v.n)));
      const z = invNormalCDF(0.5 + Number(v.conf) / 2);
      const sem = num(v.sd) / Math.sqrt(n);
      const moe = z * sem;
      const lo = num(v.mean) - moe, hi = num(v.mean) + moe;
      return okResult(
        { label: `${Math.round(Number(v.conf) * 100)}% Confidence Interval`, value: `[${fmtNum(lo, 4)}, ${fmtNum(hi, 4)}]`, raw: moe, unit: `±${fmtNum(moe, 4)}` },
        [
          { label: 'Lower Bound', value: fmtNum(lo, 4), raw: lo },
          { label: 'Upper Bound', value: fmtNum(hi, 4), raw: hi },
          { label: 'Margin of Error', value: `±${fmtNum(moe, 4)}`, raw: moe },
          { label: 'Standard Error', value: fmtNum(sem, 4), raw: sem }
        ],
        []
      );
    }
  },
  {
    slug: 'p-value-calculator',
    name: 'P-value Calculator',
    category: 'math',
    shortDesc: 'Convert a Z-score test statistic into one-tailed and two-tailed p-values.',
    keywords: ['hypothesis test', 'significance', 'alpha 0.05', 'z test'],
    assumptions: 'Computes exact standard normal tail probabilities.',
    inputs: [
      { id: 'z', label: 'Z Test Statistic', type: 'number', default: 1.96, step: 0.05 },
      { id: 'alpha', label: 'Significance Level (α)', type: 'number', default: 0.05, min: 0.001, max: 0.5, step: 0.01 }
    ],
    compute(v) {
      const z = num(v.z), alpha = clamp(num(v.alpha), 0.0001, 0.5);
      const left = normalCDF(z), right = 1 - left;
      const twoTail = Math.min(1, 2 * Math.min(left, right));
      const sig = twoTail < alpha ? 'Statistically Significant (Reject H₀)' : 'Not Significant (Fail to Reject H₀)';
      return okResult(
        { label: 'Two-Tailed P-Value', value: twoTail.toFixed(6), raw: twoTail },
        [
          { label: 'Left-Tailed P(Z ≤ z)', value: left.toFixed(6), raw: left },
          { label: 'Right-Tailed P(Z ≥ z)', value: right.toFixed(6), raw: right },
          { label: `Result (α = ${alpha})`, value: sig, raw: twoTail < alpha ? 1 : 0 }
        ],
        []
      );
    }
  },
  {
    slug: 'volume-calculator',
    name: 'Volume Calculator',
    category: 'math',
    shortDesc: 'Calculate volume of a cube, rectangular prism, sphere, cylinder, or cone.',
    keywords: ['3d geometry', 'cube', 'sphere', 'cylinder', 'cone'],
    assumptions: 'Outputs volume in cubic units matching your input dimensions.',
    inputs: [
      { id: 'shape', label: '3D Shape', type: 'select', default: 'cylinder', options: [
        { value: 'cube', label: 'Cube (side a)' },
        { value: 'box', label: 'Rectangular Box (a × b × c)' },
        { value: 'sphere', label: 'Sphere (radius a)' },
        { value: 'cylinder', label: 'Cylinder (radius a, height b)' },
        { value: 'cone', label: 'Cone (radius a, height b)' }
      ]},
      { id: 'a', label: 'Dimension a (side / radius)', type: 'number', default: 5, min: 0, step: 0.5 },
      { id: 'b', label: 'Dimension b (height / width)', type: 'number', default: 10, min: 0, step: 0.5 },
      { id: 'c', label: 'Dimension c (length, box only)', type: 'number', default: 4, min: 0, step: 0.5 }
    ],
    compute(v) {
      const a = Math.max(0, num(v.a)), b = Math.max(0, num(v.b)), c = Math.max(0, num(v.c));
      let vol = 0;
      if (v.shape === 'cube') vol = a ** 3;
      else if (v.shape === 'box') vol = a * b * c;
      else if (v.shape === 'sphere') vol = (4 / 3) * Math.PI * a ** 3;
      else if (v.shape === 'cylinder') vol = Math.PI * a * a * b;
      else vol = (1 / 3) * Math.PI * a * a * b;
      return okResult(
        { label: 'Volume', value: `${fmtNum(vol, 4)} units³`, raw: vol },
        [
          { label: 'In Liters (if cm³)', value: `${fmtNum(vol / 1000, 4)} L`, raw: vol / 1000 },
          { label: 'In US Gallons (if ft³)', value: `${fmtNum(vol * 7.48052, 2)} gal`, raw: vol * 7.48052 }
        ],
        []
      );
    }
  },
  {
    slug: 'slope-calculator',
    name: 'Slope Calculator',
    category: 'math',
    shortDesc: 'Compute slope (m), y-intercept, line equation (y = mx + b), angle, and distance from two points.',
    keywords: ['linear equation', 'rise over run', 'gradient'],
    assumptions: 'Handles vertical lines gracefully when x₁ = x₂.',
    inputs: [
      { id: 'x1', label: 'x₁', type: 'number', default: 1, step: 1 },
      { id: 'y1', label: 'y₁', type: 'number', default: 2, step: 1 },
      { id: 'x2', label: 'x₂', type: 'number', default: 5, step: 1 },
      { id: 'y2', label: 'y₂', type: 'number', default: 10, step: 1 }
    ],
    compute(v) {
      const x1 = num(v.x1), y1 = num(v.y1), x2 = num(v.x2), y2 = num(v.y2);
      const dx = x2 - x1, dy = y2 - y1;
      const dist = Math.hypot(dx, dy);
      if (dx === 0) {
        return okResult({ label: 'Slope (m)', value: `Undefined (x = ${x1})`, raw: dist }, [{ label: 'Distance', value: fmtNum(dist, 4), raw: dist }], ['Vertical line.']);
      }
      const m = dy / dx;
      const b = y1 - m * x1;
      const deg = (Math.atan(m) * 180) / Math.PI;
      return okResult(
        { label: 'Slope (m)', value: fmtNum(m, 4), raw: m },
        [
          { label: 'Equation', value: `y = ${fmtNum(m, 2)}x ${b >= 0 ? '+' : '−'} ${fmtNum(Math.abs(b), 2)}`, raw: b },
          { label: 'Angle of Incline', value: `${fmtNum(deg, 2)}°`, raw: deg },
          { label: 'Distance Between Points', value: fmtNum(dist, 4), raw: dist }
        ],
        []
      );
    }
  },
  {
    slug: 'area-calculator',
    name: 'Area Calculator',
    category: 'math',
    shortDesc: 'Compute the area of a rectangle, triangle, circle, trapezoid, or ellipse.',
    keywords: ['2d geometry', 'rectangle', 'triangle', 'circle', 'trapezoid'],
    assumptions: 'Outputs area in square units matching input units.',
    inputs: [
      { id: 'shape', label: 'Shape', type: 'select', default: 'rectangle', options: [
        { value: 'rectangle', label: 'Rectangle (a × b)' },
        { value: 'triangle', label: 'Triangle (base a, height b)' },
        { value: 'circle', label: 'Circle (radius a)' },
        { value: 'trapezoid', label: 'Trapezoid (base a, base b, height c)' },
        { value: 'ellipse', label: 'Ellipse (semi-axes a, b)' }
      ]},
      { id: 'a', label: 'Value a', type: 'number', default: 12, min: 0, step: 0.5 },
      { id: 'b', label: 'Value b', type: 'number', default: 8, min: 0, step: 0.5 },
      { id: 'c', label: 'Height c (trapezoid)', type: 'number', default: 6, min: 0, step: 0.5 }
    ],
    compute(v) {
      const a = Math.max(0, num(v.a)), b = Math.max(0, num(v.b)), c = Math.max(0, num(v.c));
      let area = 0;
      if (v.shape === 'rectangle') area = a * b;
      else if (v.shape === 'triangle') area = 0.5 * a * b;
      else if (v.shape === 'circle') area = Math.PI * a * a;
      else if (v.shape === 'trapezoid') area = ((a + b) / 2) * c;
      else area = Math.PI * a * b;
      return okResult(
        { label: 'Area', value: `${fmtNum(area, 4)} units²`, raw: area },
        [{ label: 'Square Root (Side Equiv.)', value: fmtNum(Math.sqrt(area), 4), raw: Math.sqrt(area) }],
        []
      );
    }
  },
  {
    slug: 'circle-calculator',
    name: 'Circle Calculator',
    category: 'math',
    shortDesc: 'Compute diameter, circumference, and area from a circle’s radius.',
    keywords: ['radius', 'diameter', 'circumference', 'pi'],
    assumptions: 'C = 2πr, A = πr², D = 2r.',
    inputs: [
      { id: 'radius', label: 'Radius (r)', type: 'number', default: 10, min: 0, step: 0.5 }
    ],
    compute(v) {
      const r = Math.max(0, num(v.radius));
      const d = 2 * r, c = 2 * Math.PI * r, a = Math.PI * r * r;
      return okResult(
        { label: 'Circle Area', value: `${fmtNum(a, 4)} units²`, raw: a },
        [
          { label: 'Circumference', value: fmtNum(c, 4), raw: c },
          { label: 'Diameter', value: fmtNum(d, 4), raw: d },
          { label: 'Radius', value: fmtNum(r, 4), raw: r }
        ],
        []
      );
    }
  },
  {
    slug: 'pythagorean-theorem-calculator',
    name: 'Pythagorean Theorem Calculator',
    category: 'math',
    shortDesc: 'Calculate hypotenuse c or missing leg of a right triangle using a² + b² = c².',
    keywords: ['hypotenuse', 'right triangle', 'a2+b2=c2'],
    assumptions: 'If solving for a leg, hypotenuse c must be greater than the known leg.',
    inputs: [
      { id: 'solveFor', label: 'Solve For', type: 'select', default: 'c', options: [
        { value: 'c', label: 'Hypotenuse (c)' }, { value: 'a', label: 'Leg (a)' }
      ]},
      { id: 'known1', label: 'Leg (b)', type: 'number', default: 4, min: 0.001, step: 0.5 },
      { id: 'known2', label: 'Leg (a) or Hypotenuse (c)', type: 'number', default: 3, min: 0.001, step: 0.5 }
    ],
    compute(v) {
      const b = num(v.known1), x = num(v.known2);
      if (v.solveFor === 'c') {
        const c = Math.hypot(x, b);
        return okResult({ label: 'Hypotenuse (c)', value: fmtNum(c, 4), raw: c }, [
          { label: 'Area', value: fmtNum(0.5 * x * b, 4), raw: 0.5 * x * b },
          { label: 'Perimeter', value: fmtNum(x + b + c, 4), raw: x + b + c }
        ]);
      }
      if (x <= b) return errResult('Hypotenuse c must be larger than leg b.');
      const a = Math.sqrt(x * x - b * b);
      return okResult({ label: 'Missing Leg (a)', value: fmtNum(a, 4), raw: a }, [
        { label: 'Area', value: fmtNum(0.5 * a * b, 4), raw: 0.5 * a * b },
        { label: 'Perimeter', value: fmtNum(a + b + x, 4), raw: a + b + x }
      ]);
    }
  },
  {
    slug: 'triangle-calculator',
    name: 'Triangle Calculator',
    category: 'math',
    shortDesc: 'Solve any SSS triangle for area (Heron’s formula), perimeter, and all three interior angles.',
    keywords: ['heron', 'sss', 'angles', 'law of cosines'],
    assumptions: 'Sides must satisfy the triangle inequality (sum of any two > third).',
    inputs: [
      { id: 'a', label: 'Side a', type: 'number', default: 7, min: 0.01, step: 0.5 },
      { id: 'b', label: 'Side b', type: 'number', default: 8, min: 0.01, step: 0.5 },
      { id: 'c', label: 'Side c', type: 'number', default: 9, min: 0.01, step: 0.5 }
    ],
    compute(v) {
      const a = num(v.a), b = num(v.b), c = num(v.c);
      if (a + b <= c || a + c <= b || b + c <= a) return errResult('Invalid triangle: sum of any two sides must exceed the third.');
      const p = a + b + c, s = p / 2;
      const area = Math.sqrt(s * (s - a) * (s - b) * (s - c));
      const ang = (opp, s1, s2) => (Math.acos(clamp((s1 * s1 + s2 * s2 - opp * opp) / (2 * s1 * s2), -1, 1)) * 180) / Math.PI;
      const A = ang(a, b, c), B = ang(b, a, c), C = ang(c, a, b);
      return okResult(
        { label: 'Triangle Area', value: `${fmtNum(area, 4)} units²`, raw: area },
        [
          { label: 'Perimeter', value: fmtNum(p, 4), raw: p },
          { label: 'Angles (A, B, C)', value: `${fmtNum(A, 1)}°, ${fmtNum(B, 1)}°, ${fmtNum(C, 1)}°`, raw: 180 },
          { label: 'Altitude to side a', value: fmtNum((2 * area) / a, 4), raw: (2 * area) / a }
        ],
        []
      );
    }
  },
  {
    slug: 'distance-calculator',
    name: 'Distance Calculator',
    category: 'math',
    shortDesc: 'Calculate 2D Euclidean distance, Manhattan distance, and midpoint between two coordinates.',
    keywords: ['euclidean', 'coordinates', 'midpoint', 'manhattan'],
    assumptions: 'Works in Cartesian 2D coordinate space.',
    inputs: [
      { id: 'x1', label: 'x₁', type: 'number', default: 0, step: 1 },
      { id: 'y1', label: 'y₁', type: 'number', default: 0, step: 1 },
      { id: 'x2', label: 'x₂', type: 'number', default: 6, step: 1 },
      { id: 'y2', label: 'y₂', type: 'number', default: 8, step: 1 }
    ],
    compute(v) {
      const x1 = num(v.x1), y1 = num(v.y1), x2 = num(v.x2), y2 = num(v.y2);
      const euc = Math.hypot(x2 - x1, y2 - y1);
      const man = Math.abs(x2 - x1) + Math.abs(y2 - y1);
      return okResult(
        { label: 'Euclidean Distance', value: fmtNum(euc, 4), raw: euc },
        [
          { label: 'Manhattan Distance', value: fmtNum(man, 4), raw: man },
          { label: 'Midpoint', value: `(${fmtNum((x1 + x2) / 2, 2)}, ${fmtNum((y1 + y2) / 2, 2)})`, raw: (x1 + x2) / 2 }
        ],
        []
      );
    }
  },
  {
    slug: 'surface-area-calculator',
    name: 'Surface Area Calculator',
    category: 'math',
    shortDesc: 'Calculate total surface area of a cube, box, sphere, cylinder, or cone.',
    keywords: ['3d surface area', 'lateral area', 'sphere', 'cylinder'],
    assumptions: 'Includes all exterior faces/caps.',
    inputs: [
      { id: 'shape', label: '3D Solid', type: 'select', default: 'sphere', options: [
        { value: 'cube', label: 'Cube (side a)' },
        { value: 'box', label: 'Box (a × b × c)' },
        { value: 'sphere', label: 'Sphere (radius a)' },
        { value: 'cylinder', label: 'Cylinder (radius a, height b)' },
        { value: 'cone', label: 'Cone (radius a, height b)' }
      ]},
      { id: 'a', label: 'Value a', type: 'number', default: 5, min: 0, step: 0.5 },
      { id: 'b', label: 'Value b', type: 'number', default: 10, min: 0, step: 0.5 },
      { id: 'c', label: 'Value c (box only)', type: 'number', default: 4, min: 0, step: 0.5 }
    ],
    compute(v) {
      const a = Math.max(0, num(v.a)), b = Math.max(0, num(v.b)), c = Math.max(0, num(v.c));
      let sa = 0;
      if (v.shape === 'cube') sa = 6 * a * a;
      else if (v.shape === 'box') sa = 2 * (a * b + b * c + a * c);
      else if (v.shape === 'sphere') sa = 4 * Math.PI * a * a;
      else if (v.shape === 'cylinder') sa = 2 * Math.PI * a * (a + b);
      else sa = Math.PI * a * (a + Math.hypot(a, b));
      return okResult({ label: 'Total Surface Area', value: `${fmtNum(sa, 4)} units²`, raw: sa }, [], []);
    }
  },
  {
    slug: 'right-triangle-calculator',
    name: 'Right Triangle Calculator',
    category: 'math',
    shortDesc: 'Compute hypotenuse, acute angles, area, and perimeter of a right triangle from legs a & b.',
    keywords: ['sin cos tan', 'angles', 'right triangle'],
    assumptions: 'Angle C is 90° opposite hypotenuse c.',
    inputs: [
      { id: 'a', label: 'Leg a (Opposite A)', type: 'number', default: 5, min: 0.01, step: 0.5 },
      { id: 'b', label: 'Leg b (Opposite B)', type: 'number', default: 12, min: 0.01, step: 0.5 }
    ],
    compute(v) {
      const a = num(v.a), b = num(v.b), c = Math.hypot(a, b);
      const A = (Math.atan2(a, b) * 180) / Math.PI, B = 90 - A;
      return okResult(
        { label: 'Hypotenuse (c)', value: fmtNum(c, 4), raw: c },
        [
          { label: 'Angle A / Angle B', value: `${fmtNum(A, 2)}° / ${fmtNum(B, 2)}°`, raw: A },
          { label: 'Area', value: fmtNum(0.5 * a * b, 4), raw: 0.5 * a * b },
          { label: 'Perimeter', value: fmtNum(a + b + c, 4), raw: a + b + c },
          { label: 'sin(A) / cos(A)', value: `${fmtNum(a / c, 4)} / ${fmtNum(b / c, 4)}`, raw: a / c }
        ],
        []
      );
    }
  },
  {
    slug: 'binary-calculator',
    name: 'Binary Calculator',
    category: 'math',
    shortDesc: 'Perform binary arithmetic (+, −, ×, ÷) and convert instantly between binary, decimal, and hex.',
    keywords: ['base 2', 'bitwise', 'bin to dec'],
    assumptions: 'Uses exact integer arithmetic via BigInt.',
    inputs: [
      { id: 'a', label: 'Binary Number A', type: 'text', default: '10110' },
      { id: 'op', label: 'Operation', type: 'select', default: '+', options: [
        { value: '+', label: 'Add (+)' }, { value: '-', label: 'Subtract (−)' },
        { value: '*', label: 'Multiply (×)' }, { value: '/', label: 'Divide (÷)' }
      ]},
      { id: 'b', label: 'Binary Number B', type: 'text', default: '01101' }
    ],
    compute(v) {
      const sa = String(v.a).trim().replace(/^0b/i, ''), sb = String(v.b).trim().replace(/^0b/i, '');
      if (!/^[01]+$/.test(sa) || !/^[01]+$/.test(sb)) return errResult('Inputs must contain only 0 and 1.');
      const a = BigInt('0b' + sa), b = BigInt('0b' + sb);
      let r = 0n;
      if (v.op === '+') r = a + b;
      else if (v.op === '-') r = a - b;
      else if (v.op === '*') r = a * b;
      else { if (b === 0n) return errResult('Cannot divide by zero.'); r = a / b; }
      const neg = r < 0n ? '-' : '';
      const abs = r < 0n ? -r : r;
      const decNum = Number(r);
      return okResult(
        { label: 'Binary Result', value: neg + abs.toString(2), raw: Number.isFinite(decNum) ? decNum : 0 },
        [
          { label: 'Decimal', value: r.toString(10), raw: Number.isFinite(decNum) ? decNum : 0 },
          { label: 'Hexadecimal', value: neg + '0x' + abs.toString(16).toUpperCase(), raw: abs.toString(16).length }
        ],
        []
      );
    }
  },
  {
    slug: 'hex-calculator',
    name: 'Hex Calculator',
    category: 'math',
    shortDesc: 'Perform hexadecimal arithmetic (+, −, ×, ÷) and convert to decimal and binary.',
    keywords: ['base 16', 'hexadecimal', 'hex to dec'],
    assumptions: 'Accepts 0-9 and A-F with optional 0x prefix.',
    inputs: [
      { id: 'a', label: 'Hex Value A', type: 'text', default: '1F4' },
      { id: 'op', label: 'Operation', type: 'select', default: '+', options: [
        { value: '+', label: 'Add (+)' }, { value: '-', label: 'Subtract (−)' },
        { value: '*', label: 'Multiply (×)' }, { value: '/', label: 'Divide (÷)' }
      ]},
      { id: 'b', label: 'Hex Value B', type: 'text', default: '0A8' }
    ],
    compute(v) {
      const sa = String(v.a).trim().replace(/^0x/i, ''), sb = String(v.b).trim().replace(/^0x/i, '');
      if (!/^[0-9a-fA-F]+$/.test(sa) || !/^[0-9a-fA-F]+$/.test(sb)) return errResult('Enter valid hex digits (0–9, A–F).');
      const a = BigInt('0x' + sa), b = BigInt('0x' + sb);
      let r = 0n;
      if (v.op === '+') r = a + b;
      else if (v.op === '-') r = a - b;
      else if (v.op === '*') r = a * b;
      else { if (b === 0n) return errResult('Cannot divide by zero.'); r = a / b; }
      const neg = r < 0n ? '-' : '', abs = r < 0n ? -r : r;
      const decNum = Number(r);
      return okResult(
        { label: 'Hexadecimal Result', value: neg + '0x' + abs.toString(16).toUpperCase(), raw: Number.isFinite(decNum) ? decNum : 0 },
        [
          { label: 'Decimal', value: r.toString(10), raw: Number.isFinite(decNum) ? decNum : 0 },
          { label: 'Binary', value: neg + abs.toString(2), raw: abs.toString(2).length }
        ],
        []
      );
    }
  },
  {
    slug: 'half-life-calculator',
    name: 'Half-Life Calculator',
    category: 'math',
    shortDesc: 'Calculate remaining radioactive or pharmacological quantity after exponential half-life decay.',
    keywords: ['exponential decay', 'radioactive', 'isotope', 'kinetics'],
    assumptions: 'Formula: N(t) = N₀ × (1/2)^(t / t½).',
    inputs: [
      { id: 'initial', label: 'Initial Quantity (N₀)', type: 'number', default: 100, min: 0, step: 1 },
      { id: 'elapsed', label: 'Elapsed Time (t)', type: 'number', default: 15, min: 0, step: 1 },
      { id: 'halfLife', label: 'Half-Life (t½)', type: 'number', default: 5, min: 0.0001, step: 0.5 }
    ],
    compute(v) {
      const n0 = num(v.initial), t = num(v.elapsed), hl = num(v.halfLife);
      if (hl <= 0) return errResult('Half-life must be positive.');
      const n = n0 * Math.pow(0.5, t / hl);
      const decayConst = Math.LN2 / hl;
      const meanLife = hl / Math.LN2;
      return okResult(
        { label: 'Remaining Quantity N(t)', value: fmtNum(n, 4), raw: n },
        [
          { label: '% Remaining', value: fmtPct(n0 > 0 ? (n / n0) * 100 : 0, 2), raw: n0 > 0 ? (n / n0) * 100 : 0 },
          { label: 'Half-Lives Elapsed', value: fmtNum(t / hl, 2), raw: t / hl },
          { label: 'Decay Constant (λ)', value: fmtNum(decayConst, 5), raw: decayConst },
          { label: 'Mean Lifetime (τ)', value: fmtNum(meanLife, 3), raw: meanLife }
        ],
        [],
        {
          type: 'line',
          title: 'Decay Curve',
          items: Array.from({ length: 11 }, (_, i) => {
            const ti = (t * i) / 10;
            return { label: fmtNum(ti, 1), value: roundTo(n0 * Math.pow(0.5, ti / hl), 2), color: COLORS[3] };
          })
        }
      );
    }
  },
  {
    slug: 'greatest-common-factor-calculator',
    name: 'Greatest Common Factor Calculator',
    category: 'math',
    shortDesc: 'Find the GCF (GCD) of two or more integers using Euclid’s algorithm.',
    keywords: ['gcd', 'hcf', 'highest common factor'],
    assumptions: 'Enter positive or negative integers separated by commas.',
    inputs: [
      { id: 'numbers', label: 'Integers (comma separated)', type: 'text', default: '48, 72, 120' }
    ],
    compute(v) {
      const nums = parseNumberList(v.numbers).map(n => Math.abs(Math.round(n))).filter(n => n > 0);
      if (!nums.length) return errResult('Enter at least one non-zero integer.');
      const g = nums.reduce((acc, x) => gcd(acc, x));
      return okResult(
        { label: 'Greatest Common Factor (GCF)', value: String(g), raw: g },
        [
          { label: 'All Common Factors', value: getDivisors(g).join(', '), raw: getDivisors(g).length },
          { label: 'LCM of Numbers', value: String(nums.reduce((acc, x) => lcm(acc, x))), raw: nums.reduce((acc, x) => lcm(acc, x)) }
        ],
        []
      );
    }
  },
  {
    slug: 'prime-factorization-calculator',
    name: 'Prime Factorization Calculator',
    category: 'math',
    shortDesc: 'Decompose any positive integer into its unique product of prime factors.',
    keywords: ['prime factors', 'primes', 'composite'],
    assumptions: 'Works cleanly for integers up to 10¹².',
    inputs: [
      { id: 'n', label: 'Positive Integer', type: 'number', default: 360, min: 2, max: 1e12, step: 1 }
    ],
    compute(v) {
      const n = Math.floor(num(v.n));
      if (n < 2) return errResult('Enter an integer ≥ 2.');
      const pf = primeFactors(n);
      const counts = {};
      pf.forEach(p => { counts[p] = (counts[p] || 0) + 1; });
      const expForm = Object.entries(counts).map(([p, e]) => e > 1 ? `${p}^${e}` : p).join(' × ');
      return okResult(
        { label: 'Prime Factorization', value: expForm, raw: pf.length, unit: `${pf.length} factors` },
        [
          { label: 'Expanded Form', value: pf.join(' × '), raw: pf.length },
          { label: 'Is Prime?', value: pf.length === 1 ? 'Yes' : 'No (Composite)', raw: pf.length === 1 ? 1 : 0 },
          { label: 'Largest Prime Factor', value: String(pf[pf.length - 1]), raw: pf[pf.length - 1] }
        ],
        []
      );
    }
  },
  {
    slug: 'least-common-multiple-calculator',
    name: 'Least Common Multiple Calculator',
    category: 'math',
    shortDesc: 'Find the Least Common Multiple (LCM) of a list of integers.',
    keywords: ['lcm', 'lcd', 'common multiple'],
    assumptions: 'Uses LCM(a,b) = |a·b| / GCD(a,b).',
    inputs: [
      { id: 'numbers', label: 'Integers (comma separated)', type: 'text', default: '12, 18, 30' }
    ],
    compute(v) {
      const nums = parseNumberList(v.numbers).map(n => Math.abs(Math.round(n))).filter(n => n > 0);
      if (!nums.length) return errResult('Enter positive integers.');
      const l = nums.reduce((acc, x) => lcm(acc, x));
      return okResult(
        { label: 'Least Common Multiple (LCM)', value: fmtInt(l), raw: l },
        [
          { label: 'GCF', value: String(nums.reduce((acc, x) => gcd(acc, x))), raw: nums.reduce((acc, x) => gcd(acc, x)) }
        ],
        []
      );
    }
  },
  {
    slug: 'factor-calculator',
    name: 'Factor Calculator',
    category: 'math',
    shortDesc: 'List every positive divisor and factor pair of an integer.',
    keywords: ['divisors', 'factor pairs', 'integer factors'],
    assumptions: 'Includes 1 and the number itself.',
    inputs: [
      { id: 'n', label: 'Positive Integer', type: 'number', default: 144, min: 1, max: 1e9, step: 1 }
    ],
    compute(v) {
      const n = Math.floor(num(v.n));
      if (n < 1) return errResult('Enter a positive integer.');
      const divs = getDivisors(n);
      return okResult(
        { label: `Total Factors of ${n}`, value: `${divs.length} factors`, raw: divs.length },
        [
          { label: 'All Divisors', value: divs.slice(0, 30).join(', ') + (divs.length > 30 ? '…' : ''), raw: divs.length },
          { label: 'Sum of Divisors', value: String(divs.reduce((a, b) => a + b, 0)), raw: divs.reduce((a, b) => a + b, 0) }
        ],
        []
      );
    }
  },
  {
    slug: 'common-factor-calculator',
    name: 'Common Factor Calculator',
    category: 'math',
    shortDesc: 'Find every positive factor shared by two or more integers.',
    keywords: ['shared divisors', 'common divisors', 'gcf'],
    assumptions: 'Common factors are all divisors of the group’s Greatest Common Factor.',
    inputs: [
      { id: 'numbers', label: 'Integers (comma separated)', type: 'text', default: '24, 36, 60' }
    ],
    compute(v) {
      const nums = parseNumberList(v.numbers).map(n => Math.abs(Math.round(n))).filter(n => n > 0);
      if (!nums.length) return errResult('Enter positive integers.');
      const g = nums.reduce((acc, x) => gcd(acc, x));
      const cf = getDivisors(g);
      return okResult(
        { label: 'Common Factors', value: cf.join(', '), raw: cf.length, unit: `${cf.length} shared` },
        [
          { label: 'Greatest Common Factor', value: String(g), raw: g }
        ],
        []
      );
    }
  },
  {
    slug: 'matrix-calculator',
    name: 'Matrix Calculator',
    category: 'math',
    shortDesc: 'Add, subtract, multiply, transpose, or compute determinant of matrices (up to 4×4).',
    keywords: ['linear algebra', 'determinant', 'transpose', 'matrix multiply'],
    assumptions: 'Separate row entries by spaces/commas and rows by semicolons or newlines.',
    inputs: [
      { id: 'op', label: 'Operation', type: 'select', default: 'mul', options: [
        { value: 'add', label: 'A + B' },
        { value: 'sub', label: 'A − B' },
        { value: 'mul', label: 'A × B' },
        { value: 'det', label: 'Determinant det(A)' },
        { value: 'trans', label: 'Transpose Aᵀ' }
      ]},
      { id: 'matA', label: 'Matrix A', type: 'textarea', default: '1, 2\n3, 4' },
      { id: 'matB', label: 'Matrix B', type: 'textarea', default: '5, 6\n7, 8' }
    ],
    compute(v) {
      const A = parseMatrix(v.matA);
      if (!A) return errResult('Matrix A format is invalid.');
      const rows = A.length, cols = A[0].length;
      if (v.op === 'trans') {
        const T = Array.from({ length: cols }, (_, c) => Array.from({ length: rows }, (_, r) => A[r][c]));
        return okResult({ label: 'Transpose Aᵀ', value: `${cols}×${rows}`, raw: cols * rows }, [], [formatMatrix(T)], null, { title: 'Transpose Matrix', columns: T[0].map((_, i) => `C${i + 1}`), rows: T.map(r => r.map(x => fmtNum(x, 3))) });
      }
      if (v.op === 'det') {
        if (rows !== cols) return errResult('Determinant requires a square matrix.');
        const det = m => {
          const n = m.length;
          if (n === 1) return m[0][0];
          if (n === 2) return m[0][0] * m[1][1] - m[0][1] * m[1][0];
          let d = 0;
          for (let c = 0; c < n; c++) {
            const sub = m.slice(1).map(r => r.filter((_, j) => j !== c));
            d += (c % 2 === 0 ? 1 : -1) * m[0][c] * det(sub);
          }
          return d;
        };
        const d = det(A);
        return okResult({ label: 'Determinant det(A)', value: fmtNum(d, 4), raw: d }, [
          { label: 'Invertible?', value: Math.abs(d) > 1e-10 ? 'Yes' : 'No (Singular)', raw: Math.abs(d) > 1e-10 ? 1 : 0 }
        ], []);
      }
      const B = parseMatrix(v.matB);
      if (!B) return errResult('Matrix B format is invalid.');
      if (v.op === 'add' || v.op === 'sub') {
        if (rows !== B.length || cols !== B[0].length) return errResult('Matrices must have identical dimensions for + / −.');
        const sign = v.op === 'add' ? 1 : -1;
        const C = A.map((r, i) => r.map((x, j) => x + sign * B[i][j]));
        return okResult({ label: `Matrix Result (${rows}×${cols})`, value: fmtNum(C[0][0], 3), raw: C[0][0], unit: 'top-left entry' }, [], [formatMatrix(C)], null, { title: v.op === 'add' ? 'A + B' : 'A − B', columns: C[0].map((_, i) => `C${i + 1}`), rows: C.map(r => r.map(x => fmtNum(x, 3))) });
      }
      if (cols !== B.length) return errResult('Columns of A must equal rows of B for multiplication.');
      const C = Array.from({ length: rows }, (_, i) =>
        Array.from({ length: B[0].length }, (_, j) =>
          A[i].reduce((sum, x, k) => sum + x * B[k][j], 0)
        )
      );
      return okResult({ label: `Product A × B (${rows}×${B[0].length})`, value: fmtNum(C[0][0], 3), raw: C[0][0], unit: 'C[0,0]' }, [], [formatMatrix(C)], null, { title: 'A × B Result', columns: C[0].map((_, i) => `C${i + 1}`), rows: C.map(r => r.map(x => fmtNum(x, 3))) });
    }
  }
];


/* ===== src/tools/utilities-a.js ===== */
// Other Utilities — Part A (27 of 54 calculators)
const TOOLS_UTILITIES_A = [
  {
    slug: 'age-calculator',
    name: 'Age Calculator',
    category: 'utilities',
    shortDesc: 'Calculate exact chronological age in years, months, days, weeks, and countdown to next birthday.',
    keywords: ['birthday', 'chronological age', 'how old'],
    assumptions: 'Computed in UTC to prevent DST off-by-one discrepancies.',
    inputs: [
      { id: 'birthDate', label: 'Date of Birth', type: 'date', default: '1995-05-15' },
      { id: 'asOfDate', label: 'Age As Of', type: 'date', default: '2026-12-25' }
    ],
    compute(v) {
      const dob = parseISODate(v.birthDate, '1995-05-15');
      const now = parseISODate(v.asOfDate, '2026-12-25');
      if (dob > now) return errResult('Date of birth must not be after the reference date.');
      const ymd = dateYMD(dob, now);
      let nextBday = new Date(Date.UTC(now.getUTCFullYear(), dob.getUTCMonth(), dob.getUTCDate()));
      if (nextBday <= now) nextBday = new Date(Date.UTC(now.getUTCFullYear() + 1, dob.getUTCMonth(), dob.getUTCDate()));
      const daysToNext = diffDaysUTC(now, nextBday);
      return okResult(
        { label: 'Exact Age', value: `${ymd.years} yrs, ${ymd.months} mo, ${ymd.days} d`, raw: ymd.years },
        [
          { label: 'Total Days Lived', value: fmtInt(ymd.totalDays), raw: ymd.totalDays },
          { label: 'Total Weeks', value: fmtInt(Math.floor(ymd.totalDays / 7)), raw: Math.floor(ymd.totalDays / 7) },
          { label: 'Total Months', value: fmtInt(ymd.years * 12 + ymd.months), raw: ymd.years * 12 + ymd.months },
          { label: 'Days Until Next Birthday', value: String(daysToNext), raw: daysToNext },
          { label: 'Birth Day of Week', value: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dob.getUTCDay()], raw: dob.getUTCDay() }
        ],
        []
      );
    }
  },
  {
    slug: 'time-calculator',
    name: 'Time Calculator',
    category: 'utilities',
    shortDesc: 'Add or subtract two durations formatted in days, hours, minutes, and seconds.',
    keywords: ['add time', 'subtract hours', 'duration math'],
    assumptions: 'Results wrap cleanly into days, hours, minutes, and seconds.',
    inputs: [
      { id: 'h1', label: 'Hours 1', type: 'number', default: 5, min: 0, step: 1 },
      { id: 'm1', label: 'Minutes 1', type: 'number', default: 45, min: 0, step: 1 },
      { id: 's1', label: 'Seconds 1', type: 'number', default: 30, min: 0, step: 1 },
      { id: 'op', label: 'Operation', type: 'select', default: 'add', options: [
        { value: 'add', label: 'Add (+)' }, { value: 'sub', label: 'Subtract (−)' }
      ]},
      { id: 'h2', label: 'Hours 2', type: 'number', default: 3, min: 0, step: 1 },
      { id: 'm2', label: 'Minutes 2', type: 'number', default: 50, min: 0, step: 1 },
      { id: 's2', label: 'Seconds 2', type: 'number', default: 45, min: 0, step: 1 }
    ],
    compute(v) {
      const t1 = num(v.h1) * 3600 + num(v.m1) * 60 + num(v.s1);
      const t2 = num(v.h2) * 3600 + num(v.m2) * 60 + num(v.s2);
      const diff = v.op === 'add' ? t1 + t2 : t1 - t2;
      const sign = diff < 0 ? '−' : '';
      const abs = Math.abs(diff);
      const d = Math.floor(abs / 86400), h = Math.floor((abs % 86400) / 3600), m = Math.floor((abs % 3600) / 60), s = Math.round(abs % 60);
      return okResult(
        { label: 'Resulting Time', value: `${sign}${d > 0 ? d + 'd ' : ''}${h}h ${m}m ${s}s`, raw: diff / 3600, unit: `${fmtNum(diff / 3600, 2)} hrs` },
        [
          { label: 'Total Minutes', value: fmtNum(diff / 60, 2), raw: diff / 60 },
          { label: 'Total Seconds', value: fmtInt(diff), raw: diff }
        ],
        []
      );
    }
  },
  {
    slug: 'time-zone-calculator',
    name: 'Time Zone Calculator',
    category: 'utilities',
    shortDesc: 'Convert a local time from one UTC offset time zone to another instantly.',
    keywords: ['utc converter', 'world clock', 'gmt offset'],
    assumptions: 'Select standard or DST UTC offset directly (e.g., EST = −5, EDT = −4, CET = +1).',
    inputs: [
      { id: 'time', label: 'Source Time (24h HH:MM)', type: 'time', default: '14:30' },
      { id: 'fromTz', label: 'From UTC Offset (hrs)', type: 'number', default: -5, min: -12, max: 14, step: 0.5 },
      { id: 'toTz', label: 'To UTC Offset (hrs)', type: 'number', default: 1, min: -12, max: 14, step: 0.5 }
    ],
    compute(v) {
      const [hh, mm] = String(v.time || '12:00').split(':').map(Number);
      const srcMin = (hh || 0) * 60 + (mm || 0);
      const diffHrs = num(v.toTz) - num(v.fromTz);
      let dstMin = srcMin + diffHrs * 60;
      let dayShift = 0;
      while (dstMin >= 1440) { dstMin -= 1440; dayShift++; }
      while (dstMin < 0) { dstMin += 1440; dayShift--; }
      const dh = Math.floor(dstMin / 60), dm = Math.round(dstMin % 60);
      const dayLabel = dayShift === 0 ? 'Same day' : dayShift > 0 ? `+${dayShift} day` : `${dayShift} day`;
      return okResult(
        { label: `Converted Time (${dayLabel})`, value: `${String(dh).padStart(2, '0')}:${String(dm).padStart(2, '0')}`, raw: dh + dm / 60 },
        [
          { label: 'Time Difference', value: `${diffHrs >= 0 ? '+' : ''}${fmtNum(diffHrs, 1)} hours`, raw: diffHrs },
          { label: 'Day Offset', value: dayLabel, raw: dayShift }
        ],
        []
      );
    }
  },
  {
    slug: 'day-counter',
    name: 'Day Counter',
    category: 'utilities',
    shortDesc: 'Count total calendar days, weeks, and weekdays (Mon–Fri) between two dates.',
    keywords: ['days between dates', 'business days', 'weekdays'],
    assumptions: 'Optional inclusive end date adds 1 day.',
    inputs: [
      { id: 'start', label: 'Start Date', type: 'date', default: '2026-01-01' },
      { id: 'end', label: 'End Date', type: 'date', default: '2026-12-31' },
      { id: 'inclusive', label: 'Include End Date?', type: 'checkbox', default: false }
    ],
    compute(v) {
      let a = parseISODate(v.start, '2026-01-01'), b = parseISODate(v.end, '2026-12-31');
      if (a > b) [a, b] = [b, a];
      const totalDays = diffDaysUTC(a, b) + (v.inclusive ? 1 : 0);
      let weekdays = 0, weekends = 0;
      const limit = Math.min(totalDays, 40000);
      for (let i = 0; i < limit; i++) {
        const dow = addDaysUTC(a, i).getUTCDay();
        if (dow === 0 || dow === 6) weekends++; else weekdays++;
      }
      return okResult(
        { label: 'Total Days', value: `${fmtInt(totalDays)} days`, raw: totalDays },
        [
          { label: 'Weekdays (Mon–Fri)', value: fmtInt(weekdays), raw: weekdays },
          { label: 'Weekend Days', value: fmtInt(weekends), raw: weekends },
          { label: 'Full Weeks + Days', value: `${Math.floor(totalDays / 7)}w ${totalDays % 7}d`, raw: Math.floor(totalDays / 7) }
        ],
        []
      );
    }
  },
  {
    slug: 'date-calculator',
    name: 'Date Calculator',
    category: 'utilities',
    shortDesc: 'Add or subtract days, weeks, months, or years from any starting calendar date.',
    keywords: ['add days', 'future date', 'deadline'],
    assumptions: 'Month additions preserve the day of month where valid.',
    inputs: [
      { id: 'start', label: 'Start Date', type: 'date', default: '2026-12-25' },
      { id: 'op', label: 'Direction', type: 'select', default: 'add', options: [
        { value: 'add', label: 'Add (+)' }, { value: 'sub', label: 'Subtract (−)' }
      ]},
      { id: 'amount', label: 'Amount', type: 'number', default: 90, min: 0, step: 1 },
      { id: 'unit', label: 'Unit', type: 'select', default: 'days', options: [
        { value: 'days', label: 'Days' }, { value: 'weeks', label: 'Weeks' },
        { value: 'months', label: 'Months' }, { value: 'years', label: 'Years' }
      ]}
    ],
    compute(v) {
      const d = parseISODate(v.start, '2026-12-25');
      const amt = Math.round(num(v.amount)) * (v.op === 'sub' ? -1 : 1);
      let res = new Date(d.getTime());
      if (v.unit === 'days') res = addDaysUTC(d, amt);
      else if (v.unit === 'weeks') res = addDaysUTC(d, amt * 7);
      else if (v.unit === 'months') res.setUTCMonth(res.getUTCMonth() + amt);
      else res.setUTCFullYear(res.getUTCFullYear() + amt);
      const daysDiff = Math.abs(diffDaysUTC(d, res));
      return okResult(
        { label: 'Resulting Date', value: formatReadableDate(res), raw: daysDiff, unit: `${formatISODate(res)}` },
        [
          { label: 'Day Difference', value: `${fmtInt(daysDiff)} days`, raw: daysDiff },
          { label: 'ISO Format', value: formatISODate(res), raw: res.getUTCFullYear() }
        ],
        []
      );
    }
  },
  {
    slug: 'hours-calculator',
    name: 'Hours Calculator',
    category: 'utilities',
    shortDesc: 'Compute total working hours between a start and end time minus an unpaid break.',
    keywords: ['shift hours', 'work hours', 'break deduction'],
    assumptions: 'If end time is earlier than start time, assumes an overnight shift crossing midnight.',
    inputs: [
      { id: 'startTime', label: 'Start Time', type: 'time', default: '09:00' },
      { id: 'endTime', label: 'End Time', type: 'time', default: '17:30' },
      { id: 'breakMin', label: 'Unpaid Break (min)', type: 'number', default: 30, min: 0, max: 480, step: 5 }
    ],
    compute(v) {
      const parseT = s => { const [h, m] = String(s || '00:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
      let diff = parseT(v.endTime) - parseT(v.startTime);
      if (diff < 0) diff += 1440;
      const netMin = Math.max(0, diff - num(v.breakMin));
      const h = Math.floor(netMin / 60), m = Math.round(netMin % 60);
      return okResult(
        { label: 'Total Paid Hours', value: `${h}h ${m}m`, raw: netMin / 60, unit: `${fmtNum(netMin / 60, 2)} hrs` },
        [
          { label: 'Decimal Hours', value: fmtNum(netMin / 60, 2), raw: netMin / 60 },
          { label: 'Total Minutes', value: fmtInt(netMin), raw: netMin },
          { label: 'Gross Span', value: fmtNum(diff / 60, 2) + ' hrs', raw: diff / 60 }
        ],
        []
      );
    }
  },
  {
    slug: 'time-card-calculator',
    name: 'Time Card Calculator',
    category: 'utilities',
    shortDesc: 'Sum a weekly timesheet and calculate regular pay plus overtime (1.5× over 40 hrs).',
    keywords: ['timesheet', 'payroll', 'overtime', 'hourly pay'],
    assumptions: 'Enter daily hours worked separated by commas (Mon–Sun). Overtime kicks in above 40 hrs/wk.',
    inputs: [
      { id: 'dailyHours', label: 'Daily Hours (comma separated)', type: 'text', default: '8.5, 9, 8, 8.5, 9, 0, 0' },
      { id: 'hourlyRate', label: 'Hourly Wage ($)', type: 'number', default: 28, min: 0, step: 0.5, unit: '$/hr' },
      { id: 'otThreshold', label: 'Overtime Threshold (hrs)', type: 'number', default: 40, min: 1, max: 80, step: 1 }
    ],
    compute(v) {
      const hrs = parseNumberList(v.dailyHours);
      const total = hrs.reduce((a, b) => a + Math.max(0, b), 0);
      const thresh = Math.max(1, num(v.otThreshold));
      const reg = Math.min(total, thresh), ot = Math.max(0, total - thresh);
      const rate = num(v.hourlyRate);
      const regPay = reg * rate, otPay = ot * rate * 1.5;
      return okResult(
        { label: 'Total Gross Pay', value: fmtMoney(regPay + otPay), raw: regPay + otPay },
        [
          { label: 'Total Hours', value: `${fmtNum(total, 2)} hrs`, raw: total },
          { label: 'Regular Hours / Pay', value: `${fmtNum(reg, 2)}h (${fmtMoney(regPay)})`, raw: regPay },
          { label: 'Overtime Hours / Pay (1.5×)', value: `${fmtNum(ot, 2)}h (${fmtMoney(otPay)})`, raw: otPay }
        ],
        []
      );
    }
  },
  {
    slug: 'time-duration-calculator',
    name: 'Time Duration Calculator',
    category: 'utilities',
    shortDesc: 'Measure exact elapsed time between two timestamps in days, hours, minutes, and seconds.',
    keywords: ['elapsed time', 'stopwatch', 'between times'],
    assumptions: 'Computes absolute difference between start and end date-times.',
    inputs: [
      { id: 'startDate', label: 'Start Date', type: 'date', default: '2026-12-20' },
      { id: 'startTime', label: 'Start Time', type: 'time', default: '08:15' },
      { id: 'endDate', label: 'End Date', type: 'date', default: '2026-12-25' },
      { id: 'endTime', label: 'End Time', type: 'time', default: '16:45' }
    ],
    compute(v) {
      const toMs = (ds, ts) => {
        const d = parseISODate(ds, '2026-12-25');
        const [h, m] = String(ts || '00:00').split(':').map(Number);
        return d.getTime() + ((h || 0) * 60 + (m || 0)) * 60000;
      };
      const sec = Math.abs(toMs(v.endDate, v.endTime) - toMs(v.startDate, v.startTime)) / 1000;
      const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
      return okResult(
        { label: 'Elapsed Duration', value: `${d}d ${h}h ${m}m`, raw: sec / 3600, unit: `${fmtNum(sec / 3600, 2)} hrs` },
        [
          { label: 'Total Hours', value: fmtNum(sec / 3600, 2), raw: sec / 3600 },
          { label: 'Total Minutes', value: fmtInt(sec / 60), raw: sec / 60 },
          { label: 'Total Seconds', value: fmtInt(sec), raw: sec }
        ],
        []
      );
    }
  },
  {
    slug: 'day-of-the-week-calculator',
    name: 'Day of the Week Calculator',
    category: 'utilities',
    shortDesc: 'Discover what weekday any historical or future calendar date falls on, plus day-of-year and leap-year status.',
    keywords: ['weekday finder', 'calendar', 'leap year'],
    assumptions: 'Uses proleptic Gregorian calendar.',
    inputs: [
      { id: 'date', label: 'Calendar Date', type: 'date', default: '2026-12-25' }
    ],
    compute(v) {
      const d = parseISODate(v.date, '2026-12-25');
      const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const dow = d.getUTCDay();
      const startYr = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
      const doy = diffDaysUTC(startYr, d) + 1;
      const yr = d.getUTCFullYear();
      const leap = (yr % 4 === 0 && yr % 100 !== 0) || yr % 400 === 0;
      const weekNum = Math.ceil(doy / 7);
      return okResult(
        { label: 'Day of the Week', value: days[dow], raw: doy, unit: `Day #${doy} of ${yr}` },
        [
          { label: 'Week of Year', value: `Week ${weekNum}`, raw: weekNum },
          { label: 'Leap Year?', value: leap ? 'Yes (366 days)' : 'No (365 days)', raw: leap ? 1 : 0 },
          { label: 'Days Remaining in Year', value: String((leap ? 366 : 365) - doy), raw: (leap ? 366 : 365) - doy }
        ],
        []
      );
    }
  },
  {
    slug: 'sleep-calculator',
    name: 'Sleep Calculator',
    category: 'utilities',
    shortDesc: 'Find optimal bedtimes or wake-up times aligned with 90-minute REM sleep cycles.',
    keywords: ['sleep cycles', 'bedtime', 'wake up time', 'rem'],
    assumptions: 'Each sleep cycle averages 90 minutes, plus 15 minutes average time to fall asleep.',
    inputs: [
      { id: 'mode', label: 'Calculate', type: 'select', default: 'wake', options: [
        { value: 'wake', label: 'Bedtimes for a Wake-Up Time' },
        { value: 'bed', label: 'Wake Times for a Bedtime' }
      ]},
      { id: 'time', label: 'Target Time', type: 'time', default: '07:00' },
      { id: 'fallAsleep', label: 'Time to Fall Asleep (min)', type: 'number', default: 15, min: 0, max: 60, step: 5 }
    ],
    compute(v) {
      const [hh, mm] = String(v.time || '07:00').split(':').map(Number);
      const base = (hh || 0) * 60 + (mm || 0);
      const latency = num(v.fallAsleep);
      const fmtT = m => {
        const t = ((Math.round(m) % 1440) + 1440) % 1440;
        return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      };
      const cycles = [6, 5, 4, 3].map(c => {
        const offset = c * 90 + latency;
        const tm = v.mode === 'wake' ? base - offset : base + offset;
        return { c, hrs: c * 1.5, time: fmtT(tm) };
      });
      return okResult(
        { label: `Ideal (5 Cycles / 7.5 hrs)`, value: cycles[1].time, raw: 7.5 },
        cycles.map(x => ({ label: `${x.c} Cycles (${x.hrs} hrs)`, value: x.time, raw: x.hrs })),
        ['Adults generally feel most refreshed waking between cycles (5–6 cycles = 7.5–9 hrs).']
      );
    }
  },
  {
    slug: 'gpa-calculator',
    name: 'GPA Calculator',
    category: 'utilities',
    shortDesc: 'Calculate weighted semester Grade Point Average (GPA) on a standard 4.0 scale.',
    keywords: ['college gpa', 'grade point average', 'credits'],
    assumptions: 'Enter one course per line as: Credits, GradePoints (e.g., 4, 4.0 for A; 3.7 for A−; 3.3 for B+; 3.0 for B).',
    inputs: [
      { id: 'courses', label: 'Courses (Credits, Points per line)', type: 'textarea', default: '4, 4.0\n3, 3.7\n3, 3.3\n4, 3.0\n2, 4.0' }
    ],
    compute(v) {
      const lines = String(v.courses || '').split(/\n+/).map(l => l.trim()).filter(Boolean);
      let totCred = 0, totPts = 0;
      for (const line of lines) {
        const [c, g] = line.split(/[,\s]+/).map(Number);
        if (Number.isFinite(c) && Number.isFinite(g) && c > 0) {
          totCred += c;
          totPts += c * clamp(g, 0, 5);
        }
      }
      if (totCred <= 0) return errResult('Enter at least one valid course (Credits, GradePoints).');
      const gpa = totPts / totCred;
      return okResult(
        { label: 'Semester GPA', value: gpa.toFixed(2), raw: gpa, unit: '/ 4.00' },
        [
          { label: 'Total Credits', value: fmtNum(totCred, 1), raw: totCred },
          { label: 'Total Quality Points', value: fmtNum(totPts, 2), raw: totPts },
          { label: 'Courses Counted', value: String(lines.length), raw: lines.length }
        ],
        []
      );
    }
  },
  {
    slug: 'grade-calculator',
    name: 'Grade Calculator',
    category: 'utilities',
    shortDesc: 'Calculate your weighted class grade and the exact score needed on the final exam.',
    keywords: ['final exam grade', 'weighted grade', 'letter grade'],
    assumptions: 'Solves required final exam score to reach your desired course percentage.',
    inputs: [
      { id: 'currentGrade', label: 'Current Class Grade (%)', type: 'number', default: 86, min: 0, max: 120, step: 0.5, unit: '%' },
      { id: 'finalWeight', label: 'Final Exam Weight (%)', type: 'number', default: 25, min: 1, max: 100, step: 1, unit: '%' },
      { id: 'targetGrade', label: 'Desired Course Grade (%)', type: 'number', default: 90, min: 0, max: 100, step: 0.5, unit: '%' }
    ],
    compute(v) {
      const cur = num(v.currentGrade), w = clamp(num(v.finalWeight), 1, 100) / 100, tgt = num(v.targetGrade);
      const needed = (tgt - cur * (1 - w)) / w;
      const letter = g => g >= 93 ? 'A' : g >= 90 ? 'A−' : g >= 87 ? 'B+' : g >= 83 ? 'B' : g >= 80 ? 'B−' : g >= 77 ? 'C+' : g >= 73 ? 'C' : g >= 70 ? 'C−' : g >= 60 ? 'D' : 'F';
      return okResult(
        { label: 'Score Needed on Final', value: fmtPct(needed, 1), raw: needed },
        [
          { label: 'Current Letter Grade', value: letter(cur), raw: cur },
          { label: 'Target Letter Grade', value: letter(tgt), raw: tgt },
          { label: 'Achievable?', value: needed <= 100 ? 'Yes' : 'Needs extra credit', raw: needed <= 100 ? 1 : 0 }
        ],
        []
      );
    }
  },
  {
    slug: 'square-footage-calculator',
    name: 'Square Footage Calculator',
    category: 'utilities',
    shortDesc: 'Compute area in square feet and square meters plus estimated flooring or paint cost.',
    keywords: ['sq ft', 'area cost', 'room size'],
    assumptions: 'Optional waste factor adds spare material coverage.',
    inputs: [
      { id: 'length', label: 'Length (ft)', type: 'number', default: 16, min: 0, step: 0.5, unit: 'ft' },
      { id: 'width', label: 'Width (ft)', type: 'number', default: 12, min: 0, step: 0.5, unit: 'ft' },
      { id: 'wastePct', label: 'Waste Buffer (%)', type: 'number', default: 10, min: 0, max: 50, step: 1, unit: '%' },
      { id: 'costPerSqFt', label: 'Cost per sq ft ($)', type: 'number', default: 4.5, min: 0, step: 0.25, unit: '$' }
    ],
    compute(v) {
      const base = num(v.length) * num(v.width);
      const total = base * (1 + num(v.wastePct) / 100);
      const cost = total * num(v.costPerSqFt);
      return okResult(
        { label: 'Total Square Footage (incl. Waste)', value: `${fmtNum(total, 1)} sq ft`, raw: total },
        [
          { label: 'Net Room Area', value: `${fmtNum(base, 1)} sq ft`, raw: base },
          { label: 'In Square Meters', value: `${fmtNum(total * 0.092903, 2)} m²`, raw: total * 0.092903 },
          { label: 'Estimated Material Cost', value: fmtMoney(cost), raw: cost }
        ],
        []
      );
    }
  },
  {
    slug: 'stair-calculator',
    name: 'Stair Calculator',
    category: 'utilities',
    shortDesc: 'Calculate number of stair risers, riser height, tread depth, total run, and stringer length.',
    keywords: ['carpentry', 'riser', 'tread', 'stringer'],
    assumptions: 'Follows IRC guidelines: target riser height ~7.25 in (max 7.75 in), tread depth ≥ 10 in.',
    inputs: [
      { id: 'totalRise', label: 'Total Rise (in)', type: 'number', default: 108, min: 10, step: 1, unit: 'in' },
      { id: 'targetRiser', label: 'Target Riser Height (in)', type: 'number', default: 7.25, min: 5, max: 9, step: 0.25, unit: 'in' },
      { id: 'treadDepth', label: 'Tread Depth (in)', type: 'number', default: 10.5, min: 8, max: 14, step: 0.25, unit: 'in' }
    ],
    compute(v) {
      const rise = num(v.totalRise), target = Math.max(4, num(v.targetRiser)), tread = num(v.treadDepth);
      const risers = Math.max(1, Math.round(rise / target));
      const actualRiser = rise / risers;
      const treads = Math.max(1, risers - 1);
      const totalRun = treads * tread;
      const stringer = Math.hypot(rise, totalRun);
      const angle = (Math.atan2(rise, totalRun) * 180) / Math.PI;
      return okResult(
        { label: 'Number of Risers', value: `${risers} risers`, raw: risers, unit: `${fmtNum(actualRiser, 2)}" each` },
        [
          { label: 'Treads Needed', value: String(treads), raw: treads },
          { label: 'Total Run', value: `${fmtNum(totalRun, 1)} in (${fmtNum(totalRun / 12, 2)} ft)`, raw: totalRun },
          { label: 'Stringer Diagonal', value: `${fmtNum(stringer, 1)} in`, raw: stringer },
          { label: 'Stair Angle', value: `${fmtNum(angle, 1)}°`, raw: angle }
        ],
        [actualRiser <= 7.75 ? 'Riser height meets standard IRC max (7.75 in).' : 'Warning: Riser height exceeds typical 7.75 in code max.']
      );
    }
  },
  {
    slug: 'tile-calculator',
    name: 'Tile Calculator',
    category: 'utilities',
    shortDesc: 'Calculate how many tiles and boxes you need for a floor or wall including waste allowance.',
    keywords: ['flooring tile', 'boxes needed', 'grout'],
    assumptions: 'Rounds up to whole tiles and whole boxes.',
    inputs: [
      { id: 'areaLen', label: 'Room Length (ft)', type: 'number', default: 12, min: 0.5, step: 0.5, unit: 'ft' },
      { id: 'areaWid', label: 'Room Width (ft)', type: 'number', default: 10, min: 0.5, step: 0.5, unit: 'ft' },
      { id: 'tileLenIn', label: 'Tile Length (in)', type: 'number', default: 12, min: 1, step: 1, unit: 'in' },
      { id: 'tileWidIn', label: 'Tile Width (in)', type: 'number', default: 12, min: 1, step: 1, unit: 'in' },
      { id: 'wastePct', label: 'Waste Factor (%)', type: 'number', default: 10, min: 0, max: 40, step: 1, unit: '%' },
      { id: 'perBox', label: 'Tiles per Box', type: 'number', default: 10, min: 1, step: 1 }
    ],
    compute(v) {
      const roomSqFt = num(v.areaLen) * num(v.areaWid);
      const tileSqFt = (num(v.tileLenIn) * num(v.tileWidIn)) / 144;
      if (tileSqFt <= 0) return errResult('Tile dimensions must be positive.');
      const totalArea = roomSqFt * (1 + num(v.wastePct) / 100);
      const tiles = Math.ceil(totalArea / tileSqFt);
      const boxes = Math.ceil(tiles / Math.max(1, num(v.perBox)));
      return okResult(
        { label: 'Tiles Needed', value: `${fmtInt(tiles)} tiles`, raw: tiles, unit: `${boxes} boxes` },
        [
          { label: 'Boxes to Buy', value: String(boxes), raw: boxes },
          { label: 'Total Coverage (incl. Waste)', value: `${fmtNum(totalArea, 1)} sq ft`, raw: totalArea },
          { label: 'Room Net Area', value: `${fmtNum(roomSqFt, 1)} sq ft`, raw: roomSqFt }
        ],
        []
      );
    }
  },
  {
    slug: 'gravel-calculator',
    name: 'Gravel Calculator',
    category: 'utilities',
    shortDesc: 'Estimate cubic yards, tons, and bags of gravel needed for driveways, paths, or landscaping.',
    keywords: ['landscape stone', 'cubic yards', 'driveway gravel'],
    assumptions: 'Standard crushed gravel density ≈ 1.4 tons per cubic yard (≈105 lb/ft³).',
    inputs: [
      { id: 'lengthFt', label: 'Length (ft)', type: 'number', default: 25, min: 0.5, step: 1, unit: 'ft' },
      { id: 'widthFt', label: 'Width (ft)', type: 'number', default: 10, min: 0.5, step: 1, unit: 'ft' },
      { id: 'depthIn', label: 'Depth (in)', type: 'number', default: 4, min: 0.5, step: 0.5, unit: 'in' },
      { id: 'costPerTon', label: 'Price per Ton ($)', type: 'number', default: 55, min: 0, step: 5, unit: '$' }
    ],
    compute(v) {
      const cuFt = num(v.lengthFt) * num(v.widthFt) * (num(v.depthIn) / 12);
      const cuYd = cuFt / 27;
      const tons = cuYd * 1.4;
      const cost = tons * num(v.costPerTon);
      return okResult(
        { label: 'Gravel Needed', value: `${fmtNum(tons, 2)} tons`, raw: tons, unit: `${fmtNum(cuYd, 2)} yd³` },
        [
          { label: 'Cubic Yards', value: `${fmtNum(cuYd, 2)} yd³`, raw: cuYd },
          { label: 'Cubic Feet', value: `${fmtNum(cuFt, 1)} ft³`, raw: cuFt },
          { label: 'Estimated Cost', value: fmtMoney(cost), raw: cost }
        ],
        []
      );
    }
  },
  {
    slug: 'concrete-calculator',
    name: 'Concrete Calculator',
    category: 'utilities',
    shortDesc: 'Estimate cubic yards and 60 lb / 80 lb premix concrete bags for slabs or footings.',
    keywords: ['cement', 'slab', '80lb bags', 'cubic yards'],
    assumptions: '80 lb bag yields ≈0.60 ft³; 60 lb bag yields ≈0.45 ft³. Adds optional waste buffer.',
    inputs: [
      { id: 'lengthFt', label: 'Length (ft)', type: 'number', default: 20, min: 0.5, step: 1, unit: 'ft' },
      { id: 'widthFt', label: 'Width (ft)', type: 'number', default: 10, min: 0.5, step: 1, unit: 'ft' },
      { id: 'depthIn', label: 'Thickness (in)', type: 'number', default: 4, min: 1, step: 0.5, unit: 'in' },
      { id: 'wastePct', label: 'Waste Buffer (%)', type: 'number', default: 10, min: 0, max: 30, step: 1, unit: '%' }
    ],
    compute(v) {
      const cuFt = num(v.lengthFt) * num(v.widthFt) * (num(v.depthIn) / 12) * (1 + num(v.wastePct) / 100);
      const cuYd = cuFt / 27;
      const bags80 = Math.ceil(cuFt / 0.6);
      const bags60 = Math.ceil(cuFt / 0.45);
      return okResult(
        { label: 'Concrete Required', value: `${fmtNum(cuYd, 2)} yd³`, raw: cuYd, unit: `${fmtNum(cuFt, 1)} ft³` },
        [
          { label: '80 lb Bags Needed', value: String(bags80), raw: bags80 },
          { label: '60 lb Bags Needed', value: String(bags60), raw: bags60 },
          { label: 'Total Weight (approx.)', value: `${fmtInt(cuYd * 4050)} lb`, raw: cuYd * 4050 }
        ],
        []
      );
    }
  },
  {
    slug: 'roofing-calculator',
    name: 'Roofing Calculator',
    category: 'utilities',
    shortDesc: 'Calculate true sloped roof area, roofing squares, and shingle bundles from footprint and pitch.',
    keywords: ['shingles', 'roof pitch', 'roofing square'],
    assumptions: '1 roofing square = 100 sq ft ≈ 3 standard bundles of asphalt shingles.',
    inputs: [
      { id: 'lengthFt', label: 'Footprint Length (ft)', type: 'number', default: 45, min: 1, step: 1, unit: 'ft' },
      { id: 'widthFt', label: 'Footprint Width (ft)', type: 'number', default: 30, min: 1, step: 1, unit: 'ft' },
      { id: 'pitch', label: 'Roof Pitch (rise per 12 in)', type: 'number', default: 6, min: 0, max: 24, step: 1 },
      { id: 'wastePct', label: 'Waste Allowance (%)', type: 'number', default: 10, min: 0, max: 30, step: 1, unit: '%' }
    ],
    compute(v) {
      const footprint = num(v.lengthFt) * num(v.widthFt);
      const factor = Math.sqrt(1 + Math.pow(num(v.pitch) / 12, 2));
      const roofArea = footprint * factor * (1 + num(v.wastePct) / 100);
      const squares = roofArea / 100;
      const bundles = Math.ceil(squares * 3);
      return okResult(
        { label: 'Total Roof Area', value: `${fmtInt(roofArea)} sq ft`, raw: roofArea, unit: `${fmtNum(squares, 1)} squares` },
        [
          { label: 'Pitch Multiplier', value: fmtNum(factor, 3), raw: factor },
          { label: 'Roofing Squares (100 ft²)', value: fmtNum(squares, 2), raw: squares },
          { label: 'Shingle Bundles (3/sq)', value: String(bundles), raw: bundles }
        ],
        []
      );
    }
  },
  {
    slug: 'mulch-calculator',
    name: 'Mulch Calculator',
    category: 'utilities',
    shortDesc: 'Compute cubic yards and 2 cu ft / 3 cu ft bags of garden mulch required.',
    keywords: ['garden', 'landscaping', 'soil coverage'],
    assumptions: 'Standard garden beds typically use a 2–3 inch layer of mulch.',
    inputs: [
      { id: 'areaSqFt', label: 'Bed Area (sq ft)', type: 'number', default: 400, min: 1, step: 10, unit: 'sq ft' },
      { id: 'depthIn', label: 'Depth (in)', type: 'number', default: 3, min: 0.5, step: 0.5, unit: 'in' }
    ],
    compute(v) {
      const cuFt = num(v.areaSqFt) * (num(v.depthIn) / 12);
      const cuYd = cuFt / 27;
      return okResult(
        { label: 'Mulch Needed', value: `${fmtNum(cuYd, 2)} yd³`, raw: cuYd },
        [
          { label: '2 cu ft Bags', value: String(Math.ceil(cuFt / 2)), raw: Math.ceil(cuFt / 2) },
          { label: '3 cu ft Bags', value: String(Math.ceil(cuFt / 3)), raw: Math.ceil(cuFt / 3) },
          { label: 'Cubic Feet', value: `${fmtNum(cuFt, 1)} ft³`, raw: cuFt }
        ],
        []
      );
    }
  },
  {
    slug: 'btu-calculator',
    name: 'BTU Calculator',
    category: 'utilities',
    shortDesc: 'Estimate AC cooling or heating BTU/h capacity required for a room based on size and insulation.',
    keywords: ['air conditioner', 'hvac', 'cooling capacity', 'tons'],
    assumptions: 'Uses standard ~20–25 BTU/sq ft baseline adjusted for ceiling height, sun exposure, and occupants.',
    inputs: [
      { id: 'sqFt', label: 'Room Area (sq ft)', type: 'number', default: 350, min: 20, step: 10, unit: 'sq ft' },
      { id: 'ceilingFt', label: 'Ceiling Height (ft)', type: 'number', default: 8, min: 6, max: 20, step: 0.5, unit: 'ft' },
      { id: 'sun', label: 'Sun Exposure', type: 'select', default: '1.0', options: [
        { value: '0.9', label: 'Shaded (−10%)' },
        { value: '1.0', label: 'Average' },
        { value: '1.1', label: 'Very Sunny (+10%)' }
      ]},
      { id: 'people', label: 'Occupants', type: 'number', default: 2, min: 1, max: 50, step: 1 }
    ],
    compute(v) {
      const base = num(v.sqFt) * 20 * (num(v.ceilingFt) / 8) * Number(v.sun);
      const extraPeople = Math.max(0, num(v.people) - 2) * 600;
      const btu = base + extraPeople;
      const tons = btu / 12000;
      const kw = btu / 3412.14;
      return okResult(
        { label: 'Recommended Capacity', value: `${fmtInt(btu)} BTU/h`, raw: btu },
        [
          { label: 'Cooling Tons', value: `${fmtNum(tons, 2)} tons`, raw: tons },
          { label: 'Kilowatts (kW)', value: `${fmtNum(kw, 2)} kW`, raw: kw }
        ],
        []
      );
    }
  },
  {
    slug: 'voltage-drop-calculator',
    name: 'Voltage Drop Calculator',
    category: 'utilities',
    shortDesc: 'Compute electrical voltage drop (V and %) across copper or aluminum wiring.',
    keywords: ['wire gauge', 'awg', 'electrical', 'nec 3%'],
    assumptions: 'Uses NEC typical resistivity values (Copper: 12.9 Ω·cmil/ft; Aluminum: 21.2 Ω·cmil/ft).',
    inputs: [
      { id: 'voltage', label: 'Source Voltage (V)', type: 'number', default: 120, min: 5, max: 1000, step: 1, unit: 'V' },
      { id: 'current', label: 'Load Current (A)', type: 'number', default: 15, min: 0.1, max: 1000, step: 0.5, unit: 'A' },
      { id: 'lengthFt', label: 'One-Way Wire Length (ft)', type: 'number', default: 100, min: 1, step: 5, unit: 'ft' },
      { id: 'awg', label: 'Wire Gauge (AWG)', type: 'select', default: '4110', options: [
        { value: '2580', label: '16 AWG' }, { value: '4110', label: '14 AWG' },
        { value: '6530', label: '12 AWG' }, { value: '10380', label: '10 AWG' },
        { value: '16510', label: '8 AWG' }, { value: '26240', label: '6 AWG' },
        { value: '41740', label: '4 AWG' }
      ]},
      { id: 'material', label: 'Conductor', type: 'select', default: '12.9', options: [
        { value: '12.9', label: 'Copper' }, { value: '21.2', label: 'Aluminum' }
      ]}
    ],
    compute(v) {
      const V = num(v.voltage), I = num(v.current), L = num(v.lengthFt), K = Number(v.material), CM = Number(v.awg);
      const vDrop = (2 * K * I * L) / CM;
      const pct = (vDrop / V) * 100;
      const endV = Math.max(0, V - vDrop);
      return okResult(
        { label: 'Voltage Drop', value: `${fmtNum(vDrop, 2)} V (${fmtPct(pct, 2)})`, raw: pct },
        [
          { label: 'Voltage at Load', value: `${fmtNum(endV, 2)} V`, raw: endV },
          { label: 'NEC Branch Limit (3%)', value: pct <= 3 ? 'PASS' : 'EXCEEDS 3%', raw: pct <= 3 ? 1 : 0 },
          { label: 'Power Lost in Wire', value: `${fmtNum(vDrop * I, 1)} W`, raw: vDrop * I }
        ],
        ['NEC recommends ≤3% drop for branch circuits and ≤5% total (feeder + branch).']
      );
    }
  },
  {
    slug: 'horsepower-calculator',
    name: 'Horsepower Calculator',
    category: 'utilities',
    shortDesc: 'Calculate mechanical horsepower from torque & RPM, or force, distance, and time.',
    keywords: ['hp', 'torque', 'rpm', 'watts', 'kw'],
    assumptions: 'Mechanical HP = Torque (lb-ft) × RPM / 5252. 1 HP = 745.7 W.',
    inputs: [
      { id: 'torque', label: 'Torque (lb-ft)', type: 'number', default: 300, min: 0, step: 10, unit: 'lb-ft' },
      { id: 'rpm', label: 'Engine / Shaft Speed (RPM)', type: 'number', default: 5252, min: 0, step: 100, unit: 'RPM' }
    ],
    compute(v) {
      const hp = (num(v.torque) * num(v.rpm)) / 5252;
      const kw = hp * 0.7457;
      const ps = hp * 1.01387;
      return okResult(
        { label: 'Horsepower (HP)', value: `${fmtNum(hp, 2)} HP`, raw: hp },
        [
          { label: 'Kilowatts (kW)', value: `${fmtNum(kw, 2)} kW`, raw: kw },
          { label: 'Metric HP (PS)', value: `${fmtNum(ps, 2)} PS`, raw: ps },
          { label: 'Watts', value: `${fmtInt(kw * 1000)} W`, raw: kw * 1000 }
        ],
        ['At exactly 5,252 RPM, torque (lb-ft) and horsepower are numerically equal.']
      );
    }
  },
  {
    slug: 'ohms-law-calculator',
    name: 'Ohms Law Calculator',
    category: 'utilities',
    shortDesc: 'Compute Voltage (V), Current (I), Resistance (R), and Power (P) from any two known values.',
    keywords: ['v=ir', 'voltage', 'current', 'resistance', 'watts'],
    assumptions: 'Leave the two unknown fields blank or 0, or choose the known pair.',
    inputs: [
      { id: 'pair', label: 'Known Values', type: 'select', default: 'IR', options: [
        { value: 'IR', label: 'Current (I) & Resistance (R)' },
        { value: 'VR', label: 'Voltage (V) & Resistance (R)' },
        { value: 'VI', label: 'Voltage (V) & Current (I)' },
        { value: 'PV', label: 'Power (P) & Voltage (V)' }
      ]},
      { id: 'val1', label: 'First Value (I, V, V, or P)', type: 'number', default: 2, min: 0.0001, step: 0.5 },
      { id: 'val2', label: 'Second Value (R, R, I, or V)', type: 'number', default: 12, min: 0.0001, step: 0.5 }
    ],
    compute(v) {
      const a = num(v.val1), b = num(v.val2);
      if (a <= 0 || b <= 0) return errResult('Values must be positive.');
      let V = 0, I = 0, R = 0, P = 0;
      if (v.pair === 'IR') { I = a; R = b; V = I * R; P = V * I; }
      else if (v.pair === 'VR') { V = a; R = b; I = V / R; P = V * I; }
      else if (v.pair === 'VI') { V = a; I = b; R = V / I; P = V * I; }
      else { P = a; V = b; I = P / V; R = V / I; }
      return okResult(
        { label: 'Power (P)', value: `${fmtNum(P, 3)} W`, raw: P },
        [
          { label: 'Voltage (V)', value: `${fmtNum(V, 3)} V`, raw: V },
          { label: 'Current (I)', value: `${fmtNum(I, 4)} A`, raw: I },
          { label: 'Resistance (R)', value: `${fmtNum(R, 3)} Ω`, raw: R }
        ],
        []
      );
    }
  },
  {
    slug: 'mass-calculator',
    name: 'Mass Calculator',
    category: 'utilities',
    shortDesc: 'Calculate mass (m = ρ × V) from material density and volume in metric or imperial units.',
    keywords: ['density volume', 'physics', 'grams', 'kg'],
    assumptions: 'Formula: Mass = Density × Volume.',
    inputs: [
      { id: 'density', label: 'Density (g/cm³ or kg/L)', type: 'number', default: 7.85, min: 0.001, step: 0.1, unit: 'g/cm³' },
      { id: 'volumeCm3', label: 'Volume (cm³ / mL)', type: 'number', default: 500, min: 0.01, step: 10, unit: 'cm³' }
    ],
    compute(v) {
      const g = num(v.density) * num(v.volumeCm3);
      const kg = g / 1000, lb = kg * 2.20462, oz = g / 28.3495;
      return okResult(
        { label: 'Mass (Kilograms)', value: `${fmtNum(kg, 3)} kg`, raw: kg },
        [
          { label: 'Grams (g)', value: `${fmtNum(g, 1)} g`, raw: g },
          { label: 'Pounds (lb)', value: `${fmtNum(lb, 3)} lb`, raw: lb },
          { label: 'Ounces (oz)', value: `${fmtNum(oz, 2)} oz`, raw: oz }
        ],
        ['Reference densities (g/cm³): Water 1.0, Aluminum 2.7, Steel 7.85, Gold 19.3.']
      );
    }
  },
  {
    slug: 'speed-calculator',
    name: 'Speed Calculator',
    category: 'utilities',
    shortDesc: 'Calculate average speed from distance and time across km/h, mph, m/s, and knots.',
    keywords: ['velocity', 'mph', 'kph', 'knots'],
    assumptions: 'Speed = Distance / Time.',
    inputs: [
      { id: 'distance', label: 'Distance', type: 'number', default: 150, min: 0.01, step: 1 },
      { id: 'unit', label: 'Distance Unit', type: 'select', default: 'km', options: [
        { value: 'km', label: 'Kilometers (km)' }, { value: 'mi', label: 'Miles (mi)' }, { value: 'm', label: 'Meters (m)' }
      ]},
      { id: 'hours', label: 'Hours', type: 'number', default: 2, min: 0, step: 0.25 },
      { id: 'minutes', label: 'Minutes', type: 'number', default: 0, min: 0, step: 5 }
    ],
    compute(v) {
      const hrs = num(v.hours) + num(v.minutes) / 60;
      if (hrs <= 0) return errResult('Elapsed time must be greater than 0.');
      const km = v.unit === 'mi' ? num(v.distance) * 1.60934 : v.unit === 'm' ? num(v.distance) / 1000 : num(v.distance);
      const kph = km / hrs, mph = kph / 1.60934, ms = kph / 3.6, knots = kph / 1.852;
      return okResult(
        { label: 'Average Speed', value: `${fmtNum(kph, 2)} km/h`, raw: kph },
        [
          { label: 'Miles per Hour', value: `${fmtNum(mph, 2)} mph`, raw: mph },
          { label: 'Meters per Second', value: `${fmtNum(ms, 2)} m/s`, raw: ms },
          { label: 'Knots', value: `${fmtNum(knots, 2)} kn`, raw: knots }
        ],
        []
      );
    }
  },
  {
    slug: 'molecular-weight-calculator',
    name: 'Molecular Weight Calculator',
    category: 'utilities',
    shortDesc: 'Parse any chemical formula (e.g. H2O, C6H12O6, Ca(OH)2) to calculate molar mass in g/mol.',
    keywords: ['molar mass', 'chemistry', 'formula parser', 'g/mol'],
    assumptions: 'Uses standard IUPAC atomic weights. Supports nested parentheses.',
    inputs: [
      { id: 'formula', label: 'Chemical Formula', type: 'text', default: 'C6H12O6' }
    ],
    compute(v) {
      const AW = {
        H:1.008,He:4.0026,Li:6.94,Be:9.0122,B:10.81,C:12.011,N:14.007,O:15.999,F:18.998,Ne:20.18,
        Na:22.99,Mg:24.305,Al:26.982,Si:28.085,P:30.974,S:32.06,Cl:35.45,Ar:39.948,K:39.098,Ca:40.078,
        Fe:55.845,Cu:63.546,Zn:65.38,Br:79.904,Ag:107.868,I:126.904,Au:196.967,Hg:200.592,Pb:207.2
      };
      const f = String(v.formula || '').trim();
      const stack = [{}];
      let i = 0;
      while (i < f.length) {
        if (f[i] === '(') { stack.push({}); i++; }
        else if (f[i] === ')') {
          i++;
          let nStr = '';
          while (i < f.length && /\d/.test(f[i])) nStr += f[i++];
          const mult = Number(nStr || 1);
          const group = stack.pop();
          if (!stack.length) return errResult('Unbalanced parentheses.');
          const top = stack[stack.length - 1];
          for (const [el, cnt] of Object.entries(group)) top[el] = (top[el] || 0) + cnt * mult;
        } else if (/[A-Z]/.test(f[i])) {
          let el = f[i++];
          while (i < f.length && /[a-z]/.test(f[i])) el += f[i++];
          if (!AW[el]) return errResult(`Unknown element: ${el}`);
          let nStr = '';
          while (i < f.length && /\d/.test(f[i])) nStr += f[i++];
          const cnt = Number(nStr || 1);
          const top = stack[stack.length - 1];
          top[el] = (top[el] || 0) + cnt;
        } else {
          return errResult(`Invalid character "${f[i]}" in formula.`);
        }
      }
      if (stack.length !== 1) return errResult('Unbalanced parentheses.');
      const counts = stack[0];
      let total = 0;
      const rows = [];
      for (const [el, cnt] of Object.entries(counts)) {
        const mass = AW[el] * cnt;
        total += mass;
        rows.push([el, cnt, fmtNum(AW[el], 3), fmtNum(mass, 3)]);
      }
      if (total <= 0) return errResult('Enter a valid chemical formula.');
      return okResult(
        { label: `Molar Mass of ${f}`, value: `${fmtNum(total, 3)} g/mol`, raw: total },
        rows.map(r => ({ label: `${r[0]} × ${r[1]}`, value: fmtPct((Number(r[3]) / total) * 100, 1), raw: Number(r[3]) })),
        [],
        null,
        { title: 'Elemental Composition', columns: ['Element', 'Count', 'Atomic Wt', 'Mass (g/mol)'], rows }
      );
    }
  },
  {
    slug: 'resistor-calculator',
    name: 'Resistor Calculator',
    category: 'utilities',
    shortDesc: 'Decode 4-band resistor color codes to resistance (Ω, kΩ, MΩ) and tolerance range.',
    keywords: ['color code', 'electronics', 'ohm', '4-band'],
    assumptions: 'Standard IEC 60062 4-band axial resistor color code.',
    inputs: [
      { id: 'b1', label: 'Band 1 (1st Digit)', type: 'select', default: '1', options: [
        { value: '0', label: 'Black (0)' }, { value: '1', label: 'Brown (1)' }, { value: '2', label: 'Red (2)' },
        { value: '3', label: 'Orange (3)' }, { value: '4', label: 'Yellow (4)' }, { value: '5', label: 'Green (5)' },
        { value: '6', label: 'Blue (6)' }, { value: '7', label: 'Violet (7)' }, { value: '8', label: 'Gray (8)' },
        { value: '9', label: 'White (9)' }
      ]},
      { id: 'b2', label: 'Band 2 (2nd Digit)', type: 'select', default: '0', options: [
        { value: '0', label: 'Black (0)' }, { value: '1', label: 'Brown (1)' }, { value: '2', label: 'Red (2)' },
        { value: '3', label: 'Orange (3)' }, { value: '4', label: 'Yellow (4)' }, { value: '5', label: 'Green (5)' },
        { value: '6', label: 'Blue (6)' }, { value: '7', label: 'Violet (7)' }, { value: '8', label: 'Gray (8)' },
        { value: '9', label: 'White (9)' }
      ]},
      { id: 'mult', label: 'Band 3 (Multiplier)', type: 'select', default: '100', options: [
        { value: '1', label: 'Black (×1)' }, { value: '10', label: 'Brown (×10)' }, { value: '100', label: 'Red (×100)' },
        { value: '1000', label: 'Orange (×1k)' }, { value: '10000', label: 'Yellow (×10k)' },
        { value: '100000', label: 'Green (×100k)' }, { value: '1000000', label: 'Blue (×1M)' }
      ]},
      { id: 'tol', label: 'Band 4 (Tolerance)', type: 'select', default: '5', options: [
        { value: '1', label: 'Brown (±1%)' }, { value: '2', label: 'Red (±2%)' },
        { value: '5', label: 'Gold (±5%)' }, { value: '10', label: 'Silver (±10%)' }
      ]}
    ],
    compute(v) {
      const ohms = (Number(v.b1) * 10 + Number(v.b2)) * Number(v.mult);
      const tol = Number(v.tol);
      const fmtR = r => r >= 1e6 ? `${fmtNum(r / 1e6, 2)} MΩ` : r >= 1e3 ? `${fmtNum(r / 1e3, 2)} kΩ` : `${fmtNum(r, 1)} Ω`;
      return okResult(
        { label: 'Resistance Value', value: `${fmtR(ohms)} ±${tol}%`, raw: ohms },
        [
          { label: 'Min Value', value: fmtR(ohms * (1 - tol / 100)), raw: ohms * (1 - tol / 100) },
          { label: 'Max Value', value: fmtR(ohms * (1 + tol / 100)), raw: ohms * (1 + tol / 100) }
        ],
        []
      );
    }
  }
];


/* ===== src/tools/utilities-b.js ===== */
// Other Utilities — Part B (27 of 54 calculators)
const TOOLS_UTILITIES_B = [
  {
    slug: 'electricity-calculator',
    name: 'Electricity Calculator',
    category: 'utilities',
    shortDesc: 'Estimate daily, monthly, and annual electricity consumption (kWh) and cost for any appliance.',
    keywords: ['kwh', 'power bill', 'wattage', 'energy cost'],
    assumptions: 'kWh = Watts × Hours / 1000.',
    inputs: [
      { id: 'watts', label: 'Appliance Power (Watts)', type: 'number', default: 1500, min: 1, step: 50, unit: 'W' },
      { id: 'hoursPerDay', label: 'Usage per Day (Hours)', type: 'number', default: 4, min: 0, max: 24, step: 0.5, unit: 'hrs' },
      { id: 'ratePerKwh', label: 'Electricity Rate ($/kWh)', type: 'number', default: 0.16, min: 0, step: 0.01, unit: '$' }
    ],
    compute(v) {
      const kwhDay = (num(v.watts) * num(v.hoursPerDay)) / 1000;
      const rate = num(v.ratePerKwh);
      const costMo = kwhDay * 30 * rate;
      return okResult(
        { label: 'Monthly Electricity Cost', value: fmtMoney(costMo), raw: costMo, unit: '/month' },
        [
          { label: 'Daily Usage / Cost', value: `${fmtNum(kwhDay, 2)} kWh (${fmtMoney(kwhDay * rate)})`, raw: kwhDay },
          { label: 'Annual Usage', value: `${fmtNum(kwhDay * 365, 1)} kWh`, raw: kwhDay * 365 },
          { label: 'Annual Cost', value: fmtMoney(kwhDay * 365 * rate), raw: kwhDay * 365 * rate }
        ],
        []
      );
    }
  },
  {
    slug: 'density-calculator',
    name: 'Density Calculator',
    category: 'utilities',
    shortDesc: 'Calculate material density (ρ = m / V) in kg/m³, g/cm³, and lb/ft³.',
    keywords: ['mass volume', 'specific gravity', 'buoyancy'],
    assumptions: 'Specific gravity compares density to water (1,000 kg/m³).',
    inputs: [
      { id: 'massKg', label: 'Mass (kg)', type: 'number', default: 2.7, min: 0.0001, step: 0.1, unit: 'kg' },
      { id: 'volumeL', label: 'Volume (Liters / dm³)', type: 'number', default: 1.0, min: 0.0001, step: 0.1, unit: 'L' }
    ],
    compute(v) {
      const vol = num(v.volumeL);
      if (vol <= 0) return errResult('Volume must be positive.');
      const gcm3 = num(v.massKg) / vol;
      const kgm3 = gcm3 * 1000;
      const lbft3 = kgm3 * 0.062428;
      return okResult(
        { label: 'Density', value: `${fmtNum(gcm3, 4)} g/cm³`, raw: gcm3 },
        [
          { label: 'SI Units (kg/m³)', value: `${fmtNum(kgm3, 1)} kg/m³`, raw: kgm3 },
          { label: 'Imperial (lb/ft³)', value: `${fmtNum(lbft3, 2)} lb/ft³`, raw: lbft3 },
          { label: 'Water Buoyancy', value: gcm3 < 1 ? 'Floats' : gcm3 > 1 ? 'Sinks' : 'Neutrally Buoyant', raw: gcm3 }
        ],
        []
      );
    }
  },
  {
    slug: 'weight-calculator',
    name: 'Weight Calculator',
    category: 'utilities',
    shortDesc: 'Convert weight instantly between kg, lb, oz, g, stone, and metric tons.',
    keywords: ['kg to lb', 'pounds to kg', 'ounces', 'mass converter'],
    assumptions: '1 kg = 2.20462262 lb.',
    inputs: [
      { id: 'value', label: 'Weight Value', type: 'number', default: 70, min: 0, step: 0.5 },
      { id: 'unit', label: 'Input Unit', type: 'select', default: 'kg', options: [
        { value: 'kg', label: 'Kilograms (kg)' }, { value: 'lb', label: 'Pounds (lb)' },
        { value: 'g', label: 'Grams (g)' }, { value: 'oz', label: 'Ounces (oz)' }, { value: 'st', label: 'Stone (st)' }
      ]}
    ],
    compute(v) {
      const toKg = { kg: 1, lb: 0.45359237, g: 0.001, oz: 0.02834952, st: 6.35029318 };
      const kg = num(v.value) * (toKg[v.unit] || 1);
      return okResult(
        { label: 'Weight in Pounds', value: `${fmtNum(kg / toKg.lb, 3)} lb`, raw: kg / toKg.lb },
        [
          { label: 'Kilograms (kg)', value: fmtNum(kg, 3), raw: kg },
          { label: 'Grams (g)', value: fmtNum(kg * 1000, 1), raw: kg * 1000 },
          { label: 'Ounces (oz)', value: fmtNum(kg / toKg.oz, 2), raw: kg / toKg.oz },
          { label: 'Stone (st)', value: fmtNum(kg / toKg.st, 3), raw: kg / toKg.st },
          { label: 'Metric Tons (t)', value: fmtNum(kg / 1000, 5), raw: kg / 1000 }
        ],
        []
      );
    }
  },
  {
    slug: 'molarity-calculator',
    name: 'Molarity Calculator',
    category: 'utilities',
    shortDesc: 'Calculate solution molarity (mol/L) or required solute mass in grams.',
    keywords: ['chemistry', 'concentration', 'moles', 'dilution'],
    assumptions: 'Molarity (M) = (Mass / Molar Mass) / Volume in Liters.',
    inputs: [
      { id: 'massG', label: 'Solute Mass (g)', type: 'number', default: 58.44, min: 0, step: 0.5, unit: 'g' },
      { id: 'molarMass', label: 'Molar Mass (g/mol)', type: 'number', default: 58.44, min: 0.01, step: 0.1, unit: 'g/mol' },
      { id: 'volumeL', label: 'Solution Volume (L)', type: 'number', default: 1.0, min: 0.0001, step: 0.1, unit: 'L' }
    ],
    compute(v) {
      const mm = num(v.molarMass), vol = num(v.volumeL);
      if (mm <= 0 || vol <= 0) return errResult('Molar mass and volume must be positive.');
      const moles = num(v.massG) / mm;
      const M = moles / vol;
      return okResult(
        { label: 'Molarity (Concentration)', value: `${fmtNum(M, 4)} mol/L (M)`, raw: M },
        [
          { label: 'Moles of Solute', value: `${fmtNum(moles, 4)} mol`, raw: moles },
          { label: 'Millimolar (mM)', value: `${fmtNum(M * 1000, 2)} mM`, raw: M * 1000 }
        ],
        ['Example default: 58.44 g NaCl in 1 L water = 1.000 M.']
      );
    }
  },
  {
    slug: 'engine-horsepower-calculator',
    name: 'Engine Horsepower Calculator',
    category: 'utilities',
    shortDesc: 'Estimate wheel/engine horsepower from quarter-mile elapsed time (ET) or trap speed.',
    keywords: ['quarter mile', 'et method', 'trap speed', 'drag racing'],
    assumptions: 'Uses classic Roger Huntington ET formula: HP = Weight / (ET / 5.825)³.',
    inputs: [
      { id: 'weightLbs', label: 'Vehicle Weight w/ Driver (lb)', type: 'number', default: 3600, min: 500, step: 50, unit: 'lb' },
      { id: 'etSec', label: 'Quarter-Mile ET (seconds)', type: 'number', default: 13.5, min: 4, max: 30, step: 0.1, unit: 's' },
      { id: 'trapMph', label: 'Trap Speed (mph)', type: 'number', default: 103, min: 30, max: 350, step: 1, unit: 'mph' }
    ],
    compute(v) {
      const w = num(v.weightLbs), et = num(v.etSec), mph = num(v.trapMph);
      const hpEt = w / Math.pow(et / 5.825, 3);
      const hpTrap = w * Math.pow(mph / 234, 3);
      return okResult(
        { label: 'Est. Horsepower (ET Method)', value: `${Math.round(hpEt)} HP`, raw: hpEt },
        [
          { label: 'Trap-Speed Method', value: `${Math.round(hpTrap)} HP`, raw: hpTrap },
          { label: 'Power-to-Weight Ratio', value: `${fmtNum(w / hpEt, 2)} lb/HP`, raw: w / hpEt }
        ],
        []
      );
    }
  },
  {
    slug: 'ip-subnet-calculator',
    name: 'IP Subnet Calculator',
    category: 'utilities',
    shortDesc: 'Calculate network address, broadcast address, subnet mask, wildcard mask, and usable hosts for IPv4 CIDR.',
    keywords: ['cidr', 'ipv4', 'network mask', 'networking'],
    assumptions: 'Computes exact 32-bit unsigned IPv4 subnet boundaries.',
    inputs: [
      { id: 'ip', label: 'IPv4 Address', type: 'text', default: '192.168.10.42' },
      { id: 'cidr', label: 'CIDR Prefix (/0–/32)', type: 'number', default: 24, min: 0, max: 32, step: 1 }
    ],
    compute(v) {
      const parts = String(v.ip || '').trim().split('.').map(Number);
      if (parts.length !== 4 || parts.some(p => !Number.isInteger(p) || p < 0 || p > 255)) {
        return errResult('Enter a valid IPv4 address (e.g. 192.168.10.42).');
      }
      const cidr = clamp(Math.round(num(v.cidr)), 0, 32);
      const ipInt = ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
      const mask = cidr === 0 ? 0 : (0xffffffff << (32 - cidr)) >>> 0;
      const wild = (~mask) >>> 0;
      const net = (ipInt & mask) >>> 0;
      const bcast = (net | wild) >>> 0;
      const total = Math.pow(2, 32 - cidr);
      const usable = cidr >= 31 ? total : Math.max(0, total - 2);
      const toIp = n => `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
      return okResult(
        { label: `Usable Hosts (/${cidr})`, value: fmtInt(usable), raw: usable },
        [
          { label: 'Network Address', value: `${toIp(net)}/${cidr}`, raw: total },
          { label: 'Subnet Mask', value: toIp(mask), raw: cidr },
          { label: 'Wildcard Mask', value: toIp(wild), raw: 32 - cidr },
          { label: 'Broadcast Address', value: toIp(bcast), raw: total },
          { label: 'Usable Range', value: cidr >= 31 ? `${toIp(net)} – ${toIp(bcast)}` : `${toIp(net + 1)} – ${toIp(bcast - 1)}`, raw: usable }
        ],
        []
      );
    }
  },
  {
    slug: 'password-generator',
    name: 'Password Generator',
    category: 'utilities',
    shortDesc: 'Generate cryptographically strong random passwords with entropy (bits) calculation.',
    keywords: ['secure password', 'entropy', 'random string', 'crypto'],
    assumptions: 'Uses crypto.getRandomValues() when available in browser, falling back cleanly in headless environments.',
    inputs: [
      { id: 'length', label: 'Password Length', type: 'number', default: 16, min: 6, max: 64, step: 1 },
      { id: 'upper', label: 'Include Uppercase (A–Z)', type: 'checkbox', default: true },
      { id: 'numbers', label: 'Include Numbers (0–9)', type: 'checkbox', default: true },
      { id: 'symbols', label: 'Include Symbols (!@#$%)', type: 'checkbox', default: true }
    ],
    compute(v) {
      let pool = 'abcdefghijklmnopqrstuvwxyz';
      if (v.upper) pool += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      if (v.numbers) pool += '0123456789';
      if (v.symbols) pool += '!@#$%^&*()-_=+[]{}';
      const len = clamp(Math.round(num(v.length)), 6, 64);
      let pwd = '';
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const buf = new Uint32Array(len);
        crypto.getRandomValues(buf);
        for (let i = 0; i < len; i++) pwd += pool[buf[i] % pool.length];
      } else {
        for (let i = 0; i < len; i++) pwd += pool[Math.floor(Math.random() * pool.length)];
      }
      const entropy = len * Math.log2(pool.length);
      const strength = entropy >= 100 ? 'Very Strong' : entropy >= 70 ? 'Strong' : entropy >= 50 ? 'Moderate' : 'Weak';
      return okResult(
        { label: 'Generated Password', value: pwd, raw: roundTo(entropy, 1), unit: `${fmtNum(entropy, 0)} bits` },
        [
          { label: 'Entropy', value: `${fmtNum(entropy, 1)} bits`, raw: entropy },
          { label: 'Strength Rating', value: strength, raw: len },
          { label: 'Character Pool Size', value: String(pool.length), raw: pool.length }
        ],
        ['Click Calculate again to generate a brand-new password. Nothing is sent over the network.']
      );
    }
  },
  {
    slug: 'bandwidth-calculator',
    name: 'Bandwidth Calculator',
    category: 'utilities',
    shortDesc: 'Estimate file download/upload transfer time from file size and internet speed.',
    keywords: ['download time', 'mbps', 'gb', 'network speed'],
    assumptions: '1 Byte = 8 bits; uses decimal SI units (1 GB = 1,000 MB, 1 Gbps = 1,000 Mbps).',
    inputs: [
      { id: 'sizeGB', label: 'File Size (GB)', type: 'number', default: 25, min: 0.001, step: 1, unit: 'GB' },
      { id: 'speedMbps', label: 'Connection Speed (Mbps)', type: 'number', default: 100, min: 0.1, step: 10, unit: 'Mbps' },
      { id: 'overheadPct', label: 'Protocol Overhead (%)', type: 'number', default: 10, min: 0, max: 50, step: 5, unit: '%' }
    ],
    compute(v) {
      const bits = num(v.sizeGB) * 1000 * 1000 * 1000 * 8;
      const effBps = num(v.speedMbps) * 1e6 * (1 - clamp(num(v.overheadPct), 0, 80) / 100);
      if (effBps <= 0) return errResult('Speed must be positive.');
      const sec = bits / effBps;
      return okResult(
        { label: 'Estimated Transfer Time', value: fmtDuration(sec), raw: sec, unit: `${fmtNum(sec / 60, 1)} min` },
        [
          { label: 'Real Throughput', value: `${fmtNum(effBps / 8e6, 2)} MB/s`, raw: effBps / 8e6 },
          { label: 'Total Seconds', value: fmtNum(sec, 1), raw: sec }
        ],
        []
      );
    }
  },
  {
    slug: 'url-encode-decode',
    name: 'URL Encode / Decode',
    category: 'utilities',
    shortDesc: 'Safely percent-encode or decode URLs and query string parameters locally in your browser.',
    keywords: ['percent encoding', 'uri component', 'query string'],
    assumptions: 'Uses standard encodeURIComponent / decodeURIComponent.',
    inputs: [
      { id: 'mode', label: 'Mode', type: 'select', default: 'encode', options: [
        { value: 'encode', label: 'Encode' }, { value: 'decode', label: 'Decode' }
      ]},
      { id: 'text', label: 'Input Text / URL', type: 'textarea', default: 'https://calcwise.app/search?q=mortgage rate & fees=100%' }
    ],
    compute(v) {
      try {
        const input = String(v.text ?? '');
        const out = v.mode === 'decode' ? decodeURIComponent(input.replace(/\+/g, ' ')) : encodeURIComponent(input);
        return okResult(
          { label: v.mode === 'decode' ? 'Decoded Output' : 'Encoded Output', value: out, raw: out.length, unit: `${out.length} chars` },
          [
            { label: 'Input Length', value: String(input.length), raw: input.length },
            { label: 'Output Length', value: String(out.length), raw: out.length }
          ],
          []
        );
      } catch (e) {
        return errResult('Invalid percent-encoded input string.');
      }
    }
  },
  {
    slug: 'base64-encode-decode',
    name: 'Base64 Encode / Decode',
    category: 'utilities',
    shortDesc: 'Encode or decode UTF-8 text to and from Base64 completely offline.',
    keywords: ['btoa', 'atob', 'utf-8', 'encoding'],
    assumptions: 'UTF-8 safe using TextEncoder / TextDecoder.',
    inputs: [
      { id: 'mode', label: 'Mode', type: 'select', default: 'encode', options: [
        { value: 'encode', label: 'Encode to Base64' }, { value: 'decode', label: 'Decode from Base64' }
      ]},
      { id: 'text', label: 'Input Text / Base64', type: 'textarea', default: 'Calcwise — 204 Free Calculators!' }
    ],
    compute(v) {
      try {
        const input = String(v.text ?? '');
        if (v.mode === 'encode') {
          const bytes = new TextEncoder().encode(input);
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          const out = btoa(bin);
          return okResult(
            { label: 'Base64 Encoded', value: out, raw: out.length, unit: `${out.length} chars` },
            [
              { label: 'UTF-8 Bytes', value: String(bytes.length), raw: bytes.length },
              { label: 'Size Ratio', value: fmtPct(bytes.length > 0 ? (out.length / bytes.length) * 100 : 0, 1), raw: out.length }
            ],
            []
          );
        } else {
          const bin = atob(input.trim());
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const out = new TextDecoder().decode(bytes);
          return okResult(
            { label: 'Decoded UTF-8 Text', value: out, raw: bytes.length, unit: `${bytes.length} bytes` },
            [{ label: 'Character Count', value: String(out.length), raw: out.length }],
            []
          );
        }
      } catch (e) {
        return errResult('Invalid Base64 string.');
      }
    }
  },
  {
    slug: 'mileage-calculator',
    name: 'Mileage Calculator',
    category: 'utilities',
    shortDesc: 'Calculate business mileage reimbursement using IRS standard mileage rate.',
    keywords: ['irs mileage', 'reimbursement', 'odometer'],
    assumptions: 'Default rate: $0.70/mile (2025 IRS business mileage rate).',
    inputs: [
      { id: 'miles', label: 'Distance Driven (miles)', type: 'number', default: 240, min: 0, step: 5, unit: 'mi' },
      { id: 'ratePerMile', label: 'Reimbursement Rate ($/mi)', type: 'number', default: 0.70, min: 0, step: 0.01, unit: '$' }
    ],
    compute(v) {
      const mi = num(v.miles), rate = num(v.ratePerMile);
      const reimb = mi * rate;
      return okResult(
        { label: 'Total Reimbursement', value: fmtMoney(reimb), raw: reimb },
        [
          { label: 'Distance in km', value: `${fmtNum(mi * 1.60934, 1)} km`, raw: mi * 1.60934 },
          { label: 'Rate per Mile', value: fmtMoney(rate), raw: rate }
        ],
        []
      );
    }
  },
  {
    slug: 'tire-size-calculator',
    name: 'Tire Size Calculator',
    category: 'utilities',
    shortDesc: 'Compare two tire sizes (e.g. 225/55R17 vs 245/45R18) for diameter difference and speedometer error.',
    keywords: ['wheel diameter', 'speedometer error', 'sidewall'],
    assumptions: 'Format width (mm) / aspect ratio (%) / rim diameter (inches).',
    inputs: [
      { id: 'w1', label: 'Old Width (mm)', type: 'number', default: 225, min: 100, step: 5 },
      { id: 'a1', label: 'Old Aspect Ratio (%)', type: 'number', default: 55, min: 20, step: 5 },
      { id: 'r1', label: 'Old Rim (in)', type: 'number', default: 17, min: 10, step: 1 },
      { id: 'w2', label: 'New Width (mm)', type: 'number', default: 245, min: 100, step: 5 },
      { id: 'a2', label: 'New Aspect Ratio (%)', type: 'number', default: 45, min: 20, step: 5 },
      { id: 'r2', label: 'New Rim (in)', type: 'number', default: 18, min: 10, step: 1 }
    ],
    compute(v) {
      const diam = (w, a, r) => (2 * w * (a / 100)) / 25.4 + r;
      const d1 = diam(num(v.w1), num(v.a1), num(v.r1));
      const d2 = diam(num(v.w2), num(v.a2), num(v.r2));
      const pctDiff = ((d2 - d1) / d1) * 100;
      const trueAt60 = 60 * (d2 / d1);
      return okResult(
        { label: 'Diameter Difference', value: `${pctDiff >= 0 ? '+' : ''}${fmtPct(pctDiff, 2)}`, raw: pctDiff },
        [
          { label: 'Old Diameter', value: `${fmtNum(d1, 2)} in`, raw: d1 },
          { label: 'New Diameter', value: `${fmtNum(d2, 2)} in`, raw: d2 },
          { label: 'Actual Speed at 60 mph', value: `${fmtNum(trueAt60, 1)} mph`, raw: trueAt60 }
        ],
        [Math.abs(pctDiff) <= 3 ? 'Safe fitment: within standard ±3% diameter tolerance.' : 'Warning: exceeds ±3% tolerance; may affect speedometer and brakes.']
      );
    }
  },
  {
    slug: 'fuel-cost-calculator',
    name: 'Fuel Cost Calculator',
    category: 'utilities',
    shortDesc: 'Estimate total fuel needed and trip gas cost from distance, efficiency (MPG), and gas price.',
    keywords: ['road trip gas', 'fuel budget', 'mpg'],
    assumptions: 'Supports miles/MPG or km/L-per-100km conversion automatically via US units.',
    inputs: [
      { id: 'distanceMi', label: 'Trip Distance (miles)', type: 'number', default: 450, min: 1, step: 10, unit: 'mi' },
      { id: 'mpg', label: 'Fuel Efficiency (MPG)', type: 'number', default: 28, min: 1, step: 1, unit: 'MPG' },
      { id: 'priceGal', label: 'Gas Price ($/gallon)', type: 'number', default: 3.55, min: 0, step: 0.05, unit: '$/gal' }
    ],
    compute(v) {
      const gal = num(v.distanceMi) / Math.max(0.1, num(v.mpg));
      const cost = gal * num(v.priceGal);
      return okResult(
        { label: 'Estimated Fuel Cost', value: fmtMoney(cost), raw: cost },
        [
          { label: 'Gallons Required', value: `${fmtNum(gal, 2)} gal (${fmtNum(gal * 3.78541, 1)} L)`, raw: gal },
          { label: 'Cost per Mile', value: fmtMoney(cost / Math.max(1, num(v.distanceMi))), raw: cost / Math.max(1, num(v.distanceMi)) }
        ],
        []
      );
    }
  },
  {
    slug: 'gas-mileage-calculator',
    name: 'Gas Mileage Calculator',
    category: 'utilities',
    shortDesc: 'Calculate actual fuel economy in MPG, km/L, and L/100km from a tank fill-up.',
    keywords: ['mpg calculator', 'l/100km', 'fuel economy'],
    assumptions: '1 US gallon = 3.78541 liters; 1 mile = 1.60934 km.',
    inputs: [
      { id: 'miles', label: 'Miles Driven', type: 'number', default: 340, min: 0.1, step: 5, unit: 'mi' },
      { id: 'gallons', label: 'Fuel Used (US gal)', type: 'number', default: 11.5, min: 0.01, step: 0.25, unit: 'gal' }
    ],
    compute(v) {
      const mpg = num(v.miles) / Math.max(0.001, num(v.gallons));
      const kml = mpg * (1.60934 / 3.78541);
      const l100 = 100 / Math.max(0.001, kml);
      return okResult(
        { label: 'Fuel Economy', value: `${fmtNum(mpg, 1)} MPG`, raw: mpg },
        [
          { label: 'Kilometers per Liter', value: `${fmtNum(kml, 2)} km/L`, raw: kml },
          { label: 'Liters per 100 km', value: `${fmtNum(l100, 2)} L/100km`, raw: l100 }
        ],
        []
      );
    }
  },
  {
    slug: 'heat-index-calculator',
    name: 'Heat Index Calculator',
    category: 'utilities',
    shortDesc: 'Calculate NOAA “feels-like” Heat Index temperature from air temperature and relative humidity.',
    keywords: ['feels like', 'humidity', 'noaa', 'heat stroke'],
    assumptions: 'Uses the official NOAA Rothfusz regression equation (°F).',
    inputs: [
      { id: 'tempF', label: 'Air Temperature (°F)', type: 'number', default: 92, min: 60, max: 130, step: 1, unit: '°F' },
      { id: 'rh', label: 'Relative Humidity (%)', type: 'number', default: 65, min: 1, max: 100, step: 1, unit: '%' }
    ],
    compute(v) {
      const T = num(v.tempF), R = clamp(num(v.rh), 1, 100);
      let hi = T < 80 ? 0.5 * (T + 61 + (T - 68) * 1.2 + R * 0.094)
        : -42.379 + 2.04901523 * T + 10.14333127 * R - 0.22475541 * T * R - 6.83783e-3 * T * T - 5.481717e-2 * R * R + 1.22874e-3 * T * T * R + 8.5282e-4 * T * R * R - 1.99e-6 * T * T * R * R;
      const hiC = (hi - 32) * 5 / 9;
      const risk = hi >= 125 ? 'Extreme Danger' : hi >= 103 ? 'Danger' : hi >= 90 ? 'Extreme Caution' : hi >= 80 ? 'Caution' : 'Low Risk';
      return okResult(
        { label: 'Heat Index (Feels Like)', value: `${fmtNum(hi, 1)}°F (${fmtNum(hiC, 1)}°C)`, raw: hi, unit: risk },
        [
          { label: 'NOAA Risk Level', value: risk, raw: hi }
        ],
        []
      );
    }
  },
  {
    slug: 'wind-chill-calculator',
    name: 'Wind Chill Calculator',
    category: 'utilities',
    shortDesc: 'Compute NWS wind chill “feels-like” temperature from cold air temp and wind speed.',
    keywords: ['winter weather', 'frostbite', 'nws wind chill'],
    assumptions: 'Uses NWS formula valid for T ≤ 50°F and Wind ≥ 3 mph.',
    inputs: [
      { id: 'tempF', label: 'Air Temperature (°F)', type: 'number', default: 20, min: -60, max: 60, step: 1, unit: '°F' },
      { id: 'windMph', label: 'Wind Speed (mph)', type: 'number', default: 18, min: 0, max: 120, step: 1, unit: 'mph' }
    ],
    compute(v) {
      const T = num(v.tempF), V = Math.max(0, num(v.windMph));
      const wc = (T <= 50 && V >= 3) ? 35.74 + 0.6215 * T - 35.75 * Math.pow(V, 0.16) + 0.4275 * T * Math.pow(V, 0.16) : T;
      const wcC = (wc - 32) * 5 / 9;
      return okResult(
        { label: 'Wind Chill Temperature', value: `${fmtNum(wc, 1)}°F (${fmtNum(wcC, 1)}°C)`, raw: wc },
        [
          { label: 'Cooling Effect', value: `${fmtNum(wc - T, 1)}°F`, raw: wc - T }
        ],
        [wc < -18 ? 'Warning: High risk of frostbite on exposed skin in under 30 minutes.' : 'Standard cold-weather layering recommended.']
      );
    }
  },
  {
    slug: 'dew-point-calculator',
    name: 'Dew Point Calculator',
    category: 'utilities',
    shortDesc: 'Calculate dew point temperature and comfort level using the Magnus-Tetens formula.',
    keywords: ['humidity comfort', 'condensation', 'magnus'],
    assumptions: 'Uses Magnus constants a = 17.625, b = 243.04 °C.',
    inputs: [
      { id: 'tempC', label: 'Air Temperature (°C)', type: 'number', default: 24, min: -40, max: 60, step: 0.5, unit: '°C' },
      { id: 'rh', label: 'Relative Humidity (%)', type: 'number', default: 60, min: 1, max: 100, step: 1, unit: '%' }
    ],
    compute(v) {
      const T = num(v.tempC), RH = clamp(num(v.rh), 1, 100);
      const a = 17.625, b = 243.04;
      const alpha = Math.log(RH / 100) + (a * T) / (b + T);
      const dpC = (b * alpha) / (a - alpha);
      const dpF = dpC * 9 / 5 + 32;
      const comfort = dpF < 55 ? 'Dry & Crisp' : dpF < 60 ? 'Comfortable' : dpF < 65 ? 'Slightly Humid' : dpF < 70 ? 'Muggy' : 'Oppressive';
      return okResult(
        { label: 'Dew Point', value: `${fmtNum(dpC, 1)}°C (${fmtNum(dpF, 1)}°F)`, raw: dpC, unit: comfort },
        [
          { label: 'Comfort Feel', value: comfort, raw: dpF }
        ],
        []
      );
    }
  },
  {
    slug: 'height-calculator',
    name: 'Height Calculator',
    category: 'utilities',
    shortDesc: 'Predict a child’s approximate adult height using the mid-parental height formula, and convert units.',
    keywords: ['mid-parental height', 'child height', 'cm to feet'],
    assumptions: 'Typical clinical accuracy is ±8.5 cm (±3.3 in) around the mid-parental projection.',
    inputs: [
      { id: 'sex', label: 'Child Sex', type: 'select', default: 'male', options: [
        { value: 'male', label: 'Boy' }, { value: 'female', label: 'Girl' }
      ]},
      { id: 'fatherCm', label: 'Father Height (cm)', type: 'number', default: 180, min: 120, max: 230, step: 1, unit: 'cm' },
      { id: 'motherCm', label: 'Mother Height (cm)', type: 'number', default: 165, min: 120, max: 220, step: 1, unit: 'cm' }
    ],
    compute(v) {
      const f = num(v.fatherCm), m = num(v.motherCm);
      const estCm = v.sex === 'male' ? (f + m + 13) / 2 : (f + m - 13) / 2;
      const totIn = estCm / 2.54;
      const ft = Math.floor(totIn / 12), remIn = totIn % 12;
      return okResult(
        { label: 'Projected Adult Height', value: `${fmtNum(estCm, 1)} cm`, raw: estCm, unit: `${ft}' ${fmtNum(remIn, 1)}"` },
        [
          { label: 'Range (±8.5 cm)', value: `${fmtNum(estCm - 8.5, 1)} – ${fmtNum(estCm + 8.5, 1)} cm`, raw: estCm },
          { label: 'In Inches', value: `${fmtNum(totIn, 1)} in`, raw: totIn }
        ],
        []
      );
    }
  },
  {
    slug: 'conversion-calculator',
    name: 'Conversion Calculator',
    category: 'utilities',
    shortDesc: 'Quick everyday converter across length (m/ft/mi/km), temperature (°C/°F/K), and volume (L/gal).',
    keywords: ['unit converter', 'length', 'temperature', 'volume'],
    assumptions: 'Displays all common peer units simultaneously.',
    inputs: [
      { id: 'category', label: 'Measurement Type', type: 'select', default: 'length', options: [
        { value: 'length', label: 'Length (meters input)' },
        { value: 'temp', label: 'Temperature (°C input)' },
        { value: 'volume', label: 'Volume (Liters input)' }
      ]},
      { id: 'value', label: 'Input Value', type: 'number', default: 100, step: 1 }
    ],
    compute(v) {
      const x = num(v.value);
      if (v.category === 'temp') {
        const f = x * 9 / 5 + 32, k = x + 273.15;
        return okResult({ label: 'Fahrenheit', value: `${fmtNum(f, 2)} °F`, raw: f }, [
          { label: 'Kelvin', value: `${fmtNum(k, 2)} K`, raw: k },
          { label: 'Celsius', value: `${fmtNum(x, 2)} °C`, raw: x }
        ]);
      }
      if (v.category === 'volume') {
        return okResult({ label: 'US Gallons', value: `${fmtNum(x / 3.78541, 3)} gal`, raw: x / 3.78541 }, [
          { label: 'Milliliters', value: `${fmtInt(x * 1000)} mL`, raw: x * 1000 },
          { label: 'US Quarts', value: `${fmtNum(x * 1.05669, 2)} qt`, raw: x * 1.05669 },
          { label: 'US Fluid Oz', value: `${fmtNum(x * 33.814, 1)} fl oz`, raw: x * 33.814 }
        ]);
      }
      return okResult({ label: 'Feet', value: `${fmtNum(x * 3.28084, 3)} ft`, raw: x * 3.28084 }, [
        { label: 'Inches', value: `${fmtNum(x * 39.3701, 2)} in`, raw: x * 39.3701 },
        { label: 'Yards', value: `${fmtNum(x * 1.09361, 3)} yd`, raw: x * 1.09361 },
        { label: 'Kilometers', value: `${fmtNum(x / 1000, 4)} km`, raw: x / 1000 },
        { label: 'Miles', value: `${fmtNum(x / 1609.344, 4)} mi`, raw: x / 1609.344 }
      ]);
    }
  },
  {
    slug: 'gdp-calculator',
    name: 'GDP Calculator',
    category: 'utilities',
    shortDesc: 'Calculate Gross Domestic Product (GDP = C + I + G + (X − M)) using the expenditure approach.',
    keywords: ['macroeconomics', 'net exports', 'gdp per capita'],
    assumptions: 'Enter components in identical monetary units (e.g. billions of USD).',
    inputs: [
      { id: 'c', label: 'Consumption (C)', type: 'number', default: 18500, step: 100, unit: '$B' },
      { id: 'i', label: 'Investment (I)', type: 'number', default: 4800, step: 100, unit: '$B' },
      { id: 'g', label: 'Government Spending (G)', type: 'number', default: 4500, step: 100, unit: '$B' },
      { id: 'x', label: 'Exports (X)', type: 'number', default: 3000, step: 100, unit: '$B' },
      { id: 'm', label: 'Imports (M)', type: 'number', default: 3800, step: 100, unit: '$B' },
      { id: 'popM', label: 'Population (Millions)', type: 'number', default: 335, min: 0.01, step: 1, unit: 'M' }
    ],
    compute(v) {
      const nx = num(v.x) - num(v.m);
      const gdp = num(v.c) + num(v.i) + num(v.g) + nx;
      const perCapita = (gdp * 1e9) / (Math.max(0.01, num(v.popM)) * 1e6);
      return okResult(
        { label: 'Total GDP', value: `$${fmtNum(gdp, 1)}B`, raw: gdp },
        [
          { label: 'Net Exports (X − M)', value: `$${fmtNum(nx, 1)}B`, raw: nx },
          { label: 'GDP per Capita', value: fmtMoney(perCapita, '$', 0), raw: perCapita },
          { label: 'Consumption Share', value: fmtPct(gdp > 0 ? (num(v.c) / gdp) * 100 : 0, 1), raw: gdp > 0 ? (num(v.c) / gdp) * 100 : 0 }
        ],
        [],
        {
          type: 'bar',
          title: 'GDP Components ($B)',
          items: [
            { label: 'Consumption', value: num(v.c), color: COLORS[0] },
            { label: 'Investment', value: num(v.i), color: COLORS[1] },
            { label: 'Gov Spend', value: num(v.g), color: COLORS[2] },
            { label: 'Net Exports', value: nx, color: nx >= 0 ? COLORS[5] : COLORS[3] }
          ]
        }
      );
    }
  },
  {
    slug: 'shoe-size-conversion',
    name: 'Shoe Size Conversion',
    category: 'utilities',
    shortDesc: 'Convert shoe sizes between US Men, US Women, UK, EU, and foot length in centimeters.',
    keywords: ['us to eu', 'uk shoe size', 'foot length cm'],
    assumptions: 'Standard Brannock-style approximate conversions.',
    inputs: [
      { id: 'usMen', label: 'US Men’s Size', type: 'number', default: 10, min: 4, max: 18, step: 0.5 }
    ],
    compute(v) {
      const m = num(v.usMen);
      const usW = m + 1.5;
      const uk = m - 1;
      const eu = Math.round(m + 33);
      const cm = 22.8 + (m - 4) * 0.84;
      return okResult(
        { label: `EU Equivalent`, value: `EU ${eu}`, raw: eu },
        [
          { label: 'US Men', value: String(m), raw: m },
          { label: 'US Women', value: String(usW), raw: usW },
          { label: 'UK Size', value: String(uk), raw: uk },
          { label: 'Foot Length (approx.)', value: `${fmtNum(cm, 1)} cm`, raw: cm }
        ],
        []
      );
    }
  },
  {
    slug: 'bra-size-calculator',
    name: 'Bra Size Calculator',
    category: 'utilities',
    shortDesc: 'Estimate US/UK band and cup size from snug underbust and standing bust measurements.',
    keywords: ['band size', 'cup size', 'sizing chart'],
    assumptions: 'Uses modern snug-band US sizing (rounded to nearest even inch).',
    inputs: [
      { id: 'underbustIn', label: 'Underbust (Band, inches)', type: 'number', default: 32, min: 24, max: 54, step: 0.5, unit: 'in' },
      { id: 'bustIn', label: 'Full Bust (inches)', type: 'number', default: 36, min: 26, max: 68, step: 0.5, unit: 'in' }
    ],
    compute(v) {
      const rawBand = num(v.underbustIn);
      const band = Math.max(26, Math.round(rawBand / 2) * 2);
      const diff = Math.max(0, Math.round(num(v.bustIn) - band));
      const usCups = ['AA', 'A', 'B', 'C', 'D', 'DD/E', 'DDD/F', 'G', 'H', 'I', 'J', 'K'];
      const cup = usCups[clamp(diff, 0, usCups.length - 1)];
      const sisterDown = band > 28 ? `${band - 2}${usCups[clamp(diff + 1, 0, usCups.length - 1)]}` : '—';
      const sisterUp = `${band + 2}${usCups[clamp(diff - 1, 0, usCups.length - 1)]}`;
      return okResult(
        { label: 'Estimated US Size', value: `${band}${cup}`, raw: band, unit: `diff ${diff}"` },
        [
          { label: 'Sister Size (Smaller Band)', value: sisterDown, raw: band - 2 },
          { label: 'Sister Size (Larger Band)', value: sisterUp, raw: band + 2 },
          { label: 'EU Band Approx.', value: String(Math.round((rawBand * 2.54) / 5) * 5), raw: Math.round(rawBand * 2.54) }
        ],
        ['Brand sizing varies; sister sizes share identical cup volume.']
      );
    }
  },
  {
    slug: 'golf-handicap-calculator',
    name: 'Golf Handicap Calculator',
    category: 'utilities',
    shortDesc: 'Compute USGA-style score differential and estimated Handicap Index from your recent rounds.',
    keywords: ['usga', 'handicap index', 'course rating', 'slope'],
    assumptions: 'Differential = (Adjusted Score − Course Rating) × 113 / Slope Rating. Enter scores separated by commas.',
    inputs: [
      { id: 'scores', label: 'Gross Scores (comma separated)', type: 'text', default: '88, 84, 91, 86, 82' },
      { id: 'courseRating', label: 'Course Rating', type: 'number', default: 71.2, min: 55, max: 82, step: 0.1 },
      { id: 'slopeRating', label: 'Slope Rating', type: 'number', default: 125, min: 55, max: 155, step: 1 }
    ],
    compute(v) {
      const scores = parseNumberList(v.scores);
      if (!scores.length) return errResult('Enter at least one golf score.');
      const cr = num(v.courseRating), sr = Math.max(55, num(v.slopeRating));
      const diffs = scores.map(s => ((s - cr) * 113) / sr).sort((a, b) => a - b);
      const take = Math.max(1, Math.min(8, Math.ceil(diffs.length * 0.4)));
      const bestAvg = diffs.slice(0, take).reduce((a, b) => a + b, 0) / take;
      const index = Math.max(0, bestAvg);
      return okResult(
        { label: 'Est. Handicap Index', value: fmtNum(index, 1), raw: index },
        [
          { label: 'Best Differential', value: fmtNum(diffs[0], 1), raw: diffs[0] },
          { label: 'Average Score', value: fmtNum(scores.reduce((a, b) => a + b, 0) / scores.length, 1), raw: scores.reduce((a, b) => a + b, 0) / scores.length },
          { label: 'Rounds Used', value: `${take} of ${diffs.length}`, raw: take }
        ],
        []
      );
    }
  },
  {
    slug: 'dice-roller',
    name: 'Dice Roller',
    category: 'utilities',
    shortDesc: 'Roll any combination of RPG/board-game dice (d4, d6, d8, d10, d12, d20, d100) with modifier.',
    keywords: ['d20', 'rpg dice', 'dnd', 'random roll'],
    assumptions: 'Displays individual dice results, total sum, and expected average roll.',
    inputs: [
      { id: 'count', label: 'Number of Dice', type: 'number', default: 3, min: 1, max: 30, step: 1 },
      { id: 'sides', label: 'Sides per Die (dN)', type: 'select', default: '6', options: [
        { value: '4', label: 'd4' }, { value: '6', label: 'd6' }, { value: '8', label: 'd8' },
        { value: '10', label: 'd10' }, { value: '12', label: 'd12' }, { value: '20', label: 'd20' }, { value: '100', label: 'd100' }
      ]},
      { id: 'modifier', label: 'Flat Modifier (±)', type: 'number', default: 0, step: 1 }
    ],
    compute(v) {
      const n = clamp(Math.round(num(v.count)), 1, 30);
      const s = Math.max(2, Math.round(Number(v.sides) || 6));
      const mod = Math.round(num(v.modifier));
      const rolls = [];
      for (let i = 0; i < n; i++) rolls.push(1 + Math.floor(Math.random() * s));
      const sum = rolls.reduce((a, b) => a + b, 0) + mod;
      const avg = n * (s + 1) / 2 + mod;
      return okResult(
        { label: `Total (${n}d${s}${mod >= 0 ? (mod > 0 ? '+' + mod : '') : mod})`, value: String(sum), raw: sum },
        [
          { label: 'Individual Rolls', value: rolls.join(', '), raw: rolls[0] },
          { label: 'Expected Average', value: fmtNum(avg, 1), raw: avg },
          { label: 'Min / Max Possible', value: `${n + mod} / ${n * s + mod}`, raw: n * s + mod }
        ],
        ['Click Calculate again to re-roll!']
      );
    }
  },
  {
    slug: 'love-calculator',
    name: 'Love Calculator',
    category: 'utilities',
    shortDesc: 'Fun deterministic name compatibility percentage checker for two names.',
    keywords: ['compatibility', 'fun', 'couple score'],
    assumptions: 'Purely for entertainment! Uses a deterministic hash so the same pair always produces the same score.',
    inputs: [
      { id: 'name1', label: 'First Name', type: 'text', default: 'Alex' },
      { id: 'name2', label: 'Second Name', type: 'text', default: 'Jordan' }
    ],
    compute(v) {
      const a = String(v.name1 || '').trim().toLowerCase();
      const b = String(v.name2 || '').trim().toLowerCase();
      if (!a || !b) return errResult('Enter both names.');
      const key = [a, b].sort().join('::');
      const score = 40 + (simpleHash(key) % 61);
      const msg = score >= 90 ? 'Electric Soulmates!' : score >= 75 ? 'Amazing Chemistry!' : score >= 60 ? 'Strong Connection' : 'Curious Spark — Give It Time';
      return okResult(
        { label: 'Compatibility Score', value: `${score}%`, raw: score, unit: msg },
        [
          { label: 'Vibe Check', value: msg, raw: score }
        ],
        ['For fun only — real relationships are built on trust, communication, and kindness.']
      );
    }
  },
  {
    slug: 'tip-calculator',
    name: 'Tip Calculator',
    category: 'utilities',
    shortDesc: 'Calculate restaurant tip amount, total bill, and exact per-person split instantly.',
    keywords: ['bill split', 'gratuity', 'restaurant tip'],
    assumptions: 'Optional tip calculated on pre-tax subtotal.',
    inputs: [
      { id: 'bill', label: 'Bill Amount ($)', type: 'number', default: 120, min: 0, step: 1, unit: '$' },
      { id: 'tipPct', label: 'Tip Percentage (%)', type: 'number', default: 18, min: 0, max: 100, step: 1, unit: '%' },
      { id: 'people', label: 'Split Between (People)', type: 'number', default: 4, min: 1, max: 50, step: 1 }
    ],
    compute(v) {
      const bill = num(v.bill), tip = bill * (num(v.tipPct) / 100);
      const total = bill + tip, ppl = Math.max(1, Math.round(num(v.people)));
      return okResult(
        { label: 'Per Person Total', value: fmtMoney(total / ppl), raw: total / ppl },
        [
          { label: 'Tip Amount', value: fmtMoney(tip), raw: tip },
          { label: 'Total Bill (incl. Tip)', value: fmtMoney(total), raw: total },
          { label: 'Tip per Person', value: fmtMoney(tip / ppl), raw: tip / ppl }
        ],
        []
      );
    }
  },
  {
    slug: 'roman-numeral-converter',
    name: 'Roman Numeral Converter',
    category: 'utilities',
    shortDesc: 'Convert integers (1–3999) to Roman numerals or Roman numerals back to decimal integers.',
    keywords: ['roman', 'arabic', 'xiv', 'mmxxvi'],
    assumptions: 'Standard subtractive Roman numeral notation (1–3,999).',
    inputs: [
      { id: 'value', label: 'Number (1–3999) or Roman Numeral', type: 'text', default: '2026' }
    ],
    compute(v) {
      const s = String(v.value || '').trim().toUpperCase();
      if (/^\d+$/.test(s)) {
        let n = Number(s);
        if (n < 1 || n > 3999) return errResult('Integer must be between 1 and 3,999.');
        const orig = n;
        const map = [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
        let out = '';
        for (const [val, sym] of map) while (n >= val) { out += sym; n -= val; }
        return okResult({ label: 'Roman Numeral', value: out, raw: orig }, [{ label: 'Decimal', value: String(orig), raw: orig }], []);
      }
      if (/^[IVXLCDM]+$/.test(s)) {
        const vals = { I:1, V:5, X:10, L:50, C:100, D:500, M:1000 };
        let total = 0;
        for (let i = 0; i < s.length; i++) {
          const cur = vals[s[i]], next = vals[s[i + 1]] || 0;
          total += cur < next ? -cur : cur;
        }
        return okResult({ label: 'Decimal Value', value: String(total), raw: total }, [{ label: 'Roman Input', value: s, raw: total }], []);
      }
      return errResult('Enter a number (1–3999) or valid Roman numeral (I, V, X, L, C, D, M).');
    }
  }
];


/* ===== src/runtime.js ===== */
// Calcwise UI Runtime Controller + Built-in SVG Chart Engine + LocalStorage Persistence
const TOOLS = [].concat(
  TOOLS_REAL_ESTATE,
  TOOLS_LOANS_CREDIT,
  TOOLS_INVESTMENT_BUSINESS,
  TOOLS_RETIREMENT_TAX,
  TOOLS_FITNESS_HEALTH,
  TOOLS_MATH,
  TOOLS_UTILITIES_A,
  TOOLS_UTILITIES_B
);

const TOOL_MAP = new Map(TOOLS.map(t => [t.slug, t]));
const CAT_MAP = new Map(CATEGORIES.map(c => [c.id, c]));

const LS_THEME = 'calcwise_theme';
const LS_HISTORY = 'calcwise_history_v1';
const LS_POP = 'calcwise_popularity_v1';

const state = {
  category: 'all',
  query: '',
  activeSlug: null,
  lastResult: null,
  lastValues: null
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function readLS(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLS(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota/private mode errors
  }
}

function getDefaults(tool) {
  const out = {};
  for (const inp of tool.inputs || []) {
    out[inp.id] = inp.default;
  }
  return out;
}

function getHistory() {
  const arr = readLS(LS_HISTORY, []);
  return Array.isArray(arr) ? arr : [];
}

function saveHistoryItem(tool, values, result) {
  const list = getHistory();
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    slug: tool.slug,
    name: tool.name,
    category: tool.category,
    summary: `${result.primary.label}: ${result.primary.value}`,
    values: { ...values },
    timestamp: new Date().toISOString()
  };
  list.unshift(entry);
  writeLS(LS_HISTORY, list.slice(0, 60));
  updateHistoryBadge();
  showToast('Saved to History');
}

function deleteHistoryItem(id) {
  const list = getHistory().filter(item => item.id !== id);
  writeLS(LS_HISTORY, list);
  updateHistoryBadge();
  renderHistoryList();
}

function clearHistory() {
  writeLS(LS_HISTORY, []);
  updateHistoryBadge();
  renderHistoryList();
  showToast('History cleared');
}

function bumpPopularity(slug) {
  const pop = readLS(LS_POP, {});
  pop[slug] = (pop[slug] || 0) + 1;
  writeLS(LS_POP, pop);
}

function getPopularity() {
  return readLS(LS_POP, {});
}

// ---------- Zero-Dependency Inline SVG Chart Renderer ----------
function renderChartSVG(chart) {
  if (!chart || !Array.isArray(chart.items) || !chart.items.length) return '';
  const items = chart.items.filter(x => Number.isFinite(x.value));
  if (!items.length) return '';
  const titleHtml = chart.title ? `<div class="cw-chart-title">${esc(chart.title)}</div>` : '';

  if (chart.type === 'donut') {
    const posItems = items.filter(x => x.value > 0);
    const total = posItems.reduce((s, x) => s + x.value, 0);
    if (total <= 0) return '';
    const r = 64, cx = 86, cy = 86, sw = 24;
    const circ = 2 * Math.PI * r;
    let offset = 0;
    const slices = posItems.map((it, i) => {
      const frac = it.value / total;
      const len = frac * circ;
      const color = it.color || COLORS[i % COLORS.length];
      const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${esc(color)}" stroke-width="${sw}" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"><title>${esc(it.label)}: ${esc(fmtNum(it.value, 2))} (${esc(fmtPct(frac * 100, 1))})</title></circle>`;
      offset += len;
      return seg;
    }).join('');
    const legend = posItems.map((it, i) => {
      const pct = (it.value / total) * 100;
      const color = it.color || COLORS[i % COLORS.length];
      return `<div class="cw-legend-row"><span class="cw-legend-dot" style="background:${esc(color)}"></span><span class="cw-legend-label">${esc(it.label)}</span><span class="cw-legend-val">${esc(fmtNum(it.value, 2))} <em>(${esc(fmtPct(pct, 1))})</em></span></div>`;
    }).join('');
    return `<div class="cw-chart-card">${titleHtml}<div class="cw-donut-wrap"><svg class="cw-svg-donut" viewBox="0 0 172 172" role="img" aria-label="${esc(chart.title || 'Breakdown chart')}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--border)" stroke-width="${sw}"/>${slices}<text x="${cx}" y="${cy - 4}" text-anchor="middle" class="cw-donut-center-lbl">Total</text><text x="${cx}" y="${cy + 14}" text-anchor="middle" class="cw-donut-center-val">${esc(fmtNum(total, 0))}</text></svg><div class="cw-legend">${legend}</div></div></div>`;
  }

  if (chart.type === 'hbar') {
    const maxVal = Math.max(1e-9, ...items.map(x => Math.abs(x.value)));
    const rows = items.map((it, i) => {
      const pct = clamp((Math.abs(it.value) / maxVal) * 100, 2, 100);
      const color = it.color || COLORS[i % COLORS.length];
      return `<div class="cw-hbar-row"><div class="cw-hbar-head"><span>${esc(it.label)}</span><strong>${esc(fmtNum(it.value, 2))}</strong></div><div class="cw-hbar-track"><div class="cw-hbar-fill" style="width:${pct.toFixed(1)}%;background:${esc(color)}"></div></div></div>`;
    }).join('');
    return `<div class="cw-chart-card">${titleHtml}<div class="cw-hbar-list">${rows}</div></div>`;
  }

  if (chart.type === 'bar') {
    const W = 520, H = 200, padL = 16, padR = 16, padT = 26, padB = 34;
    const innerW = W - padL - padR, innerH = H - padT - padB;
    const maxV = Math.max(1e-9, ...items.map(x => Math.abs(x.value)));
    const slotW = innerW / items.length;
    const barW = Math.min(68, slotW * 0.62);
    const bars = items.map((it, i) => {
      const val = Math.max(0, it.value);
      const h = (val / maxV) * innerH;
      const x = padL + i * slotW + (slotW - barW) / 2;
      const y = padT + (innerH - h);
      const color = it.color || COLORS[i % COLORS.length];
      const lbl = String(it.label).length > 14 ? String(it.label).slice(0, 13) + '…' : it.label;
      return `<g><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" rx="6" fill="${esc(color)}"><title>${esc(it.label)}: ${esc(fmtNum(it.value, 2))}</title></rect><text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" class="cw-svg-val">${esc(fmtNum(it.value, 0))}</text><text x="${(x + barW / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" class="cw-svg-lbl">${esc(lbl)}</text></g>`;
    }).join('');
    return `<div class="cw-chart-card">${titleHtml}<svg class="cw-svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(chart.title || 'Bar chart')}"><line x1="${padL}" y1="${padT + innerH}" x2="${W - padR}" y2="${padT + innerH}" stroke="var(--border)" stroke-width="1"/>${bars}</svg></div>`;
  }

  if (chart.type === 'line') {
    const W = 540, H = 200, padL = 48, padR = 16, padT = 20, padB = 30;
    const innerW = W - padL - padR, innerH = H - padT - padB;
    const vals = items.map(x => x.value);
    const minV = Math.min(0, ...vals);
    const maxV = Math.max(minV + 1e-6, ...vals);
    const span = maxV - minV;
    const stepX = items.length > 1 ? innerW / (items.length - 1) : innerW;
    const coords = items.map((it, i) => ({
      x: padL + i * stepX,
      y: padT + innerH - ((it.value - minV) / span) * innerH,
      label: it.label,
      value: it.value
    }));
    const poly = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const area = `${coords[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} ${poly} ${coords[coords.length - 1].x.toFixed(1)},${(padT + innerH).toFixed(1)}`;
    const color = items[0].color || COLORS[0];
    const dots = coords.length <= 35 ? coords.map(c => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.2" fill="${esc(color)}"><title>${esc(c.label)}: ${esc(fmtNum(c.value, 2))}</title></circle>`).join('') : '';
    const midIdx = Math.floor((coords.length - 1) / 2);
    const xLbls = [coords[0], coords[midIdx], coords[coords.length - 1]]
      .filter((v, idx, arr) => arr.indexOf(v) === idx)
      .map(c => `<text x="${c.x.toFixed(1)}" y="${H - 10}" text-anchor="middle" class="cw-svg-lbl">${esc(c.label)}</text>`).join('');
    const yLbls = `<text x="${padL - 6}" y="${padT + 4}" text-anchor="end" class="cw-svg-lbl">${esc(fmtNum(maxV, 0))}</text><text x="${padL - 6}" y="${padT + innerH}" text-anchor="end" class="cw-svg-lbl">${esc(fmtNum(minV, 0))}</text>`;
    const grid = [0, 0.5, 1].map(f => {
      const gy = padT + innerH * f;
      return `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="var(--border)" stroke-dasharray="3 3" stroke-width="1"/>`;
    }).join('');
    return `<div class="cw-chart-card">${titleHtml}<svg class="cw-svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(chart.title || 'Line chart')}">${grid}<polygon points="${area}" fill="${esc(color)}" fill-opacity="0.14"/><polyline points="${poly}" fill="none" stroke="${esc(color)}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${dots}${yLbls}${xLbls}</svg></div>`;
  }
  return '';
}

function renderTableHTML(table) {
  if (!table || !Array.isArray(table.rows) || !table.rows.length) return '';
  const head = (table.columns || []).map(c => `<th>${esc(c)}</th>`).join('');
  const body = table.rows.map(r => `<tr>${r.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('');
  return `<div class="cw-table-card"><div class="cw-chart-title">${esc(table.title || 'Breakdown Table')}</div><div class="cw-table-scroll"><table class="cw-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div></div>`;
}

// ---------- UI Helpers ----------
function showToast(msg) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'cw-toast';
  el.textContent = msg;
  container.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 260);
  }, 2400);
}

function applyTheme(theme) {
  const t = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
  writeLS(LS_THEME, t);
  const icon = document.getElementById('theme-icon');
  if (icon) {
    icon.textContent = t === 'dark' ? '☀️' : '🌙';
  }
  const btn = document.getElementById('theme-toggle');
  if (btn) btn.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
}

function initTheme() {
  const saved = readLS(LS_THEME, null);
  if (saved === 'dark' || saved === 'light') {
    applyTheme(saved);
  } else {
    const prefersDark = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(prefersDark ? 'dark' : 'light');
  }
}

function updateHistoryBadge() {
  const badge = document.getElementById('history-count');
  const count = getHistory().length;
  if (badge) {
    badge.textContent = String(count);
    badge.style.display = count > 0 ? 'inline-flex' : 'none';
  }
}

function renderCategoryNav() {
  const nav = document.getElementById('category-nav');
  if (!nav) return;
  const allBtn = `<button type="button" class="cw-pill${state.category === 'all' ? ' active' : ''}" data-cat="all">All Calculators <span class="cw-pill-count">${TOOLS.length}</span></button>`;
  const catBtns = CATEGORIES.map(c => {
    const actualCount = TOOLS.filter(t => t.category === c.id).length;
    return `<button type="button" class="cw-pill${state.category === c.id ? ' active' : ''}" data-cat="${esc(c.id)}">${esc(c.shortName)} <span class="cw-pill-count">${actualCount}</span></button>`;
  }).join('');
  nav.innerHTML = allBtn + catBtns;
  nav.querySelectorAll('[data-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.category = btn.getAttribute('data-cat');
      if (state.activeSlug) navigateHome();
      renderCategoryNav();
      renderToolGrid();
    });
  });
}

function getFilteredTools() {
  const q = state.query.trim().toLowerCase();
  const pop = getPopularity();
  return TOOLS.filter(t => {
    if (state.category !== 'all' && t.category !== state.category) return false;
    if (!q) return true;
    const hay = `${t.name} ${t.shortDesc} ${t.slug} ${(t.keywords || []).join(' ')} ${(CAT_MAP.get(t.category) || {}).name || ''}`.toLowerCase();
    return q.split(/\s+/).every(tok => hay.includes(tok));
  }).sort((a, b) => {
    const diff = (pop[b.slug] || 0) - (pop[a.slug] || 0);
    if (diff !== 0 && !q) return diff;
    return 0;
  });
}

function renderToolGrid() {
  const grid = document.getElementById('tool-grid');
  const meta = document.getElementById('results-meta');
  const empty = document.getElementById('empty-state');
  const clearBtn = document.getElementById('clear-search-btn');
  if (!grid) return;

  if (clearBtn) clearBtn.style.display = state.query ? 'inline-flex' : 'none';
  const filtered = getFilteredTools();
  const catObj = CAT_MAP.get(state.category);
  if (meta) {
    meta.textContent = state.query
      ? `Showing ${filtered.length} result${filtered.length === 1 ? '' : 's'} for “${state.query}”`
      : (catObj ? `${catObj.name} — ${filtered.length} calculators` : `All ${filtered.length} free calculators`);
  }
  if (!filtered.length) {
    grid.innerHTML = '';
    if (empty) empty.style.display = 'block';
    return;
  }
  if (empty) empty.style.display = 'none';
  const pop = getPopularity();
  grid.innerHTML = filtered.map(t => {
    const cat = CAT_MAP.get(t.category) || { shortName: t.category, color: '#2563eb', icon: '' };
    const uses = pop[t.slug] || 0;
    return `<a href="#${esc(t.slug)}" class="cw-card" data-slug="${esc(t.slug)}">
      <div class="cw-card-top">
        <span class="cw-card-icon" style="color:${esc(cat.color)};background:${esc(cat.color)}18"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${cat.icon}</svg></span>
        <span class="cw-card-cat">${esc(cat.shortName)}</span>
      </div>
      <h3 class="cw-card-title">${esc(t.name)}</h3>
      <p class="cw-card-desc">${esc(t.shortDesc)}</p>
      <div class="cw-card-foot">
        <span class="cw-card-cta">Open calculator →</span>
        ${uses > 0 ? `<span class="cw-card-uses">${uses} run${uses === 1 ? '' : 's'}</span>` : ''}
      </div>
    </a>`;
  }).join('');
}

function buildInputHTML(inp, val) {
  const unitBadge = inp.unit ? `<span class="cw-input-unit">${esc(inp.unit)}</span>` : '';
  const help = inp.help ? `<span class="cw-input-help">${esc(inp.help)}</span>` : '';
  const fid = `cw-inp-${esc(inp.id)}`;
  if (inp.type === 'select') {
    const opts = (inp.options || []).map(o => `<option value="${esc(o.value)}"${String(o.value) === String(val) ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
    return `<div class="cw-field"><label for="${fid}">${esc(inp.label)}</label><select id="${fid}" name="${esc(inp.id)}" class="cw-control">${opts}</select>${help}</div>`;
  }
  if (inp.type === 'textarea') {
    return `<div class="cw-field cw-field-full"><label for="${fid}">${esc(inp.label)}</label><textarea id="${fid}" name="${esc(inp.id)}" class="cw-control cw-textarea" rows="3">${esc(val)}</textarea>${help}</div>`;
  }
  if (inp.type === 'checkbox') {
    return `<div class="cw-field cw-field-check"><label for="${fid}" class="cw-check-label"><input type="checkbox" id="${fid}" name="${esc(inp.id)}"${val ? ' checked' : ''}/><span>${esc(inp.label)}</span></label>${help}</div>`;
  }
  const typeAttr = inp.type === 'date' || inp.type === 'time' || inp.type === 'text' ? inp.type : 'number';
  const numAttrs = typeAttr === 'number'
    ? `${inp.min !== undefined ? ` min="${inp.min}"` : ''}${inp.max !== undefined ? ` max="${inp.max}"` : ''}${inp.step !== undefined ? ` step="${inp.step}"` : ' step="any"'}`
    : '';
  return `<div class="cw-field"><label for="${fid}">${esc(inp.label)}</label><div class="cw-input-wrap${unitBadge ? ' has-unit' : ''}"><input type="${typeAttr}" id="${fid}" name="${esc(inp.id)}" class="cw-control" value="${esc(val)}"${numAttrs}/>${unitBadge}</div>${help}</div>`;
}

function buildKeypadHTML(mode) {
  const keys = mode === 'keypad-sci'
    ? ['(', ')', 'C', '⌫', 'sin(', 'cos(', 'tan(', '^', 'sqrt(', 'ln(', 'log(', 'pi', '7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '!', '+', 'e', '%', '=', 'ANS']
    : ['(', ')', 'C', '⌫', '7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '%', '+'];
  return `<div class="cw-keypad${mode === 'keypad-sci' ? ' sci' : ''}" id="cw-keypad">${keys.map(k => `<button type="button" class="cw-key${k === '=' ? ' primary' : k === 'C' ? ' danger' : ''}" data-key="${esc(k)}">${esc(k)}</button>`).join('')}</div>`;
}

function readFormValues(tool, form) {
  const vals = {};
  for (const inp of tool.inputs || []) {
    const el = form.elements[inp.id];
    if (!el) { vals[inp.id] = inp.default; continue; }
    if (inp.type === 'checkbox') vals[inp.id] = !!el.checked;
    else if (inp.type === 'number') vals[inp.id] = el.value === '' ? inp.default : parseFloat(el.value);
    else vals[inp.id] = el.value;
  }
  return vals;
}

function renderResultHTML(result) {
  if (!result) return '';
  if (result.error) {
    return `<div class="cw-error-box" role="alert"><strong>Check inputs:</strong> ${esc(result.error)}</div>`;
  }
  const metricsHtml = (result.metrics || []).length
    ? `<div class="cw-metrics-grid">${result.metrics.map(m => `<div class="cw-metric"><div class="cw-metric-lbl">${esc(m.label)}</div><div class="cw-metric-val">${esc(m.value)}</div></div>`).join('')}</div>`
    : '';
  const detailsHtml = (result.details || []).length
    ? `<div class="cw-details-box">${result.details.map(d => `<div class="cw-detail-line">${esc(d)}</div>`).join('')}</div>`
    : '';
  return `<div class="cw-primary-result">
      <div class="cw-primary-lbl">${esc(result.primary.label)}</div>
      <div class="cw-primary-val">${esc(result.primary.value)}</div>
      ${result.primary.unit ? `<div class="cw-primary-unit">${esc(result.primary.unit)}</div>` : ''}
    </div>
    ${metricsHtml}
    ${detailsHtml}
    ${renderChartSVG(result.chart)}
    ${renderTableHTML(result.table)}`;
}

function openTool(slug, customValues = null) {
  const tool = TOOL_MAP.get(slug);
  const ws = document.getElementById('tool-workspace');
  const catalog = document.getElementById('catalog-section');
  if (!tool || !ws) {
    navigateHome();
    return;
  }
  state.activeSlug = slug;
  bumpPopularity(slug);
  if (catalog) catalog.style.display = 'none';
  ws.style.display = 'block';

  const cat = CAT_MAP.get(tool.category) || { name: tool.category, shortName: tool.category, color: '#2563eb' };
  const initialVals = customValues ? { ...getDefaults(tool), ...customValues } : getDefaults(tool);
  const related = TOOLS.filter(t => t.category === tool.category && t.slug !== tool.slug).slice(0, 6);

  ws.innerHTML = `
    <div class="cw-ws-bar">
      <button type="button" id="back-to-catalog-btn" class="cw-btn cw-btn-ghost">← All Calculators</button>
      <div class="cw-ws-crumb"><span style="color:${esc(cat.color)}">●</span> ${esc(cat.name)}</div>
    </div>
    <div class="cw-ws-header">
      <h1>${esc(tool.name)}</h1>
      <p class="cw-ws-desc">${esc(tool.shortDesc)}</p>
    </div>
    <div class="cw-ws-grid">
      <section class="cw-panel cw-panel-inputs">
        <form id="cw-tool-form" novalidate>
          <div class="cw-fields-grid">${(tool.inputs || []).map(i => buildInputHTML(i, initialVals[i.id])).join('')}</div>
          ${tool.ui && tool.ui.startsWith('keypad') ? buildKeypadHTML(tool.ui) : ''}
          <div class="cw-form-actions">
            <button type="submit" class="cw-btn cw-btn-primary">Calculate</button>
            <button type="button" id="cw-reset-btn" class="cw-btn cw-btn-secondary">Reset Defaults</button>
          </div>
        </form>
        ${tool.assumptions ? `<p class="cw-assumptions"><strong>Formula & Assumptions:</strong> ${esc(tool.assumptions)}</p>` : ''}
      </section>
      <section class="cw-panel cw-panel-results">
        <div class="cw-res-toolbar">
          <span class="cw-res-title">Results</span>
          <div class="cw-res-actions">
            <button type="button" id="cw-save-btn" class="cw-btn cw-btn-sm">Save</button>
            <button type="button" id="cw-copy-btn" class="cw-btn cw-btn-sm">Copy</button>
            <button type="button" id="cw-share-btn" class="cw-btn cw-btn-sm">Share</button>
            <button type="button" id="cw-print-btn" class="cw-btn cw-btn-sm">Print</button>
          </div>
        </div>
        <div id="cw-results-area"></div>
      </section>
    </div>
    ${related.length ? `<section class="cw-related"><h2>Related ${esc(cat.shortName)} Calculators</h2><div class="cw-related-grid">${related.map(r => `<a href="#${esc(r.slug)}" class="cw-related-link">${esc(r.name)} →</a>`).join('')}</div></section>` : ''}
  `;

  const form = document.getElementById('cw-tool-form');
  const resultsArea = document.getElementById('cw-results-area');

  const runCalc = () => {
    const vals = readFormValues(tool, form);
    const res = tool.compute(vals);
    state.lastValues = vals;
    state.lastResult = res;
    resultsArea.innerHTML = renderResultHTML(res);
  };

  runCalc();

  form.addEventListener('submit', e => {
    e.preventDefault();
    runCalc();
  });

  // Live recalculation (skip for random tools so typing doesn't rapidly jitter)
  const isRandom = tool.slug === 'random-number-generator' || tool.slug === 'dice-roller' || tool.slug === 'password-generator';
  if (!isRandom) {
    form.addEventListener('input', runCalc);
    form.addEventListener('change', runCalc);
  }

  const kp = document.getElementById('cw-keypad');
  if (kp) {
    kp.addEventListener('click', e => {
      const btn = e.target.closest('[data-key]');
      if (!btn) return;
      const key = btn.getAttribute('data-key');
      const exprInput = form.elements.expression;
      if (!exprInput) return;
      if (key === 'C') exprInput.value = '';
      else if (key === '⌫') exprInput.value = exprInput.value.slice(0, -1);
      else if (key === '=') { runCalc(); return; }
      else if (key === 'ANS') {
        if (state.lastResult && Number.isFinite(state.lastResult.primary.raw)) {
          exprInput.value += String(roundTo(state.lastResult.primary.raw, 6));
        }
      } else {
        exprInput.value += key;
      }
      runCalc();
    });
  }

  document.getElementById('back-to-catalog-btn')?.addEventListener('click', navigateHome);
  document.getElementById('cw-reset-btn')?.addEventListener('click', () => {
    const defs = getDefaults(tool);
    for (const inp of tool.inputs || []) {
      const el = form.elements[inp.id];
      if (!el) continue;
      if (inp.type === 'checkbox') el.checked = !!defs[inp.id];
      else el.value = defs[inp.id];
    }
    runCalc();
    showToast('Inputs reset to defaults');
  });
  document.getElementById('cw-save-btn')?.addEventListener('click', () => {
    if (state.lastResult && !state.lastResult.error) saveHistoryItem(tool, state.lastValues, state.lastResult);
  });
  document.getElementById('cw-copy-btn')?.addEventListener('click', () => {
    if (!state.lastResult || state.lastResult.error) return;
    const lines = [
      `${tool.name} — Calcwise`,
      `${state.lastResult.primary.label}: ${state.lastResult.primary.value}`,
      ...(state.lastResult.metrics || []).map(m => `${m.label}: ${m.value}`)
    ];
    const txt = state.lastResult.copyText || lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => showToast('Results copied!')).catch(() => fallbackCopy(txt));
    } else fallbackCopy(txt);
  });
  document.getElementById('cw-share-btn')?.addEventListener('click', () => {
    const url = `${location.href.split('#')[0]}#${tool.slug}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => showToast('Share link copied!')).catch(() => fallbackCopy(url));
    } else fallbackCopy(url);
  });
  document.getElementById('cw-print-btn')?.addEventListener('click', () => {
    if (typeof window.print === 'function') window.print();
  });

  if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0, behavior: 'smooth' });
  document.title = `${tool.name} | Calcwise`;
}

function fallbackCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('Copied to clipboard!');
  } catch {
    showToast('Unable to copy automatically');
  }
}

function navigateHome() {
  state.activeSlug = null;
  const ws = document.getElementById('tool-workspace');
  const catalog = document.getElementById('catalog-section');
  if (ws) { ws.style.display = 'none'; ws.innerHTML = ''; }
  if (catalog) catalog.style.display = 'block';
  if (location.hash) {
    try { history.pushState(null, '', location.pathname + location.search); }
    catch { location.hash = ''; }
  }
  document.title = 'Calcwise — 204 Free Online Calculators';
  renderToolGrid();
}

function renderHistoryList() {
  const listEl = document.getElementById('history-list');
  if (!listEl) return;
  const items = getHistory();
  if (!items.length) {
    listEl.innerHTML = '<div class="cw-history-empty">No saved calculations yet. Open any calculator and click <strong>Save</strong> to store it here locally.</div>';
    return;
  }
  listEl.innerHTML = items.map(it => {
    const d = new Date(it.timestamp);
    const when = Number.isNaN(d.getTime()) ? '' : d.toLocaleString();
    return `<div class="cw-history-item">
      <div class="cw-history-info">
        <div class="cw-history-name">${esc(it.name)}</div>
        <div class="cw-history-sum">${esc(it.summary)}</div>
        <div class="cw-history-time">${esc(when)}</div>
      </div>
      <div class="cw-history-btns">
        <button type="button" class="cw-btn cw-btn-sm cw-btn-primary" data-restore="${esc(it.id)}">Restore</button>
        <button type="button" class="cw-btn cw-btn-sm cw-btn-ghost" data-del="${esc(it.id)}" aria-label="Delete saved item">✕</button>
      </div>
    </div>`;
  }).join('');
  listEl.querySelectorAll('[data-restore]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-restore');
      const item = getHistory().find(x => x.id === id);
      if (item) {
        closeHistoryDialog();
        location.hash = `#${item.slug}`;
        openTool(item.slug, item.values);
      }
    });
  });
  listEl.querySelectorAll('[data-del]').forEach(btn => {
    btn.addEventListener('click', () => deleteHistoryItem(btn.getAttribute('data-del')));
  });
}

function openHistoryDialog() {
  const dlg = document.getElementById('history-dialog');
  if (!dlg) return;
  renderHistoryList();
  if (typeof dlg.showModal === 'function') {
    if (!dlg.open) dlg.showModal();
  } else {
    dlg.setAttribute('open', '');
    dlg.classList.add('open');
  }
}

function closeHistoryDialog() {
  const dlg = document.getElementById('history-dialog');
  if (!dlg) return;
  if (typeof dlg.close === 'function' && dlg.open) dlg.close();
  else {
    dlg.removeAttribute('open');
    dlg.classList.remove('open');
  }
}

function handleHashChange() {
  const slug = String(location.hash || '').replace(/^#\/?/, '').trim();
  if (slug && TOOL_MAP.has(slug)) {
    openTool(slug);
  } else if (!slug) {
    state.activeSlug = null;
    const ws = document.getElementById('tool-workspace');
    const catalog = document.getElementById('catalog-section');
    if (ws) { ws.style.display = 'none'; ws.innerHTML = ''; }
    if (catalog) catalog.style.display = 'block';
    renderToolGrid();
  }
}

function init() {
  if (typeof document === 'undefined') return;
  initTheme();
  updateHistoryBadge();
  renderCategoryNav();

  const search = document.getElementById('tool-search');
  if (search) {
    search.addEventListener('input', () => {
      state.query = search.value;
      if (state.activeSlug) {
        const ws = document.getElementById('tool-workspace');
        const catalog = document.getElementById('catalog-section');
        state.activeSlug = null;
        if (ws) { ws.style.display = 'none'; ws.innerHTML = ''; }
        if (catalog) catalog.style.display = 'block';
      }
      renderToolGrid();
    });
  }

  document.getElementById('clear-search-btn')?.addEventListener('click', () => {
    state.query = '';
    if (search) { search.value = ''; search.focus(); }
    renderToolGrid();
  });

  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  document.getElementById('home-link')?.addEventListener('click', e => {
    e.preventDefault();
    state.category = 'all';
    state.query = '';
    if (search) search.value = '';
    renderCategoryNav();
    navigateHome();
  });

  document.getElementById('history-open-btn')?.addEventListener('click', openHistoryDialog);
  document.getElementById('history-close-btn')?.addEventListener('click', closeHistoryDialog);
  document.getElementById('history-clear-btn')?.addEventListener('click', clearHistory);

  const dlg = document.getElementById('history-dialog');
  if (dlg) {
    dlg.addEventListener('click', e => {
      if (e.target === dlg) closeHistoryDialog();
    });
  }

  window.addEventListener('hashchange', handleHashChange);
  const countLbl = document.getElementById('tool-count-label');
  if (countLbl) countLbl.textContent = String(TOOLS.length);

  handleHashChange();
  if (!state.activeSlug) renderToolGrid();
}

// Public API exposed ONLY as window.Calcwise
const CalcwiseAPI = {
  version: '1.0.0',
  categories: CATEGORIES,
  tools: TOOLS,
  getTool(slug) { return TOOL_MAP.get(slug) || null; },
  getDefaults,
  run(slug, values) {
    const t = TOOL_MAP.get(slug);
    if (!t) return errResult(`Unknown calculator: ${slug}`);
    return t.compute({ ...getDefaults(t), ...(values || {}) });
  },
  openTool,
  navigateHome,
  renderChartSVG,
  init
};

if (typeof window !== 'undefined') {
  window.Calcwise = CalcwiseAPI;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
}

if (typeof globalScope !== 'undefined' && !globalScope.Calcwise) {
  globalScope.Calcwise = CalcwiseAPI;
}
})(typeof window !== 'undefined' ? window : globalThis);
