'use strict';
(() => {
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
const unitState = (kid, uid) => kid.units[uid] ||= { level: 1, up: 0, down: 0, n: 0, ok: 0, seen: 0, lesson: false, tests: [] };
const peekUnit = (kid, uid) => kid.units[uid] || { level: 1, up: 0, down: 0, n: 0, ok: 0, seen: 0, lesson: false, tests: [] };
const dayState = (kid, day) => kid.days[day] ||= { sec: 0, n: 0, ok: 0, coins: 0, done: false, sub: {} };

/**
 * 1問の結果を残す。result は 'ok'（ヒントなしで1回で正解）/ 'hint'（ヒントや答え直しで正解）/ 'ng'
 * 'ok' 以外は翌日にまた出す。返り値の up/down は難しさが変わった時に true
 */
function record(kid, q, result, { now = new Date(), sec = 0, test = false, coin = true } = {}) {
  const today = dayKey(now), out = { coin: 0, up: false, down: false };
  const rec = kid.q[q.key] ||= { n: 0, ok: 0 };
  const u = unitState(kid, q.unitId), d = dayState(kid, today), good = result === 'ok';
  if (!rec.n) u.seen++;
  rec.n++; rec.last = today; if (good) rec.ok++;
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
  const last = peekUnit(kid, unit.unitId).tests.at(-1); if (!unit.tests.length || isFinished(kid, unit)) return false;
  return !last || (last.d < today && !Object.entries(kid.q).some(([k, r]) => r.box === 0 && r.due && unit.questions.some(q => q.id === k.split('#')[0])));
}
/** テストの結果で単元が終わったか。3回受けたら先へ進む（まちがいは出し直しで残る） */
const testResult = (unit, tests) => tests.some(t => t.score >= t.total * TEST_PASS) || tests.length >= 3;
function readyForTest(kid, unit, today) {
  const u = peekUnit(kid, unit.unitId); if (!testGate(kid, unit, today)) return false;
  const size = practiceSize(unit);
  return u.seen >= size || (u.level >= 2 && u.seen >= Math.min(20, size));
}
function isFinished(kid, unit) {
  const u = peekUnit(kid, unit.unitId);
  if (!unit.tests.length) return u.seen >= practiceSize(unit) && u.seen > 0;
  return testResult(unit, u.tests);
}
/** 0〜1 */
function unitProgress(kid, unit) {
  if (isFinished(kid, unit)) return 1;
  const u = peekUnit(kid, unit.unitId), size = practiceSize(unit) || 1;
  return Math.min(.95, (u.lesson ? .1 : 0) + .7 * Math.min(1, u.seen / size) + (u.tests.length ? .15 : 0));
}
function addTest(kid, unitId, score, total, now = new Date()) { unitState(kid, unitId).tests.push({ d: dayKey(now), score, total }); }
function rate(kid, days) {
  const t = { sec: 0, n: 0, ok: 0, coins: 0, active: 0, les: 0, sub: {} };
  for (const k of days) { const d = kid.days[k]; if (!d) continue; t.sec += d.sec; t.n += d.n; t.ok += d.ok; t.coins += d.coins; t.les += d.les?.length || 0; if (d.n) t.active++;
    for (const [s, v] of Object.entries(d.sub)) { const x = t.sub[s] ||= { n: 0, ok: 0 }; x.n += v.n; x.ok += v.ok; } }
  return t;
}
/** 5問以上やって、正答率 75% より下の単元。低い順 */
function weakUnits(kid, content) {
  return Object.entries(kid.units).map(([id, u]) => ({ unit: content.unit(id), n: u.n, rate: u.n ? u.ok / u.n : 1 })).filter(x => x.unit && x.n >= 5 && x.rate < .75).sort((a, b) => a.rate - b.rate);
}

return { RAISE_AFTER, LOWER_AFTER, REVIEW_GAPS, TEST_PASS, COIN_CAP, newKid, unitState, peekUnit, dayState, record, addCoins, dueKeys, practiceSize, testGate, testResult, readyForTest, isFinished, unitProgress, addTest, rate, weakUnits };
})();
const mjs_core_hero_js = (() => {
// ヒーローが育つ決まり。全部、記録（log.js）を当てはめた kid.hero から決まる。強くなるのは見た目と演出だけで、問題は変わらない。
const { addDays } = mjs_core_dates_js;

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
    if (D.last === addDays(day, -1)) D.now++; else { if (D.now) D.goal = Math.min(30, Math.max(3, D.now + 1)); D.now = 1; }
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
function heroRank(kid, out) { const x = out.rank.find(r => r.top && r.s !== 'all') || out.rank.find(r => r.top); if (x) kingWin(kid, out, 'rank', x.to); }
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

return { HERO_OF, HELPER, heroFor, teamFor, LESSON_XP, levelOf, stageOf, peekHero, heroInfo, heroAnswer, heroLesson, raceTarget, heroRace, heroRank, heroBuy, nextPart, lessonCoins, teamReady, FOES, foeFor, HEROES, PART_COST, STAGE_LV };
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
const pun = m => '013468'.includes(String(m).slice(-1)) ? 'ぷん' : 'ふん'; // 10ぷん・15ふん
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

return { rng, GENERATORS, clockSvg, instantiate };
})();
const mjs_core_content_js = (() => {
// 単元表と単元の中身をまとめて引けるようにする。
const { instantiate } = mjs_core_generators_js;
const { monthPos } = mjs_core_dates_js;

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

function makeContent(table, files) {
  const byUnit = new Map(), byQ = new Map();
  for (const f of files) {
    const meta = table.find(u => u.unitId === f.unitId); if (!meta) continue;
    const passages = Object.fromEntries((f.passages || []).map(p => [p.id, p]));
    const questions = f.questions.map(q => ({ ...q, key: q.id, ver: f.version, unitId: f.unitId, subject: meta.subject, grade: meta.grade, passage: passages[q.passageId] }));
    const u = { ...meta, abs: absOf(meta), lesson: f.lesson || [], questions, practice: questions.filter(q => !q.test), tests: questions.filter(q => q.test) };
    byUnit.set(f.unitId, u); for (const q of questions) byQ.set(q.id, q);
  }
  const units = table.map(u => ({ ...u, ready: byUnit.has(u.unitId), abs: absOf(u) }))
    .sort((a, b) => a.grade - b.grade || (a.order ?? 0) - (b.order ?? 0));
  return {
    units, unit: id => byUnit.get(id),
    /** 記録に残した番号（計算練習は 番号#種）から問題を出す。もうない問題は null */
    question(key) {
      const [id, seed] = key.split('#'), q = byQ.get(id); if (!q) return null;
      if (q.generator) return seed == null ? null : instantiate(q, Number(seed));
      return q;
    },
  };
}

return { SUBJECTS, subjectsFor, makeContent };
})();
const mjs_core_rank_js = (() => {
// ランク：教科ごとと総合の7段。記録（log.js）を当てはめた kid.rank から決まる。どの端末でも同じになる。
//   基本・標準・応用のそれぞれで「自分の力だけで正解できる見こみ」を別々に持ち、決まった重みで合わせる。
//   だから、やさしい問題をいくら続けても上には行けず、難しい問題の正解ほど大きく上がり、やさしい問題のまちがいほど大きく下がる
const { gradeOf, daysBetween } = mjs_core_dates_js;
const { subjectsFor } = mjs_core_content_js;

const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'legend'], TIER_NAME = ['ブロンズ', 'シルバー', 'ゴールド', 'プラチナ', 'ダイヤモンド', 'マスター', 'レジェンド'];
/** 難しさのちがい。その学年の目安の子が、基本 約85%・標準 60%・応用 約35% できると見る */
const D = [0, -1.3, 0, 1], W = [0, .25, .45, .3], V0 = 1, VMIN = [0, .3, .2, .25];
/** 200点＝シルバーとゴールドの境。標準の問題が6割できる子が、ちょうど境に来るように、見立ての計算（tests/rank-sim.mjs）で合わせた */
const BASE = .47, STEP = .7, HIGH = 1.8; // プラチナ（300点）より上は、できる割合の差が小さくなるので、点の幅を広げる
const MEASURE = 15;       // 教科ごとに、始めのこの数の問題は「はかり中」で、ランクを出さない
const HOLD = t => t > 3 ? 50 : 30;          // ランクの下の線からこれだけ下がるまでは落ちない（線の近くで行ったり来たりしないように）
const DROP_DAYS = 7, AGAIN_DAYS = 28, HARD_MIN = 5;
const MAX = 749, prob = (t, l) => 1 / (1 + Math.exp(D[l] - t)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fresh = g => ({ g, n: 0, t: [0, 0, 0, 0], v: [0, V0, V0, V0], c: [0, 0, 0, 0], off: 0 });
const state = kid => kid.rank ||= { sub: {}, all: {}, badges: [], log: [] };
const EMPTY = { sub: {}, all: {}, badges: [], log: [] };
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
}
/** 点から、次のランクを決める。上がるのは1回に1段、落ちるのは7日に1段まで */
function move(R, r, s, score, day, g, out) {
  const to = Math.min(6, Math.floor(score / 100));
  if (r.tier == null) { r.tier = r.best = r.old == null ? to : Math.max(to, r.old - 1); if (r.tier > to) r.drop = day; delete r.old; const x = { s, to: r.tier, first: true, g, day }; R.log.push(x); (out.rank ||= []).push(x); return; }
  if (to > r.tier) { r.tier++; const top = r.tier > r.best, x = { s, from: r.tier - 1, to: r.tier, top, g, day }; if (top) { r.best = r.tier; R.badges.push({ s, t: r.tier, g, day }); } R.log.push(x); (out.rank ||= []).push(x); }
  else if (r.tier && score < r.tier * 100 - HOLD(r.tier) && (!r.drop || daysBetween(r.drop, day) >= DROP_DAYS)) { r.tier--; r.drop = day; const x = { s, from: r.tier + 1, to: r.tier, g, day }; R.log.push(x); (out.rank ||= []).push(x); }
}
/** 学習の区切り（途中でやめた時も）で、ランクを見直す。問題を解いている間は動かさない */
function rankEnd(kid, day, out) {
  const R = kid.rank; if (!R) return; const g = gradeOf(kid, day), subs = subjectsFor(g);
  for (const s of subs) { const r = R.sub[s]; if (r?.g === g && r.n >= MEASURE) move(R, r, s, points(r), day, g, out); }
  const l = subs.map(s => R.sub[s]); if (!l.every(r => r?.g === g && r.tier != null)) return;
  if (R.all.g !== g) R.all = { g, old: R.all.tier ?? R.all.old }; move(R, R.all, 'all', l.reduce((t, r) => t + points(r), 0) / l.length, day, g, out);
}
/** 全国規模のテストの偏差値（親が入れる）。50 をゴールドの線に置き、今の点との差の半分だけ、最大1段ぶんずらす。dev が null なら取り消し */
function rankExam(kid, { s, dev }, day) {
  const r = state(kid).sub[s]; if (!r || r.g !== gradeOf(kid, day) || r.n < MEASURE) return { void: true };
  r.off = 0; if (dev != null) r.off = clamp(Math.round((200 + (dev - 50) * 14 - points(r)) / 2), -100, 100); return { exam: r.off };
}
/**
 * 画面に出すもの。s は教科か 'all'
 * { measuring あと何問（総合は教科の数）, again 学年が変わってのはかり直し, was 前のランク } か { tier, at 次までの近さ 0〜1, score, best, down 落ちた日（7日の間） }
 */
function rankInfo(kid, s, day) {
  const R = peekRank(kid), g = gradeOf(kid, day), subs = subjectsFor(g), r = s === 'all' ? R.all : R.sub[s], now = r?.g === g;
  if (!now || r.tier == null) { const was = now ? r.old : r?.tier ?? r?.old; return { s, measuring: s === 'all' ? subs.filter(x => R.sub[x]?.g !== g || R.sub[x].tier == null).length : Math.max(1, MEASURE - (now ? r.n : 0)), again: was != null, was }; }
  const score = Math.round(s === 'all' ? subs.reduce((t, x) => t + (R.sub[x]?.g === g ? points(R.sub[x]) : 0), 0) / subs.length : points(r)), last = R.log.findLast(x => x.s === s && x.from != null), down = last && last.to < last.from && daysBetween(last.day, day) < DROP_DAYS ? last.day : null;
  return { s, tier: r.tier, score, best: r.best, at: r.tier === 6 ? 1 : clamp((score - r.tier * 100) / 100, 0, .99), down };
}
/** 難しさごとの、できる見こみ（5問以上やった所だけ）と、次に練習するとよい難しさ。目安の子とくらべて一番低い所 */
function rankAdvice(kid, s, day) {
  const r = peekRank(kid).sub[s]; if (!r || r.g !== gradeOf(kid, day)) return null; const rate = [1, 2, 3].map(l => r.c[l] >= 5 ? prob(r.t[l], l) : null);
  if (r.c[3] < HARD_MIN && r.t[1] > .3 && r.t[2] > .3) return { rate, lv: 3, few: true };
  const l = [1, 2, 3].filter(l => rate[l - 1] != null).sort((a, b) => r.t[a] - r.t[b])[0]; return l ? { rate, lv: l } : { rate, lv: null };
}
/** 王の「ランク」の挑戦：この学年での自分の一番をこえること。いちばん近い教科 */
function rankGoal(kid, day) {
  return subjectsFor(gradeOf(kid, day)).map(s => rankInfo(kid, s, day)).filter(i => i.tier != null && i.best < 6).map(i => ({ s: i.s, to: i.best + 1, left: (i.best + 1) * 100 - i.score, at: i.best === i.tier ? i.at : 0 })).sort((a, b) => a.left - b.left)[0] || null;
}

return { TIERS, MEASURE, HOLD, DROP_DAYS, peekRank, rankAnswer, rankEnd, rankExam, rankInfo, rankAdvice, rankGoal, TIER_NAME };
})();
const mjs_core_plan_js = (() => {
// 何を出すか：今の単元、次の1問。1回ずつのレッスンと今月のマップは path.js。
const { instantiate } = mjs_core_generators_js;
const { dayKey, monthPos, gradeOf, daysBetween } = mjs_core_dates_js;
const { peekUnit, isFinished } = mjs_core_progress_js;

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
  const t = targetAbs(kid, subject, today), lo = u => Math.min(...u.abs), hi = u => Math.max(...u.abs), done = u => isFinished(kid, content.unit(u.unitId));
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
const acc = (kid, u) => { const s = peekUnit(kid, u.unitId); return s.n ? s.ok / s.n : 0; };

const WEIGHT = { kokugo: 3, sansu: 3, rika: 2, shakai: 2, eigo: 2 };

/** 漢字の単元。数が多いので、ほかの単元と並べて少しずつ進める */
const isKanjiUnit = u => u.practice.filter(q => q.type === 'kanji-write').length > u.practice.length / 3;
const genCount = (kid, q) => kid.gen?.[q.id] || 0;
/** 計算練習の次の種。毎回ちがう数になる。avoid は今日もう出た問題文 */
function nextSeed(kid, q, avoid = new Set()) { let s = genCount(kid, q) + 1; for (let i = 0; i < 30 && (kid.q[`${q.id}#${s}`] || avoid.has(instantiate(q, s).prompt)); i++) s++; return s; }

/**
 * 単元の練習で次に出す1問。今の難しさ・まだの問題を先に、同じ文章の問題は続けて出す
 * want はレッスンの種類。まなぶ＝基本（3問続けてできたら標準）、れんしゅう＝標準（続けてまちがえたら基本）、ちょうせん＝応用。レッスンでは、今日やった問題を出さない
 */
function pickNext(kid, unit, asked, lastQ = null, want = null, today = dayKey()) {
  const lv = want === 'challenge' ? 3 : Math.min(want ? 2 : 3, peekUnit(kid, unit.unitId).level), used = new Set(asked.map(k => k.split('#')[0]));
  const cand = unit.practice.map((q, i) => {
    const r = kid.q[q.key], timesHere = asked.filter(k => k.split('#')[0] === q.id).length, L = q.level || 1;
    let c = Math.abs(L - lv) * 100 + (L > lv ? 20 : 0) + i / 1000;
    if (want && want !== 'challenge' && L === 3) c += 300;  // 応用は「ちょうせん」に取っておく
    if (q.generator) c += genCount(kid, q) >= (q.count || 5) ? 45 : 5; else if (r) c += (r.ok ? 130 : 50) + (r.last === today ? want ? 1e6 : 400 : 0); // できた問題より、難しさが1つちがう初めての問題を先に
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
const mjs_core_path_js = (() => {
// 短いレッスンの道すじ：単元を「まなぶ・れんしゅう・ちょうせん・まとめテスト」に分け、今月の分、次の1回、1日の目標を決める。
//   進みは全部、記録（log.js）を当てはめた kid から計算する。端末ごとの控えは使わないので、どの端末でも同じになる
const { dayKey, addDays, gradeOf, daysBetween } = mjs_core_dates_js;
const { dueKeys, peekUnit, testResult, testGate } = mjs_core_progress_js;
const { subjectsFor } = mjs_core_content_js;
const { currentUnit, targetAbs, isKanjiUnit, WEIGHT } = mjs_core_plan_js;

/** 1日の目標 [ふつうの回数, 10分をこえたら届く回数]。時間は記録に残った秒の合計 */
const goalFor = grade => grade <= 2 ? [2, 2] : [3, 2];
function goalState(kid, day, grade) {
  const d = kid.days[day], n = d?.les?.length || 0, [max] = goalFor(grade);
  return { n, max, reached: !!(d?.goal || d?.done), over: d?.goal ? n - d.goal : 0, left: Math.max(0, max - n) }; // goal が無くて done の日は、前の形で最後までやった日
}

/* ---- 単元を1回ずつに分ける ---- */
/** 説明を読む時間の見こみ（秒）。1分に小1・2は150字、ほかは300字と、図を見る8秒。子どもで測ったものではない */
const lessonSec = u => u.lesson.reduce((t, c) => t + String(c.body).replace(/\|[^}]*\}|[{}*_]/g, '').length / (u.grade <= 2 ? 2.5 : 5) + 8, 0);
const split = (n, size) => { if (n <= 0) return []; const k = Math.max(1, Math.round(n / size)); return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0)); };
const shapes = new WeakMap();
/** 種類ごとの、1回ずつの問題の数。実際の問題の数から決める */
function shape(u) {
  if (shapes.has(u)) return shapes.get(u);
  const n = [1, 2, 3].map(l => u.practice.filter(q => (q.level || 1) === l).reduce((t, q) => t + (q.generator ? q.count || 5 : 1), 0));
  const first = u.lesson.length ? Math.min(n[0], Math.max(2, Math.min(4, Math.floor((240 - lessonSec(u)) / 40)))) : 0;
  const s = { learn: [...(first ? [first] : u.lesson.length ? [0] : []), ...split(n[0] - first, 5)], drill: split(n[1], isKanjiUnit(u) ? 6 : 4), challenge: split(n[2], 3), test: u.tests.length ? [u.tests.length] : [] };
  s.total = s.learn.length + s.drill.length + s.challenge.length + s.test.length; shapes.set(u, s); return s;
}
const STAGES = ['learn', 'drill', 'challenge'];
/** 終わった回数。レッスンの記録と、レッスンの外（前の形の学習・自由な練習）で初めて解いた問題の数から */
function tally(unit, { les = {}, extra = 0, tests = [] }) {
  const s = shape(unit), out = { test: s.test.length && testResult(unit, tests) ? 1 : 0 }; let x = extra, go = true;
  for (const k of STAGES) { let d = Math.min(s[k].length, les[k] || 0); while (go && d < s[k].length && x >= s[k][d]) x -= s[k][d++]; if (d < s[k].length) go = false; out[k] = d; }
  out.n = out.learn + out.drill + out.challenge + out.test; return out;
}
const unitDone = (kid, unit) => tally(unit, peekUnit(kid, unit.unitId));
/** 今できる種類。基本（まなぶ）が終わると「れんしゅう」と「ちょうせん」が開く */
function openKinds(kid, unit, today) {
  const s = shape(unit), d = unitDone(kid, unit), more = k => d[k] < s[k].length, base = !more('learn');
  return { learn: !base, drill: base && more('drill'), challenge: base && more('challenge'), test: base && !more('drill') && more('test') && testGate(kid, unit, today) };
}
const autoKind = (kid, unit, today) => { const o = openKinds(kid, unit, today); return o.learn ? 'learn' : o.challenge && peekUnit(kid, unit.unitId).level >= 3 ? 'challenge' : ['drill', 'challenge', 'test'].find(k => o[k]); };

/* ---- 今月のマップ ---- */
/** その教科の、今月の単元と回数。何か月かにまたがる単元は、月の数で分ける。前の月の残りは今月に足す */
function monthRows(kid, content, subject, today) {
  const list = content.units.filter(u => u.ready && u.subject === subject); if (!list.length) return [];
  const t = targetAbs(kid, subject, today), at = list.flatMap(u => u.abs).reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) || (Math.abs(b - t) === Math.abs(a - t) && b > a) ? b : a); // 今の月に単元がなければ、いちばん近い月
  const pin = kid.settings.now[subject], first = pin && !kid.settings.ahead[subject] && daysBetween(pin.d, today) < 45 ? pin.unitId : null, ym = today.slice(0, 7);
  return list.filter(u => u.abs.includes(at)).sort((a, b) => (b.unitId === first) - (a.unitId === first)).map(({ unitId }) => {
    const unit = content.unit(unitId), s = shape(unit), u = peekUnit(kid, unitId), done = unitDone(kid, unit), ms = [...new Set(unit.abs)].sort((a, b) => a - b), i = ms.indexOf(at);
    const end = i === ms.length - 1 ? s.total : Math.round(s.total * (i + 1) / ms.length), before = u.ym === ym && u.was ? tally(unit, { ...u.was, tests: u.tests.slice(0, u.was.tests) }).n : done.n;
    return { unit, shape: s, done, end, total: Math.max(0, end - before), left: Math.max(0, end - done.n) };
  }).map(r => ({ ...r, n: r.total - Math.min(r.total, r.left) }));
}
const sum = (l, k) => l.reduce((t, x) => t + x[k], 0);
/** 今月のマップ：left あと何回・n 今月やった回数・total 今月の回数 */
function monthMap(kid, content, today = dayKey()) {
  const subs = subjectsFor(gradeOf(kid, today)).map(s => ({ s, rows: monthRows(kid, content, s, today) })).filter(x => x.rows.length).map(x => ({ ...x, left: sum(x.rows, 'left'), n: sum(x.rows, 'n'), total: sum(x.rows, 'total') }));
  return { month: Number(today.slice(5, 7)), subs, left: sum(subs, 'left'), n: sum(subs, 'n'), total: sum(subs, 'total') };
}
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
  return pickRow(kid, { rows: monthRows(kid, content, subject, today) }, today)?.unit || currentUnit(kid, content, subject, today);
}

