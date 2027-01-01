'use strict';
(() => {
const mjs_core_dates_js = (() => {
// 日付と学年。すべて端末の時刻（ローカル）で数える。
function dayKey(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function parseDay(key) { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); }
function addDays(key, n) { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n)); }
function daysBetween(a, b) { return Math.round((parseDay(b) - parseDay(a)) / 86400000); }
function schoolYear(key) { const [y, m] = key.split('-').map(Number); return m >= 4 ? y : y - 1; }
/** 4月=0 … 3月=11 */
function monthPos(m) { return (m + 8) % 12; }
function gradeOf(kid, key) { return Math.min(6, Math.max(1, schoolYear(key) - kid.entry + 1)); }
function entryForGrade(grade, key) { return schoolYear(key) - grade + 1; }

return { dayKey, parseDay, addDays, daysBetween, schoolYear, monthPos, gradeOf, entryForGrade };
})();
const mjs_core_number_js = (() => {
// 分数のまま計算する小さな数の道具（0.1+0.2 のようなずれを出さない）。
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; }
function lcm(a, b) { return a / gcd(a, b) * b; }
function frac(n, d = 1) { if (!d) return null; if (d < 0) { n = -n; d = -d; } const g = gcd(n, d) || 1; return { n: n / g, d: d / g }; }
function toHalf(s) {
  return String(s).replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[−ー–]/g, '-').replace(/　/g, ' ');
}
/** "12" "0.25" "1,200" "3/4" "1と1/6" を読む。読めなければ null。raw は約分前の分子と分母 */
function parseNum(s) {
  let t = toHalf(s).replace(/[,\s]/g, '');
  let sign = 1;
  if (t[0] === '-') { sign = -1; t = t.slice(1); }
  let m;
  if ((m = /^(\d+)と(\d+)\/(\d+)$/.exec(t))) {
    const w = +m[1], n = +m[2], d = +m[3]; if (!d) return null;
    return { ...frac(sign * (w * d + n), d), raw: { w, n, d } };
  }
  if ((m = /^(\d+)\/(\d+)$/.exec(t))) { if (!+m[2]) return null; return { ...frac(sign * +m[1], +m[2]), raw: { w: 0, n: +m[1], d: +m[2] } }; }
  if ((m = /^(\d*)(?:\.(\d*))?$/.exec(t)) && (m[1] || m[2])) {
    const k = (m[2] || '').length, d = 10 ** k;
    return frac(sign * Number((m[1] || '0') + (m[2] || '')), d);
  }
  return null;
}
const eq = (a, b) => !!a && !!b && a.n === b.n && a.d === b.d;
const add = (a, b) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
const mul = (a, b) => frac(a.n * b.n, a.d * b.d);
const div = (a, b) => frac(a.n * b.d, a.d * b.n);
/** 四則とかっこの式を計算する（点検の道具の check 用） */
function evalExpr(src) {
  const s = toHalf(src).replace(/×/g, '*').replace(/÷/g, '/').replace(/\s/g, '');
  let i = 0;
  const fail = () => { throw new Error('式が読めない: ' + src); };
  const atom = () => {
    if (s[i] === '-') { i++; const v = atom(); return frac(-v.n, v.d); }
    if (s[i] === '(') { i++; const v = sum(); if (s[i++] !== ')') fail(); return v; }
    const m = /^\d+(\.\d+)?/.exec(s.slice(i)); if (!m) fail(); i += m[0].length; return parseNum(m[0]);
  };
  const prod = () => { let v = atom(); while (s[i] === '*' || s[i] === '/') { const o = s[i++], w = atom(); v = o === '*' ? mul(v, w) : div(v, w); if (!v) fail(); } return v; };
  const sum = () => { let v = prod(); while (s[i] === '+' || s[i] === '-') { const o = s[i++], w = prod(); v = o === '+' ? add(v, w) : sub(v, w); } return v; };
  const v = sum(); if (i !== s.length) fail(); return v;
}
/** 小数で書けるなら小数、だめなら分数の文字にする */
function showNum(v) {
  let d = v.d; while (d % 2 === 0) d /= 2; while (d % 5 === 0) d /= 5;
  if (d === 1) return String(Number((v.n / v.d).toFixed(10)));
  return `${v.n}/${v.d}`;
}

return { gcd, lcm, frac, toHalf, parseNum, eq, add, sub, mul, div, evalExpr, showNum };
})();
const mjs_core_generators_js = (() => {
// 計算練習を作る。同じ種（seed）からは必ず同じ問題ができるので、まちがい直しでも同じ問題を出せる。
const { frac, add, sub, mul, div, lcm, gcd, showNum } = mjs_core_number_js;

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const int = (r, [lo, hi]) => lo + Math.floor(r() * (hi - lo + 1));
/** 条件に合うまで引き直す。どうしても合わない範囲なら、点検の道具で気づけるようにエラーにする */
function until(make, ok, name) { for (let i = 0; i < 2000; i++) { const v = make(); if (ok(v)) return v; } throw new Error(`generator ${name}: この範囲では問題が作れない`); }
const F = v => v.d === 1 ? String(v.n) : `${v.n}/${v.d}`;
const B = v => v.d === 1 ? String(v.n) : `{${v.n}/${v.d}}`;
const within = (v, range) => !range || (v >= range[0] && v <= range[1]);

function addLow(a, b) { // さくらんぼ計算の言葉
  const big = Math.max(a, b), small = Math.min(a, b), need = 10 - big;
  if (big < 10 && a + b > 10) return { hints: [`${big}は あと いくつで 10に なるかな？`, `${small}を ${need}と ${small - need}に わけよう。`], explain: `${big}は あと ${need}で 10。${small}を ${need}と ${small - need}に わける。\n${big}＋${need}＝10、10と ${small - need}で ${a + b}。` };
  if (a + b <= 10) return { hints: [`${big}の つぎから、${small}かい かぞえて すすもう。`, `${big}こに ${small}こ ふえると いくつかな？`], explain: `${big}に ${small}を たすと ${a + b}。` };
  if (a > 9 && b > 9 && a + b < 100 && a % 10 + b % 10 > 9) { const o = a % 10 + b % 10, x = Math.floor(a / 10), y = Math.floor(b / 10); return { hints: ['一のくらいから じゅんに たそう。', `一のくらいは ${a % 10}＋${b % 10}＝${o}。十のくらいに 1を くり上げるよ。`], explain: `一のくらいは ${a % 10}＋${b % 10}＝${o}。${o % 10}を かいて、1を くり上げる。\n十のくらいは 1＋${x}＋${y}＝${1 + x + y}。だから ${a + b}。` }; }
  return { hints: ['10の まとまりと ばらに わけて かんがえよう。', `${big}から ${small} ふえると いくつかな？`], explain: `${big}に ${small}を たすと ${a + b}。` };
}
function subLow(a, b) {
  if (a > 10 && a < 20 && b < 10 && b > a - 10) { const o = a - 10; return { hints: [`${a}を 10と ${o}に わけよう。`, `10から ${b}を ひくと いくつ？ のこった ${o}も たすよ。`], explain: `${a}を 10と ${o}に わける。10−${b}＝${10 - b}。\n${10 - b}＋${o}＝${a - b}。` }; }
  if (a <= 10) return { hints: [`${a}から、${b}かい かぞえて もどろう。`, `${b}に いくつ たすと ${a}に なるかな？`], explain: `${a}から ${b}を とると ${a - b}。\nたしかめ：${a - b}＋${b}＝${a}。` };
  return { hints: ['おなじ くらいどうしで ひこう。', a > 20 && b < 10 && a % 10 >= b ? `10の たばは そのまま。${a % 10}から ${b}を ひこう。` : `${b}に いくつ たすと ${a}に なるかな？`], explain: `${a}から ${b}を とると ${a - b}。\nたしかめ：${a - b}＋${b}＝${a}。` };
}
const carry = (a, b) => (a % 10) + (b % 10) >= 10;
const borrow = (a, b) => (a % 10) < (b % 10);
/** けた数 k の小数。最後のけたは 0 にしない */
const dec = (r, range, k, name) => k ? until(() => frac(int(r, [Math.ceil(range[0] * 10 ** k), Math.floor(range[1] * 10 ** k)]), 10 ** k), v => v.d > 10 ** (k - 1) && (10 ** k) % v.d === 0 && Math.round(v.n * 10 ** k / v.d) % 10 !== 0, name) : frac(int(r, range));
const S = v => showNum(v);
const places = v => (S(v).split('.')[1] || '').length;

const GENERATORS = {
  // {a:[1,9], b:[1,9], sum:[11,18], carry:true}
  add: (p, r) => { const [a, b] = until(() => [int(r, p.a), int(r, p.b)], ([a, b]) => within(a + b, p.sum) && (p.carry == null || carry(a, b) === p.carry), 'add'); return { prompt: `${a} ＋ ${b} ＝`, answer: String(a + b), check: `${a}+${b}`, ...addLow(a, b) }; },
  // {a:[11,18], b:[2,9], diff:[1,9], borrow:true}
  sub: (p, r) => { const [a, b] = until(() => [int(r, p.a), int(r, p.b)], ([a, b]) => a >= b && within(a - b, p.diff) && (p.borrow == null || borrow(a, b) === p.borrow), 'sub'); return { prompt: `${a} − ${b} ＝`, answer: String(a - b), check: `${a}-${b}`, ...subLow(a, b) }; },
  // 3つの数 {a,b,c, ops:["+","-"], result:[0,20]}
  three: (p, r) => {
    const v = until(() => { const a = int(r, p.a), b = int(r, p.b), c = int(r, p.c), o1 = p.ops[int(r, [0, p.ops.length - 1])], o2 = p.ops[int(r, [0, p.ops.length - 1])]; const m = o1 === '+' ? a + b : a - b; return { a, b, c, o1, o2, m, t: o2 === '+' ? m + c : m - c }; }, v => v.m >= 0 && v.t >= 0 && within(v.t, p.result), 'three');
    const s = o => o === '+' ? '＋' : '−';
    return { prompt: `${v.a} ${s(v.o1)} ${v.b} ${s(v.o2)} ${v.c} ＝`, answer: String(v.t), check: `${v.a}${v.o1}${v.b}${v.o2}${v.c}`, hints: ['まえから じゅんばんに けいさんしよう。', `さきに ${v.a}${s(v.o1)}${v.b}。こたえは ${v.m}。`], explain: `${v.a}${s(v.o1)}${v.b}＝${v.m}。\n${v.m}${s(v.o2)}${v.c}＝${v.t}。` };
  },
  // かけ算（九九・整数） {a:[2,9], b:[1,9]}
  mul: (p, r) => { const a = int(r, p.a), b = int(r, p.b); return { prompt: `${a} × ${b} ＝`, answer: String(a * b), check: `${a}*${b}`, hints: [`${a}の だんを となえてみよう。`, `${a}×${b - 1}＝${a * (b - 1)}。あと ${a} ふえるよ。`], explain: `${a}が ${b}こぶんで ${a * b}。` }; },
  // わり算 {b:[2,9], q:[2,9], remainder:true} あまりありは答えが2つになる
  div: (p, r) => { const b = int(r, p.b), q = int(r, p.q), m = p.remainder ? int(r, [1, b - 1]) : 0, a = b * q + m; return m ? { prompt: `${a} ÷ ${b} ＝`, answer: [String(q), String(m)], unit: [' あまり ', ''], hints: [`${b}の段で、${a}をこえない一番大きい数は？`, `${b}×${q}＝${b * q}`], explain: `${b}×${q}＝${b * q}、${a}−${b * q}＝${m}。だから ${q} あまり ${m}。` } : { prompt: `${a} ÷ ${b} ＝`, answer: String(q), check: `${a}/${b}`, hints: [`${b}の段で考えよう。`, `${b}×□＝${a}`], explain: `${b}×${q}＝${a} だから、答えは ${q}。` }; },
  // 小数のたし算・ひき算 {a:[1,9], b:[1,9], da:1, db:2}
  'dec-add': (p, r) => { const a = dec(r, p.a, p.da, 'dec-add'), b = dec(r, p.b, p.db, 'dec-add'), v = add(a, b); return { prompt: `${S(a)} ＋ ${S(b)} ＝`, answer: S(v), check: `${S(a)}+${S(b)}`, hints: ['小数点の{位置|いち}をそろえて書こう。', '同じ{位|くらい}どうしをたそう。'], explain: `小数点をそろえて、同じ{位|くらい}どうしをたすと ${S(v)}。` }; },
  'dec-sub': (p, r) => { const [a, b] = until(() => [dec(r, p.a, p.da, 'dec-sub'), dec(r, p.b, p.db, 'dec-sub')], ([a, b]) => sub(a, b).n > 0, 'dec-sub'), v = sub(a, b); return { prompt: `${S(a)} − ${S(b)} ＝`, answer: S(v), check: `${S(a)}-${S(b)}`, hints: ['小数点の{位置|いち}をそろえて書こう。', 'けたが足りない所は 0 があると考えよう。'], explain: `小数点をそろえて、同じ{位|くらい}どうしをひくと ${S(v)}。` }; },
  // 小数のかけ算 {a:[1,9], da:1, b:[1,9], db:1}
  'dec-mul': (p, r) => { const a = dec(r, p.a, p.da, 'dec-mul'), b = dec(r, p.b, p.db, 'dec-mul'), v = mul(a, b), k = places(a) + places(b), ia = Math.round(a.n * 10 ** places(a) / a.d), ib = Math.round(b.n * 10 ** places(b) / b.d); return { prompt: `${S(a)} × ${S(b)} ＝`, answer: S(v), check: `${S(a)}*${S(b)}`, hints: [`まず小数点がないと考えて ${ia}×${ib} を計算しよう。`, `小数点より下のけた数は、合わせて ${k}つ。`], explain: `${ia}×${ib}＝${ia * ib}。\n小数点より下は合わせて${k}けただから、右から${k}けた目の前に小数点をうって ${S(v)}。` }; },
  // わり切れる小数のわり算 {b:[1,9], db:1, q:[1,9], dq:1}
  'dec-div': (p, r) => { const b = dec(r, p.b, p.db, 'dec-div'), q = dec(r, p.q, p.dq, 'dec-div'), a = mul(b, q), m = 10 ** places(b); return { prompt: `${S(a)} ÷ ${S(b)} ＝`, answer: S(q), check: `${S(a)}/${S(b)}`, hints: [`わる数を整数にするには、何倍すればいい？`, `両方を ${m}倍して ${S(mul(a, frac(m)))}÷${S(mul(b, frac(m)))} にしよう。`], explain: `わる数とわられる数を同じ ${m}倍にしても、{商|しょう}は変わらない。\n${S(mul(a, frac(m)))}÷${S(mul(b, frac(m)))}＝${S(q)}。\nたしかめ：${S(b)}×${S(q)}＝${S(a)}。` }; },
  // 分数のたし算・ひき算 {den:[2,9], same:false}
  'frac-add': (p, r) => fracSum(p, r, 1), 'frac-sub': (p, r) => fracSum(p, r, -1),
  // 分数のかけ算・わり算（6年） {den:[2,9]}
  'frac-mul': (p, r) => { const [a, b] = twoFrac(p, r, 'frac-mul'), v = mul(a, b); return { prompt: `${B(a)} × ${B(b)} ＝`, answer: F(v), check: `(${F(a)})*(${F(b)})`, hints: ['分子どうし、分母どうしをかけよう。', 'とちゅうで{約分|やくぶん}できるか見よう。'], explain: `分子 ${a.n}×${b.n}、分母 ${a.d}×${b.d}。{約分|やくぶん}して ${B(v)}。` }; },
  'frac-div': (p, r) => { const [a, b] = twoFrac(p, r, 'frac-div'), v = div(a, b), i = frac(b.d, b.n); return { prompt: `${B(a)} ÷ ${B(b)} ＝`, answer: F(v), check: `(${F(a)})/(${F(b)})`, hints: ['わる数の{逆数|ぎゃくすう}をかけよう。', `${B(b)} の{逆数|ぎゃくすう}は ${B(i)}。`], explain: `${B(a)}×${B(i)} を計算して ${B(v)}。` }; },
  // 約分 {den:[2,9], k:[2,6]}
  reduce: (p, r) => { const a = until(() => { const d = int(r, p.den); return { n: int(r, [1, d - 1]), d }; }, v => v.d > 1 && gcd(v.n, v.d) === 1, 'reduce'), k = int(r, p.k); return { prompt: `{${a.n * k}/${a.d * k}} を {約分|やくぶん}しよう。`, answer: `${a.n}/${a.d}`, check: `${a.n * k}/${a.d * k}`, hints: ['分母と分子の両方をわり切れる数は？', `最大{公約数|こうやくすう}は ${k}。`], explain: `分母と分子を ${k} でわると {${a.n}/${a.d}}。` }; },
  lcm: (p, r) => { const [a, b] = until(() => [int(r, p.a), int(r, p.b)], ([a, b]) => a < b && lcm(a, b) <= (p.max || 100), 'lcm'), v = lcm(a, b); return { prompt: `${a} と ${b} の最小{公倍数|こうばいすう}は？`, answer: String(v), hints: [`${b} の倍数を小さい順に書こう。`, `その中で ${a} でもわり切れる、一番小さい数は？`], explain: `${b} の倍数を小さい順に見ると、はじめて ${a} でわり切れるのは ${v}。` }; },
  gcd: (p, r) => { const [a, b] = until(() => [int(r, p.a), int(r, p.b)], ([a, b]) => a < b && gcd(a, b) > 1, 'gcd'), v = gcd(a, b); return { prompt: `${a} と ${b} の最大{公約数|こうやくすう}は？`, answer: String(v), hints: [`${a} の約数を全部書こう。`, `その中で ${b} もわり切れる、一番大きい数は？`], explain: `${a} の約数の中で、${b} もわり切れる一番大きい数は ${v}。` }; },
  // 割合 {base:[200,3000], step:100, rate:[5,90], rateStep:5, ask:"part"|"rate"}
  percent: (p, r) => {
    const st = p.step || 100, rs = p.rateStep || 5;
    const [b, t] = until(() => [int(r, [p.base[0] / st, p.base[1] / st].map(Math.round)) * st, int(r, [p.rate[0] / rs, p.rate[1] / rs].map(Math.round)) * rs], ([b, t]) => b > 0 && t > 0 && b * t % 100 === 0, 'percent'), v = b * t / 100;
    return p.ask === 'rate' ? { prompt: `${b}円をもとにすると、${v}円は何％？`, answer: String(t), unit: '％', check: `${v}/${b}*100`, hints: ['{割合|わりあい}＝くらべる量÷もとにする量。', `${v}÷${b} を計算して、100倍しよう。`], explain: `${v}÷${b}＝${S(frac(t, 100))}。100倍して ${t}％。` }
      : { prompt: `${b}円の ${t}％ は何円？`, answer: String(v), unit: '円', check: `${b}*${t}/100`, hints: [`${t}％を小数で表すと？`, `${b}×${S(frac(t, 100))}`], explain: `${t}％は ${S(frac(t, 100))}。\n${b}×${S(frac(t, 100))}＝${v}。` };
  },
  // とけいを読む {step:30}（30＝なんじはん、5、1）
  clock: (p, r) => {
    const h = int(r, [1, 12]), m = int(r, [0, 60 / p.step - 1]) * p.step;
    if (!m) return { prompt: 'なんじ ですか。', svg: clockSvg(h, 0), answer: String(h), unit: 'じ', hints: ['ながい はりが 12の ところ。ちょうど なんじだよ。', 'みじかい はりが さして いる すうじを 見よう。'], explain: `ながい はりが 12を さして いるから、ちょうど ${h}じ。` };
    return { prompt: 'なんじ なんぷん ですか。', svg: clockSvg(h, m), answer: [String(h), String(m)], unit: ['じ', pun(m)], hints: ['みじかい はりが なんじ、ながい はりが なんぷん。', `みじかい はりは ${h}を すぎた ところ。ながい はりは、すうじ 1つで 5ふん。`], explain: `みじかい はりで ${h}じ。ながい はりで ${m}${pun(m)}。` };
  },
};
function twoFrac(p, r, name) {
  const one = () => { const d = int(r, p.den); return frac(int(r, [1, d - 1]), d); };
  return until(() => [one(), one()], ([a, b]) => a.d > 1 && b.d > 1 && lcm(a.d, b.d) <= (p.maxDen || 40), name);
}
function fracSum(p, r, sign) {
  const name = sign > 0 ? 'frac-add' : 'frac-sub';
  const [a, b] = until(() => twoFrac(p, r, name), ([a, b]) => (p.same ? a.d === b.d : a.d !== b.d) && (sign > 0 || a.n * b.d > b.n * a.d), name);
  const L = lcm(a.d, b.d), x = a.n * L / a.d, y = b.n * L / b.d, v = sign > 0 ? add(a, b) : sub(a, b), s = sign > 0 ? '＋' : '−', t = x + sign * y;
  return { prompt: `${B(a)} ${s} ${B(b)} ＝`, answer: F(v), check: `${F(a)}${sign > 0 ? '+' : '-'}${F(b)}`, hints: p.same ? ['分母が同じだから、分子だけ計算しよう。', '答えは{約分|やくぶん}できるかな？'] : [`分母を ${a.d} と ${b.d} の最小{公倍数|こうばいすう}にそろえよう。`, `分母を ${L} にすると {${x}/${L}} ${s} {${y}/${L}}。`], explain: `{${x}/${L}}${s}{${y}/${L}}＝{${t}/${L}}${v.d !== L ? `。{約分|やくぶん}して ${B(v)}` : ''}。` };
}
/** 「ぷん」か「ふん」か。10ぷん・15ふん。画面の時間（約○分）にも使う */
const pun = m => '013468'.includes(String(m).slice(-1)) ? 'ぷん' : 'ふん';
function clockSvg(h, m) {
  const at = (deg, len) => { const t = deg * Math.PI / 180; return [(100 + len * Math.sin(t)).toFixed(1), (100 - len * Math.cos(t)).toFixed(1)]; };
  let s = '<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="94" fill="#fff" stroke="#1d2b4f" stroke-width="5"/>';
  for (let i = 0; i < 60; i++) { const [a, b] = at(i * 6, 90), [c, d] = at(i * 6, i % 5 ? 86 : 81); s += `<path d="M${a} ${b}L${c} ${d}" stroke="#1d2b4f" stroke-width="${i % 5 ? 1.2 : 3}"/>`; }
  const [hx, hy] = at((h % 12) * 30 + m / 2, 42), [mx, my] = at(m * 6, 76);
  s += `<path d="M100 100L${hx} ${hy}" stroke="#e2336b" stroke-width="8" stroke-linecap="round"/><path d="M100 100L${mx} ${my}" stroke="#1277b5" stroke-width="5" stroke-linecap="round"/><circle cx="100" cy="100" r="6" fill="#1d2b4f"/>`;
  for (let i = 1; i <= 12; i++) { const [x, y] = at(i * 30, 68); s += `<text paint-order="stroke" stroke="#fff" stroke-width="4" x="${x}" y="${y}" font-size="19" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#1d2b4f">${i}</text>`; } // 針で数字がかくれないように、上に置く
  return s + '</svg>';
}
/** generator つきの問題から、種 seed の1問を作る */
function instantiate(q, seed) {
  const g = GENERATORS[q.generator.name]; if (!g) throw new Error('知らない generator: ' + q.generator.name);
  const made = g(q.generator, rng(seed * 7919 + [...q.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 7)));
  return { ...q, ...made, prompt: q.prompt ? `${q.prompt}\n${made.prompt}` : made.prompt, type: 'number', key: `${q.id}#${seed}`, generator: undefined };
}

return { rng, GENERATORS, pun, clockSvg, instantiate };
})();
const mjs_core_progress_js = (() => {
// 1人分の記録と、間違い直し・難しさ・かしコインの決まり。
const { dayKey, addDays } = mjs_core_dates_js;

const RAISE_AFTER = 3;           // 連続正解で難しくする
const LOWER_AFTER = 2;           // 連続でまちがえたらやさしくする
const REVIEW_GAPS = [3, 7];      // 翌日の直しに正解した後、念のためもう一度出す間
const TEST_PASS = 0.8;
const COIN_CAP = 20;

function newKid({ id, name, entry, color }) {
  return { id, name, entry, color, coins: 0, q: {}, units: {}, days: {}, kanji: {}, today: null,
    settings: { ahead: {}, now: {}, coinCap: COIN_CAP, sound: true, battle: true } };
}
/* ---- 単元の進みは、問題の版ごとに分ける ----
   単元のファイルの version は、問題を全部新しくした時だけ上がる（番号も全部新しい）。その時、マップ・難しさ・説明・テスト・苦手は、新しい版の記録だけで1から数える。前の版の分は消さずに残し、ゴールドの節目の計算でだけ使う（path.js の monthPart）
   1版の置き場所は単元の番号のまま、2版からは「番号@2」。日付や端末の時計は使わないので、古い版の端末から後で届いた記録も、どの端末でも同じ所に入る */
const slot = (id, ver) => Number.isInteger(ver) && ver > 1 ? `${id}@${ver}` : id;
const newUnit = () => ({ level: 1, up: 0, down: 0, n: 0, ok: 0, seen: 0, lesson: false, tests: [] });
/** ver は、その記録の時の単元の版 */
const unitState = (kid, uid, ver) => kid.units[slot(uid, ver)] ||= newUnit();
/** 今の版の進み。unit は content の単元（unitId と version） */
const peekUnit = (kid, unit) => kid.units[slot(unit.unitId, unit.version)] || newUnit();
/** 置き場所の名前 → [単元の番号, 版] */
const unitOf = key => { const [id, v] = key.split('@'); return [id, Number(v) || 1]; };
/** その単元の、全部の版の進み */
const allVers = (kid, id) => Object.keys(kid.units).filter(k => k === id || k.startsWith(id + '@')).map(k => kid.units[k]);
/** 前の版の問題をやったことがある（「もんだいが あたらしく なったよ」を出すため） */
const renewed = (kid, unit) => unit.version > 1 && Object.entries(kid.units).some(([k, u]) => { const [id, v] = unitOf(k); return id === unit.unitId && v < unit.version && (u.n > 0 || u.lesson || !!u.les); });
/** 記録のある単元の、今の版 */
const mine = (kid, content) => [...new Set(Object.keys(kid.units).map(k => unitOf(k)[0]))].map(id => content.unit(id)).filter(Boolean);
const dayState = (kid, day) => kid.days[day] ||= { sec: 0, n: 0, ok: 0, coins: 0, done: false, sub: {} };

/**
 * 1問の結果を残す。result は 'ok'（ヒントなしで1回で正解）/ 'hint'（ヒントや答え直しで正解）/ 'ng'
 * 'ok' 以外は翌日にまた出す。返り値の up/down は難しさが変わった時に true
 */
function record(kid, q, result, { now = new Date(), sec = 0, test = false, coin = true } = {}) {
  const today = dayKey(now), out = { coin: 0, up: false, down: false };
  const rec = kid.q[q.key] ||= { n: 0, ok: 0 };
  const u = unitState(kid, q.unitId, q.ver), d = dayState(kid, today), good = result === 'ok';
  if (!rec.n) u.seen++;
  rec.n++; rec.last = today; if (good) rec.ok++;
  if (result === 'ng') rec.bad = 1; else delete rec.bad; // まちがえたままで、まだ直せていない（ヒントの後の正解でも、直せたと数える）
  if (!good) { rec.box = 0; rec.due = addDays(today, 1); }
  else if (rec.due && rec.due <= today) {
    const gap = REVIEW_GAPS[rec.box ?? 0];
    if (gap) { rec.box = (rec.box ?? 0) + 1; rec.due = addDays(today, gap); } else { delete rec.due; delete rec.box; }
  }
  u.n++; if (good) u.ok++; u.last = today;
  if (!test) {
    const lv = q.level || 1;
    if (good) { u.down = 0; if (lv >= u.level && ++u.up >= RAISE_AFTER) { u.up = 0; if (u.level < 3) { u.level++; out.up = true; } } }
    else { u.up = 0; if (lv <= u.level && ++u.down >= LOWER_AFTER) { u.down = 0; if (u.level > 1) { u.level--; out.down = true; } } }
  }
  d.n++; if (good) d.ok++; d.sec += Math.round(sec);
  const s = d.sub[q.subject] ||= { n: 0, ok: 0 }; s.n++; if (good) s.ok++;
  if (coin && good) out.coin = addCoins(kid, today, 1); // 11 より前の形の記録だけ。今はレッスンの終わりにもらう
  return out;
}
/** かしコインを足す。1日の上限まで。返り値は本当に入った枚数 */
function addCoins(kid, day, n) { const d = dayState(kid, day), c = Math.max(0, Math.min(n, kid.settings.coinCap - d.coins)); d.coins += c; kid.coins += c; return c; }
/** 今日までに出し直す問題の番号。古いものから */
function dueKeys(kid, today) {
  return Object.entries(kid.q).filter(([, r]) => r.due && r.due <= today).sort((a, b) => a[1].due < b[1].due ? -1 : a[1].due > b[1].due ? 1 : 0).map(([k]) => k);
}
/** 計算練習などを含む、その単元で「ひととおりやった」とみなす問題の数 */
function practiceSize(unit) { return unit.practice.reduce((s, q) => s + (q.generator ? (q.count || 5) : 1), 0); }
/** まとめテストを受けてよい日か。受け直しは、次の日から、直しがすんだ後 */
function testGate(kid, unit, today) {
  const u = peekUnit(kid, unit), last = u.tests.at(-1); if (!unit.tests.length || isFinished(kid, unit)) return false;
  if (u.tests.length >= FIX_FROM) return last.d < today; // 直しを待つ間も、次の日からは、受け直して8割で合格してもよい
  return !last || (last.d < today && !Object.entries(kid.q).some(([k, r]) => r.box === 0 && r.due && unit.questions.some(q => q.id === k.split('#')[0])));
}
/* ---- まとめテストの「終わった」（ここだけで決める。マップ・節目・親の画面も、これを使う） ----
   8割で合格。3回受けて合格できなかった時は、そのテストでまちがえた問題を全部、別の日にヒントなしの1回で正解したら終わり。
   テスト1回分の控え { d 日, score, total, old 前の決まりで終わっていた, fix { 問題の番号: { d 自力で正解した日, n 直しでまちがえた回数 } } }。log.js の test と answer が書く */
const FIX_FROM = 3;
const passed = t => t.score >= t.total * TEST_PASS;
/** 直しの一覧。書いて答える問題（自動で丸つけできない）と、なくなった問題は入れない */
const fixList = (unit, t) => Object.entries(t.fix || {}).filter(([k]) => { const q = unit.questions.find(q => q.id === k.split('#')[0]); return q && q.type !== 'free'; });
const fixDay = (unit, t) => { if (!t.fix) return null; const l = fixList(unit, t); return l.some(([, x]) => !x.d) ? null : l.reduce((a, [, x]) => x.d > a ? x.d : a, t.d); };
/** まとめテストが終わった日。まだなら null。後から記録が届いても、一度終わったものは戻らない（どのテストの直しでも、1つ全部できたら終わり） */
const testDay = (unit, u) => u.tests.map(t => passed(t) || t.old ? t.d : fixDay(unit, t)).filter(Boolean).sort()[0] || null;
/** 直しを待っている単元の、残りの問題 [{ key, n まちがえた回数 }]。待っていなければ null */
function fixing(kid, unit) {
  const u = peekUnit(kid, unit); if (u.tests.length < FIX_FROM || testDay(unit, u)) return null;
  return u.tests.filter(t => t.fix).map(t => fixList(unit, t).filter(([, x]) => !x.d).map(([key, x]) => ({ key, n: x.n || 0 }))).reduce((a, l) => !a || l.length <= a.length ? l : a, null);
}
/** 直しを待っている単元の全部 [{ unit, left }]。あと少しの単元を先に */
const fixUnits = (kid, content) => mine(kid, content).map(unit => ({ unit, left: fixing(kid, unit) })).filter(x => x.left?.length).sort((a, b) => a.left.length - b.left.length);
/** そのうち、今日出せるもの（テストの次の日から。今日もうやった問題は、また明日） */
const fixDue = (kid, content, today) => fixUnits(kid, content).flatMap(x => x.left).filter(x => content.question(x.key) && !(kid.q[x.key]?.last >= today));
/** 1問の答えを、直しの控えに書く。テストの日より後に、自力で正解した時だけ直ったことにする */
function fixAnswer(kid, e, day) {
  const u = kid.units[slot(e.unitId, e.ver)]; if (!u || e.result === 'free') return;
  for (const t of u.tests) { const x = t.fix?.[e.key]; if (x && !x.d && day > t.d) { if (e.result === 'ok') x.d = day; else x.n = (x.n || 0) + 1; } }
}
function readyForTest(kid, unit, today) {
  const u = peekUnit(kid, unit); if (!testGate(kid, unit, today)) return false;
  const size = practiceSize(unit);
  return u.seen >= size || (u.level >= 2 && u.seen >= Math.min(20, size));
}
function isFinished(kid, unit) {
  const u = peekUnit(kid, unit);
  if (!unit.tests.length) return u.seen >= practiceSize(unit) && u.seen > 0;
  return !!testDay(unit, u);
}
/** 0〜1 */
function unitProgress(kid, unit) {
  if (isFinished(kid, unit)) return 1;
  const u = peekUnit(kid, unit), size = practiceSize(unit) || 1;
  return Math.min(.95, (u.lesson ? .1 : 0) + .7 * Math.min(1, u.seen / size) + (u.tests.length ? .15 : 0));
}
/** e は test の記録。ng はまちがえた問題の番号で、直しの決まりができた後の版だけが書く。無い記録（前の版）の3回目からは、前の決まりのまま終わりにする */
function addTest(kid, e, now = new Date()) {
  const u = unitState(kid, e.unitId, e.ver), t = { d: dayKey(now), score: e.score, total: e.total }; u.tests.push(t);
  if (u.tests.length >= FIX_FROM) { if (!e.ng) t.old = true; else if (!passed(t) && e.ng.length) t.fix = Object.fromEntries(e.ng.map(k => [k, {}])); }
}
function rate(kid, days) {
  const t = { sec: 0, n: 0, ok: 0, coins: 0, active: 0, les: 0, sub: {} };
  for (const k of days) { const d = kid.days[k]; if (!d) continue; t.sec += d.sec; t.n += d.n; t.ok += d.ok; t.coins += d.coins; t.les += d.les?.length || 0; if (d.n) t.active++;
    for (const [s, v] of Object.entries(d.sub)) { const x = t.sub[s] ||= { n: 0, ok: 0 }; x.n += v.n; x.ok += v.ok; } }
  return t;
}
/** 5問以上やって、正答率 75% より下の単元。低い順 */
function weakUnits(kid, content) {
  return mine(kid, content).map(unit => { const u = peekUnit(kid, unit); return { unit, n: u.n, rate: u.n ? u.ok / u.n : 1 }; }).filter(x => x.n >= 5 && x.rate < .75).sort((a, b) => a.rate - b.rate);
}

return { RAISE_AFTER, LOWER_AFTER, REVIEW_GAPS, TEST_PASS, COIN_CAP, newKid, unitState, peekUnit, unitOf, allVers, renewed, dayState, record, addCoins, dueKeys, practiceSize, testGate, FIX_FROM, testDay, fixing, fixUnits, fixDue, fixAnswer, readyForTest, isFinished, unitProgress, addTest, rate, weakUnits };
})();
const mjs_core_plan_js = (() => {
// 何を出すか：今の単元、次の1問。1回ずつのレッスンと今月のマップは path.js。
const { instantiate } = mjs_core_generators_js;
const { dayKey, monthPos, gradeOf, daysBetween } = mjs_core_dates_js;
const { peekUnit, isFinished, fixing } = mjs_core_progress_js;

const nowAbs = (kid, today) => (gradeOf(kid, today) - 1) * 12 + monthPos(Number(today.slice(5, 7)));

/** 親の「今ここ」。学校とのずれ（月の数）として残すので、毎月直さなくてよい */
function nowSetting(kid, unit, today) {
  if (!unit) return null;
  const base = nowAbs(kid, today), at = unit.abs.includes(base) ? base : unit.abs.reduce((a, b) => Math.abs(b - base) < Math.abs(a - base) ? b : a);
  return { unitId: unit.unitId, shift: at - base, d: today };
}
function targetAbs(kid, subject, today) {
  return nowAbs(kid, today) + (kid.settings.ahead[subject] || 0) + (kid.settings.now[subject]?.shift || 0);
}
/** 学校の今の月に合う単元から始め、終わったら次へ。1か月より先へは行かず、残っている前の単元にもどる */
function currentUnit(kid, content, subject, today) {
  const list = content.units.filter(u => u.ready && u.subject === subject); if (!list.length) return null;
  const t = targetAbs(kid, subject, today), lo = u => Math.min(...u.abs), hi = u => Math.max(...u.abs), done = u => isFinished(kid, content.unit(u.unitId)) || !!fixing(kid, content.unit(u.unitId)); // 直しを待つ間は、次の単元へ
  let start = -1; const pin = kid.settings.now[subject];
  if (pin && daysBetween(pin.d, today) < 45 && !kid.settings.ahead[subject]) start = list.findIndex(u => u.unitId === pin.unitId);
  if (start < 0) start = list.findIndex(u => u.abs.includes(t));
  if (start < 0) {
    const next = list.findIndex(u => lo(u) > t), prev = list.findLastIndex(u => hi(u) < t);
    start = next < 0 ? prev : prev < 0 ? next : lo(list[next]) - t <= t - hi(list[prev]) ? next : prev;
  }
  const near = list.slice(start).find(u => !done(u) && lo(u) <= Math.max(t, lo(list[start])) + 1);
  const pick = near || list.slice(0, start).findLast(u => !done(u)) || list.slice(start).find(u => !done(u));
  if (pick) return content.unit(pick.unitId);
  return content.unit([...list].sort((a, b) => acc(kid, a) - acc(kid, b))[0].unitId); // 全部終わったら苦手なものをもう一度
}
const acc = (kid, u) => { const s = peekUnit(kid, u); return s.n ? s.ok / s.n : 0; };

const WEIGHT = { kokugo: 3, sansu: 3, rika: 2, shakai: 2, eigo: 2 };

/** 漢字の単元。数が多いので、ほかの単元と並べて少しずつ進める */
const isKanjiUnit = u => u.practice.filter(q => q.type === 'kanji-write').length > u.practice.length / 3;
const genCount = (kid, q) => kid.gen?.[q.id] || 0;
/** 今の版の問題になってからやった数。種は上の通し番号を使うので、前の版と同じ計算は出ない */
const genNow = (kid, q) => q.ver > 1 ? kid.gen?.[`${q.id}@${q.ver}`] || 0 : genCount(kid, q);
/** 計算練習の次の種。毎回ちがう数になる。avoid は今日もう出た問題文 */
function nextSeed(kid, q, avoid = new Set()) { let s = genCount(kid, q) + 1; for (let i = 0; i < 30 && (kid.q[`${q.id}#${s}`] || avoid.has(instantiate(q, s).prompt)); i++) s++; return s; }

/**
 * 単元の練習で次に出す1問。今の難しさ・まだの問題を先に、同じ文章の問題は続けて出す
 * want はレッスンの種類。まなぶ＝基本（3問続けてできたら標準）、れんしゅう＝標準（続けてまちがえたら基本）、ちょうせん＝応用。レッスンでは、今日やった問題を出さない
 */
function pickNext(kid, unit, asked, lastQ = null, want = null, today = dayKey()) {
  const lv = want === 'challenge' ? 3 : Math.min(want ? 2 : 3, peekUnit(kid, unit).level), used = new Set(asked.map(k => k.split('#')[0])), pick = want && today >= '2026-12-25' ? (today < '2027-04' && unit.thinTry || unit.thin)?.pick : null; // 新しい形（year.js の thinOf）では回数をへらすので、単元の始めから終わりまで、まんべんなくえらんだ問題を先に出す（year.js）
  const cand = unit.practice.map((q, i) => {
    const r = kid.q[q.key], timesHere = asked.filter(k => k.split('#')[0] === q.id).length, L = q.level || 1;
    let c = Math.abs(L - lv) * 100 + (L > lv ? 20 : 0) + i / 1000 + (pick && !pick.has(q.id) ? 30 : 0);
    if (want && want !== 'challenge' && L === 3) c += 300;  // 応用は「ちょうせん」に取っておく
    if (q.generator) c += genNow(kid, q) >= (q.count || 5) ? 45 : 5; else if (r) c += (r.ok ? 130 : 50) + (r.last === today ? want ? 1e6 : 400 : 0); // できた問題より、難しさが1つちがう初めての問題を先に
    if (r?.due) c += 200;                                   // 直しの日に出るものは、今日は後回し
    if (used.has(q.id)) c += q.generator ? timesHere * 30 : 1e6;
    if (lastQ?.passageId && q.passageId === lastQ.passageId && !r) c -= 260;
    return { q, c };
  }).sort((a, b) => a.c - b.c)[0];
  if (!cand || (cand.c >= 5e5 && (!want || asked.length))) return null; // レッスンの1問目だけは、ほかに何もなければ今日やった問題も使う
  if (!cand.q.generator) return cand.q.key;
  const seen = new Set(Object.keys(kid.q).filter(k => k.startsWith(cand.q.id + '#') && kid.q[k].last === today).map(k => instantiate(cand.q, Number(k.split('#')[1])).prompt));
  return `${cand.q.id}#${nextSeed(kid, cand.q, seen)}`;
}

return { nowSetting, targetAbs, currentUnit, WEIGHT, isKanjiUnit, nextSeed, pickNext };
})();
const mjs_core_time_js = (() => {
// 時間の見こみ。全部ここにまとめる（単位は秒）。計算の値で、子どもで測ったものではない。使い始めた後に、本当の時間の記録（answer・lesson の sec）を見て、ここの数字だけを直す。
//   直すと、1か月の量（year.js）・画面の「だいたい○ぷん」・1日の目標の回数が、いっしょに変わる。着いた節目とゴールドは、記録に残っているので変わらない

/** 1問の秒：答えを考える・入れる・○×と解説を見る、まで */
const SEC = { unit: 42, high: 65, review: 40, weak: 42, calc: 30, kanji: 35, test: 42 };
/** 説明を読む速さ（1秒の字数。1・2年 / 3年から）と、カード1枚ごとに図を見る秒 */
const READ = { low: 2.5, high: 5, card: 8 };
/** 1回のレッスンに入る、復習などの問題の数の見こみ（path.js の lessonFor と同じ決まり） */
const SIDE = { learn: { review: 1 }, drill: { review: 2, calc: 1 }, test: {} };
/** まちがえた問題を後で直す時間の分。AGAIN は全部の回に、TEST_AGAIN はまとめテストにだけかける（5回に1回は受け直す見こみ） */
const AGAIN = 1.1, TEST_AGAIN = 1.2;

/** 1日の分数（おうちの決まり：平日の週5日、1日10〜15分。土日は休み） */
const DAY_MIN = 10, DAY_MAX = 15;
/** 月の分は「その月の平日 − SPARE 日」で終わる量にする。2日は休んだ時のため、残りはテストの受け直し・まちがい直しのため（ぎりぎりにすると、休んだ月は4つ目の節目に着けない）。あまった平日は、次の月の分へ進む。祝日と年末年始は、もともと平日に数えない */
const SPARE = 4;
/** お試しの12月（4日分だけ）の時 */
const SPARE_SHORT = 0;
/** お試しシーズンの1日の回数（2026-12-29 から）。12/25〜12/28 の本当の記録（小5 1問16秒、小1 1問30秒）から 小1 4回・小5 5回にし、12/29 に本人の希望で1回ずつへらした（早く終わるようなら、またふやす）。学年ごと。月の分・節目・ゴールドの額は変わらない */
const REAL_FROM = '2026-12-29', REAL_TO = '2027-03-31', REAL_GOAL = { 1: 3, 5: 4 };
/** その日数でわった1日の分数：多い月は MONTH_MAX までへらし、少ない月は「ふくしゅう」を足して MONTH_MIN に届かせる */
const MONTH_MAX = 13, MONTH_MIN = 12;
/**
 * 1か月の量（レッスンの回数。2027年1月から。おうちの決まり 1/2）：どの月も同じ量にして、その月の学習する日で割った数を、1日のノルマにする。お休みの多い月は1日15分くらい、少ない月は10分くらい。
 *   学習する日にノルマどおりやれば、普通のレッスンは、その月の最後の平日に全部終わる。毎日「残りの回数 ÷ 残りの平日」で出し直すので、休んだ日やテストの受け直しの分は、残りの日に少しずつ足される（path.js の goalFor）。単元の回数で足りない分は「ふくしゅう」の回で埋める。「何日分多いか」も、このノルマで数える
 */
const QUOTA_FROM = '2027-01', MONTH_N = { 1: 66, 2: 66, 3: 66, 4: 66, 5: 66, 6: 66 };
/** 3年から上は1問が速いので、2027年1月からの単元の1回を、この倍の問題数にまとめる（回数は1・2年と同じ。1/1） */
const BIG = 1.5;
/** 1日の時間の見直し（tune.js）で、1問に数える秒の上限。席を外した分や、わざとゆっくりやった分を入れない */
const TUNE_CAP = 90;
/** 1問の秒の、見こみ（SEC）に対する本当の速さ。12/25〜12/28 の記録（小1 1問30秒、小5 1問16秒）より少し長め。分の表示と、月の時間の計算に使う */
const PACE = grade => grade <= 2 ? .72 : .4;
/** ふくしゅう1回の問題の数。単元の回だけだと1日8〜9分なので、多めにして10分に届かせる */
const REVIEW_N = (grade, ym) => ym < QUOTA_FROM ? 5 : grade > 2 ? 16 : 8;
/** 単元の1回の終わりに足す、計算か漢字の問題の数。3年から上は1問が速いので、これで10分に届かせる（説明を読む回とテストには足さない） */
const SIDE_MORE = (grade, ym) => ym >= QUOTA_FROM && grade > 2 ? 5 : 0;
/** ふくしゅう1回の秒 */
const REVIEW_SEC = 200;
/** 1日の目標：決まった回数より1回少なくても、この秒をこえていたら達成（OLD は2026年12月24日までと、前の版の記録） */
const GOAL_SEC_OLD = 600, GOAL_SEC_NEW = 780;
/** 2026年12月27日からは11分。13分だと、12分で2回終わった日に3回目へ進み、15分を大きくこえるため（過ぎた日の達成は変えない） */
/** 2027年1月3日からは15分。ノルマの回数で、ちょうど1か月で終わる量にしたので、11分だと、1問がゆっくりな子が毎日1回ずつ足りなくなる */
const goalSec = day => day >= '2027-01-03' ? 900 : day >= '2026-12-27' ? 660 : GOAL_SEC_NEW;

return { SEC, READ, SIDE, AGAIN, DAY_MIN, SPARE, SPARE_SHORT, REAL_FROM, MONTH_MAX, QUOTA_FROM, BIG, TUNE_CAP, PACE, REVIEW_N, SIDE_MORE, REVIEW_SEC, GOAL_SEC_OLD, goalSec, TEST_AGAIN, MONTH_MIN, MONTH_N, REAL_TO, REAL_GOAL, DAY_MAX };
})();
const mjs_core_workday_js = (() => {
// 学習する日の数え方：平日だけ。土日・祝日・年末年始は休みで、目標にも連続の日数にも数えない（やった分は進む）。
const { parseDay, addDays } = mjs_core_dates_js;

/** 平日に当たる祝日と年末年始（2026年12月〜2028年3月）。春分・秋分の日は計算の値。学校の休み（夏休みなど）は入れない */
const OFF = new Set(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-11', '2027-02-11', '2027-02-23', '2027-03-22', '2027-04-29', '2027-05-03', '2027-05-04', '2027-05-05', '2027-07-19', '2027-08-11', '2027-09-20', '2027-09-23', '2027-10-11', '2027-11-03', '2027-11-23', '2027-12-29', '2027-12-30', '2027-12-31', '2028-01-03', '2028-01-10', '2028-02-11', '2028-02-23', '2028-03-20']);
const isWeekend = day => [0, 6].includes(parseDay(day).getDay());
const isRest = day => isWeekend(day) || OFF.has(day);
/** その月の、学習する日の数 */
function workdays(ym) { let n = 0; for (let d = ym + '-01'; d.startsWith(ym); d = addDays(d, 1)) if (!isRest(d)) n++; return n; }
/** a の次に学習した日が b の時、連続が切れていないか。間が休みの日だけなら続き */
function keepsOn(a, b) { if (!a || b <= a) return false; for (let d = addDays(a, 1), i = 0; d < b; d = addDays(d, 1)) if (!isRest(d) || ++i > 15) return false; return true; }

return { isWeekend, isRest, workdays, keepsOn };
})();
const mjs_core_year_js = (() => {
// 1か月の量。お試しシーズン（2026年12月25日〜2027年3月）と、本番（2027年4月〜2028年3月）で、同じ決まりを使う。平日の週5日、1日10〜15分で、その月の分が全部終わるようにする（おうちの決まり 12/25）。土日は数えない。
//   お試しの12月は、残りの4日分（28〜31日）だけ。11月までの分は数えない（単元を12月〜3月の中だけで分け直す）。12月に入りきらない単元は、1月にも分ける
//   応用の問題（level 3）は毎月の分から外して、月の分が終わった後の「ハイレベル」（high.js）で出す。月の分の後は、次の月の分へ進むか、ハイレベルをやるかを、子どもが選ぶ（おうちの決まり 12/28）。
//   秒の見こみは time.js、平日の数は workday.js。上限をこえる月は、多い単元から順に「まなぶ・れんしゅう」の回数をへらす。単元そのものは1つも外さない。残した回数の中で、単元の始めから終わりまでの問題をまんべんなく出す
//   少ない月は「ふくしゅう」（まちがい直し・計算・漢字・前の単元でまだ解いていない問題）の回を足す。へらした問題も、ここと「自由にやる」で出る
const { isKanjiUnit } = mjs_core_plan_js;
const { SEC, READ, SIDE, AGAIN, TEST_AGAIN, SPARE, SPARE_SHORT, MONTH_MAX, MONTH_MIN, REVIEW_SEC, QUOTA_FROM, MONTH_N, PACE, REVIEW_N, SIDE_MORE, BIG } = mjs_core_time_js;
const { workdays, isRest } = mjs_core_workday_js;

/** 新しい形（1か月の量・ゴールドの節目・ブースト・ハイレベル）の始まりの日と月、終わりの月。YEAR_FROM は本番の始まり */
const NEW_DAY = '2026-12-25', NEW_FROM = '2026-12', YEAR_FROM = '2027-04', NEW_TO = '2028-03';
/** 日（YYYY-MM-DD）か月（YYYY-MM）が、新しい形の中か */
const isNew = day => day.length > 7 ? day >= NEW_DAY : day >= NEW_FROM;
/** お試しシーズンの月か（日でもよい） */
const isTry = day => isNew(day) && day < YEAR_FROM;
/** その月のシーズンの、始めの月 */
const seasonFrom = ym => ym < YEAR_FROM ? NEW_FROM : YEAR_FROM;
/** お試しの月と、その学習する日の数。12月は、年末の29〜31日も数えて、28〜31日の4日分（全リセットの時に、残りの日数で割り直した。2026-12-27。この3日は、休んでも連続は切れない） */
const TRY_MONTHS = ['2026-12', '2027-01', '2027-02', '2027-03'];
const monthDays = ym => ym === NEW_FROM ? 4 : workdays(ym);
/** 本番の年度の、学年の中の月の通し番号 → 'YYYY-MM' */
const ymYear = a => { const m = a % 12 + 4; return m > 12 ? `${+YEAR_FROM.slice(0, 4) + 1}-${String(m - 12).padStart(2, '0')}` : `${YEAR_FROM.slice(0, 4)}-${String(m).padStart(2, '0')}`; };
/** その月の分を終える日数と、分の上限（秒） */
const planDays = ym => monthDays(ym) - (ym === NEW_FROM ? SPARE_SHORT : SPARE);
/** 2027年1月からの、その月の分の回数。前の月は 0 */
const quota = (grade, ym) => ym >= QUOTA_FROM ? MONTH_N[grade] : 0;
/** その月の、学習する日の k 日目までに終わる回数 */
const planTo = (grade, ym, k) => Math.min(quota(grade, ym), Math.floor(quota(grade, ym) * k / monthDays(ym) + 1e-9));
/** その日のノルマの回数。割り切れない分は、1回多い日をまんべんなく入れる。お休みの日は、ふつうの日の少ない方 */
function dayGoal(grade, day) {
  const ym = day.slice(0, 7), few = Math.floor(quota(grade, ym) / monthDays(ym)); if (isRest(day)) return few;
  let k = 0; for (let d = 1; d <= +day.slice(8); d++) if (!isRest(`${ym}-${String(d).padStart(2, '0')}`)) k++;
  return planTo(grade, ym, k) - planTo(grade, ym, k - 1);
}
const monthMax = ym => MONTH_MAX * 60 * planDays(ym);

/** 説明を読む時間の見こみ（秒） */
const lessonSec = u => u.lesson.reduce((t, c) => t + String(c.body).replace(/\|[^}]*\}|[{}*_]/g, '').length / (u.grade <= 2 ? READ.low : READ.high) + READ.card, 0);
const split = (n, size) => { if (n <= 0) return []; const k = Math.max(1, Math.round(n / size)); return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0)); };
const times = q => q.generator ? q.count || 5 : 1, add = l => l.reduce((a, b) => a + b, 0);
const total = s => { s.total = s.learn.length + s.drill.length + s.challenge.length + s.test.length; return s; };
const shapes = new WeakMap();
function full(u) {
  if (shapes.has(u)) return shapes.get(u);
  const n = [1, 2, 3].map(l => u.practice.filter(q => (q.level || 1) === l).reduce((t, q) => t + times(q), 0));
  const first = u.lesson.length ? Math.min(n[0], Math.max(2, Math.min(4, Math.floor((240 - lessonSec(u)) / 40)))) : 0;
  const s = total({ learn: [...(first ? [first] : u.lesson.length ? [0] : []), ...split(n[0] - first, 5)], drill: split(n[1], isKanjiUnit(u) ? 6 : 4), challenge: split(n[2], 3), test: u.tests.length ? [u.tests.length] : [] });
  shapes.set(u, s); return s;
}
/** 3年から上の、2027年1月からの形：1回の問題数を BIG 倍にまとめる。始めの done 回（12月の分）と、説明を読む回は、そのまま */
function bigger(u, s, done = 0) {
  if (u.grade <= 2) return s; const keep = (l, n, size) => { const k = Math.min(l.length, Math.max(0, n)); return [...l.slice(0, k), ...split(add(l.slice(k)), size)]; };
  return total({ learn: keep(s.learn, Math.max(done, u.lesson.length ? 1 : 0), 5 * BIG), drill: keep(s.drill, done - s.learn.length, (isKanjiUnit(u) ? 6 : 4) * BIG), challenge: s.challenge, test: s.test });
}
/** その日（月）に使う、へらした形。お試しの月にない単元は、本番の形 */
const thinOf = (u, day) => !isNew(day) ? null : isTry(day) && u.thinTry || u.thin || null;
/** 種類ごとの、1回ずつの問題の数。実際の問題の数から決める。新しい形の日なら、へらした形 */
const shape = (u, day = '') => thinOf(u, day)?.shape || full(u);

/** 何か月かにまたがる単元の、その月の分 [始め, 終わり)。cuts（お試しの level で決めた分け方）があれば、それを使う */
function share(s, abs, at, cuts = null) { if (cuts) return cuts[at]; const i = abs.indexOf(at), k = abs.length; return [Math.round(s.total * i / k), i === k - 1 ? s.total : Math.round(s.total * (i + 1) / k)]; }
/** 7月にかかる単元は、8月（学校の単元がない月）にも分ける */
const summer = abs => { const l = [...new Set(abs)].sort((a, b) => a - b), jul = l.find(a => a % 12 === 3); return jul != null && !l.includes(jul + 1) ? [...l, jul + 1].sort((a, b) => a - b) : l; };
/** count 回分の中で、始めから終わりまでまんべんなくえらぶ */
function spread(list, count, set) { const x = list.flatMap(q => Array(times(q)).fill(q.id)); for (let j = 0; j < count; j++) set.add(x[Math.floor(j * x.length / count)]); }
/** 種類ごとの1回の秒の見こみ。まちがいの直しの分もふくむ */
function slots(u, s, pace = 1, more = 0) { // more は、終わりに足す計算か漢字の数（SIDE_MORE）
  const plus = more * SEC.calc;
  const side = k => Object.entries(SIDE[k]).reduce((t, [x, n]) => t + (x === 'calc' && isKanjiUnit(u) ? 0 : n * SEC[x]), 0);
  return [...s.learn.map((n, i) => (n * SEC.unit + side('learn') + (i || !u.lesson.length ? plus : 0)) * pace + (i ? 0 : lessonSec(u))), ...s.drill.map(n => (n * SEC.unit + side('drill') + plus) * pace), ...s.test.map(n => n * SEC.test * TEST_AGAIN * pace)].map(x => x * AGAIN);
}
/**
 * 1学年分の単元に、へらした形（unit.thin。お試しは unit.thinTry。{ shape, abs, pick }）を付ける。
 * 返り値は月ごとの量 { 'YYYY-MM': { days 平日の数, n 単元の回数, rev ふくしゅうの回数, sec n と rev の秒, goal 1日の目標の回数（休んだ日と、テストの受け直し・まちがい直しの分だけ、少し早く終わる回数。月の分の後は、次の月の分へ進む） } }
 */
function thinYear(units) {
  const base = (units[0].grade - 1) * 12, trial = units.filter(u => u.abs.some(a => a - base >= 8)), dec = base + 8;
  const from = u => [...new Set(u.abs)].filter(a => a >= dec).sort((a, b) => a - b), late = u => from(u).join() === String(dec) ? [dec, dec + 1] : from(u);
  return { ...(trial.length ? thin(trial, 'thinTry', late, a => TRY_MONTHS[a - dec], [8, 9, 10, 11]) : {}), ...thin(units, 'thin', u => summer(u.abs), ymYear, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) };
}
/**
 * お試しだけ：回数をへらしても上限をこえる月を、分ける月を変えて軽くする。
 *   ①何か月かにまたがる単元を、すいている月に寄せる ②12月だけは、それでも入らない単元を月の分から外す（11月までに始まった単元、国語・算数でない単元から。外した分は「自由にやる」と「ふくしゅう」で出る）
 *   1〜3月の単元は、1つも外さない
 *   外した単元は、次の level で1月からの分にもどす
 */
function ease(rows, list, over) {
  const dec = list[0];
  for (const a of [dec, ...list.slice(1).sort((x, y) => over(y) - over(x))]) while (over(a) > 0) {
    const on = rows.filter(r => r.abs.includes(a)), can = on.filter(r => r.abs.length > 1 && Math.max(...r.u.abs) !== dec).filter(r => { const was = r.abs; r.abs = was.filter(x => x !== a); const ok = a === dec || r.abs.every(x => over(x) <= 0); r.abs = was; return ok; }).sort((x, y) => y.abs.at(-1) - x.abs.at(-1) || x.s.total - y.s.total)[0];
    if (can) { can.abs = can.abs.filter(x => x !== a); continue; } if (a !== dec) break;
    const main = r => r.u.subject === 'kokugo' || r.u.subject === 'sansu', out = on.sort((x, y) => main(x) - main(y) || Math.min(...x.u.abs) - Math.min(...y.u.abs))[0]; if (on.length < 2) break; out.abs = [];
  }
}
/**
 * お試しだけ：1〜3月の分け直し。必修（level 1・2）は全部の単元を、ふつうのレッスンで習う（おうちの決まり 12/26）。もう始まっている12月の分は変えない。
 *   ①12月に外した単元を1月からの分に入れる ②基本と標準の問題を全部入れても3か月に収まる学年（小1）は、へらさない。収まらない学年（小5）は、単元を残して回数をへらす（へらした問題は、ふくしゅうと「しあげ」で先に出る）
 *   ③学校の月の順に、日数に合わせて3か月へならす。多い月の分は、次の月へ送る（学校より先の月へは進めない）
 */
function level(rows, dec, ymAt) {
  const rest = [dec + 1, dec + 2, dec + 3], room = add(rest.map(a => monthMax(ymAt(a)))), g = rows[0].u.grade, much = add(rest.map(a => quota(g, ymAt(a)))), secs = r => add(slots(r.u, r.s).slice(r.done)), all = () => add(rows.map(r => r.s.total - r.done)) <= much ? 0 : add(rows.map(secs)); // ノルマの回数に入るなら、へらさない
  for (const r of rows) { r.done = r.abs.includes(dec) ? share(r.s, r.abs, dec)[1] : 0; r.home = r.abs.filter(a => a > dec); if (!r.home.length) r.home = [dec + 1]; }
  const was = rows.map(r => r.s); for (const r of rows) { const f = full(r.u); r.s = bigger(r.u, total({ learn: [...f.learn], drill: [...f.drill], challenge: [], test: f.test }), r.done); }
  if (all() > room) { rows.forEach((r, i) => { r.s = was[i]; }); while (all() > room) { const r = rows.filter(r => r.s.total > r.done && (r.s.learn.length > r.min[0] || r.s.drill.length > r.min[1])).sort((a, b) => a.kan - b.kan || b.s.total - a.s.total)[0]; if (!r) break; const { s, min } = r; (s.drill.length > min[1] && (s.drill.length >= s.learn.length || s.learn.length <= min[0]) ? s.drill : s.learn).pop(); total(s); } }
  for (const r of rows) { r.at = r.done; r.cuts = r.done ? { [dec]: [0, r.done] } : {}; }
  for (const a of rest) {
    const days = () => 1 /* どの月も同じ量に */, left = add(rows.map(r => add(slots(r.u, r.s).slice(r.at)))), cap = a === dec + 3 ? Infinity : left * days(a) / add(rest.filter(x => x >= a).map(days));
    const now = rows.filter(r => r.s.total > r.at && r.home[0] <= a).map(r => { const k = r.home.filter(x => x >= a).length; return { r, n: a === dec + 3 || k < 2 ? r.s.total - r.at : Math.round((r.s.total - r.at) / k) }; }), sec = () => add(now.map(({ r, n }) => add(slots(r.u, r.s).slice(r.at, r.at + n))));
    while (sec() > cap + 150) { const x = now.filter(x => x.n).sort((x, y) => x.r.kan - y.r.kan || y.r.home.at(-1) - x.r.home.at(-1) || x.r.done - y.r.done || y.n - x.n)[0]; x.n--; }
    for (const { r, n } of now) if (n) { r.cuts[a] = [r.at, r.at + n]; r.at += n; }
  }
  for (const r of rows) r.abs = Object.keys(r.cuts).map(Number).sort((a, b) => a - b);
}
function thin(units, name, absFor, ymAt, list) {
  const rows = units.map(u => { const s = name === 'thin' ? bigger(u, full(u)) : full(u); return { u, kan: isKanjiUnit(u), abs: absFor(u), s: total({ learn: [...s.learn], drill: [...s.drill], challenge: [], test: s.test }), min: isKanjiUnit(u) ? [Math.ceil(s.learn.length / 2), Math.ceil(s.drill.length / 2)] : [Math.min(2, s.learn.length), Math.min(1, s.drill.length)] }; });
  const size = a => rows.reduce((t, r) => { if (!r.abs.includes(a)) return t; const [x, y] = share(r.s, r.abs, a, r.cuts); return { n: t.n + y - x, sec: t.sec + add(slots(r.u, r.s).slice(x, y)) }; }, { n: 0, sec: 0 });
  let decSize = null;
  const months = [...new Set(rows.flatMap(r => r.abs))].sort((a, b) => a - b), over = a => name === 'thin' && ymAt(a) >= QUOTA_FROM ? size(a).n - quota(units[0].grade, ymAt(a)) : size(a).sec - monthMax(ymAt(a));
  for (const stuck = new Set();;) {
    const big = months.filter(a => !stuck.has(a)).map(a => [a, over(a)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]; if (!big) break;
    const can = rows.filter(r => r.abs.includes(big[0]) && (r.s.learn.length > r.min[0] || r.s.drill.length > r.min[1])).sort((a, b) => a.kan - b.kan || b.s.total - a.s.total || a.abs.length - b.abs.length)[0]; if (!can) { stuck.add(big[0]); continue; }
    const { s, min } = can, d = s.drill.length > min[1] && (s.drill.length >= s.learn.length || s.learn.length <= min[0]); (d ? s.drill : s.learn).pop(); total(s);
  }
  if (name === 'thinTry') { const l = list.map(i => (units[0].grade - 1) * 12 + i); ease(rows, l, over); decSize = size(l[0]); level(rows, l[0], ymAt); } // 12月の量は、後の月の直しで変えない
  for (const { u, abs, s, cuts } of rows.filter(r => r.abs.length)) { const pick = new Set(); spread(u.practice.filter(q => (q.level || 1) === 1), add(s.learn), pick); spread(u.practice.filter(q => q.level === 2), add(s.drill), pick); u[name] = { shape: s, abs, pick, cuts }; }
  const first = (units[0].grade - 1) * 12;
  return Object.fromEntries(list.map(i => first + i).map(a => {
    const ym = ymAt(a), days = monthDays(ym), { n, sec } = ym === NEW_FROM && decSize || size(a), grade = units[0].grade, much = quota(grade, ym);
    if (much) { // ノルマどおりに、1か月で終わる量。時間は本当の速さで見る
      const rev = Math.max(0, much - n), real = rows.reduce((t, r) => r.abs.includes(a) ? t + add(slots(r.u, r.s, PACE(grade), SIDE_MORE(grade, ym)).slice(...share(r.s, r.abs, a, r.cuts))) : t, 0);
      return [ym, { days, n, rev, sec: real + rev * REVIEW_N(grade, ym) * SEC.review * PACE(grade) * AGAIN, goal: Math.floor(much / days) }];
    }
    const lack = Math.max(0, Math.round((MONTH_MIN * 60 * planDays(ym) - sec) / REVIEW_SEC)), rev = units[0].grade === 1 ? Math.min(lack, n) : lack; // 1年生は、前に習った問題がまだ少ないので、単元の回数までにする
    const all = n + rev, total = sec + rev * REVIEW_SEC, goal = Math.max(1, Math.ceil(all / (planDays(ym) - (ym === NEW_FROM ? 0 : 2))), Math.min(3, Math.ceil(600 * all / Math.max(1, total)))); // 後ろは、1日10分より短くならない回数
    return [ym, { days, n, rev, sec: total, goal }];
  }));
}

return { NEW_DAY, isNew, isTry, seasonFrom, TRY_MONTHS, monthDays, planDays, quota, planTo, dayGoal, monthMax, lessonSec, thinOf, shape, share, thinYear, NEW_FROM, NEW_TO, YEAR_FROM };
})();
const mjs_core_content_js = (() => {
// 単元表と単元の中身をまとめて引けるようにする。
const { instantiate } = mjs_core_generators_js;
const { monthPos } = mjs_core_dates_js;
const { thinYear } = mjs_core_year_js;

const SUBJECTS = {
  kokugo: { g: 'こくご', n: '国語', c: '#e2336b', soft: '#ffe6ee', i: '文' },
  sansu: { g: 'さんすう', n: '算数', c: '#1277b5', soft: '#e0f2fd', i: '＋' },
  rika: { g: 'りか', n: '理科', c: '#21803a', soft: '#e2f6e4', i: '芽' },
  shakai: { g: 'しゃかい', n: '社会', c: '#b25a00', soft: '#ffeed6', i: '地' },
  eigo: { g: 'えいご', n: '英語', c: '#7048c4', soft: '#eee7fc', i: 'A' },
};
const subjectsFor = grade => grade <= 2 ? ['kokugo', 'sansu'] : ['kokugo', 'sansu', 'rika', 'shakai', 'eigo'];

/** 1年生の4月を0とした月の通し番号 */
const absOf = u => (u.months?.length ? u.months : [4]).map(m => (u.grade - 1) * 12 + monthPos(m));

/**
 * これから出す問題を選ぶ時の content。過ぎた月に習い、もう使わないことにした単元（単元表の off: 使わなくなった日。おうちの決まり 2027-01-01）を外す。復習・まちがい直し・ハイレベル・自由練習にも出さない
 *   記録の表示と、過ぎた月のゴールドの計算には、元の content を使う（消さないので、もどせる）。off の次の4月からは、上の学年の子にだけ効く
 */
const MEMO = new WeakMap();
function usable(content, grade, day) {
  if (content.all) return content; let memo = MEMO.get(content); if (!memo) MEMO.set(content, memo = {}); const k = `${grade}.${day}`; if (memo[k]) return memo[k];
  const off = u => !!u?.off && day >= u.off && (day < `${u.off.slice(0, 4)}-04-01` || u.grade < grade); if (!content.units.some(off) && !content.highs.some(off)) return memo[k] = content;
  return memo[k] = { ...content, all: content, units: content.units.filter(u => !off(u)), highs: content.highs.filter(u => !off(u)), unit: id => { const u = content.unit(id); return off(u) ? undefined : u; }, question: key => { const q = content.question(key); return q && off(content.unit(q.unitId)) ? null : q; } };
}

function makeContent(table, files) {
  const byUnit = new Map(), byQ = new Map();
  for (const f of files) {
    const meta = table.find(u => u.unitId === f.unitId); if (!meta) continue;
    const passages = Object.fromEntries((f.passages || []).map(p => [p.id, p]));
    const questions = f.questions.map(q => ({ ...q, key: q.id, ver: f.version, unitId: f.unitId, subject: meta.subject, grade: meta.grade, passage: passages[q.passageId] }));
    const u = { ...meta, version: f.version, abs: absOf(meta), lesson: f.lesson || [], questions, practice: questions.filter(q => !q.test), tests: questions.filter(q => q.test) };
    byUnit.set(f.unitId, u); for (const q of questions) byQ.set(q.id, q);
  }
  const months = {}; for (const g of new Set([...byUnit.values()].map(u => u.grade))) months[g] = thinYear([...byUnit.values()].filter(u => u.grade === g && !u.only));
  const units = table.filter(u => !u.only).map(u => ({ ...u, ready: byUnit.has(u.unitId), version: byUnit.get(u.unitId)?.version, abs: absOf(u) }))
    .sort((a, b) => a.grade - b.grade || (a.order ?? 0) - (b.order ?? 0));
  return {
    /** 2026年12月25日（お試しシーズン）からの、学年ごと・月ごとの量（year.js の thinYear） */
    months, units, unit: id => byUnit.get(id),
    /** ハイレベルだけに使う単元（単元表の only: 'high'）。月の分・マップ・ふつうのレッスン・復習には出さない */
    highs: [...byUnit.values()].filter(u => u.only === 'high'),
    /** 記録に残した番号（計算練習は 番号#種）から問題を出す。もうない問題は null */
    question(key) {
      const [id, seed] = key.split('#'), q = byQ.get(id); if (!q) return null;
      if (q.generator) return seed == null ? null : instantiate(q, Number(seed));
      return q;
    },
  };
}

return { SUBJECTS, subjectsFor, usable, makeContent };
})();
const mjs_core_rank_js = (() => {
// ランク：教科ごとと総合の7段。記録（log.js）を当てはめた kid.rank から決まる。どの端末でも同じになる。
//   子に見せるランクは、ランクポイント（RP。0〜700、100で1段）で決まる。みんな 0 から始まり、「本来のところ」（下の points）に向かって少しずつ動き、それをこえない
//   絶対の約束：どんな成績・量でも、7日間に上がる RP は 30 まで（400 からは 24 まで）、1日に 15 まで（下がるのは、1日に 10・7日に 30 まで）。だから1段に3週間、ダイヤモンド（400）に13週間、レジェンド（600）に20週間より早くは着かない
//     上限で入りきらなかった分は 60 まで取っておき、後の日の学習の終わりに、同じ上限の中で入れる（たくさん解いた子が損をしないように。まちがいが続くと先に減る）
//     この上限は「記録の日付」ごとに数え、記録がどんな順で届いても、日付の順に当てはめ直す。先の日付の記録は、その日が来るまで見せない（rankInfo）。子どもを登録した日より前の記録では、RP は動かない
//   本来のところ：基本・標準・応用のそれぞれで「自分の力だけで正解できる見こみ」を別々に持ち、決まった重みで合わせる。
//   だから、やさしい問題をいくら続けても上には行けず、難しい問題の正解ほど大きく上がり、やさしい問題のまちがいほど大きく下がる
const { gradeOf, daysBetween } = mjs_core_dates_js;
const { subjectsFor } = mjs_core_content_js;

const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'legend'], TIER_NAME = ['ブロンズ', 'シルバー', 'ゴールド', 'プラチナ', 'ダイヤモンド', 'マスター', 'レジェンド'];
/** 難しさのちがい。その学年の目安の子が、基本 約85%・標準 60%・応用 約35% できると見る */
const D = [0, -1.3, 0, 1], W = [0, .25, .45, .3], V0 = 1, VMIN = [0, .3, .2, .25];
/** 200点＝シルバーとゴールドの境。標準の問題が6割できる子が、ちょうど境に来るように、見立ての計算（tests/rank-sim.mjs）で合わせた */
const BASE = .47, STEP = .7, HIGH = 1.8; // プラチナ（300点）より上は、できる割合の差が小さくなるので、点の幅を広げる
const MEASURE = 15;       // 教科ごとに、この数の問題をやるまでは、本来のところの見こみを親に出さない
const HOLD = t => t > 3 ? 50 : 30;          // ランクの下の線からこれだけ下がるまでは落ちない（線の近くで行ったり来たりしないように）
const DROP_DAYS = 7, AGAIN_DAYS = 28, HARD_MIN = 5;
const RP_MAX = 700, RP_WEEK = 30, RP_WEEK_TOP = 24, RP_DAY = 15, RP_DOWN = 10, RP_KEEP = 60, TOP_LINE = 400;
/** 1問で動く大きさ（教科が多いと、1教科の問題が少なくなるので、大きくする）と、本来のところへ寄っていく強さ */
const PACE = n => 3 + 1.4 * n, LEAN = .5;
const MAX = 749, prob = (t, l) => 1 / (1 + Math.exp(D[l] - t)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fresh = g => ({ g, n: 0, t: [0, 0, 0, 0], v: [0, V0, V0, V0], c: [0, 0, 0, 0], off: 0 });
const blank = () => ({ sub: {}, all: {}, badges: [], log: [], p: {}, h: {} });
const state = kid => kid.rank ||= blank();
const EMPTY = blank();
const peekRank = kid => kid.rank || EMPTY;

/** ランクに数える難しさ。数えない時は 0。上の学年の先取りは1つ難しい問題として、下の学年の問題は数えない */
function countAs(e, prev, day, grade) {
  if (e.result === 'free' || e.ctx === 'review' || e.ctx === 'weak' || (e.ctx === 'calc' && e.cv === 2 && !e.les)) return 0; // 記述・まちがい直し・苦手の復習・王との計算勝負
  if (prev && daysBetween(prev, day) < AGAIN_DAYS) return 0;                       // 答えをおぼえているうちの2回目は、力をはかれない
  const l = clamp(e.level || 1, 1, 3), q = Number(/^g(\d)-/.exec(e.unitId)?.[1] || grade); if (e.qtype === 'kanji-write' && l === 1) return 0; // なぞり書き
  return q < grade ? 0 : q > grade ? Math.min(3, l + 1) : l;
}
/** 今の点（0〜749）。100点で1段 */
function points(r) {
  let a = 0, b = 0; for (const l of [1, 2, 3]) { const w = W[l] * r.c[l] / (r.c[l] + 3); a += w * r.t[l]; b += w; }
  let p = 200 + ((b ? a / b : 0) - BASE) / STEP * 100; if (p > 300) p = 300 + (p - 300) * HIGH; p += r.off; return clamp(r.c[3] < HARD_MIN ? Math.min(p, 399) : p, 0, MAX); // ダイヤモンドからは、応用の問題も要る
}
/** 1問。prev は、同じ問題を前に解いた日 */
function rankAnswer(kid, e, prev, day) {
  const grade = gradeOf(kid, day), l = countAs(e, prev, day, grade); if (!l) return; const R = state(kid); let r = R.sub[e.subject];
  if (r && r.g !== grade) R.sub[e.subject] = r = { ...fresh(grade), t: r.t.map(x => x / 2), v: [0, .6, .6, .6], old: r.tier ?? r.old }; // 学年が変わった：前の力を半分だけ引きついで、はかり直す
  r ||= R.sub[e.subject] = fresh(grade);
  const p = prob(r.t[l], l), i = p * (1 - p); r.t[l] = clamp(r.t[l] + r.v[l] * ((e.result === 'ok' ? 1 : 0) - p), D[l] - 3.5, D[l] + 3.5); r.v[l] = Math.max(VMIN[l], 1 / (1 / r.v[l] + i)); r.c[l]++; r.n++;
  if (kid.born && day >= kid.born) { turn(R, grade); const x = R.p[e.subject] ||= newP(0), th = skillAt(x.rp) + (x.rp > points(r) ? LEAN : -LEAN); x.d += PACE(subjectsFor(grade).length) * ((e.result === 'ok' ? 1 : 0) - prob(th, l)); x.n++; } // 今の RP の子なら何割できるか、とくらべる。難しい問題の正解ほど大きく上がり、やさしい問題のまちがいほど大きく下がる
}
/* ---- ランクポイント ---- */
const round = v => Math.round(v * 10) / 10, START = '2000-01-01';
/** その RP の子の力（points の逆） */
const skillAt = rp => BASE + STEP * ((rp > 300 ? 300 + (rp - 300) / HIGH : rp) - 200) / 100;
/** 1つ分：rp、tier 今のランク、best この学年の一番、w 日ごとの終わりの RP（近い7日とその前の1つ）、d まだ当てはめていない動き、n その問題数、more 上限で入りきらず取ってある分 */
const newP = (rp, tier = Math.floor(rp / 100)) => ({ rp, tier, best: tier, w: [[START, rp]], d: 0, n: 0, more: 0 });
/** 学年が変わった時の始まり：1段下の、ゲージ0。総合は教科の平均。1段下より低くなる時は、足りない分を off で足しておき、教科が上がるにつれて減らす */
function nextYear(v, g) {
  const out = {}, subs = subjectsFor(g); for (const s of subs) { const t = Math.max(0, (v[s]?.[1] || 0) - 1); out[s] = t * 100; }
  const avg = round(subs.reduce((a, s) => a + out[s], 0) / subs.length); return { out, avg, off: Math.max(0, Math.max(0, (v.all?.[1] || 0) - 1) * 100 - avg) };
}
function turn(R, g) {
  if (R.g === g) return; const first = R.g == null, y = nextYear(first ? {} : Object.fromEntries(Object.entries(R.p).map(([s, x]) => [s, [x.rp, x.tier]])), g); R.g = g;
  R.p = Object.fromEntries(Object.entries(y.out).map(([s, rp]) => [s, newP(rp)])); R.p.all = { ...newP(round(y.avg + y.off)), avg: y.avg, off: y.off };
}
/** 問題の結果を RP に当てはめる。上限はここだけで決める */
function walk(x, aim, day) {
  const was = x.rp, d = x.d + x.more, before = x.w.filter(([k]) => k < day), near = before.filter(([k], i) => i === before.length - 1 || daysBetween(before[i + 1][0], day) < 7).map(([, v]) => v), last = before.at(-1)[1]; x.d = 0; x.n = 0; x.more = 0;
  const top = Math.min(last + RP_DAY, Math.min(...near) + (last >= TOP_LINE ? RP_WEEK_TOP : RP_WEEK), RP_MAX), low = Math.max(0, last - RP_DOWN, Math.max(...near) - RP_WEEK); let to = was + d, why;
  if (d > 0) { if (to > aim) { to = Math.max(was, aim); why = 'aim'; } if (to > top) { x.more = round(Math.min(RP_KEEP, to - Math.max(was, top))); to = Math.max(was, top); why = 'cap'; } } else to = Math.min(was, Math.max(to, low)); // 上がる時は、本来のところまで
  x.rp = round(to); keep(x, day); return { was, why };
}
/** 日の終わりの RP を残す。7日より前のものは、一番近い1つだけ */
function keep(x, day) { x.w = [...x.w.filter(([k]) => k < day), [day, x.rp]]; while (x.w.length > 1 && daysBetween(x.w[1][0], day) >= 7) x.w.shift(); }
/** RP から、次のランクを決める。上がるのは1回に1段、落ちるのは7日に1段まで */
function step(R, x, s, day, g, out) {
  const to = Math.min(6, Math.floor(x.rp / 100)); let m;
  if (to > x.tier) { x.tier++; const top = x.tier > x.best; m = { s, from: x.tier - 1, to: x.tier, top, g, day }; if (top) { x.best = x.tier; if (!R.badges.some(b => b.s === s && b.t === x.tier && b.g === g)) R.badges.push({ s, t: x.tier, g, day }); } }
  else if (x.tier && x.rp < x.tier * 100 - HOLD(x.tier) && (!x.drop || daysBetween(x.drop, day) >= DROP_DAYS)) { x.tier--; x.drop = day; m = { s, from: x.tier + 1, to: x.tier, g, day }; }
  if (m) { R.log.push(m); (out.rank ||= []).push(m); }
}
/**
 * 学習の区切り（途中でやめた時も）で、RP とランクを見直す。問題を解いている間は動かさない。
 * out.rp は動き [{ s, was, now, why（aim 本来のところに着いた・cap 今日や今週の上限）, own この学習で解いた教科か（取ってあった分だけが入った時は false） }]。neu は、RP ができた後の版の記録か。前の版の記録では、前の決まりのランクも計算し、もらったしるしと王に勝った数を残す
 */
function rankEnd(kid, day, out, neu) {
  const R = kid.rank; if (!R) return; const g = gradeOf(kid, day); let king = null; if (!neu) { const o = {}; oldEnd(kid, R, day, g, o); king = o.rank; }
  if (kid.born && day >= kid.born && (!R.last || day >= R.last)) {
    turn(R, g); const subs = subjectsFor(g), P = R.p, rp = [];
    for (const s of subs) { const x = P[s], r = R.sub[s]; if (!(x.n || x.more) || r?.g !== g) continue; const own = x.n > 0, { was, why } = walk(x, Math.min(RP_MAX, points(r)), day); rp.push({ s, was: Math.floor(was), now: Math.floor(x.rp), why, own }); step(R, x, s, day, g, out); }
    if (rp.length) {
      const A = P.all, avg = round(subs.reduce((t, s) => t + P[s].rp, 0) / subs.length), was = A.rp; if (avg > A.avg) A.off = round(Math.max(0, A.off - (avg - A.avg))); A.avg = avg; A.rp = round(avg + A.off); step(R, A, 'all', day, g, out); rp.push({ s: 'all', was: Math.floor(was), now: Math.floor(A.rp) }); out.rp = rp;
      R.last = day; R.h[day] = { g, v: Object.fromEntries([...subs, 'all'].map(s => [s, [P[s].rp, P[s].tier]])) };
    }
  }
  return neu ? out.rank : king;
}

/* ---- 前の決まり（2026年12月の版。15問で決まり、点がそのままランク）。前の版の記録にだけ使う ---- */
function oldMove(R, r, s, score, day, g, out) {
  const to = Math.min(6, Math.floor(score / 100));
  if (r.tier == null) { r.tier = r.best = r.old == null ? to : Math.max(to, r.old - 1); if (r.tier > to) r.drop = day; delete r.old; return; }
  if (to > r.tier) { r.tier++; const top = r.tier > r.best; if (top) { r.best = r.tier; if (!R.badges.some(b => b.s === s && b.t === r.tier && b.g === g)) R.badges.push({ s, t: r.tier, g, day }); } (out.rank ||= []).push({ s, from: r.tier - 1, to: r.tier, top }); }
  else if (r.tier && score < r.tier * 100 - HOLD(r.tier) && (!r.drop || daysBetween(r.drop, day) >= DROP_DAYS)) { r.tier--; r.drop = day; }
}
function oldEnd(kid, R, day, g, out) {
  const subs = subjectsFor(g); for (const s of subs) { const r = R.sub[s]; if (r?.g === g && r.n >= MEASURE) oldMove(R, r, s, points(r), day, g, out); }
  const l = subs.map(s => R.sub[s]); if (!l.every(r => r?.g === g && r.tier != null)) return;
  if (R.all.g !== g) R.all = { g, old: R.all.tier ?? R.all.old }; oldMove(R, R.all, 'all', l.reduce((t, r) => t + points(r), 0) / l.length, day, g, out);
}
/** 前の決まりで見せていたランク [{ s, t }]。無ければ空（「ランクが新しくなった」を出すかどうか） */
const oldRanks = kid => { const R = peekRank(kid); return [['all', R.all], ...Object.entries(R.sub)].filter(([, r]) => r.tier != null).map(([s, r]) => ({ s, t: r.tier })); };
/** 全国規模のテストの偏差値（親が入れる）。50 をゴールドの線に置き、本来のところとの差の半分だけ、最大1段ぶん、本来のところをずらす。RP は動かさない（その後の学習で、少しずつ寄っていく）。dev が null なら取り消し */
function rankExam(kid, { s, dev }, day) {
  const r = state(kid).sub[s]; if (!r || r.g !== gradeOf(kid, day) || r.n < MEASURE) return { void: true };
  r.off = 0; if (dev != null) r.off = clamp(Math.round((200 + (dev - 50) * 14 - points(r)) / 2), -100, 100); return { exam: r.off };
}
/** その日の終わりの記録 { d, g, v: { 教科か all: [rp, tier] } }。先の日付の記録は見ない */
function shot(R, day) { const d = R.last && R.last <= day ? R.last : Object.keys(R.h).filter(d => d <= day).sort().at(-1); return d ? { d, ...R.h[d] } : null; }
/** その日までの、総合ランクの動き [{ d, g, t }]（お祝いの判定に使う。prize.js） */
const allDays = (kid, day) => { const h = peekRank(kid).h; return Object.keys(h).filter(d => d <= day).sort().map(d => ({ d, g: h[d].g, t: h[d].v.all[1] })); };
/**
 * 画面に出すもの。s は教科か 'all'
 * { tier, rp, score（rp と同じ）, best この学年の一番, left 次のランクまでの RP, at 次までの近さ 0〜1, down 落ちた日（7日の間）, aim 本来のところ（15問やるまで null） }
 */
function rankInfo(kid, s, day) {
  const R = peekRank(kid), g = gradeOf(kid, day), h = shot(R, day); let v = h?.v[s] || [0, 0];
  if (h && h.g !== g) { const y = nextYear(h.v, g), rp = s === 'all' ? round(y.avg + y.off) : y.out[s] || 0; v = [rp, Math.floor(rp / 100)]; }
  const [x, tier] = v, rp = Math.floor(x), log = R.log.filter(x => x.s === s && x.day <= day && x.g === g), last = log.at(-1), down = last && last.to < last.from && daysBetween(last.day, day) < DROP_DAYS ? last.day : null, r = R.sub[s];
  return { s, tier, rp, score: rp, best: Math.max(tier, ...log.map(x => x.to)), left: tier === 6 ? 0 : (tier + 1) * 100 - rp, at: tier === 6 ? 1 : clamp((x - tier * 100) / 100, 0, .99), down, aim: r?.g === g && r.n >= MEASURE ? Math.min(RP_MAX, Math.round(points(r))) : null };
}
/** 偏差値を入れられる教科（15問やった後） */
const measured = (kid, s, day) => rankInfo(kid, s, day).aim != null;
/** 難しさごとの、できる見こみ（5問以上やった所だけ）と、次に練習するとよい難しさ。目安の子とくらべて一番低い所 */
function rankAdvice(kid, s, day) {
  const r = peekRank(kid).sub[s]; if (!r || r.g !== gradeOf(kid, day)) return null; const rate = [1, 2, 3].map(l => r.c[l] >= 5 ? prob(r.t[l], l) : null);
  if (r.c[3] < HARD_MIN && r.t[1] > .3 && r.t[2] > .3) return { rate, lv: 3, few: true };
  const l = [1, 2, 3].filter(l => rate[l - 1] != null).sort((a, b) => r.t[a] - r.t[b])[0]; return l ? { rate, lv: l } : { rate, lv: null };
}
/** 王の「ランク」の挑戦：この学年での自分の一番をこえること。いちばん近い教科 */
function rankGoal(kid, day) {
  return subjectsFor(gradeOf(kid, day)).map(s => rankInfo(kid, s, day)).filter(i => i.best < 6).map(i => ({ s: i.s, to: i.best + 1, left: (i.best + 1) * 100 - i.rp, at: i.best === i.tier ? i.at : 0 })).sort((a, b) => a.left - b.left)[0] || null;
}

return { TIERS, MEASURE, HOLD, DROP_DAYS, RP_MAX, peekRank, rankAnswer, rankEnd, oldRanks, rankExam, allDays, rankInfo, measured, rankAdvice, rankGoal, TIER_NAME };
})();
const mjs_core_prize_js = (() => {
// ランクのお祝い（3つ目の封筒。年間・ハイレベルのプールとは混ぜない）。総合ランクが決めた段に着き、2週間保てたら「お祝いの候補」になり、親が承認して渡す
//   記録：type 'prize'。kid が 'home' … add 封筒に足す・へらす / set 始まるランク from と、段ごとの金額 y（7つの数。0〜6段）。kid が子 … ok 承認（ref '学年.段'、y 額）・paid わたした
//   大事な約束：1つのランクにつき、1学年で1回だけ。後で下がっても返さない。候補は記録から計算するので、どの端末でも同じ。先の日付の記録では候補にならない
const { allDays } = mjs_core_rank_js;
const { dayKey, gradeOf, daysBetween } = mjs_core_dates_js;

const PRIZE_DAYS = 14, PRIZE_MAX = 100000, PRIZE_FROM = 4, PRIZE_EXAMPLE = [0, 0, 0, 0, 1000, 2000, 3000];
const sum = l => l.reduce((a, b) => a + b, 0);
/** 家で1つの設定。rows は type 'prize'・kid 'home' の記録（時刻の順）→ { put 入れた合計, from, y（決めるまで null）, sets [{ d, from, y }], log } */
function prizeHome(rows) {
  const P = { put: 0, from: PRIZE_FROM, y: null, sets: [], log: [] };
  for (const e of rows) { const r = { id: e.id, act: e.act, who: e.who, at: e.at }; if (e.act === 'add') { r.v = Math.max(-P.put, e.v); P.put += r.v; } else { P.from = r.from = e.from; P.y = r.y = e.y; P.sets.push({ d: dayKey(new Date(e.at)), from: e.from, y: e.y }); } P.log.push(r); }
  return P;
}
/** 子への承認・わたした印を当てはめる。2人が押しても、同じ時に押しても、1回分だけ（額は先の方） */
function prizeAct(kid, e, day) { const x = (kid.prize ||= {})[e.ref] ||= { ok: [], paid: [] }, l = x[e.act]; if (!l.some(d => d.who === e.who)) l.push({ who: e.who, at: e.at, day }); if (e.act === 'ok') x.y ??= e.y; return {}; }
/** 段ごとに、2週間保てた最初の日 { '学年.段': 日 } と、今保っている段の始まりの日 since[段] */
function heldDays(kid, today) {
  const hit = {}; let since = {}, g = null; for (const x of allDays(kid, today)) { if (x.g !== g) { g = x.g; since = {}; } for (let t = 1; t <= 6; t++) { if (x.t < t) { delete since[t]; continue; } since[t] ||= x.d; if (daysBetween(since[t], x.d) >= PRIZE_DAYS) hit[`${g}.${t}`] ||= x.d; } }
  return { hit, since: g === gradeOf(kid, today) ? since : {} };
}
/**
 * 1人分。list は [{ ref, g, t, day 保てた日, y 額, st: cand 候補・ok 承認ずみ・paid わたした, ok, paid }]、next は次のお祝い { t, y, since 着いた日, left 保つ残りの日 }（なければ null）
 * 候補になった日より後に、金額をへらしたり、始まるランクを上げたりしても、前に見せた候補は消えず、額もへらない
 */
function prizeFor(P, kid, today) {
  const { hit, since } = heldDays(kid, today), done = kid.prize || {}, list = [];
  for (const ref of new Set([...Object.keys(hit), ...Object.keys(done)])) {
    const [g, t] = ref.split('.').map(Number), day = hit[ref], use = P.sets.filter((s, i) => s.d <= today && (!P.sets[i + 1] || P.sets[i + 1].d >= (day || '9')) && s.from <= t), x = done[ref], y = x?.y ?? Math.max(0, ...use.map(s => s.y[t])); if (!x && !y) continue;
    list.push({ ref, g, t, day, y, ok: x?.ok || [], paid: x?.paid || [], st: x?.paid.length ? 'paid' : x?.ok.length ? 'ok' : 'cand' });
  }
  const g = gradeOf(kid, today); let next = null; for (let t = P.from; P.y && t <= 6 && !next; t++) if (P.y[t] && !list.some(x => x.g === g && x.t === t)) next = { t, y: P.y[t], since: since[t] || null, left: since[t] ? Math.max(0, PRIZE_DAYS - daysBetween(since[t], today)) : null };
  return { list: list.sort((a, b) => a.g - b.g || a.t - b.t), next };
}
/** 封筒の数：earned 手に入れた分（候補をふくむ）、given 承認した分、paid わたした分 */
const prizeSum = lists => { const l = lists.flat(), f = st => sum(l.filter(x => st.includes(x.st)).map(x => x.y)); return { earned: f(['cand', 'ok', 'paid']), given: f(['ok', 'paid']), paid: f(['paid']) }; };

return { PRIZE_DAYS, prizeHome, prizeAct, heldDays, prizeFor, prizeSum, PRIZE_MAX, PRIZE_EXAMPLE };
})();
const mjs_core_store_js = (() => {
// 端末への出し入れは、このファイルだけで行う。
//   localStorage：今の状態（kids は記録帳から作り直せる写し）、暗証番号、見ている人
//   IndexedDB：記録帳（log.js のできごと。消さずに足す）
/** 1台の PC で何台分も試すため、localhost の時だけ ?device=名前 で置き場所を分ける */
const L = globalThis.location, ns = L && /^(localhost|127\.0\.0\.1)$/.test(L.hostname) ? new URLSearchParams(L.search).get('device')?.replace(/\W/g, '') : '';
const KEY = 'kashiko-easy' + (ns ? '@' + ns : ''), APP = 'kashiko-easy';
const VERSION = 1;
const blank = () => ({ app: APP, v: VERSION, rev: 0, device: Math.random().toString(36).slice(2, 10), savedAt: null, pin: null, kids: [] });

function memoryBackend() { const m = new Map(); return { get: k => m.get(k) ?? null, set: (k, v) => { m.set(k, v); }, volatile: true }; }
function browserBackend() {
  try { const s = globalThis.localStorage; s.setItem(KEY + '.t', '1'); s.removeItem(KEY + '.t'); return { get: k => s.getItem(k), set: (k, v) => s.setItem(k, v), volatile: false }; }
  catch { return memoryBackend(); }
}
function check(data) {
  if (!data || typeof data !== 'object' || data.app !== APP) throw new Error('かしこイージーの控えではありません');
  if (data.v > VERSION) throw new Error('新しい版の控えです。アプリを新しくしてから読み込んでください');
  if (!Array.isArray(data.kids)) throw new Error('控えがこわれています');
  for (const k of data.kids) {
    if (typeof k.id !== 'string' || typeof k.name !== 'string' || !Number.isInteger(k.entry)) throw new Error('控えがこわれています');
    for (const f of ['q', 'units', 'days', 'kanji', 'settings']) if (!k[f] || typeof k[f] !== 'object') throw new Error('控えがこわれています');
  }
  return data;
}
function openStore(backend = browserBackend()) {
  const read = k => { try { const t = backend.get(k); return t ? check(JSON.parse(t)) : null; } catch { return null; } };
  let recovered = false, state = read(KEY);
  if (!state) { state = read(KEY + '.prev'); recovered = !!state && !!backend.get(KEY); }
  state ||= blank();
  let error = null, saves = 0;
  const store = {
    get state() { return state; }, get volatile() { return backend.volatile; }, get error() { return error; }, recovered,
    save() {
      state.rev++; state.savedAt = new Date().toISOString();
      try {
        if (saves++ % 20 === 0) { const old = backend.get(KEY); if (old && read(KEY)) backend.set(KEY + '.prev', old); } // 1つ前の控え
        backend.set(KEY, JSON.stringify(state)); error = null;
      } catch (e) { error = e; }
      return !error;
    },
    /** 別のタブなどで新しく保存されていたら読み直す */
    refresh() { const s = read(KEY); if (s && (s.device !== state.device || s.rev > state.rev)) { state = s; return true; } return false; },
    exportText(events = []) { return JSON.stringify({ ...state, link: undefined, events }); },
    importText(text) {
      let d; try { d = JSON.parse(text); } catch { throw new Error('控えのファイルとして読めません'); }
      check(d); const events = Array.isArray(d.events) ? d.events : []; delete d.events; backend.set(KEY + '.before-import', JSON.stringify(state));
      state = { ...blank(), ...d, rev: Math.max(d.rev || 0, state.rev), device: state.device, link: state.link }; store.save(); return events;
    },
    reset() { state = blank(); try { backend.set(KEY + '.prev', ''); } catch { /* 消せなくても、次の保存で上書きされる */ } store.save(); },
  };
  return store;
}
function hashPin(pin, salt) { let h = 2166136261; for (const c of salt + ':' + pin) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); } // 子どもがのぞくのを防ぐ程度のもの

function memoryLog() { const rows = new Map(), meta = new Map(); return { volatile: true, all: async () => [...rows.values()], put: async l => { l.forEach(r => rows.set(r.id, structuredClone(r))); }, getMeta: async k => meta.get(k), setMeta: async (k, v) => { meta.set(k, v); }, clear: async () => { rows.clear(); meta.clear(); } }; }
/** 記録帳の置き場所。使えない時は、その場かぎりの置き場所になる */
async function browserLog() {
  try {
    const db = await new Promise((ok, ng) => { const r = indexedDB.open(KEY, 1); r.onupgradeneeded = () => { r.result.createObjectStore('events', { keyPath: 'id' }); r.result.createObjectStore('meta'); }; r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); r.onblocked = () => ng(new Error('blocked')); });
    db.onversionchange = () => db.close();
    const tx = (names, mode, fn) => new Promise((ok, ng) => { const t = db.transaction(names, mode), r = fn(t); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => ng(t.error); });
    return { volatile: false, all: () => tx('events', 'readonly', t => t.objectStore('events').getAll()), put: l => tx('events', 'readwrite', t => { l.forEach(r => t.objectStore('events').put(r)); }), getMeta: k => tx('meta', 'readonly', t => t.objectStore('meta').get(k)), setMeta: (k, v) => tx('meta', 'readwrite', t => { t.objectStore('meta').put(v, k); }), clear: () => tx(['events', 'meta'], 'readwrite', t => { t.objectStore('events').clear(); t.objectStore('meta').clear(); }) };
  } catch (e) { console.warn('記録帳を開けません', e); return memoryLog(); }
}

return { KEY, VERSION, memoryBackend, browserBackend, check, openStore, hashPin, memoryLog, browserLog };
})();
const mjs_core_hero_js = (() => {
// ヒーローが育つ決まり。全部、記録（log.js）を当てはめた kid.hero から決まる。強くなるのは見た目と演出だけで、問題は変わらない。
const { addDays } = mjs_core_dates_js;
const { keepsOn } = mjs_core_workday_js;

/** 教科の担当。コケマルは、まちがい直し・苦手の復習・ボス戦に来る */
const HERO_OF = { sansu: 'gianote', kokugo: 'fuderia', rika: 'pitariku', shakai: 'chizuma', eigo: 'hello' };
const HELPER = 'kokemaru', HEROES = [...Object.values(HERO_OF), HELPER];
const heroFor = (subject, ctx) => ctx === 'review' || ctx === 'weak' ? HELPER : HERO_OF[subject] || HELPER;
const teamFor = grade => grade <= 2 ? ['gianote', 'fuderia', HELPER] : HEROES;

const LESSON_XP = 5, STAGE_LV = [1, 5, 10], PART_COST = [20, 40, 60];
/** 経験値の合計 → { lv レベル, at 今のレベルに入ってからの分, need 次のレベルまでの全部 } */
function levelOf(xp = 0) { let lv = 1, at = xp; while (at >= 10 + 5 * (lv - 1)) at -= 10 + 5 * (lv++ - 1); return { lv, at, need: 10 + 5 * (lv - 1) }; }
const stageOf = lv => STAGE_LV.filter(n => lv >= n).length;
const blank = () => ({ xp: {}, parts: {}, spent: 0, n: 0, goals: 0, wins: 0, run: { now: 0, goal: 5 }, days: { now: 0, goal: 3, last: null }, race: {} });
const state = kid => kid.hero ||= blank();
const peekHero = kid => kid.hero || blank();
const heroInfo = (kid, id) => { const h = peekHero(kid), l = levelOf(h.xp[id]); return { id, ...l, stage: stageOf(l.lv), part: h.parts[id] || 0 }; };

function addXp(kid, id, n, out) {
  const h = state(kid), a = levelOf(h.xp[id]).lv, b = levelOf(h.xp[id] = (h.xp[id] || 0) + n).lv;
  if (b > a) (out.hero ||= []).push({ id, lv: b, stage: stageOf(b), evolved: stageOf(b) > stageOf(a) });
}
const kingWin = (kid, out, kind, n) => { state(kid).wins++; (out.king ||= []).push({ kind, n }); };
/** 王の「連続正解」の目あて：この14日の自分の一番より1つ上（5〜30）。昔の大きな記録にずっと届かない、ということがないように */
const runGoal = (kid, day) => { let best = 0; for (let i = 0; i < 14; i++) best = Math.max(best, kid.days[addDays(day, -i)]?.run || 0); return Math.min(30, Math.max(5, best + 1)); };

/** 1問：正解なら（ヒントの後でも）経験値1。連続正解と続いた日数も数える。テストの正誤は見せないので、連続正解には入れない */
function heroAnswer(kid, e, day, out) {
  const h = state(kid), D = h.days, R = h.run;
  if (e.result !== 'ng') addXp(kid, heroFor(e.subject, e.ctx), 1, out);
  if (D.last !== day) {
    if (keepsOn(D.last, day)) D.now++; /* 土日・祝日に休んでも切れない */ else { if (D.now) D.goal = Math.min(30, Math.max(3, D.now + 1)); D.now = 1; }
    D.last = day; if (D.now === D.goal) { kingWin(kid, out, 'days', D.now); D.goal += 3; }
  }
  if (e.ctx === 'test' || e.result === 'free') return;
  if (e.result === 'ok') { R.now++; const d = kid.days[day]; d.run = Math.max(d.run || 0, R.now); if (R.now === R.goal) kingWin(kid, out, 'run', R.now); }
  else { R.now = 0; R.goal = runGoal(kid, day); }
}
/** レッスンが1回終わった */
function heroLesson(kid, les, out) {
  const h = state(kid); h.n++; if (out.goal) h.goals++;
  addXp(kid, heroFor(les.s, les.b), LESSON_XP, out); if (les.k === 'test') addXp(kid, HELPER, LESSON_XP, out);
}
/** 計算の勝負。1問あたりの秒（まちがいは10秒足す）で、この5回の自分の一番とくらべる */
const raceTarget = (kid, grade) => { const l = peekHero(kid).race[grade]; return l?.length ? Math.min(...l) : null; };
function heroRace(kid, { g, n, sec, miss }, out) {
  const v = Math.round((sec + miss * 10) / n * 10) / 10, old = raceTarget(kid, g), h = state(kid); h.race[g] = [...(h.race[g] || []), v].slice(-5);
  out.race = { v, old, win: old != null && v < old }; if (out.race.win) kingWin(kid, out, 'race', v);
}
/** この学年での自分の一番のランクをこえた。教科と総合が一度に上がっても、勝ちは1回 */
function heroRank(kid, out, l) { const x = l.find(r => r.top && r.s !== 'all') || l.find(r => r.top); if (x) kingWin(kid, out, 'rank', x.to); }
/** 強化を買う。順番どおりで、足りる時だけ。同じものを2台で同時に買っても、後の方は無かったことになり、枚数もへらない */
function heroBuy(kid, { hero, lv, cost }) {
  const h = state(kid); if (lv !== (h.parts[hero] || 0) + 1 || lv > PART_COST.length || kid.coins < cost) return { void: true };
  h.parts[hero] = lv; kid.coins -= cost; h.spent += cost; return { bought: hero };
}
const nextPart = (kid, id) => { const n = peekHero(kid).parts[id] || 0; return n < PART_COST.length ? { lv: n + 1, cost: PART_COST[n], ok: kid.coins >= PART_COST[n] } : null; };

/** レッスンを終えた時のかしコイン。res = [1回で正解, ヒントか、1回まちがえた後に正解, 2回以上まちがえた後に正解, まちがい]
 *  直せた分もほとんど同じに数える。4つから当てずっぽうに選ぶと、平均で半分ほど（2枚）になる */
function lessonCoins([ok, fix, late, ng]) { const n = ok + fix + late + ng; if (!n) return 2; const r = (ok + fix * .8 + late * .2) / n; return r >= .75 ? 5 : r >= .65 ? 4 : r >= .35 ? 2 : 1; }

/** チーム技：今月、その学年の教科のヒーローが全員1回以上戦ったら、ボス戦で使える */
function teamReady(kid, subjects, day) { const ym = day.slice(0, 7), s = new Set(Object.entries(kid.days).filter(([k]) => k.startsWith(ym)).flatMap(([, d]) => (d.les || []).map(l => l.s))); return subjects.every(x => s.has(x)); }

/* ---- 敵 ---- */
const FOES = { sansu: ['kazu', 'katachi'], kokugo: ['moji', 'yomi'], rika: ['naze', 'fushigi'], shakai: ['doko', 'itsu'], eigo: ['abc', 'kiku'], other: ['wasure', 'ukkari'] };
/** そのレッスンの敵。やった回数で決まるので、予告と同じ敵が、どの端末でも出る */
const foeFor = (kid, les) => { if (les.k === 'test') return 'moyan'; const l = FOES[les.b === 'weak' ? 'other' : les.s] || FOES.other; return l[peekHero(kid).n % l.length]; };

return { HERO_OF, HELPER, heroFor, teamFor, LESSON_XP, levelOf, stageOf, peekHero, heroInfo, heroAnswer, heroLesson, raceTarget, heroRace, heroRank, heroBuy, nextPart, lessonCoins, teamReady, FOES, foeFor, HEROES, STAGE_LV };
})();
const mjs_core_pool_js = (() => {
// ハイレベル用のプール（親がよけておくお金。1枚＝1円）。ハイレベルをクリアするたびに減り、なくなったらゴールドは出ない。
//   「2人で1つ」（初めの設定）と「別々」がある。2人の記録をまたぐので、子ごとの状態（log.js の replay）とは別に、家の全部の記録から計算する
//   記録：type 'pool'（kid は 'home'）… add 足す・へらす / price 1つの額（b 強化なし・m 全員4段。u は前の版が読むため） / mode 1つ・別々。クリアは、子の end の high { id 組, ok, y その時の1つの額 }
//   大事な約束：どの端末でも同じ・合計がプールをこえない・決まった額として見せたものは減らない。そのために、受け口に「届いた順」（row.n。sync.js）に当てはめる。
//     届いた順は後から変わらず、後から届いた記録は必ず後ろに付くので、前に決まった額は動かない。まだ受け口から返ってきていないクリアは「確認中」で、額は決めない。つないでいない端末は、その端末の時刻の順
const { dayKey } = mjs_core_dates_js;
const { NEW_FROM, NEW_TO } = mjs_core_year_js;

const HOME = 'home', HIGH_MAX = 10000, POOL_MAX = 1000000, HIGH_BASE = 10, HIGH_START = { b: HIGH_BASE, m: 50 }, HIGH_STEPS = 4;
/** 前の形 { b, u } の設定は、一番高い額をそのまま残し、強化なしの額を10円と読む（2026-12-27） */
const priceOf = ({ b, u, m }) => m ? { b, m } : { b: Math.min(HIGH_BASE, b + u * HIGH_STEPS), m: b + u * HIGH_STEPS };
/** 前の版の、ゴールドが出ない時のごほうび（かしコイン）。かしコインは 2026-12-27 に画面からなくした。前の記録を読むためだけに残す */
const HIGH_COIN = 10;
/** プールに関係のある記録か */
const poolEvent = e => e.type === 'pool' || e.type === 'fresh' || (e.type === 'end' && !!e.high?.ok && e.high.y > 0);
const sum = l => l.reduce((a, b) => a + b, 0);
const start = () => ({ mode: 'one', one: 0, own: {}, price: HIGH_START, top: 0, put: 0, log: [], got: {}, seen: new Set() });
const copy = s => ({ ...s, own: { ...s.own }, log: [...s.log], got: Object.fromEntries(Object.entries(s.got).map(([k, l]) => [k, [...l]])), seen: new Set(s.seen) });
const all = s => s.one + sum(Object.values(s.own));
/** 残りを ratio の割合で分ける。端数は最後の子へ。合計は必ず total と同じ */
function split(total, ratio) { const ks = Object.keys(ratio).sort(), w = sum(Object.values(ratio)), out = {}; let left = total; ks.forEach((k, i) => { out[k] = i === ks.length - 1 ? left : Math.floor(total * (w ? ratio[k] / w : 1 / ks.length)); left -= out[k]; }); return out; }
function step(s, e) {
  if (e.type === 'end') {
    const day = dayKey(new Date(e.at)), ym = day.slice(0, 7), id = `${e.kid} ${e.high.id}`; if (ym < NEW_FROM || ym > NEW_TO) return; const l = s.got[e.kid] ||= [];
    if (s.seen.has(id)) { l.push({ ref: e.id, day, y: 0, dup: true }); return; } s.seen.add(id); // 同じ組のごほうびは1回だけ
    const y = Math.min(e.high.y, s.top || HIGH_START.m, s.mode === 'one' ? s.one : s.own[e.kid] || 0); if (s.mode === 'one') s.one -= y; else if (y) s.own[e.kid] -= y;
    l.push({ ref: e.id, day, y, want: e.high.y }); return;
  }
  const row = { id: e.id, act: e.act, who: e.who, at: e.at, to: e.to, v: e.v };
  if (e.act === 'price') { s.price = priceOf(e); s.top = Math.max(s.top, s.price.m); Object.assign(row, s.price); }
  else if (e.act === 'add') {
    const put = (k, v) => { const now = k ? s.own[k] || 0 : s.one, d = Math.max(-now, v); if (k) s.own[k] = now + d; else s.one = now + d; return d; }; // へらすのは、残りまで
    if (s.mode === 'one') row.v = put(null, e.v); else if (e.to !== 'one') row.v = put(e.to, e.v); else row.v = sum(Object.entries(split(Math.abs(e.v), Object.fromEntries(Object.keys(s.own).map(k => [k, 1])))).map(([k, v]) => put(k, Math.sign(e.v) * v))); // 切り替えと行きちがいになった分は、みんなで同じだけ分ける
    s.put += row.v;
  } else if (e.act === 'mode') {
    const rest = all(s); row.was = s.mode; row.v = rest; if (e.v === s.mode) return; s.mode = e.v;
    if (e.v === 'one') { s.one = rest; s.own = {}; } else { s.one = 0; s.own = split(rest, e.split); row.own = { ...s.own }; }
  }
  s.log.push(row);
}
/**
 * rows [{ e, n 届いた順 }]、linked つないでいるか → {
 *   mode, price, put 入れた合計, rest 残りの全部, own 子ごとの残り, log 親の記録（古い順）, got 子ごとの決まった分 [{ ref, day, y, want, dup }],
 *   wait 子ごとの確認中 [{ ref, day, want }], soon まだ届いていない分も入れた見こみ（同じ形）, late 届いていないプールの記録の数 }
 */
function poolInfo(rows, linked) {
  const from = {}; for (const { e } of rows) if (e.type === 'fresh' && !(from[e.kid] > e.at)) from[e.kid] = e.at; // 「はじめからにする」より前のクリアは数えず、その分はプールにもどす（承認ずみの分は gold.js の cut で引く）
  const list = rows.filter(r => poolEvent(r.e) && r.e.type !== 'fresh' && !(r.e.type === 'end' && r.e.at < from[r.e.kid])), at = (a, b) => a.e.at < b.e.at ? -1 : a.e.at > b.e.at ? 1 : a.e.id < b.e.id ? -1 : 1, sent = list.filter(r => r.n != null).sort((a, b) => a.n - b.n), rest = list.filter(r => r.n == null).sort(at);
  const s = start(); for (const r of sent) step(s, r.e); if (!linked) for (const r of rest) step(s, r.e); const t = copy(s), wait = {};
  if (linked) for (const r of rest) { step(t, r.e); if (r.e.type === 'end') { const x = t.got[r.e.kid]?.at(-1); if (x?.ref === r.e.id && !x.dup) (wait[r.e.kid] ||= []).push({ ref: r.e.id, day: x.day, want: x.y }); } }
  const out = s => ({ mode: s.mode, price: s.price, put: s.put, rest: all(s), own: s.own, log: s.log, got: s.got });
  return { ...out(s), wait, soon: out(t), late: linked ? rest.filter(r => r.e.type === 'pool').length : 0 };
}
/** その子が使える残り */
const restOf = (p, id) => p.mode === 'one' ? p.rest : p.own[id] || 0;
/** 子の状態に付けておく控え（kid.pool）。kid.gold の計算（gold.js）と画面は、これだけを見る */
const poolFor = (p, id) => ({ mode: p.mode, price: p.price, put: p.put, rest: restOf(p, id), free: restOf(p.soon, id), got: p.got[id] || [], wait: p.wait[id] || [] });
/** 残りが少ない：一番高い額で10回分より少ない */
const poolLow = (p, id) => p.put > 0 && restOf(p, id) < p.price.m * 10;

return { HOME, HIGH_COIN, poolEvent, poolInfo, restOf, poolFor, poolLow, HIGH_MAX, POOL_MAX, HIGH_STEPS };
})();
const mjs_core_gold_js = (() => {
// かしコインゴールドの決まり（1枚＝1円。お試しシーズン 2026年12月25日〜2027年3月と、本番 2027年4月〜2028年3月）。全部、記録（log.js）を当てはめた kid.gold から計算する。
//   本番は 年間の金額 ÷ 12 ＝ 月の額。お試しは、入れた額を4か月（12〜3月）で同じ額に分ける。金額はシーズンごとに別で、4月に本番の金額を入れるまでは出ない。月の分を4つの節目に分け、着くたびに「もらう」か「強化する（ためる）」を選ぶ。ためた分は、4つ目の節目に着いたらその月のうちに、着かなければ月が替わった時に、まとめてもらえる（2026-12-27）
//   強化はヒーローごとに4段。節目を1つためると、教科の数だけ強化できる（小5・6は5回、小1・2は2回）。4つためると、ちょうど全員が4段。もらった後も、強化は月末まで残る
//   印（v: 2）のない keep・back は前の決まりのもの。強化には数えず、その節目は「選ぶ」にもどす
//   その月のうちに着かなかった節目は、後から終えても出ない。次の月にもくりこさず、プールに残って親のものになる（2026-12-27）
//   ハイレベルの分は、別のプールから出る（pool.js）。ここでは、決まった分（kid.pool）を月ごとに足すだけ。クリアするごとに、すぐもらえる
//   大事な約束：①合計は「年間の金額＋プールに入れた合計」をこえない ②終えていない分・次の月の分は出ない ③前に見せた額は減らない ④金額は親が入れるまで 0 ⑤2026年12月25日より前は出さない
//   ③のために：節目に着いたことは、その時の端末が記録に残す（reach。月・何番目・その時の月の額）。問題の数や設定が後で変わっても、着いた節目は消えない。どの端末でも、同じ記録からは同じ額になる
//   ゴールドの1つ1つに番号を付けて数える：'2027-04.1'〜'.4' 節目の分 / '2027-04.h' ハイレベルの分 / 'old' 前の版（2026年12月）の形でたまった分。お試しの金額にふくめて数える
const { allVers, TEST_PASS } = mjs_core_progress_js;
const { NEW_FROM, NEW_TO, YEAR_FROM, isNew, isTry } = mjs_core_year_js;
const { HIGH_COIN } = mjs_core_pool_js;
const { HERO_OF } = mjs_core_hero_js;

const YEAR_MAX = 1000000, STEPS = 4;
/** 強化できるヒーロー（教科の担当だけ）。n は教科の数（2か5） */
const powerTeam = n => n <= 2 ? [HERO_OF.sansu, HERO_OF.kokugo] : Object.values(HERO_OF);
const blank = () => ({ set: [], m: {}, r: {}, keep: {}, keep2: {}, pow: {}, gift: {}, asks: [], dec: {}, fast: {}, back: {}, cut: 0 });
const state = kid => { const g = kid.gold ||= blank(); for (const [k, v] of Object.entries(blank())) g[k] ||= v; return g; };
const NONE = blank();
const peekGold = kid => kid.gold ? { ...NONE, ...kid.gold } : NONE;
/** 早い方の日を残す（後から届いた記録でも、日が後ろへ動かないように） */
const first = (o, k, day) => { if (!o[k] || day < o[k]) o[k] = day; };
const sum = l => l.reduce((a, b) => a + b, 0), ymOf = d => d.slice(0, 7), inYear = ym => ym >= NEW_FROM && ym <= NEW_TO;
/** ゴールドのある月（to まで） */
const goldMonths = to => { const out = []; for (let y = +NEW_FROM.slice(0, 4), m = +NEW_FROM.slice(5); ; m === 12 ? (y++, m = 1) : m++) { const k = `${y}-${String(m).padStart(2, '0')}`; if (k > to || k > NEW_TO) return out; out.push(k); } };

/* ---- 金額 ---- */
const byYear = (year, ym) => ym.endsWith('-03') ? year - Math.floor(year / 12) * 11 : Math.floor(year / 12);
/** シーズンの金額 → その月の額。本番は12で割り、お試しは4か月で同じ額に分ける（2026-12-27）。余りは最後の3月に足す */
const monthCap = (year, ym) => ym < YEAR_FROM ? Math.floor(year / 4) + (ym === '2027-03' ? year % 4 : 0) : byYear(year, ym);
/** その月に使う設定。変えた金額は次の月から。初めて入れた月だけは、その月から使う */
const inUse = (l, ym) => l.findLast(s => ymOf(s.d) < ym) || l.findLast(s => ymOf(s.d) === ym);
/** そのシーズンの間に入れた設定だけ。前の版で入れた1年分の金額（y が無い）は、お試しには使わない */
const setsFor = (kid, ym) => peekGold(kid).set.filter(s => ym < YEAR_FROM ? s.y && s.d < YEAR_FROM : s.d >= YEAR_FROM);
/** その月に使うシーズンの金額。お試しは、初めて入れたのが1月より後でも、始まりの12月から使う（今日までの分を無かったことにしない） */
const yearFor = (kid, ym) => { const l = setsFor(kid, ym), m0 = l.length ? ymOf(l[0].d) : ym; return inUse(l, isTry(ym) && m0 > ym ? m0 : ym)?.v || 0; };
/** その月の額。後から金額がへっても、節目で見せた時の額は下げない。どの月も「そのシーズンに入れた中で一番大きい金額」の月割りをこえない */
function capFor(kid, ym, today = '9') {
  const g = peekGold(kid), pins = Object.entries(g.r[ym]?.c || {}).filter(([, d]) => d <= today).map(([c]) => +c); const v = yearFor(kid, ym); // お試しは、前の形でもう出た分を先に引いてから割る（二重に払わない）
  return Math.min(Math.max(monthCap(isTry(ym) ? Math.max(0, v - oldSum(kid, today) - g.cut) : v, ym), 0, ...pins), monthCap(Math.max(0, ...setsFor(kid, ym).map(s => s.v)), ym));
}
/** 節目 k（1〜4）の額。割り切れない分は4つ目に足す */
const stepYen = (cap, k) => k < STEPS ? Math.floor(cap / STEPS) : cap - Math.floor(cap / STEPS) * (STEPS - 1);
/** ハイレベル1つの額（強化1回ごとに上がり、全員4段でちょうど最大。power は goldInfo の power）{ y 決めた額, now 今クリアしたら出る額（残りが少ない時は残りまで。確認中の分も引いておく） }。プールが空なら0 */
function highPrice(kid, ym, power) { const p = kid.pool, y = p?.put && inYear(ym) ? p.price.b + (power?.total ? Math.floor((p.price.m - p.price.b) * power.used / power.total) : 0) : 0, now = Math.min(y, p?.free || 0, p?.rest || 0); return now > 0 ? { y, now } : { y: 0, now: 0 }; }

/* ---- 記録を当てはめる ---- */
function goldSet(kid, e, day) { state(kid).set.push({ d: day, v: e.v, who: e.who, y: e.y }); return {}; }
/** 読まずに押しただけのレッスン：1問が平均3秒より短く、1回で正解が半分より少ない。早くて正しい子は当てはまらない */
const tooFast = ([ok, ...x], sec) => { const n = x.reduce((a, b) => a + b, ok); return n >= 3 && sec < n * 3 && ok * 2 < n; };
/** この端末の時計が前にもどっていないか。lastAt は、この端末の前の記録のうち一番後の時刻 */
const clockBack = (now, lastAt) => !!lastAt && new Date(lastAt) - now > 600000;
/** ゴールドの代わりのごほうび（かしコイン）。同じ番号には1回だけ */
function gift(kid, ref, out) { const g = state(kid); if (g.gift[ref]) return; g.gift[ref] = 1; kid.coins += HIGH_COIN; out.gift = HIGH_COIN; }
/** レッスンが1回終わった。high は、ハイレベルの組の結果 { id, ok クリア, y その時の1つの額（0 はゴールドなしの時） }。額を決めるのは pool.js */
function goldEnd(kid, e, day, goalSec, out) {
  const g = state(kid); if (e.ck) g.back[day] = (g.back[day] || 0) + 1; if (e.f) { g.fast[day] = (g.fast[day] || 0) + 1; out.fast = true; }
  if (e.high?.ok) {
    if (!e.high.y) gift(kid, e.high.id, out); first(kid.high ||= {}, e.high.id, day); out.high = { ref: e.id, y: e.high.y };
  }
  if (e.gold && day < YEAR_FROM) oldEnd(kid, e, day, goalSec);
}
function goldAct(kid, e, day) {
  const g = state(kid);
  switch (e.act) {
    case 'ask': case 'back': g.asks.push({ id: e.id, t: e.act, yen: e.yen, items: e.items || { old: e.yen }, day, at: e.at, b: e.b, v: e.v, n: e.n }); return {};
    case 'gift': { const out = {}; gift(kid, e.ref, out); return out; }
    case 'reach': { if (!inYear(e.ym) || e.ym > ymOf(day) || (e.ym < ymOf(day) && !e.in)) return { void: true }; /* in は、その月のうちに着いていたのに、2台の記録がそろうのがおくれた分 */ const r = g.r[e.ym] ||= { s: {}, c: {} }; for (let k = 1; k <= e.s; k++) first(r.s, k, day); if (e.c) first(r.c, e.c, day); return {}; }
    case 'keep': if (ymOf(e.item) !== ymOf(day)) return { void: true }; if (e.v !== 2) first(g.keep, e.item, day); else if (!g.keep2[e.item] || day < g.keep2[e.item].d) g.keep2[e.item] = { d: day, n: e.n }; return {}; // 強化は、その月のうちだけ
    case 'power': if (e.ym !== ymOf(day)) return { void: true }; (g.pow[e.ym] ||= []).push({ h: e.h, d: day }); return {}; // 回数と段の上限は、見る時に数える
  }
  const d = g.dec[e.ref] ||= { ok: [], no: [], paid: [] }; if (!d[e.act].some(x => x.who === e.who)) d[e.act].push({ who: e.who, at: e.at, day, text: e.text }); return {}; // 端末の時計のずれで、申し込みより前の時刻になることもあるので、番号で残しておく
}

/** 「はじめからにする」より前に承認した・わたした分。お試しシーズンの額から先に引いてから割る（二重に払わない）。before はそれより前の記録、all は全部（承認や入金の印だけ、後から付くことがある） */
function goldCut(kid, before, all) {
  const t = {}; for (const e of before) if (e.type === 'gold' && (e.act === 'ask' || e.act === 'back')) goldAct(t, e, ''); for (const e of all) if (e.type === 'gold' && ['ok', 'no', 'paid'].includes(e.act)) goldAct(t, e, '');
  state(kid).cut = Math.max(0, sum(goldAsks(t).filter(agreed).map(a => a.t === 'back' ? -a.yen : a.yen)));
}

/* ---- 見る ---- */
const tryKey = k => k === 'old' || ymOf(k) < YEAR_FROM;
/** 着いた節目の数（記録に残ったもの） */
const reached = (kid, ym, today) => { const s = peekGold(kid).r[ym]?.s || {}; let k = 0; while (k < STEPS && s[k + 1] <= today) k++; return k; };
const highSum = (kid, ym, today) => { const l = (kid.pool?.got || []).filter(h => !h.dup && ymOf(h.day) === ym && h.day <= today); return { n: l.length, yen: sum(l.map(h => h.y)), wait: (kid.pool?.wait || []).filter(h => ymOf(h.day) === ym).length }; };
/** 申し込みの一覧（t：ask もらう・back もどす）。承認が1つでもあれば承認（同時に見送りと押しても、承認が勝つ）。2人が承認しても、1回分だけ */
function goldAsks(kid) {
  const g = peekGold(kid); return g.asks.map(a => { const d = g.dec[a.id] || { ok: [], no: [], paid: [] }; return { ...a, ...d, st: d.paid.length ? 'paid' : d.ok.length ? 'ok' : d.no.length ? 'no' : 'wait' }; });
}
const agreed = a => a.st === 'ok' || a.st === 'paid';
/** その月の強化 { n 教科の数, used 使った回数, total 全部の回数, slots 使える回数, left あと何回, by ヒーローごとの段 }。上限をこえた分は、記録の順で後の方を数えない */
function powerIn(g, ym, parts, today) {
  const on = parts.filter(p => p.boost), n = Math.max(0, ...on.map(p => p.boost)), team = powerTeam(n), slots = sum(on.map(p => p.boost)), by = {}; let used = 0;
  for (const x of g.pow[ym] || []) if (x.d <= today && used < slots && team.includes(x.h) && (by[x.h] || 0) < STEPS) { by[x.h] = (by[x.h] || 0) + 1; used++; }
  return { n, used, total: n * STEPS, slots, left: Math.min(slots, n * STEPS) - used, by };
}
/**
 * 全部のまとめ。
 *   earned たまった分 / given 承認してわたした分（もどした分を引く） / wait 返事待ち / left 今もらえる分 / over わたしすぎ / power 今月の強化（powerIn） / undo 前の決まりの強化から「選ぶ」にもどした節目 { n, yen }
 *   year 今のシーズンに入れた金額（tryYear はお試しの金額）
 *   two 今のシーズンの分（year）・お試しの分（trial）・ハイレベルの分（high）ごとの { earned たまった, given 承認した, paid もうわたした }
 *   stay その月に終わらず、プールに残った分 { year 今のシーズン, trial お試し }
 *   now 今月 { ym, cap, s 着いた節目, parts, high, power } / months 月ごと / lump まとめてもらえる分（月が終わった分・ハイレベル・4つ目まで着いた月の強化の分）の番号と額
 */
function goldInfo(kid, today) {
  const g = peekGold(kid), ym = ymOf(today), asks = goldAsks(kid), got = {}, held = {}, coming = {}, paid = {};
  for (const a of asks) for (const [k, v] of Object.entries(a.items)) { const s = a.t === 'back' ? -1 : 1; if (a.st === 'paid') paid[k] = (paid[k] || 0) + s * v; if (agreed(a)) got[k] = (got[k] || 0) + s * v; else if (a.st === 'wait') (a.t === 'back' ? coming : held)[k] = (a.t === 'back' ? coming : held)[k] + v || v; }
  // キッズバンクで戻した分（番号が kbask- で始まる。v は付けない。新しい v を作ると、更新前の端末が記録を捨てて額がずれる）は、持っているゴールドに戻るだけ。強化に使うかは、子どもが後で選ぶ（本人 2026-12-27）。soft：その前にキッズバンクが v: 2 で書いた分。もう強化に使った回数に足りない時だけ、強化用のまま数える
  const soft = {}, back = {}, was = new Set(), take = {}; // back 今の決まりでもどした節目 → 教科の数 / was 前の決まりでもどした節目 / take 「もらう」を選んだ分（返事待ちも）。強化にためた分の申し込み（b）は入れない
  for (const a of asks) if (a.t === 'back' && agreed(a) && a.ok.length) { const d = a.ok.map(x => x.day).sort()[0]; for (const k of Object.keys(a.items)) if (ymOf(k) === ymOf(d)) { const bank = a.id.startsWith('kbask-'); if (a.v === 2) (bank ? soft : back)[k] = a.n; else if (!bank) was.add(k); } }
  for (const a of asks) if (a.st !== 'no' && !a.b && (a.t !== 'back' || agreed(a))) for (const [k, v] of Object.entries(a.items)) take[k] = (take[k] || 0) + (a.t === 'back' ? -v : v);
  const value = {}; const list = goldMonths(ym).map(m => {
    const cap = capFor(kid, m, today), s = reached(kid, m, today), high = highSum(kid, m, today); if (high.yen) value[m + '.h'] = high.yen;
    const make = use => [1, 2, 3, 4].map(k => {
      const id = `${m}.${k}`, yen = stepYen(cap, k), on = k <= s, x = got[id] || 0, w = held[id] || 0, k2 = g.keep2[id]; if (on && yen) value[id] = yen;
      const boost = on && yen && !((m === ym ? take[id] : 0) > 0) ? (k2 && k2.d <= today ? k2.n : 0) || back[id] || (use.has(id) ? soft[id] : 0) || 0 : 0, undo = on && yen > 0 && !k2 && !back[id] && x <= 0 && !w && ((g.keep[id] && g.keep[id] <= today) || was.has(id)); // boost：強化にためた節目（1つで強化できる回数）
      return { id, k, yen, boost, undo, st: !on ? 'lock' : w ? 'wait' : x > 0 ? coming[id] ? 'coming' : 'got' : m < ym ? 'late' : boost ? 'keep' : 'open' };
    });
    const use = new Set(), did = (g.pow[m] || []).filter(x => x.d <= today).length; let parts = make(use);
    for (const id of Object.keys(soft).filter(id => ymOf(id) === m).sort()) if (sum(parts.map(p => p.boost)) < did) { use.add(id); parts = make(use); }
    return { ym: m, cap, s, parts, high, power: powerIn(g, m, parts, today), sum: sum(parts.filter(p => p.st !== 'lock').map(p => p.yen)) + high.yen };
  });
  const old = oldSum(kid, today); if (old) value.old = old;
  const now = list.at(-1)?.ym === ym ? list.at(-1) : { ym, cap: 0, s: 0, parts: [], high: { n: 0, yen: 0, wait: 0 }, power: powerIn(g, ym, [], today), sum: 0 };
  const ready = new Set(now.s >= STEPS ? now.parts.filter(p => p.boost).map(p => p.id) : []), undone = now.parts.filter(p => p.undo);
  for (const k of Object.keys(held)) held[k] = Math.min(held[k], Math.max(0, (value[k] || 0) - (got[k] || 0))); // 2台が通信なしで同じ分を申し込んだ時は、1回分だけを返事待ちと数える
  const rest = {}; for (const k of new Set([...Object.keys(value), ...Object.keys(got), ...Object.keys(held)])) { const v = (value[k] || 0) - (got[k] || 0) - (held[k] || 0); if (v) rest[k] = v; }
  const over = sum(Object.values(rest).filter(v => v < 0).map(v => -v)), lump = Object.fromEntries(Object.entries(rest).filter(([k, v]) => v < 0 || k === 'old' || ymOf(k) < ym || k.endsWith('h') || ready.has(k))), pool = sum(Object.values(lump));
  for (const p of now.parts) p.rest = p.id in lump || p.boost ? 0 : Math.max(0, rest[p.id] || 0); // 今もらえる残り。キッズバンクで好きな額だけ換金すると、節目の一部だけが残る（2026-12-27）
  const kind = f => { const t = o => sum(Object.entries(o).filter(([k]) => f(k)).map(([, v]) => v)); return { earned: t(value), given: t(got), paid: t(paid) }; }; // 年間の分とハイレベルの分は、封筒が別なので混ぜない
  const stay = f => sum(list.filter(m => m.ym < ym && f(m.ym)).flatMap(m => m.parts).filter(p => p.st === 'lock').map(p => p.yen));
  const earned = sum(Object.values(value)), given = sum(Object.values(got)), wait = sum(Object.values(held));
  return { on: isNew(today) && (now.cap > 0 || earned > 0 || asks.length > 0 || kid.pool?.put > 0), now, months: list, asks, earned, given, wait, old, over, lump, pool: Math.max(0, pool), left: Math.max(0, pool) + (pool >= 0 ? sum(now.parts.map(p => p.rest)) : 0), power: now.power, undo: { n: undone.length, yen: sum(undone.map(p => p.yen)) }, room: Math.max(0, earned - given - wait), value, got, stay: { year: stay(m => isTry(m) === isTry(ym)), trial: stay(isTry) }, year: setsFor(kid, ym).at(-1)?.v || 0, tryYear: setsFor(kid, NEW_FROM).at(-1)?.v || 0, two: { year: kind(k => !k.endsWith('h') && tryKey(k) === ym < YEAR_FROM), trial: kind(k => !k.endsWith('h') && tryKey(k)), high: kind(k => k.endsWith('h')) } };
}
/** 今月の、そのヒーローの強化の段（0〜4） */
const boostOf = (kid, today, id) => isNew(today) ? goldInfo(kid, today).power.by[id] || 0 : 0;
/** もどせる分：今月の節目のうち、「もらう」を選んで承認された分だけ（ほかの月・返事待ち・もどす申し込み中のものは入らない） */
const canBack = info => info.now.parts.filter(p => p.st === 'got' && !p.boost && info.got[p.id] > 0).map(p => ({ ...p, yen: Math.min(p.yen, info.got[p.id]) })); // 一部だけ換金した節目は、換金した額だけ
/** 親が承認してよいか。だめならわけを返す */
function askTrouble(kid, a, today) {
  const i = goldInfo(kid, today);
  if (a.t === 'back') return Object.keys(a.items).some(k => ymOf(k) !== ymOf(today)) ? 'month' : Object.entries(a.items).some(([k, v]) => (i.got[k] || 0) < v) ? 'over' : null;
  return Object.entries(a.items).some(([k, v]) => v > 0 && (i.got[k] || 0) + v > (i.value[k] || 0)) || i.given + a.yen > i.earned ? 'over' : null;
}
/** 見た目だけの決まり（額は変えない）：100円以上は金塊、それより少なければ金のコイン（2026-12-25） */
const BAR_YEN = 100, goldBar = yen => yen >= BAR_YEN;
/** 合格しても数えないテスト：前に合格した単元（前の版の問題での合格もふくむ）と、同じ日の受け直し */
const testDup = (kid, unitId, today) => allVers(kid, unitId).some(u => u.tests.some(t => t.d === today || (t.total && t.score >= t.total * TEST_PASS)));
/** 親が承認の前に見る「気になる所」。since より後の日だけ */
function goldSigns(kid, today, since = '') {
  const g = peekGold(kid), pick = o => Object.entries(o).filter(([d]) => d >= since && d <= today), many = Object.entries(kid.days).filter(([d, v]) => d >= since && d <= today && (v.les?.length || 0) >= 10).map(([d]) => d);
  return { back: pick(g.back).map(([d]) => d), ahead: Object.keys(kid.days).filter(d => d > today && kid.days[d].n), fast: pick(g.fast).reduce((t, [, n]) => t + n, 0), many };
}

/* ---- 前の形（2026年12月の版。作業13）の記録を読む ---- */
// 前の版は、目標の日40%・レッスン40%・テスト20%で配っていた。新しい版の端末は、この記録をもう作らない。前の版の画面で見せた額だけを、'old' としてのこす。新しい版でレッスンを始めた後（kid.v5）のテストと直しでは、ふやさない
const DAYS = 20, PART = { day: 40, map: 40, test: 20 }, FIX = 10, oldMonth = (g, ym) => g.m[ym] ||= { d: {}, p: {}, c: {}, ts: {}, fx: {} };
function goldTest(kid, e, day) { if (!kid.v5 && day < YEAR_FROM && !e.dup && e.total && e.score >= e.total * TEST_PASS) first(oldMonth(state(kid), ymOf(day)).ts, e.unitId, day); }
function goldFix(kid, e, day) { if (!kid.v5 && day < YEAR_FROM && e.ctx === 'review' && e.les && e.result !== 'ng') first(oldMonth(state(kid), ymOf(day)).fx, e.key, day); }
function oldEnd(kid, { les, gold: p }, day, goalSec) {
  const g = state(kid), m = oldMonth(g, ymOf(day)); first(m.p, `${p.b}.${p.t}`, day); if (p.c) first(m.c, p.c, day); if (p.k) g.back[day] = (g.back[day] || 0) + 1;
  if (p.f) { g.fast[day] = (g.fast[day] || 0) + 1; return; } const D = m.d[day] ||= { n: 0 }, [max, min] = les.goal; D.n++; if (!D.hit && (D.n >= max || (D.n >= min && kid.days[day].sec >= goalSec))) D.hit = 1;
}
const upTo = (o, today) => Object.entries(o).filter(([, d]) => d <= today).map(([k]) => k);
/** 前の形の1か月の額。新しい版で入れた金額（y が付く）では、ふえない */
function oldYen(kid, ym, today) {
  const g = peekGold(kid), m = g.m[ym]; if (!m || ym >= YEAR_FROM) return 0; const ds = Object.entries(m.d).filter(([d]) => d <= today), hit = Math.min(DAYS, ds.filter(([, v]) => v.hit).length), n = sum(ds.map(([, v]) => v.n)), tests = upTo(m.ts, today).length + Math.floor(upTo(m.fx, today).length / FIX);
  const cap = Math.max(byYear(inUse(g.set.filter(s => !s.y), ym)?.v || 0, ym), ...upTo(m.c, today).map(Number));
  return Math.max(0, ...upTo(m.p, today).map(k => k.split('.').map(Number)).map(([b, t]) => { const q = Math.min(4, Math.floor(n * 4 / b)), T = t || 1; return Math.floor(cap * ((hit * PART.day / DAYS + q * (t ? PART.map : PART.map + PART.test) / 4) * T + PART.test * Math.min(t, tests)) / (100 * T)); }));
}
const oldSum = (kid, today) => sum(Object.keys(peekGold(kid).m).map(ym => oldYen(kid, ym, today)));

return { YEAR_MAX, powerTeam, peekGold, goldMonths, monthCap, yearFor, capFor, stepYen, highPrice, goldSet, tooFast, clockBack, goldEnd, goldAct, goldCut, reached, goldAsks, goldInfo, boostOf, canBack, askTrouble, BAR_YEN, testDup, goldSigns, goldTest, goldFix, oldYen, oldSum, STEPS, goldBar };
})();
const mjs_core_log_js = (() => {
// 記録のもと。1つ1つのできごとを、消さずに足していく。今の状態（進み具合・コイン・間違い直しの日）は、これを順に当てはめれば作り直せる。
//   type: kid 名前と学年 / set 設定 / start・end 学習の始まりと終わり（les があれば1回のレッスン。daily は前の形の「きょうの学習」） / lesson 説明 / answer 1問 / step 単元の区切り / test まとめテスト / write 書き順の練習 / mark 親の評価 / buy ヒーローの強化 / exam 外のテストの偏差値（親） / gold ゴールド（act: reach 節目に着いた・keep ブーストする・ask もらう申し込み・back もどす申し込み・ok 承認・no 見送り・paid 入金した／引いた・gift ゴールドの代わりのかしコイン） / pool ハイレベル用のプール（家で1つ。kid は 'home'。pool.js） / prize ランクのお祝い（prize.js）
//   end の high は、ハイレベルの組の結果（id・ok クリア・y その時の1つの額）、f は読まずに押しただけの回、ck は時計が前にもどっていた回。gold は、2027年3月までの前の形の控え（読むだけ）
//   end の rp:1 は、ランクポイントができた後の版の印（rank.js）
//   ver は、その時の単元の版（単元のファイルの version）。answer は始めから、lesson・step・test・end は 2026年12月25日の後の版から付く（withVer）
//   cv:2 が付いた answer・end は、かしコインを「レッスンを終えた分」で数える（11 から）。付いていない前の記録は、前の決まり（正解1つで1枚）のまま
const { newKid, record, unitState, dayState, addTest, fixAnswer, addCoins, TEST_PASS } = mjs_core_progress_js;
const { heroAnswer, heroLesson, heroRace, heroRank, heroBuy, lessonCoins, HEROES } = mjs_core_hero_js;
const { rankAnswer, rankEnd, rankExam } = mjs_core_rank_js;
const { goldSet, goldTest, goldFix, goldEnd, goldAct, goldCut, powerTeam, YEAR_MAX } = mjs_core_gold_js;
const { HOME, HIGH_MAX, POOL_MAX, HIGH_STEPS } = mjs_core_pool_js;
const { prizeAct, PRIZE_MAX } = mjs_core_prize_js;
const { dayKey, addDays } = mjs_core_dates_js;
const { GOAL_SEC_OLD, goalSec, TUNE_CAP } = mjs_core_time_js;
const { isNew, YEAR_FROM } = mjs_core_year_js;

const TYPES = ['kid', 'set', 'start', 'end', 'lesson', 'answer', 'step', 'test', 'write', 'mark', 'buy', 'exam', 'gold', 'pool', 'prize', 'fresh'];
/** 記録の形の番号。種類や、validEvent が通すものを増やしたら1つ上げる。上がった時、端末は受け口を最初から読み直す（古い版の時に知らずに捨てた記録を取りもどすため。sync.js） */
const FORMAT = 7;
const LES = ['learn', 'drill', 'challenge', 'test', 'bonus', 'high', 'review'], GOAL_SEC = GOAL_SEC_OLD;
const SUBS = ['kokugo', 'sansu', 'rika', 'shakai', 'eigo'];
/** レッスンの印 { k 種類, u 単元, s 教科, b ボーナスの中身, goal その日の目標 [回数, 10分をこえた時の回数] } */
const okLes = l => l == null || (LES.includes(l.k) && (l.u == null || /^[\w-]{3,60}$/.test(l.u)) && (l.s == null || SUBS.includes(l.s)) && Array.isArray(l.goal) && l.goal.length === 2 && l.goal.every(n => Number.isInteger(n) && n > 0));
const PARENTS = { papa: 'おとうちゃん', mama: 'おかあちゃん' };
let seq = 0;
/** 重ならない番号：端末＋時刻＋通し番号＋でたらめな字 */
function makeEvent(dev, kid, type, fields = {}, now = new Date()) {
  const r = Math.random().toString(36).slice(2, 7).padEnd(5, '0');
  return { id: `${dev}-${now.getTime().toString(36)}-${(seq++ % 1296).toString(36)}-${r}`, dev, kid, type, at: now.toISOString(), ...fields };
}
const short = (v, n) => v == null || (typeof v === 'string' && v.length <= n);
const count = (n, max = 1000) => Number.isInteger(n) && n >= 0 && n <= max;
const okPin = p => p == null || (count(p.c, YEAR_MAX) && count(p.b) && p.b > 0 && count(p.t, 99));
const okEnd = e => (e.cv == null || e.cv === 2) && (e.res == null || (Array.isArray(e.res) && e.res.length === 4 && e.res.every(n => count(n)))) && (e.race == null || (count(e.race.g, 6) && count(e.race.n, 50) && e.race.n > 0 && count(e.race.sec, 9999) && count(e.race.miss, 50))) && okPin(e.gold) && (e.high == null || (/^[\w-]{3,80}$/.test(e.high.id) && count(e.high.ok, 1) && count(e.high.y, HIGH_MAX * (HIGH_STEPS + 1))));
/** ゴールドの番号（gold.js の始めの説明）→ 額 */
const ITEM = /^(20\d\d-(0[1-9]|1[0-2])\.[1-4h]|old)$/, okItems = (o, yen, back) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length <= 80 && Object.entries(o).every(([k, v]) => ITEM.test(k) && Number.isInteger(v) && Math.abs(v) <= YEAR_MAX && (!back || (v > 0 && /\.[1-4]$/.test(k)))) && Object.values(o).reduce((a, b) => a + b, 0) === yen;
/** 今の決まりの強化（v: 2）には、教科の数 n が付く */
const okTeam = e => e.v == null ? e.n == null : e.v === 2 && (e.n === 2 || e.n === 5);
function okGold(e) {
  switch (e.act) {
    case 'ask': return count(e.yen, YEAR_MAX * 10) && e.yen > 0 && (e.items == null || okItems(e.items, e.yen)) && (e.b == null || e.b === 1);
    case 'back': return count(e.yen, YEAR_MAX) && e.yen > 0 && okItems(e.items, e.yen, true) && okTeam(e);
    case 'reach': return /^20\d\d-(0[1-9]|1[0-2])$/.test(e.ym) && count(e.s, 4) && e.s > 0 && count(e.c, YEAR_MAX) && (e.in == null || e.in === 1);
    case 'keep': return typeof e.item === 'string' && /\.[1-4]$/.test(e.item) && ITEM.test(e.item) && okTeam(e);
    case 'power': return /^20\d\d-(0[1-9]|1[0-2])$/.test(e.ym) && powerTeam(5).includes(e.h);
    case 'gift': return short(e.ref, 80) && !!e.ref;
    default: return ['ok', 'no', 'paid'].includes(e.act) && typeof e.ref === 'string' && e.who in PARENTS && short(e.text, 80);
  }
}
const okKid = k => typeof k === 'string' && /^[\w-]{1,40}$/.test(k) && k !== 'one';
function okPool(e) {
  if (e.kid !== HOME || !(e.who in PARENTS)) return false;
  switch (e.act) {
    case 'add': return Number.isInteger(e.v) && e.v !== 0 && Math.abs(e.v) <= POOL_MAX && (e.to === 'one' || okKid(e.to));
    case 'price': return count(e.b, HIGH_MAX) && e.b > 0 && count(e.u, HIGH_MAX) && (e.m == null || (count(e.m, HIGH_MAX) && e.m >= e.b));
    case 'mode': return e.v === 'one' || (e.v === 'own' && !!e.split && typeof e.split === 'object' && !Array.isArray(e.split) && Object.keys(e.split).length > 0 && Object.keys(e.split).length <= 10 && Object.entries(e.split).every(([k, v]) => okKid(k) && count(v, POOL_MAX * 10)));
  }
  return false;
}
function okPrize(e) {
  if (!(e.who in PARENTS)) return false; if (e.kid !== HOME) return /^[1-6]\.[1-6]$/.test(e.ref) && (e.act === 'paid' || (e.act === 'ok' && count(e.y, PRIZE_MAX) && e.y > 0));
  return e.act === 'add' ? Number.isInteger(e.v) && e.v !== 0 && Math.abs(e.v) <= POOL_MAX : e.act === 'set' && count(e.from, 6) && e.from > 0 && Array.isArray(e.y) && e.y.length === 7 && e.y.every(v => count(v, PRIZE_MAX));
}
/** 外から来た記録が、決まった形かどうか */
function validEvent(e) {
  if (!e || typeof e !== 'object' || !/^[\w-]{8,80}$/.test(e.id) || !/^[\w-]{1,40}$/.test(e.dev) || !/^[\w-]{1,40}$/.test(e.kid) || !TYPES.includes(e.type) || typeof e.at !== 'string' || new Date(e.at).toJSON() !== e.at) return false;
  if (JSON.stringify(e).length > 40000) return false;
  switch (e.type) {
    case 'kid': return e.gone === true || (typeof e.name === 'string' && e.name.length <= 20 && Number.isInteger(e.entry) && ['sun', 'sky', 'pink', 'leaf'].includes(e.color));
    case 'set': if (e.k === 'gold') return count(e.v, YEAR_MAX) && e.who in PARENTS; return typeof e.k === 'string' && /^(coinCap|sound|battle|(ahead|now)\.(kokugo|sansu|rika|shakai|eigo))$/.test(e.k);
    case 'answer': return typeof e.key === 'string' && typeof e.unitId === 'string' && ['ok', 'hint', 'ng', 'free'].includes(e.result) && ['kokugo', 'sansu', 'rika', 'shakai', 'eigo'].includes(e.subject) && !!e.q && typeof e.q.prompt === 'string' && short(e.said, 2000) && Number.isFinite(e.sec);
    case 'start': return okLes(e.les);
    case 'end': return okLes(e.les) && okEnd(e);
    case 'buy': return HEROES.includes(e.hero) && count(e.lv, 9) && e.lv > 0 && count(e.cost, 999) && e.cost > 0;
    case 'gold': return okGold(e);
    case 'pool': return okPool(e);
    case 'prize': return okPrize(e);
    case 'fresh': return e.kid !== HOME && e.who in PARENTS;
    case 'exam': return SUBS.includes(e.s) && e.who in PARENTS && /^\d{4}-\d\d-\d\d$/.test(e.d) && short(e.name, 40) && (e.v === null || (Number.isFinite(e.v) && e.v >= 20 && e.v <= 85));
    case 'test': return typeof e.unitId === 'string' && Number.isInteger(e.score) && Number.isInteger(e.total) && (e.ng === undefined || (Array.isArray(e.ng) && e.ng.length <= 60 && e.ng.every(k => typeof k === 'string' && k.length <= 80)));
    case 'lesson': case 'step': return typeof e.unitId === 'string';
    case 'mark': return typeof e.ref === 'string' && e.who in PARENTS && ['a', 'b', 'c'].includes(e.mark) && short(e.text, 200);
    case 'write': return typeof e.ch === 'string' && [...e.ch].length === 1;
  }
  return true;
}
const byTime = (a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const dayOf = e => dayKey(new Date(e.at));

/** 月が変わって初めて進む時に、それまでの進みを残す（今月やった回数を数えるため） */
function touch(kid, unitId, day, ver) { const u = unitState(kid, unitId, ver), ym = day.slice(0, 7); if (u.ym !== ym) { u.ym = ym; u.was = { les: { ...u.les }, extra: u.extra || 0 }; } return u; }
/** その日のノルマに届くまでの秒（tune.js と親の画面が使う） */
const toGoal = (kid, day, sec, cap = Infinity) => { const d = dayState(kid, day); if (isNew(day) && !d.goal) d.tsec = (d.tsec || 0) + Math.min(cap, sec || 0); };
/** レッスンが1回終わった。返り値の path はマップが進んだこと、goal は今日の目標にちょうど届いたこと */
function lessonEnd(kid, { cv, res, f, rp, ver, les: { k, u, s, b, goal: [max, min] } }, day) {
  const d = dayState(kid, day), out = { lesson: k }; (d.les ||= []).push({ k, u, s, b }); if (f && !d.goal) d.fast = (d.fast || 0) + 1; if (isNew(day)) d.aim ||= max; // その日の目標は、始めの1回の時に決まる
  if (u && !f && k !== 'high') { const x = touch(kid, u, day, ver); x.main = day; if (k !== 'test' && k !== 'bonus') { x.les ||= {}; x.les[k] = (x.les[k] || 0) + 1; } out.path = u; }
  if ((k === 'review' || k === 'bonus') && !f && isNew(day)) { const ym = day.slice(0, 7), r = kid.rv ||= {}; r[ym] = (r[ym] || 0) + 1; out.path ||= k; } // 月の分の「ふくしゅう」に数える
  if (!d.goal && (d.les.length >= max || (d.les.length >= min && d.sec >= (isNew(day) && (rp || day >= YEAR_FROM) ? goalSec(day) : GOAL_SEC)))) { d.goal = d.les.length; d.done = true; out.goal = true; }
  if (cv === 2) out.coin = addCoins(kid, day, lessonCoins(res || [0, 0, 0, 0]));
  if (!rp) kid.v4 = true; // 前の版で学習したことがある（「量が軽くなったよ」を出すため）
  heroLesson(kid, { k, u, s, b }, out); return out;
}
/** 後から足すしくみ（演出・ランクなど）が使う合図。できごとと、当てはめた結果から決まるので、作り直しの時にも同じものが出る */
function moments(e, out = {}) {
  const m = []; if (e.type === 'start' && e.les) m.push('lesson-start'); if (e.type === 'answer' && (e.result === 'ok' || e.result === 'hint')) m.push('correct');
  if (e.type === 'test' && e.total && e.score >= e.total * TEST_PASS) m.push('test-pass'); if (out.lesson) m.push('lesson-end'); if (out.path) m.push('map'); if (out.goal) m.push('goal'); if (out.hero) m.push('hero-up'); if (out.king) m.push('king-win'); if (out.rank?.some(r => r.from != null && r.to > r.from)) m.push('rank-up'); if (out.rank?.some(r => r.to < r.from)) m.push('rank-down'); if (out.rp) m.push('rp'); if (out.high?.y) m.push('gold'); return m;
}

/** 1つのできごとを、その子の状態に当てはめる。子の端末でも、作り直す時も、必ずここを通る */
function applyEvent(kid, e) {
  const now = new Date(e.at), day = dayKey(now); kid.cnt = (kid.cnt || 0) + 1;
  switch (e.type) {
    case 'kid': if (e.gone) kid.gone = true; else { Object.assign(kid, { name: e.name, entry: e.entry, color: e.color }); kid.born ||= day; } return {};
    case 'set': { if (e.k === 'gold') return goldSet(kid, e, day); const [a, b] = e.k.split('.'); if (!b) kid.settings[a] = e.v; else if (e.v == null) delete kid.settings[a][b]; else kid.settings[a][b] = e.v; return {}; }
    case 'answer': {
      const prev = kid.q[e.key]?.last, u = touch(kid, e.unitId, day, e.ver), out = record(kid, { key: e.key, unitId: e.unitId, ver: e.ver, subject: e.subject, level: e.level }, e.result === 'free' ? 'ok' : e.result, { now, sec: e.sec, test: e.ctx === 'test', coin: e.cv !== 2 }); heroAnswer(kid, e, day, out); rankAnswer(kid, e, prev, day); goldFix(kid, e, day); fixAnswer(kid, e, day); toGoal(kid, day, e.sec, TUNE_CAP);
      if (e.ctx === 'high' && e.result !== 'ok') { const r = kid.q[e.key]; delete r.due; delete r.box; delete r.bad; } // ハイレベルでまちがえた問題は、正解が見える復習には出さない。もう一度ハイレベルで挑戦する
      if (e.level === 3 && e.ctx !== 'high' && kid.q[e.key]?.n === 1) (kid.seen3 ||= {})[e.key] = 1; // ハイレベルより先に答えを見た応用。ハイレベルには出さない
      if (e.ctx === 'calc') { const d = dayState(kid, day); d.calc = (d.calc || 0) + 1; }
      else if (e.ctx !== 'test' && kid.q[e.key].n === 1 && !e.les) u.extra = (u.extra || 0) + 1; // レッスンの外（前の形の学習・自由な練習）で初めて解いた問題も、マップの進みに数える
      if (e.seed) { const g = kid.gen ||= {}, id = e.key.split('#')[0]; for (const k of e.ver > 1 ? [id, `${id}@${e.ver}`] : [id]) g[k] = (g[k] || 0) + 1; } return out;
    }
    case 'start': if (e.rp) kid.v5 = true; return {}; // 新しい版（FORMAT 5）で始めた
    case 'lesson': dayState(kid, day).sec += e.sec || 0; toGoal(kid, day, e.sec); if (e.done) unitState(kid, e.unitId, e.ver).lesson = true; return {};
    case 'step': unitState(kid, e.unitId, e.ver).main = day; return {};
    case 'test': touch(kid, e.unitId, day, e.ver); addTest(kid, e, now); goldTest(kid, e, day); return {};
    case 'end': {
      const out = e.les && e.done ? lessonEnd(kid, e, day) : {}; if (!e.les) { if (e.race && e.done) heroRace(kid, e.race, out); else if (e.daily && e.done) dayState(kid, day).done = true; }
      if (out.lesson) goldEnd(kid, e, day, GOAL_SEC, out); const won = rankEnd(kid, day, out, e.rp === 1); if (won) heroRank(kid, out, won); return out;
    }
    case 'write': { const k = kid.kanji[e.ch] ||= { n: 0, ok: 0 }; k.n++; if (e.ok) k.ok++; k.last = day; dayState(kid, day).sec += e.sec || 0; return {}; }
    case 'mark': if (e.mark === 'c' && e.key) { const r = kid.q[e.key]; if (r) { r.box = 0; r.due = addDays(day, 1); } } return {};
    case 'buy': return heroBuy(kid, e);
    case 'gold': return goldAct(kid, e, day);
    case 'prize': return prizeAct(kid, e, day);
    case 'exam': return rankExam(kid, { s: e.s, dev: e.v }, day);
  }
  return {};
}
/**
 * 記録ごとの、単元の版（ver）を決める。answer には始めから入っている。lesson・step・test・end は、版を書く前のアプリの記録には無いので、同じ回（sid）の答え → 同じ端末のそれより前の答え、の順に決め、どちらも無ければ1版。
 * 時計や届いた順は使わず、記録の中身だけで決まるので、どの端末でも同じになる。記録そのものは書きかえない
 */
function withVer(list) {
  const sid = new Map(), dev = new Map(), id = (e, u) => `${e.sid}|${u}`; for (const e of list) if (e.type === 'answer' && e.sid && e.ver > 1) sid.set(id(e, e.unitId), e.ver); if (!list.some(e => e.type === 'answer' && e.ver > 1)) return list;
  return list.map(e => {
    if (e.type === 'answer') { dev.set(`${e.dev}|${e.unitId}`, e.ver); return e; } const u = ['lesson', 'step', 'test'].includes(e.type) ? e.unitId : e.type === 'end' ? e.les?.u : null; if (!u || e.ver != null) return e;
    const ver = (e.sid && sid.get(id(e, u))) || dev.get(`${e.dev}|${u}`); return ver > 1 ? { ...e, ver } : e;
  });
}
/** 「はじめからにする」（fresh）の後にも残す記録：名前と学年、設定、プールとシーズンの金額、ランクのお祝いの承認（二重に渡さないため） */
const KEEP = ['kid', 'set', 'prize', 'fresh'];
/** できごとの列から、その子の状態を作り直す。fresh より前の学習・ゴールド・強化・ランクは数えない（記録は消さない。古い端末が後から送ってきても、時刻が前なら数えない）。each(できごと, 結果) で途中も見られる */
function replay(kidId, events, each) {
  const kid = newKid({ id: kidId, name: '？', entry: 2026, color: 'sky' });
  const list = withVer(events.filter(e => e.kid === kidId).sort(byTime)), at = list.findLastIndex(e => e.type === 'fresh');
  if (at >= 0) { kid.fresh = list[at].at; goldCut(kid, list.slice(0, at), list); }
  for (const [i, e] of list.entries()) { if (i < at && !KEEP.includes(e.type)) { kid.cnt = (kid.cnt || 0) + 1; continue; } const out = applyEvent(kid, e); each?.(e, out, kid); }
  return kid;
}
const kidIds = events => [...new Set(events.filter(e => e.type === 'kid').map(e => e.kid))];

/** 端末の中の記録帳。backend（store.js）に { all, put, getMeta, setMeta, clear } があればよい */
async function openLog(backend) {
  const rows = new Map(), waiting = new Map(); let error = null, chain = Promise.resolve();
  for (const r of await backend.all()) rows.set(r.id, r);
  const write = list => { for (const r of list) waiting.set(r.id, r); return chain = chain.then(async () => { const w = [...waiting.values()]; if (!w.length) return; try { await backend.put(w); w.forEach(r => waiting.get(r.id) === r && waiting.delete(r.id)); error = null; } catch (e) { error = e; } }); };
  return {
    get size() { return rows.size; }, get error() { return error; },
    events: kid => [...rows.values()].map(r => r.e).filter(e => !kid || e.kid === kid).sort(byTime),
    get: id => rows.get(id)?.e,
    /** 届いた順つきの行（pool.js が使う） */
    rows: f => [...rows.values()].filter(r => f(r.e)),
    /** 受け口から届いた順を付ける。返り値は、順が変わった数 */
    order(ids, base) { const l = ids.map((id, i) => [rows.get(id), base + i + 1]).filter(([r, n]) => r && r.n !== n).map(([r, n]) => ({ ...r, n })); l.forEach(r => rows.set(r.id, r)); if (l.length) write(l); return l.length; },
    /** 足す。同じ番号はもう入っているので足さない。返り値は新しく入ったもの */
    add(events, sent = false) { const fresh = events.filter(e => !rows.has(e.id)).map(e => ({ id: e.id, sent, e })); fresh.forEach(r => rows.set(r.id, r)); if (fresh.length) write(fresh); return fresh.map(r => r.e); },
    /** まだ送っていないもの。届いた順が付いているもの（つなぐ相手を変えた時）は、その順で先に送る */
    unsent: () => [...rows.values()].filter(r => !r.sent).sort((a, b) => ((a.n ?? 1e15) - (b.n ?? 1e15)) || byTime(a.e, b.e)).map(r => r.e),
    markSent(ids) { const l = ids.filter(id => rows.has(id)).map(id => ({ ...rows.get(id), sent: true })); l.forEach(r => rows.set(r.id, r)); return write(l); },
    /** つなぐ相手が変わった時：全部をもう一度送る */
    resend() { const l = [...rows.values()].map(r => ({ ...r, sent: false })); l.forEach(r => rows.set(r.id, r)); return write(l); },
    flush: () => write([]), getMeta: k => backend.getMeta(k), setMeta: (k, v) => backend.setMeta(k, v),
    async clear() { rows.clear(); waiting.clear(); await chain; await backend.clear(); },
  };
}

return { TYPES, FORMAT, LES, PARENTS, makeEvent, validEvent, byTime, dayOf, moments, applyEvent, replay, kidIds, openLog };
})();
const mjs_core_sync_js = (() => {
// 端末どうしで記録をそろえる。外とのやりとりは transport に閉じこめてあり、差しかえられる。
//   transport.push(events)  → Promise。同じ番号を2回送っても1つにまとまること（送った後に通信が切れると、もう一度送るため）
//   transport.pull(cursor)  → Promise<{ events, cursor, more }>。cursor の後に「届いた順」で返す（できごとの時刻順ではない。遅れて届いた記録を取りこぼさないため）
const { validEvent, FORMAT } = mjs_core_log_js;
const BATCH = 100, BYTES = 150000;   // 1回に送る量の上限（件数と、おおよその文字数）
/** 上限までの分だけ取り出す（1件だけは必ず入れる） */
function slice(events, n = BATCH, bytes = BYTES) { const out = []; let b = 0; for (const e of events) { b += JSON.stringify(e).length; if (out.length && (out.length >= n || b > bytes)) break; out.push(e); } return out; }

function makeSync({ log, transport, onChange = () => {}, onOrder = () => {} }) {
  let running = null, again = false, stopped = false, moved = 0; const st = { last: null, error: null, on: !!transport };
  const alive = () => { if (stopped) throw new Error('止めました'); };
  async function once(got) {
    for (let l; (l = slice(log.unsent())).length;) { await transport.push(l); alive(); await log.markSent(l.map(e => e.id)); }
    // 新しい版になって初めての時は、最初から読み直す。同じ番号は足されないので、重ならない
    if (await log.getMeta('format') !== FORMAT) { await log.setMeta('cursor', null); await log.setMeta('format', FORMAT); }
    let cursor = await log.getMeta('cursor') ?? null, base = cursor == null ? 0 : await log.getMeta('order') || 0; // base は、これまでに届いた数。届いた順は、どの端末でも同じになる
    for (;;) { const r = await transport.pull(cursor); alive(); got.push(...log.add(r.events.filter(validEvent), true)); moved += log.order(r.events.map(e => e?.id), base); base += r.events.length; await log.setMeta('order', base); await log.flush(); if (log.error) throw log.error; cursor = r.cursor; await log.setMeta('cursor', cursor); if (!r.more) break; }
  }
  return {
    status: () => ({ ...st, unsent: st.on ? log.unsent().length : 0 }),
    /** つなぐ先を変える時・記録を消す時に止める。後から届いた返事は捨てる */
    stop() { stopped = true; },
    run() {
      if (!transport || stopped) return Promise.resolve([]); if (running) { again = true; return running; }
      const got = []; // 途中で切れても、届いた分は使う
      return running = once(got).then(() => { st.last = new Date().toISOString(); st.error = null; }, e => { st.error = String(e?.message || e); }).then(() => { if (moved && !stopped) { moved = 0; onOrder(); } if (got.length && !stopped) onChange(got); return got; }).finally(() => { running = null; if (again) { again = false; this.run(); } });
    },
  };
}

return { BATCH, slice, makeSync };
})();
const mjs_core_yomi_js = (() => {
// 国語の聞き取りで、日本語の声に渡す文。画面の文（content/）は変えない。
// ひらがなだけの文は、声が助詞や言葉の切れ目をまちがえるので、漢字かな交じりにしたものを渡す。
// 「きょう」「けさ」などは、漢字にすると「こんにち」と読む声があるので、かなのままにする。
// 聞き取りの文を足した・変えた時は、ここも1つずつ見て直す（tests/yomi.test.mjs が落ちて教える）。
const SAY = new Map(Object.entries({
  // 小1
  'すなばに、あかい スコップが おちて いました。': '砂場に、赤いスコップが落ちていました。',
  '雨の 日に、あたらしい ながぐつを はきました。': '雨の日に、新しい長靴を履きました。',
  'わたしの かさは みずいろで、ほしの もようが ついて います。': '私の傘は、水色で、星の模様が付いています。',
  'あには サッカーを、あねは ピアノを ならって います。': '兄はサッカーを、姉はピアノを習っています。',
  'きょうの きゅうしょくは、カレーと サラダです。のみものは、おちゃです。': 'きょうの給食は、カレーとサラダです。飲み物は、お茶です。',
  'はじめに、かみを 二つに おります。つぎに、はさみで きります。さいごに、いろを ぬります。': '初めに、紙を二つに折ります。次に、ハサミで切ります。最後に、色を塗ります。',
  'まいごの おしらせです。しろい シャツを きて、あおい ぼうしを かぶった おとこのこが、うけつけで まって います。': '迷子のお知らせです。白いシャツを着て、青い帽子をかぶった男の子が、受付で待っています。',
  'うちの かめは、あさ、いしの 上で ひなたぼっこを します。よるは、いしの 下で ねます。': 'うちの亀は、朝、石の上で、ひなたぼっこをします。夜は、石の下で寝ます。',
  'おつかいを おねがいね。たまごを かって きて。ねぎは、うちに あるから いらないよ。': 'お使いをお願いね。卵を買ってきて。ネギは、うちにあるから、いらないよ。',
  'たんぽぽの はなたばを、となりの おばさんに あげました。': 'タンポポの花束を、隣のおばさんにあげました。',
  'きょうの そうじは、まどと つくえです。ゆかは、あした します。': 'きょうの掃除は、窓と机です。ゆかは、あしたします。',
  'わたしは、なつより ふゆが すきです。ゆきだるまを つくれるからです。': '私は、夏より冬が好きです。雪だるまを作れるからです。',
  'たまご': '卵', 'メロン': 'メロン', 'おばあさん': 'おばあさん', 'ねっこ': '根っこ',
  'まどの そばに、いすを おきました。': '窓のそばに、椅子を置きました。',
  'おとうさんは、スーツを きて、でかけました。': 'お父さんは、スーツを着て、出かけました。',
  'きょうは、ゆうびんきょくへ いきます。': 'きょうは、郵便局へ行きます。',
  'よるの 山は、まっくらです。': '夜の山は、真っ暗です。',
  // 小2
  '土曜日に、家族で、動物園へ 行きます。ぼくは、パンダが 見たいです。': '土曜日に、家族で、動物園へ行きます。ぼくは、パンダが見たいです。',
  'きのう、としょかんに、青い かさを わすれて しまいました。あした、とりに いきます。': 'きのう、図書館に、青い傘を忘れてしまいました。あした、取りに行きます。',
  'あしたは、ずこうで、おめんを 作ります。はさみと、いろがみを もって きて ください。のりは、学校に あります。': 'あしたは、図工で、お面を作ります。ハサミと、いろがみを持ってきてください。のりは、学校にあります。',
  'あしたは、町探検です。朝、九時に、校門の 前に 集まって ください。帽子と、水筒を 忘れないで ください。': 'あしたは、町探検です。朝、九時に、校門の前に集まってください。帽子と、水筒を忘れないでください。',
  'わたしの ふでばこは、まるい 形です。まん中に、大きな 星が 一つ ついて います。': '私の筆箱は、丸い形です。真ん中に、大きな星が一つ付いています。',
  'あしたは、公園で 遊ぶ つもりでした。でも、天気予報で、雨だと わかりました。だから、けんとくんの 家で 遊ぶ ことに しました。二時に、来て ください。': 'あしたは、公園で遊ぶつもりでした。でも、天気予報で、雨だと分かりました。だから、けんとくんの家で遊ぶことにしました。二時に、来てください。',
  'こうていの すなばに、赤い てぶくろが おちて いました。おとした 人は、しょくいんしつに きて ください。': '校庭の砂場に、赤い手袋が落ちていました。落とした人は、職員室に来てください。',
  'おつかいを おねがい。たまごと、ぎゅうにゅうを かって きてね。パンは、もう あるから、かわなくて いいよ。': 'お使いをお願い。卵と、牛乳を買ってきてね。パンは、もうあるから、買わなくていいよ。',
  'ぼくの クラスでは、メダカを 飼って います。メダカは、大きな 音が すると びっくりします。だから、水槽を たたかないで ください。': 'ぼくのクラスでは、メダカを飼っています。メダカは、大きな音がすると、びっくりします。だから、水槽をたたかないでください。',
  // 小5
  'こちらは、体育委員会です。朝の雨で、校庭がぬれているため、今日の昼休みは、校庭で遊ぶことができません。体育館は、一年生と二年生が使います。三年生から六年生は、教室か図書室で、すごしてください。': 'こちらは、体育委員会です。朝の雨で、校庭がぬれているため、きょうの昼休みは、校庭で遊ぶことができません。体育館は、一年生と二年生が使います。三年生から六年生は、教室か図書室で、すごしてください。',
  '放送委員から、お願いがあります。来月、昼の放送で、みなさんの好きな曲を流します。流してほしい曲がある人は、紙に、曲の名前と、自分の組を書いて、職員室の前の箱に入れてください。しめ切りは、金曜日です。': '放送委員から、お願いがあります。来月、昼の放送で、みなさんの好きな曲を流します。流してほしい曲がある人は、紙に、曲の名前と、自分の組を書いて、職員室の前の箱に入れてください。締め切りは、金曜日です。',
  'あしたの生き物かんさつについて、話します。集まる時間は、九時十分です。場所は、正門ではなく、東門です。持ち物は、虫めがねと、ぼうしです。あみは、学校にあるので、いりません。': 'あしたの生き物観察について、話します。集まる時間は、九時十分です。場所は、正門ではなく、東門です。持ち物は、虫眼鏡と、帽子です。網は、学校にあるので、いりません。',
  'わたしは、教室に、時計をもう一つ置くとよいと思います。後ろの席からは、今の時計が、柱にかくれて見えないからです。時計が二つあれば、みんなが、時間を守れるようになると思います。': '私は、教室に、時計をもう一つ置くとよいと思います。後ろの席からは、今の時計が、柱に隠れて見えないからです。時計が二つあれば、みんなが、時間を守れるようになると思います。',
  '科学クラブから、お知らせです。あさっての木曜日に、理科室で、空気でっぽうを作ります。参加したい人は、明日までに、クラブの先生に、名前をつたえてください。木曜日には、ペットボトルを一本、持ってきてください。': '科学クラブから、お知らせです。あさっての木曜日に、理科室で、空気でっぽうを作ります。参加したい人は、あしたまでに、クラブの先生に、名前を伝えてください。木曜日には、ペットボトルを一本、持ってきてください。',
  '二人とも、学級新聞を、月に一回作ることには、賛成しています。あおいさんは、紙に印刷して、配るのがよいと言っています。家の人にも、見せられるからです。けんたさんは、教室に、はり出すのがよいと言っています。紙を、たくさん使わなくてすむからです。': '二人とも、学級新聞を、月に一回作ることには、賛成しています。あおいさんは、紙に印刷して、配るのがよいと言っています。家の人にも、見せられるからです。けんたさんは、教室に、貼り出すのがよいと言っています。紙を、たくさん使わなくてすむからです。',
}));
const SAID = [...SAY.keys()];
const sayText = s => SAY.get(s) ?? s;

return { SAID, sayText };
})();
const mjs_ui_sound_js = (() => {
// 聞き取りの問題と、英語の言葉・文の音。端末の声で読む。日本語の問題文などは読まない（docs/指示/29.md の「変更」）。
const { sayText } = mjs_core_yomi_js;
/** 効果音を出すか。効果音は sfx.js、曲は bgm.js */
const soundState = { on: true };
const can = () => 'speechSynthesis' in globalThis && typeof SpeechSynthesisUtterance === 'function', wait = ms => new Promise(r => setTimeout(r, ms));
// 聞き取りにくい声（Eddy・Rocko など）が入っている端末がある。落ち着いた声を先に選ぶ
const GOOD = /Samantha|Ava|Allison|Kyoko|O-?ren|Hattori|Google|Natural|Aria|Jenny|Nanami|Enhanced|Premium|拡張|プレミアム/i, POOR = /Eddy|Flo\b|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Fred|Good News|Jester|Junior|Kathy|Organ|Ralph|Superstar|Trinoids|Whisper|Wobble|Zarvox|Compact/i;
const langOf = v => v.lang.replace('_', '-').toLowerCase();
/** その言語の声を、良い順に並べる。別の言語の声は入れない。通信がいる声は、同じ良さなら後にする */
function rankVoices(voices, lang) {
  const point = v => (langOf(v) === lang.toLowerCase() ? 4 : 0) + (POOR.test(v.name) ? -8 : 0) + (GOOD.test(v.name) ? 2 : 0) + (v.localService === false ? -1 : 0) + (v.default ? .5 : 0);
  return voices.filter(v => langOf(v).startsWith(lang.slice(0, 2).toLowerCase())).map((v, i) => [point(v), i, v]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(x => x[2]);
}
const LETTERS = /^[A-Z](?:, ?[A-Z])*\.?$/, ANSWER = /^(?!Please\b)/, STOP = /[.?!]$/, SHORT = /^(Mr|Ms|Mrs|P\.E)\.$/; // 後読みの正規表現は、少し前の iPad で画面ごと止まるので使わない
/** 読む文を、息つぎごとに分ける。[文, 話す人（0・1）, 後ろの間（ミリ秒）]。
 *  つづり（B, O, O, K.）は1文字ずつ。二人の会話は、質問の文までが1人目、その後が2人目 */
function lines(text, lang = 'en-US') {
  if (lang.startsWith('ja')) return (sayText(text).match(/[^。？！]+[。？！]*/g) || []).map(s => [s, 0, 350]);
  const all = text.replace(/[’‘]/g, "'").replace(/^([A-Z][a-z]+): /, '$1. ').split(/\s+/).filter(Boolean).reduce((a, w) => { const p = a.at(-1)?.split(' ').at(-1); if (p && (!STOP.test(p) || SHORT.test(p))) a[a.length - 1] += ' ' + w; else a.push(w); return a; }, []), ask = all.findIndex(s => s.endsWith('?')), two = ask >= 0 && ask < all.length - 1 && ANSWER.test(all[ask + 1]);
  return all.flatMap((s, i) => { const who = two && i > ask ? 1 : 0, gap = two && i === ask ? 700 : 350; return LETTERS.test(s) ? s.match(/[A-Z]/g).map((c, k, a) => [c, who, k < a.length - 1 ? 250 : gap]) : [[s, who, gap]]; });
}
/** 声の一覧。後から届く端末では、少し待つ。待っても空なら、空のまま返す（一覧を出さないのに声は出る端末がある） */
async function voices(ms = 2000) { let v = speechSynthesis.getVoices(); for (let t = 0; !v.length && t < ms; t += 100) { await wait(100); v = speechSynthesis.getVoices(); } return v; }
let turn = 0, keep = null; // keep：読み終わるまで持っておく（捨てられると、途中で止まる端末がある）
const hush = () => { turn++; if (can()) speechSynthesis.cancel(); };
/** 声で読む。終わったら 'ok'。声が出ない端末は 'none'。別の音や画面に変わった時は 'stop'。
 *  触る前で、まだ鳴らせない時は 'wait'（auto の時だけ）。started は、音が鳴り始めた時に1回呼ぶ */
async function say(text, { lang = 'en-US', rate = .9, auto = false, started, patience = 5000 } = {}) {
  if (!can()) return 'none';
  const busy = speechSynthesis.speaking && keep; hush(); const me = turn; let list = speechSynthesis.getVoices();
  if (!list.length) list = await voices(); if (busy) await wait(80); if (me !== turn) return 'stop'; // 止めてすぐ話すと、始めが切れる端末がある
  const best = rankVoices(navigator.onLine === false ? list.filter(v => v.localService !== false) : list, lang); if (list.length && !best.length) return 'none';
  const one = best[0], other = best.find(v => v.name !== one.name && langOf(v) === langOf(one) && !POOR.test(v.name) && (v.localService !== false || one.localService === false)), slow = rate < .8; let on = false;
  const read = ([s, who]) => new Promise(end => {
    const u = keep = new SpeechSynthesisUtterance(s), v = who && other || one, t = []; const stop = r => { t.forEach(clearTimeout); end(r); };
    u.lang = v ? v.lang.replace('_', '-') : lang; if (v) u.voice = v; u.rate = rate; if (who && !other) u.pitch = 1.3;
    u.onstart = () => { clearTimeout(t[0]); if (!on && me === turn) { on = true; started?.(); } };
    u.onend = () => { u.onstart(); stop('ok'); };
    u.onerror = e => stop(me !== turn || /interrupted|canceled/.test(e.error) ? 'stop' : e.error === 'not-allowed' ? 'wait' : 'none');
    t.push(setTimeout(() => stop(auto ? 'wait' : 'none'), patience), setTimeout(() => stop(on ? 'ok' : 'none'), patience + 4000 + s.length * 400 / rate)); speechSynthesis.speak(u);
  });
  for (const [i, l] of lines(text, lang).entries()) {
    if (i) await wait(0); const r = await read(l); if (me !== turn) return 'stop'; if (r !== 'ok') { speechSynthesis.cancel(); return r; }
    await wait(l[2] * (slow ? 1.8 : 1)); if (me !== turn) return 'stop';
  }
  keep = null; return 'ok';
}
if (can()) speechSynthesis.getVoices(); // 先に頼んでおくと、最初の問題に間に合う

return { soundState, rankVoices, lines, hush, say };
})();
const mjs_ui_sfx_js = (() => {
// 効果音。全部 Web Audio でその場で作る（音のファイルはない。通信なしで鳴る。どの作品の音にも似せず、自分たちで決めた形だけ）。
//   play('ok', { n: 3 }) のように呼ぶ。大きさは LEVEL で決め、tests/sfx.mjs で書き出して測る（割れ・長さ・大きさ）。
//   iPhone・iPad は、最初に触るまで音が出ない。unlock() を触った時に呼ぶ（wake で自動）
const audio = { sfx: true, seen: null /* 試験が、鳴らした音を数えるため */, ctx: null, out: null };

/* ---- 音の道具。o は { c 音の機械, out 出口, t 始まる時刻, r いつも同じ乱数, wet 響きへの口 } ---- */
const midi = n => 440 * 2 ** ((n - 69) / 12);
const seeded = s => () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
/** 強弱の形：a 秒で立ち上がり、d 秒で消える */
function shape(o, at, a, d, v) { const g = o.c.createGain(), t = o.t + at; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0, t + a, d / 5); return g; }
function run(o, n, g, at, len, wet = 0) { n.connect(g).connect(o.out); if (wet) { const w = o.c.createGain(); w.gain.value = wet; g.connect(w).connect(o.wet); } n.start(o.t + at); n.stop(o.t + at + len); }
/** 1つの波。to があれば、高さがすべって変わる */
function wave(o, f, at, d, v, { type = 'sine', a = .004, to, slide = d, wet = 0 } = {}) { const n = o.c.createOscillator(); n.type = type; n.frequency.setValueAtTime(f, o.t + at); if (to) n.frequency.exponentialRampToValueAtTime(to, o.t + at + slide); run(o, n, shape(o, at, a, d, v), at, a + d * 1.5, wet); }
/** 木琴：丸い音と、すぐ消える高い音 */
const wood = (o, n, at, v = .3, d = .35) => { const f = midi(n); wave(o, f, at, d, v, { wet: .25 }); wave(o, f * 3.93, at, d * .22, v * .32); wave(o, f * 9.2, at, .035, v * .12); };
/** 鈴・グロッケン：少しずれた倍音を重ねる */
const bell = (o, n, at, v = .2, d = .7) => { const f = midi(n); [[1, 1, 1], [2.003, .5, .7], [3.01, .22, .45], [5.41, .12, .22]].forEach(([k, a, l]) => { if (f * k < 15000) wave(o, f * k, at, d * l, v * a, { wet: .35 }); }); };
/** やわらかい和音（のこぎり波を2つずらし、こもらせる） */
function pad(o, notes, at, d, v = .1, bright = 1800) {
  const f = o.c.createBiquadFilter(), g = shape(o, at, .05, d, v), t = o.t + at; f.type = 'lowpass'; f.frequency.setValueAtTime(bright * .4, t); f.frequency.linearRampToValueAtTime(bright, t + .12); f.frequency.setTargetAtTime(bright * .3, t + .15, d / 3); f.connect(g).connect(o.out); const w = o.c.createGain(); w.gain.value = .4; g.connect(w).connect(o.wet);
  for (const n of notes) for (const c of [-6, 6]) { const s = o.c.createOscillator(); s.type = 'sawtooth'; s.frequency.value = midi(n); s.detune.value = c; s.connect(f); s.start(t); s.stop(t + .05 + d * 1.5); }
}
let noiseOf = new WeakMap();
const noise = o => { let b = noiseOf.get(o.c); if (!b) { b = o.c.createBuffer(1, o.c.sampleRate, o.c.sampleRate); const d = b.getChannelData(0), r = seeded(7); for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1; noiseOf.set(o.c, b); } return b; };
/** 風・こすれる音：雑音を、高さの動くしぼりに通す */
function air(o, f, to, at, d, v, { q = 1.2, a = .02, type = 'bandpass', wet = 0 } = {}) { const n = o.c.createBufferSource(), l = o.c.createBiquadFilter(); n.buffer = noise(o); n.loop = true; l.type = type; l.Q.value = q; l.frequency.setValueAtTime(f, o.t + at); l.frequency.exponentialRampToValueAtTime(to, o.t + at + d); n.connect(l); const g = shape(o, at, a, d, v); l.connect(g).connect(o.out); if (wet) { const w = o.c.createGain(); w.gain.value = wet; g.connect(w).connect(o.wet); } n.start(o.t + at, o.r() * .5); n.stop(o.t + at + a + d * 1.5); }
/** 低い「どん」。小さなスピーカーでも聞こえるように、上の音も少し足す */
const drum = (o, at, v = .5, f = 150, d = .22) => { wave(o, f, at, d, v * .7, { to: f * .45, slide: d * .7 }); wave(o, f * 4.4, at, d * .6, v * .5, { type: 'triangle', to: f * 2.6 }); air(o, 1500, 500, at, .08, v * .9, { a: .002 }); };
/** ゆがみ：低い音に上の倍音を足し、小さなスピーカーでも「重さ」が聞こえるようにする */
const bite = new WeakMap();
function hot(o, g) { const w = o.c.createWaveShaper(); let k = bite.get(o.c); if (!k) { k = new Float32Array(1025).map((_, i) => Math.tanh((i / 512 - 1) * 4)); bite.set(o.c, k); } w.curve = k; const l = o.c.createGain(); l.gain.value = g; w.connect(l).connect(o.out); const r = o.c.createGain(); r.gain.value = g * .35; w.connect(r).connect(o.wet); return { ...o, out: w }; }
/** 大きな「ドォン」：下がる低音をゆがませ、短い打撃と長い余韻を重ねる */
const boom = (o, at, v = .5, d = .7, f = 105) => { wave(hot(o, v * .34), f * 1.5, at, d, .8, { to: f * .55, slide: d * .5 }); wave(o, f, at, d, v * .5, { to: f * .5, slide: d * .4 }); air(o, 1700, 320, at, .16, v * .7, { a: .002, wet: .5 }); wave(o, f * 5.1, at, .12, v * .3, { type: 'triangle', to: f * 2.4 }); };
/** 金管のような音：のこぎり波を4つ重ね、息を入れるように明るくなる。1音ごとにはっきり出し、少しゆれる */
function brass(o, notes, at, d, v = .12, bright = 2600, a = .05) {
  const f = o.c.createBiquadFilter(), g = o.c.createGain(), w = o.c.createGain(), t = o.t + at, p = g.gain; f.type = 'lowpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(bright, t + a * 1.6); f.frequency.setTargetAtTime(bright * .45, t + a * 1.6, d * .5);
  p.setValueAtTime(0, t); p.linearRampToValueAtTime(v, t + a); p.linearRampToValueAtTime(v * .72, t + a + d * .3); p.setValueAtTime(v * .72, t + d * .7); p.linearRampToValueAtTime(0, t + d * 1.15); w.gain.value = .55; f.connect(g).connect(o.out); g.connect(w).connect(o.wet);
  for (const n of notes) for (const c of [-9, -3, 4, 10]) { const s = o.c.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(midi(n) * .985, t); s.frequency.linearRampToValueAtTime(midi(n), t + a); s.detune.value = c; s.connect(f); s.start(t); s.stop(t + d * 1.2); }
}
/** 金属の体に当たる「ガキィン」。k で大きさ（小さいほど大きなロボット） */
const metal = (o, at, v = .15, k = 1, d = .5) => { [1, 1.41, 2.23, 3.17, 4.61, 6.3].forEach((m, i) => wave(o, 238 * k * m, at, d / (1 + i * .35), v / (1 + i * .35), { type: i < 2 ? 'square' : 'sine', a: .001, wet: .45 })); air(o, 5200, 1800, at, .07, v * 1.6, { a: .001, q: .7 }); };
/** 機械の「ウィーン」 */
const servo = (o, at, d, v = .07, from = 190, to = 420) => { for (const c of [1, 1.012]) wave(o, from * c, at, d, v, { type: 'sawtooth', to: to * c, a: d * .3 }); };
/** 硬貨：ずれた高い倍音の「ちゃりん」 */
const clink = (o, at, v = .12, f = 2350, d = .3) => [1, 1.47, 2.09, 2.76].forEach((k, i) => wave(o, f * k, at, d / (1 + i * .5), v / (1 + i * .6), { a: .001, wet: .2 }));
/** きらきら：高い鈴が、ばらばらに降る */
const sparkle = (o, at, n = 6, v = .06, gap = .06, base = 84) => { for (let i = 0; i < n; i++) bell(o, base + [0, 2, 4, 7, 9, 12][o.r() * 6 | 0], at + i * gap + o.r() * gap * .5, v * (.6 + o.r() * .4), .4); };

/* ---- ヒーローごとの音色。登場・こうげき・ガードで使う ---- */
const HERO = {
  gianote: { n: 55, hit: o => { [0, .035, .07].forEach(t => clink(o, t, .05, 1150, .08)); servo(o, 0, .28, .05, 150, 520); boom(o, .3, .42, .4, 118); metal(o, .3, .1, .8, .4); } }, // 歯車
  fuderia: { n: 64, hit: o => { air(o, 700, 5200, 0, .3, .4, { q: 1.6, a: .08 }); boom(o, .3, .34, .32, 135); metal(o, .3, .07, 1.35, .3); } }, // 筆のひとふり
  pitariku: { n: 60, hit: o => { wave(o, 160, 0, .32, .13, { type: 'triangle', to: 640, a: .06 }); wave(o, 164, 0, .32, .1, { type: 'triangle', to: 655, a: .06 }); boom(o, .3, .42, .42, 112); metal(o, .3, .1, 1, .45); } }, // 磁石が吸いつく
  chizuma: { n: 62, hit: o => { air(o, 2600, 900, 0, .14, .22, { a: .01 }); air(o, 900, 3600, .13, .17, .26, { a: .03 }); boom(o, .3, .36, .34, 128); metal(o, .3, .08, 1.15, .32); } }, // 右へ左へかける
  hello: { n: 67, hit: o => { [79, 83, 86].forEach((n, i) => bell(o, n, i * .08, .09, .25)); boom(o, .3, .34, .32, 140); metal(o, .3, .06, 1.6, .3); bell(o, 91, .3, .08, .4); } }, // 音符が飛ぶ
  kokemaru: { n: 57, hit: o => { [0, .07, .14].forEach((t, i) => wave(o, 330 + i * 90, t, .09, .2, { to: 560 + i * 130, slide: .06 })); air(o, 500, 1500, .22, .12, .16); boom(o, .3, .38, .36, 122); metal(o, .3, .07, .9, .3); } }, // ぽこぽこ、もふっ
};
const HERO0 = HERO.gianote;
/** 連続正解の数 → 上がる高さ（5つの音の並び。上がりきったら、そのまま） */
const CLIMB = [0, 2, 4, 7, 9, 12, 14, 16];

/* ---- 場面ごとの音 ---- */
const CUE = {
  tap: o => { wood(o, 72, 0, .3, .09); },
  ok: (o, { n = 1 }) => { const k = 72 + CLIMB[Math.min(CLIMB.length, Math.max(1, n)) - 1]; wood(o, k, 0, .3, .28); wood(o, k + 7, .085, .32, .4); bell(o, k + 12, .085, .07 + Math.min(n, 8) * .006, .5); if (n >= 3) sparkle(o, .17, Math.min(7, n), .035, .045, 88); },
  ng: o => { wood(o, 69, 0, .26, .3); wood(o, 65, .13, .26, .42); wave(o, midi(53), .13, .35, .1, { a: .03 }); }, // 低くにごらせず、「ぽん、ぽん」とやさしく下がる
  hint: o => { bell(o, 79, 0, .13, .4); bell(o, 86, .11, .15, .65); sparkle(o, .2, 3, .03, .05, 91); },
  stroke: o => { air(o, 2600, 1700, 0, .06, .2, { q: .8, a: .008 }); wood(o, 81, 0, .11, .07); },
  done: o => { [[60, 0], [67, .11], [71, .22], [74, .33]].forEach(([n, t]) => { wood(o, n + 12, t, .24, .4); }); boom(o, .44, .3, .7, 98); brass(o, [48, 55, 60, 67, 71], .42, .95, .06, 3000); bell(o, 86, .44, .16, 1.1); bell(o, 83, .44, .1, 1); sparkle(o, .55, 7, .035, .07); },
  step: o => { [67, 71, 74].forEach((n, i) => wood(o, n + 5, i * .08, .24, .2)); bell(o, 91, .24, .08, .4); },
  hero: (o, { id }) => { const h = HERO[id] || HERO0; air(o, 300, 2600, 0, .3, .24, { a: .12 }); boom(o, .28, .4, .7, 98); brass(o, [h.n - 12, h.n - 5, h.n], .26, .3, .07, 2000, .04); brass(o, [h.n - 12, h.n, h.n + 7, h.n + 14], .5, .75, .08, 3000); [12, 19, 26].forEach((k, i) => bell(o, h.n + k + 12, .3 + i * .07, .1, .55)); },
  hit: (o, { id }) => { (HERO[id] || HERO0).hit(o); air(o, 3200, 700, .3, .16, .2, { a: .003, wet: .3 }); },
  guard: (o, { id }) => { const h = HERO[id] || HERO0; air(o, 500, 1500, 0, .16, .12, { a: .05 }); [0, 7, 12.15].forEach((k, i) => wave(o, midi(h.n + 12 + k), .14, .5 - i * .1, .15 / (1 + i * .4), { type: 'triangle', a: .012, wet: .5 })); boom(o, .14, .2, .3, 120); metal(o, .14, .035, 1.8, .4); }, // 光の盾にぽわんと当たる
  beat: o => { boom(o, 0, .5, .8, 96); metal(o, 0, .1, .6, .7); servo(o, .1, .5, .05, 400, 70); metal(o, .24, .05, .85, .3); air(o, 2800, 260, .02, .6, .26, { a: .01, wet: .4 }); wave(o, 520, .03, .45, .1, { type: 'triangle', to: 110 }); [67, 72, 76, 79].forEach((n, i) => bell(o, n + 7, .34 + i * .075, .12, .6)); brass(o, [43, 55, 62], .4, .22, .07, 2400, .03); brass(o, [43, 55, 62, 67, 71], .62, .8, .085, 3200, .04); boom(o, .62, .32, .6, 90); sparkle(o, .6, 6, .035); },
  boss: o => { boom(o, 0, .36, .8, 104); boom(o, .55, .38, .9, 96); brass(o, [50, 57, 62], .02, .5, .15, 2500, .08); brass(o, [48, 55, 60, 63], .57, .95, .16, 2900, .1); metal(o, .55, .13, .62, .9); servo(o, 1, .4, .035, 90, 210); air(o, 160, 520, .1, .9, .22, { a: .4, wet: .5 }); wave(o, 148, 0, 1.2, .16, { type: 'triangle', a: .1, to: 116 }); }, // 重いけれど、大きな音でおどかさない
  shake: o => { for (let i = 0; i < 7; i++) { wood(o, 55 + (i % 2) * 3, i * .09, .16 + i * .018, .06); clink(o, i * .09 + .02, .02 + i * .005, 1900, .05); } },
  open: o => { boom(o, 0, .3, .4, 125); brass(o, [57, 64, 69], .1, .55, .045, 2600, .12); wave(o, 210, .02, .22, .07, { type: 'sawtooth', to: 330 }); air(o, 500, 4200, .06, .5, .2, { a: .2, wet: .4 }); pad(o, [57, 64, 69, 73], .1, .6, .07, 3000); },
  shine: o => { [76, 80, 83, 87, 88].forEach((n, i) => bell(o, n, i * .055, .12, .75)); pad(o, [52, 59, 64, 68], 0, .9, .06, 3200); sparkle(o, .3, 8, .04, .06, 88); },
  coin: (o, { n = 1 }) => { for (let i = 0; i < Math.min(5, Math.max(1, n)); i++) clink(o, i * .07, .16 / Math.min(5, Math.max(1, n)) ** .5, 2300 + (i * 5 % 4) * 170, .26); },
  ingot: o => { boom(o, 0, .36, .5, 108); [1, 2.32, 3.9, 5.2].forEach((k, i) => wave(o, 415 * k, .01, .9 / (1 + i * .5), .2 / (1 + i), { a: .002, wet: .4 })); drum(o, .16, .25, 110, .14); wave(o, 466, .17, .6, .12, { a: .002, wet: .4 }); sparkle(o, .3, 5, .04, .07, 88); }, // 重い金属の「ごとん、きーん」
  gold: o => { for (let i = 0; i < 9; i++) clink(o, i * .055, .035 + i * .006, 1500 * 1.06 ** i, .12); clink(o, .53, .13, 2500, .5); bell(o, 88, .53, .1, .6); },
  rp: o => { wave(o, 300, 0, .42, .15, { type: 'triangle', to: 900, slide: .4, a: .06 }); [69, 71, 76, 78, 81].forEach((n, i) => wood(o, n, i * .075, .14 + i * .02, .14)); bell(o, 88, .4, .14, .6); },
  /** ランクアップ。tier 1〜7（シルバー〜王者）。上の段ほど、和音・太鼓・きらきらがふえる */
  rankup: (o, { tier = 1 }) => {
    const k = Math.min(6, Math.max(1, tier)), run = [57, 64, 69, 71, 76, 81].slice(0, 3 + (k >> 1)), end = run.length * .1 + .06; air(o, 300, 3800, 0, end, .1 + k * .015, { a: end * .7 }); run.forEach((n, i) => { wood(o, n + 12, i * .1, .2, .3); if (k > 2) bell(o, n + 24, i * .1, .05, .3); });
    boom(o, end, .32 + k * .03, .6 + k * .06, 100); brass(o, [45, 57, 64, 69, 73], end, k > 3 ? .28 : .8 + k * .1, .07, 2400 + k * 250); [81, 85, 88].forEach((n, i) => bell(o, n, end + i * .03, .11, 1 + k * .08));
    if (k > 3) { boom(o, end + .3, .28, .4, 112); brass(o, [50, 57, 62, 66, 74], end + .3, .28, .065, 3000, .03); boom(o, end + .6, .46, 1, 90); brass(o, [45, 52, 57, 64, 69, 73, 81], end + .6, 1.1 + k * .08, .07, 3800); pad(o, [57, 69, 76, 85], end + .6, 1.1, .05, 4200); } sparkle(o, end + .15, 3 + k * 2, .04, .08, 86);
  },
  /** ブースト。level 1〜4。段が上がるほど、高く長く昇る */
  boost: (o, { level = 1 }) => { const k = Math.min(4, Math.max(1, level)), L = .34 + k * .08; wave(o, 110, 0, L, .16, { type: 'sawtooth', to: 330 + k * 110, slide: L, a: L * .6 }); wave(o, 111.5, 0, L, .14, { type: 'sawtooth', to: 334 + k * 111, slide: L, a: L * .6 }); air(o, 400, 5200, 0, L, .2, { a: L * .7 }); servo(o, 0, L, .05, 140, 700); boom(o, L, .45, .7, 100); metal(o, L, .05, 1.2, .5); brass(o, [50, 57, 62, 66 + (k > 2 ? 3 : 0)], L, .75, .085, 3200, .03); for (let i = 0; i < k + 1; i++) bell(o, 74 + CLIMB[i + 1], L + i * .06, .11, .6); sparkle(o, L + .15, 2 + k, .035); },
};
const NAMES = Object.keys(CUE);
/** 場面ごとの大きさ。tests/sfx.mjs の測った値から決めた（よく鳴る音は小さく、たまの音は大きく） */
const LEVEL = { tap: 0.912, ok: 0.288, ng: 0.307, hint: 0.408, stroke: 2.178, done: 0.28, step: 0.459, hero: 0.242, hit: 0.436, guard: 0.461, beat: 0.252, boss: 0.184, shake: 0.651, open: 0.484, shine: 0.473, coin: 0.776, ingot: 0.524, gold: 0.408, rp: 0.541, rankup: 0.283, boost: 0.222 };

/* ---- 出口。全部の音をまとめ、短い響きを足し、重なった時に割れないようにおさえる ---- */
function mixer(c, dest = c.destination) {
  const out = c.createGain(), wet = c.createGain(), room = c.createConvolver(), lim = c.createDynamicsCompressor(), len = Math.floor(c.sampleRate * 1.1), ir = c.createBuffer(2, len, c.sampleRate);
  for (const ch of [0, 1]) { const d = ir.getChannelData(ch), r = seeded(11 + ch); let y = 0; for (let i = 0; i < len; i++) { y += ((r() * 2 - 1) - y) * .45; d[i] = y * (1 - i / len) ** 3.2; } }
  room.buffer = ir; lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .12; wet.gain.value = .5; out.connect(lim); wet.connect(room).connect(lim); lim.connect(dest); return { out, wet };
}
/** 1つの音を、時刻 t から鳴らす（書き出しにも使う） */
/** 何度も鳴る短い音は、響かせない */
const DRY = new Set(['tap', 'stroke']);
function cue(c, m, name, opt = {}, t = c.currentTime) { const g = c.createGain(), w = c.createGain(); g.gain.value = LEVEL[name] ?? 1; w.gain.value = DRY.has(name) ? 0 : g.gain.value; g.connect(m.out); w.connect(m.wet); CUE[name]({ c, out: g, wet: w, t, r: seeded(name.length * 131 + (opt.n || opt.tier || opt.level || 0)) }, opt); }

/* ---- 鳴らす ---- */
const Ctx = () => globalThis.AudioContext || globalThis.webkitAudioContext;
/** iPhone・iPad は、そのままだとマナーモードで音が消える。音を使う時だけ「曲を聞くアプリ」と同じあつかいにする（ほかのアプリの音楽は止まる）。この機能がない端末では何もしない */
function manner(on) { try { const s = globalThis.navigator?.audioSession, t = on ? 'playback' : 'auto'; if (s && s.type !== t) s.type = t; } catch { /* 変えられない端末では、そのまま */ } }
/** 触った時に、音の機械を起こす。止まっていたら動かす（電話や別のアプリの後も） */
function unlock() { try { manner(true); if (!audio.ctx) { audio.ctx = new (Ctx())(); audio.out = mixer(audio.ctx); } if (audio.ctx.state !== 'running' && !globalThis.document?.hidden) audio.ctx.resume()?.catch?.(() => {}); return audio.ctx; } catch { return null; } }
const lastAt = {};
function play(name, opt = {}, after = 0) {
  if (!audio.sfx || !CUE[name]) return; audio.seen?.(name, opt, after); const c = unlock(); if (!c) return;
  if (c.state !== 'running') { if (globalThis.navigator?.userActivation?.hasBeenActive === false) return; const at = Date.now(); c.resume()?.then?.(() => { if (Date.now() - at < 300) play(name, opt, after); }, () => {}); return; } // 起きるのに時間がかかった音は、おくれて鳴らさない
  const t = c.currentTime + .005 + after; if (Math.abs((lastAt[name] ?? -9) - t) < .04) return; lastAt[name] = t; // 同じ音が重なって大きくならないように
  try { cue(c, audio.out, name, opt, t); } catch { /* 音が出せない端末では鳴らさない */ }
}
/** 画面を閉じたら止め、もどったら動かす */
function sleep(on) { if (audio.ctx) (on ? audio.ctx.suspend() : audio.ctx.resume())?.catch?.(() => {}); }

return { audio, NAMES, mixer, cue, manner, unlock, play, sleep };
})();
const mjs_ui_bgm_js = (() => {
// BGM。曲は app/bgm/（tools/bgm.mjs が元の曲から作る）。TRACKS に書いた曲だけが鳴る。書いていない場面は、何も鳴らさず、読みこみもしない。
//   曲の決まり：全部で5MBまで（tools/build.mjs が止める）。最初の読みこみには入れない。初めて鳴らす時に読み、その時に端末へしまう（sw.js）
const { audio, unlock } = mjs_ui_sfx_js;
/** 場面 → { src: 'bgm/home.mp3', from: くり返しの始め（秒）, to: 終わり（秒） }。始めから鳴らし、from〜to をくり返す。数字は tools/bgm.mjs が出す。1つの HTML には曲を入れないので、空にする */
const TRACKS = globalThis.__DATA__ ? {} : {
  home: { src: 'bgm/home.mp3', from: 4.5, to: 63.8822 }, think: { src: 'bgm/think.mp3', from: 12.58, to: 81.85 }, battle: { src: 'bgm/battle.mp3', from: 6.48, to: 41.60476 },
  boss: { src: 'bgm/boss.mp3', from: 15.12, to: 43.89943 }, party: { src: 'bgm/party.mp3', from: 10.82, to: 42.81107 },
};
/** 場面ごとの大きさ。think（考える時間）はとても静か */
const VOL = { home: .4, think: .16, battle: .34, boss: .38, party: .42 };
/** 0 なし・1 小・2 ふつう */
const LEVELS = [0, .45, 1];
const FADE = 1.4;
/** 問題を解いている間の、バトルとボスの曲。始まりの画面より小さくして、考えるじゃまをしない */
const SOFT = .55;
/** 止めた所をおぼえ、次は続きから鳴らす曲。ほかは始めから */
const KEEP = new Set(['think', 'battle', 'boss']);
const st = { want: null, soft: false, pos: new Map(), level: 1, held: false, now: null, turn: 0, got: new Map() };
const bgmState = () => ({ want: st.want, playing: st.now?.name || null, soft: st.soft, from: st.now?.off ?? null, level: st.level, held: st.held });
const hasBgm = () => Object.keys(TRACKS).length > 0;
const target = () => (st.held || !st.level || !TRACKS[st.want] ? null : st.want), gainOf = n => VOL[n] * LEVELS[st.level] * (st.soft && n !== 'think' ? SOFT : 1);
/** 音量をなめらかに v へ。今の大きさから始めるので、途中で替わっても「ぷつっ」と鳴らない */
function glide(g, v, sec) { const t = audio.ctx.currentTime, p = g.gain; const x = p.value; p.cancelScheduledValues(t); p.setValueAtTime(x, t); p.linearRampToValueAtTime(v, t + sec); }
function drop(sec) {
  const o = st.now; st.now = null; if (!o) return; const { loopStart: a, loopEnd: b } = o.s, p = o.off + audio.ctx.currentTime - o.at; if (KEEP.has(o.name)) st.pos.set(o.name, p < b ? p : a + (p - a) % (b - a));
  glide(o.g, 0, sec); o.s.stop(audio.ctx.currentTime + sec + .05);
}
/** 読んでいる途中の約束をしまうので、続けて呼ばれても1回しか取りに行かない */
function load(name) {
  let p = st.got.get(name); st.got.delete(name);
  if (!p) { p = read(TRACKS[name].src); p.catch(() => { if (st.got.get(name) === p) st.got.delete(name); }); }
  st.got.set(name, p); while (st.got.size > 2) st.got.delete(st.got.keys().next().value); return p; // 広げた曲は大きいので、2曲だけ持つ
}
async function read(src) { const r = await fetch(src); if (!r.ok) throw new Error('曲を読めません'); const data = await r.arrayBuffer(); return new Promise((ok, no) => { audio.ctx.decodeAudioData(data, ok, no)?.catch?.(no); }); }
/** くり返しで鳴る元を作る（試験の書き出しにも使う） */
function looped(c, buffer, tr = {}) { const s = c.createBufferSource(); s.buffer = buffer; s.loop = true; s.loopStart = tr.from || 0; s.loopEnd = tr.to || buffer.duration; return s; }
async function sync(sec = FADE) {
  const name = target(), me = ++st.turn; if (st.now?.name === name) return st.now && glide(st.now.g, gainOf(name), .4);
  if (!name) return drop(sec); if (!audio.ctx || audio.ctx.state !== 'running') return; // 触る前は待つ。触った時に wake が呼ぶ
  let b; try { b = await load(name); } catch { if (me === st.turn) drop(sec); return; } if (me !== st.turn) return; // 読んでいる間に場面が替わった
  drop(sec); const g = audio.ctx.createGain(), s = looped(audio.ctx, b, TRACKS[name]), off = st.pos.get(name) || 0; g.gain.value = 0; s.connect(g).connect(audio.ctx.destination); s.start(0, off); st.now = { name, g, s, off, at: audio.ctx.currentTime }; glide(g, gainOf(name), sec);
}
/** 場面を替える。曲がない場面は、静かにする。soft 小さめに、fresh 続きからでなく始めから */
function scene(name, { soft = false, fresh = false } = {}) { if (fresh) st.pos.delete(name); if (st.want === name && st.soft === soft) return; st.want = name; st.soft = soft; if (hasBgm()) sync(); }
/** 曲の割合をはかる時計（秒）。音の機械の時計なので、画面を閉じている間は進まない。試験では差しかえる */
const clock = { now: () => audio.ctx ? audio.ctx.currentTime : performance.now() / 1000 };
/** 1レッスンの中で、バトルの曲と考える曲を半々に近づける係。バトル→考える→バトルの順で、替わるのは2回まで。
 *  edge(残りの問題の数) を問題の区切りで呼ぶ。残りの長さは、ここまでの1問の平均から見つもる。last() は最後の問題を答えた時。true なら考える曲 */
function pacer() {
  let phase = 0, at = clock.now(), was = null, main = 0, calm = 0, work = 0, n = 0;
  const tick = left => { const now = clock.now(), d = st.held ? 0 : Math.min(300, Math.max(0, now - at)); at = now; if (phase === 1) calm += d; else main += d; if (was != null) { work += d; n += Math.max(0, was - left); } was = left; };
  return {
    edge(left) {
      tick(left); if (left <= 0) return phase === 1; const one = (25 + work) / (1 + n), half = (main + calm + left * one) / 2, tail = one * (left + n >= 5 ? 1.2 : .2); // 終わりにバトルへもどる分
      if (!phase && main + one / 2 >= half - tail) phase = 1; else if (phase === 1 && main + (left - .5) * one <= half) phase = 2; return phase === 1;
    },
    last() { tick(0); if (phase === 1) phase = 2; return false; },
  };
}
function bgmLevel(n) { st.level = LEVELS[n] == null ? 1 : n; if (hasBgm()) { if (st.level) wake(); else sync(.3); } }
/** 聞き取りの問題の間は止める */
function hold(on) { if (st.held === !!on) return; st.held = !!on; if (hasBgm()) sync(on ? .15 : FADE); }
/** 触った時に呼ぶ。止まっていた音の機械が動いたら、今の場面の曲を始める */
function wake() { const need = audio.sfx || (st.level && hasBgm()); if (!need) return; const c = unlock(); if (!c || !hasBgm()) return; if (c.state === 'running') { if (!st.now) sync(); } else c.resume()?.then?.(() => { if (!st.now) sync(); }, () => {}); }

return { TRACKS, VOL, LEVELS, FADE, SOFT, bgmState, hasBgm, looped, scene, clock, pacer, bgmLevel, hold, wake };
})();
const mjs_ui_transport_js = (() => {
// 同期の相手とのやりとり。受け口は1つの URL で、POST の本文（JSON の文字）だけを使う。合言葉は URL に入れず本文に入れる。
//   送る      {op:"push", key, events:[…]}            → {ok:true}
//   受け取る  {op:"pull", key, after:cursor, limit:n}  → {ok:true, events:[…], cursor, more}
//   だめな時  {ok:false, error:"…"}
// 受け口の場所と合言葉は、端末で入れる（store.state.link）。コードや公開するファイルには書かない。
// content-type を text/plain にしているのは、Google Apps Script が事前確認（OPTIONS）に答えないため。
const { BATCH } = mjs_core_sync_js;

/** 送ってよい場所。手元の試し用と、Google Apps Script の受け口（後ろに何も付かない形）だけ */
const ALLOWED = [/^http:\/\/(localhost|127\.0\.0\.1):\d+\/hub$/, /^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,200}\/exec$/];
const allowed = url => ALLOWED.some(r => r.test(url));

function makeTransport({ url, key }, fetcher = (...a) => fetch(...a)) {
  if (!allowed(url)) throw new Error('この場所には、まだつなげません');
  const call = async body => {
    let r, j; const signal = globalThis.AbortSignal?.timeout?.(90000);
    try { r = await fetcher(url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, key }), signal }); } catch { throw new Error('通信できません。Wi-Fi などを確かめて、もう一度ためしてください'); }
    try { if (!r.ok) throw 0; j = await r.json(); } catch { throw new Error('受け口から返事がありません。少し待って、もう一度ためしてください'); }
    if (!j?.ok) throw new Error(j?.error === 'つなげません' ? '受け口の場所か合言葉がちがいます。もう一度入れてください' : j?.error === '受け口がこみ合っています' ? 'こみ合っています。少し待って、もう一度ためしてください' : j?.error || '受け口がことわりました'); return j;
  };
  return { push: events => call({ op: 'push', events }), pull: after => call({ op: 'pull', after: after ?? null, limit: BATCH }) };
}

return { ALLOWED, allowed, makeTransport };
})();
const mjs_ui_app_js = (() => {
// 画面どうしで使うもの：記録、同期、読みこんだデータ、画面の切りかえ、言葉の使い分け。
const { prizeHome } = mjs_core_prize_js;
const { openStore, browserLog } = mjs_core_store_js;
const { openLog, makeEvent, applyEvent, replay, kidIds, moments } = mjs_core_log_js;
const { makeSync } = mjs_core_sync_js;
const { poolInfo, poolFor, poolEvent, HOME } = mjs_core_pool_js;
const { makeContent } = mjs_core_content_js;
const { dayKey, gradeOf } = mjs_core_dates_js;
const { soundState, hush } = mjs_ui_sound_js;
const { audio, manner, play: sfx } = mjs_ui_sfx_js;
const { scene, bgmLevel, hasBgm, hold } = mjs_ui_bgm_js;
const { makeTransport } = mjs_ui_transport_js;

const store = openStore();
const app = { kid: null, content: null, index: null, strokes: null, grade: 1, current: null, pool: null };
/** 親のスマホ用の入口（oya.html）で開いているか */
const parentOnly = document.documentElement.dataset.entry === 'parent' || globalThis.location.hash === '#oya';
const root = document.getElementById('app');
const today = () => dayKey();
const low = () => app.grade <= 2;
/** 低学年の言葉と高学年の言葉を使い分ける */
const L = (g1, g5) => low() ? g1 : g5;
const save = () => { store.save(); if (store.error) toast('記録を保存できませんでした。端末の空きを確認してください'); };

/* ---- 記録帳と同期 ---- */
/** 開いた後に入る：log 記録帳 / sync 同期 / volatile この端末では閉じると消える。後から入れかわるので、必ず book.log のように読む */
const book = { log: null, sync: null, volatile: false };
async function openBook() {
  const b = await browserLog(); book.volatile = b.volatile; book.log = await openLog(b); startSync();
  rebuild(); // 前に閉じた時、届いたまま当てはめていない記録があるかもしれないので、毎回作り直す
  // 記録帳ができる前からいる子は、名前の記録を足す
  for (const k of store.state.kids) if (!book.log.events(k.id).some(e => e.type === 'kid')) book.log.add([makeEvent(store.state.device, k.id, 'kid', { name: k.name, entry: k.entry, color: k.color })]);
}
function startSync() { book.sync?.stop(); let t = null; try { if (store.state.link) t = makeTransport(store.state.link); } catch (e) { console.warn(e.message); } book.sync = makeSync({ log: book.log, transport: t, onChange: arrived, onOrder: ordered }); }
/** ほかの端末とつなぐ（link = {url, key}）。null で切る。つながらなければエラーを投げ、前のままにする */
async function connect(link) {
  if (link) { const t = makeTransport(link); await t.pull(null); await book.log.setMeta('cursor', null); await book.log.resend(); }
  store.state.link = link || undefined; save(); startSync(); await book.sync.run();
}
/** 後から足すしくみ（演出・ランクなど）への合図。hear.add((名前, できごと, 結果) => …)。名前は log.js の moments */
const hear = new Set();
let timer = null; const soon = ms => { clearTimeout(timer); timer = setTimeout(() => book.sync?.run(), ms); };
/** できごとを1つ残す。状態へ当てはめる・記録帳に足す・同期を頼む、をここでまとめて行う */
function emit(kid, type, fields = {}, now = new Date()) {
  const id = fields.unitId || fields.les?.u; if (id && fields.ver == null) fields = { ...fields, ver: app.content?.unit(id)?.version }; // どの版の問題での記録か（log.js）
  const e = makeEvent(store.state.device, kid.id, type, fields, now), out = applyEvent(kid, e); book.log.add([e]); if (poolEvent(e)) settle(); save(); soon(3000);
  for (const m of moments(e, out)) for (const f of hear) { try { f(m, e, out); } catch (x) { console.error(x); } }
  book.log.flush().then(() => { if (book.log.error) toast('記録を保存できませんでした。端末の空きを確認してください'); }); return { e, ...out };
}
/** ハイレベル用のプールを計算し直し、子どもの状態に控えを付ける */
function settle() { app.prize = prizeHome(book.log.events(HOME).filter(e => e.type === 'prize')); app.pool = poolInfo(book.log.rows(poolEvent), !!store.state.link); for (const k of new Set([...store.state.kids, ...(app.kid ? [app.kid] : [])])) k.pool = poolFor(app.pool, k.id); }
/** 親が、家で1つのもの（ハイレベル用のプール、ランクのお祝い）の記録を残す */
function emitPool(fields, type = 'pool') { book.log.add([makeEvent(store.state.device, HOME, type, fields)]); settle(); save(); return book.sync.run(); }
/** 届いた順が決まった時。「確認中」だったクリアの額が決まる */
function ordered() {
  const was = JSON.stringify(app.pool); settle(); if (was === JSON.stringify(app.pool)) return; save(); const v = document.documentElement.dataset.view;
  if ((v === 'home' || v === 'gold' || v === 'map') && !document.querySelector('.modal')) { const y = scrollY; go(...last).then(() => scrollTo(0, y)); }
}
function addKid({ name, entry, color }) { const id = 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), k = replay(id, []); store.state.kids.push(k); emit(k, 'kid', { name, entry, color }); return k; }
let pending = false;
/** 記録帳から、全員の今の状態を作り直す */
function rebuild() {
  const all = book.log.events(), old = store.state.kids, ids = [...new Set([...old.map(k => k.id), ...kidIds(all)])];
  store.state.kids = ids.map(id => { const was = old.find(k => k.id === id), k = replay(id, all); if (was && (was.cnt || 0) > k.cnt) return was; k.today = was && was.fresh === k.fresh ? was.today || null : null; return k; }).filter(k => !k.gone);
  if (app.kid) app.kid = store.state.kids.find(k => k.id === app.kid.id) || null; pending = false; settle(); save();
}
/** ほかの端末の記録が届いた時。学習の途中なら、終わってから当てはめる */
function arrived() {
  if (document.documentElement.dataset.view === 'play' || document.documentElement.dataset.view === 'write') { pending = true; return; }
  rebuild(); const v = document.documentElement.dataset.view, typing = [...document.querySelectorAll('input:not([type=radio]),textarea')].some(i => i.value && i.type !== 'password');
  if (v === 'parent' && !typing) { const y = scrollY; go(...last).then(() => scrollTo(0, y)); } else if (v === 'gold' || v === 'map') { if (!document.querySelector('.modal')) go(v); } else if (v === 'home' || v === 'who') go(app.kid || v === 'who' ? v : 'who'); else if (v === 'setup' && store.state.kids.length) go('who'); else if (v === 'parent') toast('新しい記録が届きました。画面を切りかえると出ます');
}
/** 全員を、はじめからにする。記録は消さず、「ここから数える」という印だけを足す。名前・設定・プールの金額は残る */
function restart(who) { book.log.add(store.state.kids.map(k => makeEvent(store.state.device, k.id, 'fresh', { who }))); rebuild(); return book.sync.run(); }
async function wipe() { clearTimeout(timer); store.reset(); startSync(); await book.log.clear(); app.kid = null; }
const backupText = () => store.exportText(book.log.events());
function restore(text) { const ev = store.importText(text); book.log.add(ev); rebuild(); }

/* ---- データ ---- */
const cache = {};
async function getData(name) {
  if (cache[name]) return cache[name];
  if (globalThis.__DATA__) return cache[name] = globalThis.__DATA__[name];
  const r = await fetch(`data/${name}.json`); if (!r.ok) throw new Error(`${name} を読めません (${r.status})`);
  return cache[name] = await r.json();
}
async function loadKid(kid) {
  app.index = await getData('index'); app.kid = kid; app.grade = gradeOf(kid, today());
  const gs = app.index.grades.filter(g => Math.abs(g - app.grade) <= 1);
  const files = (await Promise.all(gs.map(g => getData(`content-g${g}`)))).flat();
  app.content = makeContent(app.index.units.filter(u => Math.abs(u.grade - app.grade) <= 1), files);
  useAudio(kid);
  return app;
}
/* ---- 音（この端末だけの決まり。ほかの端末には送らない） ---- */
/** 効果音は出す、BGM は小（1）が始め。前の版で効果音を切っていた子は、切ったまま始める */
const audioSet = kid => { const a = store.state.audio || {}; return { sfx: a.sfx ?? kid?.settings.sound !== false, bgm: a.bgm ?? 1 }; };
function useAudio(kid = app.kid) { const a = audioSet(kid); soundState.on = audio.sfx = a.sfx; bgmLevel(a.bgm); if (!a.sfx && !a.bgm) manner(false); }
function setAudio(k, v) { store.state.audio = { ...store.state.audio, [k]: v }; save(); useAudio(); if (k === 'sfx' && v) sfx('ok'); }
/** 音のボタンのならび。子の小さな画面と、親の「設定」で同じものを使う。曲がまだ無い時は BGM を出さない */
const audioRows = (kid, soft = L) => { const a = audioSet(kid), row = (t, k, l) => `<div class="row"><span>${t}</span><div class="seg sm">${l.map(([v, x]) => `<button data-au="${k}" data-v="${v}" aria-pressed="${+a[k] === v}">${x}</button>`).join('')}</div></div>`; return `<div class="auset">${row(soft('こうかおん', '効果音'), 'sfx', [[1, soft('だす', '出す')], [0, soft('ださない', '出さない')]])}${hasBgm() ? row('BGM', 'bgm', [[0, soft('なし', 'なし')], [1, soft('ちいさい', '小')], [2, soft('ふつう', 'ふつう')]]) : ''}</div>`; };
function audioActs(el) { el.addEventListener('click', e => { const b = e.target.closest('[data-au]'); if (!b) return; setAudio(b.dataset.au, b.dataset.au === 'sfx' ? b.dataset.v === '1' : +b.dataset.v); b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); }); }
async function loadStrokes() { return app.strokes ||= (await getData('strokes')).strokes; }

/* ---- 画面 ---- */
const views = {}; let leave = null, last = ['who', {}];
const view = (name, fn) => { views[name] = fn; };
async function go(name, args = {}) {
  leave?.(); leave = null; hush(); document.querySelectorAll('.sheet,.modal').forEach(e => e.remove());
  if (pending && !(name === 'play' && args.plan) && name !== 'write') rebuild(); // 新しいレッスンを始める前にも、届いた記録を当てはめる
  if (name === 'home' && !app.kid) name = 'who';
  hold(false); scene(name === 'play' ? 'think' : app.kid && !/^(who|setup|parent|pin|viewer|osetup)$/.test(name) ? 'home' : null);
  last = [name, args]; const H = document.documentElement.dataset;
  H.view = name; H.level = app.kid && !/^(who|setup|parent|pin|viewer)$/.test(name) ? (low() ? 'low' : 'high') : 'high'; H.color = app.kid?.color || 'sky';
  root.innerHTML = ''; const el = document.createElement('div'); el.className = 'view v-' + name; root.append(el);
  try { leave = (await views[name](el, args)) || null; } catch (e) { console.error(e); el.innerHTML = `<div class="page center"><p>画面を出せませんでした。</p><p class="small">${String(e.message || e).replace(/</g, '&lt;')}</p><button class="btn main" id="re">もう一度ひらく</button></div>`; el.querySelector('#re').onclick = () => location.reload(); }
  scrollTo(0, 0);
}
const $ = (el, s) => el.querySelector(s);
/** data-act を持つボタンをまとめて受ける */
function acts(el, map) { el.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && el.contains(b) && !b.disabled && map[b.dataset.act]) map[b.dataset.act](b, e); }); }
function toast(t) { document.querySelector('.toast')?.remove(); const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 3200); }
function modal(html, buttons) {
  return new Promise(res => {
    const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}<div class="btns">${buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${b.t}</button>`).join('')}</div></div>`;
    m.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { m.remove(); res(buttons[b.dataset.i].v); } }; document.body.append(m); m.querySelector('button').focus();
  });
}

return { store, app, parentOnly, root, today, low, L, save, book, openBook, connect, hear, emit, settle, emitPool, addKid, restart, wipe, backupText, restore, getData, loadKid, audioSet, useAudio, setAudio, audioRows, audioActs, loadStrokes, view, go, $, acts, toast, modal };
})();
const mjs_ui_art_js = (() => {
// キャラクターと絵。すべて自作の SVG。
const COLORS = { sun: ['#ffb51c', '#ffe7ae'], sky: ['#2aa5e6', '#c9ecfc'], pink: ['#ff6f9c', '#ffd9e5'], leaf: ['#48b85c', '#d2f1d5'] };
function mascot(mood = 'smile', color = 'sky') {
  const [c, s] = COLORS[color] || COLORS.sky;
  const eye = mood === 'cheer' ? '<path d="M31 57q6-8 12 0M57 57q6-8 12 0" class="ln"/>' : mood === 'sleep' ? '<path d="M31 56q6 5 12 0M57 56q6 5 12 0" class="ln"/>'
    : `<g class="blink"><circle cx="37" cy="56" r="6" fill="#1d2b4f"/><circle cx="63" cy="56" r="6" fill="#1d2b4f"/><circle cx="${mood === 'think' ? 40 : 39}" cy="${mood === 'think' ? 53 : 54}" r="2.2" fill="#fff"/><circle cx="${mood === 'think' ? 66 : 65}" cy="${mood === 'think' ? 53 : 54}" r="2.2" fill="#fff"/></g>`;
  const mouth = mood === 'cheer' ? '<path d="M41 66q9 14 18 0z" fill="#c2185b" stroke="#1d2b4f" stroke-width="2.5" stroke-linejoin="round"/>' : mood === 'think' ? '<path d="M45 70q5-4 10 0" class="ln"/>' : '<path d="M43 67q7 7 14 0" class="ln"/>';
  const arms = mood === 'cheer' ? `<path d="M17 58Q4 48 8 36M83 58Q96 48 92 36" stroke="${c}" stroke-width="9" stroke-linecap="round" fill="none"/>` : mood === 'think' ? `<path d="M80 74Q78 84 60 80" stroke="${c}" stroke-width="9" stroke-linecap="round" fill="none"/>` : '';
  return `<svg class="mascot ${mood}" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 30c-2-11 3-20 12-24-1 11-4 18-12 24z" fill="#3fa653"/><path d="M50 30c-4-9-11-13-20-12 4 8 11 12 20 12z" fill="#7ed28b"/>${arms}<path d="M50 28c24 0 37 14 37 35S72 96 50 96 13 84 13 63s13-35 37-35z" fill="${c}"/><ellipse cx="50" cy="74" rx="24" ry="17" fill="${s}"/>${eye}<ellipse cx="26" cy="66" rx="5" ry="3.2" fill="#ff6f9c" opacity=".7"/><ellipse cx="74" cy="66" rx="5" ry="3.2" fill="#ff6f9c" opacity=".7"/>${mouth}</svg>`;
}
const I = (d, extra = '') => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
const ICON = {
  back: I('<path d="M15 5l-7 7 7 7"/>'), close: I('<path d="M6 6l12 12M18 6L6 18"/>'), check: I('<path d="M5 13l4.5 4.5L19 7"/>'),
  sound: I('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/>'), slow: I('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 010 6"/>'),
  play: I('<path d="M8 5v14l11-7z"/>'),
  bulb: I('<path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5.9 1.2.9 2V16h5.2v-.1c0-.8.3-1.5.9-2A6 6 0 0012 3z"/>'), pen: I('<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>'),
  redo: I('<path d="M5 12a7 7 0 107-7H7M10 2L7 5l3 3"/>'), book: I('<path d="M12 6c-2-1.6-5-2-8-1.7V18c3-.3 6 .1 8 1.7 2-1.6 5-2 8-1.7V4.300C17 4 14 4.400 12 6zM12 6v13.500"/>'),
  crown: I('<path d="M4 18h16l1-10-5 4-4-7-4 7-5-4z" fill="#ffc93c"/>'), home: I('<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'), people: I('<circle cx="9" cy="8" r="3.200"/><path d="M3 20c0-4 2.500-6.500 6-6.500s6 2.500 6 6.500M16 5.500a3 3 0 010 5.500M18 14c2 1 3 3 3 6"/>'),
  star: I('<path d="M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z"/>'), gift: I('<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C8 7 7 3 9.500 3S12 7 12 7c0 0 0-4 2.500-4S16 7 12 7"/>'), lock: I('<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3"/>'), map: I('<path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14"/>'),
  bolt: I('<path d="M13 2.500L5 13.500h6l-1 8 8-11h-6z" fill="#ffd34d"/>'), wave: I('<path d="M4 9h11a4 4 0 010 8H9M4 9l4-4M4 9l4 4"/>'),
  flag: I('<path d="M6 21V4M6 5h11l-2.500 3.500L17 12H6"/>'), calc: I('<path d="M7 4v6M4 7h6M14 7h6M5 15l4 4M9 15l-4 4M14 15h6M14 19h6"/>'), del: I('<path d="M9 6h11v12H9l-6-6zM12 10l4 4M16 10l-4 4"/>'),
};
/** 画面の上の帯（もどるボタンと題） */
function top(title) { return `<header class="bar"><button class="round" data-act="back" aria-label="もどる">${ICON.back}</button><h1>${title}</h1></header>`; }
/** 絵のファイルの場所（1つのファイルにまとめた形では、中に入れた絵） */
const src = id => globalThis.__DATA__?.art?.[id] || `art/${id}.webp`;
const pic = (id, cls = '') => `<img class="${cls}" src="${src(id)}" alt="" draggable="false">`;
const coin = pic('coin', 'coin');

return { COLORS, mascot, ICON, top, src, pic, coin };
})();
const mjs_core_strokes_js = (() => {
// 書き順の判定。座標は KanjiVG の 109×109 のます。
function parsePath(d) {
  const tok = d.match(/[MmCcSsLl]|-?\d*\.?\d+/g) || [];
  const pts = []; let i = 0, x = 0, y = 0, cx = 0, cy = 0, cmd = '';
  const num = () => Number(tok[i++]);
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), ox = rel ? x : 0, oy = rel ? y : 0, C = cmd.toUpperCase();
    if (C === 'M' || C === 'L') { x = ox + num(); y = oy + num(); pts.push([x, y]); cx = x; cy = y; if (C === 'M') cmd = rel ? 'l' : 'L'; continue; }
    let x1, y1;
    if (C === 'C') { x1 = ox + num(); y1 = oy + num(); } else { x1 = 2 * x - cx; y1 = 2 * y - cy; }
    const x2 = ox + num(), y2 = oy + num(), x3 = ox + num(), y3 = oy + num();
    for (let k = 1; k <= 10; k++) {
      const t = k / 10, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
      pts.push([a * x + b * x1 + c * x2 + e * x3, a * y + b * y1 + c * y2 + e * y3]);
    }
    cx = x2; cy = y2; x = x3; y = y3;
  }
  return pts;
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pathLength = p => p.reduce((s, q, i) => i ? s + dist(q, p[i - 1]) : 0, 0);
function resample(pts, n = 24) {
  if (pts.length < 2) return Array.from({ length: n }, () => [...pts[0]]);
  const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + dist(pts[i], pts[i - 1]));
  const L = d[d.length - 1], out = []; let j = 0;
  for (let k = 0; k < n; k++) {
    const t = L * k / (n - 1); while (j < d.length - 2 && d[j + 1] < t) j++;
    const r = Math.min(1, Math.max(0, (t - d[j]) / (d[j + 1] - d[j] || 1)));
    out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * r, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * r]);
  }
  return out;
}
const mean = (a, b) => a.reduce((s, p, i) => s + dist(p, b[i]), 0) / a.length;
const center = p => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
const move = (p, c) => p.map(q => [q[0] - c[0], q[1] - c[1]]);
/** 指のふるえをならす（長さがふるえの分だけのびるのを防ぐ） */
const smooth = p => { for (let k = 0; k < 3; k++) p = p.map((q, i) => i && i < p.length - 1 ? [(p[i - 1][0] + q[0] * 2 + p[i + 1][0]) / 4, (p[i - 1][1] + q[1] * 2 + p[i + 1][1]) / 4] : q); return p; };
function prepare(paths) {
  return paths.map(d => { const pts = smooth(resample(parsePath(d))); return { d, pts, len: pathLength(pts) }; });
}
function compare(U, len, ref, T) {
  const cu = center(U), cr = center(ref.pts), off = dist(cu, cr);
  const u = move(U, cu), r = move(ref.pts, cr), rev = [...r].reverse();
  const f = mean(u, r), b = mean(u, rev), ratio = len / Math.max(ref.len, 1);
  const place = off < T * 1.15, size = ratio > .4 && ratio < 2.3 || Math.abs(len - ref.len) < 9;
  const shapeT = Math.min(T * .8, 4 + ref.len * .22);
  const reversed = b < f * .75;
  return { ok: place && size && !reversed && f < shapeT, rev: place && size && reversed && b < shapeT, score: off * .7 + Math.min(f, b) };
}
const apart = (a, b) => mean(a.pts, b.pts);
/** 書いた1画を見る。T は許す広さ（なぞり書き 14、見ないで書く 18 くらい）。
 * drift は、この字でここまでに書いた画の平均のずれ。字全体が少しずれた書き方をまちがいにしないために使う */
function judgeStroke(points, refs, cur, T = 14, drift = [0, 0]) {
  if (pathLength(points) < 4) return { kind: 'tiny' };
  const U = move(smooth(resample(points)), drift), len = pathLength(U), me = compare(U, len, refs[cur], T);
  let best = -1, bestScore = Infinity;
  for (let i = cur + 1; i < refs.length; i++) {
    const c = compare(U, len, refs[i], T);
    if ((c.ok || c.rev) && c.score < bestScore) { best = i; bestScore = c.score; }
  }
  // 今の画にも合うが、先の画の方にずっと近い時は「順番ちがい」。濁点のように近すぎる2画は、どちらが先か見分けられないので通す
  if ((me.ok || me.rev) && best >= 0 && apart(refs[cur], refs[best]) > 7.5 && me.score > 6 && bestScore < me.score * .5) return { kind: 'order', other: best };
  if (me.ok) { const u = center(U), r = center(refs[cur].pts); return { kind: 'ok', off: [u[0] - r[0] + drift[0], u[1] - r[1] + drift[1]] }; }
  if (me.rev) return { kind: 'reverse' };
  if (best >= 0) return { kind: 'order', other: best };
  return { kind: 'shape' };
}
function directionWord(pts) {
  const [sx, sy] = pts[0], [ex, ey] = pts[pts.length - 1], dx = ex - sx, dy = ey - sy;
  const h = dx > 0 ? '左' : '右', v = dy > 0 ? '上' : '下', h2 = dx > 0 ? '右' : '左', v2 = dy > 0 ? '下' : '上';
  if (Math.abs(dx) > Math.abs(dy) * 2) return `${h}から${h2}へ`;
  if (Math.abs(dy) > Math.abs(dx) * 2) return `${v}から${v2}へ`;
  return `${h}${v}から${h2}${v2}へ`;
}
/** ここまでの画のずれから、次の画の drift を出す */
function driftOf(offs) { if (!offs.length) return [0, 0]; const m = center(offs), k = offs.length / (offs.length + 1); return [m[0] * k, m[1] * k]; }
/** 1字分のまちがいの数から正解かどうか。順番・向きは1つでもちがえば不正解、形は1回（10画以上は2回）まで許す */
function kanjiOk(m) { return m.order === 0 && m.reverse === 0 && m.shape <= (m.total >= 10 ? 2 : 1); }

return { parsePath, pathLength, resample, prepare, judgeStroke, directionWord, driftOf, kanjiOk };
})();
const mjs_core_text_js = (() => {
// 問題文の書き方（README の「文の書き方」）を HTML にする。
//   {漢字|かんじ} ふりがな   {漢字|?} わざとふりがなを付けない（読みを問う時）
//   {3/4} {1と1/6} 分数      {en:apple} 押すと英語を読む     {_} 空らん
//   **太字**  __線を引く__   改行はそのまま
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fracHtml = (n, d) => `<span class="frac"><span>${esc(n)}</span><span>${esc(d)}</span></span>`;
/** "3/4" や "1と1/6" を分数の見た目にする。ほかはそのまま */
function numHtml(s) {
  const m = /^(?:(\d*)と)?(\d*)\/(\d*)$/.exec(s);
  return m ? `<span class="mixed">${esc(m[1] || '')}${fracHtml(m[2] || ' ', m[3] || ' ')}</span>` : esc(s);
}
/** quiet：ボタンの中に出す時。英語は、読み上げのボタンにせず、ふつうの文字にする（ボタンの中にボタンは入れられない） */
function renderText(src, quiet) {
  const s = esc(src ?? '');
  return (quiet ? s.replace(/(\d)(?=[%円こ人回本枚倍年月日分秒gkcm度才頭台点])/g, '$1\u2060').replace(/([cmk]?m)×/g, '$1×\u200B').replace(/(\d)−(?=\d)/g, '$1\u200B−') : s).replace(/\{([^{}]*)\}/g, (all, t) => { // quiet の数と単位は、行の終わりで離さない。長い「3cm×4cm×5cm」は × の後ろで、「10×1.5−0.2×1.5」は − の前で折り返す
    if (t === '_') return '<span class="blank" aria-label="空らん"></span>';
    if (t.startsWith('en:') && quiet) return `<span class="ent" lang="en">${t.slice(3)}</span>`;
    if (t.startsWith('en:')) return `<button type="button" class="en" data-say="${t.slice(3)}" lang="en">${t.slice(3)}</button>`;
    const k = t.indexOf('|');
    if (k > 0) {
      const base = t.slice(0, k), yomi = t.slice(k + 1);
      return yomi === '?' ? `<span class="ask">${base}</span>` : `<ruby>${base}<rt>${yomi}</rt></ruby>`;
    }
    return /^(\d+と)?\d+\/\d+$/.test(t) ? numHtml(t) : all;
  }).replace(/\*\*(.+?)\*\*/gs, '<b>$1</b>').replace(/__(.+?)__/gs, '<u>$1</u>').replace(/\n/g, '<br>');
}
/** しるしを外した元の字（くらべる時・一覧に出す時） */
function plainText(src) {
  return String(src ?? '').replace(/\{([^{}]*)\}/g, (all, t) => {
    if (t === '_') return '（　）'; if (t.startsWith('en:')) return t.slice(3);
    const k = t.indexOf('|'); return k > 0 ? t.slice(0, k) : t;
  }).replace(/\*\*|__/g, '');
}

return { esc, fracHtml, numHtml, renderText, plainText };
})();
const mjs_core_grade_js = (() => {
// 採点。画面から切りはなしてあるので試験しやすい。
const { parseNum, eq } = mjs_core_number_js;
const { kanjiOk } = mjs_core_strokes_js;
const { plainText } = mjs_core_text_js;

const TYPES = ['number', 'choice', 'multi', 'order', 'match', 'kana', 'kanji-write', 'listen', 'free'];
const asList = v => Array.isArray(v) ? v : [v];
const choiceText = c => typeof c === 'string' ? c : (c.text ?? '');
/** 同じ中身か。文字があれば文字で、絵だけなら絵でくらべる */
const sameChoice = (a, b) => choiceText(a) || choiceText(b) ? choiceText(a) === choiceText(b) : a?.svg === b?.svg;
/** 記録に残す名前。絵だけの時は、絵についた名前 */
const choiceName = c => choiceText(c) || /aria-label="([^"]*)"/.exec(c?.svg || '')?.[1] || '絵';
const kanaNorm = s => toHalfKeepBar(s).replace(/\s+/g, ' ').trim();
function toHalfKeepBar(s) { return String(s).replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, ' ').replace(/[’‘]/g, "'"); }
const sameKana = (a, b, strict) => { const x = kanaNorm(a), y = kanaNorm(b); return strict ? x === y : x.toLowerCase() === y.toLowerCase(); };

/** 問題文が、答えの形を決めているか。'frac' 分数で・'dec' 小数で・'' 決めていない（両方の言葉がある時も）。「小数第1位まで」や「分数の分子は」は当たらない */
function askedForm(prompt) {
  const p = plainText(prompt), f = /分数(で|に(し|直|なお))|約分(しよう|しましょう|すると)/.test(p), d = /小数(で|に(し|直|なお))/.test(p); return f === d ? '' : f ? 'frac' : 'dec';
}
function numbers(want, r, anyForm, form = '') {
  if (!Array.isArray(r) || r.length !== want.length) return { ok: false };
  let reduce = false, shape = '';
  for (let i = 0; i < want.length; i++) {
    const a = parseNum(r[i]), b = parseNum(want[i]);
    if (!eq(a, b)) return { ok: false };
    if (!anyForm && (form === 'frac' && /\//.test(want[i]) && !a.raw || form === 'dec' && /\./.test(want[i]) && a.raw)) shape = form;
    if (a.raw && !anyForm && (a.raw.d !== a.d && !(a.raw.d === 1) || (a.raw.w && a.raw.n >= a.raw.d))) reduce = true;
  }
  return shape ? { ok: false, note: shape } : reduce ? { ok: false, note: 'reduce' } : { ok: true };
}
/**
 * response の形: number=文字の配列 / choice・listen=番号 / multi=番号の配列 / order=文字の配列
 *   match=左の順に、えらんだ右の番号 / kana=文字 / kanji-write=[{total,order,reverse,shape}] / free=文字
 * 返り値: ok（true/false/null は親が見る） note は「値は合っているが、形がちがう」。'reduce' 約分がまだ・'frac' 分数で書く・'dec' 小数で書く
 */
function gradeAnswer(q, r) {
  switch (q.type) {
    case 'number': { // accept は、場面に合う別の式（3＋4＝7 に対する 4＋3＝7）。1組ずつ比べ、答えを混ぜない
      const rs = [asList(q.answer), ...(q.accept || [])].map(want => numbers(want, r, q.anyForm, askedForm(q.prompt))); return rs.find(x => x.ok) || rs.find(x => x.note) || { ok: false };
    }
    case 'choice': case 'listen': return { ok: r === q.answer };
    case 'multi': { const a = [...r].sort().join(), b = [...q.answer].sort().join(); return { ok: a === b }; }
    case 'order': return { ok: [q.items, ...(q.accept || [])].some(o => o.length === r.length && o.every((t, i) => t === r[i])) };
    case 'match': return { ok: q.pairs.every((p, i) => r[i] != null && sameChoice(q.pairs[r[i]][1], p[1])) };
    case 'kana': return { ok: [q.answer, ...(q.accept || [])].some(a => sameKana(a, r, q.strictCase)) };
    case 'kanji-write': return { ok: r.length === [...q.kanji].length && r.every(kanjiOk) };
    case 'free': return { ok: null };
  }
  throw new Error('知らない type: ' + q.type);
}
/** 正解を文で見せる時の文字（文の書き方の記号入り） */
function answerText(q) {
  switch (q.type) {
    case 'number': { const u = asList(q.unit ?? ''); return asList(q.answer).map((a, i) => (/\//.test(a) ? `{${a}}` : a) + (u[i] || '')).join(' '); }
    case 'choice': case 'listen': return choiceText(q.choices[q.answer]);
    case 'multi': return q.answer.map(i => choiceText(q.choices[i])).join('、');
    case 'order': return q.items.join(/^[\x20-\x7e]+$/.test(q.items.join('')) ? ' ' : ' → ');
    case 'match': return q.pairs.map(p => `${choiceText(p[0])} — ${choiceText(p[1])}`).join('\n');
    case 'kana': return q.answer;
    case 'kanji-write': return q.kanji;
    case 'free': return q.model;
  }
}
/** 答え直しができる回数。二択などは、まちがえたらすぐ解説へ */
function maxTries(q) {
  if (q.type === 'choice' || q.type === 'listen') return Math.min(3, Math.max(1, q.choices.length - 1));
  if (q.type === 'kanji-write' || q.type === 'free') return 1;
  return 3;
}

return { TYPES, asList, choiceText, sameChoice, choiceName, askedForm, gradeAnswer, answerText, maxTries };
})();
const mjs_ui_writer_js = (() => {
// 指で書いて、1画ずつ書き順を見るます。
const { resample, prepare, judgeStroke, driftOf, directionWord } = mjs_core_strokes_js;
const { L } = mjs_ui_app_js;
const { play } = mjs_ui_sfx_js;
/** 書いた1画を小さくして残す（16点、整数） */
const ink = p => resample(p, 16).map(q => q.map(v => Math.max(-9, Math.min(118, Math.round(v)))).join(' ')).join(' ');
const NS = 'http://www.w3.org/2000/svg';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** opts: mode 'trace'（うすいお手本あり）/ 'write'（見ないで書く）, test, onChar(i, 結果), onDone(結果の配列), say(文, 種類) */
function makeWriter(el, chars, strokes, opts) {
  let ci = 0, refs = [], cur = 0, drawing = null, busy = false, dead = false, stat, here = 0, offs = []; const results = [];
  el.innerHTML = `<div class="padwrap"><svg class="pad" viewBox="0 0 109 109" role="img" aria-label="${L('ここに ゆびで かく', 'ここに指で書く')}"><g class="gl"><path d="M54.5 3V106M3 54.5H106"/></g><g class="guide"></g><g class="done"></g><g class="demo"></g><path class="live"/></svg></div><div class="dots" aria-hidden="true"></div>`;
  const pad = el.querySelector('.pad'), G = c => pad.querySelector('.' + c), dots = el.querySelector('.dots');
  const mk = (tag, a, p) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); p?.append(e); return e; };
  const T = (opts.mode === 'write' ? 19 : 15) + L(2, 0);
  function drawGuide() {
    G('guide').innerHTML = ''; if (opts.mode === 'write' && !opts.peek) return;
    refs.forEach((r, i) => mk('path', { d: r.d, class: i === cur ? 'now' : '' }, G('guide')));
    if (refs[cur]) { const [x, y] = refs[cur].pts[0]; mk('circle', { cx: x, cy: y, r: 3.4, class: 'start' }, G('guide')); }
  }
  function drawDots() { dots.innerHTML = refs.map((_, i) => `<span class="${i < cur ? 'd' : i === cur ? 'n' : ''}">${i + 1}</span>`).join(''); }
  function load() {
    const ch = chars[ci], ds = strokes[ch]; if (!ds) throw new Error(`「${ch}」の書き順のデータがありません`);
    refs = prepare(ds); cur = 0; offs = []; stat = { total: refs.length, order: 0, reverse: 0, shape: 0, w: [] }; here = 0; G('done').innerHTML = G('demo').innerHTML = ''; G('live').setAttribute('d', ''); drawGuide(); drawDots(); opts.onChar?.(ci);
  }
  function anim(r, dur, n) {
    const p = mk('path', { d: r.d }, G('demo')), [x, y] = r.pts[0]; const t = mk('text', { x: Math.max(3, x - 7), y: Math.max(8, y - 3) }, G('demo')); t.textContent = n;
    const len = p.getTotalLength(); p.style.strokeDasharray = len; return p.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: calm() ? 1 : dur, fill: 'forwards', easing: 'ease-in-out' }).finished;
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function demo() {
    if (busy || cur >= refs.length) return; busy = true; G('demo').innerHTML = ''; G('done').innerHTML = ''; cur = 0; offs = []; stat.w.push(['d', '']); drawDots(); G('guide').innerHTML = '';
    opts.say?.(L('よく みてね。すうじの じゅんに かくよ。', '数字の順に書くよ。よく見よう。'));
    for (let i = 0; i < refs.length && !dead; i++) await anim(refs[i], 250 + refs[i].len * 7, i + 1);
    await wait(700); if (dead) return; G('demo').innerHTML = ''; busy = false; drawGuide(); opts.say?.(L('こんどは じぶんで かいてみよう。', '今度は自分で書いてみよう。'));
  }
  const pt = e => { const m = pad.getScreenCTM(); return [(e.clientX - m.e) / m.a, (e.clientY - m.f) / m.d]; };
  const line = p => 'M' + p.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L');
  pad.addEventListener('pointerdown', e => { if (busy || drawing || cur >= refs.length) return; e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch { /* 試験用の合成イベント */ } drawing = { id: e.pointerId, p: [pt(e)] }; });
  pad.addEventListener('pointermove', e => { if (drawing?.id !== e.pointerId) return; const c = e.getCoalescedEvents?.() || []; for (const v of c.length ? c : [e]) drawing.p.push(pt(v)); G('live').setAttribute('d', line(drawing.p)); });
  const end = e => { if (drawing?.id !== e.pointerId) return; const p = drawing.p; drawing = null; judge(p); };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', e => { if (drawing?.id === e.pointerId) { drawing = null; G('live').setAttribute('d', ''); } });
  for (const t of ['touchstart', 'touchmove']) pad.addEventListener(t, e => e.preventDefault(), { passive: false }); // iOS の画面スクロールを止める
  async function judge(points) {
    const live = G('live'), v = judgeStroke(points, refs, cur, T, driftOf(offs));
    if (v.kind === 'tiny') { live.setAttribute('d', ''); return; }
    if (stat.w.length < 60) stat.w.push([{ ok: 'o', reverse: 'r', order: 'j', shape: 's' }[v.kind], ink(points)]);
    if (v.kind === 'ok') {
      live.setAttribute('d', ''); offs.push(v.off); const p = mk('path', { d: refs[cur].d }, G('done')); if (!calm()) p.animate([{ strokeWidth: 9 }, { strokeWidth: 5.5 }], 180);
      play('stroke'); cur++; here = 0; drawDots(); drawGuide();
      if (cur < refs.length) { opts.say?.(L(`いいね！ つぎは ${cur + 1}かくめ。`, `いいね。次は${cur + 1}画目。`), 'ok'); return; }
      results.push(stat); busy = true; G('guide').innerHTML = '';
      if (++ci < chars.length) { opts.say?.(L('できた！ つぎの じ。', 'できた。次の字。'), 'ok'); await wait(800); if (dead) return; busy = false; load(); }
      else opts.onDone(results);
      return;
    }
    busy = true; stat[v.kind]++; here++; const n = cur + 1;
    const msg = v.kind === 'reverse' ? L(`むきが ぎゃくだよ。${n}かくめは ${kana(directionWord(refs[cur].pts))} かこう。`, `向きが逆だよ。${n}画目は${directionWord(refs[cur].pts)}書こう。`)
      : v.kind === 'order' ? L(`じゅんばんが ちがうよ。いまのは ${v.other + 1}かくめ。さきに ${n}かくめを かこう。`, `順番がちがうよ。今のは${v.other + 1}画目。先に${n}画目を書こう。`)
        : L(`かたちが ちがうみたい。${n}かくめを もういちど。`, `形がちがうみたい。${n}画目をもう一度。`);
    opts.say?.(msg, 'ng'); play('ng'); live.classList.add('bad'); await wait(450); if (dead) return; live.setAttribute('d', ''); live.classList.remove('bad');
    if (opts.mode === 'trace' || here >= 2 || (v.kind !== 'shape' && !opts.test)) { await anim(refs[cur], 250 + refs[cur].len * 9, n); await wait(500); if (dead) return; G('demo').innerHTML = ''; }
    busy = false;
  }
  load();
  return { demo, stop() { dead = true; }, char: () => chars[ci] };
}
const kana = s => s.replace(/左/g, 'ひだり').replace(/右/g, 'みぎ').replace(/上/g, 'うえ').replace(/下/g, 'した').replace('から', ' から ');

return { makeWriter };
})();
const mjs_ui_inputs_js = (() => {
// type ごとの答える所。どれも { ready(), value(), show(ok), reset() } を返す。
const { asList, choiceText, sameChoice } = mjs_core_grade_js;
const { renderText, plainText, numHtml, esc } = mjs_core_text_js;
const { L, low, app, $ } = mjs_ui_app_js;
const { ICON } = mjs_ui_art_js;
const { makeWriter } = mjs_ui_writer_js;

const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const mixed = (n, same) => { const base = Array.from({ length: n }, (_, i) => i); if (n < 2) return base; for (let k = 0; k < 20; k++) { const s = shuffle(base); if (!same(s)) return s; } return base.reverse(); };
const face = c => typeof c === 'string' ? `<span class="tx">${renderText(c, true)}</span>` : `${c.svg ? `<span class="pic${tinyText(c.svg, 90, 70) ? ' fine' : ''}">${c.svg}</span>` : ''}${c.text ? `<span class="tx">${renderText(c.text, true)}</span>` : ''}`;
/** 絵を幅 w・高さ h に入れた時、中の一番小さい字が9ドットより小さくなるか */
const tinyText = (svg, w, h = 1e4) => { const m = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(svg || ''); return !!m && /<text/.test(svg) && Math.min(16, ...[...svg.matchAll(/font-size="([\d.]+)/g)].map(x => +x[1])) * Math.min(w / m[1], h / m[2]) < 9; };
/** たてに長くて、高さ h までだと字が9pxより小さくなる図に、読める高さを付ける（class と style の続き） */
const tall = (svg, h) => { const m = /viewBox="[-\d.]+ [-\d.]+ [\d.]+ ([\d.]+)"/.exec(svg || ''); return tinyText(svg, 1e4, h) ? ` tall" style="--fh:${Math.ceil(m[1] * 9.3 / Math.min(16, ...[...svg.matchAll(/font-size="([\d.]+)/g)].map(x => +x[1])))}px` : ''; };
/** 横に長い絵（表など）と、2列の小さいます（幅94くらい）では中の字が読めない絵。1列にして大きく出す */
const wide = c => { const m = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(c.svg || ''); return !!m && (m[1] / m[2] > 1.7 || tinyText(c.svg, 94)); };

function makeInput(q, el, ctx) { return (MAKERS[q.type])(q, el, ctx); }
const MAKERS = { number, choice, listen: choice, multi, order, match, kana, 'kanji-write': kanji, free };

/** 実物のキーボードでも打てるようにする */
function keyboard(ctx, fn) { const h = e => { if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector('.modal')) return; if (fn(e.key)) e.preventDefault(); }; document.addEventListener('keydown', h); ctx.cleanup(() => document.removeEventListener('keydown', h)); }

function number(q, el, ctx) {
  const n = asList(q.answer).length, unit = asList(q.unit ?? ''), vals = Array(n).fill(''); let at = 0, lock = false;
  const fr = asList(q.answer).some(a => /\//.test(a)) || q.keys === 'frac', dot = !low() || asList(q.answer).some(a => /\./.test(a));
  const keys = ['1', '2', '3', '⌫', '4', '5', '6', '0', '7', '8', '9', dot ? '.' : ''].concat(fr ? ['/', 'と'] : []);
  const eqn = n > 1 && /[＋+−－×÷＝=]/.test(unit.join('')); // 式。1行に入れる
  el.innerHTML = `<div class="ansrow${eqn ? ' eqn' : ''}">${vals.map((_, i) => `<button type="button" class="ansbox" data-b="${i}" aria-label="${L('こたえ', '答え')}${n > 1 ? i + 1 : ''}"></button><span class="unit">${renderText(unit[i] || '')}</span>`).join('')}</div>
    <div class="keys${fr ? ' fr' : ''}">${keys.map(k => k ? `<button type="button" data-k="${k}" aria-label="${k === '⌫' ? L('けす', '消す') : k === '/' ? '分数の線' : k}">${k === '⌫' ? ICON.del : k === '/' ? '<span class="frac"><span>□</span><span>□</span></span>' : k === 'と' ? '<small>帯分数</small>□と' : k}</button>` : '<span></span>').join('')}</div>`;
  // 長い数は、四角に1行で入る所まで文字を小さくする
  const fit = () => el.querySelectorAll('.val').forEach(v => { v.style.fontSize = ''; const s = getComputedStyle(v.parentElement), room = v.parentElement.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), w = v.getBoundingClientRect().width; if (w > room && room > 0) v.style.fontSize = `${Math.floor(room / w * 98) / 100}em`; });
  const draw = () => { el.querySelectorAll('.ansbox').forEach((b, i) => { b.innerHTML = vals[i] ? `<span class="val">${numHtml(vals[i])}</span>` : ''; if (eqn) b.style.flexGrow = Math.max(2, vals[i].length); b.classList.toggle('on', !lock && i === at); }); fit(); ctx.change(); };
  const press = k => {
    if (lock) return false; let v = vals[at];
    if (k === '⌫' || k === 'Backspace') v = v.slice(0, -1);
    else if (/^\d$/.test(k)) { if (v.replace(/\D/g, '').length >= 8) return true; v = (v === '0' ? '' : v) + k; }
    else if (k === '.' && dot) { if (/[./と]/.test(v)) return true; v = (v || '0') + '.'; }
    else if (k === '/' && fr) { if (!/\d$/.test(v) || /[./]/.test(v)) return true; v += '/'; }
    else if (k === 'と' && fr) { if (!/^\d+$/.test(v)) return true; v += 'と'; }
    else if (k === 'Tab' && n > 1) at = (at + 1) % n; else if (k === 'Enter') { ctx.submit(); return true; } else return false;
    if (k !== 'Tab') vals[at] = v; draw(); return true;
  };
  el.onclick = e => { const b = e.target.closest('[data-b]'), k = e.target.closest('[data-k]'); if (lock) return; if (b) { at = +b.dataset.b; draw(); } if (k) press(k.dataset.k); };
  keyboard(ctx, press); draw(); const ro = new ResizeObserver(fit); ro.observe(el); ctx.cleanup(() => ro.disconnect());
  const okNum = v => /\d$/.test(v);
  return { ready: () => vals.every(okNum), value: () => vals, show(ok) { lock = true; draw(); el.classList.add('locked', ok ? 'is-ok' : 'is-ng'); }, reset() { vals.fill(''); at = 0; draw(); },
    next() { const i = vals.findIndex(v => !okNum(v)); if (i >= 0 && okNum(vals[at])) { at = i; draw(); return true; } return false; } };
}
function choice(q, el, ctx, many = false) {
  let picked = [], lock = false; const out = new Set(), ids = q.choices.map((_, i) => i), ord = q.shuffle === false ? ids : shuffle(ids);
  const big = q.choices.some(wide), short = !big && q.choices.every(c => c.svg || plainText(choiceText(c)).length <= 9);
  el.innerHTML = `<div class="choices${short ? ' two' : ''}${big ? ' bigpic' : ''}" role="group">${ord.map((i, k) => `<button type="button" data-i="${i}" aria-pressed="false" class="choice${q.choices[i].svg && q.choices[i].text ? ' both' : ''}"><span class="mark">${many ? '' : ['ア', 'イ', 'ウ', 'エ', 'オ', 'カ', 'キ', 'ク'][k]}</span>${face(q.choices[i])}</button>`).join('')}</div>`;
  // 短い言葉（6文字まで）や、英語・数が、2列だと折れる時は1列にする
  if (short) { const box = $(el, '.choices'), folds = t => { const h = t.offsetHeight; t.style.whiteSpace = 'nowrap'; const one = t.offsetHeight; t.style.whiteSpace = ''; return h > one * 1.3; }, fit = () => { box.classList.add('two'); if ([...box.querySelectorAll('.choice')].some(b => { const t = $(b, '.tx'), p = plainText(choiceText(q.choices[b.dataset.i])); return t && (p.length <= 6 || /[\x21-\x7e]{2}/.test(p)) && folds(t); })) box.classList.remove('two'); }; let was = 0; const ro = new ResizeObserver(() => { if (el.clientWidth !== was) { was = el.clientWidth; fit(); } }); ro.observe(el); ctx.cleanup(() => ro.disconnect()); fit(); }
  const draw = () => { el.querySelectorAll('.choice').forEach(b => { const i = +b.dataset.i; b.setAttribute('aria-pressed', picked.includes(i)); b.disabled = lock || out.has(i); }); ctx.change(); };
  const tap = i => { if (lock || out.has(i)) return; picked = many ? (picked.includes(i) ? picked.filter(x => x !== i) : [...picked, i]) : [i]; draw(); };
  el.onclick = e => { const b = e.target.closest('.choice'); if (b && !b.disabled) tap(+b.dataset.i); };
  keyboard(ctx, k => { if (k === 'Enter') { if (/BUTTON/.test(document.activeElement?.tagName)) return false; ctx.submit(); return true; } const i = Number(k) - 1; if (ord[i] == null) return false; tap(ord[i]); return true; });
  const right = i => many ? q.answer.includes(i) : i === q.answer;
  return { ready: () => picked.length > 0, value: () => many ? picked : picked[0], reset() { if (!many) picked.forEach(i => out.add(i)); picked = []; draw(); },
    show(ok, reveal = true) { lock = true; draw(); if (reveal) el.querySelectorAll('.choice').forEach(b => { const i = +b.dataset.i; if (right(i)) b.classList.add('right'); else if (picked.includes(i)) b.classList.add('wrong'); }); } };
}
function multi(q, el, ctx) { return choice(q, el, ctx, true); }
function order(q, el, ctx) {
  const ok = o => [q.items, ...(q.accept || [])].some(a => a.every((t, i) => t === q.items[o[i]])), src = mixed(q.items.length, ok); let put = [], lock = false;
  const en = q.items.every(t => /^[\x20-\x7e’]+$/.test(t));
  el.innerHTML = `<div class="slots${en ? ' line' : ''}" aria-label="${L('ならべた じゅんばん', 'ならべた順番')}"></div><div class="chips"></div><p class="small">${L('じゅんばんに おしてね。もういちど おすと もどるよ。', '順番に押そう。もう一度押すともどるよ。')}</p>`;
  const draw = () => {
    $(el, '.slots').innerHTML = q.items.map((_, i) => put[i] != null ? `<button type="button" class="chip" data-p="${i}">${en ? '' : `<em>${i + 1}</em>`}${renderText(q.items[put[i]], true)}</button>` : `<span class="slot">${en ? '' : `<em>${i + 1}</em>`}</span>`).join('');
    $(el, '.chips').innerHTML = src.map(i => `<button type="button" class="chip" data-s="${i}"${put.includes(i) || lock ? ' disabled' : ''}>${renderText(q.items[i], true)}</button>`).join(''); ctx.change();
  };
  el.onclick = e => { if (lock) return; const p = e.target.closest('[data-p]'), s = e.target.closest('[data-s]'); if (p) put.splice(+p.dataset.p, 1); else if (s && !s.disabled) put.push(+s.dataset.s); else return; draw(); };
  keyboard(ctx, k => k === 'Enter' && !/BUTTON/.test(document.activeElement?.tagName) ? (ctx.submit(), true) : false); draw();
  return { ready: () => put.length === q.items.length, value: () => put.map(i => q.items[i]), reset() { put = []; draw(); }, show(good) { lock = true; draw(); el.classList.add('locked', good ? 'is-ok' : 'is-ng'); } };
}
function match(q, el, ctx) {
  const n = q.pairs.length, rs = mixed(n, s => s.every((x, i) => x === i)), link = Array(n).fill(null); let sel = null, lock = false;
  const btn = (side, i) => `<button type="button" class="mt" data-side="${side}" data-i="${i}">${face(q.pairs[i][side === 'l' ? 0 : 1])}</button>`;
  el.innerHTML = `<div class="match"><svg class="lines" aria-hidden="true"></svg><div class="col">${q.pairs.map((_, i) => btn('l', i)).join('')}</div><div class="col">${rs.map(i => btn('r', i)).join('')}</div></div><p class="small">${L('ひだりを おして、つぎに みぎを おすと せんで つながるよ。', '左を押して、次に右を押すと線でつながるよ。')}</p>`;
  const box = $(el, '.match'), at = (s, i) => box.querySelector(`[data-side=${s}][data-i="${i}"]`);
  const lines = () => { const r = box.getBoundingClientRect(); $(el, '.lines').innerHTML = link.map((j, i) => { if (j == null) return ''; const a = at('l', i).getBoundingClientRect(), b = at('r', j).getBoundingClientRect(); return `<path class="${lock ? (sameChoice(q.pairs[j][1], q.pairs[i][1]) ? 'ok' : 'ng') : ''}" d="M${a.right - r.left} ${a.top + a.height / 2 - r.top}L${b.left - r.left} ${b.top + b.height / 2 - r.top}"/>`; }).join(''); };
  const draw = () => { box.querySelectorAll('.mt').forEach(b => { const i = +b.dataset.i, s = b.dataset.side; b.classList.toggle('on', sel?.s === s && sel.i === i); b.classList.toggle('linked', s === 'l' ? link[i] != null : link.includes(i)); b.disabled = lock; }); lines(); ctx.change(); };
  el.onclick = e => {
    const b = e.target.closest('.mt'); if (!b || lock) return; const s = b.dataset.side, i = +b.dataset.i;
    if (sel && sel.s !== s) { const l = s === 'l' ? i : sel.i, r = s === 'r' ? i : sel.i; for (let k = 0; k < n; k++) if (link[k] === r) link[k] = null; link[l] = r; sel = null; }
    else if (sel?.i === i) sel = null; else { sel = { s, i }; if (s === 'l') link[i] = null; else for (let k = 0; k < n; k++) if (link[k] === i) link[k] = null; }
    draw();
  };
  const ro = new ResizeObserver(lines); ro.observe(box); ctx.cleanup(() => ro.disconnect()); draw();
  return { ready: () => link.every(x => x != null), value: () => link, reset() { link.fill(null); sel = null; draw(); }, show() { lock = true; sel = null; draw(); } };
}
const HIRA = [...'あかさたなはまやらわ'], ROW = { あ: 'あいうえお', か: 'かきくけこ', さ: 'さしすせそ', た: 'たちつてと', な: 'なにぬねの', は: 'はひふへほ', ま: 'まみむめも', や: 'や　ゆ　よ', ら: 'らりるれろ', わ: 'わ　を　ん' };
const MOD = ['かが', 'きぎ', 'くぐ', 'けげ', 'こご', 'さざ', 'しじ', 'すず', 'せぜ', 'そぞ', 'ただ', 'ちぢ', 'つづっ', 'てで', 'とど', 'はばぱ', 'ひびぴ', 'ふぶぷ', 'へべぺ', 'ほぼぽ', 'やゃ', 'ゆゅ', 'よょ', 'あぁ', 'いぃ', 'うぅ', 'えぇ', 'おぉ'];
const toKata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60)), toHira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
function kana(q, el, ctx) {
  const all = [q.answer, ...(q.accept || [])].join(''), latin = /[A-Za-z]/.test(all), kata = /[ァ-ヶ]/.test(all), hira = /[ぁ-ゖ]/.test(all), bar = /ー/.test(all) || kata;
  let v = '', lock = false, K = kata && !hira, row = 'あ', up = false; const k = s => K ? toKata(s) : s;
  el.innerHTML = `<div class="ansrow"><span class="ansbox on wide" aria-live="polite"></span><span class="unit">${renderText(q.unit || '')}</span></div><div class="board ${latin ? 'abc' : 'kana'}"></div>`;
  const key = (c, label, cls = '') => c === '　' ? '<span></span>' : `<button type="button" data-c="${esc(c)}" class="${cls}">${label ?? esc(c)}</button>`;
  const draw = () => {
    $(el, '.ansbox').textContent = v;
    $(el, '.board').innerHTML = latin ? [...'abcdefghijklmnopqrstuvwxyz'].map(c => key(up ? c.toUpperCase() : c)).join('') + key('shift', 'A/a', 'fn') + key("'") + key(' ', '␣', 'fn') + key('⌫', ICON.del, 'fn')
      : `<div class="big">${HIRA.map(r => `<div>${[...ROW[r]].map(c => key(k(c))).join('')}</div>`).join('')}</div><div class="rows">${HIRA.map(r => `<button type="button" data-row="${r}" class="${r === row ? 'on' : ''}">${k(r)}</button>`).join('')}</div><div class="five">${[...ROW[row]].map(c => key(k(c))).join('')}</div>
        <div class="fns">${key('゛', '゛゜小', 'fn')}${bar ? key('ー') : ''}${kata && hira ? key('kata', K ? 'あ' : 'ア', 'fn') : ''}${key('⌫', ICON.del, 'fn')}</div>`;
    ctx.change();
  };
  const press = c => {
    if (c === '⌫') v = v.slice(0, -1); else if (c === 'shift') up = !up; else if (c === 'kata') K = !K;
    else if (c === '゛') { const last = v.slice(-1), h = toHira(last), m = MOD.find(m => m.includes(h)); if (last && m) { const x = m[(m.indexOf(h) + 1) % m.length]; v = v.slice(0, -1) + (last !== h ? toKata(x) : x); } }
    else if (v.length < 24) { v += c; up = false; } draw();
  };
  el.onclick = e => { if (lock) return; const r = e.target.closest('[data-row]'), c = e.target.closest('[data-c]'); if (r) { row = r.dataset.row; draw(); } else if (c) press(c.dataset.c); };
  keyboard(ctx, x => { if (lock) return false; if (x === 'Enter' && !/BUTTON/.test(document.activeElement?.tagName)) { ctx.submit(); return true; } if (x === 'Backspace') { press('⌫'); return true; } if (latin && /^[A-Za-z' ]$/.test(x)) { press(x); return true; } return false; });
  draw();
  return { ready: () => v.trim().length > 0, value: () => v, reset() { v = ''; draw(); }, show(ok) { lock = true; el.classList.add('locked', ok ? 'is-ok' : 'is-ng'); } };
}
function kanji(q, el, ctx) {
  const mode = q.mode || ((q.level || 1) === 1 && !q.test ? 'trace' : 'write'); let res = null;
  el.innerHTML = `<div class="wr"></div><div class="msg"><span></span></div>`;
  const say = (t, k = '') => { const m = $(el, '.msg'); m.className = 'msg ' + k; m.firstElementChild.textContent = t; };
  const w = makeWriter($(el, '.wr'), [...q.kanji], app.strokes, { mode, test: q.test, say, onDone(r) { res = r; ctx.change(); ctx.submit(); } });
  say(mode === 'trace' ? L('あかい まるから かきはじめよう。', '赤い丸から書き始めよう。') : L('おてほんを みないで かいてみよう。', 'お手本を見ないで書いてみよう。')); ctx.cleanup(() => w.stop());
  // ますの全部が、下のボタンの上に入る大きさにする（問題文が長い時や、低い画面）
  const wr = $(el, '.padwrap'), ask = el.closest('.q')?.querySelector('section.ask'), foot = document.querySelector('.foot'), fit = () => { const free = innerHeight - foot.offsetHeight - (wr.getBoundingClientRect().top + scrollY) - 6; wr.style.maxWidth = `${Math.max(180, Math.floor(free))}px`; };
  if (ask && foot) { const ro = new ResizeObserver(fit); ro.observe(ask); ro.observe(foot); addEventListener('resize', fit); ctx.cleanup(() => { ro.disconnect(); removeEventListener('resize', fit); }); fit(); }
  return { auto: true, demo: () => { if (!res) { ctx.assisted(mode === 'write'); w.demo(); } }, ready: () => !!res, value: () => res, show() {}, reset() {} };
}
function free(q, el, ctx) {
  el.innerHTML = `<textarea rows="5" maxlength="600" aria-label="${L('こたえ', '答え')}" placeholder="${L('ここに かいてね', 'ここに書こう')}"></textarea><p class="small cnt"></p>`; const t = $(el, 'textarea');
  t.oninput = () => { $(el, '.cnt').textContent = `${t.value.trim().length}${L('もじ', '字')}`; ctx.change(); };
  return { ready: () => t.value.trim().length >= (q.min || 2), value: () => t.value.trim(), reset() {}, show() { t.readOnly = true; } };
}

return { tinyText, tall, makeInput };
})();
const mjs_core_tune_js = (() => {
// 1日の時間に合わせて、問題の数を自動で直す（おうちの決まり 1/1）。学習した日3日ごとに、ノルマに届くまでの時間の平均を見て、10分より短ければ1段ふやし、15分より長ければ1段へらす
//   変えるのは、単元の回の終わりに足す計算・漢字（1段で1問）と、「ふくしゅう」の回（1段で2問）だけ。単元の問題・テスト・ノルマの回数・今月の%・ゴールドの節目は変わらない
//   記録だけから決まるので、どの端末でも同じ数になる。昨日までの記録を見るので、1日の途中では変わらない。適当に速く答えた回がある日は数えない。1問は TUNE_CAP 秒までしか数えない（log.js）
const { REVIEW_N, SIDE_MORE, DAY_MIN, DAY_MAX, QUOTA_FROM, goalSec } = mjs_core_time_js;
const { gradeOf } = mjs_core_dates_js;

/** TUNE_FROM より前は、回数も1回の長さもちがう版の記録なので見ない。段は -3〜+4 */
const TUNE_FROM = '2027-01-04', TUNE_DAYS = 3, TUNE_MIN = -3, TUNE_MAX = 4;
/** その日の秒。時間が長くて回数より早く達成した日（log.js の min）は、1問の上限で短く見えても、短い日には数えない */
const secs = x => Math.max(x.tsec || 0, x.goal && x.goal < x.aim ? DAY_MIN * 60 : 0);
/** その日の段 { t 今の段, avg この前の3日の平均の秒（まだなければ null）, n 次の見直しまでに集まった日数 }。学年が変わったら0からやり直す */
function tune(kid, day) {
  const g = gradeOf(kid, day), l = Object.keys(kid.days).filter(d => d >= TUNE_FROM && d < day && gradeOf(kid, d) === g).sort().map(d => ({ d, x: kid.days[d] })).filter(({ d, x }) => x.les?.length && !x.fast && (x.goal || x.tsec > goalSec(d))); // ノルマに届かなくても、長くやった日は数える
  let t = 0, avg = null; for (let i = 0; i + TUNE_DAYS <= l.length; i += TUNE_DAYS) { avg = l.slice(i, i + TUNE_DAYS).reduce((a, { x }) => a + secs(x), 0) / TUNE_DAYS; t = Math.max(TUNE_MIN, Math.min(TUNE_MAX, t + (avg < DAY_MIN * 60 ? 1 : avg > DAY_MAX * 60 ? -1 : 0))); }
  return { t, avg, n: l.length % TUNE_DAYS };
}
/** 「ふくしゅう」1回の問題の数 */
function reviewN(kid, day) { const ym = day.slice(0, 7), n = REVIEW_N(gradeOf(kid, day), ym); return ym < QUOTA_FROM ? n : Math.max(5, Math.min(20, n + 2 * tune(kid, day).t)); }
/** 単元の回の終わりに足す、計算か漢字の問題の数 */
function sideN(kid, day) { const ym = day.slice(0, 7); return ym < QUOTA_FROM ? 0 : Math.max(0, SIDE_MORE(gradeOf(kid, day), ym) + tune(kid, day).t); }

return { TUNE_FROM, tune, reviewN, sideN, TUNE_DAYS };
})();
const mjs_core_path_js = (() => {
// 短いレッスンの道すじ：単元を「まなぶ・れんしゅう・ちょうせん・まとめテスト」に分け、今月の分、次の1回、1日の目標を決める。
//   進みは全部、記録（log.js）を当てはめた kid から計算する。端末ごとの控えは使わないので、どの端末でも同じになる
const { SEC, REAL_FROM, REAL_TO, REAL_GOAL, QUOTA_FROM, PACE } = mjs_core_time_js;
const { reviewN, sideN } = mjs_core_tune_js;
const { dayKey, addDays, gradeOf, daysBetween, monthPos, schoolYear } = mjs_core_dates_js;
const { dueKeys, peekUnit, allVers, testDay, testGate, fixing, fixDue } = mjs_core_progress_js;
const { subjectsFor, usable } = mjs_core_content_js;
const { currentUnit, targetAbs, isKanjiUnit, WEIGHT } = mjs_core_plan_js;
const { shape: yearShape, lessonSec, share, isNew, isTry, seasonFrom, TRY_MONTHS, NEW_FROM, YEAR_FROM, NEW_TO, planTo, dayGoal } = mjs_core_year_js;
const { isRest, workdays } = mjs_core_workday_js;

/** 1日の目標 [ふつうの回数, 時間をこえたら届く回数]。時間は記録に残った秒の合計（前の形は10分、新しい形は time.js）。
 *  新しい形では、月ごとに決まった回数。1日の途中では変えない（始めの1回の時の目標 aim を使う） */
function goalFor(grade, day = '', content = null, kid = null) {
  const m = isNew(day) && content?.months[grade]?.[day.slice(0, 7)]; if (!m) return grade <= 2 ? [2, 2] : [3, 2]; const n = kid?.days[day]?.aim || (day >= QUOTA_FROM ? quotaToday(kid, content, grade, day) : 0) || Math.max(m.goal, day >= REAL_FROM && day <= REAL_TO && REAL_GOAL[grade] || 0);
  return [n, Math.max(1, n - 1)];
}
/** その日のノルマ（始めの1回の前に決める）：残りの回数を、今日からの平日で割る。1回は、テストの受け直しのために先に見ておく。先に進んでいても、ふつうの日の少ない方より減らさず、休みが続いても、ふつうの日の多い方より1回多いところまで */
function quotaToday(kid, content, grade, day) {
  const base = dayGoal(grade, day); if (!kid || isRest(day)) return base;
  const ym = day.slice(0, 7), all = workdays(ym); let rem = 0; for (let d = day; d.startsWith(ym); d = addDays(d, 1)) if (!isRest(d)) rem++;
  const left = monthMap(kid, content, day).left, n = content.months[grade][ym]; return Math.min(Math.ceil((n.n + n.rev) / all) + 1, Math.max(Math.floor((n.n + n.rev) / all), Math.ceil((left + (rem > 1 && left ? 1 : 0)) / rem)));
}
function goalState(kid, day, grade, content) {
  const d = kid.days[day], n = d?.les?.length || 0, [max] = goalFor(grade, day, content, kid);
  return { n, max, reached: !!(d?.goal || d?.done), over: d?.goal ? n - d.goal : 0, left: Math.max(0, max - n) }; // goal が無くて done の日は、前の形で最後までやった日
}

/* ---- 単元を1回ずつに分ける（year.js） ---- */
/** 種類ごとの、1回ずつの問題の数。新しい形の日なら、へらした形 */
const shape = (u, day) => yearShape(u, day);
const STAGES = ['learn', 'drill', 'challenge'];
/** 終わった回数。レッスンの記録と、レッスンの外（前の形の学習・自由な練習）で初めて解いた問題の数から */
function tally(unit, { les = {}, extra = 0 }, day, tested) {
  const s = shape(unit, day), out = { test: s.test.length && tested ? 1 : 0 }; let x = extra, go = true;
  for (const k of STAGES) { let d = Math.min(s[k].length, les[k] || 0); while (go && d < s[k].length && x >= s[k][d]) x -= s[k][d++]; if (d < s[k].length) go = false; out[k] = d; }
  out.n = out.learn + out.drill + out.challenge + out.test; return out;
}
const unitDone = (kid, unit, day) => { const u = peekUnit(kid, unit); return tally(unit, u, day, testDay(unit, u)); };
/** ゴールドの節目に数える回数。問題が新しくなった単元は、種類ごとに、いちばん多くやった版の分だけ（前の分はへらさず、やり直しは前をこえた分だけふえる。まとめテストも1回だけ） */
const paidDone = (kid, unit, day) => { const l = allVers(kid, unit.unitId).map(u => tally(unit, u, day, testDay(unit, u))), top = k => Math.max(0, ...l.map(d => d[k])); return [...STAGES, 'test'].reduce((t, k) => t + top(k), 0); };
/** その月に初めてやる前の、終わった回数 */
const doneBefore = (unit, u, day) => tally(unit, u.was, day, testDay(unit, u) < u.ym && testDay(unit, u)).n;
/** 今できる種類。基本（まなぶ）が終わると「れんしゅう」と「ちょうせん」が開く */
function openKinds(kid, unit, today) {
  const s = shape(unit, today), d = unitDone(kid, unit, today), more = k => d[k] < s[k].length, base = !more('learn');
  return { learn: !base, drill: base && more('drill'), challenge: base && more('challenge'), test: base && !more('drill') && more('test') && testGate(kid, unit, today) };
}
/** 自動で進む種類。直しを待っている単元のテストは、マップから自分でえらんだ時だけ */
const autoKind = (kid, unit, today) => { const o = openKinds(kid, unit, today); if (fixing(kid, unit)) o.test = false; return o.learn ? 'learn' : o.challenge && peekUnit(kid, unit).level >= 3 ? 'challenge' : ['drill', 'challenge', 'test'].find(k => o[k]); };

/* ---- 今月のマップ ---- */
/** 新しい形：その教科の、ym の月の単元と、その月の分 [start, end)。月に単元がない教科は、その月はお休み。回数は、見る日でなく ym のシーズンの形で数える */
function newRows(kid, content, subject, ym, today) {
  const g = gradeOf(kid, ym + '-15'), absIn = u => (isTry(ym) && u.grade <= g ? u.thinTry : u.thin)?.abs || [], list = content.units.filter(u => u.ready && u.subject === subject).map(u => content.unit(u.unitId)), on = a => list.filter(u => absIn(u).includes(a)), pin = kid.settings.now[subject];
  let at = targetAbs(kid, subject, ym + '-15'); if (!on(at).length) at = (g - 1) * 12 + monthPos(+ym.slice(5)); // 先取りの先に単元がない時は、学校の月
  const first = pin && !kid.settings.ahead[subject] && daysBetween(pin.d, today) < 45 ? pin.unitId : null, now = today.slice(0, 7);
  return on(at).sort((a, b) => (b.unitId === first) - (a.unitId === first)).map(unit => {
    const s = shape(unit, ym), [start, end] = share(s, absIn(unit), at, (isTry(ym) && unit.grade <= g ? unit.thinTry : unit.thin)?.cuts), u = peekUnit(kid, unit), done = unitDone(kid, unit, ym), before = u.ym === now && u.was ? doneBefore(unit, u, ym) : done.n, total = Math.max(0, end - before), left = Math.max(0, end - done.n);
    return { unit, shape: s, done, paid: paidDone(kid, unit, ym), start, end, total, left, n: total - Math.min(total, left) };
  });
}
/** ym の月の分の進み（ゴールドの節目に使う）：{ n 終わった回数, total 全部, rows } */
function monthPart(kid, content, ym, today) {
  const rows = subjectsFor(gradeOf(kid, ym + '-15')).flatMap(s => newRows(kid, content, s, ym, today));
  const rev = reviewPart(kid, content, ym, today);
  return { rows, rev, total: rev.total + rows.reduce((t, r) => t + r.end - r.start, 0), n: rev.n + rows.reduce((t, r) => t + Math.min(r.end - r.start, Math.max(0, r.paid - r.start)), 0) };
}
/** シーズンの始めから ym までの、月ごとの「ふくしゅう」の回数 { total 決まった回数, n 終わった回数 }。その月にやった分を先に数え、あまりは前の月の足りない所へ（古い月から）。次の月の分にはしない */
function reviewParts(kid, content, ym) {
  const out = []; for (let m = seasonFrom(ym); m <= ym; m = addDays(m + '-28', 7).slice(0, 7)) {
    const total = content.months[gradeOf(kid, m + '-15')]?.[m]?.rev || 0, done = kid.rv?.[m] || 0, x = { ym: m, total, n: Math.min(total, done) }; let more = done - x.n;
    for (const y of out) { const k = Math.min(more, y.total - y.n); y.n += k; more -= k; } x.more = more; out.push(x);
  }
  return out;
}
const reviewPart = (kid, content, ym, today) => reviewParts(kid, content, isTry(ym) && !isTry(today) ? TRY_MONTHS.at(-1) : today.slice(0, 7)).find(x => x.ym === ym) || { ym, total: 0, n: 0 };
/** この学年の、シーズンの始めから先月までの、まだ終わっていない単元（今月の単元に入っているものは除く）。後から終えても、ゴールドは出ない */
function restRows(kid, content, today, now) {
  if (!isNew(today)) return []; const ym = today.slice(0, 7), school = `${schoolYear(today)}-04`, from = seasonFrom(ym) > school ? seasonFrom(ym) : school, out = new Map(), has = new Set(now.flatMap(s => s.rows).map(r => r.unit.unitId));
  for (let m = from; m < ym; m = addDays(m + '-28', 7).slice(0, 7)) for (const s of subjectsFor(gradeOf(kid, today))) for (const r of newRows(kid, content, s, m, today)) if (r.left && !has.has(r.unit.unitId)) out.set(r.unit.unitId, r);
  return [...out.values()];
}
/** その教科の、今月の単元と回数。何か月かにまたがる単元は、月の数で分ける。前の月の残りは今月に足す */
function monthRows(kid, content, subject, today) {
  if (isNew(today) && content.units.some(u => u.ready && u.grade === gradeOf(kid, today))) return newRows(kid, content, subject, today.slice(0, 7), today); // その学年の問題がまだない時は、前の形で、前の学年の残りを出す
  const list = content.units.filter(u => u.ready && u.subject === subject); if (!list.length) return [];
  const t = targetAbs(kid, subject, today), at = list.flatMap(u => u.abs).reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) || (Math.abs(b - t) === Math.abs(a - t) && b > a) ? b : a); // 今の月に単元がなければ、いちばん近い月
  const pin = kid.settings.now[subject], first = pin && !kid.settings.ahead[subject] && daysBetween(pin.d, today) < 45 ? pin.unitId : null, ym = today.slice(0, 7);
  return list.filter(u => u.abs.includes(at)).sort((a, b) => (b.unitId === first) - (a.unitId === first)).map(({ unitId }) => {
    const unit = content.unit(unitId), s = shape(unit, today), u = peekUnit(kid, unit), done = unitDone(kid, unit, today), ms = [...new Set(unit.abs)].sort((a, b) => a - b), i = ms.indexOf(at);
    const end = i === ms.length - 1 ? s.total : Math.round(s.total * (i + 1) / ms.length), before = u.ym === ym && u.was ? doneBefore(unit, u, today) : done.n;
    return { unit, shape: s, done, end, total: Math.max(0, end - before), left: Math.max(0, end - done.n) };
  }).map(r => ({ ...r, n: r.total - Math.min(r.total, r.left) }));
}
const sum = (l, k) => l.reduce((t, x) => t + x[k], 0);
/** 今月のマップ：left あと何回・n 今月やった回数・total 今月の回数 */
function monthMap(kid, content, today = dayKey()) {
  content = live(kid, content, today);
  const subs = subjectsFor(gradeOf(kid, today)).map(s => ({ s, rows: monthRows(kid, content, s, today) })).filter(x => x.rows.length).map(x => ({ ...x, left: sum(x.rows, 'left'), n: sum(x.rows, 'n'), total: sum(x.rows, 'total') }));
  const ps = isNew(today) ? reviewParts(kid, content, today.slice(0, 7)) : [], r = ps.at(-1) || { total: 0, n: 0 }, rev = { total: r.total, n: r.n, left: r.total - r.n };
  return { month: Number(today.slice(5, 7)), subs, rev, rest: restRows(kid, content, today, subs), restRev: ps.slice(0, -1).reduce((t, x) => t + x.total - x.n, 0), left: sum(subs, 'left') + rev.left, n: sum(subs, 'n') + rev.n, total: sum(subs, 'total') + rev.total };
}
/** 今月の分が何%終わったか。端数は切り捨てるので、全部終わるまで100にならない。前の月の残り・次の月の分・ハイレベルは入れない */
const monthPct = map => map.left || map.n < map.total ? Math.min(99, Math.floor(map.n * 100 / map.total)) : 100;
/** マップの1単元に並べる丸。終わったものを先に、残りは順番どおり。open は今えらべるもの */
function nodes(kid, row, today = dayKey()) {
  const open = openKinds(kid, row.unit, today), kinds = [...STAGES, 'test'], out = kinds.flatMap(k => Array.from({ length: row.done[k] }, () => ({ k, st: 'done' })));
  const rest = kinds.flatMap(k => Array.from({ length: row.shape[k].length - row.done[k] }, (_, i) => ({ k, st: !i && open[k] ? 'open' : 'lock' })));
  return [...out, ...rest].slice(0, Math.max(row.end, out.length));
}
/** その教科で次にやる単元と種類。漢字の単元は回数が多いので、ほかの単元と並べて進める */
function pickRow(kid, sub, today) {
  const can = sub.rows.filter(r => r.left > 0).map(r => ({ ...r, kind: autoKind(kid, r.unit, today) })).filter(r => r.kind), kan = can.find(r => isKanjiUnit(r.unit)), rest = can.find(r => !isKanjiUnit(r.unit));
  if (!kan || !rest) return kan || rest || null;
  const others = sub.rows.filter(r => !isKanjiUnit(r.unit)); return kan.n / kan.total < sum(others, 'n') / Math.max(1, sum(others, 'total')) ? kan : rest;
}
/** 「今の単元」。今月のマップで次にやるもの。なければ前からの決まりで選ぶ */
function activeUnit(kid, content, subject, today) {
  content = live(kid, content, today);
  return pickRow(kid, { rows: monthRows(kid, content, subject, today) }, today)?.unit || currentUnit(kid, content, subject, today);
}

/* ---- 次の1回 ---- */
/** 今日が日の直し。テストの直し（単元が終わるのを待っているもの）を先に */
function dueList(kid, content, today) { const f = fixDue(kid, content, today).map(x => x.key); return { n: f.length, keys: [...new Set([...f, ...dueKeys(kid, today).filter(k => content.question(k))])] }; }
/** 最近やった順の教科。前の形の記録の日は、その日にやった教科を1回ずつと数える */
function recent(kid, today) { const out = []; for (let i = 20; i >= 0; i--) { const d = kid.days[addDays(today, -i)]; if (d) out.push(...(d.les?.length ? d.les : Object.keys(d.sub).map(s => ({ s })))); } return out; }
/** 教科ごとの次の単元を、間があいた教科から順に */
const choose = (kid, subs, today, seq) => subs.map((x, i) => { const at = seq.findLastIndex(l => l.s === x.s); return { s: x.s, i, row: pickRow(kid, x, today), w: Math.min(12, at < 0 ? 12 : seq.length - at) * WEIGHT[x.s] }; }).filter(x => x.row).sort((a, b) => b.w - a.w || a.i - b.i);
/**
 * 解き直し：1日の分（目標の回数）が終わるたびに、まちがえたままの問題を出す。全部直るまで、次の日の分へは進まない（おうちの決まり 12/28）
 *   その日の直しは「直せた」だけ。覚えたかは、前と同じで次の日からの復習で見る（progress.js の record）。応用（level 3）は、ハイレベルの答えを見せないため入れない
 */
function redoKeys(kid, content, today) {
  content = live(kid, content, today); const d = kid.days[today]; if (!isNew(today) || !d?.goal || d.les.slice(d.goal).filter(l => l.k !== 'bonus' && l.k !== 'high').length % (d.aim || 1)) return [];
  return Object.entries(kid.q).filter(([k, r]) => { if (!r.bad || !(r.last === today || r.due <= today)) return false; const q = content.question(k); return q && q.type !== 'free' && (q.level || 1) < 3; }).map(([k]) => k);
}
/** 今月より後の、このシーズンの月 */
function monthsAfter(ym) { const out = [], end = ym < YEAR_FROM ? TRY_MONTHS.at(-1) : NEW_TO; for (let m = nextMonth(ym); m <= end; m = nextMonth(m)) out.push(m); return out; }
const nextMonth = ym => addDays(ym + '-28', 7).slice(0, 7);
/** 今月の分の後に進む、次の月のレッスン。先へ進めるのは次の月まで（おうちの決まり 12/29。毎月、新しい単元が残るように）。3月と、お試しの最後の月は、次がないので復習とハイレベルだけ。節目とゴールドは、その月になってから数える（high.js の newSteps は今月までしか見ない） */
function aheadLesson(kid, content, now, seq) {
  const today = dayKey(now); content = live(kid, content, today); for (const m of monthsAfter(today.slice(0, 7)).slice(0, 1)) { const [x] = choose(kid, subjectsFor(gradeOf(kid, today)).map(s => ({ s, rows: newRows(kid, content, s, m, today) })), today, seq); if (x) return lessonFor(kid, content, x.row.unit, x.row.kind, now); } return null;
}
/** 次の月の分が、まだ残っているか（画面の文に使う） */
const canAhead = (kid, content, now = new Date()) => !!aheadLesson(kid, content, now, []);
/** 何日分、先へ進んでいるか。シーズンの始めからの回数を、学習する日に1日のノルマずつ分けて、今日より後の何日分まで終わったかを数える（2027年1月から。月の分に入る「ふくしゅう」も数える。12月は4日に同じ数ずつ）。上限をつける前に、次の月より先までやった分も、やった分として数える */
const aheadDays = (kid, content, today) => aheadTo(kid, content, today).n;
/** 何日分か n と、どの日の分まで終わったか day（先へ進んでいなければ ''）。more・next は、あと何回で、次のどの日の分が終わるか（今日の分がまだの時と、もう進める分が足りない時は 0・''） */
function aheadTo(kid, content, today) {
  if (!isNew(today)) return { n: 0, day: '', more: 0, next: '' }; const ym = today.slice(0, 7), ms = [], g = gradeOf(kid, today); content = live(kid, content, today); for (let m = content.all && ym < YEAR_FROM ? nextMonth(NEW_FROM) /* 使わない単元がある時は、12月の残りを数えない */ : seasonFrom(ym); m <= ym; m = nextMonth(m)) ms.push(m); ms.push(...monthsAfter(ym));
  const parts = ms.map(m => { const rows = subjectsFor(g).flatMap(s => newRows(kid, content, s, m, today)); const q = m >= QUOTA_FROM ? gradeOf(kid, m + '-15') : 0 /* ノルマで数える月の学年 */, rev = q ? content.months[gradeOf(kid, m + '-15')]?.[m]?.rev || 0 : 0; return { m, q, can: (q && m <= ym ? rev - reviewPart(kid, content, m, today).n : 0) + rows.reduce((t, r) => t + Math.max(0, r.end - Math.max(r.start, r.done.n)), 0), n: rev + rows.reduce((t, r) => t + r.end - r.start, 0), done: (q && m <= ym ? reviewPart(kid, content, m, today).n : 0) + rows.reduce((t, r) => t + Math.min(r.end - r.start, Math.max(0, r.done.n - r.start)), 0) }; }), done = sum(parts, 'done'); let need = 0, out = 0, day = '', now = 0, more = 0, next = '';
  for (const { m, n, q } of parts) { const days = []; for (let d = m === NEW_FROM ? m + '-28' : m + '-01'; d.startsWith(m); d = addDays(d, 1)) if (m === NEW_FROM || !isRest(d)) days.push(d); if (n) days.forEach((d, i) => { const to = need + (q ? Math.min(n, planTo(q, m, i + 1)) : n * (i + 1) / days.length); if (d <= today) now = to; else if (to <= done + 1e-9) { out++; day = d; } else if (!next) { next = d; more = Math.ceil(to - done - 1e-9); } }); need += n; }
  if (now > done + 1e-9 || more > sum(parts, 'can')) { more = 0; next = ''; }
  return { n: out, day, more, next };
}
/** 2027年1月からは、4日分の「ふくしゅう」を月末に残して、単元を先に終える。テストの受け直しは次の日から、まちがい直しもその後なので、最後の平日に単元が残ると、4つ目の節目に間に合わない。返す数は、単元より遅らせる割合 */
const keepRev = (kid, map, today) => { const ym = today.slice(0, 7); return ym < QUOTA_FROM ? 0 : Math.min(map.rev.total, 4 * dayGoal(gradeOf(kid, today), ym + '-01')) / map.rev.total; };
/** 次のレッスン。何もなければ null */
function nextLesson(kid, content, now = new Date()) {
  const today = dayKey(now); content = live(kid, content, today); const map = monthMap(kid, content, today), seq = recent(kid, today), last = seq.at(-1)?.s;
  const redo = redoKeys(kid, content, today).slice(0, 5); if (redo.length) return wrap(kid, content, today, { k: 'bonus', b: 'weak' }, [{ kind: 'weak', b: 'redo', keys: redo, count: redo.length }]);
  const can = choose(kid, map.subs, today, seq);
  if (map.rev.left) { const n = sum(map.subs, 'n'), all = sum(map.subs, 'total'); if (!can.length || map.rev.n / map.rev.total < n / Math.max(1, all) - keepRev(kid, map, today)) { const r = reviewLesson(kid, content, now); if (r) return r; } } // 単元と同じ速さで進める
  if (isNew(today) && !can.length) { // 新しい形：今月分の後は、まちがえたままの問題（受け直しを待っているテストの単元の直しを先に）→ 前の月の残り → 次の月の分 → まだ解いていない問題と復習。直しが残るとテストも4つ目の節目も進まないので、必ず出す
    const stop = new Set([...map.subs.flatMap(s => s.rows), ...map.rest].filter(r => r.left > 0).map(r => r.unit.unitId)), at = k => stop.has(content.question(k).unitId), now0 = new Set(map.subs.flatMap(s => s.rows).map(r => r.unit.unitId)), due = dueList(kid, content, today), bad = due.keys.filter((k, i) => i < due.n || kid.q[k].bad || (kid.q[k].box === 0 && at(k))).sort((a, b) => at(b) - at(a)).slice(0, 5);
    const r = map.rest.map(r => ({ r, kind: autoKind(kid, r.unit, today) })).find(x => x.kind); if (r && !bad.some(k => now0.has(content.question(k).unitId))) return lessonFor(kid, content, r.r.unit, r.kind, now);
    if (bad.length) return wrap(kid, content, today, { k: 'bonus', b: 'weak' }, [{ kind: 'weak', keys: bad, count: bad.length }]);
    const next = aheadLesson(kid, content, now, seq); if (next) return next; // 次の月の分へ進む（次の月まで）
    const left = reviewLesson(kid, content, now, true); if (left) return left; // 次の月の分まで全部終えた後：まだ解いていない問題から
  }
  if (!isNew(today) && !can.length) { const d = dueList(kid, content, today); if (d.n) return wrap(kid, content, today, { k: 'bonus', b: 'weak' }, [{ kind: 'weak', keys: d.keys.slice(0, 5), count: Math.min(5, d.keys.length) }]); }
  // 残りが1教科だけの時は、同じ教科が続かないように、間にほかの教科の練習をはさむ
  if (!isNew(today) && can.length === 1 && can[0].s === last && map.subs.length > 1) { const b = bonus(kid, content, now, seq, last); if (b) return b; }
  return can.length ? lessonFor(kid, content, can[0].row.unit, can[0].row.kind, now) : bonus(kid, content, now, seq);
}
/** テストの直しで2回まちがえた問題は、説明を読み、同じ単元の基本の問題を1問やってから出す */
function helped(kid, content, today, steps) {
  const hard = new Set(fixDue(kid, content, today).filter(x => x.n >= 2).map(x => x.key)), i = steps.findIndex(s => (s.kind === 'review' || s.kind === 'weak') && s.keys.some(k => hard.has(k))); if (i < 0) return steps;
  const s = steps[i], key = s.keys.find(k => hard.has(k)), unit = content.unit(content.question(key).unitId), easy = unit.practice.filter(q => !q.generator && q.type !== 'free' && (q.level || 1) === 1 && kid.q[q.key]?.last !== today && !s.keys.includes(q.key)).sort((a, b) => older(kid, a, b))[0];
  const keys = [...(easy ? [easy.key] : []), key, ...s.keys.filter(k => k !== key)], read = unit.lesson.length && !steps.some(x => x.kind === 'lesson') ? [{ kind: 'lesson', unitId: unit.unitId, count: 1 }] : [];
  return [...steps.slice(0, i), ...read, { ...s, keys, count: keys.length }, ...steps.slice(i + 1)];
}
/** これから出す問題を選ぶ時の content（過ぎた月の、もう使わない単元を外す） */
const live = (kid, content, today) => usable(content, gradeOf(kid, today), today);
const wrap = (kid, content, today, les, steps) => ({ date: today, i: 0, les: { ...les, goal: goalFor(gradeOf(kid, today), today, content, kid) }, steps: helped(kid, content, today, steps).filter(s => s.count > 0).map(s => ({ ...s, done: 0, asked: [], res: [] })) });
function lessonFor(kid, content, unit, kind, now = new Date()) {
  const today = dayKey(now); content = live(kid, content, today); const s = shape(unit, today), i = Math.min(unitDone(kid, unit, today)[kind], s[kind].length - 1), les = { k: kind, u: unit.unitId, s: unit.subject }, steps = [];
  if (kind === 'test') return wrap(kid, content, today, les, [{ kind: 'test', unitId: unit.unitId, count: unit.tests.length }]);
  const { n: fix, keys: due } = dueList(kid, content, today), many = due.length > 5 || fix > 1, read = kind === 'learn' && i === 0 && unit.lesson.length;
  const rev = due.slice(0, kind === 'drill' || (many && !read) ? 2 : 1); if (rev.length) steps.push({ kind: 'review', keys: rev, count: rev.length });
  if (read) steps.push({ kind: 'lesson', unitId: unit.unitId, count: 1 });
  steps.push({ kind: 'unit', unitId: unit.unitId, count: s[kind][i], want: kind });
  const plus = read ? 0 : sideN(kid, today);
  if (plus || (kind === 'drill' && !isKanjiUnit(unit))) {
    const n = plus + (kind !== 'drill' || isKanjiUnit(unit) ? 0 : rev.length > 1 ? 1 : 2), calc = () => calcStep(kid, content, today, n), kan = () => kanjiStep(kid, content, today, n), first = unit.subject === 'sansu' || isKanjiUnit(unit) ? calc : unit.subject === 'kokugo' ? kan : recent(kid, today).length % 2 ? calc : kan;
    const x = first() || (first === calc ? kan : calc)(); if (x) steps.push(x);
  }
  return wrap(kid, content, today, les, steps);
}
/** 今月の単元まで（それより前の月をふくむ） */
function learnt(kid, content, today) {
  content = live(kid, content, today); const g = gradeOf(kid, today), ids = new Set();
  for (const s of subjectsFor(g)) { const now = monthRows(kid, content, s, today).map(r => r.unit), t = targetAbs(kid, s, today); now.forEach(u => ids.add(u.unitId)); for (const u of content.units) if (u.ready && u.subject === s && u.grade <= g && Math.min(...u.abs) <= t) ids.add(u.unitId); }
  return content.units.filter(u => ids.has(u.unitId)).map(u => content.unit(u.unitId));
}
/** 王との計算の勝負。時計の読み方は入れない */
const raceStep = (kid, content, today = dayKey()) => calcStep(kid, content, today, 5, q => q.generator.name !== 'clock');
/** その場で作る計算の式だけは、もう使わない単元の分も出す（式だけで文がなく、外すと、まだ習っていない計算ばかりになるため） */
function calcStep(kid, content, today, n, ok = () => true) {
  const all = content.all || content, ver = content.long ? 2 : 0; content = { ...all, all, units: all.units.filter(u => !ver || u.version >= ver) };
  const gens = learnt(kid, content, today).flatMap(u => u.practice.filter(q => q.generator && ok(q))); if (!gens.length) return null;
  const used = new Set(Object.keys(kid.q).filter(k => k.includes('#') && kid.q[k].last === today).map(k => content.question(k)?.prompt)), day = daysBetween('2026-01-01', today), made = kid.days[today]?.calc || 0, keys = [];
  for (let i = 0, seed = 1e6 + day * 500 + made * 3; keys.length < n && i < n * 20; i++, seed++) { const key = `${gens[(day + made + i) % gens.length].id}#${seed}`, p = content.question(key).prompt; if (kid.q[key] || used.has(p)) continue; used.add(p); keys.push(key); }
  return keys.length ? { kind: 'calc', keys, count: keys.length } : null;
}
const older = (kid, a, b) => { const x = kid.q[a.key]?.last || '', y = kid.q[b.key]?.last || ''; return x < y ? -1 : x > y ? 1 : 0; };
function kanjiStep(kid, content, today, n) {
  const l = learnt(kid, content, today).flatMap(u => u.practice.filter(q => !q.generator && (q.type === 'kanji-write' || isKanjiUnit(u)))).filter(q => !kid.q[q.key]?.due && kid.q[q.key]?.last !== today).sort((a, b) => older(kid, a, b)).slice(0, n);
  return l.length ? { kind: 'kanji', keys: l.map(q => q.key), count: l.length } : null;
}
/** 苦手の復習：今日が日の直し → 正解の割合が低い問題。まだの問題はマップの分に残し、今日やった問題は出さない */
function weakStep(kid, content, today, n, again) {
  const { n: fix, keys: due } = dueList(kid, content, today), rate = q => { const r = kid.q[q.key]; return r ? r.ok / r.n : 1; }, unit = q => { const u = peekUnit(kid, content.unit(q.unitId)); return u.n ? u.ok / u.n : 1; };
  const l = learnt(kid, content, today).filter(u => peekUnit(kid, u).n).flatMap(u => u.practice).filter(q => !q.generator && kid.q[q.key] && !kid.q[q.key].due && (again || kid.q[q.key].last !== today)).sort((a, b) => rate(a) - rate(b) || unit(a) - unit(b) || older(kid, a, b));
  const keys = [...due, ...l.map(q => q.key)].slice(0, n); return keys.length >= (again || fix ? 1 : 3) ? { kind: 'weak', keys, count: keys.length } : null;
}
/** 前の単元で、まだ解いていない問題（月の分をへらした時に外れたものなど）。今月と、残っている単元のものは入れない。long では、今月の単元も終わっていれば入れ、5問に足りない単元も合わせて、残りを全部出す。not は、もう選んだ問題 */
function moreStep(kid, content, today, n, long = false, not = new Set()) {
  const all = long || today >= QUOTA_FROM /* 2027年1月からは、終わった単元に1〜4問だけ残った問題も、ふくしゅうで出し切る */, map = monthMap(kid, content, today), no = new Set([...map.subs.flatMap(s => s.rows), ...map.rest].filter(r => !all || r.left > 0).map(r => r.unit.unitId));
  const list = learnt(kid, content, today).filter(u => !no.has(u.unitId)).map(u => ({ u, l: u.practice.filter(q => !q.generator && q.type !== 'free' && (q.level || 1) <= 2 && !kid.q[q.key] && !not.has(q.key)) })).filter(x => x.l.length >= (all ? 1 : Math.min(5, n))).sort((a, b) => Math.max(...b.u.abs) - Math.max(...a.u.abs) || (a.u.order ?? 0) - (b.u.order ?? 0));
  const x = list[(kid.rv?.[today.slice(0, 7)] || 0) % Math.max(1, Math.min(4, list.length))]; if (!x) return null;
  const keys = x.l.slice(0, n).map(q => q.key); if (long || keys.length < n) for (const y of list) if (y !== x) keys.push(...y.l.slice(0, n - keys.length).map(q => q.key)); return { s: x.u.subject, step: { kind: 'weak', b: 'more', keys, count: keys.length } };
}
/** 今月の単元の、今日直せる、まちがえたままの問題（high.js の partStage の fix と同じ数え方） */
function badDue(kid, content, map, today) { const ids = new Set(map.subs.flatMap(s => s.rows).map(r => r.unit.unitId)); return Object.entries(kid.q).filter(([k, r]) => r.bad && r.due <= today && ids.has(content.question(k)?.unitId)).map(([k]) => k); }
/** テストの受け直しを待っている単元の、今日直せる問題（progress.js の testGate が待っているもの） */
function waitDue(kid, content, map, today) { const ids = new Set([...map.subs.flatMap(s => s.rows), ...map.rest].filter(r => r.left > 0 && peekUnit(kid, r.unit).tests.length).map(r => r.unit.unitId)); return dueKeys(kid, today).filter(k => kid.q[k].box === 0 && ids.has(content.question(k)?.unitId)); }
/** 月の分に入る「ふくしゅう」の1回：まちがい直しと苦手・前の単元・計算・漢字を順に。long はシーズンの分を全部終えた後で、2種類を続けて出す。long には、質の検査がすんだ単元（version 2 から）だけを使う（まちがい直しは別） */
function reviewLesson(kid, content, now = new Date(), long = false) {
  const today = dayKey(now); content = live(kid, content, today); if (long) content = { ...content, long, units: content.units.filter(u => u.version > 1) };
  const n = kid.rv?.[today.slice(0, 7)] || 0, low = gradeOf(kid, today) <= 2, N = long ? 5 : reviewN(kid, today), pack = (b, s, step) => step && wrap(kid, content, today, { k: 'review', b, s }, [step]);
  const make = [() => pack('weak', undefined, weakStep(kid, content, today, N)), () => { const m = moreStep(kid, content, today, N); return m && pack('more', m.s, m.step); }, () => pack('calc', 'sansu', calcStep(kid, content, today, Math.max(N, low ? 6 : 7))), () => pack('kanji', 'kokugo', kanjiStep(kid, content, today, N))];
  if (long) {
    const got = [], used = new Set(), more = () => { const m = moreStep(kid, content, today, 5, true, used); return m && pack('more', m.s, m.step); }, due = dueList(kid, content, today); // まちがい直し → まだ解いていない問題 → たまった直し（3問から）か、もう1つ解いていない単元 → 解き終わったら、苦手・計算・漢字
    for (const f of [...(due.n ? [make[0]] : []), more, ...(!due.n && due.keys.length > 2 ? [make[0]] : []), more, ...make.map((_, i) => make[(n + i) % make.length])]) { if (got.length > 1) break; const p = f(), s = p?.steps.at(-1); if (!s || s.keys.some(k => used.has(k))) continue; s.keys.forEach(k => used.add(k)); got.push(p); }
    if (got.length && sum(got.flatMap(p => p.steps).map(s => ({ t: s.count * (SEC[s.kind] || 0) })), 't') < 330) { const s = weakStep(kid, content, today, 10, true), keys = s?.keys.filter(k => !used.has(k)).slice(0, 5); if (keys?.length) got.push({ steps: [{ ...got[0].steps.at(-1), kind: 'weak', keys, count: keys.length }] }); } // 5分半より短くなる時は、苦手の復習を足す
    if (got.length) return { ...got[0], steps: got.flatMap(p => p.steps) };
  }
  if (fixDue(kid, content, today).length) return make[0]();
  if (today >= QUOTA_FROM && !long) { // テストの受け直しを待っている単元の直しを先に（直さないと、受け直せない）。月の単元が全部終わった後は、まちがえたままの問題から（直さないと、4つ目の節目に着かない）
    const map = monthMap(kid, content, today), bad = map.subs.some(s => s.left) ? waitDue(kid, content, map, today) : badDue(kid, content, map, today); if (bad.length) { const keys = [...new Set([...bad, ...(weakStep(kid, content, today, N)?.keys || [])])].slice(0, N); return pack('weak', undefined, { kind: 'weak', keys, count: keys.length }); }
  }
  for (let i = 0; i < make.length; i++) { const p = make[(n + i) % make.length](); if (p) return p; } return pack('weak', undefined, weakStep(kid, content, today, 5, true));
}
/** 今月分の後のボーナス：苦手の復習・計算・漢字・前の月の残りを順に。1か月より先の単元へは進まない */
function bonus(kid, content, now, seq, avoid) {
  const today = dayKey(now), low = gradeOf(kid, today) <= 2, n = seq.filter(l => l.k === 'bonus').length, pack = (b, s, step) => step && wrap(kid, content, today, { k: 'bonus', b, s }, [step]);
  const back = () => { for (const s of subjectsFor(gradeOf(kid, today))) { const t = targetAbs(kid, s, today), u = content.units.filter(u => u.ready && u.subject === s && Math.max(...u.abs) < t).map(u => content.unit(u.unitId)).findLast(u => autoKind(kid, u, today)); if (u) return lessonFor(kid, content, u, autoKind(kid, u, today), now); } return null; };
  const make = [() => pack('weak', undefined, weakStep(kid, content, today, 5)), () => avoid === 'sansu' ? null : pack('calc', 'sansu', calcStep(kid, content, today, low ? 6 : 7)), () => avoid === 'kokugo' ? null : pack('kanji', 'kokugo', kanjiStep(kid, content, today, 5)), ...(avoid ? [] : [back])];
  const turn = avoid ? n : seq.length; for (let i = 0; i < make.length; i++) { const p = make[(turn + i) % make.length](); if (p) return p; }
  return avoid ? null : pack('weak', undefined, weakStep(kid, content, today, 5, true)); // 今日のうちに全部やってしまった時だけ、もう一度
}
/** 1回の時間の見こみ（分）。2027年1月からは、本当の速さ（PACE）をかける */
function lessonMinutes(plan, content) {
  const id = plan.les?.u || plan.steps.map(s => s.unitId || content.question(s.keys?.[0])?.unitId).find(Boolean), pace = plan.date >= QUOTA_FROM && id ? PACE(content.unit(id).grade) : 1;
  return Math.max(1, Math.round(plan.steps.slice(plan.i).reduce((t, s) => t + (s.kind === 'lesson' ? lessonSec(content.unit(s.unitId)) : (s.count - (s.done || 0)) * (s.want === 'challenge' ? SEC.high : SEC[s.kind]) * pace), 0) / 60));
}

return { goalFor, goalState, shape, unitDone, openKinds, monthPart, restRows, monthMap, monthPct, nodes, activeUnit, redoKeys, canAhead, aheadDays, aheadTo, nextLesson, wrap, lessonFor, learnt, raceStep, reviewLesson, lessonMinutes };
})();
const mjs_ui_rank_js = (() => {
// ランクの画面：しるしの絵、ホームの札、レッスンの終わりの知らせ、ランクの画面。決まりは core/rank.js
const { app, store, save, view, go, hear, L, acts, today, modal } = mjs_ui_app_js;
const { ICON, top, pic } = mjs_ui_art_js;
const { SUBJECTS, subjectsFor } = mjs_core_content_js;
const { TIERS, TIER_NAME, rankInfo, peekRank, oldRanks } = mjs_core_rank_js;
const { prizeFor, PRIZE_DAYS } = mjs_core_prize_js;
const { isNew } = mjs_core_year_js;

const COL = [['#c98447', '#8a5226'], ['#b9c4d0', '#6d7c8d'], ['#ffcf3f', '#b27a00'], ['#8fd8cf', '#2f8a80'], ['#8cc8ff', '#2b6fc2'], ['#c79bf2', '#7340b5'], ['#ff9d8a', '#c0342b']];
/** ランクのしるし */
function emblem(t, cls = '') { return `<span class="emb ${cls} t${t}" role="img" aria-label="${TIER_NAME[t]}">${pic(`rank-${t + 1}`)}</span>`; }
const subName = s => s === 'all' ? L('ぜんたい', '総合') : L(SUBJECTS[s].g, SUBJECTS[s].n);
/** 次のランクまでのゲージ */
const bar = i => `<span class="track rk" role="img" aria-label="${goalText(i)}"><i style="width:${Math.max(4, i.at * 100)}%;background:${COL[Math.min(6, i.tier + 1)][1]}"></i></span>`;
const goalText = i => i.tier === 6 ? L('いちばん うえの ランク！', '一番上のランク！') : L(`${TIER_NAME[i.tier + 1]}まで あと\u00a0${i.left}`, `${TIER_NAME[i.tier + 1]}まで あと${i.left}\u00a0RP`);
const upText = x => L(`${subName(x.s)}が ${TIER_NAME[x.to]}に あがった！`, `${subName(x.s)}が${TIER_NAME[x.to]}に上がった！`);
const downText = x => L(`${subName(x.s)}は いま ${TIER_NAME[x.to]}。だいじょうぶ、とりもどそう！`, `${subName(x.s)}は今${TIER_NAME[x.to]}。だいじょうぶ、取りもどそう！`);

/** この学習で動いたランクと RP。合図（hear）で集める */
const rankNews = { list: [], rp: [], clear() { rankNews.list = []; rankNews.rp = []; } };
hear.add((name, e, out) => { if (name !== 'rp') return; rankNews.list = out.rank || []; rankNews.rp = out.rp; });
/** レッスンの後の、教科ごとの RP の増減。動かなかった時は、わけを短く */
function rpRow(kid, x) {
  const d = x.now - x.was, i = rankInfo(kid, x.s, today()), t = d > 0 ? goalText(i) : d < 0 ? L('つぎは まちがいなおしから。また ふえるよ！', '次は、まちがい直しから。また増やせるよ。') : x.why === 'cap' ? L('いまは いっぱい！ のこりは あしたから はいるよ。', '今入る分はいっぱい。残りは、後の日のレッスンで入るよ。') : x.why === 'aim' ? L('むずかしい もんだいが できると、もっと ふえるよ。', '難しい問題を自分の力でできると、もっと増えるよ。') : L('この ちょうし！', 'この調子！');
  return `<div class="rprow ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${emblem(i.tier)}<div><p><b>${subName(x.s)}</b><span class="rp">${x.now} RP</span><span class="d">${d > 0 ? '＋' : d < 0 ? '−' : '±'}${Math.abs(d)}</span></p>${bar(i)}<small>${t}</small></div></div>`;
}
/** レッスンの終わりの知らせ。上がった時は短くお祝い、下がった時はやさしく */
const rankNewsHtml = () => rankNews.list.map(x => { const up = x.to > x.from; return `<div class="rknews ${up ? 'up' : 'down'}">${emblem(x.to, up ? 'pop' : '')}<p>${up ? upText(x) : downText(x)}</p></div>`; }).join('') + rankNews.rp.filter(x => x.own).map(x => rpRow(app.kid, x)).join('');

/** ホームの札 */
function rankCard(kid) {
  const T = today(), all = rankInfo(kid, 'all', T), down = subjectsFor(app.grade).map(s => rankInfo(kid, s, T)).find(i => i.down), moved = peekRank(kid).log.findLast(x => x.day === T), won = isNew(T) && prizeFor(app.prize, kid, T).list.findLast(x => x.st === 'cand' || x.st === 'ok');
  const text = won ? L('おいわいが あるよ！', 'お祝いがあるよ！') : moved ? moved.to > moved.from ? upText(moved) : downText(moved) : down ? L(`${subName(down.s)}を とりもどそう！`, `${subName(down.s)}を取りもどそう！`) : goalText(all);
  return `<button class="card heroes rkcard" data-act="rank">${emblem(all.tier)}<span><b>${L('ランク', 'ランク')}　${TIER_NAME[all.tier]}</b><small>${text}</small></span></button>`;
}
/** 前の版でランクを見ていた子に、新しくなったことを1回だけ伝える（この端末で1回） */
function rankIntro(kid) {
  const seen = store.state.rankSeen ||= {}, old = oldRanks(kid); if (seen[kid.id]) return false; seen[kid.id] = today(); save(); if (!old.length) return false; // 新しい版で初めて開いた時だけ見る（前のランクがない子には、後からも出さない）
  modal(`<div class="rkintro">${emblem(rankInfo(kid, 'all', today()).tier)}</div><h2>${L('ランクが あたらしく なったよ！', 'ランクが新しくなったよ！')}</h2><p>${L('みんな ブロンズから スタート。せいかいを つづけると、RPが たまって、すこしずつ あがるよ。', 'みんなブロンズからスタート。高い正解率を続けると、RP（ランクポイント）がたまって、少しずつ上がるよ。')}</p><p>${L('まえより ひくく みえても、きみの ちからは へって いないよ。あつめた しるしも そのまま！', '前より低く見えても、力が下がったわけではないよ。集めたしるしは、そのまま残っているよ。')}</p>`, [{ t: L('とじる', '閉じる'), v: 0 }, { t: L('ランクを みる', 'ランクを見る'), v: 1, cls: 'main' }]).then(v => { if (v) go('rank'); }); return true;
}
/** ランクのお祝い（親が金額を決めた時だけ） */
function prizeCard(kid, T) {
  if (!isNew(T)) return ''; const { list, next } = prizeFor(app.prize, kid, T), y = n => `${n.toLocaleString('ja-JP')}${L('えん', '円')}`, ST = { cand: L('やったね！ おうちの ひとの へんじまち', 'おめでとう！ おうちの人の返事待ち'), ok: L('いいよ！ もうすぐ もらえるよ', '承認されたよ。もうすぐもらえるよ'), paid: L('もらったよ', 'もらった') }; if (!list.length && !next) return '';
  return `<section class="card rkprize"><h2>${L('ランクの おいわい', 'ランクのお祝い')}</h2>${list.length ? `<ul class="plain">${[...list].reverse().map(x => `<li><span>${emblem(x.t)}<span><b>${TIER_NAME[x.t]}</b><small>${ST[x.st]}</small></span></span><b>${y(x.y)}</b></li>`).join('')}</ul>` : ''}${next ? `<p>${next.since ? next.left ? L(`${TIER_NAME[next.t]}を あと ${next.left}にち つづけると、おいわい ${y(next.y)}！`, `${TIER_NAME[next.t]}をあと${next.left}日保つと、お祝い${y(next.y)}！`) : L(`つぎの レッスンが おわったら、おいわい ${y(next.y)}！`, `次のレッスンが終わったら、お祝い${y(next.y)}！`) : L(`ぜんたいが ${TIER_NAME[next.t]}に なって 2しゅうかん つづくと、おいわい ${y(next.y)}。`, `総合が${TIER_NAME[next.t]}になって${PRIZE_DAYS / 7}週間保てると、お祝い${y(next.y)}。`)}</p>` : ''}</section>`;
}
view('rank', el => {
  const kid = app.kid, T = today(), g = app.grade, R = peekRank(kid), all = rankInfo(kid, 'all', T), subs = subjectsFor(g).map(s => rankInfo(kid, s, T)), badges = [...R.badges].reverse().slice(0, 40);
  const row = i => `<li>${emblem(i.tier)}<div><b>${subName(i.s)}　<span>${TIER_NAME[i.tier]}</span><span class="rp">${i.rp} RP</span></b>${bar(i)}<small>${i.down ? L('すこし さがったよ。まちがいなおしから とりもどそう！　', '少し下がった。まちがい直しから取りもどそう！　') : ''}${goalText(i)}</small></div></li>`;
  el.innerHTML = `${top('ランク')}<div class="page narrow rkpage"><section class="card rktop">${emblem(all.tier)}<div><p class="kicker">${subName('all')}</p><h2>${TIER_NAME[all.tier]}</h2><p class="rpbig"><b>${all.rp}</b> RP</p>${bar(all)}<p>${goalText(all)}</p></div></section>
    ${prizeCard(kid, T)}<ul class="rkl">${subs.map(row).join('')}</ul><ol class="rksteps" aria-label="${L('ランクの じゅんばん', 'ランクの順番')}">${TIERS.map((_, t) => `<li class="${t === all.tier ? 'now' : ''}">${emblem(t)}<small>${TIER_NAME[t]}</small></li>`).join('')}</ol>
    <p>${L('じぶんの ちからで せいかいを つづけると、RPが すこしずつ たまるよ。100 たまると つぎの ランク！ むずかしい もんだいほど おおきく ふえるよ。', '自分の力での正解を続けると、RP（ランクポイント）が少しずつたまる。100たまると次のランク。難しい問題ほど大きく増える。')}</p><p>${L('まちがいが おおいと すこし へるよ。まちがいなおしと おやすみでは へらないよ。', 'まちがいが多いと少し減る。まちがい直しや、休んだ日では減らない。1週間に増えるのは30 RPまで。')}</p><p class="small">${L('ゴールドが がくねんの めやすだよ。', 'ゴールドが「学年のめやす」。ふつうの問題が6割できるくらい。')}</p>
    <h2>${L('あつめた しるし', '集めたしるし')}</h2>${badges.length ? `<ul class="rkb">${badges.map(b => `<li>${emblem(b.t)}<b>${TIER_NAME[b.t]}</b><small>${subName(b.s)}</small><small>${b.g}${L('ねん ', '年 ')}${+b.day.slice(5, 7)}/${+b.day.slice(8)}</small></li>`).join('')}</ul>` : `<p class="small">${L('ランクが あがると ここに しるしが つくよ。', 'ランクが上がると、ここにしるしが残る。')}</p>`}</div>`;
  acts(el, { back: () => go('home') });
});

/* ---- 親の画面 ---- */
/** これまでの点の動き。点線はゴールドの線（学年のめやす） */
function spark(list, color) {
  if (list.length < 2) return '<span class="small">動きは、2日分たまると出ます。</span>'; const y = v => 58 - v / 700 * 56, x = i => 2 + i / (list.length - 1) * 196;
  return `<svg class="spark" viewBox="0 0 200 60" preserveAspectRatio="none" role="img" aria-label="点の動き"><path d="M0 ${y(200)}H200" stroke="#b27a00" stroke-width="1" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/><path d="${list.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')}" fill="none" stroke="${color}" stroke-width="2.500" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

return { emblem, subName, rankNews, rankNewsHtml, rankCard, rankIntro, spark };
})();
const mjs_core_bank_js = (() => {
// キッズバンク（別のアプリ）の中で動く、ゴールドの計算の入り口。tools/build-bank.mjs がこのファイルと使う計算を1本にまとめ、GAS の Gold.gs の横に置く。
// 決まりはここに書かず、gold.js・pool.js・log.js をそのまま使う。画面にも記録にも触らない。
const { replay, kidIds } = mjs_core_log_js;
const { goldInfo, goldAsks, askTrouble, canBack } = mjs_core_gold_js;
const { poolEvent, poolInfo, poolFor } = mjs_core_pool_js;
const { dayKey } = mjs_core_dates_js;

/** キッズバンクが手元に残す記録。ゴールドの額が決まるものだけ（答えや点は持っていかない） */
const bankNeeds = e => !!e && (['kid', 'gold', 'fresh'].includes(e.type) || (e.type === 'set' && e.k === 'gold') || poolEvent(e));
/** 手元に残す形。ハイレベルのクリアは、額に要る所だけにする */
const bankSlim = e => e.type === 'end' ? { id: e.id, dev: e.dev, kid: e.kid, type: e.type, at: e.at, high: e.high } : e;

/** rows [{ e, n }] から、その子の今の状態を作る */
function kidOf(rows, id) { const kid = replay(id, rows.map(r => r.e).filter(e => e.type !== 'end')); kid.pool = poolFor(poolInfo(rows.filter(r => poolEvent(r.e)), true), id); return kid; }
const bankKids = rows => kidIds(rows.map(r => r.e)).map(id => replay(id, rows.map(r => r.e).filter(e => e.type === 'kid'))).filter(k => !k.gone).map(k => ({ id: k.id, name: k.name }));

const sum = l => l.reduce((t, x) => t + x, 0);
/** 好きな額（yen）を、使う順にふり分ける。[番号, 使える額] の列から { 番号: 額 }。マイナス（前に多くもらった分）は先に全部入れる */
function share(list, yen) { const out = {}; let left = yen; for (const [k, v] of list) if (v < 0) { out[k] = v; left -= v; } for (const [k, v] of list) if (v > 0 && left > 0) { out[k] = Math.min(v, left); left -= out[k]; } return left ? null : out; }
/** 今月の節目で換金できる分。もう一部を換金した節目が先（まだ手を付けていない節目を、強化に使えるまま残す） */
const partsOf = i => i.now.parts.filter(p => p.rest > 0).sort((a, b) => (a.rest === a.yen) - (b.rest === b.yen) || a.k - b.k).map(p => [p.id, p.rest]);
/** お金で戻せる分（今月換金した分だけ）。少ない節目から（節目が丸ごと戻ると、強化に使える） */
const backsOf = i => canBack(i).sort((a, b) => a.yen - b.yen || a.k - b.k).map(p => [p.id, p.yen]);
/**
 * その子のゴールド。ready：「はじめからにする」がすんでいるか（すむまでは、前の決まりの分が混ざるので換金しない）
 *   left 持っているゴールド（今換金できる合計） / keep 強化にまわした分（ノルマが終わると left に入る） / back お金で戻せる合計 / asks 申し込み（新しい順）
 */
function bankView(rows, id, now = new Date()) {
  const kid = kidOf(rows, id), today = dayKey(now), i = goldInfo(kid, today);
  return {
    ready: !!kid.fresh, on: i.on, left: i.left, wait: i.wait, back: sum(backsOf(i).map(x => x[1])),
    keep: sum(i.now.parts.filter(p => p.st === 'keep' && !(p.id in i.lump)).map(p => p.yen)),
    asks: goldAsks(kid).map(a => ({ ref: a.id, back: a.t === 'back', yen: a.yen, at: a.at, st: a.st, who: a.ok[0]?.who, bad: a.st === 'wait' ? askTrouble(kid, a, today) : null })).reverse(),
  };
}
/** 親の承認なしで通す印の文（本人 2026-12-27：実際のお金を引き出すわけではないので、換金と戻すのは承認なし。引き出す時は、キッズバンクの出金申請で承認する） */
const AUTO = 'キッズバンクで自動';
/** まだ返事のない申し込みのうち、通してよいもの（古い順）。1つ通すごとに計算し直すので、2台から同じ分を申し込んでも1回だけ。free：使えるお金（戻す時に要る） */
function bankAuto(rows, id, free, now = new Date()) {
  const out = [], more = []; let money = free;
  for (const a of bankView(rows, id, now).asks.filter(a => a.st === 'wait').reverse()) {
    const x = bankView([...rows, ...more], id, now).asks.find(x => x.ref === a.ref); if (x.bad || (a.back && a.yen > money)) continue;
    money += a.back ? -a.yen : a.yen; const e = { id: 'kbok-' + a.ref, act: 'ok', ref: a.ref, who: 'papa', text: AUTO }; out.push(e); more.push({ e: { dev: 'kidsbank', kid: id, type: 'gold', at: now.toISOString(), ...e } });
  }
  return out;
}
/** 申し込みの記録の中身（1つか2つ）。額は1枚から自由。まとめてもらえる分（ハイレベルなど。強化にひびかない）を先に使い、足りない分を今月の節目から。強化の数え方がちがうので分けて書く。持っている額をこえたら null */
function bankAsk(rows, id, back, yen, now = new Date()) {
  const kid = kidOf(rows, id), today = dayKey(now), i = goldInfo(kid, today), most = back ? sum(backsOf(i).map(x => x[1])) : i.left; if (!kid.fresh || !Number.isInteger(yen) || yen < 1 || yen > most) return null;
  if (back) return [{ act: 'back', yen, items: share(backsOf(i), yen) }];
  const a = Math.min(yen, i.pool), b = yen - a;
  return [...(a ? [{ act: 'ask', yen: a, items: share(Object.entries(i.lump), a), b: 1 }] : []), ...(b ? [{ act: 'ask', yen: b, items: share(partsOf(i), b) }] : [])];
}

return { bankNeeds, bankSlim, bankKids, bankView, AUTO, bankAuto, bankAsk };
})();
const mjs_core_story_js = (() => {
// ヒーローと敵の名前・強化・おまけシーン。書き方は問題文と同じ（{漢字|かんじ}）。小1・小2は g1、ほかは g5 の方を出す。
//   まちがいや、休んだことをからかう言葉は使わない。有名な作品の名前・決めぜりふは使わない
const CAST = {
  gianote: { n: 'ギアノート', stages: ['{試作機|しさくき}', '{完成|かんせい}スーツ', '{宇宙|うちゅう}用の{最終型|さいしゅうがた}'], low: ['しさくき', 'かんせいスーツ', 'うちゅうがた'], c: '#1f7fd6',
    g1: 'すうじと はぐるまで たたかう はつめいか ロボ', g5: '数字と歯車で道具を作る、発明家のロボ', parts: [['ひかる はぐるま', '光る歯車'], ['2れん ジェット', '2連ジェット'], ['きんの すうじほう', '金の数字ほう']] },
  fuderia: { n: 'フデリア', stages: ['見習い筆使い', '筆の名人', '大筆の{達人|たつじん}'], low: ['みならい', 'ふでの めいじん', 'おおふでの たつじん'], c: '#7b3fb5',
    g1: 'おおきな ふでで かいた じが ほんものに なる', g5: '大筆で書いた字が本物になる、{不思議|ふしぎ}な{術|じゅつ}の使い手', parts: [['きんの ふで', '金の筆'], ['2れん すみの うず', '2連すみのうず'], ['ひかる だいもじ', '光る大文字']] },
  pitariku: { n: 'ピタリク', stages: ['かけだし', '町のヒーロー', 'じ石の名手'], low: ['かけだし', 'まちの ヒーロー', 'じしゃくの めいしゅ'], c: '#d9581a',
    g1: 'じしゃくの くつで かべを はしる', g5: 'じ石のくつでかべを走る、軽口の多い{若手|わかて}', parts: [['ひかる くつ', '光るくつ'], ['2れん じしゃく', '2連じ石'], ['いなずま グローブ', 'いなずまグローブ']] },
  chizuma: { n: 'チズマ', stages: ['旅の始まり', '道を開く人', '大地のリーダー'], low: ['たびの はじまり', 'みちを ひらく ひと', 'だいちの リーダー'], c: '#8a6a1f',
    g1: 'ちずの マントと らしんばんの バリア', g5: '{羅針盤|らしんばん}のバリアで仲間を守る、まっすぐなリーダー', parts: [['ひかる らしんばん', '光る{羅針盤|らしんばん}'], ['2まいの バリア', '2まいのバリア'], ['せかいの ちず', '世界の地図']] },
  hello: { n: 'ハロービート', stages: ['路上の音楽家', 'ステージの主役', '世界の歌声'], low: ['みちの おんがくか', 'ステージの しゅやく', 'せかいの うたごえ'], c: '#d63d63',
    g1: 'おとの なみを とりに して とばす', g5: '音の波を鳥にして飛ばす、ねらいうちの名手', parts: [['ひかる ヘッドホン', '光るヘッドホン'], ['2わの とり', '2羽の鳥'], ['にじの おんぷ', 'にじの音ぷ']] },
  kokemaru: { n: 'コケマル', stages: ['やさしい岩', '花さく岩', '大地の守り手'], low: ['やさしい いわ', 'はなさく いわ', 'だいちの まもりて'], c: '#5d7d22',
    g1: 'まちがいなおしと ボスせんで たすけに くる', g5: 'まちがい直しとボス戦で助けに来る、やさしい力持ち', parts: [['ひかる はな', '光る花'], ['2れん いわなげ', '2連岩投げ'], ['だいちの ひかり', '大地の光']] },
  king: { n: 'ホウルガおう', high: 'ホウルガ王', c: '#7d2338' },
  moyan: { n: 'ドクター・モヤン', c: '#5b3f8c' },
};
const FOE_NAME = { kazu: 'カズロイド', katachi: 'カタチロイド', moji: 'モジロイド', yomi: 'ヨミロイド', naze: 'ナゼロイド', fushigi: 'フシギロイド', doko: 'ドコロイド', itsu: 'イツロイド', abc: 'エービーロイド', kiku: 'キクロイド', wasure: 'ワスレロイド', ukkari: 'ウッカリロイド', moyan: 'ドクター・モヤン' };
const FOE_MARK = { kazu: '1', katachi: '△', moji: 'あ', yomi: '本', naze: '?', fushigi: '!', doko: '〒', itsu: '時', abc: 'A', kiku: '♪', wasure: '…', ukkari: '×' };

const g = 'gianote', f = 'fuderia', p = 'pitariku', c = 'chizuma', h = 'hello', k = 'kokemaru', o = 'king', m = 'moyan';
/** 目標に届いた日の順に出る。小1の20話には、小1に来るヒーローだけが出る */
const SCENES = { low: [
  [[g, 'わるい ロボを やっつけたね！'], [f, 'ロボの なかの ひらめきの こも、おうちに かえれたよ。'], [k, 'おなか すいたなあ。おにぎり、たべる？']],
  [[k, 'ぼくの あたまの はな、また ふえたよ。'], [f, 'かわいい！ ぼうし みたいだね。'], [g, 'かぞえて みよう。いち、に、さん……10こ！']],
  [[m, '……しつもんの ない せかいなら、だれも かなしく ならない。'], [f, 'だれの こえだろう？'], [k, 'すこし、さびしそうな こえだったね。']],
  [[g, 'あたらしい どうぐを つくったよ！'], [k, 'これは なあに？'], [g, 'おにぎりを さんかくに する きかい！']],
  [[f, '「そら」って かいたら、とりが きたよ。'], [k, 'じゃあ「まくら」って かいて。'], [f, 'もう ねる じかんだったね。']],
  [[o, 'わたしは ホウルガおう。きみの きろくを みて いるぞ。'], [g, 'てきなの？ みかたなの？'], [o, 'どちらでも ない。きのうの きみに かって みせよ。']],
  [[k, 'まちがえた もんだいは、ぼくが だいじに もって おくね。'], [f, 'あした もういちど やって みるんだね。'], [k, 'うん。いわは わすれないんだ。']],
  [[g, 'ジェットで とんだら、くもに ぶつかった！'], [f, 'だいじょうぶ？'], [g, 'ふわふわ だったよ。もう 1かい いこうかな。']],
  [[m, 'むかし、わたしも てを あげて きいた ことが ある。'], [m, 'でも……みんなに わらわれた。'], [k, 'そうか。それで わるい ロボを つくったんだね。']],
  [[f, 'きいて わらわれたら、かなしいよね。'], [g, 'ぼくは しつもん だいすき。あたまの はぐるまが まわるから！'], [k, 'モヤンにも おしえて あげたいな。']],
  [[o, 'チェスの こまが 1つ たりない。'], [k, 'ごめん。ぼくの せなかに のってた。'], [o, 'ふむ。よい ばしょを みつけた こまだ。']],
  [[f, 'おおきな ふでを あらうのは たいへん。'], [g, 'まわる あらいきを つくったよ！'], [f, 'すごい！ ……でも、すみで まっくろだよ。']],
  [[k, 'みんなで ひるねを しよう。'], [g, 'ロボも ねるの？'], [k, 'めを とじるだけで いいんだよ。すう、すう。']],
  [[m, 'また わたしの ロボが まけた……。'], [m, 'あの こは、わからなくても やめないのか。'], [f, 'モヤン、みて いて くれたんだね。']],
  [[g, '10を つくると、けいさんが はやく なるよ。'], [k, 'ぼくは ゆびが 10ぽん。'], [f, 'わたしも！ みんな おなじだね。']],
  [[o, 'はやさだけが つよさでは ない。'], [f, 'じゃあ、つよさって なに？'], [o, 'もういちど やって みる こと。それが いちばん つよい。']],
  [[k, 'モヤンに おはなを あげて きたよ。'], [g, 'なんて いってた？'], [k, 'なにも。でも、すてないで もって いったよ。']],
  [[f, '「ありがとう」って かいたら、あたたかい かぜが ふいたよ。'], [g, 'ことばって すごいね。'], [k, 'ぼくにも かいて！']],
  [[m, '……ひとつだけ、きいても いいか。'], [f, 'もちろん！ なんでも きいて。'], [m, 'どうして きみたちは、わらわないんだ。']],
  [[k, 'しつもんは、わらう ものじゃ ないからね。'], [g, 'いっしょに かんがえる ものだよ！'], [m, '……また くる。こんどは ノートを もって。']],
], high: [
  [[g, '本日の悪いロボ、すべて止めました。気温も{快調|かいちょう}です。'], [p, 'お前もロボなのに、うれしそうじゃん。'], [g, 'うれしい時は、歯車が3回多く回るのです。']],
  [[c, 'みんな、けがはないか。'], [h, 'だいじょうぶ。でもコケマルがいない。'], [k, 'ここだよ。鳥が頭で休んでるから、動けないんだ。']],
  [[m, '分からないことがあるから、人はきずつく。'], [m, 'わがロボ{軍団|ぐんだん}で、{質問|しつもん}のない世界にする。'], [f, '今の声……どこか、さびしそうだった。']],
  [[p, 'かべを走ってたら、友達のなべがくっついてきた。'], [h, 'それ、じ石のくつのせいでしょ。'], [p, '中身はカレーだった。こぼしてないぜ。']],
  [[o, 'われはホウルガ王。{記録|きろく}を集める者だ。'], [c, '{敵|てき}なのか？'], [o, 'どちらでもない。昨日の自分に{挑|いど}む者を、待っている。']],
  [[f, '「風」と書いたら、本物の風がふいたの。'], [g, 'では「電気」と書いてください。{充電|じゅうでん}が切れそうです。'], [f, '字の勉強をしておいてよかった！']],
  [[h, '海の向こうの友達に、Hello って言ってみた。'], [k, '何て返ってきた？'], [h, 'Hello！ 一言で、つながっちゃった。']],
  [[p, 'なあチズマ、道にまよったことある？'], [c, 'ある。地図を持っていてもまよう。'], [c, 'だから、立ち止まって方角を見るんだ。']],
  [[m, '昔、教室で手をあげた。「なぜですか」と。'], [m, '返ってきたのは、{笑|わら}い声だった。'], [k, 'モヤンは、もともと{質問|しつもん}が好きだったんだね。']],
  [[g, '悪いロボの{頭脳|ずのう}を調べました。98%が「分からない」です。'], [h, '残りの2%は？'], [g, '「でも、知りたい」でした。']],
  [[o, 'ルークのこまが1つ足りぬ。'], [k, 'あ、ぼくの{背中|せなか}にのってた。'], [o, '……そこは良い場所だ。しばらく{預|あず}ける。']],
  [[p, 'まちがえた問題って、見たくないよな。'], [k, 'ぼくが持っておくよ。軽くなったら、また{渡|わた}すね。'], [p, 'お前、本当に力持ちだな。']],
  [[c, '川ぞいの古い地図を見つけた。'], [f, 'ここ、昔はぬまだったって書いてある。'], [c, '地名は、昔の人からの手紙なんだ。']],
  [[h, 'ギアノート、歌ってみて。'], [g, 'ピ、ピポ、ピー。'], [h, 'いいね！ 次の曲に入れよう。']],
  [[m, '何度ロボを送っても、あの子は続ける。'], [m, '分からないのに、なぜ……。'], [f, 'モヤン、今のは{質問|しつもん}だよ。']],
  [[o, '急ぐ者は多い。もう一度やる者は少ない。'], [p, 'オレ、もう一度やるのは{得意|とくい}だぜ。失敗が多いから。'], [o, 'それを強さとよぶのだ。']],
  [[k, 'モヤンに花をとどけてきたよ。'], [c, '一人で行ったのか。何か言っていたか？'], [k, '何も。でも、本にはさんでくれた。']],
  [[p, 'みんなのとっておきのわざ、名前を決めようぜ！'], [f, '長いと、言う間に終わっちゃうよ。'], [k, 'じゃあ「えい」で。']],
  [[m, '一つだけ、聞いてもいいか。'], [c, 'もちろんだ。'], [m, 'なぜ、だれも{笑|わら}わない？']],
  [[h, '分からないって言えるの、かっこいいもん。'], [g, '{質問|しつもん}は、発明の始まりです。'], [m, '……今度は、ノートを持って来る。']],
] };
/** 何回目の目標達成か（1から）で決まる。20回は同じ話が出ない */
const sceneFor = (grade, goals) => { const l = SCENES[grade <= 2 ? 'low' : 'high']; return l[(Math.max(1, goals) - 1) % l.length]; };

return { CAST, FOE_NAME, FOE_MARK, SCENES, sceneFor };
})();
const mjs_core_boost_js = (() => {
// ブースト：節目のゴールドをためると、1段（1〜4）ずつ上がる。月が替わると0にもどり、次の月は種類が変わる。段の数は gold.js（level）
//   変わるのは見た目と、ハイレベルの1つの額だけ。育った姿と、かしコインで買った強化は残る。絵は app/art/<すがた>-b1〜b4.webp
/** 月ごとの種類。先に全部見せるので、くじではない。n は低学年、k は高学年の呼び方、c はこい色、s はうすい色 */
const T = {
  4: ['さくら', '桜', '#e8588b', '#ffd3e2'], 5: ['かぜ', '風', '#1f9d74', '#c5f3df'], 6: ['みず', '水', '#1b83d6', '#c6e6ff'], 7: ['かみなり', '雷', '#b98600', '#ffef9e'], 8: ['ほのお', '炎', '#dd5310', '#ffd7b0'], 9: ['つき', '月', '#6f59cf', '#ded6ff'],
  10: ['もみじ', 'もみじ', '#b8431c', '#ffcdb5'], 11: ['ほし', '星', '#2f5fcb', '#cfdcff'], 12: ['ゆき', '雪', '#3a8ec2', '#d8f1ff'], 1: ['ひので', '日の出', '#d13c3c', '#ffd6cc'], 2: ['こおり', '氷', '#15909f', '#c8f4f7'], 3: ['にじ', '虹', '#9343c9', '#f0d5ff'],
};
const boostKind = ym => { const m = +ym.slice(5, 7), [n, k, c, s] = T[m]; return { m, n, k, c, s }; };
/** 1段ごとの姿の名前 */
const BOOST_FORM = [['ひかる すがた', '光る姿'], ['きんの よろい', '金のよろい'], ['つばさの すがた', 'つばさの姿'], ['かんむりの すがた', 'かんむりの姿']];

return { boostKind, BOOST_FORM };
})();
const mjs_ui_battle_js = (() => {
// たたかいの絵と、おまけシーン、ヒーローの画面。決まりは core/hero.js、名前とお話は core/story.js。
//   人物の絵は app/art/*.webp（画像生成 AI の Higgsfield で作ったものを tools/art-cut.py で切りぬいた）。敵のロボット・背景は手元の FLUX.2 klein で作り、tools/art-icon.py でぬいた。光・わざは、ここの SVG
const { app, emit, view, go, hear, L, low, $, acts, modal, today } = mjs_ui_app_js;
const { ICON, top, src, pic } = mjs_ui_art_js;
const { play } = mjs_ui_sfx_js;
const { renderText } = mjs_core_text_js;
const { heroInfo, heroFor, teamFor, teamReady, peekHero, raceTarget, foeFor, STAGE_LV, HELPER, HERO_OF } = mjs_core_hero_js;
const { CAST, FOE_NAME, sceneFor } = mjs_core_story_js;
const { subjectsFor } = mjs_core_content_js;
const { nextLesson, raceStep } = mjs_core_path_js;
const { TIER_NAME, rankGoal } = mjs_core_rank_js;
const { SUBJECTS } = mjs_core_content_js;
const { boostOf, goldInfo } = mjs_core_gold_js;
const { boostKind } = mjs_core_boost_js;

/** たたかいの演出を出すか（親の設定） */
const fx = () => app.kid?.settings.battle !== false;
const castName = id => L(CAST[id].n, CAST[id].high || CAST[id].n);
const heroPic = id => img(id);
const img = id => `<img src="${src(id)}" alt="" draggable="false">`;

/** レッスンの間に起きた、レベルアップと王への勝ち。合図（hear）で集める */
const news = { hero: [], king: [], clear() { news.hero = []; news.king = []; } };
hear.add((name, e, out) => { if (name === 'hero-up') news.hero.push(...out.hero); if (name === 'king-win') news.king.push(...out.king); });

/* ---- 絵 ---- */
const MOTIF = {
  gianote: '<path d="M0-10v20M-10 0h20M-7-7L7 7M7-7L-7 7" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle r="6.500" fill="currentColor"/><circle r="2.600" fill="#fff"/>',
  fuderia: '<path d="M-10 5C-7-9 6-11 10-3C5-6-1-4-2 1C-3 6 4 7 8 4C5 11-8 12-10 5z" fill="currentColor"/>',
  pitariku: '<path d="M-8-9v9a8 8 0 0016 0v-9H3v9a3 3 0 01-6 0v-9z" fill="currentColor"/><path d="M-8-9h5v4h-5zM3-9h5v4H3z" fill="#fff"/>',
  chizuma: '<path d="M0-10L9-5V5L0 10L-9 5V-5z" fill="currentColor"/><path d="M0-7L2.500 0L0 7L-2.500 0z" fill="#fff"/>',
  hello: '<path d="M-3 6a3.500 3.500 0 11-2-3V-7L6-10V3a3.500 3.500 0 11-2-3V-5l-7 2z" fill="currentColor"/>',
  kokemaru: `<g fill="currentColor">${[0, 72, 144, 216, 288].map(a => `<circle r="4.200" cy="-5.500" transform="rotate(${a})"/>`).join('')}</g><circle r="3" fill="#fff"/>`,
};
/** 進化の段ごとの絵。1段目は id のまま、2・3段目は id-2・id-3。ブースト中は、その後に -b1〜-b4 */
const art = (id, stage = 1, boost = 0) => `${stage > 1 && CAST[id].stages ? `${id}-${stage}` : id}${boost && CAST[id].stages ? `-b${boost}` : ''}`;
/** 育った姿に、今のブースト（ゴールドの強化）を足したもの。かしコインの強化は 2026-12-27 にやめたので、part はいつも0。画面に出すヒーローは、いつもこれを使う */
const heroInfoNow = (kid, id) => ({ ...heroInfo(kid, id), part: 0, boost: boostOf(kid, today(), id) });
/** ブーストの種類（月）ごとの、まわりを飛ぶ形 */
const BIT = {
  1: '<circle r="4"/><path d="M0-9v3M0 6v3M-9 0h3M6 0h3M-6-6l2 2M4 4l2 2M6-6l-2 2M-4 4l-2 2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', 2: '<path d="M0-9L5-2L2 9H-2L-5-2z"/>', 3: '<path d="M-8 4a8 8 0 0116 0" fill="none" stroke="#e8588b" stroke-width="3"/><path d="M-5 4a5 5 0 0110 0" fill="none" stroke="#e0a000" stroke-width="3"/><path d="M-2 4a2 2 0 014 0" fill="none" stroke="#1b83d6" stroke-width="3"/>',
  4: `${[0, 72, 144, 216, 288].map(a => `<path d="M0-1C-5-4-4-8-1.500-9.500L0-8L1.500-9.500C4-8 5-4 0-1z" transform="rotate(${a})"/>`).join('')}<circle r="1.800" fill="#fff3a8"/>`, 5: '<path d="M-8-2h9a3 3 0 10-3-3M-8 3h13a3 3 0 11-3 3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>', 6: '<path d="M0-9C4-3 6 0 6 3a6 6 0 01-12 0C-6 0-4-3 0-9z"/>',
  7: '<path d="M2-9L-5 1H0L-2 9L6-2H1z"/>', 8: '<path d="M0-9C1-4 6-2 6 3A6 6 0 01-6 3C-6 0-3-1-3-4C-1-3 0-5 0-9z"/>', 9: '<path d="M3-8A8 8 0 108 4A7 7 0 013-8z"/>',
  10: '<path d="M0-9L2-4L7-6L5-1L8 2L2 3L0 9L-2 3L-8 2L-5-1L-7-6L-2-4z"/>', 11: '<path d="M0-9L2.500-3L9-3L4 1.500L6 8L0 4L-6 8L-4 1.500L-9-3L-2.500-3z"/>', 12: '<path d="M0-8V8M-7-4L7 4M-7 4L7-4" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>',
};
const SPOT = [[6, 24], [94, 40], [10, 70], [90, 84], [22, 4], [80, 8], [2, 48], [98, 64]];
/** ブースト中だけの、後ろの光とまわりの形。段が上がるほど、ふえて明るくなる */
const boostBack = (n, k) => `<svg class="bglow" viewBox="-100 -100 200 200" aria-hidden="true"><circle r="${58 + n * 8}" fill="${k.s}" opacity="${.45 + n * .1}"/><circle r="${58 + n * 8}" fill="none" stroke="${k.c}" stroke-width="${n * 1.5}" opacity=".55"/>${n > 2 ? Array.from({ length: 12 }, (_, i) => `<path d="M-4-${62 + n * 8}L0-${74 + n * 8}L4-${62 + n * 8}z" transform="rotate(${30 * i})" fill="${k.c}" opacity=".6"/>`).join('') : ''}</svg>`;
const boostBits = (n, k) => `<span class="bitw" aria-hidden="true">${SPOT.slice(0, n * 2).map(([x, y], i) => `<svg viewBox="-10 -10 20 20" style="left:${x}%;top:${y}%;--i:${i};color:${k.c}" fill="currentColor">${BIT[k.m]}</svg>`).join('')}</span>`;
/** 絵の中の顔の場所と大きさ（絵の幅・高さを1とした、中心の横・たて・頭の高さ）。小さな丸に顔を出す時に使う */
const FACE = {
  gianote: [[.5, .085, .18], [.49, .15, .19], [.5, .215, .17]], fuderia: [[.52, .19, .23], [.51, .16, .3], [.53, .215, .21]], pitariku: [[.16, .15, .3], [.17, .14, .28], [.49, .15, .28]],
  chizuma: [[.41, .1, .21], [.55, .1, .19], [.46, .16, .19]], hello: [[.37, .2, .38], [.36, .21, .4], [.46, .2, .27]], kokemaru: [[.44, .11, .26], [.44, .11, .26], [.5, .3, .21]],
};
const facePic = (id, stage = 1) => { const [x, y, h] = FACE[id][stage - 1]; return `<i class="face" style="--c:${CAST[id].c};--fh:${h};--fx:${-x * 100}%;--fy:${-y * 100}%">${img(art(id, stage))}</i>`; };
/** 左を向いている絵は、敵の方（右）へ向ける。文字盤のある絵は、うらがえさない */
const LEFT = new Set(['pitariku', 'pitariku-2', 'chizuma']), left = (id, stage, boost) => LEFT.has(art(id, stage, boost));
/** 人物。進化は絵を切りかえ、強化は光と前の飾りで見せる */
function heroFig(id, { stage = 1, part = 0, flip = false, boost = 0, ym = today().slice(0, 7) } = {}) {
  const k = boost ? boostKind(ym) : null;
  const r = MOTIF[id], back = k ? boostBack(boost, k) : r && (part || stage > 2) ? `<svg class="aura" viewBox="-100 -100 200 200" aria-hidden="true"><circle r="66" class="disc soft"/></svg>` : '';
  const front = r && part ? `<svg class="deco" viewBox="0 0 100 100" aria-hidden="true">${(stage > 1 ? [[94, 8], [5, 93], [95, 93]] : [[84, 26], [16, 70], [88, 78]]).slice(0, part).map(([x, y], i) => `<g transform="translate(${x} ${y}) scale(${.75 + i * .12})" class="tw" color="#f0b000">${r}</g>`).join('')}</svg>` : '';
  return `<span class="hf st${stage} pt${part}${k ? ` bst b${boost}` : ''}${flip && left(id, stage, boost) ? ' flip' : ''}" style="--hc:${CAST[id].c}${k ? `;--bc:${k.c}` : ''}">${back}${img(art(id, stage, boost))}${front}${k ? boostBits(boost, k) : ''}</span>`;
}
/** 進化した時：前のすがたから、新しいすがたへ（1秒以内） */
const evoNews = () => news.hero.find(u => u.evolved);
const evoScene = u => `<div class="evo" style="--hc:${CAST[u.id].c}" role="img" aria-label="${castName(u.id)} ${L('しんか', '進化')}"><span class="was">${heroFig(u.id, { stage: u.stage - 1, boost: boostOf(app.kid, today(), u.id) })}</span><svg class="to" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l9 8-9 8zM12 4l9 8-9 8z" fill="#f0a400"/></svg><span class="now"><svg class="flash" viewBox="-100 -100 200 200" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<path d="M-6-40L0-98L6-40z" transform="rotate(${30 * i})" fill="#ffd34d"/>`).join('')}</svg>${heroFig(u.id, { stage: u.stage, boost: boostOf(app.kid, today(), u.id) })}</span></div>`;
const SHIELD = `<svg viewBox="0 -4 100 104" aria-hidden="true"><g class="shield"><path d="M50 0L92 24V72L50 98L8 72V24z" fill="#bfe6ff" opacity=".55"/><path d="M50 0L92 24V72L50 98L8 72V24z" fill="none" stroke="#3b8fc4" stroke-width="4"/></g></svg>`;
/** 敵がいる場所（背景） */
const PLACE = { kazu: 'sansu', katachi: 'sansu', moji: 'kokugo', yomi: 'kokugo', naze: 'rika', fushigi: 'rika', doko: 'shakai', itsu: 'shakai', abc: 'eigo', kiku: 'eigo', wasure: 'other', ukkari: 'other', moyan: 'other' };
/** 敵。モヤンが「わからない」のきりで動かしているロボット。たおすと、中から「ひらめきの子」（buddy）が出てくる。モヤンだけは、まわりのきり（fog）が晴れる */
function foeFig(id) {
  if (id !== 'moyan') return `<span class="ff bot">${pic('buddy', 'buddy')}${pic(`foe-${id}`, 'fog')}${SHIELD}</span>`;
  const [a, b] = ['#8b7fd0', '#5d4fa8'];
  return `<span class="ff boss flip">${pic('moyan')}<svg viewBox="0 -4 100 104" aria-hidden="true"><g class="fog"><g fill="${b}"><circle cx="28" cy="66" r="20"/><circle cx="72" cy="66" r="20"/><circle cx="50" cy="34" r="27"/><path d="M12 72q8 18 16 8 8 16 18 4 8 14 18 0 10 10 24-12z"/></g><g fill="${a}"><circle cx="32" cy="62" r="16"/><circle cx="68" cy="62" r="16"/><circle cx="50" cy="42" r="24"/></g></g></svg>${SHIELD}</span>`;
}
/**
 * たたかいの1場面（1秒以内）。act: ready むかいあう / hit 攻撃 / guard 敵が身を守る / clear きりが晴れる / still 晴れた後
 * hero は1人か、ならべる人の配列。from・to はきりのこさ（1〜0）
 */
function battle(kid, { hero, foe, act = 'ready', from = 1, to = from, big = false, name = '' }) {
  const team = [].concat(hero), lead = heroInfoNow(kid, team[0]), shots = act === 'hit' || act === 'clear' ? team.length > 1 ? team : Array(Math.max(lead.part > 1 ? 2 : 1, Math.ceil((lead.boost + 1) / 2))).fill(team[0]) : [];
  return `<div class="bt a-${act}${big ? ' big' : ''}${team.length > 1 ? ' team' : ''} pw${lead.part}" style="background-image:url(${src(`bg-${PLACE[foe]}`)});--m0:${from};--m1:${act === 'clear' || act === 'still' ? 0 : to}" role="img" aria-label="${name || `${team.map(castName).join('、')}と ${FOE_NAME[foe]}`}">
    <span class="hs">${team.map(id => { return heroFig(id, { ...heroInfoNow(kid, id), flip: true }); }).join('')}</span>${foeFig(foe)}
    ${shots.map((id, i) => `<svg class="shot" viewBox="-12 -12 24 24" style="--i:${i};color:${lead.part ? '#f0a800' : CAST[id].c}" aria-hidden="true">${MOTIF[id]}</svg>`).join('')}${shots.length ? `<svg class="burst" viewBox="-50 -50 100 100" aria-hidden="true">${Array.from({ length: lead.part > 2 ? 16 : 8 }, (_, i) => `<path d="M0-18V-${i % 2 ? 34 : 44}" transform="rotate(${360 / (lead.part > 2 ? 16 : 8) * i})" stroke="${i % 2 ? '#ffd34d' : CAST[team[0]].c}" stroke-width="6" stroke-linecap="round"/>`).join('')}</svg>` : ''}</div>`;
}
/** ボス戦に来る人。チーム技がそろっていれば、その学年の全員 */
const bossTeam = (kid, subject) => teamReady(kid, subjectsFor(app.grade), today()) ? teamFor(app.grade) : [heroFor(subject), HELPER];
const isTeam = team => team.length > 2;
const xpBar = i => `<span class="track xp" role="progressbar" aria-valuenow="${i.at}" aria-valuemax="${i.need}" aria-label="${L('けいけんち', '経験値')}"><i style="width:${i.at / i.need * 100}%"></i></span>`;
const stageName = (id, s) => L(CAST[id].low[s - 1], renderText(CAST[id].stages[s - 1]));
/** レッスンの終わりに出す、レベルのようす */
function levelNews(kid, id) {
  const i = heroInfo(kid, id), up = [...new Map(news.hero.map(u => [u.id, u])).values()], evo = up.filter(u => news.hero.some(n => n.id === u.id && n.evolved));
  return `<div class="lvrow"><b>${castName(id)}</b><span>Lv ${i.lv}</span>${xpBar(i)}</div>${up.length ? `<p class="lvup">${evo.length ? evo.map(u => `${castName(u.id)}${L('が しんか！', 'が進化！')} 「${stageName(u.id, u.stage)}」`).join('<br>') : up.map(u => `${castName(u.id)} ${L('レベルアップ！', 'レベルアップ！')} Lv ${u.lv}`).join('<br>')}</p>` : ''}${kingNews()}`;
}
const kingLine = k => ({ run: L(`${k.n}もん れんぞく せいかい！ みごとだ。`, `${k.n}問連続正解！ 見事だ。`), days: L(`${k.n}にち つづいたな。みごとだ。`, `${k.n}日続いたな。見事だ。`), rank: L(`${TIER_NAME[k.n]}に あがったか。みごとだ。`, `${TIER_NAME[k.n]}に上がったか。見事だ。`), race: L('まえの じぶんを こえたな。みごとだ。', '前の自分をこえたな。見事だ。') }[k.kind]);
const kingNews = () => news.king.length ? `<div class="kingsay">${img('king')}<p><b>${castName('king')}</b>「${kingLine(news.king.at(-1))}」</p></div>` : '';

/* ---- おまけシーン ---- */
const nextFoe = kid => { const n = nextLesson(kid, app.content); return n && FOE_NAME[foeFor(kid, n.les)] ? foeFor(kid, n.les) : null; };
/** 今日の目標に届いた日の、2〜3コマの話と、次の敵の予告。いつでも飛ばせる */
function omake(kid) {
  const scene = sceneFor(app.grade, peekHero(kid).goals), foe = nextFoe(kid), n = scene.length + (foe ? 1 : 0); let i = 0;
  const m = document.createElement('div'); m.className = 'modal omake'; document.body.append(m); const from = document.activeElement;
  const close = () => { m.remove(); removeEventListener('keydown', key); from?.focus?.(); }, key = e => { if (e.key === 'Escape') close(); }; addEventListener('keydown', key);
  const show = () => {
    const s = scene[i], who = s ? castName(s[0]) : L('じかい よこく', '次回予告'), text = s ? s[1] : L(`つぎは 「${FOE_NAME[foe]}」が でて きそうだよ！`, `次は「${FOE_NAME[foe]}」が出てきそうだ！`);
    m.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="${L('おまけ シーン', 'おまけシーン')}"><p class="kicker">${L('おまけ シーン', 'おまけシーン')}　${i + 1} / ${n}</p><div class="koma${s ? '' : ' yokoku'}">${s ? CAST[s[0]].stages ? heroFig(s[0], heroInfoNow(kid, s[0])) : `<span class="hf">${img(s[0])}</span>` : foeFig(foe)}</div><div class="say" aria-live="polite"><b>${who}</b><p>${renderText(text)}</p></div><div class="btns">${i < n - 1 ? `<button class="btn" data-x>${L('とばす', '飛ばす')}</button>` : ''}<button class="btn main" data-n>${i < n - 1 ? L('つぎへ', '次へ') : L('おしまい', 'おしまい')}</button></div></div>`;
    $(m, '[data-x]')?.addEventListener('click', close); const nx = $(m, '[data-n]'); nx.onclick = () => { if (++i < n) show(); else close(); }; nx.focus({ preventScroll: true });
  }; show();
}
const omakeCard = kid => fx() && peekHero(kid).goals ? `<button class="omk" data-omake><span class="pics">${(id => img(art(id, CAST[id].stages && heroInfo(kid, id).stage)))(sceneFor(app.grade, peekHero(kid).goals)[0][0])}</span><span><b>${L('おまけ シーンを みる', 'おまけシーンを見る')}</b><small>${L('すぐ おわるよ', 'すぐ終わるよ')}</small></span>${ICON.play}</button>` : '';

/* ---- ホウルガ王 ---- */
/** 王の挑戦。相手は、いつも自分の前の記録 */
function kingCard(kid) {
  const h = peekHero(kid), t = raceTarget(kid, app.grade), won = h.run.now >= h.run.goal, race = raceStep(kid, app.content), rk = rankGoal(kid, today());
  return `<section class="card king"><div class="kh">${img('king')}<div><h2>${castName('king')}${L('の ちょうせん', 'の挑戦')}</h2><p>「${L('まえの きみを こえて みせよ。', '前の自分をこえてみせよ。')}」${h.wins ? `<span class="wins2">${L('かった かず', '勝った数')} ${h.wins}</span>` : ''}</p></div></div>
    <ul class="plain"><li><span>${L(`${h.run.goal}もん れんぞくで せいかい`, `${h.run.goal}問連続で正解`)}</span><b>${won ? L('かった！', '勝った！') : `${L('いま', '今')} ${h.run.now}`}</b></li><li><span>${L(`${h.days.goal}にち つづける`, `${h.days.goal}日続ける`)}</span><b>${L('いま', '今')} ${h.days.now}</b></li>${rk ? `<li><span>${L(`${SUBJECTS[rk.s].g}を ${TIER_NAME[rk.to]}に する`, `${SUBJECTS[rk.s].n}を${TIER_NAME[rk.to]}にする`)}</span><b>${L(`あと ${rk.left}`, `あと${rk.left}`)} RP</b></li>` : ''}</ul>
    ${race ? `<button class="btn wide" data-act="race">${ICON.calc}${L('けいさん しょうぶ（5もん）', '計算勝負（5問）')}</button><p class="small">${t ? L(`まえの じぶんは 1もん ${t}びょう`, `自分の記録は1問 ${t}秒（まちがいは10秒足す）`) : L('まず じぶんの きろくを つくろう。', 'まず自分の記録を作ろう。まちがいは10秒足すよ。')}</p>` : ''}</section>`;
}
const racePlan = kid => { const s = raceStep(kid, app.content); return s && { free: true, race: true, date: today(), i: 0, steps: [{ ...s, done: 0, asked: [], res: [] }] }; };

/* ---- ヒーローの画面 ---- */
view('heroes', (el, { show } = {}) => {
  const kid = app.kid, gold = goldInfo(kid, today()).on, card = id => {
    const i = heroInfoNow(kid, id), c = CAST[id], up = id !== HELPER && gold;
    return `<section class="card hcard" data-h="${id}" style="--c:${c.c}"><div class="hpic">${show === id ? battle(kid, { hero: id, foe: 'kazu', act: 'hit', from: 1, to: .4, big: true }) : heroFig(id, i)}</div><div class="hinf"><h2>${c.n}　<small>Lv ${i.lv}</small></h2><p class="stg">${[1, 2, 3].map(n => `<i class="${n <= i.stage ? 'on' : ''}">★</i>`).join('')} ${stageName(id, i.stage)}</p>${xpBar(i)}<p class="small">${i.stage < 3 ? L(`Lv ${STAGE_LV[i.stage]}で しんか`, `Lv ${STAGE_LV[i.stage]}で進化`) : L('さいごの すがた', '最終の姿')}</p><p>${L(c.g1, renderText(c.g5))}</p>
      ${up ? `<p class="small">${L('こんげつの ブースト', '今月のブースト')} <b>${i.boost}</b> / 4</p>` : ''}
      <div class="btns"><button class="btn" data-act="try" data-id="${id}">${L('わざを みる', 'わざを見る')}</button>${up ? `<button class="btn main" data-act="gold">${ICON.bolt}${L('ゴールドで ブースト', 'ゴールドでブースト')}</button>` : ''}</div></div></section>`;
  };
  el.innerHTML = `${top(L('ヒーロー', 'ヒーロー'))}<div class="page"><div class="hhead"><p class="small">${gold ? L('レベルは べんきょうで、ブーストは ゴールドで あがるよ。もんだいは かわらないよ。', 'レベルは勉強で、ブーストはゴールドで上がる（問題は変わらない）。') : L('べんきょうすると レベルが あがるよ。もんだいは かわらないよ。', '勉強するとレベルが上がる（問題は変わらない）。')}</p></div><div class="hgrid">${teamFor(app.grade).map(card).join('')}</div></div>`;
  if (show) el.querySelector(`[data-h="${show}"]`)?.scrollIntoView({ block: 'center' });
  acts(el, { back: () => go('home'), try: b => { const id = b.dataset.id; $(el, `[data-h="${id}"] .hpic`).innerHTML = battle(kid, { hero: id, foe: 'kazu', act: 'hit', from: 1, to: .4, big: true }); play('hit', { id }, .1); }, gold: () => go('gold') });
});

return { fx, castName, heroPic, news, heroInfoNow, facePic, heroFig, evoNews, evoScene, foeFig, battle, bossTeam, isTeam, levelNews, kingLine, kingNews, nextFoe, omake, omakeCard, kingCard, racePlan };
})();
const mjs_core_high_js = (() => {
// ハイレベル：その月の分が全部終わった後に出る、むずかしい問題の組。1つ＝応用（level 3）5問（12/28 に3問から変えた。すぐ終わって稼げないように、普通の1回より少し長く）。
//   クリアの決まり：全問を自分の力で正解。ヒントは出ない。答え直しは、1つの組の中で1回だけ。できなかった組は、別の日にまた挑戦できる。クリアするまで正解は見せず、考え方だけを出す（丸暗記でクリアできないように）。まちがえた問題は、ふつうの復習にも出さない（log.js）
//   組は問題の並びから決まるので、どの端末でも同じ番号になる。同じ組のごほうびは1回だけ（gold.js）
const { learnt, unitDone, wrap, monthPart } = mjs_core_path_js;
const { shape, thinOf, isNew, isTry, NEW_TO } = mjs_core_year_js;
const { gradeOf, addDays } = mjs_core_dates_js;
const { usable } = mjs_core_content_js;
const { reached, capFor, goldMonths } = mjs_core_gold_js;

const HIGH_N = 5, HIGH_KINDS = ['number', 'choice', 'multi', 'order', 'match', 'kana', 'listen'];
/** 1つの単元の組。計算の自動問題・記述・漢字の書き取りは、力をはかりにくいので使わない。5問に足りない余りは使わない */
function highSets(unit) { const l = unit.practice.filter(q => q.level === 3 && !q.generator && HIGH_KINDS.includes(q.type)); return Array.from({ length: Math.floor(l.length / HIGH_N) }, (_, i) => l.slice(i * HIGH_N, i * HIGH_N + HIGH_N)).map(qs => ({ id: qs[0].id, u: unit.unitId, s: unit.subject, keys: qs.map(q => q.key) })); }
/** 今月の分が全部終わったか（ゴールドの4つ目の節目と同じ決まり）。次の月の分へ進むか、ハイレベルをやるかは、子どもが選ぶ（12/28） */
const highOpen = (kid, content, today) => isNew(today) && today.slice(0, 7) <= NEW_TO /* 年度が終わった後は出さない（学年は6年で止まる） */ && content.units.some(u => u.ready && u.grade === gradeOf(kid, today)) /* 問題がまだない学年でも出さない */ && (reached(kid, today.slice(0, 7), today) >= 4 || partStage(kid, content, today.slice(0, 7), today).s >= 4);
/**
 * 月の分の進み → { s 終わった節目 0〜4, n, total, left 次の節目まであと何回, fix まだ直していないまちがいの数 }
 * redo は、問題が新しくなってやり直している単元があり、前にやった分がこの月の節目に入っている時（マップの「あと何回」とずれる）
 * 4つ目は、全部の回が終わり、まちがえたままの問題を直した時。まとめテストが終わったかは progress.js の testDay
 */
function partStage(kid, content, ym, today) {
  const { rows, n, total } = monthPart(kid, content, ym, today), part = (r, n) => Math.min(r.end, Math.max(r.start, n)), redo = rows.some(r => part(r, r.paid) > part(r, r.done.n)); if (!total) return { s: 0, n, total, left: 0, fix: 0, redo };
  let s = Math.min(4, Math.floor(n * 4 / total)), fix = 0;
  if (s === 4) {
    const all = new Set(rows.map(r => r.unit.unitId));
    fix = Object.entries(kid.q).filter(([k, r]) => { return r.bad && r.due <= today && all.has(content.question(k)?.unitId); }).length; if (fix) s = 3;
  }
  return { s, n, total, left: s < 4 && !fix ? Math.ceil(total * (s + 1) / 4) - n : 0, fix, redo };
}
/** 今月の回数は全部終わったのに、まだ直していないまちがいの数（直すまで、4つ目の節目に着かない）。map は今月のマップ */
const fixLeft = (kid, content, map, today) => isNew(today) && !map.left ? partStage(kid, content, today.slice(0, 7), today).fix : 0;
/**
 * 節目に着いたのに、まだ記録していないもの → 残す記録（reach）の一覧
 * 過ぎた月は、その月の終わりの日までの記録で着いていた分だけ（2台の記録が後からそろった時）。asOf(日) は、その日までの記録だけを当てはめた子
 */
function newSteps(kid, content, today, asOf) {
  if (!isNew(today)) return []; const out = [], now = today.slice(0, 7);
  for (const ym of goldMonths(now)) { const old = reached(kid, ym, today); if (old >= 4) continue; let { s } = partStage(kid, content, ym, today); if (s <= old) continue;
    if (ym < now) { const end = addDays(addDays(ym + '-28', 7).slice(0, 7) + '-01', -1); s = asOf ? partStage(asOf(end), content, ym, end).s : 0; if (s <= old) continue; }
    out.push({ act: 'reach', ym, s, c: capFor(kid, ym, today), ...(ym < now ? { in: 1 } : {}), old });
  }
  return out;
}
const tried = (kid, h, today) => h.keys.some(k => kid.q[k]?.last === today);
/** 資料から作り直し、質の検査をした単元か（全部の問題を新しくした時に version が上がる）。前からの単元は 1 のまま */
const checked = u => u.version > 1;
/** 出せる組：まなぶ・れんしゅうが終わった今の学年の単元から。お試しシーズンは、月の分に入らない12月までの単元（学校で習いずみ）からも出すが、質の検査をしていない古い単元は使わない。ちょうせん等で先に答えを見た問題の入った組は出さない。今日やった組とクリアした組は出さない。初めての問題・最近の単元・まだやっていない教科を先に */
function highList(kid, content, today) {
  const done = kid.high || {}, last = kid.days[today]?.les?.findLast(l => l.k === 'high')?.s;
  return highUnits(kid, content, today).flatMap((u, i) => highSets(u).map(h => ({ ...h, w: h.keys.filter(k => kid.q[k]).length * 100 + (h.s === last ? 50 : 0) - i }))).filter(h => !h.keys.some(k => done[k]) /* 3問の時にクリアした組の問題が入っていたら出さない */ && !tried(kid, h, today) && !h.keys.some(k => kid.seen3?.[k])).sort((a, b) => a.w - b.w);
}
const absAt = (g, day) => (g - 1) * 12 + (+day.slice(5, 7) + 8) % 12;
/** ハイレベルを出せる単元 */
function highUnits(kid, content, today) {
  const g = gradeOf(kid, today), at = absAt(g, today), units = learnt(kid, content, today).filter(u => u.grade === g && (!isTry(today) || checked(u))).filter(u => { if (isTry(today) && !u.thinTry) return true; const d = unitDone(kid, u, today), s = shape(u, today); return d.learn >= s.learn.length && d.drill >= s.drill.length; });
  return [...units, ...usable(content, g, today).highs.filter(u => u.grade === g && Math.min(...u.abs) <= at)]; // ハイレベル専用の単元は、その月から
}
/**
 * 親の画面に出す、まだクリアしていない回数 → { now 今出せる分（今日やって、できなかった分も入れる）, months:[{ ym, g, n }] その月に新しく出る分（今月は、これから単元を終えると出る分）, soon 今月までの合計 }
 * これからの分は見こみ：単元の終わりの月に入れる。先に答えを見た問題の入った組と、質の検査をしていない古い単元は数えない。4月からは次の学年の分
 */
function highLeft(kid, content, today) {
  const used = new Set(), out = [], ok = h => !used.has(h.id) && !h.keys.some(k => kid.high?.[k] || kid.seen3?.[k]), take = l => { let n = 0; for (const u of l) for (const h of highSets(u)) if (ok(h)) { used.add(h.id); n++; } return n; };
  const now = take(highUnits(kid, content, today));
  for (let ym = today.slice(0, 7); ym <= NEW_TO; ym = addDays(ym + '-28', 7).slice(0, 7)) {
    const day = ym === today.slice(0, 7) ? today : ym + '-15', g = gradeOf(kid, day), at = absAt(g, day), n = take([...learnt(kid, content, day).filter(u => u.grade === g && checked(u) && Math.max(...(thinOf(u, day)?.abs || [0])) <= at), ...usable(content, g, day).highs.filter(u => u.grade === g && Math.min(...u.abs) <= at)]);
    out.push({ ym, g, n });
  }
  return { now, months: out, soon: now + (out[0]?.n || 0) };
}
function highPlan(kid, content, today, h = highList(kid, content, today)[0]) { return h ? { ...wrap(kid, content, today, { k: 'high', u: h.u, s: h.s }, [{ kind: 'high', keys: h.keys, count: h.keys.length }]), high: h.id } : null; }
/** 答えの結果 → クリアしたか。res は 'ok' 1回で正解 / 'hint' 答え直して正解 / 'ng' */
const highClear = (res, n = HIGH_N) => res.length === n && res.every(r => r === 'ok' || r === 'hint') && res.filter(r => r === 'hint').length <= 1;

return { HIGH_N, highSets, highOpen, partStage, fixLeft, newSteps, highList, highLeft, highPlan, highClear };
})();
const mjs_ui_gold_js = (() => {
// かしコインゴールド・ブースト・ハイレベルの画面：ホームの札、レッスンの終わりの知らせ、子のゴールドの画面、親の承認と金額。決まりは core/gold.js・boost.js・high.js
const { AUTO } = mjs_core_bank_js;
const { play } = mjs_ui_sfx_js;
const { book, app, store, save, emit, emitPool, settle, view, go, L, acts, today, modal, toast, $, parentOnly } = mjs_ui_app_js;
const { ICON, top, pic, mascot } = mjs_ui_art_js;
const { heroFig, heroInfoNow, castName } = mjs_ui_battle_js;
const { esc } = mjs_core_text_js;
const { PARENTS, replay, dayOf } = mjs_core_log_js;
const { powerTeam, goldInfo, goldSigns, goldAsks, stepYen, highPrice, canBack, askTrouble, monthCap, capFor, yearFor, boostOf, YEAR_MAX, STEPS, goldBar } = mjs_core_gold_js;
const { restOf, poolLow, HIGH_MAX, POOL_MAX, HIGH_STEPS } = mjs_core_pool_js;
const { partStage, highOpen, HIGH_N, highList, newSteps } = mjs_core_high_js;
const { boostKind, BOOST_FORM } = mjs_core_boost_js;
const { NEW_FROM, NEW_TO, YEAR_FROM, TRY_MONTHS, isNew, isTry } = mjs_core_year_js;
const { subjectsFor } = mjs_core_content_js;
const { prizeFor, prizeSum, heldDays, PRIZE_DAYS, PRIZE_MAX, PRIZE_EXAMPLE } = mjs_core_prize_js;
const { TIER_NAME, rankInfo } = mjs_core_rank_js;
const { addDays, gradeOf } = mjs_core_dates_js;

/** 金塊か金のコイン */
const goldPic = bar => pic(bar ? 'ingot' : 'gold-coins', 'gd');
const N = n => n.toLocaleString('ja-JP'), yen = n => `${N(n)}${L('えん', '円')}`, NAME = 'かしコインゴールド', sm = d => `${+d.slice(5, 7)}/${+d.slice(8)}`, mon = ym => `${+ym.slice(5, 7)}${L('がつ', '月')}`;
const bar = (n, max) => `<span class="track gdt"><i style="width:${max ? Math.min(100, n / max * 100) : 0}%"></i></span>`;
const kindName = ym => { const k = boostKind(ym); return L(`${k.n} ブースト`, `${k.k}のブースト`); };

/** 節目1つで強化できる回数（教科の数） */
const subs = grade => subjectsFor(grade).length;

/** この端末の前の記録のうち、一番後の時刻 */
const lastAt = kid => book.log.events(kid.id).filter(e => e.dev === store.state.device).at(-1)?.at;
/** その日までの記録だけを当てはめた子。記録がふえていなければ、前に作ったものを使う */
const olds = new Map();
function asOf(kid, day) { const l = book.log.events(kid.id).filter(e => dayOf(e) <= day), id = `${kid.id}.${day}`, o = olds.get(id); if (o?.n === l.length) return o.k; const k = replay(kid.id, l); olds.set(id, { n: l.length, k }); return k; }
/** 節目に着いていたら、記録に残す（子の端末だけ）。返り値は、新しく着いた節目 [{ ym, k, yen }] */
function goldCheck(kid) {
  const out = []; if (parentOnly) return out;
  for (const { old, ...e } of newSteps(kid, app.content, today(), d => asOf(kid, d))) { emit(kid, 'gold', e); for (let k = old + 1; k <= e.s; k++) out.push({ ym: e.ym, k, yen: stepYen(e.c, k) }); }
  return out;
}
/** クリアした分の額が決まるのを、少しだけ待つ（つないでいる時）。決まらなければ「確認中」のまま。後で決まったら、ホームに出る */
async function highDone(kid, r) {
  if (!r.high?.y) return; const find = () => kid.pool.got.find(x => x.ref === r.high.ref), end = Date.now() + 5000;
  for (let i = 0; i < 3 && !find() && store.state.link && Date.now() < end; i++) { await Promise.race([book.sync.run(), new Promise(f => setTimeout(f, end - Date.now()))]); settle(); }
  const x = find(); r.high.add = x?.y || 0; r.high.wait = !x; if (x && !x.y && !x.dup) r.gift = 1; // 決まる前にプールがなくなった
}
/** レッスンの終わりにふえたゴールド { add, why } */
function goldGot(r) { const s = (r.steps || []).filter(x => x.yen), add = s.reduce((t, x) => t + x.yen, 0) + (r.high?.add || 0); return add ? { add, steps: s, high: r.high } : null; }
function goldNews(kid, r) {
  const g = goldGot(r); if (!g) return r.fast ? `<p class="small">${L('つぎは もんだいを よんでから こたえよう。いまの かいは マップに すすまないよ。ゆっくりで いいよ。', '次は問題をよく読んでから答えよう。急いで押しただけの回は、マップに数えないよ。')}</p>` : '';
  const why = [...g.steps.map(s => L(`${mon(s.ym)}の ふしめ ${s.k}`, `${mon(s.ym)}の節目 ${s.k}`)), ...(g.high?.add ? [L('ハイレベル クリア', 'ハイレベル、クリア')] : [])];
  return `<div class="rknews gdnews">${goldPic(goldBar(g.add))}<p>＋${yen(g.add)}<small>${why.join('・')}</small></p></div>`;
}
/** レッスンの終わり：えらぶ番と、ハイレベルが開いた知らせ */
function stepNews(kid, r) {
  const i = goldInfo(kid, today()), open = i.on && i.now.parts.some(p => p.st === 'open' && p.yen), done = (r.steps || []).some(s => s.k === STEPS && s.ym === i.now.ym);
  return `${r.high?.wait ? `<p class="lead">${WAITING()}</p>` : r.gift ? `<p class="lead">${L('いまは ゴールドの ない ハイレベルだったよ。クリア すごい！', '今はゴールドなしのハイレベル。それでもクリア、すごい！')}</p>` : ''}${open || i.power.left ? `<div class="gdturn"><p><b>${L('きみが えらぶ ばん！', '選ぶ番だよ！')}</b> ${open ? L('もらう？ ブーストする？', 'もらう？ それともブーストする？') : L('だれを ブーストする？', 'だれをブーストする？')}</p><button class="btn main" data-choose>${ICON.bolt}${L('えらびに いく', '選びに行く')}</button></div>` : ''}${done ? `<p class="lead">${highOpen(kid, app.content, today()) ? L('こんげつの ぶん、ぜんぶ おわり！ ハイレベルが ひらいたよ！', '今月の分、全部終わり！ ハイレベルが開いた！') : L('こんげつの ぶん、ぜんぶ おわり！ つぎは しあげの ふくしゅうだよ。', '今月の分、全部終わり！ 次は仕上げの復習だよ。')}</p>` : ''}`;
}
/** ホームの札。親が金額を入れるまでは出さない */
function goldCard(kid) {
  const i = goldInfo(kid, today()); if (!i.on || !(i.now.cap || i.now.sum || i.pool || i.wait)) return ''; const open = i.now.parts.some(p => p.st === 'open' && p.yen); // 4月に本番の金額を入れるまでも出ない
  const left = i.power.left, t = open ? L('きみが えらぶ ばん！', '選ぶ番だよ！') : left ? L(`あと ${left}かい ブースト できるよ！`, `あと${left}回ブーストできるよ！`) : i.pool ? L(`${yen(i.pool)}を まとめて もらえるよ`, `${yen(i.pool)}をまとめてもらえるよ`) : i.wait ? L('キッズバンクを ひらいてね', 'キッズバンクを開いてね') : L(`こんげつ ${yen(i.now.sum)}`, `今月 ${yen(i.now.sum)}`);
  return `<button class="card heroes gdcard${open || left || i.pool ? ' call' : ''}" data-act="gold">${goldPic(goldBar(i.now.sum || i.pool))}<span><b>${NAME}</b><small>${t}</small>${i.now.cap ? useBar(i.power) : ''}</span></button>`;
}
/** ブーストの段（4つのいなずま） */
const pips = n => `<span class="pips" role="img" aria-label="${L('ブースト', 'ブースト')} ${n} / ${STEPS}">${Array.from({ length: STEPS }, (_, k) => `<i class="${k < n ? 'on' : ''}">${ICON.bolt}</i>`).join('')}</span>`;

/** 今月のブーストの回数（全員マックスまで） */
const useBar = p => { const t = p.total || subs(app.grade) * STEPS; return `<span class="gduse" role="img" aria-label="ブースト ${p.used} / ${t}">${ICON.bolt}<b>${p.used}</b> / ${t}</span>`; };

/* ---- ハイレベル ---- */
const WAITING = () => L('ゴールドは いま かくにんちゅうだよ。きまったら ここに でるよ。', 'ゴールドは確認中だよ。決まったら画面に出るよ。');
/** プールの残り。2人で1つの時も、出すのは残りだけ（だれが取ったかは出さない）。前に見た時から減っていたら、前の数も出す */
function poolLine(kid) {
  const p = kid.pool; if (!p?.put) return ''; const seen = store.state.poolSeen ||= {}, was = seen[kid.id]; if (was !== p.rest) { seen[kid.id] = p.rest; save(); }
  return `<div class="hipool"><p><span>${L('ハイレベルの ゴールド', 'ハイレベルのゴールド')}${p.mode === 'one' ? `<small>${L('ふたりで 1つ', '2人で1つ')}</small>` : ''}</span><b>${L('あと', '残り')} ${was > p.rest ? `<s>${N(was)}</s> → ` : ''}${yen(p.rest)}</b></p>${bar(p.rest, p.mode === 'one' ? p.put : Math.max(p.rest, was || 0))}</div>`;
}
/** 1つの額（ゴールドがない時は、かわりのごほうび）と、プールの残り */
function highTag(kid) {
  const T = today(), ym = T.slice(0, 7), i = goldInfo(kid, T), p = highPrice(kid, ym, i.power), h = i.now.high;
  return `<p class="hitag">${p.now ? `${L('クリアで', 'クリアで')} <b>${yen(p.now)}</b>` : `<b class="no">${L('いまは ゴールドなし', '今はゴールドなし')}</b><span>${L('ちょうせんは できるよ', '挑戦はできるよ')}</span>`}${h.yen ? `<small>${L(`こんげつ もらえる ぶん ${yen(h.yen)}`, `今月たまった分 ${yen(h.yen)}`)}</small>` : ''}</p>${h.wait ? `<p class="small">${WAITING()}</p>` : ''}${poolLine(kid)}`;
}
/** ホームとマップの札。今月の分とまちがい直しが終わると出る */
function highCard(kid) {
  const T = today(); if (!isNew(T) || !highOpen(kid, app.content, T)) return ''; const n = highList(kid, app.content, T).length, i = goldInfo(kid, T), can = i.on && canBack(i).length;
  return `<section class="card hicard"><div class="hih">${ICON.bolt}<div><h2>${L('ハイレベル', 'ハイレベル')}</h2><p class="small">${L(`むずかしい ${HIGH_N}もん。ぜんぶ できたら クリア！`, `難しい${HIGH_N}問。全部できたらクリア！`)}</p></div></div>${highTag(kid)}${n ? `<button class="btn main big wide" data-act="high">${L('ちょうせんする', '挑戦する')}</button>` : `<p>${L('いま できる ぶんは ぜんぶ やったよ。また こんど！', '今できる分は全部やったよ。また今度！')}</p>`}${can ? `<button class="btn wide" data-act="gold">${ICON.back}${L('ゴールドを もどして ブースト', 'ゴールドをもどしてブースト')}</button>` : ''}</section>`;
}

/** 「はじめからにする」の後、子に1回だけ伝える（この端末で1回） */
function freshIntro(kid) {
  const seen = store.state.freshSeen ||= {}; if (!kid.fresh || seen[kid.id] === kid.fresh) return false; seen[kid.id] = kid.fresh; save();
  modal(`${mascot('cheer', kid.color)}<h2>${L('さいしょから スタート！', '最初からスタート！')}</h2><p>${L('べんきょうも ヒーローも、ここから あたらしく はじまるよ。', '勉強もヒーローも、ここから新しく始まるよ。')}</p><p>${L('もらえるのは ゴールドだけに なったよ。ゴールドで、すきな ヒーローを ブースト できるよ。', 'もらえるのはゴールドだけになったよ。ゴールドで、好きなヒーローをブーストできるよ。')}</p>`, [{ t: L('わかった！', 'わかった！'), v: 0, cls: 'main' }]); return true;
}
/** 前の版で学習していた子に、月の量が変わったことを1回だけ伝える（この端末で1回） */
function lightIntro(kid) {
  const seen = store.state.lightSeen ||= {}; if (!isTry(today()) || !kid.v4 || seen[kid.id]) return false; seen[kid.id] = today(); save();
  modal(`${mascot('cheer', kid.color)}<h2>${L('こんげつの りょうが かるく なったよ！', '今月の量が軽くなったよ！')}</h2><p>${L('へいじつに すこしずつ やれば、つきの ぶんが おわるよ。どようび、にちようびは おやすみで いいよ。', '平日に1日10〜15分くらいで、月の分が終わる量だよ。土日は休んでOK。')}</p><p>${L('いままで やった ぶんは、そのまま のこって いるよ。', '今までにやった分は、そのまま残っているよ。')}</p>`, [{ t: L('わかった', 'わかった'), v: 1, cls: 'main' }]); return true;
}
/* ---- ブーストがきれた ---- */
/** 月が替わって初めてホームを開いた時の、短い場面。この端末で1回だけ */
function boostEnd(kid) {
  const T = today(); if (!isNew(T) || freshIntro(kid)) return; const last = addDays(T.slice(0, 7) + '-01', -1).slice(0, 7), seen = store.state.boostSeen ||= {}; if (last < NEW_FROM || seen[kid.id] >= last) return; const i = goldInfo(kid, T), by = Object.entries(i.months.find(m => m.ym === last)?.power.by || {}).sort((a, b) => b[1] - a[1]); seen[kid.id] = last; save(); if (!by.length) return;
  const [id, lv] = by[0], h = heroInfoNow(kid, id);
  modal(`<div class="bend" style="--hc:${boostKind(last).c}"><span class="was">${heroFig(id, { ...h, boost: lv, ym: last })}</span><span class="now">${heroFig(id, { ...h, boost: 0 })}</span></div><h2>${L('ブーストが きれた！', 'ブーストがきれた！')}</h2><p>${L(`${mon(last)}の ${kindName(last)}は おしまい。${by.map(([h]) => castName(h)).join('、')}は、いつもの すがたに もどったよ。`, `${mon(last)}の${kindName(last)}は終わり。${by.map(([h]) => castName(h)).join('、')}は、いつもの姿にもどったよ。`)}</p><p>${L(`こんげつは ${kindName(T)}！`, `今月は「${kindName(T)}」だ！`)}</p>${i.pool ? `<p class="lead">${L(`ためた ぶんと あわせて ${yen(i.pool)}を もらえるよ。`, `ためた分など、合わせて${yen(i.pool)}をもらえるよ。`)}</p>` : ''}`, [{ t: L('とじる', '閉じる'), v: 0, cls: i.pool ? '' : 'main' }, ...(i.pool ? [{ t: L('ゴールドを みる', 'ゴールドを見る'), v: 1, cls: 'main' }] : [])]).then(v => { if (v) go('gold'); });
}

/* ---- 子のゴールドの画面 ---- */
const ASK = { wait: () => L('キッズバンクを ひらくと はいるよ', 'キッズバンクを開くと入るよ'), ok: () => L('いいよ！ もうすぐ キッズバンクに はいるよ', '承認されたよ。もうすぐキッズバンクに入るよ'), paid: () => L('キッズバンクに はいったよ', 'キッズバンクに入金ずみ'), no: () => L('こんかいは みおくり。ゴールドは もどったよ', '今回は見送り。その分は元に戻ったよ') };
const BACK = { wait: () => L('キッズバンクを ひらくと もどるよ', 'キッズバンクを開くともどるよ'), ok: () => L('いいよ！ もどした ぶんで ブースト できるよ', '承認されたよ。もどした分でブーストできる！'), paid: () => L('いいよ！ もどした ぶんで ブースト できるよ', '承認されたよ。もどした分でブーストできる！'), no: () => L('こんかいは みおくり。そのままだよ', '今回は見送り。もらった分はそのまま') };
const itemName = k => k === 'old' ? L('まえに ためた ぶん', '前にためた分') : k.endsWith('h') ? L(`${mon(k)}の ハイレベル`, `${mon(k)}のハイレベル`) : L(`${mon(k)}の ふしめ ${k.at(-1)}`, `${mon(k)}の節目${k.at(-1)}`);
const PART = { lock: () => L('まだ', 'まだ'), open: () => L('えらぶ', '選ぶ'), keep: () => L('ためた', 'ためた'), wait: () => L('キッズバンクへ', 'キッズバンクへ'), got: () => L('もらった', 'もらった'), coming: () => L('もどす へんじまち', 'もどす返事待ち') };
view('gold', el => {
  const kid = app.kid, T = today(), ym = T.slice(0, 7); goldCheck(kid); const i = goldInfo(kid, T); if (!i.on) { queueMicrotask(() => go('home')); return; }
  const x = i.now, p = x.cap ? partStage(kid, app.content, ym, T) : null, open = x.parts.filter(p => p.st === 'open' && p.yen), pick = open[0], pw = i.power, sub = subs(app.grade), total = pw.total || sub * STEPS, team = powerTeam(pw.n || sub), id = team.find(h => (pw.by[h] || 0) < STEPS) || team[0], h = heroInfoNow(kid, id), k = boostKind(ym), price = n => highPrice(kid, ym, { used: n, total }).y, hw = x.high.wait, back = canBack(i), coming = x.parts.some(p => p.st === 'coming'), canAsk = pick && pick.yen <= i.room && i.left >= pick.yen;
  const next = p && (x.s >= STEPS ? L('こんげつの ぶん、ぜんぶ おわり！', '今月の分、全部終わり！') : p.fix ? L(`あとは まちがいなおし ${p.fix}もん。なおすと さいごの ふしめだよ。`, `あとはまちがい直し${p.fix}問。直すと最後の節目！`) : L(`つぎの ふしめまで あと ${Math.max(1, p.left)}かい`, `次の節目まであと${Math.max(1, p.left)}回`));
  const row = i.asks.map(a => ({ ...a, S: a.t === 'back' ? BACK : ASK }));
  el.innerHTML = `${top(NAME)}<div class="page narrow gdpage" style="--bc:${k.c};--bs:${k.s}">
    ${i.pool ? `<section class="card gdpool"><div class="gdrow">${goldPic(goldBar(i.pool))}<div><p class="kicker">${L('まとめて もらえるよ', 'まとめてもらえるよ')}</p><p class="big2">${yen(i.pool)}</p></div></div><ul class="plain">${Object.entries(i.lump).map(([k, v]) => `<li><span>${v < 0 ? L('まえに おおく もらった ぶん', '前に多くもらった分') : itemName(k)}</span><b>${yen(v)}</b></li>`).join('')}</ul><button class="btn main wide" data-act="lump">${L('まとめて もらう', 'まとめてもらう')}</button></section>` : ''}
    ${x.cap ? `<section class="card"><h2>${L(`${mon(ym)}の ゴールド`, `${mon(ym)}のゴールド`)}　<small>${L(`ぜんぶで ${yen(x.cap)}`, `全部で${yen(x.cap)}`)}</small></h2><ol class="gdsteps">${x.parts.map(p => `<li class="${p.st}"><i>${p.st === 'lock' ? p.k : p.st === 'keep' ? ICON.bolt : p.st === 'open' ? '！' : ICON.check}</i><b>${yen(p.yen)}</b><small>${PART[p.st]()}</small></li>`).join('')}</ol>${bar(p.n, p.total)}<p class="small">${next}</p>${x.parts.some(p => p.rest && p.rest < p.yen) ? `<p class="small">${L(`とちゅうまで お金に かえた ふしめの のこり ${yen(x.parts.reduce((t, p) => t + (p.rest < p.yen ? p.rest : 0), 0))}は、キッズバンクで かえられるよ。`.replace('お金', 'おかね'), `途中までお金にかえた節目の残り${yen(x.parts.reduce((t, p) => t + (p.rest < p.yen ? p.rest : 0), 0))}は、キッズバンクでかえられるよ。`)}</p>` : ''}${x.s < STEPS ? `<p class="small">${L(`${mon(ym)}の うちに ついた ふしめの ぶんが もらえるよ。`, `${mon(ym)}のうちに着いた節目の分がもらえるよ。`)}</p>` : ''}${p.redo ? `<p class="small">${L('もんだいが あたらしく なったよ。まえに やった ぶんも、ふしめに はいって いるよ。', '問題が新しくなった単元があるよ。前にやった分も、節目に入っているよ。')}</p>` : ''}</section>` : ''}
    ${hw ? `<p class="card small">${WAITING()}</p>` : ''}${pick ? `<section class="card gdpick"><h2>${L(`ふしめ ${pick.k}！ どっちに する？`, `節目${pick.k}！ どちらにする？`)}</h2><div class="gdtwo"><button class="gdopt" data-act="take" ${canAsk ? '' : 'disabled'}>${goldPic(goldBar(pick.yen))}<b>${L('もらう', 'もらう')}</b><span>${yen(pick.yen)}</span><small>${L('いま おこづかいに する', '今、おこづかいにする')}</small></button><button class="gdopt boost" data-act="keep"><span class="gdhero">${heroFig(id, { ...h, boost: Math.min(STEPS, h.boost + 1) })}</span><b>${L('ブーストする', 'ブーストする')}</b><span>${ICON.bolt}＋${sub}${L('かい', '回')}</span><small>${L('ためて、あとで もらう', 'ためて、後でもらう')}</small></button></div><p class="small">${L(`どっちでも、${yen(pick.yen)}は きみの もの。ブーストした ぶんは、こんげつの ぶんを ぜんぶ おわらせると、まとめて もらえるよ。`, `どちらを選んでも、${yen(pick.yen)}は君のもの。ブーストした分は、今月の分を全部終わらせると、まとめてもらえるよ（終わらなかった時は、次の月に、着いた節目の分だけ）。`)}</p></section>` : ''}
    ${x.cap ? `<section class="card gdboost" data-used="${pw.used}" data-left="${pw.left}"><h2>${L(`${kindName(ym)}`, `今月は「${kindName(ym)}」`)}　${useBar(pw)}</h2>${pw.left ? `<p class="gdleft"><b>${L(`あと ${pw.left}かい！ だれを ブーストする？`, `あと${pw.left}回！ だれをブーストする？`)}</b></p>` : ''}${price(0) ? `<p>${L('ハイレベル 1つの ゴールド', 'ハイレベル1つのゴールド')}　<b>${yen(price(pw.used))}</b>${pw.left ? ` → <b>${yen(price(pw.used + 1))}</b>` : ''}<br><small>${L(`ぜんいん マックスで ${yen(price(total))}。だれを ブーストしても、あがる がくは おなじ。`, `全員マックスで${yen(price(total))}。だれをブーストしても、上がる額は同じ。`)}</small></p>` : ''}<div class="gdteam">${team.map(t => { const f = heroInfoNow(kid, t), n = pw.by[t] || 0; return `<div class="gdm"><span>${heroFig(t, f)}</span><b>${castName(t)}</b>${pips(n)}${n >= STEPS ? `<small class="max">${L('マックス！', 'マックス！')}</small>` : pw.left ? `<button class="btn main" data-act="pow" data-h="${t}" aria-label="${castName(t)} ${L('を ブースト', 'をブースト')}">${ICON.bolt}${n + 1}${L('へ', 'へ')}</button>` : ''}</div>`; }).join('')}</div>${pw.left || pw.used ? '' : `<p>${L('ふしめで「ブーストする」を えらぶと、ヒーローを ブースト できるよ。', '節目で「ブーストする」を選ぶと、ヒーローをブーストできるよ。')}</p>`}<details><summary>${L('すがたを ぜんぶ みる', '姿を全部見る')}</summary><div class="gdforms">${[0, 1, 2, 3, 4].map(n => `<figure><span>${heroFig(id, { ...h, boost: n })}</span><figcaption>${n ? `${ICON.bolt}${n}<small>${L(...BOOST_FORM[n - 1])}</small>` : L('いつも', 'いつも')}</figcaption></figure>`).join('')}</div></details><p class="small">${L('つきが かわると、いつもの すがたに もどるよ。そだてた レベルは なくならないよ。', '月が替わると、いつもの姿にもどる。育てたレベルはなくならないよ。')}</p></section>` : ''}
    ${back.length || coming ? `<section class="card gdback"><h2>${L('ゴールドを もどす', 'ゴールドをもどす')}</h2><p>${L('こんげつ もらった ゴールドを もどすと、その ぶん ブースト できるよ。もどした ぶんは、こんげつの ぶんを ぜんぶ おわらせると また もらえるよ。', '今月もらったゴールドをもどすと、その分ブーストできる。もどした分は、今月の分を全部終わらせると、またもらえるよ。')}</p>${coming ? `<p>${ASK.wait()}。</p>` : `<div class="btns">${back.map((_, n) => { const l = back.slice(0, n + 1), v = l.reduce((t, p) => t + p.yen, 0); return `<button class="btn" data-act="back1" data-n="${n + 1}">${yen(v)}${L('を もどす', 'をもどす')}　${ICON.bolt}＋${(n + 1) * sub}</button>`; }).join('')}</div>`}</section>` : ''}
    ${row.length ? `<h2>${L('きろく', '記録')}</h2><ul class="gdh">${row.reverse().slice(0, 20).map(a => `<li class="${a.st}"><span>${sm(a.day)}</span><div><b>${a.t === 'back' ? L(`${yen(a.yen)}を もどす`, `${yen(a.yen)}をもどす`) : yen(a.yen)}</b><small>${a.S[a.st]()}</small>${[...a.ok, ...(a.st === 'no' ? a.no : [])].filter(d => d.text).map(d => `<small>${PARENTS[d.who]}「${esc(d.text)}」</small>`).join('')}</div></li>`).join('')}</ul>` : ''}
    <p class="small">${app.prize.y ? L('ランクの おいわいも、この ゴールドとは べつ。「ランク」で みられるよ。', 'ランクのお祝いも、このゴールドとは別。「ランク」の画面で見られるよ。') : ''}</p></div>`;
  let busy = false; const once = f => async b => { if (busy) return; busy = true; try { await f(b); } finally { busy = false; } }, ask = (html, t) => modal(html, [{ t: L('やめる', 'やめる'), v: false }, { t, v: true, cls: 'main' }]), fresh = () => goldInfo(app.kid, today()), again = () => go('gold');
  acts(el, {
    back: () => go('home'),
    take: once(async () => { if (!await ask(`${goldPic(goldBar(pick.yen))}<h2>${L(`${yen(pick.yen)} もらう？`, `${yen(pick.yen)}をもらう？`)}</h2><p>${L('キッズバンクを ひらくと、おかねに なるよ。この ふしめの ぶんは、ブースト できないよ。', 'キッズバンクを開くと、お金になるよ。この節目の分は、ブーストには使えない。')}</p>`, L('もらう', 'もらう'))) return; const n = fresh(), q = n.now.parts.find(p => p.id === pick.id); if (q?.st === 'open' && q.yen && q.yen <= n.room) { emit(app.kid, 'gold', { act: 'ask', yen: q.yen, items: { [q.id]: q.yen } }); play('gold'); } again(); }),
    keep: once(async () => { if (!await ask(`<div class="hpic">${heroFig(id, { ...h, boost: Math.min(STEPS, h.boost + 1) })}</div><h2>${L('ブーストする？', 'ブーストする？')}</h2><p>${L(`${yen(pick.yen)}を ためて、ヒーローを ${sub}かい ブースト できるよ。`, `${yen(pick.yen)}をためて、ヒーローを${sub}回ブーストできるよ。`)}</p>`, L('ブーストする！', 'ブーストする'))) return; const q = fresh().now.parts.find(p => p.id === pick.id); if (q?.st === 'open') { emit(app.kid, 'gold', { act: 'keep', item: q.id, v: 2, n: sub }); play('step'); } again(); }),
    pow: once(async b => { const id = b.dataset.h, p = fresh().power, n = p.by[id] || 0; if (p.left > 0 && n < STEPS) { emit(app.kid, 'gold', { act: 'power', ym: today().slice(0, 7), h: id }); play('boost', { level: n + 1 }); } const y = scrollY; await again(); scrollTo(0, y); }),
    lump: once(async () => { const n = fresh(); if (!n.pool || !await ask(`${goldPic(goldBar(n.pool))}<h2>${L(`${yen(n.pool)} もらう？`, `${yen(n.pool)}をもらう？`)}</h2><p>${L('キッズバンクを ひらくと、おかねに なるよ。', 'キッズバンクを開くと、お金になるよ。')}</p>`, L('もらう', 'もらう'))) return; const m = fresh(); if (m.pool) emit(app.kid, 'gold', { act: 'ask', yen: m.pool, items: m.lump, b: 1 }); again(); }),
    back1: once(async b => { const n = +b.dataset.n, v = back.slice(0, n).reduce((t, p) => t + p.yen, 0); if (!await ask(`<div class="hpic">${heroFig(id, { ...h, boost: Math.min(STEPS, h.boost + 1) })}</div><h2>${L(`${yen(v)}を もどす？`, `${yen(v)}をもどす？`)}</h2><p>${L('キッズバンクを ひらくと おかねが へって、その ぶん ブースト できるよ。', 'キッズバンクを開くとお金がへって、その分ブーストできるよ。')}</p>`, L('おねがいする', '申し込む'))) return; const l = canBack(fresh()).slice(0, n); if (l.length === n) emit(app.kid, 'gold', { act: 'back', yen: l.reduce((t, p) => t + p.yen, 0), items: Object.fromEntries(l.map(p => [p.id, p.yen])), v: 2, n: sub }); again(); }),
  });
});

/* ---- 親の画面 ---- */
const Y = n => `${N(n)}円`, who = l => l.map(d => PARENTS[d.who]).join('・'), ymN = ym => `${+ym.slice(0, 4)}年${+ym.slice(5, 7)}月`;
const freshKid = id => store.state.kids.find(k => k.id === id);
/** 押す前に、もう1人の親の返事が届いていないかを見る。通信がおそい時は待ちすぎない */
const latest = () => Promise.race([book.sync.run(), new Promise(r => setTimeout(r, 8000))]);
const waitCount = kid => goldAsks(kid).filter(a => a.st === 'wait').length;
const what = a => Object.entries(a.items).map(([k, v]) => `${k === 'old' ? '前の版でたまった分' : k.endsWith('h') ? `${+k.slice(5, 7)}月のハイレベル` : `${+k.slice(5, 7)}月の節目${k.at(-1)}`} ${Y(v)}`).join('、');
function signs(kid, T, asks) {
  const since = asks.filter(a => a.st === 'ok' || a.st === 'paid').at(-1)?.day || '', s = goldSigns(kid, T, since), l = [];
  if (s.ahead.length) l.push(`今日より先の日付の学習があります（${s.ahead.slice(0, 5).map(sm).join('、')}）。その分は、まだ金額に入れていません。`);
  if (s.back.length) l.push(`端末の時計が前にもどされた後の学習があります（${s.back.slice(0, 5).map(sm).join('、')}）。`);
  if (s.fast) l.push(`読まずに押しただけに見えるレッスンが${s.fast}回あります。月の分には数えていません。`);
  if (s.many.length) l.push(`1日に10回以上のレッスンをした日があります（${s.many.slice(-5).map(sm).join('、')}）。`);
  return `<div class="gdsign${l.length ? ' some' : ''}"><b>${since ? `${sm(since)}から後の` : ''}気になる所</b>${l.length ? `<ul>${l.map(t => `<li>${t}</li>`).join('')}</ul><p class="small">「記録」で、その日の問題と答えを見られます。</p>` : '<p class="small">見つかっていません。</p>'}</div>`;
}
const TROUBLE = { over: 'たまった分より多いので、承認できません。', month: '月が替わったので、強化には使えません。見送ってください。' };
const PST = { lock: 'まだ', open: '子が選ぶところ', keep: 'ためた（ブースト）', late: '月末にまとめる分', wait: '返事待ち', got: 'もらった', coming: 'もどす申し込み中' };
/** 実物の封筒と合わせるための数。put 入れた合計、t { earned, given, paid } */
const envelope = (put, t, who = '', stay = 0) => `<ul class="plain envl"><li><span>入れた合計</span><b>${Y(put)}</b></li><li><span>子どもが手に入れた分${who}</span><b>${Y(t.earned)}</b></li><li><span>もうわたした分（入金・引いた印）</span><b>${Y(t.paid)}</b></li><li class="sum"><span>封筒に残っているはずの額</span><b>${Y(put - t.paid)}</b></li>${stay ? `<li><span><small>このうち、親のものになった分（その月に終わらなかった分）</small></span><small>${Y(stay)}</small></li>` : ''}${t.given !== t.paid ? `<li><span><small>承認ずみで、まだわたしていない分</small></span><small>${Y(t.given - t.paid)}</small></li>` : ''}</ul>`;
const others = () => store.state.kids.filter(k => !k.gone), nameOf = id => esc(store.state.kids.find(k => k.id === id)?.name || '？');
/** 1回の強化で上がる額（子どもごと。学年で回数がちがう） */
const eachUp = (b, m) => others().map(k => { const g = gradeOf(k, today()), t = subs(g) * STEPS, v = (m - b) / t, r = Math.round(v * 10) / 10; return `<li><span>${esc(k.name)}（小${g}・全部で${t}回）</span><b>1回 ${r === v ? '' : '約'}＋${r}円</b></li>`; }).join('');
/** ハイレベル用のプール。2人で1つの時は、どちらの子の画面にも同じものが出る */
function poolCard(kid) {
  const P = app.pool, S = P.soon, one = S.mode === 'one', T = today(), ks = one ? others() : [kid], h = k => goldInfo(k, T).two.high, l = ks.map(k => ({ k, h: h(k) })), t = l.reduce((a, x) => ({ earned: a.earned + x.h.earned, given: a.given + x.h.given, paid: a.paid + x.h.paid }), { earned: 0, given: 0, paid: 0 }), rest = restOf(S, kid.id), put = one ? S.put : t.earned + rest, waits = ks.reduce((n, k) => n + (k.pool?.wait.length || 0), 0);
  const act = r => r.act === 'price' ? `1つの額 ${Y(r.b)}〜${Y(r.m)}` : `${r.v < 0 ? 'へらした' : '足した'} ${Y(Math.abs(r.v))}${r.to !== 'one' ? `（${nameOf(r.to)}）` : ''}`, D = r => { const d = new Date(r.at); return `${d.getMonth() + 1}/${d.getDate()}`; }, line = r => r.act === 'mode' ? (r.own ? `別々にした（${Object.entries(r.own).map(([k, v]) => `${nameOf(k)} ${Y(v)}`).join('・')}）` : `2人で1つにした（残り ${Y(r.v)}）`) : act(r);
  return `<div class="card gdpoolp"><h2>② ハイレベル用のプール<small>（${one ? '2人で1つ' : esc(kid.name)}）</small></h2><p>残り <b class="big">${Y(rest)}</b></p>${S.put ? bar(rest, Math.max(1, put)) : ''}${!S.put ? '<p>まだ入れていません。ハイレベルは遊べますが、ゴールドは出ません。</p>' : rest <= 0 ? '<p class="warn">なくなりました。ハイレベルのゴールドは出ません。足すと、また出ます。</p>' : poolLow(S, kid.id) ? `<p class="warn">残りが少なくなりました（一番高い額で、あと${Math.max(1, Math.floor(rest / Math.max(1, S.price.m)))}回分くらい）。</p>` : ''}${S.put ? envelope(put, t) : ''}${one && S.put ? `<p class="small">子どもごと（子どもの画面には出ません）</p><ul class="plain">${l.map(x => `<li><span>${esc(x.k.name)}</span><b>${Y(x.h.earned)}<small>（わたした ${Y(x.h.paid)}）</small></b></li>`).join('')}</ul>` : ''}${waits || P.late ? `<p class="small">確認中：${[waits ? `クリア ${waits}つ` : '', P.late ? `プールの設定 ${P.late}件` : ''].filter(Boolean).join('、')}。受け口に届くと決まります。</p>` : ''}
      ${num('gp-add', `足す金額（円）${one ? '' : `・${esc(kid.name)}の分`}`, '', 7)}<div class="btns"><button class="btn main" data-act="gpadd">プールに足す</button><button class="btn" data-act="gpcut">へらす（入れまちがいの直し）</button></div>
      <h3>1つクリアした時の額（2人とも同じ）</h3>${num('gh-b', '強化なしの額（円）', S.price.b, 5)}${num('gh-m', '全員マックスの額（円）', S.price.m, 5)}<ul class="plain gh-each">${eachUp(S.price.b, S.price.m)}</ul><p class="small">今は ${Y(S.price.b)}〜${Y(S.price.m)}。1円より細かい分は、合計してから切り捨てます。変えると、次のハイレベルから使います。</p><div class="btns"><button class="btn" data-act="gprice">この額にする</button></div>
      <h3>プールの分け方</h3><div class="seg sm"><button data-act="gmode" data-v="one" aria-pressed="${one}">2人で1つ</button><button data-act="gmode" data-v="own" aria-pressed="${!one}">別々</button></div><p class="small">${one ? '残りの額は、2人の画面に出ます。だれがいくら手に入れたかは、子どもの画面には出ません。' : 'それぞれの子の画面に、その子の残りだけが出ます。'}切り替えても、手に入れた分と記録は変わりません。</p>
      ${S.log.length ? `<details><summary>プールの記録（${S.log.length}）</summary><ul class="plain gdlog">${[...S.log].reverse().slice(0, 60).map(r => `<li><div>${D(r)}　${line(r)}<br><small>${PARENTS[r.who]}</small></div></li>`).join('')}</ul></details>` : ''}</div>`;
}
/* ---- ③ ランクのお祝い ---- */
const prizeOf = k => prizeFor(app.prize, k, today()), PZ = { cand: 'お祝いの候補', ok: '承認ずみ・わたすのはまだ', paid: 'わたした' }, tierOf = x => `小${x.g}・総合${TIER_NAME[x.t]}`;
/** 封筒でまだ使える額（承認した分を引く） */
const prizeLeft = () => app.prize.put - prizeSum(others().map(k => prizeOf(k).list)).given;
const prizeWait = kid => prizeOf(kid).list.filter(x => x.st === 'cand').length;
function prizeCard(kid) {
  const P = app.prize, { list, next } = prizeOf(kid), t = prizeSum(others().map(k => prizeOf(k).list)), i = rankInfo(kid, 'all', today()), D = d => { const a = new Date(d.at); return `${a.getMonth() + 1}/${a.getDate()} ${PARENTS[d.who]}`; }, y = P.y || PRIZE_EXAMPLE, now = heldDays(kid, today()).since;
  const row = x => `<div class="gdreq" data-ref="${x.ref}"><p><span class="pill">${PZ[x.st]}</span> <b class="big">${Y(x.y)}</b></p><p>${esc(kid.name)}：${tierOf(x)}${x.day ? `を${PRIZE_DAYS}日保てました（${sm(x.day)}）` : ''}</p>${x.st === 'cand' ? `<div class="btns"><button class="btn main" data-act="pzok">承認する</button></div>` : x.st === 'ok' ? `<p>封筒から ${Y(x.y)} をわたしてください（キッズバンクに入れてもかまいません）。このアプリからは動きません。</p><div class="btns"><button class="btn main" data-act="pzpaid">わたした</button></div>` : ''}${[...x.ok.map(d => `${D(d)}が承認`), ...x.paid.map(d => `${D(d)}がわたした`)].map(l => `<small>${l}</small>`).join('　')}${x.paid.length > 1 ? '<p class="warn">2人とも「わたした」を押しています。二重になっていないか見てください。</p>' : ''}</div>`;
  return `<div class="card gdpoolp pzcard"><h2>③ ランクのお祝い<small>（2人で1つの封筒）</small></h2>${P.put || t.earned ? envelope(P.put, t) : '<p>まだ入れていません。</p>'}${P.put < t.given ? '<p class="warn">承認した分が、入れた合計より多くなっています。封筒に足してください。</p>' : ''}
      <h3>${esc(kid.name)}</h3>${[...list].reverse().map(row).join('')}<p class="small">今の総合は ${TIER_NAME[i.tier]}（${i.rp} RP）。${!P.y ? '金額を決めると、お祝いが始まります。' : next ? `次は${TIER_NAME[next.t]}（${Y(next.y)}）${next.since ? `：${sm(next.since)}に着きました。あと${next.left}日保てたら候補になります` : `：RP があと${Math.max(1, next.t * 100 - i.rp)}`}。` : 'この学年のお祝いは、全部出ました。'}</p>
      ${num('pz-add', '封筒に足す金額（円）', '', 7)}<div class="btns"><button class="btn main" data-act="pzadd">封筒に足す</button><button class="btn" data-act="pzcut">へらす（入れまちがいの直し）</button></div>
      <h3>お祝いのランクと金額（2人とも同じ）</h3><label>始まるランク<select class="pz-from">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${n === P.from ? 'selected' : ''}>${TIER_NAME[n]}から</option>`).join('')}</select></label>${[1, 2, 3, 4, 5, 6].map(n => `<div class="pzrow" data-t="${n}" ${n < P.from ? 'hidden' : ''}>${num(`pz-y${n}`, `${TIER_NAME[n]}（円）`, y[n] || '', 6)}</div>`).join('')}<div class="btns"><button class="btn" data-act="pzset">この決まりにする</button></div>${P.y ? '' : '<p class="small">入っている数字は例です。押すまでは始まりません。</p>'}
      <p class="small">総合ランクが${PRIZE_DAYS}日保てたら候補になります。1つのランクにつき、1学年で1回だけです。その後で下がっても、返しません。始まるランクを下げると、この学年でもう保てたランクも候補に出ます。金額を決めると、子どもの「ランク」の画面にも出ます。</p>
      ${P.log.length ? `<details><summary>封筒の記録（${P.log.length}）</summary><ul class="plain gdlog">${[...P.log].reverse().slice(0, 60).map(r => `<li><div>${r.act === 'add' ? `${r.v < 0 ? 'へらした' : '足した'} ${Y(Math.abs(r.v))}` : `${TIER_NAME[r.from]}から（${r.y.slice(r.from).map(Y).join('・')}）`}<br><small>${D(r)}</small></div></li>`).join('')}</ul></details>` : ''}</div>`;
}
/** 数字を入れる所 */
const num = (c, label, v, max = 6) => `<label>${label}<input class="${c}" inputmode="numeric" maxlength="${max + 3}" autocomplete="off" value="${v ?? ''}"></label>`;
/** 親の始めの画面の知らせ：ハイレベル用のプールが少ない・なくなった */
const poolNote = kid => { const p = app.pool; return isNew(today()) && p && poolLow(p, kid.id) ? `<button class="btn wide" data-act="tab" data-t="gold">ハイレベル用のプールが${restOf(p, kid.id) ? `少なくなりました（残り ${Y(restOf(p, kid.id))}）` : 'なくなりました'}</button>` : ''; };
/** この金額を入れた時の、お試しの月ごとの額。前の版でもう出た分を引き、もう始まった月の決まり（変えるのは次の月から）も入れて計算する */
const tryPlan = (kid, v) => { const T = today(), g = kid.gold || {}, k = { ...kid, gold: { ...g, set: [...(g.set || []), { d: T, v, y: 2 }] } }; return TRY_MONTHS.map(m => ({ m, cap: capFor(k, m, T) })); };
const planRows = l => l.map(({ m, cap }) => `<li><span>${+m.slice(5)}月${m === NEW_FROM ? '<small>（28日から）</small>' : ''}</span><b>${Y(cap)}</b></li>`).join('');
/** 金額を変えると次の月からになる子か。初めて入れた月の中で変えた時は、その月から使う（gold.js の inUse と同じ決まり） */
const nextOnly = (kid, T) => (kid.gold?.set || []).some(s => (isTry(T) ? s.y && s.d < YEAR_FROM : s.d >= YEAR_FROM) && s.d.slice(0, 7) < T.slice(0, 7));
/** ①を2人分まとめて入れて、割る。割った後は、1人ずつの額として数える（記録も1人ずつ） */
const bothBox = () => { const l = store.state.kids; return l.length < 2 ? '' : `<details class="gboth" style="margin:14px 0"><summary>${l.length}人分まとめて入れて、割る</summary>${num('gb-v', `${l.length}人分の合計（円）`, '', 8)}<div class="gb-split" hidden>${l.map(k => `<label>${esc(k.name)}（円）<input class="gb-k" data-id="${esc(k.id)}" inputmode="numeric" maxlength="10" autocomplete="off"></label>`).join('')}<p class="small">初めは同じ額ずつです。${l.length === 2 ? '1人の額を変えると、残りがもう1人の額になります。' : '変える時は、合計が同じになるように入れてください。'}</p><div class="btns"><button class="btn main" data-act="gboth">この割り方にする</button></div></div></details>`; };
/** お試しシーズンの金額（①の代わり） */
function tryCard(kid, i) {
  const old = goldInfo(kid, today()).old, ex = i.year || 0, l = ex ? TRY_MONTHS.map(m => ({ m, cap: capFor(kid, m, today()) })) : [];
  return `<div class="card trycard"><h2>① お試しシーズンのプール<small>（${esc(kid.name)}）</small></h2><p class="small">2026年12月28日〜2027年3月31日。4月からの1年分とは別です。</p>${kid.gold?.cut ? `<p class="small">はじめからにする前に渡した ${Y(kid.gold.cut)}は、先に引いてから月に分けています。</p>` : ''}${ex ? `${envelope(ex, i.two.year, '', i.stay.year)}<h3>月ごとの額</h3><ul class="plain">${planRows(l)}</ul>` : '<p>まだ決めていません（節目のゴールドは出ません）。</p>'}
      ${num('gt', 'お試しシーズンの金額（3月末まで・円）', ex || '', 7)}<ul class="plain gtplan" hidden></ul><div class="btns"><button class="btn main" data-act="gtry">この金額にする</button></div>${bothBox()}<p class="small">3月末までの全部の額です（1か月分ではありません）。4か月で、同じ額ずつに分けます。3月までに入れれば、12月25日からやった分も数えます。後で変えた時は、次の月から変わります（初めて入れた月の中なら、今月から）。${old ? `前の版でたまった ${Y(old)} は、この金額にふくめて数えます。` : ''}</p><p class="small">4月になったら、1年分の金額を新しく入れてください。入れるまで、節目のゴールドは出ません。</p></div>`;
}
function goldPane(kid) {
  const T = today(), ym = T.slice(0, 7), i = goldInfo(kid, T), x = i.now, wait = i.asks.filter(a => a.st === 'wait'), due = i.asks.filter(a => a.st === 'ok'), done = [...i.asks].reverse(), on = isNew(T) && ym <= NEW_TO, room = i.earned - i.given, p = on ? partStage(kid, app.content, ym, T) : null, two = i.two, tri = isTry(T), nextYm = addDays(ym + '-28', 7).slice(0, 7);
  const t = d => { const a = new Date(d.at); return `${a.getMonth() + 1}/${a.getDate()} ${a.getHours()}:${String(a.getMinutes()).padStart(2, '0')}`; };
  const req = a => { const bad = askTrouble(kid, a, T), b = a.t === 'back'; return `<div class="gdreq" data-ref="${esc(a.id)}"><p>${b ? '<span class="pill">もどす</span> ' : ''}<b class="big">${Y(a.yen)}</b>　<small>${t(a)} に申し込み</small></p><p class="small">${what(a)}</p>${b ? `<p>承認すると、子どもが、もどした分でヒーローを強化できます。もどした ${Y(a.yen)} は、今月の分を全部終えると、またもらえます。</p>` : ''}${signs(kid, T, i.asks)}<label>ひとこと（なくてもよい）<input class="gm" maxlength="60" autocomplete="off"></label><div class="btns"><button class="btn main" data-act="gok" ${bad ? 'disabled' : ''}>承認する</button><button class="btn" data-act="gno">見送る</button></div>${bad ? `<p class="small">${TROUBLE[bad]}</p>` : ''}</div>`; };
  const pay = a => a.t === 'back' ? `<p>次にキッズバンクを開いた時に、${Y(a.yen)} を自動で引きます（使えるお金が足りない時は、足りるまで待ちます）。手で引かないでください。</p><p class="small">もう手で引いてある時だけ、下を押します。</p><div class="btns"><button class="btn main" data-act="gpaid">手で引いてある</button></div>` : `<p>次にキッズバンクを開いた時に、${Y(a.yen)} を自動で入金します。手で入金しないでください。</p><p class="small">もう手で入金してある時だけ、下を押します（自動では入らなくなります）。</p><div class="btns"><button class="btn main" data-act="gpaid">手で入金してある</button></div>`;
  return `<div class="cols">${i.over ? `<p class="card warn">承認した金額が、たまった分より ${Y(i.over)} 多くなっています。この後たまる分から引きます。</p>` : ''}
    <div class="card"><h2>申し込み（${wait.length}）</h2>${wait.map(req).join('') || '<p class="small">今はありません。子どもが「もらう」や「もどす」を押すと、ここに出ます。</p>'}<p class="small">おとうちゃんとおかあちゃんの、どちらか1人が押せば決まります。2人が同時に押しても1回分です（承認と見送りが重なった時は、承認になります）。</p></div>
    ${due.length ? `<div class="card gddue"><h2>キッズバンクへの反映待ち（${due.length}）</h2>${due.map(a => `<div class="gdreq" data-ref="${esc(a.id)}"><p>${a.t === 'back' ? '<span class="pill">もどす</span> ' : ''}<b class="big">${Y(a.yen)}</b>　<small>${a.ok[0].text === AUTO ? AUTO : `${who(a.ok)}が承認`}</small></p>${pay(a)}</div>`).join('')}</div>` : ''}
    ${on ? `<div class="card"><h2>${+ym.slice(5)}月のゴールド</h2><p><b class="big">${Y(x.sum)}</b> / 月の額 ${Y(x.cap)}${x.high.yen ? '（ハイレベルをふくむ）' : ''}</p>${bar(p.n, p.total)}<p class="small">今月の分 ${p.n} / ${p.total}回${p.fix ? `。まちがい直しが${p.fix}問残っています（直すと4つ目の節目）` : ''}</p>${x.cap ? `<ul class="plain">${x.parts.map(p => `<li><span>節目${p.k}<br><small>${PST[p.st]}</small></span><b>${Y(p.yen)}</b></li>`).join('')}<li><span>ハイレベル<br><small>${x.high.n}つクリア${x.high.wait ? `・確認中 ${x.high.wait}つ` : ''}</small></span><b>${Y(x.high.yen)}</b></li></ul><p>強化 <b>${i.power.used}</b> / ${i.power.total || subs(gradeOf(kid, T)) * STEPS}回（${kindName(ym)}）${i.power.left ? `<br><small>あと${i.power.left}回、子どもが選べます</small>` : ''}</p>` : `<p class="small">${tri ? 'お試しシーズン' : '年間'}の金額を入れると、節目の額が決まります。</p>`}<ul class="plain"><li><span>これまでにたまった分</span><b>${Y(i.earned)}</b></li><li><span>承認した分</span><b>${Y(i.given)}</b></li><li><span>まだわたしていない分</span><b>${Y(Math.max(0, room))}</b></li></ul>${i.months.length > 1 ? `<details><summary>月ごと</summary><ul class="plain">${[...i.months].reverse().map(m => `<li><span>${ymN(m.ym)}<br><small>節目 ${m.s} / 4・ハイレベル ${Y(m.high.yen)}</small></span><b>${Y(m.sum)} / ${Y(m.cap)}</b></li>`).join('')}</ul></details>` : ''}</div>` : `<div class="card"><h2>ゴールドは${isNew(T) ? '2028年3月で終わりました' : '2026年12月25日から'}</h2><p>わたしていない分は、このまま申し込めます。</p>${i.earned ? `<ul class="plain"><li><span>まだわたしていない分</span><b>${Y(Math.max(0, room))}</b></li></ul>` : ''}</div>`}
    ${tri ? tryCard(kid, i) : `<div class="card"><h2>① 年間のプール<small>（${esc(kid.name)}）</small></h2>${i.year ? envelope(i.year, two.year, '', i.stay.year) : '<p>まだ決めていません（節目のゴールドは出ません）。</p>'}${i.year ? `<p class="small">今月の額 ${Y(x.cap)}・${+nextYm.slice(5)}月の額 ${Y(monthCap(yearFor(kid, nextYm), nextYm))}</p>` : ''}
      ${num('gy', '1年分の金額（円）', i.year || '', 7)}<div class="btns"><button class="btn main" data-act="gyear">この金額にする</button></div>${bothBox()}<p class="small">1年分を12で割った額が、1か月分です（割り切れない分は3月）。初めて入れた時は今月から、変えた時は次の月から使います。0にすると、次の月から止まります。</p>${i.tryYear || two.trial.earned ? `<details><summary>お試しシーズンの分（2027年3月まで）</summary>${envelope(i.tryYear, two.trial, '', i.stay.trial)}<p class="small">年間のプールとは別に数えます。</p></details>` : ''}</div>`}
    ${poolCard(kid)}${prizeCard(kid)}
    <div class="card"><h2>申し込みの記録</h2>${done.length ? `<ul class="plain gdlog">${done.slice(0, 80).map(a => { const b = a.t === 'back', w = b ? '引いた印' : '入金の印'; return `<li><div>${b ? '<span class="pill">もどす</span> ' : ''}<b>${Y(a.yen)}</b>　${{ wait: '返事待ち', ok: b ? '承認・引くのはまだ' : '承認・入金はまだ', paid: b ? '引いた' : '入金ずみ', no: '見送り' }[a.st]}<br><small>${[what(a), `${t(a)} 申し込み`, ...a.ok.map(d => `${t(d)} ${d.text === AUTO ? AUTO : `${PARENTS[d.who]}が承認`}`), ...a.no.map(d => `${t(d)} ${PARENTS[d.who]}が見送り`), ...a.paid.map(d => `${t(d)} ${PARENTS[d.who]}が${w}`)].join('<br>')}${[...a.ok, ...a.no].filter(d => d.text && d.text !== AUTO).map(d => `<br>${PARENTS[d.who]}「${esc(d.text)}」`).join('')}</small>${a.paid.length > 1 ? `<p class="warn">2人とも${w}を付けています。キッズバンクで、二重になっていないか見てください。</p>` : ''}</div></li>`; }).join('')}</ul>` : '<p class="small">まだありません。</p>'}</div>
    <div class="card"><h2>ゴールドの決まり</h2><ul class="gdrule"><li>1枚＝1円。キッズバンクでは、子どもが好きな額を換金でき、親の承認なしで反映します（今月換金した分は、お金でゴールドに戻せます）。ここでの申し込みも、次にキッズバンクを開いた時に反映します。実際のお金を引き出す時は、キッズバンクの出金申請で承認してください。</li><li>月の分を4つの節目に分け、4分の1終わるごとに、月の額の4分の1が出ます。4つ目は、全部の回が終わり、まちがえた問題を直した時です。</li><li>節目ごとに、子どもが「もらう」か「ブーストする」を選びます。どちらでも、合計の額は同じです。ブーストすると、節目1つで教科の数だけヒーローを強化でき（小5・小6は5回、小1・小2は2回）、その月の間だけ見た目が変わって、ハイレベル1つの額が上がります。4つためると、ちょうど全員マックスです。</li><li>ためた分は、今月の分を全部終えると、その月のうちに申し込めます。もらっても、強化は月末まで残ります。終わらなかった時は、着いた節目の分だけ、次の月に申し込めます。</li><li>ハイレベルの分は、クリアするごとに申し込めます。</li><li>ハイレベルの分は、②のプールから出ます。①は減りません。②がなくなると、ハイレベルは遊べますが、ゴールドは出ません。</li><li>払う合計は、①②③に入れた額までです。①はシーズンごとに別に数えます。②③の残りは、4月になっても消えず、次のシーズンに持ちこします。③はランクのお祝いで、①②とは混ぜません。</li><li>2人がほとんど同時にクリアした時は、受け口に先に届いた方から決まります。届くまでは「確認中」と出ます。</li><li>「もどす」は、その月に承認した節目の分だけです。親が承認すると、その分、強化できます。</li><li>その月に終わらなかった節目の分は、次の月にくりこさず、①のプールに残って、親のものになります。後から終えても出ません。その月のうちに着いた節目の分は、子どものものです。レッスンの残りは、次の月の分の後に出ます。前借りはできません。</li><li>テストは8割で合格です。3回受けても届かない時は、その単元のまちがいを全部直せば数えます。</li><li>端末の時計を変えることは、アプリでは止められません。上限はこえず、気づいた分は承認の画面に出します。だれが解いたかも分かりません。気になる時は「記録」を見てください。</li></ul></div></div>`;
}
/** 親の画面のボタン。again は画面の描き直し */
function goldActs(kid, pane, again) {
  let busy = false; const once = f => async b => { if (busy) return; busy = true; try { await f(b); } finally { busy = false; } }, V = () => store.state.viewer;
  const decide = (act, from, ask, ok, late) => once(async b => {
    const box = b.closest('[data-ref]'), ref = box.dataset.ref, text = $(box, '.gm')?.value.trim() || undefined, a = goldAsks(kid).find(a => a.id === ref), back = a.t === 'back'; b.disabled = true;
    const now = async () => { await latest(); const k = freshKid(kid.id), x = k && goldAsks(k).find(a => a.id === ref); return x?.st === from ? k : null; }; // ほかの親の返事が先に届いたら、何もしない
    if (!await now()) { toast(late); return again(); } if (!await modal(ask(a, back), [{ t: 'やめる', v: false }, { t: act === 'paid' && back ? '引いた' : ok, v: true, cls: 'main' }])) return again();
    const k = await now(); if (!k) { toast(late); return again(); } const bad = act === 'ok' && askTrouble(k, a, today()); if (bad) { toast(TROUBLE[bad]); return again(); }
    emit(k, 'gold', { act, ref, who: V(), text }); book.sync.run(); await again(); toast({ ok: back ? '承認しました。次にキッズバンクを開くと、自動で引きます' : '承認しました。次にキッズバンクを開くと、自動で入金します', no: '見送りにしました', paid: back ? '引いた印を付けました' : '入金の印を付けました' }[act]);
  });
  /** お祝いの承認と、わたした印。もう1人の親が先に押していたら、何もしない */
  function pz(act, from, ask, ok, done) {
    return once(async b => { const ref = b.closest('[data-ref]').dataset.ref, find = async () => { await latest(); const k = freshKid(kid.id), x = k && prizeOf(k).list.find(x => x.ref === ref); return x?.st === from ? { k, x } : null; }, late = () => { toast('もう返事がすんでいます'); return again(); }; b.disabled = true;
      const f = await find(); if (!f) return late(); if (act === 'ok' && f.x.y > prizeLeft()) { toast(`封筒の残りが足りません（残り ${Y(Math.max(0, prizeLeft()))}）。先に封筒に足してください`); return again(); }
      if (!await modal(ask(f.x), [{ t: 'やめる', v: false }, { t: ok, v: true, cls: 'main' }])) return again(); const n = await find(); if (!n) return late(); emit(n.k, 'prize', { act, ref, y: act === 'ok' ? n.x.y : undefined, who: V() }); book.sync.run(); await again(); toast(done); });
  }
  async function env(sign) {
    const v = read('.pz-add', POOL_MAX); if (!v) return toast('金額を、1から始まる数字で入れてください'); const rest = prizeLeft(); if (sign < 0 && v > rest) return toast(`へらせるのは、まだ承認していない ${Y(Math.max(0, rest))} までです`);
    if (!await modal(sign > 0 ? `<h2>${Y(v)} を足しますか？</h2><p>同じ額を、お祝いの封筒に入れてください。</p>` : `<h2>${Y(v)} をへらしますか？</h2><p>同じ額を、お祝いの封筒から出してください。</p>`, [{ t: 'やめる', v: false }, { t: sign > 0 ? '足す' : 'へらす', v: true, cls: 'main' }])) return; emitPool({ act: 'add', v: v * sign, who: V() }, 'prize'); await latest(); await again(); toast(sign > 0 ? '封筒に足しました' : '封筒をへらしました');
  }
  const pzFrom = $(pane, '.pz-from'); if (pzFrom) pzFrom.onchange = () => pane.querySelectorAll('.pzrow').forEach(r => { r.hidden = +r.dataset.t < +pzFrom.value; });
  for (const x of pane.querySelectorAll('.gh-b,.gh-m')) x.oninput = () => { const b = read('.gh-b', HIGH_MAX), m = read('.gh-m', HIGH_MAX); $(pane, '.gh-each').innerHTML = b && m && m >= b ? eachUp(b, m) : '<li><span>2つの額を入れると、1回の強化で上がる額が出ます。</span></li>'; };
  const gt = $(pane, '.gt'); if (gt) gt.oninput = () => { const v = read('.gt', YEAR_MAX), ul = $(pane, '.gtplan'); ul.hidden = !(v > 0); ul.innerHTML = v > 0 ? planRows(tryPlan(freshKid(kid.id) || kid, v)) : ''; }; // 入れる前に、月ごとの額を見せる
  const read = (c, max) => { const t = (typeof c === 'string' ? $(pane, c) : c).value.normalize('NFKC').replace(/[,\s円]/g, ''); if (!t) return null; const v = /^\d+$/.test(t) ? Number(t) : NaN; return v >= 0 && v <= max ? v : NaN; };
  const gb = $(pane, '.gb-v'), gk = [...pane.querySelectorAll('.gb-k')];
  if (gb) {
    gb.oninput = () => { const v = read(gb, YEAR_MAX * gk.length), ok = v > 0; $(pane, '.gb-split').hidden = !ok; if (ok) gk.forEach((x, i) => { x.value = Math.floor(v / gk.length) + (i < v % gk.length ? 1 : 0); }); }; // 端数の1円は、上の子から
    if (gk.length === 2) gk.forEach((x, i) => { x.oninput = () => { const v = read(gb, YEAR_MAX * 2), a = read(x, YEAR_MAX); if (v > 0 && a !== null && a <= v) gk[1 - i].value = v - a; }; });
  }
  return {
    gboth: once(async () => {
      const v = read(gb, YEAR_MAX * gk.length), T = today(), l = gk.map(x => ({ id: x.dataset.id, v: read(x, YEAR_MAX) })); if (!(v > 0)) return toast('合計を、1から始まる数字で入れてください');
      if (l.some(x => x.v === null || Number.isNaN(x.v))) return toast(`1人の額は、0から${N(YEAR_MAX)}までの数字で入れてください`); if (l.reduce((t, x) => t + x.v, 0) !== v) return toast(`割った額の合計が、${Y(v)} になっていません`);
      await latest(); const now = l.map(x => { const k = freshKid(x.id), had = goldInfo(k, T).year; return { ...x, k, had, same: had === x.v, next: nextOnly(k, T) }; }); if (now.every(x => x.same)) return toast('今の設定と同じです');
      if (!await modal(`<h2>この割り方にしますか？</h2><p>${isTry(T) ? '3月末までの全部で' : '1年分'} <b>${Y(v)}</b></p><ul class="plain gb-list">${now.map(x => `<li><span>${esc(x.k.name)}<br><small>${x.same ? '今と同じ' : `${x.had ? `今は ${Y(x.had)}。` : ''}${x.next ? '次の月から変わります' : x.had ? '今月から変わります' : isTry(T) ? '今日から出ます' : '今月から使います'}`}</small></span><b>${Y(x.v)}</b></li>`).join('')}</ul><p>もう出た分はへりません。同じ額を、封筒に入れてください。</p>`, [{ t: 'やめる', v: false }, { t: 'この割り方にする', v: true, cls: 'main' }])) return;
      for (const x of now) if (!x.same) emit(freshKid(x.id) || x.k, 'set', { k: 'gold', v: x.v, y: 2, who: V() }); await again(); toast('みんなの金額を決めました');
    }),
    gok: decide('ok', 'wait', (a, b) => b ? `<h2>${Y(a.yen)} をもどすことを承認しますか？</h2><p>子どもが、その分ヒーローを強化できます。次にキッズバンクを開いた時に、自動で引きます。取り消しはできません。</p>` : `<h2>${Y(a.yen)} を承認しますか？</h2><p>次にキッズバンクを開いた時に、自動で入金します。取り消しはできません。</p>`, '承認する', 'もう返事がすんでいます'),
    gno: decide('no', 'wait', (a, b) => `<h2>${Y(a.yen)} を見送りますか？</h2><p>${b ? '子どもがもらった分は、そのままです。' : 'ゴールドは子どもに戻り、また選べます。'}</p>`, '見送る', 'もう返事がすんでいます'),
    gpaid: decide('paid', 'ok', (a, b) => b ? `<h2>${Y(a.yen)} を引きましたか？</h2><p>手で引いてある時だけ押してください。自動では引かなくなります。取り消しはできません。</p>` : `<h2>${Y(a.yen)} を入金しましたか？</h2><p>手で入金してある時だけ押してください。自動では入金されなくなります。取り消しはできません。</p>`, '入金した', 'もう入金の印が付いています'),
    gtry: once(async () => {
      const v = read('.gt', YEAR_MAX), T = today(); if (v === null) return toast('お試しシーズンの金額を入れてください'); if (Number.isNaN(v)) return toast(`金額は、0から始まる数字で入れてください（${N(YEAR_MAX)}まで）`);
      const k = freshKid(kid.id) || kid, had = goldInfo(k, T).year; if (v === had) return toast('今の設定と同じです');
      if (!await modal(`<h2>この金額にしますか？</h2><p>3月末までの全部で <b>${Y(v)}</b></p><ul class="plain">${planRows(tryPlan(k, v))}</ul><p>${had ? `${nextOnly(k, T) ? '次の月' : '今月'}から変わります。もう出た分はへりません。` : '今日から、子どもの画面に出ます。後で金額をへらしても、出た分はへりません。'}同じ額を、封筒に入れてください。</p>`, [{ t: 'やめる', v: false }, { t: 'この金額にする', v: true, cls: 'main' }])) return;
      emit(freshKid(kid.id) || kid, 'set', { k: 'gold', v, y: 2, who: V() }); await again(); toast('金額を決めました');
    }),
    gyear: once(async () => {
      const y = read('.gy', YEAR_MAX); if (y === null) return toast('1年分の金額を入れてください'); if (Number.isNaN(y)) return toast(`金額は、0から始まる数字で入れてください（1年分は${N(YEAR_MAX)}まで）`);
      const i = goldInfo(kid, today()), T = today(), old = (kid.gold?.set || []).some(s => s.d >= YEAR_FROM && s.d.slice(0, 7) < T.slice(0, 7)); if (y === i.year) return toast('今の設定と同じです');
      if (!await modal(`<h2>この金額にしますか？</h2><p>1年 <b>${Y(y)}</b>（1か月 ${Y(Math.floor(y / 12))}、節目ごとに ${Y(Math.floor(Math.floor(y / 12) / STEPS))}）</p><p>${old ? '次の月から変わります。' : '今月から使います。子どもの画面に出た後に金額をへらしても、出た分はへりません。'}</p>`, [{ t: 'やめる', v: false }, { t: 'この金額にする', v: true, cls: 'main' }])) return;
      emit(freshKid(kid.id) || kid, 'set', { k: 'gold', v: y, y: 2, who: V() }); await again(); toast('金額を決めました');
    }),
    pzadd: once(() => env(1)), pzcut: once(() => env(-1)),
    pzset: once(async () => {
      const from = +$(pane, '.pz-from').value, y = [0, 1, 2, 3, 4, 5, 6].map(n => n < from ? 0 : read(`.pz-y${n}`, PRIZE_MAX) || 0), P = app.prize; if ([1, 2, 3, 4, 5, 6].some(n => n >= from && !(y[n] > 0))) return toast(`金額は、1から${N(PRIZE_MAX)}までの数字で入れてください`); if (P.y && P.from === from && P.y.join() === y.join()) return toast('今の設定と同じです');
      if (!await modal(`<h2>この決まりにしますか？</h2><ul class="plain">${y.map((v, n) => n >= from ? `<li><span>${TIER_NAME[n]}</span><b>${Y(v)}</b></li>` : '').join('')}</ul><p>2人とも同じです。もう候補になった分は、へりません。</p>`, [{ t: 'やめる', v: false }, { t: 'この決まりにする', v: true, cls: 'main' }])) return; emitPool({ act: 'set', from, y, who: V() }, 'prize'); await latest(); await again(); toast('お祝いの決まりを変えました');
    }),
    pzok: pz('ok', 'cand', x => `<h2>${Y(x.y)} のお祝いを承認しますか？</h2><p>${tierOf(x)}。取り消しはできません。</p>`, '承認する', '承認しました。封筒からわたしてください'), pzpaid: pz('paid', 'ok', x => `<h2>${Y(x.y)} をわたしましたか？</h2><p>わたしてから押してください。取り消しはできません。</p>`, 'わたした', 'わたした印を付けました'),
    gpadd: once(() => put(1)), gpcut: once(() => put(-1)),
    gprice: once(async () => {
      const b = read('.gh-b', HIGH_MAX), m = read('.gh-m', HIGH_MAX), p = app.pool.soon.price; if (!b || !m) return toast('1つの額は、1から始まる数字で入れてください'); if (m < b) return toast('全員マックスの額は、強化なしの額より大きくしてください'); if (b === p.b && m === p.m && app.pool.soon.log.some(r => r.act === 'price')) return toast('今の設定と同じです');
      await pool({ act: 'price', b, m, u: Math.floor((m - b) / HIGH_STEPS) }, `<h2>1つの額を変えますか？</h2><p>${Y(b)}〜${Y(m)}（2人とも同じ）</p><ul class="plain">${eachUp(b, m)}</ul>`, 'この額にする', '1つの額を決めました');
    }),
    gmode: once(async b => {
      const v = b.dataset.v, S = app.pool.soon; if (v === S.mode) return; await latest(); const rest = app.pool.soon.rest, ks = others();
      if (v === 'one') return pool({ act: 'mode', v }, `<h2>2人で1つにしますか？</h2><p>それぞれの残りを足して、1つのプール（${Y(rest)}）にします。残りの額が、2人の画面に出ます。</p>`, '2人で1つにする', '2人で1つにしました');
      const each = ks.map((_, i) => Math.floor(rest / ks.length) + (i ? 0 : rest % ks.length)), m = modal(`<h2>別々にしますか？</h2><p>残り <b>${Y(rest)}</b> を分けます。合計が同じになるように入れてください。</p>${ks.map((k, i) => `<label>${esc(k.name)}（円）<input class="gsp" data-id="${esc(k.id)}" inputmode="numeric" autocomplete="off" value="${each[i]}"></label>`).join('')}`, [{ t: 'やめる', v: false }, { t: '別々にする', v: true, cls: 'main' }]), box = [...document.querySelectorAll('.modal .gsp')]; if (!await m) return;
      const vs = box.map(x => Number(x.value.normalize('NFKC').replace(/[,\s円]/g, '') || 'x')); if (vs.some(n => !Number.isInteger(n) || n < 0) || vs.reduce((a, c) => a + c, 0) !== rest) return toast(`合計が ${Y(rest)} になるように入れてください`);
      emitPool({ act: 'mode', v, who: V(), split: Object.fromEntries(box.map((x, i) => [x.dataset.id, vs[i]])) }); await latest(); await again(); toast('別々にしました');
    }),
  };
  async function pool(f, html, t, done) { if (!await modal(html, [{ t: 'やめる', v: false }, { t, v: true, cls: 'main' }])) return; emitPool({ ...f, who: V() }); await latest(); await again(); toast(done); }
  async function put(sign) {
    const v = read('.gp-add', POOL_MAX); if (!v) return toast('金額を、1から始まる数字で入れてください'); const S = app.pool.soon, one = S.mode === 'one', rest = restOf(S, kid.id), to = one ? 'one' : kid.id, whose = one ? '2人で1つのプール' : `${esc(kid.name)}のプール`; if (sign < 0 && v > rest) return toast(`へらせるのは、残りの ${Y(rest)} までです`);
    await pool({ act: 'add', v: v * sign, to }, sign > 0 ? `<h2>${Y(v)} を足しますか？</h2><p>${whose}の残りが ${Y(rest + v)} になります。同じ額を、封筒に入れてください。</p>` : `<h2>${Y(v)} をへらしますか？</h2><p>${whose}の残りが ${Y(rest - v)} になります。同じ額を、封筒から出してください。子どもが手に入れた分は変わりません。</p>`, sign > 0 ? '足す' : 'へらす', sign > 0 ? 'プールに足しました' : 'プールをへらしました');
  }
}

return { goldPic, lastAt, goldCheck, highDone, goldGot, goldNews, stepNews, goldCard, highTag, highCard, lightIntro, boostEnd, waitCount, prizeWait, poolNote, goldPane, goldActs };
})();
const mjs_ui_treasure_js = (() => {
// お宝：ゴールドが出た回だけ、敵をたおした後に宝箱を見つけ、開けると出てくる。
//   中身はくじではない。かしコインゴールド（金塊）は core/gold.js で決まった分だけ。無い回は、箱も出ない
const { L, $ } = mjs_ui_app_js;
const { pic } = mjs_ui_art_js;
const { goldNews, goldGot } = mjs_ui_gold_js;
const { goldBar } = mjs_core_gold_js;
const { play } = mjs_ui_sfx_js;

function treasure(kid, r) {
  const g = goldGot(r); if (!g) return goldNews(kid, r);
  const bar = goldBar(g.add); // 100円以上は金塊、少ない時は金のコイン
  return `<section class="tre rich" data-tre>
    <button class="trebox" data-open aria-label="${L('たからばこを あける', '宝箱を開ける')}"><span class="ray"></span>${pic('chest', 'shut')}${pic('chest-open', 'wide')}<span class="flash"></span>${pic(bar ? 'ingot' : 'gold-coins', bar ? 'prize bars' : 'prize')}</button>
    <p class="trehint" aria-live="polite">${L('おたからを みつけた！ おして あけよう', 'お宝を見つけた！ 押して開けよう')}</p>
    <div class="treout"><p class="kicker">${bar ? L('きんかいを みつけた！', '金塊を見つけた！') : L('きんの コインを みつけた！', '金のコインを見つけた！')}</p>${goldNews(kid, r)}</div></section>`;
}
/** 流れ（約2.4秒。style.css の「お宝」と時間を合わせる）：ゆれて光る → 開く → まぶしく光って宝箱が消える → コインか金塊だけが残る。
 * 押すと開く。押さなくても、少し待つと自分で開く（見落とさないように） */
function treasureActs(stage) {
  const t = $(stage, '[data-tre]'); if (!t) return;
  const quick = matchMedia('(prefers-reduced-motion:reduce)').matches, later = (f, ms) => setTimeout(() => t.isConnected && f(), quick ? 0 : ms);
  const open = () => { if (!t.isConnected || t.classList.contains('open')) return; t.classList.add('open'); $(t, '.trehint').textContent = ''; $(t, '[data-open]').disabled = true; play('shake'); later(() => play('open'), 700); later(() => { play('shine'); play(t.querySelector('.bars') ? 'ingot' : 'coin', { n: 5 }, .12); play('gold', {}, .6); }, 1600); };
  $(t, '[data-open]').onclick = open; setTimeout(open, quick ? 0 : 6000);
}

return { treasure, treasureActs };
})();
const mjs_ui_play_js = (() => {
// 学習を進める画面。1回のレッスン（plan.les がある）も、自由な練習も、まとめテストも、同じしくみ（plan の steps）で動く。
const { app, store, save, emit, view, go, L, low, $, acts, modal, loadStrokes, today } = mjs_ui_app_js;
const { mascot, ICON } = mjs_ui_art_js;
const { say, hush } = mjs_ui_sound_js;
const { play } = mjs_ui_sfx_js;
const { scene, hold, pacer } = mjs_ui_bgm_js;
const { makeInput, tall, tinyText } = mjs_ui_inputs_js;
const { renderText, plainText } = mjs_core_text_js;
const { gradeAnswer, answerText, maxTries, choiceText, choiceName } = mjs_core_grade_js;
const { TEST_PASS, fixing, fixUnits, isFinished } = mjs_core_progress_js;
const { pickNext } = mjs_core_plan_js;
const { nextLesson, reviewLesson, lessonFor, lessonMinutes, goalState, redoKeys, aheadTo, canAhead, monthMap } = mjs_core_path_js;
const { SUBJECTS } = mjs_core_content_js;
const { heroFor, foeFor } = mjs_core_hero_js;
const { rankNews, rankNewsHtml } = mjs_ui_rank_js;
const { goldCheck, stepNews, highTag, highDone, lastAt } = mjs_ui_gold_js;
const { isRest } = mjs_core_workday_js;
const { pun } = mjs_core_generators_js;
const { treasure, treasureActs } = mjs_ui_treasure_js;
const { testDup, tooFast, clockBack, highPrice, goldInfo } = mjs_core_gold_js;
const { highPlan, highClear } = mjs_core_high_js;
const { isNew } = mjs_core_year_js;
const { FOE_NAME } = mjs_core_story_js;
const { fx, battle, foeFig, news, levelNews, evoNews, evoScene, kingLine, bossTeam, isTeam, omake, omakeCard, heroPic, castName } = mjs_ui_battle_js;

const freePlan = (...steps) => ({ free: true, date: today(), i: 0, steps: steps.map(s => ({ done: 0, asked: [], res: [], ...s })) });
/** レッスンの種類の名前と絵 */
const LESSON = { learn: ['まなぶ', ICON.book], drill: ['れんしゅう', ICON.pen], challenge: ['ちょうせん', ICON.star], test: ['まとめテスト', ICON.crown], bonus: ['ボーナス', ICON.gift], high: ['ハイレベル', ICON.bolt], review: ['ふくしゅう', ICON.redo] };
const bonusName = b => ({ weak: L('にがての ふくしゅう', '苦手の復習'), calc: L('けいさん れんしゅう', '計算練習'), kanji: L('かんじ れんしゅう', '漢字練習'), more: L('まえの たんげんの もんだい', '前の単元の問題'), redo: L('ときなおし', '解き直し') }[b]);
const lessonColor = les => les.s ? SUBJECTS[les.s] : { c: '#c2410c', soft: '#ffe9d9', i: ICON.redo };
const lessonTitle = les => les.u ? renderText(app.content.unit(les.u).title) : bonusName(les.b);
/** 3回受けて合格できなかったテストの、残りの直し */
const fixText = l => L(`あと ${l.length}もん なおしたら クリア！`, `あと${l.length}問直したら、クリア！`);
/** 途中のレッスン。日付が変わったもの・終わったもの・前の形のもの・その後に問題が新しくなった単元のものは使わない */
function halfway() { const p = app.kid.today; return p?.les && p.date === today() && !p.ended && (p.i > 0 || p.steps[0]?.done > 0 || p.steps[0]?.card > 0) && p.steps.every(s => !s.unitId || (app.content.unit(s.unitId) && (s.asked || []).every(k => app.content.question(k)))) ? p : null; }
/** 今日の目標の丸 */
function goalDots(g) { return `<ol class="dots" aria-label="${L('きょうの もくひょう', '今日の目標')} ${g.n} / ${g.max}">${Array.from({ length: g.max }, (_, i) => `<li class="${i < g.n ? 'on' : ''}">${i < g.n ? ICON.check : i + 1}</li>`).join('')}${g.n > g.max ? `<li class="plus">＋${g.n - g.max}</li>` : ''}</ol>`; }
function stepName(s) {
  const u = s.unitId && app.content.unit(s.unitId);
  return { review: L('まちがいなおし', 'まちがい直し'), lesson: u?.title, unit: u?.title, test: L('まとめテスト', 'まとめテスト'), calc: L('けいさん れんしゅう', '計算練習'), kanji: L('かんじ れんしゅう', '漢字練習'), weak: bonusName(s.b || 'weak'), high: L('ハイレベル', 'ハイレベル') }[s.kind];
}
function stepColor(s) { const u = s.unitId && app.content.unit(s.unitId); return u ? SUBJECTS[u.subject] : s.kind === 'review' || s.kind === 'weak' ? { c: '#c2410c', soft: '#ffe9d9', i: ICON.redo } : s.kind === 'calc' ? { ...SUBJECTS.sansu, i: ICON.calc } : { ...SUBJECTS.kokugo, i: ICON.pen }; }
const stepIntro = s => ({ review: L('まえに まちがえた もんだいだよ。こんどは できるかな？', '前にまちがえた問題です。今度はできるかな？'), lesson: L('まず せつめいを よもう。', 'まず説明を読もう。'), unit: L(`もんだいを ${s.count}もん とくよ。`, `問題を${s.count}問とくよ。`), test: L(`${s.count}もん。ヒントは ないよ。さいごに こたえあわせ。`, `全部で${s.count}問。ヒントはなし。答え合わせは最後に。`), calc: L(`けいさんを ${s.count}もん。`, `計算を${s.count}問。`), kanji: L('ゆびで ていねいに かこう。', '漢字の書きと読みの練習です。書く時は、指でていねいに。') }[s.kind]);

view('play', async (el, { plan, back, unit, kind, high, rev }) => {
  const kid = app.kid; if (!plan) { plan = kid.today = high ? highPlan(kid, app.content, today()) : rev ? reviewLesson(kid, app.content) : unit ? lessonFor(kid, app.content, app.content.unit(unit), kind) : nextLesson(kid, app.content); save(); if (!plan) return go('home'); }
  const was = fixUnits(kid, app.content); // 始める前に、直しを待っていた単元
  const les = plan.les, sid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), began = Date.now(), daily = false; await loadStrokes(); let ended = false;
  /** 全部の答えの数 [1回で, ヒントか1回まちがえて, 2回以上まちがえて, まちがい]。途中でやめた前の分も入る */
  const tally = () => { const r = plan.steps.flatMap(s => s.res), late = plan.steps.reduce((t, s) => t + (s.late || 0), 0), n = k => r.filter(x => x === k).length; return [n('ok') + n('free'), n('hint') - late, late, n('ng')]; };
  /** 新しい形：読まずに押しただけの回・時計がもどっていた回・ハイレベルの結果 */
  const marks = done => { if (!done || !les || !isNew(today())) return {}; const ym = today().slice(0, 7), ok = plan.high && highClear(plan.steps[0].res, plan.steps[0].count), p = plan.high && highPrice(kid, ym, goldInfo(kid, today()).power); return { f: tooFast(tally(), plan.spent || 0) ? 1 : undefined, ck: clockBack(new Date(), lastAt(kid)) ? 1 : undefined, high: plan.high ? { id: plan.high, ok: ok ? 1 : 0, y: p.y } : undefined }; };
  const end = done => { if (ended) return {}; ended = true; if (done && les) plan.ended = true; return emit(kid, 'end', { sid, daily, les, cv: 2, rp: 1, res: tally(), ...marks(done), race: plan.race && done && start.n ? { g: app.grade, n: start.n, sec: Math.min(9999, Math.round(start.sec)), miss: start.n - start.ok } : undefined, done, n: start.n, ok: start.ok, sec: Math.round((Date.now() - began) / 1000) }); };
  emit(kid, 'start', { sid, daily, les, rp: 1, steps: plan.steps.map(s => ({ kind: s.kind, unitId: s.unitId, count: s.count })) });
  const start = { n: 0, ok: 0, ups: 0, sec: 0 }, isTest = plan.steps.some(s => s.kind === 'test'), first = plan.steps.find(s => s.unitId), sub = les ? les.s : first && app.content.unit(first.unitId).subject, foe = foeFor(kid, les || { k: isTest ? 'test' : 'free', s: plan.race ? 'sansu' : sub }), lead = heroFor(sub || (plan.race ? 'sansu' : ''), les?.b), show = fx() && !plan.race && plan.steps.some(s => s.kind !== 'lesson'); news.clear(); rankNews.clear();
  /** きりのこさ。正解で攻撃するたびにうすくなり、レッスンの終わりに全部晴れる */
  const mist = () => { const [a, b, c] = tally(), w = plan.steps.reduce((t, s) => t + (s.kind === 'lesson' ? 0 : s.count), 0); return 1 - .75 * Math.min(1, (a + b + c) / Math.max(1, w)); }; let lastQ = null, cleanups = [], shown = 0, gone = false;
  const clean = () => { hush(); cleanups.forEach(f => f()); cleanups = []; };
  const sec = max => Math.min(max, (Date.now() - shown) / 1000);
  el.innerHTML = `<header class="ptop"><button class="round" data-act="quit" aria-label="${L('やめる', 'やめる')}">${ICON.close}</button><div class="pbar" role="progressbar" aria-label="${L('すすみぐあい', '進み具合')}"><i></i></div>${show && !isTest ? `<span class="foe" aria-hidden="true">${foeFig(foe)}</span>` : ''}</header><main class="stage"></main>`;
  const stage = $(el, '.stage');
  const bar = () => { const w = plan.steps.reduce((t, s) => t + s.count, 0), d = plan.steps.reduce((t, s, i) => t + (i < plan.i ? s.count : i === plan.i ? Math.min(s.done, s.count) : 0), 0); $(el, '.pbar i').style.width = `${w ? d / w * 100 : 0}%`; $(el, '.foe')?.style.setProperty('--m1', mist()); };
  const onExit = back || (() => go('home'));
  acts(el, { quit: async () => { if (await modal(`${mascot('think', kid.color)}<h2>${L('ここで やめる？', 'ここでやめる？')}</h2><p>${plan.free ? L('といた ところまで のこるよ。', '解いたところまで残ります。') : L('つづきから また できるよ。', '続きからまたできます。')}</p>`, [{ t: L('つづける', '続ける'), v: false, cls: 'main' }, { t: L('やめる', 'やめる'), v: true }])) onExit(); } });

  const step = () => plan.steps[plan.i]; let streak = 0; // このレッスンで続けて正解した数（音が少しずつ上がる）
  /** 曲。始まりはバトル（ボスの時はボス）、中ほどは考える曲、終わりにもどる。まとめテストの問題は、ずっと考える曲 */
  const pace = pacer(), tune = isTest || plan.race ? 'boss' : 'battle'; let opened = false;
  const left = () => plan.steps.slice(plan.i).reduce((t, s) => t + (s.kind === 'lesson' ? Math.max(0, (app.content.unit(s.unitId)?.lesson.length || 0) - (s.card || 0)) * .8 : Math.max(0, s.count - s.asked.length)), 0);
  const music = () => scene(pace.edge(left()) || isTest ? 'think' : tune, { soft: true });
  /** 始まりの場面の音と曲 */
  const enter = () => { if (!opened) scene(tune, { fresh: true }); opened = true; if (show || (plan.race && fx())) play(isTest || plan.race ? 'boss' : 'hero', { id: lead }, .15); };
  /** 終わりの音。たおす音・RP・ランクアップ・進化を、重ならないように順に */
  const outro = r => {
    scene('party'); play('done'); if (show && !isTest) play('beat', {}, .25); let t = 1.7; if (evoNews()) { play('boost', { level: 2 }, t); t += 1.3; }
    if (rankNews.rp.some(x => x.own && x.now > x.was)) { play('rp', {}, t); t += .7; } const up = rankNews.list.filter(x => x.to > x.from).map(x => x.to); if (up.length) play('rankup', { tier: Math.max(...up) }, t);
  };
  function intro() {
    clean(); bar(); const s = step(); if (!s) return finish();
    if (s.done > 0) return next();
    if (les) return plan.i || s.card ? next() : lessonIntro();
    const c = stepColor(s), u = s.unitId && app.content.unit(s.unitId);
    stage.innerHTML = `<div class="center intro"><span class="badge" style="--c:${c.c};--s:${c.soft}">${c.i}</span>${plan.race ? `<p class="kicker">${L('ホウルガおうの ちょうせん', 'ホウルガ王の挑戦')}</p>` : ''}${u ? `<p class="kicker">${L(SUBJECTS[u.subject].g, SUBJECTS[u.subject].n)}</p>` : ''}<h1>${renderText(stepName(s))}</h1><p>${plan.race ? L('はやく、ただしく とこう。せつめいを よむ じかんは はからないよ。', '速く、正しく解こう。まちがいは10秒足すよ。解説を読む時間は計らない。') : stepIntro(s)}</p>${plan.race && fx() ? `<div class="kingpic">${heroPic('king')}</div>` : show ? opening() : mascot(s.kind === 'test' ? 'think' : 'smile', kid.color)}<button class="btn main big" data-go>${s.kind === 'lesson' ? L('せつめいを よむ', '説明を読む') : L('はじめる', '始める')}</button></div>`;
    $(stage, '[data-go]').onclick = next; enter(); scrollTo(0, 0);
  }
  /** 始まりの場面。まとめテストはボス戦 */
  const opening = () => { const team = isTest ? bossTeam(kid, sub) : lead; return `${battle(kid, { hero: team, foe, from: mist(), big: true })}<p class="foename">${isTest ? isTeam(team) ? L('ボスせん！ みんなが あつまった。チームわざが つかえるよ！', 'ボス戦！ 全員集合。チーム技が使えるぞ！') : L(`ボスせん！ ${castName('kokemaru')}も きてくれたよ。`, `ボス戦！ ${castName('kokemaru')}も来てくれた。`) : L(`${FOE_NAME[foe]}が あらわれた！`, `${FOE_NAME[foe]}が現れた！`)}</p>`; };
  function lessonIntro() {
    const c = lessonColor(les), [name, icon] = LESSON[les.k], part = s => ({ review: `${stepName(s)} ${s.count}${L('もん', '問')}`, lesson: L('せつめい', '説明'), unit: `${L('もんだい', '問題')} ${s.count}${L('もん', '問')}`, test: `${s.count}${L('もん', '問')}`, high: `${L('むずかしい もんだい', '難しい問題')} ${s.count}${L('もん', '問')}` }[s.kind] || `${stepName(s)} ${s.count}${L('もん', '問')}`);
    stage.innerHTML = `<div class="center intro${les.k === 'high' ? ' hi' : ''}"><span class="badge" style="--c:${c.c};--s:${c.soft}">${icon}</span><p class="kicker">${les.s ? `${L(SUBJECTS[les.s].g, SUBJECTS[les.s].n)}　` : ''}${name}</p><h1>${lessonTitle(les)}</h1><ul class="parts">${plan.steps.map(s => `<li>${part(s)}</li>`).join('')}</ul>${les.k === 'high' ? highTag(kid) : ''}<p>${les.k === 'high' ? L(`${plan.steps[0].count}もん ぜんぶ じぶんの ちからで できたら クリア！ ヒントは ないよ。こたえなおしは 1かいだけ。`, `${plan.steps[0].count}問とも自分の力で正解したらクリア！ ヒントはなし。答え直しは、全部の中で1回だけ。`) : les.k === 'test' ? stepIntro(plan.steps[0]) : `${L('だいたい', '約')} ${lessonMinutes(plan, app.content)}${L(pun(lessonMinutes(plan, app.content)), '分')}`}</p>${show ? opening() : mascot(les.k === 'test' ? 'think' : 'smile', kid.color)}<button class="btn main big" data-go>${L('はじめる', '始める')}</button></div>`;
    $(stage, '[data-go]').onclick = next; enter(); scrollTo(0, 0);
  }
  function endStep() {
    const s = step(); if (s.kind === 'unit' || s.kind === 'test') emit(kid, 'step', { sid, unitId: s.unitId });
    if (s.kind === 'test') { const scored = s.res.filter(r => r !== 'free' && r !== 'skip'), score = scored.filter(r => r === 'ok').length; emit(kid, 'test', { sid, unitId: s.unitId, score, total: scored.length, ng: s.asked.filter((k, i) => s.res[i] === 'ng' || s.res[i] === 'hint'), dup: testDup(kid, s.unitId, today()) || undefined }); return testResult(s, score, scored.length); }
    s.done = s.count; plan.i++; save(); intro();
  }
  function next() {
    clean(); bar(); const s = step(); if (s) music(); hold(false); if (!s) return finish(); opened = true;
    if (s.kind === 'lesson') return lesson(s);
    if (s.asked.length >= s.count) return endStep();
    let key = s.keys ? s.keys[s.asked.length] : s.kind === 'test' ? app.content.unit(s.unitId).tests[s.asked.length]?.key : pickNext(kid, app.content.unit(s.unitId), s.asked, lastQ, s.want);
    if (!key) { s.count = s.asked.length; return endStep(); }
    const q = app.content.question(key);
    if (!q) { s.asked.push(key); s.res.push('skip'); s.done++; return next(); }
    lastQ = q; ask(q, s);
  }
  function done(q, s, result, extra = {}) {
    s.asked.push(q.key); s.res.push(extra.free ? 'free' : result); if (result === 'hint' && extra.wrong?.length > 1) s.late = (s.late || 0) + 1; start.sec += sec(150); plan.spent = (plan.spent || 0) + sec(150); (s.said ||= []).push(extra.said || ''); s.done = s.asked.length; start.n++;
    const c = q.type === 'choice' || q.type === 'listen' ? q.choices.map(choiceText) : q.type === 'multi' ? q.choices.map(choiceText) : undefined;
    const out = emit(kid, 'answer', { sid, cv: 2, les: les ? 1 : undefined, ctx: s.kind, seed: q.key.includes('#') && s.kind === 'unit' ? 1 : undefined, key: q.key, ver: q.ver, unitId: q.unitId, subject: q.subject, grade: q.grade, level: q.level || 1, qtype: q.type,
      q: { prompt: q.prompt, choices: c, speech: q.speech, answer: answerText(q), explain: q.explain, points: q.points, passage: q.passageId, svg: q.svg || q.choices?.some(c => c.svg) ? 1 : undefined },
      said: extra.said, pick: extra.pick, ink: extra.ink, wrong: extra.wrong?.length ? extra.wrong : undefined, hints: extra.hints || 0, demo: extra.demo || undefined, result: extra.free ? 'free' : result, sec: Math.round(sec(q.type === 'free' ? 600 : 150)), nth: (kid.q[q.key]?.n || 0) + 1 });
    if (result === 'ok') start.ok++; if (out.up) start.ups++; bar(); return out;
  }

  function lesson(s) {
    const u = app.content.unit(s.unitId); let i = s.card || 0, spent = 0;
    const leave = () => { if (gone && spent + sec(60) >= 3) emit(kid, 'lesson', { sid, unitId: s.unitId, sec: Math.round(spent + sec(60)), cards: i + 1, done: false }); };
    const show = () => {
      clean(); cleanups.push(leave); shown = Date.now(); const c = u.lesson[i], last = i === u.lesson.length - 1;
      stage.innerHTML = `<article class="lesson"><p class="kicker">${renderText(u.title)}　${i + 1} / ${u.lesson.length}</p><h1>${renderText(c.title)}</h1>${c.svg ? `<div class="fig${tall(c.svg, 165)}">${c.svg}</div>` : ''}<div class="body">${renderText(c.body)}</div></article><div class="foot"><button class="btn" data-p ${i ? '' : 'disabled'}>${L('まえへ', '前へ')}</button><button class="btn main" data-n>${last ? L('わかった！', 'わかった！') : L('つぎへ', '次へ')}</button></div>`;
      const count = () => { spent += sec(60); };
      $(stage, '[data-p]').onclick = () => { count(); i--; show(); };
      $(stage, '[data-n]').onclick = () => { count(); if (!last) { i++; s.card = i; save(); return show(); } emit(kid, 'lesson', { sid, unitId: s.unitId, sec: Math.round(spent), cards: u.lesson.length, done: true }); s.card = 0; s.done = s.count; plan.i++; save(); intro(); }; scrollTo(0, 0);
    }; show();
  }

  function ask(q, s) {
    clean(); shown = Date.now(); app.current = q; hold(q.type === 'listen'); // 聞き取りの間は、曲を止める
    const test = s.kind === 'test'; let tries = 0, hints = 0, assisted = false, over = false, input; const wrong = [];
    const trace = v => ({ said: q.type === 'kanji-write' ? '' : said(q, v), pick: ['choice', 'listen', 'multi'].includes(q.type) ? v : undefined, ink: q.type === 'kanji-write' ? v.map(x => x.w) : undefined, wrong, hints, demo: assisted });
    const c = SUBJECTS[q.subject], memo = q.subject === 'sansu' && q.type === 'number', high = s.kind === 'high', max = high ? Math.min(s.redo ? 1 : 2, maxTries(q)) : maxTries(q);
    stage.innerHTML = `<div class="q t-${q.type}${q.passage ? ' has-passage' : ''}"><section class="ask"><div class="qhead"><span class="tag" style="--c:${c.c};--s:${c.soft}">${['review', 'calc', 'kanji', 'weak'].includes(s.kind) && (les || s.kind === 'review') ? stepName(s) : test ? `${L('テスト', 'テスト')} ${s.asked.length + 1} / ${s.count}` : ['', L('きほん', '基本'), L('ふつう', '標準'), L('チャレンジ', '応用')][q.level || 1]}</span></div>
      ${q.passage ? `<div class="passage"><h2>${renderText(q.passage.title || '')}</h2>${q.passage.svg ? `<div class="scene" aria-hidden="true">${q.passage.svg}</div>` : ''}<div>${renderText(q.passage.body)}</div>${q.passage.source ? `<p class="small">${renderText(q.passage.source)}</p>` : ''}</div>` : ''}
      <div class="prompt${plainText(q.prompt).length <= 14 ? ' short' : ''}">${renderText(q.prompt)}</div>${q.svg ? `<div class="fig${tinyText(q.svg, 311, 160) ? ' fine' : ''}${q.type === 'number' ? tall(q.svg, 195) : ''}">${q.svg}</div>` : ''}
      ${q.type === 'listen' ? `<div class="listen"><button class="btn main big" data-say1>${ICON.sound}${L('ふつう', 'ふつう')}</button><button class="btn" data-say2>${ICON.slow}${L('ゆっくり', 'ゆっくり')}</button></div><p class="novoice" role="status">${L('おとを きくと、こたえを えらべるよ。', '音を聞くと、答えを選べます。')}</p>` : ''}
      <div class="hints" aria-live="polite"></div>${memo ? `<details class="memo"><summary>${ICON.pen}${L('けいさんメモ', '計算メモ')}</summary><canvas></canvas><button type="button" class="btn" data-wipe>${L('ぜんぶ けす', '全部消す')}</button></details>` : ''}</section>
      <section class="ans"><div class="input"></div></section></div>
      <div class="foot">${test || high ? '' : `<button class="btn" data-hint>${q.type === 'kanji-write' ? `${ICON.play}${L('おてほん', 'お手本')}` : `${ICON.bulb}${L('ヒント', 'ヒント')}`}</button>`}${q.type === 'kanji-write' ? '' : `<button class="btn main" data-ok disabled>${q.type === 'free' ? L('だす', '出す') : L('こたえる', '答える')}</button>`}</div>`;
    const okB = $(stage, '[data-ok]'), hintB = $(stage, '[data-hint]'), hintBox = $(stage, '.hints');
    const syncHint = () => { if (hintB && q.type !== 'kanji-write') { hintB.disabled = over || hints >= (q.hints?.length || 0); } };
    const pane = $(stage, 'section.ask'), more = () => pane.classList.toggle('more', pane.scrollHeight - pane.clientHeight - pane.scrollTop > 6); // 横向きの低い画面では、文の側だけが動く（style.css）
    const reveal = h => { if (/auto|scroll/.test(getComputedStyle(pane).overflowY)) { pane.scrollTo({ top: h.offsetTop - pane.offsetTop, behavior: 'smooth' }); return; } const b = x => x?.getBoundingClientRect(), top = (b(document.querySelector('.bar,.playbar,header'))?.bottom || 0) + 8, an = $(stage, '.ans'), dock = an && getComputedStyle(an).position === 'sticky' && getComputedStyle(an).bottom !== 'auto', low = (dock ? b(an) : b($(stage, '.foot')))?.top ?? innerHeight, y = b(h).top - top; scrollBy({ top: Math.min(y, Math.max(b(h).bottom, dock ? 0 : b(an)?.bottom || 0) - low + 8), behavior: 'smooth' }); }; // ヒントと答えのらんが、いっしょに見える所まで動かす
    const addHint = () => { if (hints < (q.hints?.length || 0)) { hintBox.insertAdjacentHTML('beforeend', `<div class="hint">${ICON.bulb}<p>${renderText(q.hints[hints++])}</p></div>`); reveal(hintBox.lastElementChild); } syncHint(); };
    const submit = () => {
      if (over || !input) return;
      if (!input.ready()) { input.next?.(); return; }
      const v = input.value(), g = gradeAnswer(q, v);
      if (q.type === 'free') { over = true; input.show(true); return finishQ('ok', v, true); }
      if (g.note) { hintBox.insertAdjacentHTML('beforeend', `<div class="hint near"><p>${L('おしい！', 'おしい！ 大きさは合っているよ。')}${{ reduce: L('', 'もっと簡単な分数にできるかな？'), frac: L('ぶんすうで かこう。', '分数で書こう。'), dec: L('しょうすうで かこう。', '小数で書こう。') }[g.note]}</p></div>`); hintBox.lastElementChild.scrollIntoView({ block: 'nearest' }); return; }
      if (test) { over = true; return finishTestQ(g.ok ? 'ok' : 'ng', v); }
      if (g.ok) { over = true; input.show(true); return finishQ(tries === 0 && hints === 0 && !assisted ? 'ok' : 'hint', v); }
      tries++; streak = 0;
      if (tries < max) { if (high) s.redo = 1; wrong.push(said(q, v)); play('ng'); stage.querySelector('.input').animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 90, iterations: 3 }); if (high) hintBox.insertAdjacentHTML('beforeend', `<div class="hint near"><p>${L('おしい！ こたえなおしは この 1かいだけ。よく みて みよう。', 'おしい。答え直しはこの1回だけ。よく見直してみよう。')}</p></div>`); else if (hints < (q.hints?.length || 0)) addHint(); else hintBox.insertAdjacentHTML('beforeend', `<div class="hint near"><p>${L('おしい！ もういちど かんがえてみよう。', 'おしい。もう一度考えてみよう。')}</p></div>`); input.reset(); return; }
      over = true; if (high) $(stage, '.input').inert = true; else input.show(false); finishQ('ng', v); // ハイレベルは、正解を見せない
    };
    input = null;
    const mk = makeInput(q, $(stage, '.input'), { change: () => { if (okB && input) okB.disabled = over || !input.ready(); }, submit, cleanup: f => cleanups.push(f), assisted: v => { assisted ||= v; } }); input = mk;
    if (okB) { okB.onclick = submit; okB.disabled = !input.ready(); }
    if (hintB) hintB.onclick = q.type === 'kanji-write' ? () => { play('hint'); input.demo(); } : () => { play('hint'); addHint(); }; syncHint();
    if (q.type === 'listen') {
      // 音が鳴り始めるまで、答えは押せない。声の出ない端末では、点に数えずに次へ進む
      const box = $(stage, '.input'), note = $(stage, '.novoice'), btns = stage.querySelectorAll('[data-say1],[data-say2]'), lang = q.lang || 'en-US'; box.inert = true;
      const talk = async (b, auto) => {
        btns.forEach(x => x.classList.toggle('playing', x === b)); const r = await say(q.speech, { lang, auto, rate: b.matches('[data-say2]') ? .6 : .9, started: () => { box.inert = false; note.hidden = true; } });
        if (gone || lastQ !== q || r === 'stop') return; b.classList.remove('playing'); if (r === 'none' && !over) noVoice();
      };
      const noVoice = () => {
        over = true; hush(); box.inert = true; btns.forEach(x => { x.disabled = true; }); note.className = 'novoice bad'; note.hidden = false; note.textContent = L('この たんまつでは おとが でません。この もんだいは とばすね。', 'この端末では音が出ません。この問題は飛ばします（点には入りません）。');
        const f = $(stage, '.foot'); f.innerHTML = `<button class="btn main" data-skip>${L('つぎへ', '次へ')}</button>`; f.firstChild.onclick = () => { s.asked.push(q.key); s.res.push('skip'); (s.said ||= []).push(''); s.done = s.asked.length; save(); next(); };
      };
      btns.forEach(b => { b.onclick = () => talk(b); }); const tm = setTimeout(() => talk(btns[0], true), 350); cleanups.push(() => clearTimeout(tm));
    }
    if (memo) memoPad($(stage, '.memo')); if (q.type === 'number') { pane.onscroll = more; const ro = new ResizeObserver(more); [pane, ...pane.children].forEach(x => ro.observe(x)); cleanups.push(() => ro.disconnect()); }
    scrollTo(0, 0);

    function finishTestQ(result, v) { done(q, s, result, trace(v)); play('tap'); next(); } // テストの間は、合っているかを音でも教えない
    function finishQ(result, v, isFree = false) {
      if (isFree && test) { done(q, s, 'ok', { ...trace(v), free: true }); return next(); }
      const before = mist(), out = done(q, s, result, { ...trace(v), free: isFree }), good = result !== 'ng', id = heroFor(q.subject, s.kind); $(stage, '.foot').remove(); streak = result === 'ok' ? streak + 1 : 0; if (!test && left() <= 0) { pace.last(); scene(tune, { soft: !good }); } if (good) play('ok', { n: Math.max(1, streak) }); else play('ng'); if (show) play(good ? 'hit' : 'guard', { id }, good ? .1 : .3);
      const head = isFree ? L('かけたね！ おうちの ひとに みてもらおう。', '書けたね。おうちの人に見てもらおう。') : result === 'ok' ? L(...pick([['せいかい！', '正解！'], ['やったね！', 'その調子！'], ['ばっちり！', 'お見事！']])) : result === 'hint' ? s.kind === 'high' ? L('できたね！', 'できたね！') : L('できたね！ あした もういちど やってみよう。', 'できたね。明日もう一度出すよ。') : s.kind === 'high' ? L('おしい！ また ちょうせん しよう。', 'おしい！ また挑戦しよう。') : L('だいじょうぶ。あした また でるよ。', 'だいじょうぶ。明日また出すよ。');
      const veil = s.kind === 'high' && result === 'ng'; // クリアするまで、正解も解説も見せない。考え方だけ
      const ans = veil ? `<p><b>${L('かんがえかた', '考え方')}</b><br>${q.hints?.[0] ? renderText(q.hints[0]) : L('もんだいを もういちど よく よもう。', '問題をもう一度よく読もう。')}</p><p class="small">${L('こたえは、クリアするまで ひみつだよ。', '答えは、クリアするまで秘密だよ。')}</p>` : isFree ? `<p><b>${L('おてほん', '模範解答')}</b><br>${renderText(q.model)}</p>${q.points?.length ? `<p><b>${L('みる ところ', '見る点')}</b></p><ul>${q.points.map(p => `<li>${renderText(p)}</li>`).join('')}</ul>` : ''}` : result === 'ng' && q.type !== 'kanji-write' ? `<p class="right-ans"><b>${L('こたえ', '答え')}</b> ${answerHtml(q)}</p>` : '';
      const sh = document.createElement('div'); sh.className = `sheet ${isFree || result === 'ok' ? 'ok' : result}`; sh.setAttribute('role', 'status');
      sh.innerHTML = `<div class="in"><div class="shead${show ? ' fight' : ''}">${show ? battle(kid, { hero: heroFor(q.subject, s.kind), foe, act: good ? 'hit' : 'guard', from: before, to: mist() }) : mascot(good ? 'cheer' : 'think', kid.color)}<div><h2>${head}</h2>${out.up ? `<p class="up">${L('3もん れんぞく！ むずかしく なるよ', '3問連続正解！ 次から難しくなるよ')}</p>` : ''}${fx() && out.king ? `<p class="up">${castName('king')}「${kingLine(out.king[0])}」</p>` : ''}</div></div><div class="sbody">${q.type === 'listen' && !veil ? `<p lang="${q.lang || 'en'}"><button type="button" class="en" data-say="${q.speech.replace(/"/g, '&quot;')}">${q.speech}</button></p>` : ''}${ans}${q.explain && !veil ? `<p>${renderText(q.explain)}</p>` : ''}${q.explainSvg && !veil ? `<div class="fig">${q.explainSvg}</div>` : ''}</div><button class="btn main big" data-next>${L('つぎへ', '次へ')}</button></div>`;
      el.append(sh); stage.style.paddingBottom = sh.offsetHeight + 24 + 'px';
      const nb = $(sh, '[data-next]'); nb.focus({ preventScroll: true }); nb.onclick = () => { sh.remove(); stage.style.paddingBottom = ''; next(); };
    }
  }
  /** テストの直しが進んだ時：クリアした単元か、あと何問か */
  function fixNews() {
    return was.map(x => { const left = fixing(kid, x.unit), end = isFinished(kid, x.unit); return end || (left && left.length < x.left.length) ? `<p class="lead">${renderText(x.unit.title)}：${end ? L('なおせたね！ クリア！', '全部直して、クリア！') : fixText(left)}</p>` : ''; }).join('');
  }
  function testResult(s, score, total) {
    clean(); const pass = score >= total * TEST_PASS; play(pass ? 'done' : 'ok'); if (show) play(pass ? 'beat' : 'hit', { id: lead }, .25); scene(pass ? 'party' : 'boss');
    stage.innerHTML = `<div class="center">${show ? battle(kid, { hero: bossTeam(kid, sub), foe, act: pass ? 'clear' : 'hit', from: 1, to: 1 - .7 * score / Math.max(1, total), big: true }) : mascot(pass ? 'cheer' : 'smile', kid.color)}${show ? `<p class="foename">${pass ? L('モヤンの きりが はれた！', 'モヤンのきりが晴れた！') : score ? L('きりが うすく なったよ。また いっしょに たたかおう。', 'きりがうすくなった。また、いっしょに戦おう。') : L('また いっしょに たたかおう。', 'また、いっしょに戦おう。')}</p>` : ''}<p class="kicker">${L('まとめテスト', 'まとめテスト')}</p><div class="score"><b>${score}</b> / ${total}</div><p>${pass ? L('ごうかく！ この たんげんは クリア！', '合格！ この単元はクリア！') : fixing(kid, app.content.unit(s.unitId)) ? `${fixText(fixing(kid, app.content.unit(s.unitId)))}<br>${L('あしたから すこしずつ でるよ。', '明日から少しずつ出るよ。もう一度テストを受けてもいいよ。')}` : L('まちがえた もんだいは あした また でるよ。', 'まちがえた問題は明日また出ます。直してからもう一度受けよう。')}</p></div>
      <h2>${L('こたえあわせ', '答え合わせ')}</h2><ol class="review">${s.asked.map((k, i) => { const q = app.content.question(k); if (!q) return ''; const r = s.res[i]; return `<li class="${r}"><span class="rm">${r === 'ok' ? '○' : r === 'free' || r === 'skip' ? '—' : '×'}</span><div><p>${renderText(q.prompt)}</p>${r === 'ng' && s.said?.[i] ? `<p class="small">${L('きみの こたえ', '自分の答え')}：${renderText(s.said?.[i] || '')}</p>` : ''}<p><b>${L('こたえ', '答え')}</b> ${answerHtml(q)}</p>${r === 'ng' ? `<p class="ex">${renderText(q.explain || '')}</p>` : ''}</div></li>`; }).join('')}</ol><div class="foot"><button class="btn main big" data-n>${L('つぎへ', '次へ')}</button></div>`;
    $(stage, '[data-n]').onclick = () => { s.done = s.count; plan.i++; save(); intro(); }; scrollTo(0, 0);
  }
  /** 終わりの絵。進化した時は、進化の場面 */
  const ending = () => evoNews() ? evoScene(evoNews()) : battle(kid, { hero: lead, foe, act: isTest ? 'ready' : 'clear', from: isTest ? .4 : mist(), big: true });
  async function finish() {
    clean(); bar(); const r = end(true), { goal, race } = r; outro(r); if (r.high?.y && store.state.link) { stage.innerHTML = `<div class="center finish"><p class="lead">${L('ゴールドを かくにんして いるよ…', 'ゴールドを確認しているよ…')}</p></div>`; await highDone(kid, r); if (gone || !stage.isConnected) return; } else await highDone(kid, r);
    if (les) { r.steps = goldCheck(kid); save(); return lessonFinish(goal, r); }
    if (plan.race) return raceFinish(race);
    stage.innerHTML = `<div class="center finish">${confetti()}${show ? ending() + levelNews(kid, lead) : mascot('cheer', kid.color)}<h1>おつかれさま！</h1>${rankNewsHtml()}
      <div class="sums">${start.n ? `<div><b>${start.ok}<small> / ${start.n}</small></b><span>${L('いちどで せいかい', '一度で正解')}</span></div>` : ''}${start.ups ? `<div><b>${start.ups}</b><span>${L('むずかしさ アップ', '難しさアップ')}</span></div>` : ''}</div>
      <button class="btn main big" data-h>${L('もどる', 'もどる')}</button></div>`;
    $(stage, '[data-h]').onclick = onExit;
  }
  /** 王との計算の勝負の終わり。負けても、からかわない */
  function raceFinish(r) {
    const king = r.old == null ? L('きみの きろくだ。つぎは これを こえて みせよ。', 'これが君の記録だ。次は、これをこえてみせよ。') : r.win ? kingLine({ kind: 'race' }) : L('よい しょうぶだった。また いつでも くるがよい。', '良い勝負だった。いつでも来るがよい。');
    stage.innerHTML = `<div class="center finish">${r.win ? confetti() : ''}${fx() ? `<div class="kingpic">${heroPic('king')}</div>` : mascot('cheer', kid.color)}<h1>${r.win ? L('かった！', '勝った！') : L('しょうぶ おわり！', '勝負終わり！')}</h1><p class="lead">${castName('king')}「${king}」</p><div class="sums"><div><b>${r.v}</b><span>${L('1もんの びょう', '1問の秒数')}</span></div>${r.old != null ? `<div><b>${r.old}</b><span>${L('まえの じぶん', '前の自分')}</span></div>` : ''}<div><b>${start.ok}<small> / ${start.n}</small></b><span>${L('いちどで せいかい', '一度で正解')}</span></div></div><button class="btn main big" data-h>${L('もどる', 'もどる')}</button></div>`;
    $(stage, '[data-h]').onclick = onExit; scrollTo(0, 0);
  }
  /** レッスンの終わり。goal はちょうど今日の目標に届いた時 */
  function lessonFinish(goal, r) {
    const off = isRest(today()), g = goalState(kid, today(), app.grade, app.content), early = goal && g.n < g.max;
    stage.innerHTML = `<div class="center finish${goal ? ' goal' : ''}">${goal ? confetti() : ''}${goal && !show ? `<span class="goalflag">${ICON.flag}</span>` : ''}${show ? ending() : mascot('cheer', kid.color)}<h1>${les.k === 'high' ? plan.high && highClear(plan.steps[0].res, plan.steps[0].count) ? L('ハイレベル クリア！', 'ハイレベル、クリア！') : L('いい ちょうせん だったね！', 'いい挑戦だった！') : goal ? L('きょうの もくひょう たっせい！', '今日の目標、達成！') : L('1かい おわり！', '1回終わり！')}</h1>${les.k === 'high' && !highClear(plan.steps[0].res, plan.steps[0].count) ? `<p>${L('この もんだいは あしたから また ちょうせん できるよ。', 'この組には、明日からまた挑戦できるよ。')}</p>` : ''}${off && !g.reached ? '' : goalDots(g)}${treasure(kid, r)}${fixNews()}${stepNews(kid, r)}${rankNewsHtml()}
      <p class="lead">${goal ? early ? L('たくさん がんばったね！ ここで おしまいで いいよ。', '十分がんばったから、ここで達成！ 終わりにしていいよ。') : L('ここで おしまいで いいよ。やりたい ひとは もう1かい！', 'ここで終わりにしていいよ。やりたい人は、もう1回！') : off && !g.reached ? L('おやすみの ひも がんばったね！ いつでも おしまいで いいよ。', 'お休みの日も、がんばったね！ いつ終わりにしてもいいよ。') : g.reached ? aheadText(kid) || L('もくひょうの あとも がんばったね！', '目標のあとも、がんばったね！') : L(`もくひょうまで あと ${g.left}かい。`, `目標まであと${g.left}回。`)}</p>${nextText(kid) ? `<p class="nextday">${nextText(kid)}</p>` : ''}
      <div class="sums">${start.n ? `<div><b>${start.ok}<small> / ${start.n}</small></b><span>${L('いちどで せいかい', '一度で正解')}</span></div>` : ''}${start.ups ? `<div><b>${start.ups}</b><span>${L('むずかしさ アップ', '難しさアップ')}</span></div>` : ''}</div>${show ? levelNews(kid, lead) : ''}${goal ? omakeCard(kid) : ''}
      </div><div class="foot two"><button class="btn ${g.reached ? '' : 'main '}big" data-more>${moreText(kid, g) || L('つぎの 1かい', '次の1回')}</button><button class="btn ${g.reached ? 'main ' : ''}big" data-h>${g.reached ? L('おしまい', 'おしまい') : L('ひとやすみ', 'ひと休み')}</button></div>`;
    $(stage, '[data-h]').onclick = () => go('home'); $(stage, '[data-more]').onclick = () => go('play'); $(stage, '[data-choose]')?.addEventListener('click', () => go('gold')); $(stage, '[data-omake]')?.addEventListener('click', () => omake(kid)); treasureActs(stage); scrollTo(0, 0);
  }
  el.addEventListener('click', e => { const b = e.target.closest('[data-say]'); if (!b) return;
    el.querySelectorAll('.playing').forEach(x => x.classList.remove('playing')); b.classList.add('playing');
    say(b.dataset.say, { lang: b.closest('[lang^=ja]') ? 'ja-JP' : 'en-US', rate: .85 }).then(r => { if (r !== 'stop') b.classList.remove('playing'); if (r === 'none' && !b.nextElementSibling?.matches('.novoice')) b.insertAdjacentHTML('afterend', `<small class="novoice">${L('（おとが でません）', '（この端末では音が出ません）')}</small>`); });
  });
  intro();
  return () => { gone = true; clean(); end(false); };
});
/** どの日の分まで終わって、何日分先へ進んでいるか。まだなら空。日数だけだと、その日の1回で全部進んだように見えるので、日付も出す */
const md = day => { const [, m, d] = day.split('-').map(Number); return { m, d, ka: (d > 1 && d < 11) || [14, 20, 24].includes(d) ? 'か' : 'にち' }; };
/** あと何回で、次の日の分が終わるか。今日の目標の後と、お休みの日だけ（目標の前は「もくひょうまで あと○かい」が出ている）。まちがい直しが残っている時は、先にそれを出すので出さない */
const nextText = kid => { const { more, next } = aheadTo(kid, app.content, today()); if (!more || redoKeys(kid, app.content, today()).length || !(isRest(today()) || goalState(kid, today(), app.grade, app.content).reached)) return ''; const { m, d, ka } = md(next); return L(`あと ${more}かいで ${m}がつ${d}${ka}の ぶんも おわるよ`, `あと${more}回で、${m}月${d}日の分も終わるよ`); };
const aheadText = kid => { const { n, day } = aheadTo(kid, app.content, today()); if (!n) return ''; const { m, d, ka } = md(day); return L(`${m}がつ${d}${ka}の ぶんまで おわってるよ！ ${n}にちぶん おおいよ`, `${m}月${d}日の分まで終わってるよ！ ${n}日分多いよ`); };
/** 目標の後のボタン。まちがいが残っている時は解き直し、なければ次の日の分 */
const moreText = (kid, g) => !g.reached ? '' : redoKeys(kid, app.content, today()).length ? L('まちがいを ときなおす', 'まちがいを解き直す') : !monthMap(kid, app.content, today()).left && !canAhead(kid, app.content) ? L('ふくしゅうを つづける', '復習を続ける') : L('つぎの ひの ぶんへ', '次の日の分へ');
/** 正解の見せ方。絵だけの選択肢は絵で出す。線むすびに絵がある時は、組ごとにならべる */
const sideHtml = c => c.svg && !c.text ? `<span class="apic">${c.svg}</span>` : `<span>${renderText(choiceText(c))}</span>`;
function answerHtml(q) { if (q.type === 'match' && q.pairs.some(p => p.some(c => c.svg && !c.text))) return `<span class="apairs">${q.pairs.map(p => `<span class="apair">${sideHtml(p[0])}<i>—</i>${sideHtml(p[1])}</span>`).join('')}</span>`; const c = q.type === 'choice' || q.type === 'listen' ? q.choices[q.answer] : null; return c?.svg && !c.text ? `<span class="apic">${c.svg}</span>` : renderText(answerText(q)); }
const confetti = () => `<div class="confetti" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--x:${(i * 53) % 100};--d:${(i * 37) % 90 / 100}s;--h:${(i * 67) % 360}"></i>`).join('')}</div>`;
const pick = a => a[Math.floor(Math.random() * a.length)];
function said(q, v) {
  switch (q.type) { case 'number': return v.map(x => /\//.test(x) ? `{${x}}` : x).join('、'); case 'choice': case 'listen': return answerText({ ...q, answer: v }); case 'multi': return answerText({ ...q, answer: [...v].sort() }); case 'order': return v.join(' → '); case 'match': return q.pairs.map((p, i) => `${choiceName(p[0])} — ${v[i] == null ? '' : choiceName(q.pairs[v[i]][1])}`).join('、'); case 'kanji-write': return ''; default: return String(v); }
}
function memoPad(d) {
  const cv = $(d, 'canvas'); let g = null, p = null;
  const setup = () => { if (!d.open || g) return; const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1; cv.width = r.width * k; cv.height = r.height * k; g = cv.getContext('2d'); g.scale(k, k); g.lineWidth = 2.6; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#1d2b4f'; };
  d.addEventListener('toggle', setup); const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.onpointerdown = e => { if (!g) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); p = at(e); }; cv.onpointermove = e => { if (!p) return; const n = at(e); g.beginPath(); g.moveTo(...p); g.lineTo(...n); g.stroke(); p = n; }; cv.onpointerup = cv.onpointercancel = () => { p = null; };
  for (const t of ['touchstart', 'touchmove']) cv.addEventListener(t, e => e.preventDefault(), { passive: false });
  $(d, '[data-wipe]').onclick = () => g?.clearRect(0, 0, cv.width, cv.height);
}

return { freePlan, LESSON, bonusName, lessonColor, lessonTitle, fixText, halfway, goalDots, stepName, stepColor, nextText, aheadText, moreText };
})();
const mjs_ui_home_js = (() => {
// 子どもの選択、ホーム、教科と単元、漢字の練習。
const { book, app, store, save, emit, view, go, L, low, $, acts, loadKid, loadStrokes, today, toast, modal, audioRows, audioActs } = mjs_ui_app_js;
const { mascot, ICON, COLORS, top } = mjs_ui_art_js;
const { fx, battle, kingCard, omake, omakeCard, racePlan, facePic } = mjs_ui_battle_js;
const { foeFor, heroFor, heroInfo, teamFor } = mjs_core_hero_js;
const { rankCard, rankIntro } = mjs_ui_rank_js;
const { goldCard, goldCheck, highCard, boostEnd, lightIntro } = mjs_ui_gold_js;
const { CAST, FOE_NAME } = mjs_core_story_js;
const { SUBJECTS, subjectsFor, usable } = mjs_core_content_js;
const { renderText, esc } = mjs_core_text_js;
const { nextLesson, redoKeys, lessonMinutes, goalState, monthMap, monthPct, activeUnit, canAhead } = mjs_core_path_js;
const { fixLeft } = mjs_core_high_js;
const { isFinished, unitProgress, peekUnit, fixing } = mjs_core_progress_js;
const { addDays, gradeOf, parseDay } = mjs_core_dates_js;
const { freePlan, halfway, goalDots, LESSON, lessonColor, lessonTitle, fixText, aheadText, nextText, moreText, bonusName } = mjs_ui_play_js;
const { PARENTS } = mjs_core_log_js;
const { makeWriter } = mjs_ui_writer_js;
const { isRest } = mjs_core_workday_js;
const { pun } = mjs_core_generators_js;

view('who', el => {
  el.innerHTML = `<div class="page center"><div class="logo">${mascot('smile', 'sky')}<h1>かしこ<span>イージー</span></h1></div><p class="lead">だれが つかう？</p><div class="whos">${store.state.kids.map(k => `<button class="who" data-act="pick" data-id="${esc(k.id)}" style="--c:${COLORS[k.color][0]};--s:${COLORS[k.color][1]}">${mascot('smile', k.color)}<b>${esc(k.name)}</b><small>小${gradeOf(k, today())}</small></button>`).join('')}</div><button class="btn ghost" data-act="parent">${ICON.people}おうちの人</button>${store.volatile || book.volatile ? '<p class="warn">この開き方では記録が残りません（ためし用）。</p>' : ''}</div>`;
  acts(el, { pick: async b => { await loadKid(store.state.kids.find(k => k.id === b.dataset.id)); go('home'); }, parent: () => go('pin') });
});

const restN = map => (map.rest || []).reduce((t, r) => t + r.left, map.restRev || 0);
view('home', el => {
  const kid = app.kid; goldCheck(kid); const half = halfway(), plan = half || nextLesson(kid, app.content), g = goalState(kid, today(), app.grade, app.content), off = isRest(today()) && !g.reached, map = monthMap(kid, app.content, today()), mfix = fixLeft(kid, app.content, map, today()), redo = redoKeys(kid, app.content, today()).length, far = aheadText(kid);
  const mon = (parseDay(today()).getDay() + 6) % 7, week = Array.from({ length: 7 }, (_, i) => addDays(today(), i - mon));
  const seen = new Set(store.state.seen || []), back = book.log.events(kid.id).filter(e => e.type === 'mark' && !(e.at < kid.fresh) && !seen.has(e.id));
  const subs = subjectsFor(app.grade).map(s => ({ s, m: SUBJECTS[s], list: usable(app.content, app.grade, today()).units.filter(u => u.subject === s && u.ready), u: activeUnit(kid, app.content, s, today()) }));
  el.innerHTML = `<header class="hometop"><button class="kidbtn" data-act="who" aria-label="${L('ひとを かえる', '人をかえる')}">${mascot('smile', kid.color)}<span><b>${esc(kid.name)}</b><small>${L('かえる', '人をかえる')}</small></span></button><button class="round snd" data-act="audio" aria-label="${L('おと', '音の設定')}">${ICON.sound}</button></header>
  <div class="page homegrid"><section class="today${g.reached ? ' reached' : ''}"><div class="thead"><div><h1>${g.reached ? L('きょうの もくひょう たっせい！', '今日の目標、達成！') : off ? L('きょうは おやすみの ひ', '今日はお休みの日') : L('きょうの がくしゅう', '今日の学習')}</h1><p>${!plan ? L('もんだいを じゅんびちゅうだよ。', '問題を準備中です。') : g.reached ? redo ? L(`まちがいを ${redo}もん ぜんぶ なおすと、つぎの ひの ぶんへ すすめるよ。`, `まちがい${redo}問を全部直すと、次の日の分へ進めるよ。`) : L('おしまいで いいよ。つぎの ひの ぶんも できるよ。', '終わりにしてOK。次の日の分もできるよ。') : off ? L('やりたい ときだけで いいよ。やった ぶんは すすむよ。', 'やりたい時だけでいいよ。やった分は進むよ。') : L(`もくひょうまで あと ${g.left}かい`, `目標まであと${g.left}回`)}</p>${far ? `<p class="ahead">${ICON.flag}<b>${far}</b></p>` : ''}${plan && nextText(kid) ? `<p class="nextday">${nextText(kid)}</p>` : ''}</div>${fx() && plan ? '' : mascot(g.reached ? 'cheer' : 'smile', kid.color)}</div>
    ${fx() && plan ? `${battle(kid, { hero: heroFor(plan.les.s, plan.les.b), foe: foeFor(kid, plan.les) })}<p class="foename">${L(`あいては ${FOE_NAME[foeFor(kid, plan.les)]}`, `相手は ${FOE_NAME[foeFor(kid, plan.les)]}`)}</p>` : ''}
    ${plan ? `${off ? '' : goalDots(g)}<div class="nextl" style="--c:${lessonColor(plan.les).c};--s:${lessonColor(plan.les).soft}"><span class="node">${LESSON[plan.les.k][1]}</span><span class="tl"><small>${plan.les.s ? `${L(SUBJECTS[plan.les.s].g, SUBJECTS[plan.les.s].n)}　` : ''}${LESSON[plan.les.k][0]}</small><b>${plan.steps[0]?.b === 'redo' ? bonusName('redo') : lessonTitle(plan.les)}</b><small class="mn">${L('だいたい', '約')} ${lessonMinutes(plan, app.content)}${L(pun(lessonMinutes(plan, app.content)), '分')}</small></span></div>
    <button class="btn main big go" data-act="start">${half ? L('つづきから', '続きから') : moreText(kid, g) || L('はじめる', '始める')}</button>` : ''}${g.reached ? omakeCard(kid) : ''}
    ${map.subs.length ? `<button class="mapbtn" data-act="map">${ICON.map}<span><b>${map.month}${L('がつの マップ', '月のマップ')}</b><span class="mpct">${L('こんげつの ぶん', '今月の分')} <b>${monthPct(map)}<i>%</i></b> ${L('おわったよ', '終わった')}</span><small>${map.left ? L(`こんげつは あと ${map.left}かい`, `今月はあと${map.left}回`) : `${L('こんげつの ぶんは ぜんぶ おわったよ！', '今月の分は全部終わったよ！')}${mfix ? L(` まちがいなおしが あと ${mfix}もん`, ` まちがい直しがあと${mfix}問`) : restN(map) ? L(` まえの つきの のこりが ${restN(map)}かい`, ` 前の月の残りが${restN(map)}回`) : !canAhead(kid, app.content) ? L(' ふくしゅうと ハイレベルが できるよ', ' 復習とハイレベルができるよ') : L(' つぎの つきへ すすめるよ', ' 次の月の分へ進めるよ')}`}</small><span class="track"><i style="width:${map.total ? map.n / map.total * 100 : 100}%"></i></span></span></button>` : ''}
    <ul class="week" aria-label="${L('こんしゅう', '今週')}">${week.map((k, i) => `<li class="${kid.days[k]?.done ? 'st' : kid.days[k]?.n ? 'half' : ''}${i === mon ? ' td' : ''}"><small>${'月火水木金土日'[i]}</small><i>${kid.days[k]?.done ? ICON.check : ''}</i></li>`).join('')}</ul></section>
  <section class="side">${highCard(kid)}<button class="card heroes" data-act="heroes"><span class="pics">${teamFor(app.grade).slice(0, 3).map(id => facePic(id, heroInfo(kid, id).stage)).join('')}</span><span><b>${L('ヒーローを そだてる', 'ヒーローを育てる')}</b><small>${L(`${CAST[teamFor(app.grade)[0]].n} Lv ${heroInfo(kid, teamFor(app.grade)[0]).lv}`, `Lv ${Math.max(...teamFor(app.grade).map(id => heroInfo(kid, id).lv))}まで育ったよ`)}</small></span></button>${goldCard(kid)}${rankCard(kid)}${back.length ? `<button class="card letter" data-act="letters">${mascot('cheer', kid.color)}<span><b>${L('おうちの ひとから へんじが あるよ', 'おうちの人から返事があります')}</b><small>${back.length}${L(back.length < 10 ? 'つ' : 'こ', '件')}</small></span></button>` : ''}
    <h2>${L('じゆうに やる', '自由にやる')}</h2><div class="subs">${subs.map(({ s, m, list, u }) => { const p = list.length ? list.reduce((t, x) => t + unitProgress(kid, app.content.unit(x.unitId)), 0) / list.length : 0; return `<button class="sub" data-act="sub" data-s="${s}" ${list.length ? '' : 'disabled'} style="--c:${m.c};--s:${m.soft}"><span class="sic">${m.i}</span><span class="st"><b>${L(m.g, m.n)}</b><small>${u ? renderText(u.title) : L('じゅんびちゅう', '準備中')}</small><span class="track"><i style="width:${Math.round(p * 100)}%"></i></span></span></button>`; }).join('')}
    <button class="sub" data-act="kanji" style="--c:#c2410c;--s:#ffe9d9"><span class="sic">${low() ? 'あ' : '漢'}</span><span class="st"><b>${L('かきじゅん', '書き順')}</b><small>${L('かんじ・ひらがな・カタカナ', '好きな漢字を選んで練習')}</small></span></button></div>${fx() ? kingCard(kid) : ''}</section></div>`;
  el.querySelector('[data-omake]')?.addEventListener('click', () => omake(kid));
  if (!rankIntro(kid) && !lightIntro(kid)) boostEnd(kid);
  acts(el, { audio: () => { modal(`<h2>${L('おと', '音')}</h2>${audioRows(kid)}`, [{ t: L('とじる', '閉じる'), cls: 'main' }]); audioActs(document.querySelector('.modal')); }, heroes: () => go('heroes'), high: () => go('play', { high: true }), rank: () => go('rank'), gold: () => go('gold'), race: () => { const p = racePlan(kid); if (p) go('play', { plan: p }); }, who: () => go('who'), start: () => go('play', half ? { plan: half } : {}), map: () => go('map'), sub: b => go('subject', { s: b.dataset.s }), kanji: () => go('kanji'), letters: () => go('letters') });
});
view('letters', el => {
  const kid = app.kid, marks = book.log.events(kid.id).filter(e => e.type === 'mark' && !(e.at < kid.fresh)), list = marks.slice(-20).reverse().map(m => ({ m, a: book.log.get(m.ref) })).filter(x => x.a);
  el.innerHTML = `${top(L('おうちの ひとから', 'おうちの人から'))}<div class="page narrow">${list.map(({ m, a }) => `<article class="card fr"><p class="small">${renderText(a.q.prompt)}</p><p class="mine">${esc(a.said || '')}</p><p class="mk"><small>${PARENTS[m.who]}より</small> <b>${{ a: '◎', b: '○', c: '△' }[m.mark]}</b> ${esc(m.text || { a: L('とても いいね！', 'とてもよく書けています'), b: L('いいね！', 'よく書けています'), c: L('もういちど かいてみよう', 'もう一度書いてみよう') }[m.mark])}</p></article>`).join('')}</div>`;
  store.state.seen = [...new Set([...(store.state.seen || []), ...marks.map(m => m.id)])].slice(-400); save(); acts(el, { back: () => go('home') });
});
view('subject', (el, { s }) => {
  const kid = app.kid, m = SUBJECTS[s], cur = activeUnit(kid, app.content, s, today()), list = usable(app.content, app.grade, today()).units.filter(u => u.subject === s && u.ready);
  el.innerHTML = `${top(L(m.g, m.n))}<div class="page narrow"><ul class="units" style="--c:${m.c};--s:${m.soft}">${list.map(u => { const x = app.content.unit(u.unitId), fin = isFinished(kid, x), p = unitProgress(kid, x); return `<li><button data-act="unit" data-u="${u.unitId}" class="${u.unitId === cur?.unitId ? 'cur' : ''}"><span class="ring" style="--p:${p * 100}">${fin ? ICON.crown : `${Math.round(p * 100)}%`}</span><span><b>${renderText(u.title)}</b><small>${u.unitId === cur?.unitId ? L('いま ここ', '今ここ') : ''}${u.grade !== app.grade ? `　小${u.grade}` : ''}</small></span></button></li>`; }).join('')}</ul></div>`;
  acts(el, { back: () => go('home'), unit: b => go('unit', { id: b.dataset.u }) }); el.querySelector('.cur')?.scrollIntoView({ block: 'center' });
});
view('unit', (el, { id }) => {
  const kid = app.kid, u = app.content.unit(id), m = SUBJECTS[u.subject], st = peekUnit(kid, u), best = Math.max(-1, ...st.tests.map(t => t.score / t.total)), back = () => go('unit', { id });
  el.innerHTML = `${top(renderText(u.title))}<div class="page narrow unitpage" style="--c:${m.c};--s:${m.soft}"><div class="center">${mascot(isFinished(kid, u) ? 'cheer' : 'smile', kid.color)}<p class="stars" aria-label="${L('むずかしさ', '難しさ')} ${st.level}">${[1, 2, 3].map(i => `<i class="${i <= st.level ? 'on' : ''}">★</i>`).join('')}</p><p>${L('いまの むずかしさ', '今の難しさ')}：${['', L('きほん', '基本'), L('ふつう', '標準'), L('チャレンジ', '応用')][st.level]}</p>${fixing(kid, u)?.length ? `<p class="fixl">${ICON.redo}${fixText(fixing(kid, u))}</p>` : ''}</div>
  <button class="btn big wide" data-act="lesson" ${u.lesson.length ? '' : 'disabled'}>${ICON.book}${L('せつめいを よむ', '説明を読む')}</button><button class="btn main big wide" data-act="drill" ${u.practice.length ? '' : 'disabled'}>${ICON.pen}${L('もんだいを とく', '問題を解く')}</button><button class="btn big wide" data-act="test" ${u.tests.length ? '' : 'disabled'}>${ICON.crown}${L('まとめテスト', 'まとめテスト')}${best >= 0 ? `<small>${L('さいこう', '最高')} ${Math.round(best * 100)}${L('てん', '点')}</small>` : ''}</button></div>`;
  acts(el, { back: () => go('subject', { s: u.subject }), lesson: () => go('play', { plan: freePlan({ kind: 'lesson', unitId: id, count: 1 }), back }), drill: () => go('play', { plan: freePlan({ kind: 'unit', unitId: id, count: low() ? 6 : 10 }), back }), test: () => go('play', { plan: freePlan({ kind: 'test', unitId: id, count: u.tests.length }), back }) });
});
const HIRA = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'], KATA = HIRA.map(c => String.fromCharCode(c.charCodeAt(0) + 0x60));
view('kanji', async (el, { set } = {}) => {
  const st = await loadStrokes(), kid = app.kid, sets = {}; const ks = app.index.kanji;
  for (const g of Object.keys(ks).map(Number).filter(g => g <= app.grade).sort((a, b) => b - a)) sets[`${g}年`] = ks[g].filter(c => st[c]);
  const names = low() ? [...Object.keys(sets), 'ひらがな', 'カタカナ'] : Object.keys(sets); sets['ひらがな'] = HIRA; sets['カタカナ'] = KATA; set = sets[set] ? set : names[0];
  el.innerHTML = `${top(L('かきじゅん', '書き順'))}<div class="page"><div class="seg">${names.map(n => `<button data-act="set" data-n="${n}" aria-pressed="${n === set}">${n}</button>`).join('')}</div><div class="kgrid">${sets[set].map(c => `<button data-act="ch" data-c="${c}" class="${kid.kanji[c]?.ok >= 2 ? 'ok2' : kid.kanji[c]?.ok ? 'ok1' : ''}">${c}</button>`).join('')}</div><p class="small">${L('いろが ついた じは かけた じ。', '色がついた字は、正しく書けた字。')}　書き順のデータ：KanjiVG（CC BY-SA 3.0）</p></div>`;
  acts(el, { back: () => go('home'), set: b => go('kanji', { set: b.dataset.n }), ch: b => go('write', { c: b.dataset.c, set, list: sets[set] }) });
});
const yomi = k => k ? `<p class="yomi">${k.y.map(y => `<span>${esc(y.replace('.', '・'))}</span>`).join('')}</p><p>${k.w.map(w => renderText(`{${w}}`)).join('　')}</p>` : '';
view('write', async (el, { c, set, list }) => {
  const st = await loadStrokes(), kid = app.kid; let w = null, mode = 'trace', t0 = 0; const i = list.indexOf(c);
  el.innerHTML = `${top(`<span class="kfont">${c}</span>`)}<div class="page writepage"><div class="wr"></div><div class="wside">${yomi(app.index.yomi?.[c])}<div class="msg"><span></span></div><div class="btns"><button class="btn" data-act="demo">${L('おてほん', 'お手本')}</button><button class="btn" data-act="again">${L('さいしょから', '最初から')}</button><button class="btn" data-act="mode"></button><button class="btn main" data-act="next">${L('つぎの じ', '次の字')}</button></div><p class="small">書き順のデータ：<a href="https://kanjivg.tagaini.net/" target="_blank" rel="noopener">KanjiVG</a>（Ulrich Apel、CC BY-SA 3.0）</p></div></div>`;
  const say = (t, k = '') => { const m = $(el, '.msg'); m.className = 'msg ' + k; m.firstElementChild.textContent = t; };
  const run = () => { w?.stop(); t0 = Date.now(); $(el, '[data-act=mode]').textContent = mode === 'trace' ? L('みないで かく', '見ないで書く') : L('なぞって かく', 'なぞって書く'); w = makeWriter($(el, '.wr'), [c], st, { mode, say, onDone([r]) { const ok = !r.order && !r.reverse && r.shape < 2, sec = Math.min(120, Math.round((Date.now() - t0) / 1000)); emit(kid, 'write', { ch: c, mode, ok, ink: [r.w], sec }); say(ok ? L('できた！ かきじゅん ばっちり！', 'できた！ 書き順もばっちり。') : L('さいごまで かけたね。もういちど やってみよう。', '最後まで書けた。次はまちがえずに書けるかな？'), ok ? 'ok' : ''); } }); say(mode === 'trace' ? L('あかい まるから かきはじめよう。', '赤い丸から書き始めよう。') : L('おてほんを みないで かいてみよう。', 'お手本を見ないで書いてみよう。')); };
  run(); acts(el, { back: () => go('kanji', { set }), demo: () => w.demo(), again: run, mode: () => { mode = mode === 'trace' ? 'write' : 'trace'; run(); }, next: () => go('write', { c: list[(i + 1) % list.length], set, list }) });
  return () => w?.stop();
});

return {  };
})();
const mjs_ui_map_js = (() => {
// 今月のマップ：今月の単元のレッスンをならべて見せる。丸を押すと、そのレッスンを始める。
const { play } = mjs_ui_sfx_js;
const { app, view, go, L, acts, today } = mjs_ui_app_js;
const { mascot, ICON, top } = mjs_ui_art_js;
const { SUBJECTS } = mjs_core_content_js;
const { renderText } = mjs_core_text_js;
const { renewed } = mjs_core_progress_js;
const { monthMap, monthPct, nodes, canAhead } = mjs_core_path_js;
const { fixLeft } = mjs_core_high_js;
const { LESSON, fixText } = mjs_ui_play_js;
const { fixing } = mjs_core_progress_js;
const { isNew } = mjs_core_year_js;
const { highCard, goldCheck } = mjs_ui_gold_js;

const ST = { done: ['おわった', '終わった'], open: ['できる', 'できる'], lock: ['まだ', 'まだ'] };
const fixLine = (kid, unit) => { const l = fixing(kid, unit); return l?.length ? `<p class="fixl">${ICON.redo}${fixText(l)}</p>` : ''; };
/** 月の分に入る「ふくしゅう」。回数が多いので、小さい丸で出す */
const revCard = r => `<section class="card msub mrev" style="--c:#c2410c;--s:#ffe9d9"><h2><span class="sic">${ICON.redo}</span>${L('ふくしゅう', '復習')}<small>${r.left ? L(`あと ${r.left}かい`, `あと${r.left}回`) : L('できた！', '完了！')}</small></h2><p class="small">${L('まちがえた もんだい、まえの たんげん、けいさん、かんじが でるよ。', 'まちがえた問題、前の単元、計算、漢字が出るよ。')}</p><ol class="rdots" role="img" aria-label="${r.n} / ${r.total}">${Array.from({ length: r.total }, (_, i) => `<li class="${i < r.n ? 'on' : ''}"></li>`).join('')}</ol>${r.left ? `<button class="btn wide" data-act="rev">${ICON.redo}${L('ふくしゅうを やる', '復習をやる')}</button>` : ''}</section>`;
/** 前に開いた時より進んでいたら、「進んだ」音を鳴らす（この画面を開いている間だけ覚える） */
/** 問題が新しくなって、1からやり直している単元 */
const newLine = (kid, r) => r.left && renewed(kid, r.unit) ? `<p class="small newq">${L('もんだいが あたらしく なったよ', '問題が新しくなったよ')}</p>` : '';
const was = {};
view('map', el => {
  const kid = app.kid; goldCheck(kid); const thin = isNew(today()), m = monthMap(kid, app.content, today()), mfix = fixLeft(kid, app.content, m, today()), more = thin && canAhead(kid, app.content), key = `${kid.id}.${m.month}`; if (m.n > (was[key] ?? m.n)) play('step', {}, .2); was[key] = m.n;
  const node = (x, u) => { const [name, icon] = LESSON[x.k], label = `${name}　${L(...ST[x.st])}`; return x.st === 'open' ? `<li><button class="mn k-${x.k}" data-act="go" data-u="${u.unitId}" data-k="${x.k}" aria-label="${label}">${icon}</button></li>` : `<li><span class="mn ${x.st}" role="img" aria-label="${label}">${x.st === 'done' ? ICON.check : icon}</span></li>`; };
  el.innerHTML = `${top(`${m.month}${L('がつの マップ', '月のマップ')}`)}<div class="page maps"><section class="maphead"><div><h2>${m.left ? L(`こんげつは あと ${m.left}かい`, `今月はあと${m.left}回`) : L('こんげつの ぶん、ぜんぶ おわり！', '今月の分、全部終わり！')}</h2><p class="mpct">${L('こんげつの ぶん', '今月の分')} <b>${monthPct(m)}<i>%</i></b> ${L('おわったよ', '終わった')}</p><span class="track" role="progressbar" aria-valuenow="${m.n}" aria-valuemax="${m.total}" aria-label="${L('こんげつの すすみぐあい', '今月の進み具合')}"><i style="width:${m.total ? m.n / m.total * 100 : 100}%"></i></span><p class="small">${m.left ? L(`${m.total}かいの うち ${m.n}かい おわったよ。`, `${m.total}回のうち${m.n}回終わった。`) : mfix ? L(`まちがいなおしが あと ${mfix}もん。なおすと さいごの ふしめだよ。`, `まちがい直しがあと${mfix}問。直すと最後の節目！`) : thin && !more ? L('ここからは、ふくしゅうと ハイレベルが できるよ。', 'ここからは、復習とハイレベルができるよ。') : thin ? L('つぎの つきの ぶんへ、すすめるよ。ゴールドは、その つきに なると でるよ。', '次の月の分へ進めるよ。ゴールドは、その月になると出るよ。') : L('ここからは ボーナス。にがてな もんだいや けいさんが でるよ。', 'ここからはボーナス。苦手の復習や計算、漢字が出るよ。')}</p></div>${mascot(m.left ? 'smile' : 'cheer', kid.color)}</section>
    ${highCard(kid)}${m.left || m.rest?.length || m.restRev ? '' : `<button class="btn main big wide" data-act="bonus">${thin ? ICON.flag : ICON.gift}${thin ? mfix ? L('まちがいを なおす', 'まちがいを直す') : more ? L('つぎの つきの ぶんへ', '次の月の分へ') : L('ふくしゅうを やる', '復習をやる') : L('ボーナスを やる', 'ボーナスをやる')}</button>`}
    <ul class="legend">${['learn', 'drill', ...(thin ? [] : ['challenge']), 'test'].map(k => `<li><span>${LESSON[k][1]}</span>${LESSON[k][0]}</li>`).join('')}</ul><p class="small">${thin ? L('いろの ついた まるを おすと はじまるよ。「まなぶ」が おわると、「れんしゅう」が ひらくよ。', '色のついた丸を押すと始まるよ。「まなぶ」が終わると、「れんしゅう」が開くよ。') : L('いろの ついた まるを おすと はじまるよ。「まなぶ」が おわると、「れんしゅう」と「ちょうせん」が ひらくよ。', '色のついた丸を押すと始まるよ。「まなぶ」が終わると、「れんしゅう」と「ちょうせん」が開くよ。')}</p>
    <div class="mapgrid">${m.subs.map(({ s, rows, left }) => { const c = SUBJECTS[s]; return `<section class="card msub" style="--c:${c.c};--s:${c.soft}"><h2><span class="sic">${c.i}</span>${L(c.g, c.n)}<small>${left ? L(`あと ${left}かい`, `あと${left}回`) : L('できた！', '完了！')}</small></h2>${rows.map(r => `<div class="munit"><h3>${renderText(r.unit.title)}</h3>${newLine(kid, r)}${fixLine(kid, r.unit)}<ol class="mpath">${nodes(kid, r, today()).map(x => node(x, r.unit)).join('')}</ol></div>`).join('')}</section>`; }).join('')}${m.rev?.total ? revCard(m.rev) : ''}</div>${m.rest?.length ? `<section class="card msub mrest"><h2>${L('まえの つきの のこり', '前の月の残り')}</h2><p class="small">${L('こんげつの ぶんが おわったら、つづきを やろう。', '今月の分が終わったら、続きをやろう。')}</p>${m.rest.map(r => `<div class="munit" style="--c:${SUBJECTS[r.unit.subject].c};--s:${SUBJECTS[r.unit.subject].soft}"><h3>${renderText(r.unit.title)}</h3>${newLine(kid, r)}${fixLine(kid, r.unit)}<ol class="mpath">${nodes(kid, r, today()).map(x => node(x, r.unit)).join('')}</ol></div>`).join('')}</section>` : ''}</div>`;
  acts(el, { back: () => go('home'), go: b => go('play', { unit: b.dataset.u, kind: b.dataset.k }), bonus: () => go('play'), rev: () => go('play', { rev: true }), high: () => go('play', { high: true }), gold: () => go('gold') });
});

return {  };
})();
const mjs_core_report_js = (() => {
// 親の画面に出すまとめ。どの端末でも、同じ記録からは同じものが出る。
const { replay, dayOf } = mjs_core_log_js;
const { dayKey, addDays } = mjs_core_dates_js;
const { TEST_PASS } = mjs_core_progress_js;
const { rankInfo } = mjs_core_rank_js;
const { isRest } = mjs_core_workday_js;

function report(kidId, events, today = dayKey()) {
  const wins = [], rankDays = new Map(), exams = [], byId = new Map(), marks = new Map(), days = new Map(), before = new Map();
  const D = k => { if (!days.has(k)) days.set(k, { day: k, answers: [], sessions: new Map(), lessons: [], writes: [], tests: [] }); return days.get(k); };
  const kid = replay(kidId, events, (e, out, kid) => {
    const day = dayOf(e);
    if (e.type === 'end' && kid.rank) { const x = {}; for (const s of ['all', ...Object.keys(kid.rank.sub)]) x[s] = rankInfo(kid, s, day).rp; rankDays.set(day, x); }
    if (e.type === 'exam') exams.push({ e, void: !!out.void });
    if (e.type === 'answer') {
      byId.set(e.id, e); D(day).answers.push(e);
      const b = before.get(e.key);
      if (b && b.bad && b.day < day && e.result === 'ok') { wins.push({ day, kind: 'fix', text: e.q.prompt, subject: e.subject }); b.bad = false; }
      if (e.result === 'ng' || e.result === 'hint') before.set(e.key, { bad: true, day }); else if (!b) before.set(e.key, { bad: false, day });
      if (out.up) wins.push({ day, kind: 'up', unitId: e.unitId, subject: e.subject });
    } else if (e.type === 'test') { D(day).tests.push(e); if (e.total && e.score >= e.total * TEST_PASS) wins.push({ day, kind: 'test', unitId: e.unitId, score: e.score, total: e.total }); }
    else if (e.type === 'start') D(day).sessions.set(e.sid, { start: e }); else if (e.type === 'end') { const d = D(day), s = d.sessions.get(e.sid) || {}; d.sessions.set(e.sid, { ...s, end: e }); }
    else if (e.type === 'lesson') D(day).lessons.push(e);
    else if (e.type === 'write') { D(day).writes.push(e); if (e.ok && e.mode === 'write' && !before.has('w' + e.ch)) { before.set('w' + e.ch, {}); wins.push({ day, kind: 'write', text: e.ch }); } }
    else if (e.type === 'mark') { if (!marks.has(e.ref)) marks.set(e.ref, {}); marks.get(e.ref)[e.who] = e; } // 同じ人の付け直しは新しい方。2人の分は別々に残る
  });
  let streak = 0; for (let d = kid.days[today]?.n ? today : addDays(today, -1), i = 0; (kid.days[d]?.n || isRest(d)) && i < 400; d = addDays(d, -1), i++) if (kid.days[d]?.n) streak++; // 休みの日は、やらなくても切れない
  const free = [...byId.values()].filter(e => e.type === 'answer' && e.qtype === 'free').reverse();
  return { kid, wins, rankDays, exams, days, marks, streak, free, waiting: free.filter(e => !marks.has(e.id)), answers: [...byId.values()] };
}
/** 1日の様子：goal 今日の目標まで / done 最後までやった（前の形の日） / part 途中 / free 自由な練習だけ / none なし */
function dayStatus(rep, day) {
  const k = rep.kid.days[day]; if (k?.goal) return 'goal'; if (k?.done) return 'done'; const d = rep.days.get(day); if (!d) return 'none';
  return [...d.sessions.values()].some(s => s.start?.daily || s.start?.les) ? 'part' : d.answers.length || d.writes.length || d.lessons.length ? 'free' : 'none';
}

return { report, dayStatus };
})();
const mjs_ui_parent_js = (() => {
// おうちの人の画面。見せるものは全部、記録帳（log）から作る。だから、どの端末・どちらの親でも同じものが出る。
const { book, app, store, save, emit, addKid, connect, wipe, restart, backupText, restore, parentOnly, view, go, $, acts, modal, toast, loadKid, today, audioRows, audioActs } = mjs_ui_app_js;
const { mascot, ICON, COLORS } = mjs_ui_art_js;
const { SUBJECTS, subjectsFor, usable } = mjs_core_content_js;
const { renderText, esc, plainText } = mjs_core_text_js;
const { hashPin } = mjs_core_store_js;
const { rate, weakUnits, dueKeys, isFinished, fixUnits, peekUnit, unitOf } = mjs_core_progress_js;
const { nowSetting } = mjs_core_plan_js;
const { activeUnit, goalState, monthMap, monthPct, aheadDays } = mjs_core_path_js;
const { isNew } = mjs_core_year_js;
const { tune, TUNE_DAYS, TUNE_FROM } = mjs_core_tune_js;
const { QUOTA_FROM } = mjs_core_time_js;
const { fixLeft, highLeft, highOpen, HIGH_N } = mjs_core_high_js;
const { addDays, entryForGrade, gradeOf, parseDay } = mjs_core_dates_js;
const { PARENTS, dayOf } = mjs_core_log_js;
const { rankInfo, rankAdvice, peekRank, measured, TIER_NAME } = mjs_core_rank_js;
const { emblem, spark } = mjs_ui_rank_js;
const { goldPane, goldActs, waitCount, poolNote, prizeWait } = mjs_ui_gold_js;
const { goldInfo } = mjs_core_gold_js;
const { isRest } = mjs_core_workday_js;
const { report, dayStatus } = mjs_core_report_js;
const { allowed } = mjs_ui_transport_js;

const digits = (label = '4けたの数字') => `<input inputmode="numeric" autocomplete="off" maxlength="4" pattern="[0-9]*" class="pinbox" type="password" aria-label="${label}">`;
const kidForm = (k = {}, i = 0) => `<fieldset class="card kidform" data-i="${i}"><label>名前（よび名）<input name="name" maxlength="10" autocomplete="off" value="${esc(k.name || '')}"></label><label>学年<select name="grade">${[1, 2, 3, 4, 5, 6].map(g => `<option value="${g}" ${g === (k.grade || 1) ? 'selected' : ''}>小${g}</option>`).join('')}</select></label><div class="colors" role="radiogroup" aria-label="色">${Object.keys(COLORS).map(c => `<label><input type="radio" name="color${i}" value="${c}" ${c === (k.color || 'sky') ? 'checked' : ''}><span style="background:${COLORS[c][0]}"></span></label>`).join('')}</div></fieldset>`;
const readForm = f => ({ name: $(f, '[name=name]').value.trim(), grade: +$(f, '[name=grade]').value, color: $(f, '[type=radio]:checked').value });
const linkForm = () => `<label>受け口の場所（URL）<input class="lk-url" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(store.state.link?.url || '')}"></label><label>合言葉<input class="lk-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(store.state.link?.key || '')}"></label>`;
/** 手で入れた合言葉の、空白・全角・大文字のちがいを直す（合言葉は小文字・数字・「-」だけ） */
const cleanKey = v => v.normalize('NFKC').replace(/\s/g, '').toLowerCase();
async function doLink(el) {
  const url = $(el, '.lk-url').value.trim(), key = cleanKey($(el, '.lk-key').value); if (!url || !key) { toast('場所と合言葉を入れてください'); return false; } if (!allowed(url)) { toast('受け口の場所がちがいます。https://script.google.com/ から /exec までを、全部はり付けてください'); return false; }
  try { await connect({ url, key }); toast('つながりました'); return true; } catch (e) { toast('つながりません：' + e.message); return false; }
}
const setPin = v => { store.state.pinSalt = store.state.device; store.state.pin = hashPin(v, store.state.pinSalt); delete store.state.pinReset; };

view('setup', el => {
  el.innerHTML = `<div class="page narrow"><div class="logo">${mascot('smile', 'sky')}<h1>かしこ<span>イージー</span></h1></div><h2>はじめに（おうちの人へ）</h2><p>学年は4月に自動で上がります。</p>${kidForm({ grade: 5, color: 'sky' }, 0)}${kidForm({ grade: 1, color: 'sun' }, 1)}<p class="small">1人だけの時は、もう1つの名前を空のままにしてください。</p><div class="card"><label>おうちの人の暗証番号（4けた）${digits()}</label></div><p class="warn" role="alert" hidden></p><button class="btn main big wide" data-act="ok">始める</button><details class="card more"><summary>2台目の端末・控えから戻す</summary><p class="small">先にほかの端末で始めている時は、名前を入れずに、同じ受け口につないでください。</p>${linkForm()}<div class="btns"><button class="btn" data-act="link">つなぐ</button><button class="btn" data-act="import">控えから戻す</button></div></details></div>`;
  const pinOk = () => { const v = $(el, '.pinbox').value, w = $(el, '.warn'); w.hidden = /^\d{4}$/.test(v); w.textContent = '暗証番号は4けたの数字にしてください。'; return w.hidden ? v : null; };
  acts(el, { ok: () => {
    const ks = [...el.querySelectorAll('.kidform')].map(readForm).filter(k => k.name), w = $(el, '.warn'); if (!ks.length) { w.hidden = false; w.textContent = '名前を1人は入れてください。'; return; } const pin = pinOk(); if (!pin) return;
    setPin(pin); ks.forEach(k => addKid({ name: k.name, color: k.color, entry: entryForGrade(k.grade, today()) })); navigator.storage?.persist?.(); go('who');
  }, link: async () => { const pin = pinOk(); if (!pin) return; if (await doLink(el)) { setPin(pin); save(); store.state.kids.length ? go('who') : toast('つながりましたが、まだ記録がありません'); } }, import: importFile });
});
/** 親のスマホだけで使う時の、初めの設定 */
view('osetup', el => {
  let who = null; el.innerHTML = `<div class="page narrow"><div class="logo">${mascot('smile', 'sky')}<h1>おうちの人の<span>画面</span></h1></div><p>この端末で見る人を選んでください。</p><div class="seg two" role="group">${Object.entries(PARENTS).map(([k, t]) => `<button data-act="who" data-w="${k}" aria-pressed="false">${t}</button>`).join('')}</div><div class="card"><h2>子どもの端末とつなぐ</h2><p class="small">子どもの端末と同じ場所と合言葉を入れます。あとで「控え・同期」からも入れられます。</p>${linkForm()}</div><div class="card"><label>暗証番号（4けた。なくてもよい）${digits()}</label></div><button class="btn main big wide" data-act="ok">始める</button><p class="center"><button class="btn ghost" data-act="import">控えを読み込む</button></p></div>`;
  const keep = () => { if (!who) { toast('見る人を選んでください'); return false; } const p = $(el, '.pinbox').value; if (p && !/^\d{4}$/.test(p)) { toast('暗証番号は4けたの数字です'); return false; } if (p) setPin(p); store.state.viewer = who; save(); return true; };
  acts(el, { who: b => { who = b.dataset.w; el.querySelectorAll('[data-w]').forEach(x => x.setAttribute('aria-pressed', x === b)); }, ok: async () => { if (!keep()) return; if ($(el, '.lk-url').value.trim() && !(await doLink(el))) return; navigator.storage?.persist?.(); go('parent'); }, import: () => { if (keep()) importFile(); } });
});
function importFile() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json,text/plain';
  i.onchange = async () => { const f = i.files[0]; if (!f) return; try { const t = await f.text(); if (store.state.kids.length && !(await modal('<h2>控えを読み込みますか？</h2><p>控えの記録を、今の記録に足します。同じ記録は重なりません。暗証番号などの設定は、控えのものになります。</p>', [{ t: 'やめる', v: false }, { t: '読み込む', v: true, cls: 'main' }]))) return; const v = store.state.viewer; restore(t); if (parentOnly && v) { store.state.viewer = v; save(); } toast('控えを読み込みました'); go(parentOnly ? 'parent' : 'who'); } catch (e) { toast(e.message); } }; i.click();
}
async function exportFile() {
  const f = new File([backupText()], `かしこイージー控え-${today()}.json`, { type: 'application/json' }), done = () => { store.state.exportedAt = today(); save(); toast('控えを書き出しました'); };
  if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [f] }); return done(); } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); done();
}
view('pin', el => {
  const s = store.state, wait = s.pinReset ? Math.max(0, 24 - (Date.now() - s.pinReset) / 3600000) : null, into = () => go(parentOnly && s.viewer ? 'parent' : 'viewer');
  if (!s.pin) return into();
  el.innerHTML = `<header class="bar">${parentOnly ? '' : `<button class="round" data-act="back" aria-label="もどる">${ICON.back}</button>`}<h1>おうちの人</h1></header><div class="page narrow center"><p>${wait === 0 ? '新しい暗証番号を決めてください。' : '暗証番号（4けた）を入れてください。'}</p>${digits()}<p class="warn" role="alert" hidden></p><p class="small">${wait == null ? '<button class="btn ghost" data-act="forgot">番号をわすれた</button>' : wait > 0 ? `番号の決め直しを受け付けました。あと${Math.ceil(wait)}時間で決められます。` : ''}</p></div>`;
  const i = $(el, '.pinbox'); i.focus();
  i.oninput = () => { i.value = i.value.replace(/\D/g, ''); if (i.value.length < 4) return; if (wait === 0) { setPin(i.value); save(); into(); } else if (hashPin(i.value, s.pinSalt) === s.pin) { if (s.pinReset) { delete s.pinReset; save(); } into(); } else { i.value = ''; const w = $(el, '.warn'); w.hidden = false; w.textContent = '番号がちがいます。'; } };
  acts(el, { back: () => go('who'), forgot: async () => { if (await modal('<h2>暗証番号を決め直しますか？</h2><p>子どもが変えてしまうのを防ぐため、24時間たってから新しい番号を決められます。記録は消えません。</p>', [{ t: 'やめる', v: false, cls: 'main' }, { t: '決め直す', v: true }])) { s.pinReset = Date.now(); save(); go('pin'); } } });
});
view('viewer', el => {
  el.innerHTML = `<header class="bar"><h1>おうちの人</h1></header><div class="page narrow center"><p class="lead">どちらが見ますか？</p><div class="whos">${Object.entries(PARENTS).map(([k, t], i) => `<button class="who" data-act="w" data-w="${k}" style="--c:${i ? '#ff6f9c' : '#2aa5e6'};--s:${i ? '#ffe6ee' : '#e0f2fd'}">${mascot('smile', i ? 'pink' : 'sky')}<b>${t}</b></button>`).join('')}</div><p class="small">見られるものと、できることは同じです。評価とひとことに、付けた人が残ります。</p></div>`;
  acts(el, { w: b => { store.state.viewer = b.dataset.w; save(); go('parent'); } });
});

/** ノルマに届くまでの時間と、問題の数の自動の調整（tune.js） */
function paceNote(kid, T) {
  if (T < QUOTA_FROM) return ''; const d = kid.days[T], now = d?.tsec ? `<p>今日、ノルマまでにかかった時間 <b>${hm(d.tsec)}</b>${d.goal ? '' : '（まだ途中）'}</p>` : '', { t, avg, n } = tune(kid, T);
  const size = t > 0 ? `始めより${t}段多い` : t < 0 ? `始めより${-t}段少ない` : '始めのまま';
  return `${now}<p class="small">問題の数の自動調整：<b>${size}</b>。${avg == null ? '' : `前の${TUNE_DAYS}日の平均は${hm(avg)}でした。`}${T < TUNE_FROM ? '1月4日から' : `あと${TUNE_DAYS - n}日学習すると`}、ノルマまでの時間が10〜15分になるように見直します。</p>`;
}
/** これから出す問題の一覧（もう使わない単元を外す）。記録の表示には app.content を使う */
const live = kid => usable(app.content, gradeOf(kid, today()), today());
const hm = s => s >= 3600 ? `${Math.floor(s / 3600)}時間${Math.round(s % 3600 / 60)}分` : s && s < 60 ? `${Math.round(s)}秒` : `${Math.round(s / 60)}分`;
const pct = v => v.n ? `${Math.round(v.ok / v.n * 100)}%` : '—';
const MD = d => { const x = parseDay(d); return `${x.getMonth() + 1}月${x.getDate()}日（${'日月火水木金土'[x.getDay()]}）`; }, clock = e => { const d = new Date(e.at); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const unitName = id => { const u = app.index.units.find(u => u.unitId === id); return u ? renderText(u.title) : esc(id); };
const STAT = { goal: ['今日の目標まで', 'goal'], done: ['最後までやった', 'done'], part: ['途中まで', 'part'], free: ['自由な練習', 'free'], none: ['まだ', 'none'] };
const RES = { ok: ['○', '1回で正解'], hint: ['△', 'ヒントや答え直しで正解'], ng: ['×', 'まちがい'], free: ['文', '記述'] }, MK = { a: '◎', b: '○', c: '△' };
const KIND = { review: 'まちがい直し', unit: '単元の問題', test: 'まとめテスト', calc: '計算練習', kanji: '漢字練習', weak: '苦手の復習', high: 'ハイレベル' };
const LES = { learn: 'まなぶ', drill: 'れんしゅう', challenge: 'ちょうせん', test: 'まとめテスト', bonus: 'ボーナス', high: 'ハイレベル', review: '復習' }, BONUS = { weak: '苦手の復習', calc: '計算', kanji: '漢字', more: '前の単元の問題' };
/** 3回受けて合格できず、直しを待っている単元と問題 */
const fixCard = kid => { const l = fixUnits(kid, live(kid)); return !l.length ? '' : `<div class="card fixc"><h2>直しを待っている単元（${l.length}）</h2><p class="small">まとめテストを3回受けて、8割に届かなかった単元です。下の問題を、別の日にヒントなしの1回で正解すると終わりになります。毎日のレッスンに少しずつ出ます。もう一度テストを受けて8割でも終わりです。</p>${l.map(({ unit, left }) => { const t = peekUnit(kid, unit).tests; return `<details><summary>${SUBJECTS[unit.subject].n}：${renderText(unit.title)}　<b>あと${left.length}問</b><small>（テスト${t.length}回・最高 ${Math.max(...t.map(x => x.score))}/${t.at(-1).total}）</small></summary><ul class="plain">${left.map(x => { const q = app.content.question(x.key); return `<li><div>${renderText(q?.prompt || x.key)}${x.n ? `<br><small>直しで${x.n}回まちがえた${x.n >= 2 ? '（説明とやさしい問題の後に出ます）' : ''}</small>` : ''}</div></li>`; }).join('')}</ul></details>`; }).join('')}</div>`; };
/** 1回のレッスンの名前 */
const lesName = l => `${LES[l.k]}：${l.u ? `${l.s ? SUBJECTS[l.s].n + '「' : '「'}${unitName(l.u)}」` : BONUS[l.b] || ''}`;
/** その日にやった回数。目標のあとに続けた分も書く */
const times = d => { const n = d?.les?.length || 0; return !n ? '' : `${n}回${d.goal && n > d.goal ? `（目標のあと${n - d.goal}回）` : ''}`; };

/** 子どもが書いた線。正しい画は黒、まちがえた画は赤 */
function inkHtml(ink) {
  return `<div class="inks">${ink.map(w => { let s = ''; for (const [k, p] of Array.isArray(w) ? w : []) { if (k === 'd') { s = ''; continue; } const n = String(p).split(' ').map(Number); if (n.some(x => !Number.isFinite(x)) || n.length < 4) continue; let d = ''; for (let i = 0; i + 1 < n.length; i += 2) d += `${i ? 'L' : 'M'}${n[i]} ${n[i + 1]}`; s += `<path d="${d}" class="${k === 'o' ? 'good' : 'bad'}"/>`; } return `<svg viewBox="-6 -6 121 121" role="img" aria-label="子どもが書いた字">${s}</svg>`; }).join('')}</div>`;
}
/** 1問の見返し：問題・子どもの答え・正解・解説 */
function item(e, rep, open = false) {
  const q = e.q, now = app.content.question(e.key), same = now && (now.ver === e.ver || e.key.includes('#')) ? now : null, [mk, word] = RES[e.result], marks = rep.marks.get(e.id) || {};
  const picks = [].concat(e.pick ?? []), right = same && ['choice', 'listen'].includes(e.qtype) ? [same.answer] : same && e.qtype === 'multi' ? same.answer : null;
  const choices = q.choices ? `<ul class="chs">${q.choices.map((c, i) => `<li class="${picks.includes(i) ? 'p' : ''}${(right ? right.includes(i) : c && c === q.answer) ? ' r' : ''}">${same?.choices?.[i]?.svg ? `<span class="apic">${same.choices[i].svg}</span>` : ''}${renderText(c)}${picks.includes(i) ? ' <small>← えらんだ</small>' : ''}</li>`).join('')}</ul>` : '';
  return `<details class="item r-${e.result}" data-id="${esc(e.id)}" ${open ? 'open' : ''}><summary><span class="rm">${mk}</span><span class="sm"><b>${renderText(q.prompt)}</b><small>${clock(e)}　${SUBJECTS[e.subject].n}　${word}${marks.papa || marks.mama ? '　評価あり' : ''}</small></span></summary><div class="ib">
    ${q.passage && same?.passage ? `<details><summary>文章「${renderText(same.passage.title || '')}」を見る</summary><div class="passage">${renderText(same.passage.body)}</div></details>` : ''}${same?.svg ? `<div class="fig">${same.svg}</div>` : q.svg && !same ? '<p class="small">図は、問題が新しくなったため出せません。</p>' : ''}${q.speech ? `<p>読み上げた言葉：${esc(q.speech)}</p>` : ''}${choices}
    <dl><dt>子どもの答え</dt><dd>${e.ink ? inkHtml(e.ink) : `<span class="${e.qtype === 'free' ? 'mine' : ''}">${e.qtype === 'free' ? esc(e.said || '') : renderText(e.said || (picks.length ? '絵を選んだ' : '—'))}</span>`}${e.wrong?.length ? `<br><small>その前の答え：${e.wrong.map(w => renderText(String(w))).join(' ／ ')}</small>` : ''}</dd>
    <dt>${e.qtype === 'free' ? '模範解答' : '正解'}</dt><dd>${renderText(q.answer) || '（絵）'}</dd>${q.points?.length ? `<dt>見る点</dt><dd>${q.points.map(p => renderText(p)).join('<br>')}</dd>` : ''}${q.explain ? `<dt>解説</dt><dd>${renderText(q.explain)}</dd>` : ''}</dl>
    <p class="small">${KIND[e.ctx] || ''}・${unitName(e.unitId)}・${['', '基本', '標準', '応用'][e.level] || ''}・${hm(e.sec)}・ヒント${e.hints || 0}回${e.demo ? '・お手本を見た' : ''}・${e.nth}回目</p>${e.qtype === 'free' ? markBox(e, marks) : ''}</div></details>`;
}
function markBox(e, marks) {
  const me = store.state.viewer, mine = marks[me];
  return `<div class="marks">${Object.keys(PARENTS).filter(k => marks[k]).map(k => `<p class="mk"><small>${PARENTS[k]}</small> <b>${MK[marks[k].mark]}</b> ${esc(marks[k].text || '')}</p>`).join('')}<div class="mform" data-ref="${esc(e.id)}"><label>${PARENTS[me]}のひとこと（なくてもよい）<input class="cm" maxlength="80" value="${esc(mine?.text || '')}"></label><div class="btns">${[['a', '◎ とてもよい'], ['b', '○ よい'], ['c', '△ もう一度']].map(([k, t]) => `<button class="btn" data-act="mark" data-m="${k}" aria-pressed="${mine?.mark === k}">${t}</button>`).join('')}</div>${mine ? '<p class="small">もう一度押すと、自分の評価だけが新しくなります。</p>' : ''}</div></div>`;
}
function winList(list) {
  const t = [], n = k => list.filter(w => w.kind === k), fix = n('fix'), wr = n('write');
  n('test').forEach(w => t.push(`まとめテスト合格：${unitName(w.unitId)}（${w.score}/${w.total}）`)); if (fix.length) t.push(`前にまちがえた問題を ${fix.length}問、自分の力で正解<br><small>${fix.slice(-3).map(w => '「' + renderText(w.text) + '」').join('<br>')}</small>`);
  const up = new Map(); n('up').forEach(w => up.set(w.unitId, (up.get(w.unitId) || 0) + 1)); up.forEach((c, id) => t.push(`3問連続正解で、難しい問題へ：${unitName(id)}`)); if (wr.length) t.push(`お手本なしで書けた字：${wr.map(w => esc(w.text)).join('、')}`);
  return t.length ? `<ul class="plain wins">${t.map(x => `<li><span>★</span><div>${x}</div></li>`).join('')}</ul>` : '<p class="small">まだありません。</p>';
}
/* ---- ランク ---- */
const LVN = ['', '基本', '標準', '応用'], subN = s => s === 'all' ? '総合' : SUBJECTS[s].n, sm = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;
/** 何を練習すると上がるか */
function advice(kid, s, T, weak) {
  const a = rankAdvice(kid, s, T); if (!a) return ''; const w = weak.filter(x => x.unit.subject === s).slice(0, 2).map(x => `「${renderText(x.unit.title)}」`).join('');
  const todo = a.few ? '「ちょうせん」（応用）を始めると、もっと上がります。' : a.lv ? `${['', '「まなぶ」と計算・漢字（基本）', '「れんしゅう」（標準）', '「ちょうせん」（応用）'][a.lv]}で、ヒントなしの正解がふえると上がります。` : '';
  return `<p class="small">できる見こみ：${a.rate.map((r, i) => `${LVN[i + 1]} ${r == null ? '—' : `約${Math.round(r * 100)}%`}`).join('・')}</p>${todo ? `<p class="small">練習するとよいもの：${todo}${w ? `苦手な単元は${w}。` : ''}</p>` : ''}`;
}
function rankPane(kid, rep, g, T, weak) {
  const R = peekRank(kid), days = [...rep.rankDays.keys()].sort().slice(-60), subs = subjectsFor(g), ready = subs.filter(s => measured(kid, s, T));
  const row = s => { const i = rankInfo(kid, s, T), pts = days.map(d => rep.rankDays.get(d)[s]).filter(v => v != null); return `<li>${emblem(i.tier)}<div><b>${subN(s)}　${TIER_NAME[i.tier]}　${i.rp} RP</b><p class="small">${i.tier === 6 ? '一番上のランクです。' : i.rp < i.tier * 100 ? `${TIER_NAME[i.tier]}の線（${i.tier * 100}）より少し下です（すぐには下がりません）` : `${TIER_NAME[i.tier + 1]}まで、あと${i.left} RP`}${i.down ? `・${sm(i.down)}に1段下がりました` : ''}</p>${s === 'all' ? '' : `<p class="small">今の力の見こみ：${i.aim == null ? 'まだ分かりません（15問くらいで出ます）' : `${TIER_NAME[Math.min(6, Math.floor(i.aim / 100))]}のあたり。RP はここに向かって少しずつ動きます`}</p>`}${spark(pts, s === 'all' ? '#5a6481' : SUBJECTS[s].c)}${s === 'all' ? '' : advice(kid, s, T, weak)}</div></li>`; };
  const log = R.log.filter(x => x.day <= T).slice(-12).reverse().map(x => `<li><span>${sm(x.day)}　${subN(x.s)}</span><b>${TIER_NAME[x.from]} → ${TIER_NAME[x.to]}</b></li>`).join('');
  const ex = rep.exams.filter(x => x.e.v != null).slice(-6).reverse().map(({ e }) => { const live = rep.exams.findLast(x => x.e.s === e.s).e === e; return `<li><span>${sm(e.d)}　${subN(e.s)}　${esc(e.name || '')}　偏差値 ${e.v}<small>（${PARENTS[e.who]}）</small></span>${live ? `<button class="btn" data-act="exoff" data-s="${e.s}">合わせるのをやめる</button>` : ''}</li>`; }).join('');
  return `<div class="card"><h2>ランク（学年のめやす）</h2><p class="small">ゴールドの始まり（グラフの点線）は「学年の標準の問題が、自分の力だけで6割できる」くらいです。このアプリの問題での目安で、ほかの子とくらべたものではありません。</p><ul class="rkl">${['all', ...subs].map(row).join('')}</ul><details><summary>ランクの決まり</summary><p class="small">みんなブロンズの 0 RP から始まり、100 RP で1段上がります。高い正解率を続けると RP がたまり、低いと下がります。難しい問題の正解ほど大きく上がり、やさしい問題のまちがいほど大きく下がります。1週間に上がるのは30 RP までなので、たくさん解いても、全問正解でも、ダイヤモンドは13週間、レジェンドは20週間より早くは着きません。ヒントを使った正解は、自分の力だけの正解には数えません。まちがい直し・記述・なぞり書きは数えません。休んでも下がりません。ランクが落ちるのは7日に1段までです。4月に学年が上がると、1段下のゲージ0から始めます。</p></details></div>
    <div class="card"><h2>ランクの動き</h2>${log ? `<ul class="plain">${log}</ul>` : '<p class="small">まだありません。</p>'}<details class="exf"><summary>全国規模のテストの結果で合わせる</summary><p class="small">外のテストを受けたら、偏差値を入れてください。「今の力の見こみ」を、差の半分だけ、最大1段ぶん動かします（50をゴールドの始まりと見る、このアプリの決まりです）。RP はすぐには変わらず、その後の学習で少しずつ近づきます。次の学年まで続きます。</p>${ready.length ? `<label>教科<select class="ex-s">${ready.map(s => `<option value="${s}">${subN(s)}</option>`).join('')}</select></label><label>偏差値（20〜85）<input class="ex-v" inputmode="decimal" maxlength="4" autocomplete="off"></label><label>テストの名前（なくてもよい）<input class="ex-n" maxlength="30" autocomplete="off"></label><label>受けた日（空なら今日）<input class="ex-d" type="date"></label><div class="btns"><button class="btn main" data-act="exam">入れる</button></div>` : '<p class="small">その教科を15問くらいやってから入れられます。</p>'}${ex ? `<ul class="plain">${ex}</ul>` : ''}</details></div>`;
}
const syncLine = () => { const s = book.sync.status(); return !s.on ? 'ほかの端末とは、まだつないでいません。' : s.error ? `つながりません（${esc(s.error)}）。まだ送っていない記録 ${s.unsent}件は、つながった時に送ります。` : s.unsent ? `送っていない記録が ${s.unsent}件あります。` : `そろっています（${s.last ? new Date(s.last).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : 'これから'}）。`; };

/** ハイレベルの残り：まだクリアしていない回数。少なくなったら、問題を足す合図を出す */
const HIGH_LOW = 10;
function highCardP(kid, T) {
  if (!isNew(T)) return ''; const h = highLeft(kid, app.content, T); if (!h.months.length) return ''; const g = gradeOf(kid, T), [m0, ...next] = h.months, rest = next.filter(m => m.n), line = (t, n, s = '') => `<li><span>${t}${s ? `<br><small>${s}</small>` : ''}</span><b>${n}回</b></li>`;
  return `<div class="card hleft"><h2>ハイレベルの残り</h2><p>まだクリアしていない回数（1回は${HIGH_N}問）</p>${h.soon < HIGH_LOW ? `<p class="warn">今月までの残りが、${HIGH_LOW}回より少なくなりました。問題を足す時期です。</p>` : ''}<ul class="plain">${line('<b>今出せる分</b>', h.now, highOpen(kid, app.content, T) ? '' : '今月の分を全部終えると、挑戦できます')}${line(`${+m0.ym.slice(5)}月にこれから出る分`, m0.n, m0.n ? '今習っている単元を終えると出ます' : '')}${rest.map(m => line(`${+m.ym.slice(5)}月に出る分${m.g !== g ? `（小${m.g}）` : ''}`, m.n)).join('')}</ul><p class="small">「出る分」は見こみです。作って検査が終わった問題だけを数えています。${rest.some(m => m.g !== g) ? '4月に学年が上がると、前の学年の残りは出なくなります。' : ''}</p></div>`;
}
/** 「はじめからにする」は、12月中に1回だけ */
const canFresh = () => today() < '2027-01-01' && store.state.kids.some(k => !k.fresh);
view('parent', async (el, { tab = 'look', id, day, only = false } = {}) => {
  const s = store.state; if (!s.viewer) return go('viewer'); id = s.kids.some(k => k.id === id) ? id : s.kids[0]?.id; const kid = s.kids.find(k => k.id === id); if (kid) await loadKid(kid); else if (tab !== 'data') tab = 'none';
  const g = kid && gradeOf(kid, today()), T = today(), rep = kid && report(kid.id, book.log.events(kid.id), T), again = (o = {}) => go('parent', { tab, id, day, only, ...o });
  const tabs = { look: 'がんばり', days: '記録', rate: '評価', gold: `ゴールド${kid && waitCount(kid) + prizeWait(kid) ? `（${waitCount(kid) + prizeWait(kid)}）` : ''}`, free: `記述${rep?.waiting.length ? `（${rep.waiting.length}）` : ''}`, set: '設定', data: '控え・同期' };
  el.innerHTML = `<header class="bar">${parentOnly ? '' : `<button class="round" data-act="back" aria-label="もどる">${ICON.back}</button>`}<h1>おうちの人</h1><button class="viewer" data-act="viewer" aria-label="見る人を変える"><b>${PARENTS[s.viewer]}</b><small>変える</small></button></header><div class="page">${kid ? `<div class="seg">${s.kids.map(k => `<button data-act="kid" data-id="${esc(k.id)}" aria-pressed="${k.id === id}">${esc(k.name)}（小${gradeOf(k, T)}）</button>`).join('')}</div>` : ''}<div class="tabs" role="tablist">${Object.entries(tabs).map(([k, t]) => `<button role="tab" data-act="tab" data-t="${k}" aria-selected="${k === tab}">${t}</button>`).join('')}</div><div class="pane"></div></div>`;
  $(el, '[aria-selected=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  const pane = $(el, '.pane'), last = n => Array.from({ length: n }, (_, i) => addDays(T, i - n + 1));
  if (tab === 'none') pane.innerHTML = `<div class="card"><h2>まだ記録が届いていません</h2><p>「控え・同期」で子どもの端末とつなぐか、控えを読み込んでください。</p><p class="small">${syncLine()}</p></div>`;
  else if (tab === 'look') {
    const d = kid.days[T] || { sec: 0, n: 0, ok: 0 }, mon = addDays(T, -((parseDay(T).getDay() + 6) % 7)), week = Array.from({ length: 7 }, (_, i) => addDays(mon, i)), w = rate(kid, week), d14 = last(14), map = monthMap(kid, app.content, T), mfix = fixLeft(kid, app.content, map, T), gs = goalState(kid, T, g, app.content), max = Math.max(1200, ...d14.map(k => kid.days[k]?.sec || 0)), st = STAT[dayStatus(rep, T)];
    pane.innerHTML = `${waitCount(kid) ? `<button class="btn main wide" data-act="tab" data-t="gold">ゴールドの申し込みが ${waitCount(kid)}件あります</button>` : ''}${prizeWait(kid) ? `<button class="btn main wide" data-act="tab" data-t="gold">ランクのお祝いの候補が ${prizeWait(kid)}件あります</button>` : ''}${poolNote(kid)}<div class="cols"><div class="card today2"><h2>今日　<span class="pill ${st[1]}">${st[0]}</span></h2><div class="nums"><div><b>${hm(d.sec)}</b><small>やった時間</small></div><div><b>${d.ok}<small> / ${d.n}問</small></b><small>1回で正解</small></div><div><b>${rep.streak}日</b><small>続いた日数</small></div></div><p>レッスン <b>${times(d) || '0回'}</b>${fixUnits(kid, live(kid)).length ? `・テストの直しを待っている単元 ${fixUnits(kid, live(kid)).length}つ（「評価」）` : ''}${gs.reached ? '' : isRest(T) ? '・今日は休みの日（目標なし）' : `・目標まであと${gs.left}回`}</p><h3>今日できるようになったこと</h3>${winList(rep.wins.filter(x => x.day === T))}${d.n ? `<button class="btn" data-act="day" data-d="${T}">今日の問題と答えを見る</button>` : ''}</div>
      <div class="card"><h2>今週（${MD(mon).replace(/（.*/, '')}から）</h2><div class="nums"><div><b>${hm(w.sec)}</b><small>やった時間</small></div><div><b>${w.active}日</b><small>学習した日</small></div><div><b>${pct(w)}</b><small>1回での正答率</small></div></div><p>レッスン <b>${w.les}回</b></p>${paceNote(kid, T)}<ul class="week">${week.map((k, i) => `<li class="${{ goal: 'st', done: 'st', part: 'half', free: 'half', none: '' }[dayStatus(rep, k)]}${k === T ? ' td' : ''}"><small>${'月火水木金土日'[i]}</small><i>${/goal|done/.test(dayStatus(rep, k)) ? ICON.check : ''}</i></li>`).join('')}</ul><h3>今週できるようになったこと</h3>${winList(rep.wins.filter(x => x.day >= mon))}</div>
      <div class="card"><h2>${map.month}月の進み具合</h2><p class="mpct">今月の分 <b>${monthPct(map)}<i>%</i></b> 終わり</p><p><b>${map.n}</b> / ${map.total}回　${map.left ? `あと${map.left}回` : isNew(T) ? '今月の分は全部終わりました（続きは次の月の分か、ハイレベル。進めるのは次の月までで、その後は復習とハイレベルです。先に進んだ分のゴールドは、その月になってから出ます）' : '今月の分は全部終わりました（続きはボーナス）'}${aheadDays(kid, app.content, T) ? `<br><b>${aheadDays(kid, app.content, T)}日分、先へ進んでいます</b>` : ''}${mfix ? `<br>まちがい直しが${mfix}問残っています（直すと4つ目の節目）` : ''}${map.rest?.length || map.restRev ? `<br><small>前の月の残り ${map.rest.reduce((t, r) => t + r.left, map.restRev || 0)}回（今月の分の後に出ます）</small>` : ''}</p>${map.subs.map(x => `<div class="prow"><span>${SUBJECTS[x.s].n}</span><span class="track"><i style="width:${x.total ? x.n / x.total * 100 : 100}%;background:${SUBJECTS[x.s].c}"></i></span><b>${x.n}</b><small>/ ${x.total}回</small></div>`).join('')}${map.rev?.total ? `<div class="prow"><span>復習</span><span class="track"><i style="width:${map.rev.n / map.rev.total * 100}%;background:#c2410c"></i></span><b>${map.rev.n}</b><small>/ ${map.rev.total}回</small></div>` : ''}<p class="small">${map.rev?.total ? '平日に1日10〜15分で終わる回数です。土日と祝日は数えません（やった分は進みます）。' : '回数は、今月の単元の問題の数から決まります。'}1回は3〜5分の見こみです（計算の値で、子どもで測ったものではありません）。</p></div>
      ${highCardP(kid, T)}<div class="card"><h2>毎日の学習時間（14日）</h2><div class="days">${d14.map(k => `<div title="${k} ${hm(kid.days[k]?.sec || 0)}"><span><i style="height:${(kid.days[k]?.sec || 0) / max * 100}%" class="${kid.days[k]?.done ? 'full' : ''}"></i></span><small>${parseDay(k).getDate()}</small></div>`).join('')}</div><p class="small">濃い色は、今日の目標まで（前の形の日は、最後まで）やった日。</p></div></div>`;
  } else if (tab === 'days' && day) {
    const D = rep.days.get(day), all = D?.answers || [], list = only ? all.filter(e => e.result !== 'ok') : all, dd = kid.days[day] || { sec: 0, n: 0, ok: 0 };
    pane.innerHTML = `<p><button class="btn" data-act="alldays">${ICON.back}日の一覧</button></p><h2>${MD(day)}　<span class="pill ${STAT[dayStatus(rep, day)][1]}">${STAT[dayStatus(rep, day)][0]}</span></h2><p>${hm(dd.sec)}、${dd.n}問中 ${dd.ok}問を1回で正解${dd.les ? `。レッスン ${times(dd)}` : ''}</p>${D?.sessions.size ? `<ul class="plain sess">${[...D.sessions.values()].map(x => { const l = (x.start || x.end).les; return `<li><span>${x.start ? clock(x.start) : '？'}〜${x.end ? clock(x.end) : ''}　${l ? lesName(l) : (x.start || x.end).daily ? 'きょうの学習' : '自由な練習'}</span><small>${x.end?.done ? '終わりまで' : '途中まで'}</small></li>`; }).join('')}</ul>` : ''}${D?.lessons.length ? `<p class="small">読んだ説明：${[...new Set(D.lessons.map(l => unitName(l.unitId)))].join('、')}</p>` : ''}${D?.tests.map(t => `<p><b>まとめテスト</b> ${unitName(t.unitId)}：${t.score} / ${t.total}</p>`).join('') || ''}
      <div class="seg sm"><button data-act="only" data-v="0" aria-pressed="${!only}">全部（${all.length}）</button><button data-act="only" data-v="1" aria-pressed="${only}">1回で正解しなかったもの（${all.filter(e => e.result !== 'ok').length}）</button></div><div class="items">${list.map(e => item(e, rep)).join('') || '<p class="card">問題の記録はありません。</p>'}</div>${D?.writes.length ? `<h2>自由な書き順練習</h2><div class="cards2">${D.writes.map(w => `<div class="card wcard">${inkHtml(w.ink || [])}<b>${esc(w.ch)}</b><small>${w.ok ? '○ 正しく書けた' : '△ まちがいあり'}</small></div>`).join('')}</div>` : ''}`;
  } else if (tab === 'days') {
    const ds = [...rep.days.keys()].filter(k => dayStatus(rep, k) !== 'none').sort().reverse().slice(0, 120);
    pane.innerHTML = ds.length ? `<ul class="units dayl">${ds.map(k => { const d = kid.days[k] || { sec: 0, n: 0, ok: 0 }, x = STAT[dayStatus(rep, k)]; return `<li><button data-act="day" data-d="${k}"><span><b>${MD(k)}</b><small>${d.les ? `${times(d)}・` : ''}${hm(d.sec)}・${d.n}問・1回で正解 ${pct(d)}</small></span><span class="pill ${x[1]}">${x[0]}</span></button></li>`; }).join('')}</ul>` : '<p class="card">まだ記録がありません。</p>';
  } else if (tab === 'rate') {
    const m = rate(kid, last(30)), weak = weakUnits(kid, live(kid)).slice(0, 6), us = Object.entries(kid.units).filter(([, u]) => u.n).sort((a, b) => (b[1].last || '') < (a[1].last || '') ? -1 : 1);
    pane.innerHTML = `<div class="cols">${rankPane(kid, rep, g, T, weakUnits(kid, live(kid)))}<div class="card"><h2>教科ごと（30日。1回での正答率）</h2>${subjectsFor(g).map(x => { const v = m.sub[x] || { n: 0, ok: 0 }; return `<div class="prow"><span>${SUBJECTS[x].n}</span><span class="track"><i style="width:${v.n ? v.ok / v.n * 100 : 0}%;background:${SUBJECTS[x].c}"></i></span><b>${pct(v)}</b><small>${v.n}問</small></div>`; }).join('')}</div>
      <div class="card"><h2>苦手な単元</h2>${weak.length ? `<ul class="plain">${weak.map(x => `<li><span>${SUBJECTS[x.unit.subject].n}：${renderText(x.unit.title)}</span><b>${Math.round(x.rate * 100)}%</b></li>`).join('')}</ul>` : '<p class="small">まだありません（5問以上やって、正答率75%より低い単元が出ます）。</p>'}<p class="small">まちがい直しを待っている問題：今日 ${dueKeys(kid, T).filter(k => live(kid).question(k)).length}問、全部で ${Object.entries(kid.q).filter(([k, r]) => r.due && app.content.question(k)).length}問。翌日に自動で出ます。</p></div>
      ${fixCard(kid)}<div class="card"><h2>今の単元</h2><ul class="plain">${subjectsFor(g).map(x => { const u = activeUnit(kid, app.content, x, T); return `<li><span>${SUBJECTS[x].n}：${u ? renderText(u.title) : '準備中'}</span></li>`; }).join('')}</ul></div>
      <div class="card"><h2>単元ごと（やった順）</h2>${us.length ? `<ul class="plain">${us.map(([key, u]) => { const [uid, ver] = unitOf(key), c = app.content.unit(uid), old = c && ver < (c.version || 1), t = u.tests.reduce((a, t) => t.total && t.score / t.total > (a ? a.score / a.total : -1) ? t : a, null); return `<li><div>${c ? SUBJECTS[c.subject].n + '：' : ''}${unitName(uid)}${old ? '<small>（前の問題）</small>' : ''}<br><small>${u.n}問・今の難しさ ${['', '基本', '標準', '応用'][u.level]}${t ? `・テスト最高 ${t.score}/${t.total}` : ''}${c && !old && isFinished(kid, c) ? '・終わった' : ''}</small></div><b>${pct(u)}</b></li>`; }).join('')}</ul>` : '<p class="small">まだありません。</p>'}</div></div>`;
  } else if (tab === 'gold') pane.innerHTML = goldPane(kid);
  else if (tab === 'free') {
    const seen = rep.free.filter(e => rep.marks.has(e.id)).slice(0, 40);
    pane.innerHTML = `<h2>まだ評価していない記述（${rep.waiting.length}）</h2><div class="items">${rep.waiting.map(e => `<p class="small">${MD(dayOf(e))}</p>${item(e, rep, true)}`).join('') || '<p class="card">ありません。</p>'}</div><h2>評価した記述</h2><p class="small">もう1人の評価を見たり、自分の評価を足したりできます。</p><div class="items">${seen.map(e => `<p class="small">${MD(dayOf(e))}</p>${item(e, rep)}`).join('') || '<p class="card">まだありません。</p>'}</div>`;
  } else if (tab === 'set') {
    const c = kid.settings; pane.innerHTML = `<div class="cols"><div class="card"><h2>学校の進み具合（今ここ）</h2><p class="small">ふだんは月に合わせて自動で選びます。学校とずれている時だけ、今習っている単元を選んでください。その後のずれも自動で続きます。</p>${subjectsFor(g).map(x => `<label class="row">${SUBJECTS[x].n}<select data-now="${x}"><option value="">自動（月に合わせる）</option>${live(kid).units.filter(u => u.subject === x).map(u => `<option value="${u.unitId}" ${c.now[x]?.unitId === u.unitId ? 'selected' : ''}>${u.grade !== g ? `小${u.grade} ` : ''}${esc(plainText(u.title))}${u.ready ? '' : '（準備中）'}</option>`).join('')}</select></label>`).join('')}</div>
      <div class="card"><h2>先取り</h2>${subjectsFor(g).map(x => `<div class="row"><span>${SUBJECTS[x].n}</span><div class="seg sm">${[[0, '学校と同じ'], [1, '1か月'], [4, '1学期']].map(([n, t]) => `<button data-act="ahead" data-s="${x}" data-n="${n}" aria-pressed="${(c.ahead[x] || 0) === n}">${t}</button>`).join('')}</div></div>`).join('')}</div>
      <div class="card"><h2>ヒーローのたたかい</h2><p class="small">正解した時の1秒以内の演出、おまけシーン、ホウルガ王の挑戦をまとめて出すか選べます。</p><div class="seg sm">${[[true, '出す'], [false, '出さない']].map(([v, t]) => `<button data-act="bat" data-v="${v}" aria-pressed="${(c.battle !== false) === v}">${t}</button>`).join('')}</div></div><div class="card"><h2>音（この端末だけ）</h2>${audioRows(kid, (a, b) => b)}<p class="small">子どもの端末の音は、その端末で変えます（子どものホームの上の、音のボタンでも変えられます）。</p></div>
      <div class="card"><h2>名前と学年</h2>${kidForm({ name: kid.name, grade: g, color: kid.color }, 0)}<div class="btns"><button class="btn main" data-act="ren">変える</button><button class="btn danger" data-act="del">この子を外す</button></div></div></div><p class="small">ここで変えたことは、音のほかは、つないである全部の端末に届きます。</p>`;
    audioActs(pane); pane.querySelectorAll('[data-now]').forEach(x => { x.onchange = () => { emit(kid, 'set', { k: 'now.' + x.dataset.now, v: nowSetting(kid, app.content.units.find(u => u.unitId === x.value), T), who: s.viewer }); toast('変えました'); }; });
  } else {
    pane.innerHTML = `<div class="cols">${canFresh() ? `<div class="card freshcard"><h2>はじめからにする</h2><p>お子さん全員の、進み・今月の％・ゴールド・強化・レベル・ランクを、最初に戻します。</p><p class="small">名前と学年・暗証番号・つなぐ設定・プールに入れた金額は残ります。前の記録は消えずに、記録帳に残ります。</p><div class="btns"><button class="btn main" data-act="fresh">はじめからにする</button></div></div>` : ''}<div class="card"><h2>ほかの端末とつなぐ</h2><p class="syncline">${syncLine()}</p>${linkForm()}<div class="btns"><button class="btn main" data-act="link">${s.link ? 'つなぎ直す' : 'つなぐ'}</button>${s.link ? '<button class="btn" data-act="sync">今すぐそろえる</button><button class="btn" data-act="cut">つなぐのをやめる</button>' : ''}</div><p class="small">つなぐと、名前・問題と答え・評価が受け口に送られます。</p></div><div class="card"><h2>記録の控え</h2><p>${book.volatile ? '<b>この開き方では記録が残りません。</b>' : `この端末に ${book.log.size}件の記録があります。`}月に1回くらい、控えを書き出しておくと安心です。</p><p class="small">前に書き出した日：${s.exportedAt || 'まだ'}</p><div class="btns"><button class="btn main" data-act="exp">控えを書き出す</button><button class="btn" data-act="imp">控えを読み込む</button></div></div><div class="card"><h2>ホーム画面に追加（iPhone・iPad）</h2><p>Safari の共有ボタン →「ホーム画面に追加」。通信がなくても使えます。追加しないで長く開かないと、Safari が記録を消すことがあります。</p><p><b>親のスマホ</b>では <a href="oya.html">おうちの人だけの入口</a> を開いてから追加してください。</p></div>
      <div class="card"><h2>子どもを足す・暗証番号</h2><div class="btns"><button class="btn" data-act="add">子どもを足す</button></div><label>新しい暗証番号 ${digits()}</label><div class="btns"><button class="btn" data-act="pin">番号を変える</button></div><h2>この端末から消す</h2><div class="btns"><button class="btn danger" data-act="wipe">この端末の記録を全部消す</button></div></div><div class="card"><h2>このアプリについて</h2><p class="small">書き順のデータ：<a href="https://kanjivg.tagaini.net/" target="_blank" rel="noopener">KanjiVG</a> © Ulrich Apel、<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA 3.0</a>。使う字だけを取り出し、座標を丸めています。取り出したデータも同じ条件です。</p><p class="small">問題・プログラムと、敵や図の絵は、このアプリのために作ったものです。ヒーロー、ホウルガ王、ドクター・モヤンの絵は、画像生成 AI（Higgsfield）で作り、背景をぬいて一部を直したものです。敵のロボット、背景、ランクの印、コイン、宝箱、アプリのアイコンは、画像生成 AI（FLUX.2 klein）で作りました。読み上げは端末の声を使います。</p></div></div>`;
  }
  acts(el, { ...(tab === 'gold' ? goldActs(kid, pane, again) : {}),
    back: () => go('who'), viewer: () => go('viewer'), kid: b => again({ id: b.dataset.id, day: undefined }), tab: b => again({ tab: b.dataset.t, day: undefined }), day: b => go('parent', { tab: 'days', id, day: b.dataset.d }), alldays: () => again({ day: undefined }), only: b => again({ only: b.dataset.v === '1' }), exp: exportFile, imp: importFile,
    mark: b => { const f = b.closest('[data-ref]'), a = book.log.get(f.dataset.ref), y = scrollY; emit(kid, 'mark', { ref: a.id, key: a.key, who: s.viewer, mark: b.dataset.m, text: $(f, '.cm').value.trim() }); again().then(() => scrollTo(0, y)); toast('評価を残しました'); },
    exam: () => { const v = Number($(pane, '.ex-v').value.normalize('NFKC').trim() || NaN), d = $(pane, '.ex-d').value || T, x = $(pane, '.ex-s').value; if (!(v >= 20 && v <= 85)) return toast('偏差値は20〜85で入れてください'); if (d > T) return toast('受けた日が先の日付です'); const r = emit(kid, 'exam', { s: x, v, d, name: $(pane, '.ex-n').value.trim() || undefined, who: s.viewer }); again(); toast(r.void ? 'まだランクが決まっていません' : '入れました。次の学習の終わりにランクへ出ます'); },
    exoff: b => { emit(kid, 'exam', { s: b.dataset.s, v: null, d: T, who: s.viewer }); again(); toast('合わせるのをやめました'); },
    ahead: b => { emit(kid, 'set', { k: 'ahead.' + b.dataset.s, v: +b.dataset.n, who: s.viewer }); again(); }, bat: b => { emit(kid, 'set', { k: 'battle', v: b.dataset.v === 'true', who: s.viewer }); again(); },
    ren: () => { const f = readForm($(pane, '.kidform')); if (!f.name) return toast('名前を入れてください'); emit(kid, 'kid', { name: f.name, color: f.color, entry: f.grade === g ? kid.entry : entryForGrade(f.grade, T) }); toast('変えました'); again(); },
    del: async () => { if (await modal(`<h2>「${esc(kid.name)}」を外しますか？</h2><p>つないである全部の端末で、一覧から消えます。元に戻せません。記録の中身は記録帳に残ります。</p>`, [{ t: 'やめる', v: false, cls: 'main' }, { t: '外す', v: true, cls: 'danger' }])) { emit(kid, 'kid', { gone: true }); s.kids = s.kids.filter(k => k !== kid); app.kid = null; save(); s.kids.length || parentOnly ? go('parent') : go('setup'); } },
    add: () => { const k = addKid({ name: `${s.kids.length + 1}人目`, color: 'leaf', entry: entryForGrade(1, T) }); go('parent', { tab: 'set', id: k.id }); },
    pin: () => { const v = $(pane, '.pinbox').value; if (!/^\d{4}$/.test(v)) return toast('4けたの数字を入れてください'); setPin(v); save(); $(pane, '.pinbox').value = ''; toast('番号を変えました'); },
    link: async () => { if (await doLink(pane)) go('parent', { tab: s.kids.length ? 'data' : 'look' }); }, sync: async () => { await book.sync.run(); again(); }, cut: async () => { await connect(null); again(); },
    fresh: async b => {
      b.disabled = true; await book.sync.run(); const st = book.sync.status(); if (st.on && st.error) { toast('ほかの端末の記録を読めませんでした。通信を確かめて、もう一度押してください'); return again(); }
      const rows = s.kids.map(k => { const i = goldInfo(k, today()); return { k, i, had: i.given + (k.gold?.cut || 0) }; });
      if (await modal(`<h2>全員を、はじめからにしますか？</h2><ul class="plain fresh">${rows.map(({ k, i, had }) => `<li><span>${esc(k.name)}</span><b>承認ずみのゴールド ${had}円${i.wait ? `・返事待ち ${i.wait}円` : ''}</b></li>`).join('')}</ul><p>${rows.some(r => r.had) ? '承認ずみの分は、二重にならないよう、シーズンの額から先に引きます。' : '承認したゴールドはありません。'}${rows.some(r => r.i.wait) ? '返事待ちの申し込みは、取り消しになります。' : ''}</p><p class="small">進み・ゴールド・強化・レベル・ランクが、つないである全部の端末で最初に戻ります。この画面から元には戻せません。</p>`, [{ t: 'やめる', v: false }, { t: 'はじめからにする', v: true, cls: 'main' }])) { await restart(s.viewer); toast('はじめからにしました'); } again();
    },
    wipe: async () => { if (await modal(`<h2>この端末の記録を全部消しますか？</h2><p>名前・記録・暗証番号・つなぐ設定が、この端末から消えます。元に戻せません。${book.sync.status().on ? 'ほかの端末と受け口の記録は残ります。' : '控えがなければ、記録はなくなります。'}</p>`, [{ t: 'やめる', v: false, cls: 'main' }, { t: '全部消す', v: true, cls: 'danger' }])) { await wipe(); location.reload(); } },
  });
});

return { exportFile };
})();
const mjs_ui_main_js = (() => {
const { book, store, go, app, getData, loadKid, openBook, parentOnly } = mjs_ui_app_js;




const { play, sleep } = mjs_ui_sfx_js;
const { wake } = mjs_ui_bgm_js;

function boot() { app.kid = null; const s = store.state; go(parentOnly ? (s.viewer ? 'pin' : s.pin ? 'pin' : 'osetup') : s.kids.length ? 'who' : 'setup'); }
if (store.recovered) console.warn('記録がこわれていたので、1つ前の控えから戻しました');
// iPhone・iPad は、触るまで音が出ない。触るたびに、止まっていた音の機械を起こす
for (const n of ['touchend', 'click', 'keydown']) document.addEventListener(n, wake, { capture: true, passive: true });
// ボタンの音。答え合わせ・宝箱など、自分の音が続くボタンと、おうちの人の画面では鳴らさない
document.addEventListener('click', e => { const b = e.target.closest?.('button'); if (b && !b.disabled && !/^(parent|pin|viewer|setup|osetup)$/.test(document.documentElement.dataset.view) && !b.matches('[data-ok],[data-open],[data-hint],[data-say1],[data-say2],[data-read],[data-au]')) play('tap'); }, true);
document.addEventListener('visibilitychange', () => sleep(document.hidden)); addEventListener('pagehide', () => sleep(true));
let day = new Date().toDateString();
openBook().then(() => {
  boot(); book.sync.run(); setInterval(() => { if (!document.hidden) book.sync.run(); }, 60000); addEventListener('online', () => book.sync.run());
  // 日付が変わった時・別のタブで進んだ時は、開き直した所で新しくする
  document.addEventListener('visibilitychange', () => {
    book.sync.run(); if (document.hidden) return;
    const v = document.documentElement.dataset.view, changed = store.refresh();
    if (changed || (day !== new Date().toDateString() && v !== 'play')) { day = new Date().toDateString(); const id = app.kid?.id, k = store.state.kids.find(x => x.id === id); if (k && v === 'home') loadKid(k).then(() => go('home')); else if (changed || v !== 'home') boot(); }
  });
});
if ('serviceWorker' in navigator && !globalThis.__DATA__ && document.querySelector('script[src="app.js"]')) navigator.serviceWorker.register('sw.js').catch(e => console.warn('通信なしの準備ができませんでした', e));
getData('index').catch(() => {});

return {  };
})();
})();
