'use strict';
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { Store } = require('./store');
const C = require('../lib/challenge');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h', index: 'index.html' }));

const store = new Store();
let state = { participants: {} };
const persist = () => store.save(state);

/* ---------- helpers ---------- */
const clean = (s, max) => String(s == null ? '' : s).replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, max);
const hashToken = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const newId = () => crypto.randomBytes(6).toString('hex');
const newToken = () => crypto.randomBytes(24).toString('base64url'); // recovery key too

function validPlan(body, base) {
  const mode = body.mode === 'reverse' ? 'reverse' : body.mode === 'classic' ? 'classic' : (base && base.mode);
  let multiplier = Number(body.multiplier);
  if (!Number.isFinite(multiplier) || multiplier <= 0 || multiplier > 1000) multiplier = base ? base.multiplier : NaN;
  multiplier = Math.round(multiplier * 100) / 100;
  const startDate = C.parseDate(body.startDate) ? body.startDate : (base && base.startDate);
  const goal = clean(body.goal != null ? body.goal : (base && base.goal), 60);
  if (!mode || !Number.isFinite(multiplier) || !startDate) return null;
  return { mode, multiplier, startDate, goal };
}
function auth(req, res) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!t) { res.status(401).json({ error: 'Join first, then try again.' }); return null; }
  const h = hashToken(t);
  const p = Object.values(state.participants).find(x => x.tokenHash === h);
  if (!p) { res.status(401).json({ error: 'This device key is not recognised. Use your recovery key to rejoin.' }); return null; }
  return p;
}
/* simple per-IP rate limit */
const hits = new Map();
function rateLimit(max, windowMs) {
  return (req, res, next) => {
    const key = req.ip + req.path, now = Date.now();
    const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
    if (arr.length >= max) return res.status(429).json({ error: 'Too many requests — wait a minute and try again.' });
    arr.push(now); hits.set(key, arr); next();
  };
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some(t => now - t < 3600000)) hits.delete(k); }, 600000).unref();

function ensureAdmin() {
  const ps = Object.values(state.participants);
  if (ps.length && !ps.some(x => x.isAdmin)) {
    ps.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))[0].isAdmin = true;
    persist();
  }
}
function publicRow(p, today) {
  const s = C.computeStats(p, today);
  return {
    id: p.id, name: p.name, isAdmin: !!p.isAdmin, mode: p.plan.mode, multiplier: p.plan.multiplier,
    goalName: p.plan.goal, saved: s.saved, goal: s.goal, percent: s.percent,
    daysDone: s.daysDone, currentStreak: s.currentStreak, bestStreak: s.bestStreak,
    last7Done: s.last7Done, last7Saved: s.last7Saved,
  };
}
function leaderboard(today) {
  const rows = Object.values(state.participants).map(p => publicRow(p, today));
  rows.sort((a, b) => b.percent - a.percent || b.saved - a.saved || b.daysDone - a.daysDone || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.rank = i + 1; r.badges = []; });
  if (rows.length) {
    if (rows[0].saved > 0) rows[0].badges.push('👑 Leader');
    const streakKing = [...rows].sort((a, b) => b.currentStreak - a.currentStreak)[0];
    if (streakKing.currentStreak >= 3) streakKing.badges.push('🔥 Streak King');
    const consistent = [...rows].sort((a, b) => b.last7Done - a.last7Done)[0];
    if (consistent.last7Done >= 3) consistent.badges.push('🎯 Most consistent this week');
  }
  return rows;
}
function mePayload(p, today) {
  const s = C.computeStats(p, today);
  const { cumulative, ...stats } = s;
  return {
    id: p.id, name: p.name, isAdmin: !!p.isAdmin, plan: p.plan, marks: p.marks, bonus: p.bonus,
    stats, cumulative: cumulative.filter((_, i) => i % 5 === 0 || i === C.DAYS - 1),
  };
}

/* ---------- routes ---------- */
app.get('/health', (req, res) => res.json({ ok: true, participants: Object.keys(state.participants).length }));

app.get('/api/state', (req, res) => {
  ensureAdmin();
  const today = C.todayIST();
  const rows = leaderboard(today);
  res.json({ today, leaderboard: rows, groupTotal: rows.reduce((s, r) => s + r.saved, 0), participants: rows.length });
});

app.post('/api/join', rateLimit(10, 3600000), (req, res) => {
  const name = clean(req.body.name, 40);
  if (name.length < 2) return res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
  const plan = validPlan(req.body, { mode: 'classic', multiplier: 1, startDate: '2027-01-01', goal: '' });
  if (!plan) return res.status(400).json({ error: 'Check your plan settings and try again.' });
  const token = newToken();
  const p = { id: newId(), name, tokenHash: hashToken(token), plan, marks: {}, bonus: [], createdAt: new Date().toISOString(), isAdmin: Object.keys(state.participants).length === 0 };
  state.participants[p.id] = p; persist();
  res.json({ token, me: mePayload(p, C.todayIST()) });
});