/* ---- 次の1回 ---- */
/** 最近やった順の教科。前の形の記録の日は、その日にやった教科を1回ずつと数える */
function recent(kid, today) { const out = []; for (let i = 20; i >= 0; i--) { const d = kid.days[addDays(today, -i)]; if (d) out.push(...(d.les?.length ? d.les : Object.keys(d.sub).map(s => ({ s })))); } return out; }
/** 次のレッスン。何もなければ null */
function nextLesson(kid, content, now = new Date()) {
  const today = dayKey(now), map = monthMap(kid, content, today), seq = recent(kid, today), last = seq.at(-1)?.s;
  const can = map.subs.map((x, i) => { const at = seq.findLastIndex(l => l.s === x.s); return { s: x.s, i, row: pickRow(kid, x, today), w: Math.min(12, at < 0 ? 12 : seq.length - at) * WEIGHT[x.s] }; }).filter(x => x.row).sort((a, b) => b.w - a.w || a.i - b.i);
  // 残りが1教科だけの時は、同じ教科が続かないように、間にほかの教科の練習をはさむ
  if (can.length === 1 && can[0].s === last && map.subs.length > 1) { const b = bonus(kid, content, now, seq, last); if (b) return b; }
  return can.length ? lessonFor(kid, content, can[0].row.unit, can[0].row.kind, now) : bonus(kid, content, now, seq);
}
const wrap = (kid, today, les, steps) => ({ date: today, i: 0, les: { ...les, goal: goalFor(gradeOf(kid, today)) }, steps: steps.filter(s => s.count > 0).map(s => ({ ...s, done: 0, asked: [], res: [] })) });
function lessonFor(kid, content, unit, kind, now = new Date()) {
  const today = dayKey(now), s = shape(unit), i = Math.min(unitDone(kid, unit)[kind], s[kind].length - 1), les = { k: kind, u: unit.unitId, s: unit.subject }, steps = [];
  if (kind === 'test') return wrap(kid, today, les, [{ kind: 'test', unitId: unit.unitId, count: unit.tests.length }]);
  const due = dueKeys(kid, today).filter(k => content.question(k)), many = due.length > 5, read = kind === 'learn' && i === 0 && unit.lesson.length;
  const rev = due.slice(0, kind === 'drill' || (many && !read) ? 2 : 1); if (rev.length) steps.push({ kind: 'review', keys: rev, count: rev.length });
  if (read) steps.push({ kind: 'lesson', unitId: unit.unitId, count: 1 });
  steps.push({ kind: 'unit', unitId: unit.unitId, count: s[kind][i], want: kind });
  if (kind === 'drill' && !isKanjiUnit(unit)) {
    const n = rev.length > 1 ? 1 : 2, calc = () => calcStep(kid, content, today, n), kan = () => kanjiStep(kid, content, today, n), first = unit.subject === 'sansu' ? calc : unit.subject === 'kokugo' ? kan : recent(kid, today).length % 2 ? calc : kan;
    const x = first() || (first === calc ? kan : calc)(); if (x) steps.push(x);
  }
  return wrap(kid, today, les, steps);
}
/** 今月の単元まで（それより前の月をふくむ） */
function learnt(kid, content, today) {
  const g = gradeOf(kid, today), ids = new Set();
  for (const s of subjectsFor(g)) { const now = monthRows(kid, content, s, today).map(r => r.unit), t = targetAbs(kid, s, today); now.forEach(u => ids.add(u.unitId)); for (const u of content.units) if (u.ready && u.subject === s && u.grade <= g && Math.min(...u.abs) <= t) ids.add(u.unitId); }
  return content.units.filter(u => ids.has(u.unitId)).map(u => content.unit(u.unitId));
}
/** 王との計算の勝負。時計の読み方は入れない */
const raceStep = (kid, content, today = dayKey()) => calcStep(kid, content, today, 5, q => q.generator.name !== 'clock');
function calcStep(kid, content, today, n, ok = () => true) {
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
  const due = dueKeys(kid, today).filter(k => content.question(k)), rate = q => { const r = kid.q[q.key]; return r ? r.ok / r.n : 1; }, unit = q => { const u = peekUnit(kid, q.unitId); return u.n ? u.ok / u.n : 1; };
  const l = learnt(kid, content, today).filter(u => kid.units[u.unitId]?.n).flatMap(u => u.practice).filter(q => !q.generator && kid.q[q.key] && !kid.q[q.key].due && (again || kid.q[q.key].last !== today)).sort((a, b) => rate(a) - rate(b) || unit(a) - unit(b) || older(kid, a, b));
  const keys = [...due, ...l.map(q => q.key)].slice(0, n); return keys.length >= (again ? 1 : 3) ? { kind: 'weak', keys, count: keys.length } : null;
}
/** 今月分の後のボーナス：苦手の復習・計算・漢字・前の月の残りを順に。1か月より先の単元へは進まない */
function bonus(kid, content, now, seq, avoid) {
  const today = dayKey(now), low = gradeOf(kid, today) <= 2, n = seq.filter(l => l.k === 'bonus').length, pack = (b, s, step) => step && wrap(kid, today, { k: 'bonus', b, s }, [step]);
  const back = () => { for (const s of subjectsFor(gradeOf(kid, today))) { const t = targetAbs(kid, s, today), u = content.units.filter(u => u.ready && u.subject === s && Math.max(...u.abs) < t).map(u => content.unit(u.unitId)).findLast(u => autoKind(kid, u, today)); if (u) return lessonFor(kid, content, u, autoKind(kid, u, today), now); } return null; };
  const make = [() => pack('weak', undefined, weakStep(kid, content, today, 5)), () => avoid === 'sansu' ? null : pack('calc', 'sansu', calcStep(kid, content, today, low ? 6 : 7)), () => avoid === 'kokugo' ? null : pack('kanji', 'kokugo', kanjiStep(kid, content, today, 5)), ...(avoid ? [] : [back])];
  const turn = avoid ? n : seq.length; for (let i = 0; i < make.length; i++) { const p = make[(turn + i) % make.length](); if (p) return p; }
  return avoid ? null : pack('weak', undefined, weakStep(kid, content, today, 5, true)); // 今日のうちに全部やってしまった時だけ、もう一度
}
const SEC = { review: 40, unit: 42, weak: 42, calc: 30, kanji: 35, test: 42 };
/** 1回の時間の見こみ（分）。計算の値で、子どもで測ったものではない */
function lessonMinutes(plan, content) {
  return Math.max(1, Math.round(plan.steps.slice(plan.i).reduce((t, s) => t + (s.kind === 'lesson' ? lessonSec(content.unit(s.unitId)) : (s.count - (s.done || 0)) * (s.want === 'challenge' ? 65 : SEC[s.kind])), 0) / 60));
}

return { goalFor, goalState, lessonSec, shape, unitDone, openKinds, monthMap, nodes, activeUnit, nextLesson, lessonFor, raceStep, lessonMinutes };
})();
const mjs_core_gold_js = (() => {
// かしコインゴールドの決まり（1枚＝1円）。全部、記録（log.js）を当てはめた kid.gold から計算する。
//   大事な約束：①月の上限をこえない ②同じ節目は1回だけ ③記録が後から届いても、前に見せた額は減らない ④金額は親が入れるまで 0
// テストの分は、合格した単元の数と、まちがい直し10問ごとに1つ分。力の差でなく、がんばりで上限に届くように（tests/gold-sim.mjs で確かめた）
//   ③のために、数えるもの（目標の日・レッスン・合格した単元）はふえるだけにし、100%の回数とテストの数は、レッスンの end に控えた値（gold）の中でいちばん得になるものを使う
const { monthMap, goalFor } = mjs_core_path_js;
const { gradeOf } = mjs_core_dates_js;
const { peekUnit, testResult, TEST_PASS } = mjs_core_progress_js;

const GOLD_DAYS = 20, PART = { day: 40, map: 40, test: 20 }, FIX = 10, YEAR_MAX = 1000000;
const blank = () => ({ set: [], m: {}, asks: [], dec: {}, fast: {}, back: {} });
const state = kid => kid.gold ||= blank();
const peekGold = kid => kid.gold || blank();
const month = (g, ym) => g.m[ym] ||= { d: {}, p: {}, c: {}, ts: {}, fx: {}, seen: 0 };
/** 早い方の日を残す（後から届いた記録でも、日が後ろへ動かないように） */
const first = (o, k, day) => { if (!o[k] || day < o[k]) o[k] = day; };

/** 年の金額 → その月の上限。12で割った余りは、年度の最後の3月に足す */
const monthCap = (year, ym) => ym.endsWith('-03') ? year - Math.floor(year / 12) * 11 : Math.floor(year / 12);
/** その月に使う年の金額。変えた金額は次の月から。初めて入れた月だけは、その月から使う */
function yearFor(kid, ym) { const l = peekGold(kid).set, old = l.findLast(s => s.d.slice(0, 7) < ym); return (old || l.findLast(s => s.d.slice(0, 7) === ym))?.v || 0; }
const capFor = (kid, ym) => monthCap(yearFor(kid, ym), ym);
function goldSet(kid, v, who, day) { state(kid).set.push({ d: day, v, who }); const m = month(kid.gold, day.slice(0, 7)); m.seen = Math.max(m.seen, goldMonth(kid, day.slice(0, 7), day).sum); return {}; }

/* ---- レッスンの終わりに控える値 ---- */
/** 今月のまとめテストの数（先月までに終わったものは入れない） */
function monthTests(kid, map, ym) {
  return map.subs.flatMap(s => s.rows).filter(r => { const u = peekUnit(kid, r.unit.unitId); return r.shape.test.length && r.end === r.shape.total && !(u.ym === ym && u.was ? testResult(r.unit, u.tests.slice(0, u.was.tests)) : r.done.test); }).length;
}
/** 100%にする回数 b（1日の目標×20日。マップがそれより少なければマップの回数）と、テストの数 t（回数がいっぱいの月は、月の終わりまでに受けられる分だけ） */
function goldBase(kid, content, today) {
  const map = monthMap(kid, content, today), full = goalFor(gradeOf(kid, today))[0] * GOLD_DAYS, b = map.total ? Math.max(4, Math.min(full, map.total)) : full, n = monthTests(kid, map, today.slice(0, 7));
  return { b, t: n > 1 && map.total > b * .85 ? Math.max(1, Math.floor(n * Math.min(1, b / map.total)) - 1) : n };
}
/** 読まずに押しただけのレッスン：1問が平均3秒より短く、1回で正解が半分より少ない。早くて正しい子は当てはまらない */
const tooFast = ([ok, ...x], sec) => { const n = x.reduce((a, b) => a + b, ok); return n >= 3 && sec < n * 3 && ok * 2 < n; };
/** end の gold に入れる控え。lastAt は、この端末の前の記録のうち一番後の時刻（時計がもどっていないかを見る） */
function goldPin(kid, content, today, { res, sec, now, lastAt }) {
  return { c: capFor(kid, today.slice(0, 7)), ...goldBase(kid, content, today), f: tooFast(res, sec) ? 1 : undefined, k: lastAt && new Date(lastAt) - now > 600000 ? 1 : undefined };
}
/** 合格しても数えないテスト：前に合格した単元と、同じ日の受け直し */
const testDup = (kid, unitId, today) => peekUnit(kid, unitId).tests.some(t => t.d === today || (t.total && t.score >= t.total * TEST_PASS));

/* ---- 記録を当てはめる ---- */
/** まとめテストの合格 */
function goldTest(kid, e, day) { if (!e.dup && e.total && e.score >= e.total * TEST_PASS) first(month(state(kid), day.slice(0, 7)).ts, e.unitId, day); }
/** まちがい直しができた（ヒントの後でもよい）。同じ問題は1か月に1回だけ数える */
function goldFix(kid, e, day) { if (e.ctx === 'review' && e.les && e.result !== 'ng') first(month(state(kid), day.slice(0, 7)).fx, e.key, day); }
/** レッスンが1回終わった。out.gold は { add 新しくふえた分, sum 今月の合計, cap 上限, why ふえた節目 } */
function goldEnd(kid, { les, gold: p }, day, goalSec, out) {
  const g = state(kid), ym = day.slice(0, 7), m = month(g, ym), old = goldMonth(kid, ym, day);
  if (p) { first(m.p, `${p.b}.${p.t}`, day); if (p.c) first(m.c, p.c, day); if (p.k) g.back[day] = (g.back[day] || 0) + 1; }
  if (p?.f) { g.fast[day] = (g.fast[day] || 0) + 1; out.fast = true; }
  else { const D = m.d[day] ||= { n: 0 }, [max, min] = les.goal; D.n++; if (!D.hit && (D.n >= max || (D.n >= min && kid.days[day].sec >= goalSec))) D.hit = 1; }
  const x = goldMonth(kid, ym, day), add = x.sum - m.seen;
  if (add > 0) { out.gold = { add, sum: x.sum, cap: x.cap, why: [x.days > old.days && 'day', x.q > old.q && 'map', x.tests > (m.p0 || 0) && 'test'].filter(Boolean) }; m.seen = x.sum; }
  m.p0 = x.tests;
}
function goldAct(kid, e, day) {
  const g = state(kid); if (e.act === 'ask') { g.asks.push({ id: e.id, yen: e.yen, day, at: e.at }); return {}; }
  const d = g.dec[e.ref] ||= { ok: [], no: [], paid: [] }; if (!d[e.act].some(x => x.who === e.who)) d[e.act].push({ who: e.who, at: e.at, day, text: e.text }); return {}; // 端末の時計のずれで、申し込みより前の時刻になることもあるので、番号で残しておく
}

/* ---- 見る ---- */
const upTo = (o, today) => Object.entries(o).filter(([, d]) => d <= today).map(([k]) => k);
/** 節目の数 → 円。整数だけで計算し、端数は切り捨て。100%でちょうど上限になる */
function yenOf(cap, days, q, t, p) { const T = t || 1; return Math.floor(cap * ((days * PART.day / GOLD_DAYS + q * (t ? PART.map : PART.map + PART.test) / 4) * T + PART.test * p) / (100 * T)); }
/** 1か月の分。today より先の日（時計を進めた分）は、その日が来るまで数えない */
function goldMonth(kid, ym, today) {
  const m = peekGold(kid).m[ym] || { d: {}, p: {}, c: {}, ts: {}, fx: {} }, ds = Object.entries(m.d).filter(([d]) => d <= today), hit = ds.filter(([, v]) => v.hit).length, n = ds.reduce((t, [, v]) => t + v.n, 0), fix = upTo(m.fx, today).length, tests = upTo(m.ts, today).length + Math.floor(fix / FIX);
  const cap = Math.max(capFor(kid, ym), ...upTo(m.c, today).map(Number)), days = Math.min(GOLD_DAYS, hit), pins = upTo(m.p, today).map(k => k.split('.').map(Number)); let best = null;
  for (const [b, t] of pins) {
    const q = Math.min(4, Math.floor(n * 4 / b)), p = Math.min(t, tests);
    const sum = yenOf(cap, days, q, t, p);
    if (!best || sum > best.sum || (sum === best.sum && (q > best.q || (q === best.q && b < best.b)))) best = { sum, q, b, t, tests: p };
  }
  return { ym, cap, days, n, fix, ...(best || { sum: 0, q: 0, b: 0, t: 0, tests: 0 }) };
}
/** 見た目だけの決まり（額は変えない）：100円以上は金塊、それより少なければ金のコイン（2026-12-25） */
const BAR_YEN = 100, goldBar = yen => yen >= BAR_YEN;
/** 次の節目でふえる円（子の画面の「何をすると増える？」） */
const stepYen = ({ cap, days, q, t, tests }) => { const a = yenOf(cap, days, q, t, tests); return { day: yenOf(cap, days + 1, q, t, tests) - a, map: yenOf(cap, days, q + 1, t, tests) - a, test: t ? yenOf(cap, days, q, t, tests + 1) - a : 0 }; };
/** 申し込みの一覧。承認が1つでもあれば承認（同時に見送りと押しても、承認が勝つ）。2人が承認しても、1回分だけ */
function goldAsks(kid) {
  const g = peekGold(kid); return g.asks.map(a => { const d = g.dec[a.id] || { ok: [], no: [], paid: [] }; return { ...a, ...d, st: d.paid.length ? 'paid' : d.ok.length ? 'ok' : d.no.length ? 'no' : 'wait' }; });
}
/** 全部のまとめ：earned これまでに配った分 / given 承認した分 / wait 返事待ち / left 申し込める分 / over 渡しすぎ */
function goldInfo(kid, today) {
  const g = peekGold(kid), ym = today.slice(0, 7), months = Object.keys(g.m).filter(k => k <= ym).sort().map(k => goldMonth(kid, k, today)), now = goldMonth(kid, ym, today), asks = goldAsks(kid), sum = (l, k) => l.reduce((t, x) => t + x[k], 0);
  const earned = sum(months, 'sum'), given = sum(asks.filter(a => a.st === 'ok' || a.st === 'paid'), 'yen'), wait = sum(asks.filter(a => a.st === 'wait'), 'yen');
  return { on: now.cap > 0 || earned > 0 || asks.length > 0, now, months, asks, earned, given, wait, left: Math.max(0, earned - given - wait), over: Math.max(0, given - earned), year: g.set.at(-1)?.v || 0 };
}
/** 親が承認の前に見る「気になる所」。since より後の日だけ */
function goldSigns(kid, today, since = '') {
  const g = peekGold(kid), pick = o => Object.entries(o).filter(([d]) => d >= since && d <= today), many = Object.entries(kid.days).filter(([d, v]) => d >= since && d <= today && (v.les?.length || 0) >= 10).map(([d]) => d);
  return { back: pick(g.back).map(([d]) => d), ahead: Object.keys(kid.days).filter(d => d > today && kid.days[d].n), fast: pick(g.fast).reduce((t, [, n]) => t + n, 0), many };
}

return { GOLD_DAYS, peekGold, monthCap, yearFor, capFor, goldSet, goldBase, tooFast, goldPin, testDup, goldTest, goldFix, goldEnd, goldAct, goldMonth, BAR_YEN, stepYen, goldAsks, goldInfo, goldSigns, YEAR_MAX, FIX, goldBar };
})();
const mjs_core_log_js = (() => {
// 記録のもと。1つ1つのできごとを、消さずに足していく。今の状態（進み具合・コイン・間違い直しの日）は、これを順に当てはめれば作り直せる。
//   type: kid 名前と学年 / set 設定 / start・end 学習の始まりと終わり（les があれば1回のレッスン。daily は前の形の「きょうの学習」） / lesson 説明 / answer 1問 / step 単元の区切り / test まとめテスト / write 書き順の練習 / mark 親の評価 / buy ヒーローの強化 / exam 外のテストの偏差値（親） / gold ゴールドの交換（act: ask 子の申し込み・ok 承認・no 見送り・paid 入金した）
//   end の gold は、かしコインゴールドの計算に使う控え（gold.js の goldPin）
//   cv:2 が付いた answer・end は、かしコインを「レッスンを終えた分」で数える（11 から）。付いていない前の記録は、前の決まり（正解1つで1枚）のまま
const { newKid, record, unitState, dayState, addTest, addCoins, TEST_PASS } = mjs_core_progress_js;
const { heroAnswer, heroLesson, heroRace, heroRank, heroBuy, lessonCoins, HEROES } = mjs_core_hero_js;
const { rankAnswer, rankEnd, rankExam } = mjs_core_rank_js;
const { goldSet, goldTest, goldFix, goldEnd, goldAct, YEAR_MAX } = mjs_core_gold_js;
const { dayKey, addDays } = mjs_core_dates_js;

const TYPES = ['kid', 'set', 'start', 'end', 'lesson', 'answer', 'step', 'test', 'write', 'mark', 'buy', 'exam', 'gold'];
/** 記録の形の番号。種類や、validEvent が通すものを増やしたら1つ上げる。上がった時、端末は受け口を最初から読み直す（古い版の時に知らずに捨てた記録を取りもどすため。sync.js） */
const FORMAT = 4;
const LES = ['learn', 'drill', 'challenge', 'test', 'bonus'], GOAL_SEC = 600;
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
const okEnd = e => (e.cv == null || e.cv === 2) && (e.res == null || (Array.isArray(e.res) && e.res.length === 4 && e.res.every(n => count(n)))) && (e.race == null || (count(e.race.g, 6) && count(e.race.n, 50) && e.race.n > 0 && count(e.race.sec, 9999) && count(e.race.miss, 50))) && okPin(e.gold);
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
    case 'gold': return e.act === 'ask' ? count(e.yen, YEAR_MAX * 10) && e.yen > 0 : ['ok', 'no', 'paid'].includes(e.act) && typeof e.ref === 'string' && e.who in PARENTS && short(e.text, 80);
    case 'exam': return SUBS.includes(e.s) && e.who in PARENTS && /^\d{4}-\d\d-\d\d$/.test(e.d) && short(e.name, 40) && (e.v === null || (Number.isFinite(e.v) && e.v >= 20 && e.v <= 85));
    case 'test': return typeof e.unitId === 'string' && Number.isInteger(e.score) && Number.isInteger(e.total);
    case 'lesson': case 'step': return typeof e.unitId === 'string';
    case 'mark': return typeof e.ref === 'string' && e.who in PARENTS && ['a', 'b', 'c'].includes(e.mark) && short(e.text, 200);
    case 'write': return typeof e.ch === 'string' && [...e.ch].length === 1;
  }
  return true;
}
const byTime = (a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const dayOf = e => dayKey(new Date(e.at));

/** 月が変わって初めて進む時に、それまでの進みを残す（今月やった回数を数えるため） */
function touch(kid, unitId, day) { const u = unitState(kid, unitId), ym = day.slice(0, 7); if (u.ym !== ym) { u.ym = ym; u.was = { les: { ...u.les }, extra: u.extra || 0, tests: u.tests.length }; } return u; }
/** レッスンが1回終わった。返り値の path はマップが進んだこと、goal は今日の目標にちょうど届いたこと */
function lessonEnd(kid, { cv, res, les: { k, u, s, b, goal: [max, min] } }, day) {
  const d = dayState(kid, day), out = { lesson: k }; (d.les ||= []).push({ k, u, s, b });
  if (u) { const x = touch(kid, u, day); x.main = day; if (k !== 'test' && k !== 'bonus') { x.les ||= {}; x.les[k] = (x.les[k] || 0) + 1; } out.path = u; }
  if (!d.goal && (d.les.length >= max || (d.les.length >= min && d.sec >= GOAL_SEC))) { d.goal = d.les.length; d.done = true; out.goal = true; }
  if (cv === 2) out.coin = addCoins(kid, day, lessonCoins(res || [0, 0, 0, 0]));
  heroLesson(kid, { k, u, s, b }, out); return out;
}
/** 後から足すしくみ（演出・ランクなど）が使う合図。できごとと、当てはめた結果から決まるので、作り直しの時にも同じものが出る */
function moments(e, out = {}) {
  const m = []; if (e.type === 'start' && e.les) m.push('lesson-start'); if (e.type === 'answer' && (e.result === 'ok' || e.result === 'hint')) m.push('correct');
  if (e.type === 'test' && e.total && e.score >= e.total * TEST_PASS) m.push('test-pass'); if (out.lesson) m.push('lesson-end'); if (out.path) m.push('map'); if (out.goal) m.push('goal'); if (out.hero) m.push('hero-up'); if (out.king) m.push('king-win'); if (out.rank?.some(r => r.from != null && r.to > r.from)) m.push('rank-up'); if (out.rank?.some(r => r.to < r.from)) m.push('rank-down'); if (out.rank?.some(r => r.first)) m.push('rank-first'); if (out.gold) m.push('gold'); return m;
}

/** 1つのできごとを、その子の状態に当てはめる。子の端末でも、作り直す時も、必ずここを通る */
function applyEvent(kid, e) {
  const now = new Date(e.at), day = dayKey(now); kid.cnt = (kid.cnt || 0) + 1;
  switch (e.type) {
    case 'kid': if (e.gone) kid.gone = true; else Object.assign(kid, { name: e.name, entry: e.entry, color: e.color }); return {};
    case 'set': { if (e.k === 'gold') return goldSet(kid, e.v, e.who, day); const [a, b] = e.k.split('.'); if (!b) kid.settings[a] = e.v; else if (e.v == null) delete kid.settings[a][b]; else kid.settings[a][b] = e.v; return {}; }
    case 'answer': {
      const prev = kid.q[e.key]?.last, u = touch(kid, e.unitId, day), out = record(kid, { key: e.key, unitId: e.unitId, subject: e.subject, level: e.level }, e.result === 'free' ? 'ok' : e.result, { now, sec: e.sec, test: e.ctx === 'test', coin: e.cv !== 2 }); heroAnswer(kid, e, day, out); rankAnswer(kid, e, prev, day); goldFix(kid, e, day);
      if (e.ctx === 'calc') { const d = dayState(kid, day); d.calc = (d.calc || 0) + 1; }
      else if (e.ctx !== 'test' && kid.q[e.key].n === 1 && !e.les) u.extra = (u.extra || 0) + 1; // レッスンの外（前の形の学習・自由な練習）で初めて解いた問題も、マップの進みに数える
      if (e.seed) (kid.gen ||= {})[e.key.split('#')[0]] = (kid.gen[e.key.split('#')[0]] || 0) + 1; return out;
    }
    case 'lesson': dayState(kid, day).sec += e.sec || 0; if (e.done) unitState(kid, e.unitId).lesson = true; return {};
    case 'step': unitState(kid, e.unitId).main = day; return {};
    case 'test': touch(kid, e.unitId, day); addTest(kid, e.unitId, e.score, e.total, now); goldTest(kid, e, day); return {};
    case 'end': {
      const out = e.les && e.done ? lessonEnd(kid, e, day) : {}; if (!e.les) { if (e.race && e.done) heroRace(kid, e.race, out); else if (e.daily && e.done) dayState(kid, day).done = true; }
      if (out.lesson) goldEnd(kid, e, day, GOAL_SEC, out); rankEnd(kid, day, out); if (out.rank) heroRank(kid, out); return out;
    }
    case 'write': { const k = kid.kanji[e.ch] ||= { n: 0, ok: 0 }; k.n++; if (e.ok) k.ok++; k.last = day; dayState(kid, day).sec += e.sec || 0; return {}; }
    case 'mark': if (e.mark === 'c' && e.key) { const r = kid.q[e.key]; if (r) { r.box = 0; r.due = addDays(day, 1); } } return {};
    case 'buy': return heroBuy(kid, e);
    case 'gold': return goldAct(kid, e, day);
    case 'exam': return rankExam(kid, { s: e.s, dev: e.v }, day);
  }
  return {};
}
/** できごとの列から、その子の状態を作り直す。each(できごと, 結果) で途中も見られる */
function replay(kidId, events, each) {
  const kid = newKid({ id: kidId, name: '？', entry: 2026, color: 'sky' });
  for (const e of events.filter(e => e.kid === kidId).sort(byTime)) { const out = applyEvent(kid, e); each?.(e, out, kid); }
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
    /** 足す。同じ番号はもう入っているので足さない。返り値は新しく入ったもの */
    add(events, sent = false) { const fresh = events.filter(e => !rows.has(e.id)).map(e => ({ id: e.id, sent, e })); fresh.forEach(r => rows.set(r.id, r)); if (fresh.length) write(fresh); return fresh.map(r => r.e); },
    unsent: () => [...rows.values()].filter(r => !r.sent).map(r => r.e).sort(byTime),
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

function makeSync({ log, transport, onChange = () => {} }) {
  let running = null, again = false, stopped = false; const st = { last: null, error: null, on: !!transport };
  const alive = () => { if (stopped) throw new Error('止めました'); };
  async function once(got) {
    for (let l; (l = slice(log.unsent())).length;) { await transport.push(l); alive(); await log.markSent(l.map(e => e.id)); }
    // 新しい版になって初めての時は、最初から読み直す。同じ番号は足されないので、重ならない
    if (await log.getMeta('format') !== FORMAT) { await log.setMeta('cursor', null); await log.setMeta('format', FORMAT); }
    let cursor = await log.getMeta('cursor') ?? null;
    for (;;) { const r = await transport.pull(cursor); alive(); got.push(...log.add(r.events.filter(validEvent), true)); await log.flush(); if (log.error) throw log.error; cursor = r.cursor; await log.setMeta('cursor', cursor); if (!r.more) break; }
  }
  return {
    status: () => ({ ...st, unsent: st.on ? log.unsent().length : 0 }),
    /** つなぐ先を変える時・記録を消す時に止める。後から届いた返事は捨てる */
    stop() { stopped = true; },
    run() {
      if (!transport || stopped) return Promise.resolve([]); if (running) { again = true; return running; }
      const got = []; // 途中で切れても、届いた分は使う
      return running = once(got).then(() => { st.last = new Date().toISOString(); st.error = null; }, e => { st.error = String(e?.message || e); }).then(() => { if (got.length && !stopped) onChange(got); return got; }).finally(() => { running = null; if (again) { again = false; this.run(); } });
    },
  };
}

return { BATCH, slice, makeSync };
})();
const mjs_ui_sound_js = (() => {
// 効果音（その場で合成）と、端末の読み上げ。
let ctx = null;
const soundState = { on: true };
function tone(freq, at, len, type = 'sine', vol = .12) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, ctx.currentTime + at); g.gain.linearRampToValueAtTime(vol, ctx.currentTime + at + .015); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + at + len);
  o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + len + .02);
}
function play(name) {
  if (!soundState.on) return;
  try {
    ctx ||= new (globalThis.AudioContext || globalThis.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume();
    if (name === 'ok') { tone(784, 0, .16, 'triangle'); tone(1175, .1, .3, 'triangle'); }
    else if (name === 'ng') { tone(330, 0, .18); tone(277, .13, .25); }
    else if (name === 'stroke') tone(988, 0, .07, 'triangle', .06);
    else if (name === 'done') [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .12, .35, 'triangle'));
  } catch { /* 音が出せない端末では鳴らさない */ }
}
const canSpeak = () => 'speechSynthesis' in globalThis && typeof SpeechSynthesisUtterance === 'function';
/** その言葉の声があるか。声の一覧がまだ来ていない時は null（わからない） */
function hasVoice(lang) { if (!canSpeak()) return false; const v = speechSynthesis.getVoices(); return v.length ? v.some(x => x.lang.replace('_', '-').toLowerCase().startsWith(lang.slice(0, 2).toLowerCase())) : null; }
const GOOD = /Samantha|Ava|Allison|Kyoko|O-?ren|Google US|Natural|Aria|Nanami/i;
function speak(text, lang = 'en-US', rate = .9) {
  if (!canSpeak()) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = rate;
  const vs = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
  const v = vs.find(v => GOOD.test(v.name) && v.lang.replace('_', '-') === lang) || vs.find(v => v.lang.replace('_', '-') === lang) || vs[0]; if (v) u.voice = v;
  speechSynthesis.speak(u); return true;
}
const hush = () => { if (canSpeak()) speechSynthesis.cancel(); };
if (canSpeak()) speechSynthesis.getVoices();

return { soundState, play, canSpeak, hasVoice, speak, hush };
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
const { openStore, browserLog } = mjs_core_store_js;
const { openLog, makeEvent, applyEvent, replay, kidIds, moments } = mjs_core_log_js;
const { makeSync } = mjs_core_sync_js;
const { makeContent } = mjs_core_content_js;
const { dayKey, gradeOf } = mjs_core_dates_js;
const { soundState, hush } = mjs_ui_sound_js;
const { makeTransport } = mjs_ui_transport_js;

const store = openStore();
const app = { kid: null, content: null, index: null, strokes: null, grade: 1, current: null };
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
function startSync() { book.sync?.stop(); let t = null; try { if (store.state.link) t = makeTransport(store.state.link); } catch (e) { console.warn(e.message); } book.sync = makeSync({ log: book.log, transport: t, onChange: arrived }); }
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
  const e = makeEvent(store.state.device, kid.id, type, fields, now), out = applyEvent(kid, e); book.log.add([e]); save(); soon(3000);
  for (const m of moments(e, out)) for (const f of hear) { try { f(m, e, out); } catch (x) { console.error(x); } }
  book.log.flush().then(() => { if (book.log.error) toast('記録を保存できませんでした。端末の空きを確認してください'); }); return { e, ...out };
}
function addKid({ name, entry, color }) { const id = 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), k = replay(id, []); store.state.kids.push(k); emit(k, 'kid', { name, entry, color }); return k; }
let pending = false;
/** 記録帳から、全員の今の状態を作り直す */
function rebuild() {
  const all = book.log.events(), old = store.state.kids, ids = [...new Set([...old.map(k => k.id), ...kidIds(all)])];
  store.state.kids = ids.map(id => { const was = old.find(k => k.id === id), k = replay(id, all); if (was && (was.cnt || 0) > k.cnt) return was; k.today = was?.today || null; return k; }).filter(k => !k.gone);
  if (app.kid) app.kid = store.state.kids.find(k => k.id === app.kid.id) || null; pending = false; save();
}
/** ほかの端末の記録が届いた時。学習の途中なら、終わってから当てはめる */
function arrived() {
  if (document.documentElement.dataset.view === 'play' || document.documentElement.dataset.view === 'write') { pending = true; return; }
  rebuild(); const v = document.documentElement.dataset.view, typing = [...document.querySelectorAll('input:not([type=radio]),textarea')].some(i => i.value && i.type !== 'password');
  if (v === 'parent' && !typing) { const y = scrollY; go(...last).then(() => scrollTo(0, y)); } else if (v === 'home' || v === 'who') go(app.kid || v === 'who' ? v : 'who'); else if (v === 'setup' && store.state.kids.length) go('who'); else if (v === 'parent') toast('新しい記録が届きました。画面を切りかえると出ます');
}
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
  soundState.on = kid.settings.sound !== false;
  return app;
}
async function loadStrokes() { return app.strokes ||= (await getData('strokes')).strokes; }