app.post('/api/admin/remove', rateLimit(30, 3600000), (req, res) => {
  ensureAdmin();
  const p = auth(req, res); if (!p) return;
  if (!p.isAdmin) return res.status(403).json({ error: 'Only the admin can remove members.' });
  const target = state.participants[String(req.body.id || '')];
  if (!target) return res.status(404).json({ error: 'Member not found.' });
  if (target.id === p.id) return res.status(400).json({ error: 'Admin cannot remove themselves here. Use Leave challenge instead.' });
  delete state.participants[target.id]; persist();
  res.json({ removed: target.id, name: target.name });
});

app.post('/api/recover', rateLimit(20, 3600000), (req, res) => {
  const p = auth(req, res); if (!p) return;
  res.json({ me: mePayload(p, C.todayIST()) });
});

app.get('/api/me', (req, res) => {
  const p = auth(req, res); if (!p) return;
  res.json({ me: mePayload(p, C.todayIST()) });
});

app.post('/api/mark', rateLimit(300, 3600000), (req, res) => {
  const p = auth(req, res); if (!p) return;
  const day = Number(req.body.day);
  if (!Number.isInteger(day) || day < 1 || day > C.DAYS) return res.status(400).json({ error: 'Day must be between 1 and 365.' });
  if (!req.body.marked) return res.status(400).json({ error: 'Saved days are locked and cannot be unmarked.' });
  const existing = p.marks[day] || {};
  p.marks[day] = { note: clean(req.body.note != null ? req.body.note : existing.note, 140), at: existing.at || new Date().toISOString() };
  persist();
  res.json({ me: mePayload(p, C.todayIST()) });
});

app.post('/api/catchup', rateLimit(60, 3600000), (req, res) => {
  const p = auth(req, res); if (!p) return;
  const s = C.computeStats(p, C.todayIST());
  for (const d of s.missedDays) p.marks[d] = { note: '', at: new Date().toISOString() };
  persist();
  res.json({ caughtUpDays: s.missedDays.length, caughtUpAmount: s.catchUpAmount, me: mePayload(p, C.todayIST()) });
});

app.post('/api/bonus', rateLimit(120, 3600000), (req, res) => {
  const p = auth(req, res); if (!p) return;
  const amount = Math.round(Number(req.body.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) return res.status(400).json({ error: 'Enter a bonus amount above ₹0.' });
  p.bonus.push({ amount, note: clean(req.body.note, 140), at: new Date().toISOString() });
  persist();
  res.json({ me: mePayload(p, C.todayIST()) });
});

app.post('/api/plan', rateLimit(60, 3600000), (req, res) => {
  const p = auth(req, res); if (!p) return;
  const name = req.body.name != null ? clean(req.body.name, 40) : p.name;
  if (name.length < 2) return res.status(400).json({ error: 'Name needs at least 2 characters.' });
  const plan = validPlan(req.body, p.plan);
  if (!plan) return res.status(400).json({ error: 'Check your plan settings and try again.' });
  p.name = name; p.plan = plan; persist();
  res.json({ me: mePayload(p, C.todayIST()) });
});

app.post('/api/reset', rateLimit(20, 3600000), (req, res) => {
  const p = auth(req, res); if (!p) return;
  p.marks = {}; p.bonus = []; persist();
  res.json({ me: mePayload(p, C.todayIST()) });
});

app.delete('/api/me', rateLimit(20, 3600000), (req, res) => {
  const p = auth(req, res); if (!p) return;
  delete state.participants[p.id]; persist();
  res.json({ ok: true });
});

app.get('/api/export.csv', (req, res) => {
  const p = auth(req, res); if (!p) return;
  const lines = ['day,date,amount,saved,note'];
  for (let d = 1; d <= C.DAYS; d++) {
    const m = p.marks[d];
    const note = m ? '"' + String(m.note || '').replace(/"/g, '""') + '"' : '';
    lines.push([d, C.dayDate(p.plan.startDate, d), C.amountForDay(d, p.plan.mode, p.plan.multiplier), m ? 'yes' : 'no', note].join(','));
  }
  for (const b of p.bonus) lines.push(['bonus', String(b.at).slice(0, 10), b.amount, 'yes', '"' + String(b.note || '').replace(/"/g, '""') + '"'].join(','));
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="365-savings-progress.csv"');
  res.send(lines.join('\n'));
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

async function start() {
  await store.init();
  const loaded = await store.load();
  if (loaded && loaded.participants) state = loaded;
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`365-Day Savings Challenge listening on ${port}`));
}
if (require.main === module) start().catch(e => { console.error(e); process.exit(1); });
module.exports = { app, start, _state: () => state };