/* ---- 画面 ---- */
const views = {}; let leave = null, last = ['who', {}];
const view = (name, fn) => { views[name] = fn; };
async function go(name, args = {}) {
  leave?.(); leave = null; hush(); document.querySelectorAll('.sheet,.modal').forEach(e => e.remove());
  if (pending && !(name === 'play' && args.plan) && name !== 'write') rebuild(); // 新しいレッスンを始める前にも、届いた記録を当てはめる
  if (name === 'home' && !app.kid) name = 'who';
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

return { store, app, parentOnly, root, today, low, L, save, book, openBook, connect, hear, emit, addKid, wipe, backupText, restore, getData, loadKid, loadStrokes, view, go, $, acts, toast, modal };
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
const mjs_core_grade_js = (() => {
// 採点。画面から切りはなしてあるので試験しやすい。
const { parseNum, eq } = mjs_core_number_js;
const { kanjiOk } = mjs_core_strokes_js;

const TYPES = ['number', 'choice', 'multi', 'order', 'match', 'kana', 'kanji-write', 'listen', 'free'];
const asList = v => Array.isArray(v) ? v : [v];
const choiceText = c => typeof c === 'string' ? c : (c.text ?? '');
const kanaNorm = s => toHalfKeepBar(s).replace(/\s+/g, ' ').trim();
function toHalfKeepBar(s) { return String(s).replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, ' ').replace(/[’‘]/g, "'"); }
const sameKana = (a, b, strict) => { const x = kanaNorm(a), y = kanaNorm(b); return strict ? x === y : x.toLowerCase() === y.toLowerCase(); };

/**
 * response の形: number=文字の配列 / choice・listen=番号 / multi=番号の配列 / order=文字の配列
 *   match=左の順に、えらんだ右の番号 / kana=文字 / kanji-write=[{total,order,reverse,shape}] / free=文字
 * 返り値: ok（true/false/null は親が見る） note: 'reduce' は「値は合っているが約分がまだ」
 */
function gradeAnswer(q, r) {
  switch (q.type) {
    case 'number': {
      const want = asList(q.answer); let reduce = false;
      if (!Array.isArray(r) || r.length !== want.length) return { ok: false };
      for (let i = 0; i < want.length; i++) {
        const a = parseNum(r[i]), b = parseNum(want[i]);
        if (!eq(a, b)) return { ok: false };
        if (a.raw && !q.anyForm && (a.raw.d !== a.d && !(a.raw.d === 1) || (a.raw.w && a.raw.n >= a.raw.d))) reduce = true;
      }
      return reduce ? { ok: false, note: 'reduce' } : { ok: true };
    }
    case 'choice': case 'listen': return { ok: r === q.answer };
    case 'multi': { const a = [...r].sort().join(), b = [...q.answer].sort().join(); return { ok: a === b }; }
    case 'order': return { ok: [q.items, ...(q.accept || [])].some(o => o.length === r.length && o.every((t, i) => t === r[i])) };
    case 'match': return { ok: q.pairs.every((p, i) => r[i] != null && choiceText(q.pairs[r[i]][1]) === choiceText(p[1])) };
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

return { TYPES, asList, choiceText, gradeAnswer, answerText, maxTries };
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
function renderText(src) {
  return esc(src ?? '').replace(/\{([^{}]*)\}/g, (all, t) => {
    if (t === '_') return '<span class="blank" aria-label="空らん"></span>';
    if (t.startsWith('en:')) return `<button type="button" class="en" data-say="${t.slice(3)}" lang="en">${t.slice(3)}</button>`;
    const k = t.indexOf('|');
    if (k > 0) {
      const base = t.slice(0, k), yomi = t.slice(k + 1);
      return yomi === '?' ? `<span class="ask">${base}</span>` : `<ruby>${base}<rt>${yomi}</rt></ruby>`;
    }
    return /^(\d+と)?\d+\/\d+$/.test(t) ? numHtml(t) : all;
  }).replace(/\*\*(.+?)\*\*/gs, '<b>$1</b>').replace(/__(.+?)__/gs, '<u>$1</u>').replace(/\n/g, '<br>');
}
/** ふりがなをよみに置きかえた、読み上げ用の文 */
function speechText(src) {
  return String(src ?? '').replace(/\{([^{}]*)\}/g, (all, t) => {
    if (t === '_') return '、なになに、';
    if (t.startsWith('en:')) return t.slice(3);
    const k = t.indexOf('|'); if (k > 0) return t.slice(k + 1) === '?' ? t.slice(0, k) : t.slice(k + 1);
    const m = /^(?:(\d+)と)?(\d+)\/(\d+)$/.exec(t); return m ? `${m[1] ? m[1] + 'と' : ''}${m[3]}ぶんの${m[2]}` : t;
  }).replace(/\*\*|__/g, '').replace(/＋/g, 'たす').replace(/[−－]/g, 'ひく').replace(/×/g, 'かける').replace(/÷/g, 'わる').replace(/＝/g, 'は');
}
/** しるしを外した元の字（くらべる時・一覧に出す時） */
function plainText(src) {
  return String(src ?? '').replace(/\{([^{}]*)\}/g, (all, t) => {
    if (t === '_') return '（　）'; if (t.startsWith('en:')) return t.slice(3);
    const k = t.indexOf('|'); return k > 0 ? t.slice(0, k) : t;
  }).replace(/\*\*|__/g, '');
}

return { esc, fracHtml, numHtml, renderText, speechText, plainText };
})();
const mjs_ui_writer_js = (() => {
// 指で書いて、1画ずつ書き順を見るます。
const { resample, prepare, judgeStroke, driftOf, directionWord } = mjs_core_strokes_js;
const { L } = mjs_ui_app_js;
const { play } = mjs_ui_sound_js;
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
const { asList, choiceText } = mjs_core_grade_js;
const { renderText, numHtml, esc } = mjs_core_text_js;
const { L, low, app, $ } = mjs_ui_app_js;
const { ICON } = mjs_ui_art_js;
const { makeWriter } = mjs_ui_writer_js;

const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const mixed = (n, same) => { const base = Array.from({ length: n }, (_, i) => i); if (n < 2) return base; for (let k = 0; k < 20; k++) { const s = shuffle(base); if (!same(s)) return s; } return base.reverse(); };
const face = c => typeof c === 'string' ? `<span class="tx">${renderText(c)}</span>` : `${c.svg ? `<span class="pic">${c.svg}</span>` : ''}${c.text ? `<span class="tx">${renderText(c.text)}</span>` : ''}`;

function makeInput(q, el, ctx) { return (MAKERS[q.type])(q, el, ctx); }
const MAKERS = { number, choice, listen: choice, multi, order, match, kana, 'kanji-write': kanji, free };

/** 実物のキーボードでも打てるようにする */
function keyboard(ctx, fn) { const h = e => { if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector('.modal')) return; if (fn(e.key)) e.preventDefault(); }; document.addEventListener('keydown', h); ctx.cleanup(() => document.removeEventListener('keydown', h)); }

function number(q, el, ctx) {
  const n = asList(q.answer).length, unit = asList(q.unit ?? ''), vals = Array(n).fill(''); let at = 0, lock = false;
  const fr = asList(q.answer).some(a => /\//.test(a)) || q.keys === 'frac', dot = !low() || asList(q.answer).some(a => /\./.test(a));
  const keys = ['1', '2', '3', '⌫', '4', '5', '6', '0', '7', '8', '9', dot ? '.' : ''].concat(fr ? ['/', 'と'] : []);
  el.innerHTML = `<div class="ansrow">${vals.map((_, i) => `<button type="button" class="ansbox" data-b="${i}" aria-label="${L('こたえ', '答え')}${n > 1 ? i + 1 : ''}"></button><span class="unit">${renderText(unit[i] || '')}</span>`).join('')}</div>
    <div class="keys${fr ? ' fr' : ''}">${keys.map(k => k ? `<button type="button" data-k="${k}" aria-label="${k === '⌫' ? L('けす', '消す') : k === '/' ? '分数の線' : k}">${k === '⌫' ? ICON.del : k === '/' ? '<span class="frac"><span>□</span><span>□</span></span>' : k === 'と' ? '<small>帯分数</small>□と' : k}</button>` : '<span></span>').join('')}</div>`;
  const draw = () => { el.querySelectorAll('.ansbox').forEach((b, i) => { b.innerHTML = vals[i] ? numHtml(vals[i]) : ''; b.classList.toggle('on', !lock && i === at); }); ctx.change(); };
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
  keyboard(ctx, press); draw();
  const okNum = v => /\d$/.test(v);
  return { ready: () => vals.every(okNum), value: () => vals, show(ok) { lock = true; draw(); el.classList.add('locked', ok ? 'is-ok' : 'is-ng'); }, reset() { vals.fill(''); at = 0; draw(); },
    next() { const i = vals.findIndex(v => !okNum(v)); if (i >= 0 && okNum(vals[at])) { at = i; draw(); return true; } return false; } };
}
function choice(q, el, ctx, many = false) {
  let picked = [], lock = false; const out = new Set(), ids = q.choices.map((_, i) => i), ord = q.shuffle === false ? ids : shuffle(ids);
  const short = q.choices.every(c => c.svg || choiceText(c).replace(/\{([^|}]*)\|[^}]*\}/g, '$1').length <= 9);
  el.innerHTML = `<div class="choices${short ? ' two' : ''}" role="group">${ord.map((i, k) => `<button type="button" data-i="${i}" aria-pressed="false" class="choice"><span class="mark">${many ? '' : ['ア', 'イ', 'ウ', 'エ', 'オ', 'カ', 'キ', 'ク'][k]}</span>${face(q.choices[i])}</button>`).join('')}</div>`;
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
    $(el, '.slots').innerHTML = q.items.map((_, i) => put[i] != null ? `<button type="button" class="chip" data-p="${i}">${en ? '' : `<em>${i + 1}</em>`}${renderText(q.items[put[i]])}</button>` : `<span class="slot">${en ? '' : `<em>${i + 1}</em>`}</span>`).join('');
    $(el, '.chips').innerHTML = src.map(i => `<button type="button" class="chip" data-s="${i}"${put.includes(i) || lock ? ' disabled' : ''}>${renderText(q.items[i])}</button>`).join(''); ctx.change();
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
  const lines = () => { const r = box.getBoundingClientRect(); $(el, '.lines').innerHTML = link.map((j, i) => { if (j == null) return ''; const a = at('l', i).getBoundingClientRect(), b = at('r', j).getBoundingClientRect(); return `<path class="${lock ? (choiceText(q.pairs[j][1]) === choiceText(q.pairs[i][1]) ? 'ok' : 'ng') : ''}" d="M${a.right - r.left} ${a.top + a.height / 2 - r.top}L${b.left - r.left} ${b.top + b.height / 2 - r.top}"/>`; }).join(''); };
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
  return { auto: true, demo: () => { if (!res) { ctx.assisted(mode === 'write'); w.demo(); } }, ready: () => !!res, value: () => res, show() {}, reset() {} };
}
function free(q, el, ctx) {
  el.innerHTML = `<textarea rows="5" maxlength="600" aria-label="${L('こたえ', '答え')}" placeholder="${L('ここに かいてね', 'ここに書こう')}"></textarea><p class="small cnt"></p>`; const t = $(el, 'textarea');
  t.oninput = () => { $(el, '.cnt').textContent = `${t.value.trim().length}${L('もじ', '字')}`; ctx.change(); };
  return { ready: () => t.value.trim().length >= (q.min || 2), value: () => t.value.trim(), reset() {}, show() { t.readOnly = true; } };
}

return { makeInput };
})();
const mjs_ui_rank_js = (() => {
// ランクの画面：しるしの絵、ホームの札、レッスンの終わりの知らせ、ランクの画面。決まりは core/rank.js
const { app, view, go, hear, L, low, acts, today } = mjs_ui_app_js;
const { ICON, top, pic } = mjs_ui_art_js;
const { SUBJECTS, subjectsFor } = mjs_core_content_js;
const { TIERS, TIER_NAME, rankInfo, peekRank } = mjs_core_rank_js;

const COL = [['#c98447', '#8a5226'], ['#b9c4d0', '#6d7c8d'], ['#ffcf3f', '#b27a00'], ['#8fd8cf', '#2f8a80'], ['#8cc8ff', '#2b6fc2'], ['#c79bf2', '#7340b5'], ['#ff9d8a', '#c0342b']];
/** ランクのしるし。t が null なら、まだはかり中 */
function emblem(t, cls = '') {
  return `<span class="emb ${cls}${t == null ? ' yet' : ` t${t}`}" role="img" aria-label="${t == null ? L('はかりちゅう', 'はかり中') : TIER_NAME[t]}">${pic(`rank-${t == null ? 0 : t + 1}`)}</span>`;
}
const subName = s => s === 'all' ? L('ぜんたい', '総合') : L(SUBJECTS[s].g, SUBJECTS[s].n);
/** 次までの近さを言葉で */
const near = at => at >= .75 ? L('あと すこし！', 'あと少し！') : at >= .4 ? L('はんぶん くらい', '半分くらい') : L('これから', 'これから');
const bar = i => `<span class="track rk" role="img" aria-label="${near(i.at)}"><i style="width:${Math.max(4, i.at * 100)}%;background:${COL[Math.min(6, i.tier + 1)][1]}"></i></span>`;
const goalText = i => i.tier === 6 ? L('いちばん うえの ランク！', '一番上のランク！') : `${TIER_NAME[i.tier + 1]}${L('まで', 'まで')} ${near(i.at)}`;
const wait = i => i.s === 'all' ? L(`あと ${i.measuring}きょうかで わかるよ`, `あと${i.measuring}教科で決まる`) : L(`あと ${i.measuring}もんで わかるよ`, `あと${i.measuring}問で決まる`);
const upText = x => x.first ? L(`${subName(x.s)}は ${TIER_NAME[x.to]}から スタート！`, `${subName(x.s)}は${TIER_NAME[x.to]}からスタート！`) : L(`${subName(x.s)}が ${TIER_NAME[x.to]}に あがった！`, `${subName(x.s)}が${TIER_NAME[x.to]}に上がった！`);
const downText = x => L(`${subName(x.s)}は いま ${TIER_NAME[x.to]}。だいじょうぶ、とりもどそう！`, `${subName(x.s)}は今${TIER_NAME[x.to]}。だいじょうぶ、取りもどそう！`);

/** この学習で動いたランク。合図（hear）で集める */
const rankNews = { list: [], clear() { rankNews.list = []; } };
hear.add((name, e, out) => { if (out.rank && name === (out.rank.some(r => r.from != null && r.to > r.from) ? 'rank-up' : out.rank.some(r => r.to < r.from) ? 'rank-down' : 'rank-first')) rankNews.list = out.rank; });
/** レッスンの終わりの知らせ。上がった時は短くお祝い、下がった時はやさしく */
const rankNewsHtml = () => rankNews.list.map(x => { const up = x.first || x.to > x.from; return `<div class="rknews ${up ? 'up' : 'down'}">${emblem(x.to, up ? 'pop' : '')}<p>${up ? upText(x) : downText(x)}</p></div>`; }).join('');

/** ホームの札 */
function rankCard(kid) {
  const T = today(), all = rankInfo(kid, 'all', T), subs = subjectsFor(app.grade).map(s => rankInfo(kid, s, T)), moved = peekRank(kid).log.findLast(x => x.day === T && x.from != null), down = subs.find(i => i.down);
  const next = subs.filter(i => i.tier == null).sort((a, b) => a.measuring - b.measuring)[0], text = moved ? moved.to > moved.from ? upText(moved) : downText(moved) : down ? L(`${subName(down.s)}を とりもどそう！`, `${subName(down.s)}を取りもどそう！`) : all.tier != null ? goalText(all) : next ? `${subName(next.s)}${L('は ', 'は')}${wait(next)}` : L('もう すこしで わかるよ', 'もう少しで決まる');
  return `<button class="card heroes rkcard" data-act="rank">${emblem(all.tier)}<span><b>${L('ランク', 'ランク')}${all.tier != null ? `　${TIER_NAME[all.tier]}` : `　${all.again ? L('はかりなおし', 'はかり直し中') : L('はかりちゅう', 'はかり中')}`}</b><small>${text}</small></span></button>`;
}
view('rank', el => {
  const kid = app.kid, T = today(), g = app.grade, R = peekRank(kid), all = rankInfo(kid, 'all', T), subs = subjectsFor(g).map(s => rankInfo(kid, s, T)), badges = [...R.badges].reverse().slice(0, 40);
  const row = i => `<li>${emblem(i.tier)}<div><b>${subName(i.s)}　<span>${i.tier == null ? L('はかりちゅう', 'はかり中') : TIER_NAME[i.tier]}</span></b>${i.tier == null ? `<small>${i.again ? L('あたらしい がくねんで はかりなおし。', '新しい学年ではかり直し。') : ''}${wait(i)}</small>` : `${bar(i)}<small>${i.down ? L('すこし さがったよ。とりもどそう！　', '少し下がった。取りもどそう！　') : ''}${goalText(i)}</small>`}</div></li>`;
  el.innerHTML = `${top('ランク')}<div class="page narrow rkpage"><section class="card rktop">${emblem(all.tier)}<div><p class="kicker">${subName('all')}</p><h2>${all.tier == null ? all.again ? L('はかりなおし', 'はかり直し中') : L('はかりちゅう', 'はかり中') : TIER_NAME[all.tier]}</h2>${all.tier == null ? `<p>${wait(all)}</p>` : `${bar(all)}<p>${goalText(all)}</p>`}</div></section>
    <ul class="rkl">${subs.map(row).join('')}</ul><ol class="rksteps" aria-label="${L('ランクの じゅんばん', 'ランクの順番')}">${TIERS.map((_, t) => `<li class="${t === all.tier ? 'now' : ''}">${emblem(t)}<small>${TIER_NAME[t]}</small></li>`).join('')}</ol>
    <p>${L('じぶんの ちからで できると あがるよ。むずかしい もんだいほど おおきく あがるよ。まちがいなおしでは さがらないよ。', '自分の力だけで正解すると上がる。難しい問題ほど大きく上がる。まちがい直しでは下がらない。')}</p><p class="small">${L('ゴールドが がくねんの めやすだよ。', 'ゴールドが「学年のめやす」。ふつうの問題が6割できるくらい。')}</p>
    <h2>${L('あつめた しるし', '集めたしるし')}</h2>${badges.length ? `<ul class="rkb">${badges.map(b => `<li>${emblem(b.t)}<b>${TIER_NAME[b.t]}</b><small>${subName(b.s)}</small><small>${b.g}${L('ねん ', '年 ')}${+b.day.slice(5, 7)}/${+b.day.slice(8)}</small></li>`).join('')}</ul>` : `<p class="small">${L('ランクが あがると ここに しるしが つくよ。', 'ランクが上がると、ここにしるしが残る。')}</p>`}</div>`;
  acts(el, { back: () => go('home') });
});

/* ---- 親の画面 ---- */
/** これまでの点の動き。点線はゴールドの線（学年のめやす） */
function spark(list, color) {
  if (list.length < 2) return '<span class="small">動きは、2日分たまると出ます。</span>'; const y = v => 58 - v / 700 * 56, x = i => 2 + i / (list.length - 1) * 196;
  return `<svg class="spark" viewBox="0 0 200 60" preserveAspectRatio="none" role="img" aria-label="点の動き"><path d="M0 ${y(200)}H200" stroke="#b27a00" stroke-width="1" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/><path d="${list.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')}" fill="none" stroke="${color}" stroke-width="2.500" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

return { emblem, subName, near, rankNews, rankNewsHtml, rankCard, spark };
})();
const mjs_ui_gold_js = (() => {
// かしコインゴールドの画面：ホームの札、レッスンの終わりの知らせ、子のゴールドの画面と申し込み、親の承認と年間の金額。決まりは core/gold.js
const { book, app, store, emit, view, go, L, acts, today, modal, toast, $ } = mjs_ui_app_js;
const { ICON, top, pic } = mjs_ui_art_js;
const { esc } = mjs_core_text_js;
const { PARENTS } = mjs_core_log_js;
const { goldInfo, goldSigns, goldBase, goldAsks, goldPin, stepYen, monthCap, yearFor, GOLD_DAYS, FIX, YEAR_MAX, goldBar } = mjs_core_gold_js;
const { goalState } = mjs_core_path_js;

/** ふつうのかしコイン（丸くて黄色）と見まちがえない、紺色の六角形 */
/** 金塊か金のコイン */
const goldPic = bar => pic(bar ? 'ingot' : 'gold-coins', 'gd');
const N = n => n.toLocaleString('ja-JP'), yen = n => `${N(n)}${L('えん', '円')}`, NAME = 'かしコインゴールド', sm = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const bar = (n, max) => `<span class="track gdt"><i style="width:${max ? Math.min(100, n / max * 100) : 0}%"></i></span>`;

/** レッスンの終わりに end へ付ける控え */
function pinFor(kid, res, sec) {
  const now = new Date(), dev = store.state.device, lastAt = book.log.events(kid.id).filter(e => e.dev === dev).at(-1)?.at; return goldPin(kid, app.content, today(), { res, sec, now, lastAt });
}
/** ホームの札。親が金額を入れるまでは出さない */
function goldCard(kid) {
  const i = goldInfo(kid, today()); if (!i.on) return '';
  return `<button class="card heroes gdcard" data-act="gold">${goldPic(goldBar(i.now.sum))}<span><b>${NAME}</b><small>${L(`こんげつ ${yen(i.now.sum)}`, `今月 ${yen(i.now.sum)}`)}${i.asks.some(a => a.st === 'wait') ? L('　へんじまち', '　返事待ち') : ''}</small></span></button>`;
}
const WHY = { day: () => L('もくひょう たっせい', '目標達成'), map: () => L('マップが すすんだ', 'マップが進んだ'), test: () => L('テスト・なおし', 'テスト・直し') };
const goldNews = (kid, { gold, fast }) => gold ? `<div class="rknews gdnews">${goldPic(goldBar(gold.add))}<p>＋${yen(gold.add)}<small>${NAME}${gold.why.length ? `　${gold.why.map(w => WHY[w]()).join('・')}` : ''}${gold.sum >= gold.cap ? L('　こんげつは まんたん！', '　今月は満額！') : ''}</small></p></div>`
  : fast && goldInfo(kid, today()).on ? `<p class="small">${L('つぎは もんだいを よんでから こたえよう。ゆっくりで いいよ。', '次は問題をよく読んでから答えよう。急いで押しただけの回は、ゴールドに数えないよ。')}</p>` : '';

const ST = { wait: () => L('おうちの ひとに きいて いるよ', 'おうちの人の返事待ち'), ok: () => L('いいよ！ もうすぐ キッズバンクに はいるよ', '承認されたよ。もうすぐキッズバンクに入るよ'), paid: () => L('キッズバンクに はいったよ', 'キッズバンクに入金ずみ'), no: () => L('こんかいは みおくり。ゴールドは もどったよ', '今回は見送り。その分は元に戻ったよ') };
view('gold', el => {
  const kid = app.kid, T = today(), i = goldInfo(kid, T); if (!i.on) { queueMicrotask(() => go('home')); return; }
  const live = i.now.b ? {} : goldBase(kid, app.content, T), x = { ...i.now, ...live }, full = x.cap > 0 && x.sum >= x.cap, s = stepYen(x), g = goalState(kid, T, app.grade), hit = !!kid.gold?.m[T.slice(0, 7)]?.d[T]?.hit, nextQ = x.q < 4 ? Math.ceil(x.b * (x.q + 1) / 4) - x.n : 0, waiting = i.asks.some(a => a.st === 'wait');
  const row = (icon, name, n, max, text) => `<li><span class="gi">${icon}</span><div><b>${name}<small>${n} / ${max}</small></b>${bar(n, max)}<small>${text}</small></div></li>`, plus = v => `<em>＋${yen(v)}</em>`, okText = L('まんてん！', '達成！');
  const picks = [...new Set([100, 500, 1000].filter(v => v < i.left)), i.left].filter(v => v > 0);
  el.innerHTML = `${top(NAME)}<div class="page narrow gdpage"><section class="card gdtop">${goldPic(goldBar(x.sum))}<div><p class="kicker">${L(`${+T.slice(5, 7)}がつに たまった ぶん`, `${+T.slice(5, 7)}月にたまった分`)}</p><h2>${yen(x.sum)}</h2>${x.cap ? `${bar(x.sum, x.cap)}<p class="small">${full ? L('こんげつは まんたん！ つづきは らいげつ。', '今月は満額！ 続きは来月。') : L(`こんげつは ${yen(x.cap)}まで たまるよ。`, `今月は${yen(x.cap)}までたまる。`)}</p>` : ''}</div></section>
    ${x.cap && !full ? `<h2>${L('なにを すると ふえる？', '何をすると増える？')}</h2><ul class="gdl">
      ${row(ICON.flag, L('もくひょうを やった ひ', '目標をやった日'), x.days, GOLD_DAYS, x.days >= GOLD_DAYS ? okText : hit ? L(`きょうは できた！ あしたも できるよ ${plus(s.day)}`, `今日は達成！ 明日もできる ${plus(s.day)}`) : g.left ? L(`きょうは あと ${g.left}かい ${plus(s.day)}`, `今日はあと${g.left}回 ${plus(s.day)}`) : L(`レッスンを もう1かい ${plus(s.day)}`, `レッスンをもう1回 ${plus(s.day)}`))}
      ${row(ICON.map, L('こんげつの レッスン', '今月のレッスン'), Math.min(x.n, x.b), x.b, x.q >= 4 ? okText : L(`あと ${nextQ}かい ${plus(s.map)}`, `あと${nextQ}回 ${plus(s.map)}`))}
      ${x.t ? row(ICON.crown, L('まとめテスト', 'まとめテスト'), x.tests, x.t, x.tests >= x.t ? okText : L(`ごうかくか、まちがいなおし あと ${FIX - x.fix % FIX}もん ${plus(s.test)}`, `合格か、まちがい直しあと${FIX - x.fix % FIX}問 ${plus(s.test)}`)) : ''}</ul>` : ''}
    <section class="card gdask"><h2>${L('こうかんする', '交換する')}</h2><p>${L('いま こうかんできる ぶん', '今、交換できる分')} <b class="big">${yen(i.left)}</b></p>${waiting ? `<p>${ST.wait()}。</p>` : picks.length ? `<p class="small">${L('いくら こうかんしたい？', 'いくら交換したい？ 1枚は1円だよ。')}</p><div class="btns">${picks.map(v => `<button class="btn ${v === i.left ? 'main' : ''}" data-act="ask" data-v="${v}">${v === i.left ? L('ぜんぶ ', '全部 ') : ''}${yen(v)}</button>`).join('')}</div>` : `<p class="small">${L('たまったら ここから こうかんできるよ。', 'たまったら、ここから申し込めるよ。')}</p>`}</section>
    ${i.asks.length ? `<h2>${L('こうかんの きろく', '交換の記録')}</h2><ul class="gdh">${[...i.asks].reverse().slice(0, 20).map(a => `<li class="${a.st}"><span>${sm(a.day)}</span><div><b>${yen(a.yen)}</b><small>${ST[a.st]()}</small>${[...a.ok, ...(a.st === 'no' ? a.no : [])].filter(d => d.text).map(d => `<small>${PARENTS[d.who]}「${esc(d.text)}」</small>`).join('')}</div></li>`).join('')}</ul>` : ''}
    <p class="small">${L('ヒーローを そだてる まるい かしコインとは べつだよ。', 'ヒーローを育てる丸いかしコインとは別のもの。ランクが上がっても、ゴールドは変わらないよ。')}</p></div>`;
  let busy = false;
  acts(el, { back: () => go('home'), ask: async b => { const v = +b.dataset.v; if (busy) return; busy = true; const yes = await modal(`${goldPic(goldBar(v))}<h2>${L(`${yen(v)} こうかんする？`, `${yen(v)}を交換する？`)}</h2><p>${L('おうちの ひとに おねがいするよ。', 'おうちの人に申し込むよ。')}</p>`, [{ t: L('やめる', 'やめる'), v: false }, { t: L('おねがいする', '申し込む'), v: true, cls: 'main' }]); busy = false; if (!yes) return; const now = goldInfo(app.kid, today()); if (v > now.left || now.asks.some(a => a.st === 'wait')) return go('gold'); emit(app.kid, 'gold', { act: 'ask', yen: v }); go('gold'); } });
});

/* ---- 親の画面 ---- */
const Y = n => `${N(n)}円`, who = l => l.map(d => PARENTS[d.who]).join('・');
const freshKid = id => store.state.kids.find(k => k.id === id);
/** 押す前に、もう1人の親の返事が届いていないかを見る。通信がおそい時は待ちすぎない */
const latest = () => Promise.race([book.sync.run(), new Promise(r => setTimeout(r, 8000))]);
const waitCount = kid => goldAsks(kid).filter(a => a.st === 'wait').length;
function signs(kid, T, asks) {
  const since = asks.filter(a => a.st === 'ok' || a.st === 'paid').at(-1)?.day || '', s = goldSigns(kid, T, since), l = [];
  if (s.ahead.length) l.push(`今日より先の日付の学習があります（${s.ahead.slice(0, 5).map(sm).join('、')}）。その分は、まだ金額に入れていません。`);
  if (s.back.length) l.push(`端末の時計が前にもどされた後の学習があります（${s.back.slice(0, 5).map(sm).join('、')}）。`);
  if (s.fast) l.push(`読まずに押しただけに見えるレッスンが${s.fast}回あります。金額には入れていません。`);
  if (s.many.length) l.push(`1日に10回以上のレッスンをした日があります（${s.many.slice(-5).map(sm).join('、')}）。`);
  return `<div class="gdsign${l.length ? ' some' : ''}"><b>${since ? `${sm(since)}から後の` : ''}気になる所</b>${l.length ? `<ul>${l.map(t => `<li>${t}</li>`).join('')}</ul><p class="small">「記録」で、その日の問題と答えを見られます。</p>` : '<p class="small">見つかっていません。</p>'}</div>`;
}
function goldPane(kid) {
  const T = today(), i = goldInfo(kid, T), x = i.now, wait = i.asks.filter(a => a.st === 'wait'), due = i.asks.filter(a => a.st === 'ok'), done = [...i.asks].reverse(), ym = T.slice(0, 7), next = +T.slice(5, 7) % 12 + 1, nextYm = next === 1 ? `${+T.slice(0, 4) + 1}-01` : `${T.slice(0, 4)}-${String(next).padStart(2, '0')}`, nextCap = monthCap(yearFor(kid, nextYm), nextYm), room = i.earned - i.given;
  const t = d => { const a = new Date(d.at); return `${a.getMonth() + 1}/${a.getDate()} ${a.getHours()}:${String(a.getMinutes()).padStart(2, '0')}`; };
  const part = (n, a, b, note) => `<li><span>${n}<br><small>${note}</small></span><b>${a} / ${b}</b></li>`;
  return `<div class="cols">${i.over ? `<p class="card warn">承認した金額が、たまった分より ${Y(i.over)} 多くなっています。この後たまる分から引きます。</p>` : ''}
    <div class="card"><h2>交換の申し込み（${wait.length}）</h2>${wait.map(a => `<div class="gdreq" data-ref="${esc(a.id)}"><p><b class="big">${Y(a.yen)}</b>　<small>${t(a)} に申し込み</small></p>${signs(kid, T, i.asks)}<label>ひとこと（なくてもよい）<input class="gm" maxlength="60" autocomplete="off"></label><div class="btns"><button class="btn main" data-act="gok" ${a.yen > room ? 'disabled' : ''}>承認する</button><button class="btn" data-act="gno">見送る</button></div>${a.yen > room ? '<p class="small">たまった分より多いので、承認できません。</p>' : ''}</div>`).join('') || '<p class="small">今はありません。子どもが「交換する」を押すと、ここに出ます。</p>'}<p class="small">おとうちゃんとおかあちゃんの、どちらか1人が押せば決まります。2人が同時に押しても1回分です（承認と見送りが重なった時は、承認になります）。</p></div>
    ${due.length ? `<div class="card gddue"><h2>入金がまだ（${due.length}）</h2>${due.map(a => `<div class="gdreq" data-ref="${esc(a.id)}"><p><b class="big">${Y(a.yen)}</b>　<small>${who(a.ok)}が承認</small></p><p>キッズバンクを開いて、${PARENTS[a.ok[0].who]}が ${Y(a.yen)} を入金してください。このアプリからは入金されません。入金したら、下を押します。</p><div class="btns"><button class="btn main" data-act="gpaid">キッズバンクに入金した</button></div></div>`).join('')}</div>` : ''}
    <div class="card"><h2>${+T.slice(5, 7)}月のゴールド</h2><p><b class="big">${Y(x.sum)}</b> / 上限 ${Y(x.cap)}</p>${bar(x.sum, x.cap)}${x.b ? `<ul class="plain">${part('目標をやった日', x.days, GOLD_DAYS, '合わせて上限の40%')}${part('今月のレッスン', Math.min(x.n, x.b), x.b, `4分の1ごと。合わせて${x.t ? 40 : 60}%`)}${x.t ? part('まとめテスト', x.tests, x.t, `合格か、まちがい直し${FIX}問で1つ分。合わせて20%`) : ''}</ul>` : '<p class="small">今月は、まだ数えるレッスンがありません。</p>'}<ul class="plain"><li><span>これまでにたまった分</span><b>${Y(i.earned)}</b></li><li><span>承認した分</span><b>${Y(i.given)}</b></li><li><span>まだ交換していない分</span><b>${Y(Math.max(0, room))}</b></li></ul>${i.months.length > 1 ? `<details><summary>月ごと</summary><ul class="plain">${[...i.months].reverse().map(m => `<li><span>${m.ym.replace('-', '年').replace(/年0?/, '年')}月</span><b>${Y(m.sum)} / ${Y(m.cap)}</b></li>`).join('')}</ul></details>` : ''}</div>
    <div class="card"><h2>年間の金額</h2><p>今の設定：<b>${i.year ? `1年 ${Y(i.year)}` : 'まだ決めていません（ゴールドは出ません）'}</b></p>${i.year || x.cap ? `<p class="small">今月の上限 ${Y(x.cap)}・来月の上限 ${Y(nextCap)}</p>` : ''}<label>1年分の金額（円）<input class="gy" inputmode="numeric" maxlength="9" autocomplete="off" placeholder="金額"></label><p class="small gyp">12で割った額が、1か月の上限になります。毎日ちゃんとやると、上限に届く配り方です。</p><div class="btns"><button class="btn main" data-act="gyear">この金額にする</button></div><p class="small">初めて入れた時は今月から、変えた時は次の月から使います。0にすると、次の月から止まります。割り切れない分は3月に足します。</p></div>
    <div class="card"><h2>交換の記録</h2>${done.length ? `<ul class="plain gdlog">${done.slice(0, 60).map(a => `<li><div><b>${Y(a.yen)}</b>　${{ wait: '返事待ち', ok: '承認・入金はまだ', paid: '入金ずみ', no: '見送り' }[a.st]}<br><small>${[`${t(a)} 申し込み`, ...a.ok.map(d => `${t(d)} ${PARENTS[d.who]}が承認`), ...a.no.map(d => `${t(d)} ${PARENTS[d.who]}が見送り`), ...a.paid.map(d => `${t(d)} ${PARENTS[d.who]}が入金の印`)].join('<br>')}${[...a.ok, ...a.no].filter(d => d.text).map(d => `<br>${PARENTS[d.who]}「${esc(d.text)}」`).join('')}</small>${a.paid.length > 1 ? '<p class="warn">2人とも入金の印を付けています。キッズバンクで、二重に入金していないか見てください。</p>' : ''}</div></li>`).join('')}</ul>` : '<p class="small">まだありません。</p>'}</div>
    <div class="card"><h2>ゴールドの決まり</h2><ul class="gdrule"><li>1枚＝1円。円に替わるのは、親が承認して、キッズバンクに自分で入金した時だけです。</li><li>届かなかった分は、次の月に持ちこしません。ランクが上がっても増えません。</li><li>同じ問題のくり返し、自由な練習、同じ日のテストの受け直しでは増えません。</li><li>端末の時計を変えることは、アプリでは止められません。月の上限はこえず、気づいた分は承認の画面に出します。だれが解いたかも分かりません。気になる時は「記録」を見てください。</li></ul></div></div>`;
}
/** 親の画面のボタン。again は画面の描き直し */
function goldActs(kid, pane, again) {
  let busy = false; const once = f => async b => { if (busy) return; busy = true; try { await f(b); } finally { busy = false; } }, V = () => store.state.viewer;
  const decide = (act, from, ask, ok, late) => once(async b => {
    const box = b.closest('[data-ref]'), ref = box.dataset.ref, text = $(box, '.gm')?.value.trim() || undefined, a = goldAsks(kid).find(a => a.id === ref); b.disabled = true;
    const now = async () => { await latest(); const k = freshKid(kid.id), x = k && goldAsks(k).find(a => a.id === ref); return x?.st === from ? k : null; }; // ほかの親の返事が先に届いたら、何もしない
    if (!await now()) { toast(late); return again(); } if (!await modal(ask(a), [{ t: 'やめる', v: false }, { t: ok, v: true, cls: 'main' }])) return again();
    const k = await now(); if (!k) { toast(late); return again(); } const i = goldInfo(k, today()); if (act === 'ok' && a.yen > i.earned - i.given) { toast('たまった分より多いので、承認できません'); return again(); }
    emit(k, 'gold', { act, ref, who: V(), text }); book.sync.run(); await again(); toast({ ok: '承認しました。次は、キッズバンクで入金してください', no: '見送りにしました', paid: '入金の印を付けました' }[act]);
  });
  return {
    gok: decide('ok', 'wait', a => `<h2>${Y(a.yen)} を承認しますか？</h2><p>承認した後に、キッズバンクで自分で入金します。取り消しはできません。</p>`, '承認する', 'もう返事がすんでいます'),
    gno: decide('no', 'wait', a => `<h2>${Y(a.yen)} を見送りますか？</h2><p>ゴールドは子どもに戻り、また申し込めます。</p>`, '見送る', 'もう返事がすんでいます'),
    gpaid: decide('paid', 'ok', a => `<h2>${Y(a.yen)} を入金しましたか？</h2><p>キッズバンクで入金がすんでから押してください。取り消しはできません。</p>`, '入金した', 'もう入金の印が付いています'),
    gyear: once(async () => {
      const t = $(pane, '.gy').value.normalize('NFKC').replace(/[,\s円]/g, ''), v = /^\d+$/.test(t) ? Number(t) : NaN; if (!(v >= 0 && v <= YEAR_MAX)) return toast(`0〜${N(YEAR_MAX)}の数字で入れてください`);
      const ym = today().slice(0, 7), first = !(kid.gold?.set || []).some(s => s.d.slice(0, 7) < ym);
      if (!await modal(`<h2>1年 ${Y(v)} にしますか？</h2><p>1か月の上限は ${Y(Math.floor(v / 12))} です（3月は ${Y(monthCap(v, '2027-03'))}）。${first ? '今月から使います。子どもの画面に出た後に金額をへらしても、今月の分はへりません。' : '次の月から変わります。'}</p>`, [{ t: 'やめる', v: false }, { t: 'この金額にする', v: true, cls: 'main' }])) return;
      emit(freshKid(kid.id) || kid, 'set', { k: 'gold', v, who: V() }); await again(); toast('金額を決めました');
    }),
  };
}

return { goldPic, pinFor, goldCard, goldNews, waitCount, goldPane, goldActs };
})();
const mjs_ui_treasure_js = (() => {
// お宝：敵をたおした後に宝箱を見つけ、開けると、その回にもらった分が出てくる。
//   中身はくじではない。かしコインゴールド（金塊）は core/gold.js で決まった分だけ、コインはレッスンでもらった分だけ。どちらも無い回は、箱も出ない
const { L, $ } = mjs_ui_app_js;
const { coin, pic } = mjs_ui_art_js;
const { goldNews } = mjs_ui_gold_js;
const { goldBar } = mjs_core_gold_js;
const { play } = mjs_ui_sound_js;

function treasure(kid, r, coins) {
  if (!r.gold && !coins) return goldNews(kid, r);
  const bar = r.gold && goldBar(r.gold.add); // 100円以上は金塊、少ない時は金のコイン
  return `<section class="tre${r.gold ? ' rich' : ''}" data-tre>
    <button class="trebox" data-open aria-label="${L('たからばこを あける', '宝箱を開ける')}"><span class="ray"></span>${pic('chest', 'shut')}${pic('chest-open', 'wide')}<span class="flash"></span>${pic(!r.gold ? 'coin' : bar ? 'ingot' : 'gold-coins', bar ? 'prize bars' : 'prize')}<span class="cs">${Array.from({ length: Math.min(5, coins) }, (_, i) => `<i style="--i:${i}">${coin}</i>`).join('')}</span></button>
    <p class="trehint" aria-live="polite">${L('おたからを みつけた！ おして あけよう', 'お宝を見つけた！ 押して開けよう')}</p>
    <div class="treout">${r.gold ? `<p class="kicker">${bar ? L('きんかいを みつけた！', '金塊を見つけた！') : L('きんの コインを みつけた！', '金のコインを見つけた！')}</p>` : ''}${r.gold ? goldNews(kid, r) : ''}${coins ? `<p class="trec">${coin} ${L('かしコイン', 'かしコイン')} ＋${coins}</p>` : ''}</div>${r.gold ? '' : goldNews(kid, r)}</section>`;
}
/** 流れ（約2.4秒。style.css の「お宝」と時間を合わせる）：ゆれて光る → 開く → まぶしく光って宝箱が消える → コインか金塊だけが残る。
 * 押すと開く。押さなくても、少し待つと自分で開く（見落とさないように） */
function treasureActs(stage, onOpen) {
  const t = $(stage, '[data-tre]'); if (!t) return;
  const quick = matchMedia('(prefers-reduced-motion:reduce)').matches, later = (f, ms) => setTimeout(() => t.isConnected && f(), quick ? 0 : ms);
  const open = () => { if (!t.isConnected || t.classList.contains('open')) return; t.classList.add('open'); $(t, '.trehint').textContent = ''; $(t, '[data-open]').disabled = true; play('stroke'); later(() => play('ok'), 700); later(() => { play('done'); onOpen(); }, 1600); };
  $(t, '[data-open]').onclick = open; setTimeout(open, quick ? 0 : 6000);
}

return { treasure, treasureActs };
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
const mjs_ui_battle_js = (() => {
// たたかいの絵と、おまけシーン、ヒーローの画面。決まりは core/hero.js、名前とお話は core/story.js。
//   人物の絵は app/art/*.webp（画像生成 AI の Higgsfield で作ったものを tools/art-cut.py で切りぬいた）。敵のロボット・背景は手元の FLUX.2 klein で作り、tools/art-icon.py でぬいた。光・わざは、ここの SVG
const { app, emit, view, go, hear, L, low, $, acts, modal, today } = mjs_ui_app_js;
const { ICON, coin, top, src, pic } = mjs_ui_art_js;
const { speak, canSpeak, soundState, play } = mjs_ui_sound_js;
const { renderText, speechText } = mjs_core_text_js;
const { heroInfo, heroFor, teamFor, teamReady, peekHero, nextPart, raceTarget, foeFor, PART_COST, STAGE_LV, HELPER, HERO_OF } = mjs_core_hero_js;
const { CAST, FOE_NAME, sceneFor } = mjs_core_story_js;
const { subjectsFor } = mjs_core_content_js;
const { nextLesson, raceStep } = mjs_core_path_js;
const { TIER_NAME, rankGoal } = mjs_core_rank_js;
const { SUBJECTS } = mjs_core_content_js;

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
/** 進化の段ごとの絵。1段目は id のまま、2・3段目は id-2・id-3 */
const art = (id, stage = 1) => stage > 1 && CAST[id].stages ? `${id}-${stage}` : id;
/** 絵の中の顔の場所と大きさ（絵の幅・高さを1とした、中心の横・たて・頭の高さ）。小さな丸に顔を出す時に使う */
const FACE = {
  gianote: [[.5, .085, .18], [.49, .15, .19], [.5, .215, .17]], fuderia: [[.52, .19, .23], [.51, .16, .3], [.53, .215, .21]], pitariku: [[.16, .15, .3], [.17, .14, .28], [.49, .15, .28]],
  chizuma: [[.41, .1, .21], [.55, .1, .19], [.46, .16, .19]], hello: [[.37, .2, .38], [.36, .21, .4], [.46, .2, .27]], kokemaru: [[.44, .11, .26], [.44, .11, .26], [.5, .3, .21]],
};
const facePic = (id, stage = 1) => { const [x, y, h] = FACE[id][stage - 1]; return `<i class="face" style="--c:${CAST[id].c};--fh:${h};--fx:${-x * 100}%;--fy:${-y * 100}%">${img(art(id, stage))}</i>`; };
/** 左を向いている絵は、敵の方（右）へ向ける。文字盤のある絵は、うらがえさない */
const LEFT = new Set(['pitariku', 'pitariku-2', 'chizuma']);
/** 人物。進化は絵を切りかえ、強化は光と前の飾りで見せる */
function heroFig(id, { stage = 1, part = 0, flip = false } = {}) {
  const r = MOTIF[id], back = r && (part || stage > 2) ? `<svg class="aura" viewBox="-100 -100 200 200" aria-hidden="true"><circle r="66" class="disc soft"/></svg>` : '';
  const front = r && part ? `<svg class="deco" viewBox="0 0 100 100" aria-hidden="true">${(stage > 1 ? [[94, 8], [5, 93], [95, 93]] : [[84, 26], [16, 70], [88, 78]]).slice(0, part).map(([x, y], i) => `<g transform="translate(${x} ${y}) scale(${.75 + i * .12})" class="tw" color="#f0b000">${r}</g>`).join('')}</svg>` : '';
  return `<span class="hf st${stage} pt${part}${flip && LEFT.has(art(id, stage)) ? ' flip' : ''}" style="--hc:${CAST[id].c}">${back}${img(art(id, stage))}${front}</span>`;
}
/** 進化した時：前のすがたから、新しいすがたへ（1秒以内） */
const evoNews = () => news.hero.find(u => u.evolved);
const evoScene = u => `<div class="evo" style="--hc:${CAST[u.id].c}" role="img" aria-label="${castName(u.id)} ${L('しんか', '進化')}"><span class="was">${heroFig(u.id, { stage: u.stage - 1 })}</span><svg class="to" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l9 8-9 8zM12 4l9 8-9 8z" fill="#f0a400"/></svg><span class="now"><svg class="flash" viewBox="-100 -100 200 200" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<path d="M-6-40L0-98L6-40z" transform="rotate(${30 * i})" fill="#ffd34d"/>`).join('')}</svg>${heroFig(u.id, { stage: u.stage })}</span></div>`;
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
  const team = [].concat(hero), lead = heroInfo(kid, team[0]), shots = act === 'hit' || act === 'clear' ? team.length > 1 ? team : Array(lead.part > 1 ? 2 : 1).fill(team[0]) : [];
  return `<div class="bt a-${act}${big ? ' big' : ''}${team.length > 1 ? ' team' : ''} pw${lead.part}" style="background-image:url(${src(`bg-${PLACE[foe]}`)});--m0:${from};--m1:${act === 'clear' || act === 'still' ? 0 : to}" role="img" aria-label="${name || `${team.map(castName).join('、')}と ${FOE_NAME[foe]}`}">
    <span class="hs">${team.map(id => { const i = heroInfo(kid, id); return heroFig(id, { ...i, flip: true }); }).join('')}</span>${foeFig(foe)}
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
  const close = () => { globalThis.speechSynthesis?.cancel(); m.remove(); removeEventListener('keydown', key); from?.focus?.(); }, key = e => { if (e.key === 'Escape') close(); }; addEventListener('keydown', key);
  const show = () => {
    const s = scene[i], who = s ? castName(s[0]) : L('じかい よこく', '次回予告'), text = s ? s[1] : L(`つぎは 「${FOE_NAME[foe]}」が でて きそうだよ！`, `次は「${FOE_NAME[foe]}」が出てきそうだ！`);
    const talk = () => speak(`${s ? '' : 'じかい よこく。'}${speechText(text)}`, 'ja-JP', .95);
    m.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="${L('おまけ シーン', 'おまけシーン')}"><p class="kicker">${L('おまけ シーン', 'おまけシーン')}　${i + 1} / ${n}</p><div class="koma${s ? '' : ' yokoku'}">${s ? CAST[s[0]].stages ? heroFig(s[0], heroInfo(kid, s[0])) : `<span class="hf">${img(s[0])}</span>` : foeFig(foe)}</div><div class="say" aria-live="polite"><b>${who}</b><p>${renderText(text)}</p></div><div class="btns">${i < n - 1 ? `<button class="btn" data-x>${L('とばす', '飛ばす')}</button>` : ''}${low() && canSpeak() ? `<button class="round read" data-r aria-label="よみあげる">${ICON.sound}</button>` : ''}<button class="btn main" data-n>${i < n - 1 ? L('つぎへ', '次へ') : L('おしまい', 'おしまい')}</button></div></div>`;
    $(m, '[data-x]')?.addEventListener('click', close); $(m, '[data-r]')?.addEventListener('click', talk); const nx = $(m, '[data-n]'); nx.onclick = () => { if (++i < n) show(); else close(); }; nx.focus({ preventScroll: true });
    if (low() && soundState.on) talk();
  }; show();
}
const omakeCard = kid => fx() && peekHero(kid).goals ? `<button class="omk" data-omake><span class="pics">${(id => img(art(id, CAST[id].stages && heroInfo(kid, id).stage)))(sceneFor(app.grade, peekHero(kid).goals)[0][0])}</span><span><b>${L('おまけ シーンを みる', 'おまけシーンを見る')}</b><small>${L('すぐ おわるよ', 'すぐ終わるよ')}</small></span>${ICON.play}</button>` : '';

/* ---- ホウルガ王 ---- */
/** 王の挑戦。相手は、いつも自分の前の記録 */
function kingCard(kid) {
  const h = peekHero(kid), t = raceTarget(kid, app.grade), won = h.run.now >= h.run.goal, race = raceStep(kid, app.content), rk = rankGoal(kid, today());
  return `<section class="card king"><div class="kh">${img('king')}<div><h2>${castName('king')}${L('の ちょうせん', 'の挑戦')}</h2><p>「${L('まえの きみを こえて みせよ。', '前の自分をこえてみせよ。')}」${h.wins ? `<span class="wins2">${L('かった かず', '勝った数')} ${h.wins}</span>` : ''}</p></div></div>
    <ul class="plain"><li><span>${L(`${h.run.goal}もん れんぞくで せいかい`, `${h.run.goal}問連続で正解`)}</span><b>${won ? L('かった！', '勝った！') : `${L('いま', '今')} ${h.run.now}`}</b></li><li><span>${L(`${h.days.goal}にち つづける`, `${h.days.goal}日続ける`)}</span><b>${L('いま', '今')} ${h.days.now}</b></li>${rk ? `<li><span>${L(`${SUBJECTS[rk.s].g}を ${TIER_NAME[rk.to]}に する`, `${SUBJECTS[rk.s].n}を${TIER_NAME[rk.to]}にする`)}</span><b>${rk.at >= .75 ? L('あと すこし', 'あと少し') : rk.at >= .4 ? L('はんぶん くらい', '半分くらい') : L('これから', 'これから')}</b></li>` : ''}</ul>
    ${race ? `<button class="btn wide" data-act="race">${ICON.calc}${L('けいさん しょうぶ（5もん）', '計算勝負（5問）')}</button><p class="small">${t ? L(`まえの じぶんは 1もん ${t}びょう`, `自分の記録は1問 ${t}秒（まちがいは10秒足す）`) : L('まず じぶんの きろくを つくろう。', 'まず自分の記録を作ろう。まちがいは10秒足すよ。')}</p>` : ''}</section>`;
}
const racePlan = kid => { const s = raceStep(kid, app.content); return s && { free: true, race: true, date: today(), i: 0, steps: [{ ...s, done: 0, asked: [], res: [] }] }; };

/* ---- ヒーローの画面 ---- */
view('heroes', (el, { show } = {}) => {
  const kid = app.kid, card = id => {
    const i = heroInfo(kid, id), c = CAST[id], p = nextPart(kid, id), s = Object.keys(HERO_OF).find(s => HERO_OF[s] === id);
    return `<section class="card hcard" data-h="${id}" style="--c:${c.c}"><div class="hpic">${show === id ? battle(kid, { hero: id, foe: 'kazu', act: 'hit', from: 1, to: .4, big: true }) : heroFig(id, i)}</div><div class="hinf"><h2>${c.n}　<small>Lv ${i.lv}</small></h2><p class="stg">${[1, 2, 3].map(n => `<i class="${n <= i.stage ? 'on' : ''}">★</i>`).join('')} ${stageName(id, i.stage)}</p>${xpBar(i)}<p class="small">${i.stage < 3 ? L(`Lv ${STAGE_LV[i.stage]}で しんか`, `Lv ${STAGE_LV[i.stage]}で進化`) : L('さいごの すがた', '最終の姿')}</p><p>${L(c.g1, renderText(c.g5))}</p>
      <ul class="partl">${c.parts.map((x, n) => `<li class="${n < i.part ? 'on' : ''}"><span>${n < i.part ? ICON.check : n + 1}</span>${L(x[0], renderText(x[1]))}${n < i.part ? '' : `<small>${coin}${PART_COST[n]}</small>`}</li>`).join('')}</ul>
      <div class="btns"><button class="btn" data-act="try" data-id="${id}">${L('わざを みる', 'わざを見る')}</button>${p ? `<button class="btn main" data-act="buy" data-id="${id}" ${p.ok ? '' : 'disabled'}>${p.ok ? `${coin}${p.cost} ${L('で つよくする', 'で強化')}` : L(`あと ${p.cost - kid.coins}まい`, `あと${p.cost - kid.coins}枚`)}</button>` : `<b class="full">${L('ぜんぶ そろった！', '全部そろった！')}</b>`}</div></div></section>`;
  };
  el.innerHTML = `${top(L('ヒーロー', 'ヒーロー'))}<div class="page"><div class="hhead"><span class="purse big">${coin}<b>${kid.coins}</b><small>${L('まい', '枚')}</small></span><p class="small">${L('コインは レッスンを おわると もらえるよ。つよくなると わざが はでに なるよ。もんだいは かわらないよ。', 'かしコインはレッスンを終えるともらえる。強くなるとわざが派手になる（問題は変わらない）。')}</p></div><div class="hgrid">${teamFor(app.grade).map(card).join('')}</div></div>`;
  if (show) el.querySelector(`[data-h="${show}"]`)?.scrollIntoView({ block: 'center' });
  acts(el, { back: () => go('home'), try: b => { const id = b.dataset.id; $(el, `[data-h="${id}"] .hpic`).innerHTML = battle(kid, { hero: id, foe: 'kazu', act: 'hit', from: 1, to: .4, big: true }); play('ok'); },
    buy: async b => { const id = b.dataset.id, p = nextPart(kid, id); if (!p?.ok) return; const x = CAST[id].parts[p.lv - 1];
      if (!(await modal(`<div class="hpic">${heroFig(id, { ...heroInfo(kid, id), part: p.lv })}</div><h2>${L(`${x[0]}に する？`, `「${renderText(x[1])}」に強化する？`)}</h2><p>${coin} ${p.cost}${L('まい つかうよ。のこりは', '枚使います。残りは')} ${kid.coins - p.cost}${L('まい。', '枚。')}</p>`, [{ t: L('やめる', 'やめる'), v: false }, { t: L('する！', '強化する'), v: true, cls: 'main' }]))) return;
      if (!nextPart(kid, id)?.ok || nextPart(kid, id).lv !== p.lv) return; emit(kid, 'buy', { hero: id, lv: p.lv, cost: p.cost }); play('done'); const y = scrollY; go('heroes', { show: id }).then(() => scrollTo(0, y)); } });
});

return { fx, castName, heroPic, news, facePic, heroFig, evoNews, evoScene, foeFig, battle, bossTeam, isTeam, levelNews, kingLine, kingNews, nextFoe, omake, omakeCard, kingCard, racePlan };
})();
const mjs_ui_play_js = (() => {
// 学習を進める画面。1回のレッスン（plan.les がある）も、自由な練習も、まとめテストも、同じしくみ（plan の steps）で動く。
const { app, save, emit, view, go, L, low, $, acts, modal, loadStrokes, today } = mjs_ui_app_js;
const { mascot, ICON, coin } = mjs_ui_art_js;
const { play, speak, hasVoice, canSpeak } = mjs_ui_sound_js;
const { makeInput } = mjs_ui_inputs_js;
const { renderText, speechText, plainText } = mjs_core_text_js;
const { gradeAnswer, answerText, maxTries, choiceText } = mjs_core_grade_js;
const { TEST_PASS } = mjs_core_progress_js;
const { pickNext } = mjs_core_plan_js;
const { nextLesson, lessonFor, lessonMinutes, goalState } = mjs_core_path_js;
const { SUBJECTS } = mjs_core_content_js;
const { heroFor, foeFor } = mjs_core_hero_js;
const { rankNews, rankNewsHtml } = mjs_ui_rank_js;
const { pinFor } = mjs_ui_gold_js;
const { treasure, treasureActs } = mjs_ui_treasure_js;
const { testDup } = mjs_core_gold_js;
const { FOE_NAME } = mjs_core_story_js;
const { fx, battle, foeFig, news, levelNews, evoNews, evoScene, kingLine, bossTeam, isTeam, omake, omakeCard, heroPic, castName } = mjs_ui_battle_js;

const freePlan = (...steps) => ({ free: true, date: today(), i: 0, steps: steps.map(s => ({ done: 0, asked: [], res: [], ...s })) });
/** レッスンの種類の名前と絵 */
const LESSON = { learn: ['まなぶ', ICON.book], drill: ['れんしゅう', ICON.pen], challenge: ['ちょうせん', ICON.star], test: ['まとめテスト', ICON.crown], bonus: ['ボーナス', ICON.gift] };
const bonusName = b => ({ weak: L('にがての ふくしゅう', '苦手の復習'), calc: L('けいさん れんしゅう', '計算練習'), kanji: L('かんじ れんしゅう', '漢字練習') }[b]);
const lessonColor = les => les.s ? SUBJECTS[les.s] : { c: '#c2410c', soft: '#ffe9d9', i: ICON.redo };
const lessonTitle = les => les.u ? renderText(app.content.unit(les.u).title) : bonusName(les.b);
/** 途中のレッスン。日付が変わったもの・終わったもの・前の形のものは使わない */
function halfway() { const p = app.kid.today; return p?.les && p.date === today() && !p.ended && (p.i > 0 || p.steps[0]?.done > 0 || p.steps[0]?.card > 0) && p.steps.every(s => !s.unitId || app.content.unit(s.unitId)) ? p : null; }
/** 今日の目標の丸 */
function goalDots(g) { return `<ol class="dots" aria-label="${L('きょうの もくひょう', '今日の目標')} ${g.n} / ${g.max}">${Array.from({ length: g.max }, (_, i) => `<li class="${i < g.n ? 'on' : ''}">${i < g.n ? ICON.check : i + 1}</li>`).join('')}${g.n > g.max ? `<li class="plus">＋${g.n - g.max}</li>` : ''}</ol>`; }
const coinFull = () => (app.kid.days[today()]?.coins || 0) >= app.kid.settings.coinCap;
const coinNote = () => coinFull() ? `<p class="small coinfull">${coin}${L('きょうの コインは いっぱい。べんきょうは まだまだ できるよ。', '今日のコインは上限まで集まったよ。学習はこのまま続けられるよ。')}</p>` : '';
function stepName(s) {
  const u = s.unitId && app.content.unit(s.unitId);
  return { review: L('まちがいなおし', 'まちがい直し'), lesson: u?.title, unit: u?.title, test: L('まとめテスト', 'まとめテスト'), calc: L('けいさん れんしゅう', '計算練習'), kanji: L('かんじ れんしゅう', '漢字練習'), weak: bonusName('weak') }[s.kind];
}
function stepColor(s) { const u = s.unitId && app.content.unit(s.unitId); return u ? SUBJECTS[u.subject] : s.kind === 'review' || s.kind === 'weak' ? { c: '#c2410c', soft: '#ffe9d9', i: ICON.redo } : s.kind === 'calc' ? { ...SUBJECTS.sansu, i: ICON.calc } : { ...SUBJECTS.kokugo, i: ICON.pen }; }
const stepIntro = s => ({ review: L('まえに まちがえた もんだいだよ。こんどは できるかな？', '前にまちがえた問題です。今度はできるかな？'), lesson: L('まず せつめいを よもう。', 'まず説明を読もう。'), unit: L(`もんだいを ${s.count}もん とくよ。`, `問題を${s.count}問とくよ。`), test: L(`${s.count}もん。ヒントは ないよ。さいごに こたえあわせ。`, `全部で${s.count}問。ヒントはなし。答え合わせは最後に。`), calc: L(`けいさんを ${s.count}もん。`, `計算を${s.count}問。`), kanji: L('ゆびで ていねいに かこう。', '漢字の書きと読みの練習です。書く時は、指でていねいに。') }[s.kind]);

view('play', async (el, { plan, back, unit, kind }) => {
  const kid = app.kid; if (!plan) { plan = kid.today = unit ? lessonFor(kid, app.content, app.content.unit(unit), kind) : nextLesson(kid, app.content); save(); if (!plan) return go('home'); }
  const les = plan.les, sid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), began = Date.now(), daily = false; await loadStrokes(); let ended = false;
  /** 全部の答えの数 [1回で, ヒントか1回まちがえて, 2回以上まちがえて, まちがい]。途中でやめた前の分も入る */
  const tally = () => { const r = plan.steps.flatMap(s => s.res), late = plan.steps.reduce((t, s) => t + (s.late || 0), 0), n = k => r.filter(x => x === k).length; return [n('ok') + n('free'), n('hint') - late, late, n('ng')]; };
  const end = done => { if (ended) return {}; ended = true; if (done && les) plan.ended = true; return emit(kid, 'end', { sid, daily, les, cv: 2, res: tally(), gold: done && les ? pinFor(kid, tally(), plan.spent || 0) : undefined, race: plan.race && done && start.n ? { g: app.grade, n: start.n, sec: Math.min(9999, Math.round(start.sec)), miss: start.n - start.ok } : undefined, done, n: start.n, ok: start.ok, sec: Math.round((Date.now() - began) / 1000) }); };
  emit(kid, 'start', { sid, daily, les, steps: plan.steps.map(s => ({ kind: s.kind, unitId: s.unitId, count: s.count })) });
  const start = { coins: kid.coins, n: 0, ok: 0, ups: 0, sec: 0 }, isTest = plan.steps.some(s => s.kind === 'test'), first = plan.steps.find(s => s.unitId), sub = les ? les.s : first && app.content.unit(first.unitId).subject, foe = foeFor(kid, les || { k: isTest ? 'test' : 'free', s: plan.race ? 'sansu' : sub }), lead = heroFor(sub || (plan.race ? 'sansu' : ''), les?.b), show = fx() && !plan.race && plan.steps.some(s => s.kind !== 'lesson'); news.clear(); rankNews.clear();
  /** きりのこさ。正解で攻撃するたびにうすくなり、レッスンの終わりに全部晴れる */
  const mist = () => { const [a, b, c] = tally(), w = plan.steps.reduce((t, s) => t + (s.kind === 'lesson' ? 0 : s.count), 0); return 1 - .75 * Math.min(1, (a + b + c) / Math.max(1, w)); }; let lastQ = null, cleanups = [], shown = 0, gone = false;
  const clean = () => { cleanups.forEach(f => f()); cleanups = []; };
  const sec = max => Math.min(max, (Date.now() - shown) / 1000);
  el.innerHTML = `<header class="ptop"><button class="round" data-act="quit" aria-label="${L('やめる', 'やめる')}">${ICON.close}</button><div class="pbar" role="progressbar" aria-label="${L('すすみぐあい', '進み具合')}"><i></i></div>${show && !isTest ? `<span class="foe" aria-hidden="true">${foeFig(foe)}</span>` : ''}<span class="purse">${coin}<b></b></span></header><main class="stage"></main>`;
  const stage = $(el, '.stage');
  const bar = () => { const w = plan.steps.reduce((t, s) => t + s.count, 0), d = plan.steps.reduce((t, s, i) => t + (i < plan.i ? s.count : i === plan.i ? Math.min(s.done, s.count) : 0), 0); $(el, '.pbar i').style.width = `${w ? d / w * 100 : 0}%`; $(el, '.purse b').textContent = kid.coins; $(el, '.foe')?.style.setProperty('--m1', mist()); };
  const onExit = back || (() => go('home'));
  acts(el, { quit: async () => { if (await modal(`${mascot('think', kid.color)}<h2>${L('ここで やめる？', 'ここでやめる？')}</h2><p>${plan.free ? L('といた ところまで のこるよ。', '解いたところまで残ります。') : L('つづきから また できるよ。', '続きからまたできます。')}</p>`, [{ t: L('つづける', '続ける'), v: false, cls: 'main' }, { t: L('やめる', 'やめる'), v: true }])) onExit(); } });

  const step = () => plan.steps[plan.i];
  function intro() {
    clean(); bar(); const s = step(); if (!s) return finish();
    if (s.done > 0) return next();
    if (les) return plan.i || s.card ? next() : lessonIntro();
    const c = stepColor(s), u = s.unitId && app.content.unit(s.unitId);
    stage.innerHTML = `<div class="center intro"><span class="badge" style="--c:${c.c};--s:${c.soft}">${c.i}</span>${plan.race ? `<p class="kicker">${L('ホウルガおうの ちょうせん', 'ホウルガ王の挑戦')}</p>` : ''}${u ? `<p class="kicker">${L(SUBJECTS[u.subject].g, SUBJECTS[u.subject].n)}</p>` : ''}<h1>${renderText(stepName(s))}</h1><p>${plan.race ? L('はやく、ただしく とこう。せつめいを よむ じかんは はからないよ。', '速く、正しく解こう。まちがいは10秒足すよ。解説を読む時間は計らない。') : stepIntro(s)}</p>${plan.race && fx() ? `<div class="kingpic">${heroPic('king')}</div>` : show ? opening() : mascot(s.kind === 'test' ? 'think' : 'smile', kid.color)}<button class="btn main big" data-go>${s.kind === 'lesson' ? L('せつめいを よむ', '説明を読む') : L('はじめる', '始める')}</button></div>`;
    $(stage, '[data-go]').onclick = next; scrollTo(0, 0);
  }
  /** 始まりの場面。まとめテストはボス戦 */
  const opening = () => { const team = isTest ? bossTeam(kid, sub) : lead; return `${battle(kid, { hero: team, foe, from: mist(), big: true })}<p class="foename">${isTest ? isTeam(team) ? L('ボスせん！ みんなが あつまった。チームわざが つかえるよ！', 'ボス戦！ 全員集合。チーム技が使えるぞ！') : L(`ボスせん！ ${castName('kokemaru')}も きてくれたよ。`, `ボス戦！ ${castName('kokemaru')}も来てくれた。`) : L(`${FOE_NAME[foe]}が あらわれた！`, `${FOE_NAME[foe]}が現れた！`)}</p>`; };
  function lessonIntro() {
    const c = lessonColor(les), [name, icon] = LESSON[les.k], part = s => ({ review: `${stepName(s)} ${s.count}${L('もん', '問')}`, lesson: L('せつめい', '説明'), unit: `${L('もんだい', '問題')} ${s.count}${L('もん', '問')}`, test: `${s.count}${L('もん', '問')}` }[s.kind] || `${stepName(s)} ${s.count}${L('もん', '問')}`);
    stage.innerHTML = `<div class="center intro"><span class="badge" style="--c:${c.c};--s:${c.soft}">${icon}</span><p class="kicker">${les.s ? `${L(SUBJECTS[les.s].g, SUBJECTS[les.s].n)}　` : ''}${name}</p><h1>${lessonTitle(les)}</h1><ul class="parts">${plan.steps.map(s => `<li>${part(s)}</li>`).join('')}</ul><p>${les.k === 'test' ? stepIntro(plan.steps[0]) : `${L('だいたい', '約')} ${lessonMinutes(plan, app.content)}${L('ぷん', '分')}`}</p>${coinNote()}${show ? opening() : mascot(les.k === 'test' ? 'think' : 'smile', kid.color)}<button class="btn main big" data-go>${L('はじめる', '始める')}</button></div>`;
    $(stage, '[data-go]').onclick = next; scrollTo(0, 0);
  }
  function endStep() {
    const s = step(); if (s.kind === 'unit' || s.kind === 'test') emit(kid, 'step', { sid, unitId: s.unitId });
    if (s.kind === 'test') { const scored = s.res.filter(r => r !== 'free' && r !== 'skip'), score = scored.filter(r => r === 'ok').length; emit(kid, 'test', { sid, unitId: s.unitId, score, total: scored.length, dup: testDup(kid, s.unitId, today()) || undefined }); return testResult(s, score, scored.length); }
    s.done = s.count; plan.i++; save(); intro();
  }
  function next() {
    clean(); bar(); const s = step(); if (!s) return finish();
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
      stage.innerHTML = `<article class="lesson"><p class="kicker">${renderText(u.title)}　${i + 1} / ${u.lesson.length}</p><h1>${renderText(c.title)}</h1>${c.svg ? `<div class="fig">${c.svg}</div>` : ''}<div class="body">${renderText(c.body)}</div></article><div class="foot"><button class="btn" data-p ${i ? '' : 'disabled'}>${L('まえへ', '前へ')}</button>${readBtn()}<button class="btn main" data-n>${last ? L('わかった！', 'わかった！') : L('つぎへ', '次へ')}</button></div>`;
      reader(`${speechText(c.title)}。${speechText(c.body)}`);
      const count = () => { spent += sec(60); };
      $(stage, '[data-p]').onclick = () => { count(); i--; show(); };
      $(stage, '[data-n]').onclick = () => { count(); if (!last) { i++; s.card = i; save(); return show(); } emit(kid, 'lesson', { sid, unitId: s.unitId, sec: Math.round(spent), cards: u.lesson.length, done: true }); s.card = 0; s.done = s.count; plan.i++; save(); intro(); }; scrollTo(0, 0);
    }; show();
  }
  const readBtn = () => low() && canSpeak() ? `<button class="round read" data-read aria-label="よみあげる">${ICON.sound}</button>` : '';
  const reader = t => { const b = $(stage, '[data-read]'); if (b) b.onclick = () => speak(t, 'ja-JP', .95); };

  function ask(q, s) {
    clean(); shown = Date.now(); app.current = q; const test = s.kind === 'test'; let tries = 0, hints = 0, assisted = false, over = false, input; const wrong = [];
    const trace = v => ({ said: q.type === 'kanji-write' ? '' : said(q, v), pick: ['choice', 'listen', 'multi'].includes(q.type) ? v : undefined, ink: q.type === 'kanji-write' ? v.map(x => x.w) : undefined, wrong, hints, demo: assisted });
    const c = SUBJECTS[q.subject], memo = q.subject === 'sansu' && q.type === 'number', max = maxTries(q);
    stage.innerHTML = `<div class="q t-${q.type}${q.passage ? ' has-passage' : ''}"><section class="ask"><div class="qhead"><span class="tag" style="--c:${c.c};--s:${c.soft}">${['review', 'calc', 'kanji', 'weak'].includes(s.kind) && (les || s.kind === 'review') ? stepName(s) : test ? `${L('テスト', 'テスト')} ${s.asked.length + 1} / ${s.count}` : ['', L('きほん', '基本'), L('ふつう', '標準'), L('チャレンジ', '応用')][q.level || 1]}</span>${readBtn()}</div>
      ${q.passage ? `<div class="passage"><h2>${renderText(q.passage.title || '')}</h2>${q.passage.svg ? `<div class="scene" aria-hidden="true">${q.passage.svg}</div>` : ''}<div>${renderText(q.passage.body)}</div>${q.passage.source ? `<p class="small">${renderText(q.passage.source)}</p>` : ''}</div>` : ''}
      <div class="prompt${plainText(q.prompt).length <= 14 ? ' short' : ''}">${renderText(q.prompt)}</div>${q.svg ? `<div class="fig">${q.svg}</div>` : ''}
      ${q.type === 'listen' ? `<div class="listen"><button class="btn main big" data-say1>${ICON.sound}${L('きく', '聞く')}</button><button class="btn" data-say2>${ICON.slow}${L('ゆっくり', 'ゆっくり')}</button></div><p class="small novoice" hidden></p>` : ''}
      <div class="hints" aria-live="polite"></div>${memo ? `<details class="memo"><summary>${ICON.pen}${L('けいさんメモ', '計算メモ')}</summary><canvas></canvas><button type="button" class="btn" data-wipe>${L('ぜんぶ けす', '全部消す')}</button></details>` : ''}</section>
      <section class="ans"><div class="input"></div></section></div>
      <div class="foot">${test ? '' : `<button class="btn" data-hint>${q.type === 'kanji-write' ? `${ICON.play}${L('おてほん', 'お手本')}` : `${ICON.bulb}${L('ヒント', 'ヒント')}`}</button>`}${q.type === 'kanji-write' ? '' : `<button class="btn main" data-ok disabled>${q.type === 'free' ? L('だす', '出す') : L('こたえる', '答える')}</button>`}</div>`;
    const okB = $(stage, '[data-ok]'), hintB = $(stage, '[data-hint]'), hintBox = $(stage, '.hints');
    const syncHint = () => { if (hintB && q.type !== 'kanji-write') { hintB.disabled = over || hints >= (q.hints?.length || 0); } };
    const reveal = h => { const b = x => x?.getBoundingClientRect(), top = (b(document.querySelector('.bar,.playbar,header'))?.bottom || 0) + 8, low = b($(stage, '.foot'))?.top ?? innerHeight, y = b(h).top - top; scrollBy({ top: Math.min(y, Math.max(b(h).bottom, b($(stage, '.ans'))?.bottom || 0) - low + 8), behavior: 'smooth' }); }; // ヒントと答えのらんが、いっしょに見える所まで動かす
    const addHint = () => { if (hints < (q.hints?.length || 0)) { hintBox.insertAdjacentHTML('beforeend', `<div class="hint">${ICON.bulb}<p>${renderText(q.hints[hints++])}</p></div>`); reveal(hintBox.lastElementChild); } syncHint(); };
    const submit = () => {
      if (over || !input) return;
      if (!input.ready()) { input.next?.(); return; }
      const v = input.value(), g = gradeAnswer(q, v);
      if (q.type === 'free') { over = true; input.show(true); return finishQ('ok', v, true); }
      if (g.note === 'reduce') { hintBox.insertAdjacentHTML('beforeend', `<div class="hint near"><p>${L('おしい！', 'おしい！ 大きさは合っているよ。もっと簡単な分数にできるかな？')}</p></div>`); hintBox.lastElementChild.scrollIntoView({ block: 'nearest' }); return; }
      if (test) { over = true; return finishTestQ(g.ok ? 'ok' : 'ng', v); }
      if (g.ok) { over = true; input.show(true); return finishQ(tries === 0 && hints === 0 && !assisted ? 'ok' : 'hint', v); }
      tries++;
      if (tries < max) { wrong.push(said(q, v)); play('ng'); stage.querySelector('.input').animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 90, iterations: 3 }); if (hints < (q.hints?.length || 0)) addHint(); else hintBox.insertAdjacentHTML('beforeend', `<div class="hint near"><p>${L('おしい！ もういちど かんがえてみよう。', 'おしい。もう一度考えてみよう。')}</p></div>`); input.reset(); return; }
      over = true; input.show(false); finishQ('ng', v);
    };
    input = null;
    const mk = makeInput(q, $(stage, '.input'), { change: () => { if (okB && input) okB.disabled = over || !input.ready(); }, submit, cleanup: f => cleanups.push(f), assisted: v => { assisted ||= v; } }); input = mk;
    if (okB) { okB.onclick = submit; okB.disabled = !input.ready(); }
    if (hintB) hintB.onclick = q.type === 'kanji-write' ? () => input.demo() : addHint; syncHint();
    reader(speechText(q.prompt));
    if (q.type === 'listen') {
      const lang = q.lang || 'en-US', note = $(stage, '.novoice'); let used = false;
      const talk = r => { const ok = speak(q.speech, lang, r); if (!ok || hasVoice(lang) === false) { if (!used) { used = assisted = true; note.hidden = false; note.textContent = `${L('こえが でないので もじで だします：', '声が出ない端末なので文字で出します：')}${q.speech}`; } } };
      $(stage, '[data-say1]').onclick = () => talk(.9); $(stage, '[data-say2]').onclick = () => talk(.6); setTimeout(() => { if (!gone && !over && lastQ === q && canSpeak()) speak(q.speech, lang, .9); }, 350);
    }
    if (memo) memoPad($(stage, '.memo'));
    scrollTo(0, 0);

    function finishTestQ(result, v) { done(q, s, result, trace(v)); play('stroke'); next(); }
    function finishQ(result, v, isFree = false) {
      if (isFree && test) { done(q, s, 'ok', { ...trace(v), free: true }); return next(); }
      const before = mist(), out = done(q, s, result, { ...trace(v), free: isFree }), good = result !== 'ng'; $(stage, '.foot').remove(); play(good ? 'ok' : 'ng');
      const head = isFree ? L('かけたね！ おうちの ひとに みてもらおう。', '書けたね。おうちの人に見てもらおう。') : result === 'ok' ? L(...pick([['せいかい！', '正解！'], ['やったね！', 'その調子！'], ['ばっちり！', 'お見事！']])) : result === 'hint' ? L('できたね！ あした もういちど やってみよう。', 'できたね。明日もう一度出すよ。') : L('だいじょうぶ。あした また でるよ。', 'だいじょうぶ。明日また出すよ。');
      const ans = isFree ? `<p><b>${L('おてほん', '模範解答')}</b><br>${renderText(q.model)}</p>${q.points?.length ? `<p><b>${L('みる ところ', '見る点')}</b></p><ul>${q.points.map(p => `<li>${renderText(p)}</li>`).join('')}</ul>` : ''}` : result === 'ng' && q.type !== 'kanji-write' ? `<p class="right-ans"><b>${L('こたえ', '答え')}</b> ${answerHtml(q)}</p>` : '';
      const sh = document.createElement('div'); sh.className = `sheet ${isFree || result === 'ok' ? 'ok' : result}`; sh.setAttribute('role', 'status');
      sh.innerHTML = `<div class="in"><div class="shead${show ? ' fight' : ''}">${show ? battle(kid, { hero: heroFor(q.subject, s.kind), foe, act: good ? 'hit' : 'guard', from: before, to: mist() }) : mascot(good ? 'cheer' : 'think', kid.color)}<div><h2>${head}</h2>${out.up ? `<p class="up">${L('3もん れんぞく！ むずかしく なるよ', '3問連続正解！ 次から難しくなるよ')}</p>` : ''}${fx() && out.king ? `<p class="up">${castName('king')}「${kingLine(out.king[0])}」</p>` : ''}</div></div><div class="sbody">${q.type === 'listen' ? `<p lang="${q.lang || 'en'}"><button type="button" class="en" data-say="${q.speech.replace(/"/g, '&quot;')}">${q.speech}</button></p>` : ''}${ans}${q.explain ? `<p>${renderText(q.explain)}</p>` : ''}${q.explainSvg ? `<div class="fig">${q.explainSvg}</div>` : ''}</div><button class="btn main big" data-next>${L('つぎへ', '次へ')}</button></div>`;
      el.append(sh); stage.style.paddingBottom = sh.offsetHeight + 24 + 'px';
      const nb = $(sh, '[data-next]'); nb.focus({ preventScroll: true }); nb.onclick = () => { sh.remove(); stage.style.paddingBottom = ''; next(); };
    }
  }
  function testResult(s, score, total) {
    clean(); const pass = score >= total * TEST_PASS; play(pass ? 'done' : 'ok');
    stage.innerHTML = `<div class="center">${show ? battle(kid, { hero: bossTeam(kid, sub), foe, act: pass ? 'clear' : 'hit', from: 1, to: 1 - .7 * score / Math.max(1, total), big: true }) : mascot(pass ? 'cheer' : 'smile', kid.color)}${show ? `<p class="foename">${pass ? L('モヤンの きりが はれた！', 'モヤンのきりが晴れた！') : score ? L('きりが うすく なったよ。また いっしょに たたかおう。', 'きりがうすくなった。また、いっしょに戦おう。') : L('また いっしょに たたかおう。', 'また、いっしょに戦おう。')}</p>` : ''}<p class="kicker">${L('まとめテスト', 'まとめテスト')}</p><div class="score"><b>${score}</b> / ${total}</div><p>${pass ? L('ごうかく！ この たんげんは クリア！', '合格！ この単元はクリア！') : L('まちがえた もんだいは あした また でるよ。', 'まちがえた問題は明日また出ます。直してからもう一度受けよう。')}</p></div>
      <h2>${L('こたえあわせ', '答え合わせ')}</h2><ol class="review">${s.asked.map((k, i) => { const q = app.content.question(k); if (!q) return ''; const r = s.res[i]; return `<li class="${r}"><span class="rm">${r === 'ok' ? '○' : r === 'free' ? '—' : '×'}</span><div><p>${renderText(q.prompt)}</p>${r === 'ng' && s.said?.[i] ? `<p class="small">${L('きみの こたえ', '自分の答え')}：${renderText(s.said?.[i] || '')}</p>` : ''}<p><b>${L('こたえ', '答え')}</b> ${answerHtml(q)}</p>${r === 'ng' ? `<p class="ex">${renderText(q.explain || '')}</p>` : ''}</div></li>`; }).join('')}</ol><div class="foot"><button class="btn main big" data-n>${L('つぎへ', '次へ')}</button></div>`;
    $(stage, '[data-n]').onclick = () => { s.done = s.count; plan.i++; save(); intro(); }; scrollTo(0, 0);
  }
  /** 終わりの絵。進化した時は、進化の場面 */
  const ending = () => evoNews() ? evoScene(evoNews()) : battle(kid, { hero: lead, foe, act: isTest ? 'ready' : 'clear', from: isTest ? .4 : mist(), big: true });
  function finish() {
    clean(); bar(); const r = end(true), { goal, race } = r; play('done'); if (les) { save(); return lessonFinish(goal, r); }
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
    const g = goalState(kid, today(), app.grade), got = kid.coins - start.coins, early = goal && g.n < g.max;
    stage.innerHTML = `<div class="center finish${goal ? ' goal' : ''}">${goal ? confetti() : ''}${goal && !show ? `<span class="goalflag">${ICON.flag}</span>` : ''}${show ? ending() : mascot('cheer', kid.color)}<h1>${goal ? L('きょうの もくひょう たっせい！', '今日の目標、達成！') : L('1かい おわり！', '1回終わり！')}</h1>${goalDots(g)}${treasure(kid, r, got)}${rankNewsHtml()}
      <p class="lead">${goal ? early ? L('10ぷん がんばったね！ ここで おしまいで いいよ。', '10分がんばったから、ここで達成！ 終わりにしていいよ。') : L('ここで おしまいで いいよ。やりたい ひとは もう1かい！', 'ここで終わりにしていいよ。やりたい人は、もう1回！') : g.reached ? L('もくひょうの あとも がんばったね！', '目標のあとも、がんばったね！') : L(`もくひょうまで あと ${g.left}かい。`, `目標まであと${g.left}回。`)}</p>
      <div class="sums">${start.n ? `<div><b>${start.ok}<small> / ${start.n}</small></b><span>${L('いちどで せいかい', '一度で正解')}</span></div>` : ''}<div><b>${coin}${got}</b><span>${L('もらった かしコイン', 'もらったかしコイン')}</span></div>${start.ups ? `<div><b>${start.ups}</b><span>${L('むずかしさ アップ', '難しさアップ')}</span></div>` : ''}</div>${show ? levelNews(kid, lead) : ''}${goal ? omakeCard(kid) : ''}${coinNote()}
      </div><div class="foot two"><button class="btn ${g.reached ? '' : 'main '}big" data-more>${g.reached ? L('もう1かい', 'もう1回') : L('つぎの 1かい', '次の1回')}</button><button class="btn ${g.reached ? 'main ' : ''}big" data-h>${g.reached ? L('おしまい', 'おしまい') : L('ひとやすみ', 'ひと休み')}</button></div>`;
    $(stage, '[data-h]').onclick = () => go('home'); $(stage, '[data-more]').onclick = () => go('play'); $(stage, '[data-omake]')?.addEventListener('click', () => omake(kid)); treasureActs(stage, bar); scrollTo(0, 0);
  }
  el.addEventListener('click', e => { const b = e.target.closest('[data-say]'); if (b) speak(b.dataset.say, b.closest('[lang^=ja]') ? 'ja-JP' : 'en-US', .85); });
  intro();
  return () => { gone = true; clean(); end(false); };
});
/** 正解の見せ方。絵だけの選択肢は絵で出す */
function answerHtml(q) { const c = q.type === 'choice' || q.type === 'listen' ? q.choices[q.answer] : null; return c?.svg && !c.text ? `<span class="apic">${c.svg}</span>` : renderText(answerText(q)); }
const confetti = () => `<div class="confetti" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--x:${(i * 53) % 100};--d:${(i * 37) % 90 / 100}s;--h:${(i * 67) % 360}"></i>`).join('')}</div>`;
const pick = a => a[Math.floor(Math.random() * a.length)];
function said(q, v) {
  switch (q.type) { case 'number': return v.map(x => /\//.test(x) ? `{${x}}` : x).join('、'); case 'choice': case 'listen': return answerText({ ...q, answer: v }); case 'multi': return answerText({ ...q, answer: [...v].sort() }); case 'order': return v.join(' → '); case 'match': return q.pairs.map((p, i) => `${choiceText(p[0]) || '絵'} — ${v[i] == null ? '' : choiceText(q.pairs[v[i]][1]) || '絵'}`).join('、'); case 'kanji-write': return ''; default: return String(v); }
}
function memoPad(d) {
  const cv = $(d, 'canvas'); let g = null, p = null;
  const setup = () => { if (!d.open || g) return; const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1; cv.width = r.width * k; cv.height = r.height * k; g = cv.getContext('2d'); g.scale(k, k); g.lineWidth = 2.6; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#1d2b4f'; };
  d.addEventListener('toggle', setup); const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.onpointerdown = e => { if (!g) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); p = at(e); }; cv.onpointermove = e => { if (!p) return; const n = at(e); g.beginPath(); g.moveTo(...p); g.lineTo(...n); g.stroke(); p = n; }; cv.onpointerup = cv.onpointercancel = () => { p = null; };
  for (const t of ['touchstart', 'touchmove']) cv.addEventListener(t, e => e.preventDefault(), { passive: false });
  $(d, '[data-wipe]').onclick = () => g?.clearRect(0, 0, cv.width, cv.height);
}

return { freePlan, LESSON, bonusName, lessonColor, lessonTitle, halfway, goalDots, coinFull, coinNote, stepName, stepColor };
})();
const mjs_ui_home_js = (() => {
// 子どもの選択、ホーム、教科と単元、漢字の練習。
const { book, app, store, save, emit, view, go, L, low, $, acts, loadKid, loadStrokes, today, toast } = mjs_ui_app_js;
const { mascot, ICON, coin, COLORS, top } = mjs_ui_art_js;
const { fx, battle, kingCard, omake, omakeCard, racePlan, facePic } = mjs_ui_battle_js;
const { foeFor, heroFor, heroInfo, teamFor } = mjs_core_hero_js;
const { rankCard } = mjs_ui_rank_js;
const { goldCard } = mjs_ui_gold_js;
const { CAST, FOE_NAME } = mjs_core_story_js;
const { SUBJECTS, subjectsFor } = mjs_core_content_js;
const { renderText, esc } = mjs_core_text_js;
const { nextLesson, lessonMinutes, goalState, monthMap, activeUnit } = mjs_core_path_js;
const { isFinished, unitProgress, peekUnit } = mjs_core_progress_js;
const { addDays, gradeOf, parseDay } = mjs_core_dates_js;
const { freePlan, halfway, goalDots, coinNote, LESSON, lessonColor, lessonTitle } = mjs_ui_play_js;
const { PARENTS } = mjs_core_log_js;
const { makeWriter } = mjs_ui_writer_js;

view('who', el => {
  el.innerHTML = `<div class="page center"><div class="logo">${mascot('smile', 'sky')}<h1>かしこ<span>イージー</span></h1></div><p class="lead">だれが つかう？</p><div class="whos">${store.state.kids.map(k => `<button class="who" data-act="pick" data-id="${esc(k.id)}" style="--c:${COLORS[k.color][0]};--s:${COLORS[k.color][1]}">${mascot('smile', k.color)}<b>${esc(k.name)}</b><small>小${gradeOf(k, today())}</small></button>`).join('')}</div><button class="btn ghost" data-act="parent">${ICON.people}おうちの人</button>${store.volatile || book.volatile ? '<p class="warn">この開き方では記録が残りません（ためし用）。</p>' : ''}</div>`;
  acts(el, { pick: async b => { await loadKid(store.state.kids.find(k => k.id === b.dataset.id)); go('home'); }, parent: () => go('pin') });
});

view('home', el => {
  const kid = app.kid, half = halfway(), plan = half || nextLesson(kid, app.content), g = goalState(kid, today(), app.grade), map = monthMap(kid, app.content, today());
  const mon = (parseDay(today()).getDay() + 6) % 7, week = Array.from({ length: 7 }, (_, i) => addDays(today(), i - mon));
  const seen = new Set(store.state.seen || []), back = book.log.events(kid.id).filter(e => e.type === 'mark' && !seen.has(e.id));
  const subs = subjectsFor(app.grade).map(s => ({ s, m: SUBJECTS[s], list: app.content.units.filter(u => u.subject === s && u.ready), u: activeUnit(kid, app.content, s, today()) }));
  el.innerHTML = `<header class="hometop"><button class="kidbtn" data-act="who" aria-label="${L('ひとを かえる', '人をかえる')}">${mascot('smile', kid.color)}<span><b>${esc(kid.name)}</b><small>${L('かえる', '人をかえる')}</small></span></button><span class="purse big">${coin}<b>${kid.coins}</b><small>${L('まい', '枚')}</small></span></header>
  <div class="page homegrid"><section class="today${g.reached ? ' reached' : ''}"><div class="thead"><div><h1>${g.reached ? L('きょうの もくひょう たっせい！', '今日の目標、達成！') : L('きょうの がくしゅう', '今日の学習')}</h1><p>${!plan ? L('もんだいを じゅんびちゅうだよ。', '問題を準備中です。') : g.reached ? L('おしまいで いいよ。もっと やっても いいよ。', '終わりにしてOK。もっとやってもいいよ。') : L(`もくひょうまで あと ${g.left}かい`, `目標まであと${g.left}回`)}</p></div>${fx() && plan ? '' : mascot(g.reached ? 'cheer' : 'smile', kid.color)}</div>
    ${fx() && plan ? `${battle(kid, { hero: heroFor(plan.les.s, plan.les.b), foe: foeFor(kid, plan.les) })}<p class="foename">${L(`あいては ${FOE_NAME[foeFor(kid, plan.les)]}`, `相手は ${FOE_NAME[foeFor(kid, plan.les)]}`)}</p>` : ''}
    ${plan ? `${goalDots(g)}<div class="nextl" style="--c:${lessonColor(plan.les).c};--s:${lessonColor(plan.les).soft}"><span class="node">${LESSON[plan.les.k][1]}</span><span class="tl"><small>${plan.les.s ? `${L(SUBJECTS[plan.les.s].g, SUBJECTS[plan.les.s].n)}　` : ''}${LESSON[plan.les.k][0]}</small><b>${lessonTitle(plan.les)}</b><small class="mn">${L('だいたい', '約')} ${lessonMinutes(plan, app.content)}${L('ぷん', '分')}</small></span></div>
    <button class="btn main big go" data-act="start">${half ? L('つづきから', '続きから') : g.reached ? L('もう1かい', 'もう1回') : L('はじめる', '始める')}</button>${coinNote()}` : ''}${g.reached ? omakeCard(kid) : ''}
    ${map.subs.length ? `<button class="mapbtn" data-act="map">${ICON.map}<span><b>${map.month}${L('がつの マップ', '月のマップ')}</b><small>${map.left ? L(`こんげつは あと ${map.left}かい`, `今月はあと${map.left}回`) : L('こんげつの ぶんは ぜんぶ おわったよ！', '今月の分は全部終わったよ！')}</small><span class="track"><i style="width:${map.total ? map.n / map.total * 100 : 100}%"></i></span></span></button>` : ''}
    <ul class="week" aria-label="${L('こんしゅう', '今週')}">${week.map((k, i) => `<li class="${kid.days[k]?.done ? 'st' : kid.days[k]?.n ? 'half' : ''}${i === mon ? ' td' : ''}"><small>${'月火水木金土日'[i]}</small><i>${kid.days[k]?.done ? ICON.check : ''}</i></li>`).join('')}</ul></section>
  <section class="side"><button class="card heroes" data-act="heroes"><span class="pics">${teamFor(app.grade).slice(0, 3).map(id => facePic(id, heroInfo(kid, id).stage)).join('')}</span><span><b>${L('ヒーローを そだてる', 'ヒーローを育てる')}</b><small>${L(`${CAST[teamFor(app.grade)[0]].n} Lv ${heroInfo(kid, teamFor(app.grade)[0]).lv}`, `Lv ${Math.max(...teamFor(app.grade).map(id => heroInfo(kid, id).lv))}まで育ったよ`)}</small></span></button>${goldCard(kid)}${rankCard(kid)}${back.length ? `<button class="card letter" data-act="letters">${mascot('cheer', kid.color)}<span><b>${L('おうちの ひとから へんじが あるよ', 'おうちの人から返事があります')}</b><small>${back.length}${L('つ', '件')}</small></span></button>` : ''}
    <h2>${L('じゆうに やる', '自由にやる')}</h2><div class="subs">${subs.map(({ s, m, list, u }) => { const p = list.length ? list.reduce((t, x) => t + unitProgress(kid, app.content.unit(x.unitId)), 0) / list.length : 0; return `<button class="sub" data-act="sub" data-s="${s}" ${list.length ? '' : 'disabled'} style="--c:${m.c};--s:${m.soft}"><span class="sic">${m.i}</span><span class="st"><b>${L(m.g, m.n)}</b><small>${u ? renderText(u.title) : L('じゅんびちゅう', '準備中')}</small><span class="track"><i style="width:${Math.round(p * 100)}%"></i></span></span></button>`; }).join('')}
    <button class="sub" data-act="kanji" style="--c:#c2410c;--s:#ffe9d9"><span class="sic">${low() ? 'あ' : '漢'}</span><span class="st"><b>${L('かきじゅん', '書き順')}</b><small>${L('かんじ・ひらがな・カタカナ', '好きな漢字を選んで練習')}</small></span></button></div>${fx() ? kingCard(kid) : ''}</section></div>`;
  el.querySelector('[data-omake]')?.addEventListener('click', () => omake(kid));
  acts(el, { heroes: () => go('heroes'), rank: () => go('rank'), gold: () => go('gold'), race: () => { const p = racePlan(kid); if (p) go('play', { plan: p }); }, who: () => go('who'), start: () => go('play', half ? { plan: half } : {}), map: () => go('map'), sub: b => go('subject', { s: b.dataset.s }), kanji: () => go('kanji'), letters: () => go('letters') });
});
view('letters', el => {
  const kid = app.kid, marks = book.log.events(kid.id).filter(e => e.type === 'mark'), list = marks.slice(-20).reverse().map(m => ({ m, a: book.log.get(m.ref) })).filter(x => x.a);
  el.innerHTML = `${top(L('おうちの ひとから', 'おうちの人から'))}<div class="page narrow">${list.map(({ m, a }) => `<article class="card fr"><p class="small">${renderText(a.q.prompt)}</p><p class="mine">${esc(a.said || '')}</p><p class="mk"><small>${PARENTS[m.who]}より</small> <b>${{ a: '◎', b: '○', c: '△' }[m.mark]}</b> ${esc(m.text || { a: L('とても いいね！', 'とてもよく書けています'), b: L('いいね！', 'よく書けています'), c: L('もういちど かいてみよう', 'もう一度書いてみよう') }[m.mark])}</p></article>`).join('')}</div>`;
  store.state.seen = [...new Set([...(store.state.seen || []), ...marks.map(m => m.id)])].slice(-400); save(); acts(el, { back: () => go('home') });
});
view('subject', (el, { s }) => {
  const kid = app.kid, m = SUBJECTS[s], cur = activeUnit(kid, app.content, s, today()), list = app.content.units.filter(u => u.subject === s && u.ready);
  el.innerHTML = `${top(L(m.g, m.n))}<div class="page narrow"><ul class="units" style="--c:${m.c};--s:${m.soft}">${list.map(u => { const x = app.content.unit(u.unitId), fin = isFinished(kid, x), p = unitProgress(kid, x); return `<li><button data-act="unit" data-u="${u.unitId}" class="${u.unitId === cur?.unitId ? 'cur' : ''}"><span class="ring" style="--p:${p * 100}">${fin ? ICON.crown : `${Math.round(p * 100)}%`}</span><span><b>${renderText(u.title)}</b><small>${u.unitId === cur?.unitId ? L('いま ここ', '今ここ') : ''}${u.grade !== app.grade ? `　小${u.grade}` : ''}</small></span></button></li>`; }).join('')}</ul></div>`;
  acts(el, { back: () => go('home'), unit: b => go('unit', { id: b.dataset.u }) }); el.querySelector('.cur')?.scrollIntoView({ block: 'center' });
});
view('unit', (el, { id }) => {
  const kid = app.kid, u = app.content.unit(id), m = SUBJECTS[u.subject], st = peekUnit(kid, id), best = Math.max(-1, ...st.tests.map(t => t.score / t.total)), back = () => go('unit', { id });
  el.innerHTML = `${top(renderText(u.title))}<div class="page narrow unitpage" style="--c:${m.c};--s:${m.soft}"><div class="center">${mascot(isFinished(kid, u) ? 'cheer' : 'smile', kid.color)}<p class="stars" aria-label="${L('むずかしさ', '難しさ')} ${st.level}">${[1, 2, 3].map(i => `<i class="${i <= st.level ? 'on' : ''}">★</i>`).join('')}</p><p>${L('いまの むずかしさ', '今の難しさ')}：${['', L('きほん', '基本'), L('ふつう', '標準'), L('チャレンジ', '応用')][st.level]}</p></div>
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
const { app, view, go, L, acts, today } = mjs_ui_app_js;
const { mascot, ICON, top } = mjs_ui_art_js;
const { SUBJECTS } = mjs_core_content_js;
const { renderText } = mjs_core_text_js;
const { monthMap, nodes } = mjs_core_path_js;
const { LESSON } = mjs_ui_play_js;

const ST = { done: ['おわった', '終わった'], open: ['できる', 'できる'], lock: ['まだ', 'まだ'] };
view('map', el => {
  const kid = app.kid, m = monthMap(kid, app.content, today());
  const node = (x, u) => { const [name, icon] = LESSON[x.k], label = `${name}　${L(...ST[x.st])}`; return x.st === 'open' ? `<li><button class="mn k-${x.k}" data-act="go" data-u="${u.unitId}" data-k="${x.k}" aria-label="${label}">${icon}</button></li>` : `<li><span class="mn ${x.st}" role="img" aria-label="${label}">${x.st === 'done' ? ICON.check : icon}</span></li>`; };
  el.innerHTML = `${top(`${m.month}${L('がつの マップ', '月のマップ')}`)}<div class="page maps"><section class="maphead"><div><h2>${m.left ? L(`こんげつは あと ${m.left}かい`, `今月はあと${m.left}回`) : L('こんげつの ぶん、ぜんぶ おわり！', '今月の分、全部終わり！')}</h2><span class="track" role="progressbar" aria-valuenow="${m.n}" aria-valuemax="${m.total}" aria-label="${L('こんげつの すすみぐあい', '今月の進み具合')}"><i style="width:${m.total ? m.n / m.total * 100 : 100}%"></i></span><p class="small">${m.left ? L(`${m.total}かいの うち ${m.n}かい おわったよ。`, `${m.total}回のうち${m.n}回終わった。`) : L('ここからは ボーナス。にがてな もんだいや けいさんが でるよ。', 'ここからはボーナス。苦手の復習や計算、漢字が出るよ。')}</p></div>${mascot(m.left ? 'smile' : 'cheer', kid.color)}</section>
    ${m.left ? '' : `<button class="btn main big wide" data-act="bonus">${ICON.gift}${L('ボーナスを やる', 'ボーナスをやる')}</button>`}
    <ul class="legend">${['learn', 'drill', 'challenge', 'test'].map(k => `<li><span>${LESSON[k][1]}</span>${LESSON[k][0]}</li>`).join('')}</ul><p class="small">${L('いろの ついた まるを おすと はじまるよ。「まなぶ」が おわると、「れんしゅう」と「ちょうせん」が ひらくよ。', '色のついた丸を押すと始まるよ。「まなぶ」が終わると、「れんしゅう」と「ちょうせん」が開くよ。')}</p>
    <div class="mapgrid">${m.subs.map(({ s, rows, left }) => { const c = SUBJECTS[s]; return `<section class="card msub" style="--c:${c.c};--s:${c.soft}"><h2><span class="sic">${c.i}</span>${L(c.g, c.n)}<small>${left ? L(`あと ${left}かい`, `あと${left}回`) : L('できた！', '完了！')}</small></h2>${rows.map(r => `<div class="munit"><h3>${renderText(r.unit.title)}</h3><ol class="mpath">${nodes(kid, r, today()).map(x => node(x, r.unit)).join('')}</ol></div>`).join('')}</section>`; }).join('')}</div></div>`;
  acts(el, { back: () => go('home'), go: b => go('play', { unit: b.dataset.u, kind: b.dataset.k }), bonus: () => go('play') });
});

return {  };
})();
const mjs_core_report_js = (() => {
// 親の画面に出すまとめ。どの端末でも、同じ記録からは同じものが出る。
const { replay, dayOf } = mjs_core_log_js;
const { dayKey, addDays } = mjs_core_dates_js;
const { TEST_PASS } = mjs_core_progress_js;
const { rankInfo } = mjs_core_rank_js;

function report(kidId, events, today = dayKey()) {
  const wins = [], rankDays = new Map(), exams = [], byId = new Map(), marks = new Map(), days = new Map(), before = new Map();
  const D = k => { if (!days.has(k)) days.set(k, { day: k, answers: [], sessions: new Map(), lessons: [], writes: [], tests: [] }); return days.get(k); };
  const kid = replay(kidId, events, (e, out, kid) => {
    const day = dayOf(e);
    if (e.type === 'end' && kid.rank) { const x = {}; for (const s of ['all', ...Object.keys(kid.rank.sub)]) { const i = rankInfo(kid, s, day); if (i.tier != null) x[s] = i.score; } if (Object.keys(x).length) rankDays.set(day, x); }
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
  let streak = 0; for (let d = kid.days[today]?.n ? today : addDays(today, -1); kid.days[d]?.n; d = addDays(d, -1)) streak++;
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
const { book, app, store, save, emit, addKid, connect, wipe, backupText, restore, parentOnly, view, go, $, acts, modal, toast, loadKid, today } = mjs_ui_app_js;
const { mascot, ICON, coin, COLORS } = mjs_ui_art_js;
const { SUBJECTS, subjectsFor } = mjs_core_content_js;
const { renderText, esc, plainText } = mjs_core_text_js;
const { hashPin } = mjs_core_store_js;
const { rate, weakUnits, dueKeys, isFinished } = mjs_core_progress_js;
const { nowSetting } = mjs_core_plan_js;
const { activeUnit, goalState, monthMap } = mjs_core_path_js;
const { addDays, entryForGrade, gradeOf, parseDay } = mjs_core_dates_js;
const { PARENTS, dayOf } = mjs_core_log_js;
const { rankInfo, rankAdvice, peekRank, TIER_NAME } = mjs_core_rank_js;
const { emblem, spark } = mjs_ui_rank_js;
const { goldPane, goldActs, waitCount } = mjs_ui_gold_js;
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

const hm = s => s >= 3600 ? `${Math.floor(s / 3600)}時間${Math.round(s % 3600 / 60)}分` : s && s < 60 ? `${Math.round(s)}秒` : `${Math.round(s / 60)}分`;
const pct = v => v.n ? `${Math.round(v.ok / v.n * 100)}%` : '—';
const MD = d => { const x = parseDay(d); return `${x.getMonth() + 1}月${x.getDate()}日（${'日月火水木金土'[x.getDay()]}）`; }, clock = e => { const d = new Date(e.at); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const unitName = id => { const u = app.index.units.find(u => u.unitId === id); return u ? renderText(u.title) : esc(id); };
const STAT = { goal: ['今日の目標まで', 'goal'], done: ['最後までやった', 'done'], part: ['途中まで', 'part'], free: ['自由な練習', 'free'], none: ['まだ', 'none'] };
const RES = { ok: ['○', '1回で正解'], hint: ['△', 'ヒントや答え直しで正解'], ng: ['×', 'まちがい'], free: ['文', '記述'] }, MK = { a: '◎', b: '○', c: '△' };
const KIND = { review: 'まちがい直し', unit: '単元の問題', test: 'まとめテスト', calc: '計算練習', kanji: '漢字練習', weak: '苦手の復習' };
const LES = { learn: 'まなぶ', drill: 'れんしゅう', challenge: 'ちょうせん', test: 'まとめテスト', bonus: 'ボーナス' }, BONUS = { weak: '苦手の復習', calc: '計算', kanji: '漢字' };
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
  const R = peekRank(kid), days = [...rep.rankDays.keys()].sort().slice(-60), subs = subjectsFor(g), ready = subs.filter(s => rankInfo(kid, s, T).tier != null);
  const row = s => { const i = rankInfo(kid, s, T), pts = days.map(d => rep.rankDays.get(d)[s]).filter(v => v != null); return `<li>${emblem(i.tier)}<div><b>${subN(s)}　${i.tier == null ? `はかり中（あと${i.measuring}${s === 'all' ? '教科' : '問'}）` : TIER_NAME[i.tier]}</b>${i.tier == null ? (i.again ? `<p class="small">新しい学年で、はかり直しています。前は${TIER_NAME[i.was]}でした。</p>` : '') : `<p class="small">${i.tier === 6 ? '一番上のランクです。' : i.score < i.tier * 100 ? `今の点は${TIER_NAME[i.tier]}の線より少し下です（すぐには下がりません）` : `${TIER_NAME[i.tier + 1]}まで、${Math.floor(i.at * 100)}%の所`}${i.down ? `・${sm(i.down)}に1段下がりました` : ''}</p>${spark(pts, s === 'all' ? '#5a6481' : SUBJECTS[s].c)}`}${s === 'all' ? '' : advice(kid, s, T, weak)}</div></li>`; };
  const log = R.log.slice(-12).reverse().map(x => `<li><span>${sm(x.day)}　${subN(x.s)}</span><b>${x.first ? `${TIER_NAME[x.to]}から始まり` : `${TIER_NAME[x.from]} → ${TIER_NAME[x.to]}`}</b></li>`).join('');
  const ex = rep.exams.filter(x => x.e.v != null).slice(-6).reverse().map(({ e }) => { const live = rep.exams.findLast(x => x.e.s === e.s).e === e; return `<li><span>${sm(e.d)}　${subN(e.s)}　${esc(e.name || '')}　偏差値 ${e.v}<small>（${PARENTS[e.who]}）</small></span>${live ? `<button class="btn" data-act="exoff" data-s="${e.s}">合わせるのをやめる</button>` : ''}</li>`; }).join('');
  return `<div class="card"><h2>ランク（学年のめやす）</h2><p class="small">ゴールドの始まり（グラフの点線）は「学年の標準の問題が、自分の力だけで6割できる」くらいです。このアプリの問題での目安で、ほかの子とくらべたものではありません。</p><ul class="rkl">${['all', ...subs].map(row).join('')}</ul><details><summary>ランクの決まり</summary><p class="small">難しい問題の正解ほど大きく上がり、やさしい問題のまちがいほど大きく下がります。やった量だけでは上がりません。ヒントを使った正解は、自分の力だけの正解には数えません。まちがい直し・記述・なぞり書きは数えません。下がるのは7日に1段までです。4月に学年が上がると、教科ごとに15問ではかり直します。</p></details></div>
    <div class="card"><h2>ランクの動き</h2>${log ? `<ul class="plain">${log}</ul>` : '<p class="small">まだありません。</p>'}<details class="exf"><summary>全国規模のテストの結果で合わせる</summary><p class="small">外のテストを受けたら、偏差値を入れてください。今のランクとの差の半分だけ、最大1段ぶん動かします（50をゴールドの始まりと見る、このアプリの決まりです）。次の学年まで続きます。</p>${ready.length ? `<label>教科<select class="ex-s">${ready.map(s => `<option value="${s}">${subN(s)}</option>`).join('')}</select></label><label>偏差値（20〜85）<input class="ex-v" inputmode="decimal" maxlength="4" autocomplete="off"></label><label>テストの名前（なくてもよい）<input class="ex-n" maxlength="30" autocomplete="off"></label><label>受けた日（空なら今日）<input class="ex-d" type="date"></label><div class="btns"><button class="btn main" data-act="exam">入れる</button></div>` : '<p class="small">教科のランクが決まってから入れられます。</p>'}${ex ? `<ul class="plain">${ex}</ul>` : ''}</details></div>`;
}
const syncLine = () => { const s = book.sync.status(); return !s.on ? 'ほかの端末とは、まだつないでいません。' : s.error ? `つながりません（${esc(s.error)}）。まだ送っていない記録 ${s.unsent}件は、つながった時に送ります。` : s.unsent ? `送っていない記録が ${s.unsent}件あります。` : `そろっています（${s.last ? new Date(s.last).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : 'これから'}）。`; };

view('parent', async (el, { tab = 'look', id, day, only = false } = {}) => {
  const s = store.state; if (!s.viewer) return go('viewer'); id = s.kids.some(k => k.id === id) ? id : s.kids[0]?.id; const kid = s.kids.find(k => k.id === id); if (kid) await loadKid(kid); else if (tab !== 'data') tab = 'none';
  const g = kid && gradeOf(kid, today()), T = today(), rep = kid && report(kid.id, book.log.events(kid.id), T), again = (o = {}) => go('parent', { tab, id, day, only, ...o });
  const tabs = { look: 'がんばり', days: '記録', rate: '評価', gold: `ゴールド${kid && waitCount(kid) ? `（${waitCount(kid)}）` : ''}`, free: `記述${rep?.waiting.length ? `（${rep.waiting.length}）` : ''}`, set: '設定', data: '控え・同期' };
  el.innerHTML = `<header class="bar">${parentOnly ? '' : `<button class="round" data-act="back" aria-label="もどる">${ICON.back}</button>`}<h1>おうちの人</h1><button class="viewer" data-act="viewer" aria-label="見る人を変える"><b>${PARENTS[s.viewer]}</b><small>変える</small></button></header><div class="page">${kid ? `<div class="seg">${s.kids.map(k => `<button data-act="kid" data-id="${esc(k.id)}" aria-pressed="${k.id === id}">${esc(k.name)}（小${gradeOf(k, T)}）</button>`).join('')}</div>` : ''}<div class="tabs" role="tablist">${Object.entries(tabs).map(([k, t]) => `<button role="tab" data-act="tab" data-t="${k}" aria-selected="${k === tab}">${t}</button>`).join('')}</div><div class="pane"></div></div>`;
  $(el, '[aria-selected=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  const pane = $(el, '.pane'), last = n => Array.from({ length: n }, (_, i) => addDays(T, i - n + 1));
  if (tab === 'none') pane.innerHTML = `<div class="card"><h2>まだ記録が届いていません</h2><p>「控え・同期」で子どもの端末とつなぐか、控えを読み込んでください。</p><p class="small">${syncLine()}</p></div>`;
  else if (tab === 'look') {
    const d = kid.days[T] || { sec: 0, n: 0, ok: 0 }, mon = addDays(T, -((parseDay(T).getDay() + 6) % 7)), week = Array.from({ length: 7 }, (_, i) => addDays(mon, i)), w = rate(kid, week), d14 = last(14), map = monthMap(kid, app.content, T), gs = goalState(kid, T, g), max = Math.max(1200, ...d14.map(k => kid.days[k]?.sec || 0)), st = STAT[dayStatus(rep, T)];
    pane.innerHTML = `${waitCount(kid) ? `<button class="btn main wide" data-act="tab" data-t="gold">ゴールドの交換の申し込みが ${waitCount(kid)}件あります</button>` : ''}<div class="cols"><div class="card today2"><h2>今日　<span class="pill ${st[1]}">${st[0]}</span></h2><div class="nums"><div><b>${hm(d.sec)}</b><small>やった時間</small></div><div><b>${d.ok}<small> / ${d.n}問</small></b><small>1回で正解</small></div><div><b>${rep.streak}日</b><small>続いた日数</small></div></div><p>レッスン <b>${times(d) || '0回'}</b>${gs.reached ? '' : `・目標まであと${gs.left}回`}</p><h3>今日できるようになったこと</h3>${winList(rep.wins.filter(x => x.day === T))}${d.n ? `<button class="btn" data-act="day" data-d="${T}">今日の問題と答えを見る</button>` : ''}</div>
      <div class="card"><h2>今週（${MD(mon).replace(/（.*/, '')}から）</h2><div class="nums"><div><b>${hm(w.sec)}</b><small>やった時間</small></div><div><b>${w.active}日</b><small>学習した日</small></div><div><b>${pct(w)}</b><small>1回での正答率</small></div></div><p>レッスン <b>${w.les}回</b></p><ul class="week">${week.map((k, i) => `<li class="${{ goal: 'st', done: 'st', part: 'half', free: 'half', none: '' }[dayStatus(rep, k)]}${k === T ? ' td' : ''}"><small>${'月火水木金土日'[i]}</small><i>${/goal|done/.test(dayStatus(rep, k)) ? ICON.check : ''}</i></li>`).join('')}</ul><h3>今週できるようになったこと</h3>${winList(rep.wins.filter(x => x.day >= mon))}</div>
      <div class="card"><h2>${map.month}月の進み具合</h2><p><b>${map.n}</b> / ${map.total}回　${map.left ? `あと${map.left}回` : '今月の分は全部終わりました（続きはボーナス）'}</p>${map.subs.map(x => `<div class="prow"><span>${SUBJECTS[x.s].n}</span><span class="track"><i style="width:${x.total ? x.n / x.total * 100 : 100}%;background:${SUBJECTS[x.s].c}"></i></span><b>${x.n}</b><small>/ ${x.total}回</small></div>`).join('')}<p class="small">回数は、今月の単元の問題の数から決まります。1回は3〜5分の見こみです（計算の値で、子どもで測ったものではありません）。</p></div>
      <div class="card"><h2>毎日の学習時間（14日）</h2><div class="days">${d14.map(k => `<div title="${k} ${hm(kid.days[k]?.sec || 0)}"><span><i style="height:${(kid.days[k]?.sec || 0) / max * 100}%" class="${kid.days[k]?.done ? 'full' : ''}"></i></span><small>${parseDay(k).getDate()}</small></div>`).join('')}</div><p class="small">濃い色は、今日の目標まで（前の形の日は、最後まで）やった日。かしコインは今 ${kid.coins}枚。</p></div></div>`;
  } else if (tab === 'days' && day) {
    const D = rep.days.get(day), all = D?.answers || [], list = only ? all.filter(e => e.result !== 'ok') : all, dd = kid.days[day] || { sec: 0, n: 0, ok: 0 };
    pane.innerHTML = `<p><button class="btn" data-act="alldays">${ICON.back}日の一覧</button></p><h2>${MD(day)}　<span class="pill ${STAT[dayStatus(rep, day)][1]}">${STAT[dayStatus(rep, day)][0]}</span></h2><p>${hm(dd.sec)}、${dd.n}問中 ${dd.ok}問を1回で正解${dd.les ? `。レッスン ${times(dd)}` : ''}</p>${D?.sessions.size ? `<ul class="plain sess">${[...D.sessions.values()].map(x => { const l = (x.start || x.end).les; return `<li><span>${x.start ? clock(x.start) : '？'}〜${x.end ? clock(x.end) : ''}　${l ? lesName(l) : (x.start || x.end).daily ? 'きょうの学習' : '自由な練習'}</span><small>${x.end?.done ? '終わりまで' : '途中まで'}</small></li>`; }).join('')}</ul>` : ''}${D?.lessons.length ? `<p class="small">読んだ説明：${[...new Set(D.lessons.map(l => unitName(l.unitId)))].join('、')}</p>` : ''}${D?.tests.map(t => `<p><b>まとめテスト</b> ${unitName(t.unitId)}：${t.score} / ${t.total}</p>`).join('') || ''}
      <div class="seg sm"><button data-act="only" data-v="0" aria-pressed="${!only}">全部（${all.length}）</button><button data-act="only" data-v="1" aria-pressed="${only}">1回で正解しなかったもの（${all.filter(e => e.result !== 'ok').length}）</button></div><div class="items">${list.map(e => item(e, rep)).join('') || '<p class="card">問題の記録はありません。</p>'}</div>${D?.writes.length ? `<h2>自由な書き順練習</h2><div class="cards2">${D.writes.map(w => `<div class="card wcard">${inkHtml(w.ink || [])}<b>${esc(w.ch)}</b><small>${w.ok ? '○ 正しく書けた' : '△ まちがいあり'}</small></div>`).join('')}</div>` : ''}`;
  } else if (tab === 'days') {
    const ds = [...rep.days.keys()].filter(k => dayStatus(rep, k) !== 'none').sort().reverse().slice(0, 120);
    pane.innerHTML = ds.length ? `<ul class="units dayl">${ds.map(k => { const d = kid.days[k] || { sec: 0, n: 0, ok: 0 }, x = STAT[dayStatus(rep, k)]; return `<li><button data-act="day" data-d="${k}"><span><b>${MD(k)}</b><small>${d.les ? `${times(d)}・` : ''}${hm(d.sec)}・${d.n}問・1回で正解 ${pct(d)}</small></span><span class="pill ${x[1]}">${x[0]}</span></button></li>`; }).join('')}</ul>` : '<p class="card">まだ記録がありません。</p>';
  } else if (tab === 'rate') {
    const m = rate(kid, last(30)), weak = weakUnits(kid, app.content).slice(0, 6), us = Object.entries(kid.units).filter(([, u]) => u.n).sort((a, b) => (b[1].last || '') < (a[1].last || '') ? -1 : 1);
    pane.innerHTML = `<div class="cols">${rankPane(kid, rep, g, T, weakUnits(kid, app.content))}<div class="card"><h2>教科ごと（30日。1回での正答率）</h2>${subjectsFor(g).map(x => { const v = m.sub[x] || { n: 0, ok: 0 }; return `<div class="prow"><span>${SUBJECTS[x].n}</span><span class="track"><i style="width:${v.n ? v.ok / v.n * 100 : 0}%;background:${SUBJECTS[x].c}"></i></span><b>${pct(v)}</b><small>${v.n}問</small></div>`; }).join('')}</div>
      <div class="card"><h2>苦手な単元</h2>${weak.length ? `<ul class="plain">${weak.map(x => `<li><span>${SUBJECTS[x.unit.subject].n}：${renderText(x.unit.title)}</span><b>${Math.round(x.rate * 100)}%</b></li>`).join('')}</ul>` : '<p class="small">まだありません（5問以上やって、正答率75%より低い単元が出ます）。</p>'}<p class="small">まちがい直しを待っている問題：今日 ${dueKeys(kid, T).length}問、全部で ${Object.values(kid.q).filter(r => r.due).length}問。翌日に自動で出ます。</p></div>
      <div class="card"><h2>今の単元</h2><ul class="plain">${subjectsFor(g).map(x => { const u = activeUnit(kid, app.content, x, T); return `<li><span>${SUBJECTS[x].n}：${u ? renderText(u.title) : '準備中'}</span></li>`; }).join('')}</ul></div>
      <div class="card"><h2>単元ごと（やった順）</h2>${us.length ? `<ul class="plain">${us.map(([uid, u]) => { const c = app.content.unit(uid), t = u.tests.reduce((a, t) => t.total && t.score / t.total > (a ? a.score / a.total : -1) ? t : a, null); return `<li><div>${c ? SUBJECTS[c.subject].n + '：' : ''}${unitName(uid)}<br><small>${u.n}問・今の難しさ ${['', '基本', '標準', '応用'][u.level]}${t ? `・テスト最高 ${t.score}/${t.total}` : ''}${c && isFinished(kid, c) ? '・終わった' : ''}</small></div><b>${pct(u)}</b></li>`; }).join('')}</ul>` : '<p class="small">まだありません。</p>'}</div></div>`;
  } else if (tab === 'gold') pane.innerHTML = goldPane(kid);
  else if (tab === 'free') {
    const seen = rep.free.filter(e => rep.marks.has(e.id)).slice(0, 40);
    pane.innerHTML = `<h2>まだ評価していない記述（${rep.waiting.length}）</h2><div class="items">${rep.waiting.map(e => `<p class="small">${MD(dayOf(e))}</p>${item(e, rep, true)}`).join('') || '<p class="card">ありません。</p>'}</div><h2>評価した記述</h2><p class="small">もう1人の評価を見たり、自分の評価を足したりできます。</p><div class="items">${seen.map(e => `<p class="small">${MD(dayOf(e))}</p>${item(e, rep)}`).join('') || '<p class="card">まだありません。</p>'}</div>`;
  } else if (tab === 'set') {
    const c = kid.settings; pane.innerHTML = `<div class="cols"><div class="card"><h2>学校の進み具合（今ここ）</h2><p class="small">ふだんは月に合わせて自動で選びます。学校とずれている時だけ、今習っている単元を選んでください。その後のずれも自動で続きます。</p>${subjectsFor(g).map(x => `<label class="row">${SUBJECTS[x].n}<select data-now="${x}"><option value="">自動（月に合わせる）</option>${app.content.units.filter(u => u.subject === x).map(u => `<option value="${u.unitId}" ${c.now[x]?.unitId === u.unitId ? 'selected' : ''}>${u.grade !== g ? `小${u.grade} ` : ''}${esc(plainText(u.title))}${u.ready ? '' : '（準備中）'}</option>`).join('')}</select></label>`).join('')}</div>
      <div class="card"><h2>先取り</h2>${subjectsFor(g).map(x => `<div class="row"><span>${SUBJECTS[x].n}</span><div class="seg sm">${[[0, '学校と同じ'], [1, '1か月'], [4, '1学期']].map(([n, t]) => `<button data-act="ahead" data-s="${x}" data-n="${n}" aria-pressed="${(c.ahead[x] || 0) === n}">${t}</button>`).join('')}</div></div>`).join('')}</div>
      <div class="card"><h2>かしコイン ${coin} ${kid.coins}枚</h2><p class="small">レッスンを1回終えると1〜5枚。1回で正解した分と、まちがえた後に直せた分で決まります。${kid.hero?.spent ? `これまでにヒーローの強化で${kid.hero.spent}枚使いました。` : ''}1日の上限：</p><div class="seg sm">${[10, 20, 30].map(n => `<button data-act="cap" data-n="${n}" aria-pressed="${c.coinCap === n}">${n}枚</button>`).join('')}</div><p class="small">使い道は、ヒーローの見た目とわざの強化です。強くなっても問題は変わりません。</p><h2>ヒーローのたたかい</h2><p class="small">正解した時の1秒以内の演出、おまけシーン、ホウルガ王の挑戦をまとめて出すか選べます。</p><div class="seg sm">${[[true, '出す'], [false, '出さない']].map(([v, t]) => `<button data-act="bat" data-v="${v}" aria-pressed="${(c.battle !== false) === v}">${t}</button>`).join('')}</div><h2>音</h2><div class="seg sm">${[[true, '出す'], [false, '出さない']].map(([v, t]) => `<button data-act="snd" data-v="${v}" aria-pressed="${(c.sound !== false) === v}">効果音を${t}</button>`).join('')}</div></div>
      <div class="card"><h2>名前と学年</h2>${kidForm({ name: kid.name, grade: g, color: kid.color }, 0)}<div class="btns"><button class="btn main" data-act="ren">変える</button><button class="btn danger" data-act="del">この子を外す</button></div></div></div><p class="small">ここで変えたことは、つないである全部の端末に届きます。</p>`;
    pane.querySelectorAll('[data-now]').forEach(x => { x.onchange = () => { emit(kid, 'set', { k: 'now.' + x.dataset.now, v: nowSetting(kid, app.content.units.find(u => u.unitId === x.value), T), who: s.viewer }); toast('変えました'); }; });
  } else {
    pane.innerHTML = `<div class="cols"><div class="card"><h2>ほかの端末とつなぐ</h2><p class="syncline">${syncLine()}</p>${linkForm()}<div class="btns"><button class="btn main" data-act="link">${s.link ? 'つなぎ直す' : 'つなぐ'}</button>${s.link ? '<button class="btn" data-act="sync">今すぐそろえる</button><button class="btn" data-act="cut">つなぐのをやめる</button>' : ''}</div><p class="small">つなぐと、名前・問題と答え・評価が受け口に送られます。</p></div><div class="card"><h2>記録の控え</h2><p>${book.volatile ? '<b>この開き方では記録が残りません。</b>' : `この端末に ${book.log.size}件の記録があります。`}月に1回くらい、控えを書き出しておくと安心です。</p><p class="small">前に書き出した日：${s.exportedAt || 'まだ'}</p><div class="btns"><button class="btn main" data-act="exp">控えを書き出す</button><button class="btn" data-act="imp">控えを読み込む</button></div></div><div class="card"><h2>ホーム画面に追加（iPhone・iPad）</h2><p>Safari の共有ボタン →「ホーム画面に追加」。通信がなくても使えます。追加しないで長く開かないと、Safari が記録を消すことがあります。</p><p><b>親のスマホ</b>では <a href="oya.html">おうちの人だけの入口</a> を開いてから追加してください。</p></div>
      <div class="card"><h2>子どもを足す・暗証番号</h2><div class="btns"><button class="btn" data-act="add">子どもを足す</button></div><label>新しい暗証番号 ${digits()}</label><div class="btns"><button class="btn" data-act="pin">番号を変える</button></div><h2>この端末から消す</h2><div class="btns"><button class="btn danger" data-act="wipe">この端末の記録を全部消す</button></div></div><div class="card"><h2>このアプリについて</h2><p class="small">書き順のデータ：<a href="https://kanjivg.tagaini.net/" target="_blank" rel="noopener">KanjiVG</a> © Ulrich Apel、<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA 3.0</a>。使う字だけを取り出し、座標を丸めています。取り出したデータも同じ条件です。</p><p class="small">問題・プログラムと、敵や図の絵は、このアプリのために作ったものです。ヒーロー、ホウルガ王、ドクター・モヤンの絵は、画像生成 AI（Higgsfield）で作り、背景をぬいて一部を直したものです。敵のロボット、背景、ランクの印、コイン、宝箱、アプリのアイコンは、画像生成 AI（FLUX.2 klein）で作りました。読み上げは端末の声を使います。</p></div></div>`;
  }
  acts(el, { ...(tab === 'gold' ? goldActs(kid, pane, again) : {}),
    back: () => go('who'), viewer: () => go('viewer'), kid: b => again({ id: b.dataset.id, day: undefined }), tab: b => again({ tab: b.dataset.t, day: undefined }), day: b => go('parent', { tab: 'days', id, day: b.dataset.d }), alldays: () => again({ day: undefined }), only: b => again({ only: b.dataset.v === '1' }), exp: exportFile, imp: importFile,
    mark: b => { const f = b.closest('[data-ref]'), a = book.log.get(f.dataset.ref), y = scrollY; emit(kid, 'mark', { ref: a.id, key: a.key, who: s.viewer, mark: b.dataset.m, text: $(f, '.cm').value.trim() }); again().then(() => scrollTo(0, y)); toast('評価を残しました'); },
    exam: () => { const v = Number($(pane, '.ex-v').value.normalize('NFKC').trim() || NaN), d = $(pane, '.ex-d').value || T, x = $(pane, '.ex-s').value; if (!(v >= 20 && v <= 85)) return toast('偏差値は20〜85で入れてください'); if (d > T) return toast('受けた日が先の日付です'); const r = emit(kid, 'exam', { s: x, v, d, name: $(pane, '.ex-n').value.trim() || undefined, who: s.viewer }); again(); toast(r.void ? 'まだランクが決まっていません' : '入れました。次の学習の終わりにランクへ出ます'); },
    exoff: b => { emit(kid, 'exam', { s: b.dataset.s, v: null, d: T, who: s.viewer }); again(); toast('合わせるのをやめました'); },
    ahead: b => { emit(kid, 'set', { k: 'ahead.' + b.dataset.s, v: +b.dataset.n, who: s.viewer }); again(); }, cap: b => { emit(kid, 'set', { k: 'coinCap', v: +b.dataset.n, who: s.viewer }); again(); }, bat: b => { emit(kid, 'set', { k: 'battle', v: b.dataset.v === 'true', who: s.viewer }); again(); }, snd: b => { emit(kid, 'set', { k: 'sound', v: b.dataset.v === 'true', who: s.viewer }); again(); },
    ren: () => { const f = readForm($(pane, '.kidform')); if (!f.name) return toast('名前を入れてください'); emit(kid, 'kid', { name: f.name, color: f.color, entry: f.grade === g ? kid.entry : entryForGrade(f.grade, T) }); toast('変えました'); again(); },
    del: async () => { if (await modal(`<h2>「${esc(kid.name)}」を外しますか？</h2><p>つないである全部の端末で、一覧から消えます。元に戻せません。記録の中身は記録帳に残ります。</p>`, [{ t: 'やめる', v: false, cls: 'main' }, { t: '外す', v: true, cls: 'danger' }])) { emit(kid, 'kid', { gone: true }); s.kids = s.kids.filter(k => k !== kid); app.kid = null; save(); s.kids.length || parentOnly ? go('parent') : go('setup'); } },
    add: () => { const k = addKid({ name: `${s.kids.length + 1}人目`, color: 'leaf', entry: entryForGrade(1, T) }); go('parent', { tab: 'set', id: k.id }); },
    pin: () => { const v = $(pane, '.pinbox').value; if (!/^\d{4}$/.test(v)) return toast('4けたの数字を入れてください'); setPin(v); save(); $(pane, '.pinbox').value = ''; toast('番号を変えました'); },
    link: async () => { if (await doLink(pane)) go('parent', { tab: s.kids.length ? 'data' : 'look' }); }, sync: async () => { await book.sync.run(); again(); }, cut: async () => { await connect(null); again(); },
    wipe: async () => { if (await modal(`<h2>この端末の記録を全部消しますか？</h2><p>名前・記録・暗証番号・つなぐ設定が、この端末から消えます。元に戻せません。${book.sync.status().on ? 'ほかの端末と受け口の記録は残ります。' : '控えがなければ、記録はなくなります。'}</p>`, [{ t: 'やめる', v: false, cls: 'main' }, { t: '全部消す', v: true, cls: 'danger' }])) { await wipe(); location.reload(); } },
  });
});

return { exportFile };
})();
const mjs_ui_main_js = (() => {
const { book, store, go, app, getData, loadKid, openBook, parentOnly } = mjs_ui_app_js;





function boot() { app.kid = null; const s = store.state; go(parentOnly ? (s.viewer ? 'pin' : s.pin ? 'pin' : 'osetup') : s.kids.length ? 'who' : 'setup'); }
if (store.recovered) console.warn('記録がこわれていたので、1つ前の控えから戻しました');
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
