'use strict';
/* Integration: boots server on a temp data file, simulates friends joining,
   marking days, leaderboard maths, token protection, catch-up, bonus, CSV. */
const { spawn } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
const PORT = 3217, BASE = `http://127.0.0.1:${PORT}`;
const dataFile = path.join(os.tmpdir(), 'savings-test-' + Date.now() + '.json');
let passed = 0, failed = 0;
function check(name, cond) { if (cond) { passed++; console.log('  ✓', name); } else { failed++; console.log('  ✗ FAIL:', name); } }
async function call(method, p, body, token) {
  const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
(async () => {
  const srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DATA_FILE: dataFile, DATABASE_URL: '' }, stdio: 'pipe' });
  try {
    for (let i = 0; i < 50; i++) { try { const r = await fetch(BASE + '/health'); if (r.ok) break; } catch {} await new Promise(r => setTimeout(r, 200)); }

    const health = await call('GET', '/health');
    check('health ok', health.json && health.json.ok === true);
    const home = await fetch(BASE + '/'); const homeText = await home.text();
    check('homepage serves challenge', home.ok && homeText.includes('365-Day Savings Challenge'));
    check('invite UI present with link field', homeText.includes('siteLink') && homeText.includes('WhatsApp'));

    // Use a start date 29 days ago (IST-agnostic: server computes today IST; use UTC date minus 28d, tolerate +-1 via catch-up checks below)
    const start = new Date(Date.now() - 28 * 86400000).toISOString().slice(0, 10);
    const a = await call('POST', '/api/join', { name: 'Revanth', mode: 'classic', multiplier: 1, startDate: start, goal: 'Bike' });
    check('join classic returns token', a.status === 200 && !!a.json.token);
    const b = await call('POST', '/api/join', { name: 'Friend', mode: 'reverse', multiplier: 1, startDate: start });
    check('join reverse returns token', b.status === 200 && !!b.json.token);
    const bad = await call('POST', '/api/join', { name: 'X' });
    check('short name rejected', bad.status === 400);

    // Revanth marks days 1..29 (advance marking allowed) => 435
    for (let d = 1; d <= 29; d++) await call('POST', '/api/mark', { day: d, marked: true }, a.json.token);
    let me = (await call('GET', '/api/me', null, a.json.token)).json.me;
    check('classic 29 days = ₹435', me.stats.saved === 435 && me.stats.daysDone === 29);
    // Friend marks reverse days 1..20 => 7110
    for (let d = 1; d <= 20; d++) await call('POST', '/api/mark', { day: d, marked: true, note: 'upi' }, b.json.token);
    me = (await call('GET', '/api/me', null, b.json.token)).json.me;
    check('reverse 20 days = ₹7,110', me.stats.saved === 7110);

    const st = (await call('GET', '/api/state')).json;
    check('leaderboard has 2 people', st.leaderboard.length === 2);
    check('reverse friend ranks #1 by %', st.leaderboard[0].name === 'Friend' && st.leaderboard[0].rank === 1);
    check('group total 7545', st.groupTotal === 7545);
    check('leaderboard hides notes/tokens', !JSON.stringify(st).includes('upi') && !JSON.stringify(st).includes(a.json.token));

    // token protection
    const noTok = await call('POST', '/api/mark', { day: 30, marked: true });
    check('mark without token rejected 401', noTok.status === 401);
    const wrongTok = await call('POST', '/api/mark', { day: 30, marked: true }, 'not-a-real-token');
    check('mark with wrong token rejected 401', wrongTok.status === 401);
    const badDay = await call('POST', '/api/mark', { day: 366, marked: true }, a.json.token);
    check('day 366 rejected', badDay.status === 400);

    // recovery with same token (new device)
    const rec = await call('POST', '/api/recover', {}, a.json.token);
    check('recovery key restores tracker', rec.status === 200 && rec.json.me.name === 'Revanth' && rec.json.me.stats.saved === 435);

    // saved days are locked: unmark is rejected; catch-up marks any missed count
    const un = await call('POST', '/api/mark', { day: 5, marked: false }, a.json.token);
    check('unmark rejected (locked)', un.status === 400);
    const cu = await call('POST', '/api/catchup', {}, a.json.token);
    check('catch-up marks missed days', cu.status === 200 && cu.json.caughtUpDays >= 0);
    me = (await call('GET', '/api/me', null, a.json.token)).json.me;
    check('no missed days after catch-up', me.stats.missedDays.length === 0);

    // bonus
    const before = me.stats.saved;
    const bon = await call('POST', '/api/bonus', { amount: 500, note: 'extra' }, a.json.token);
    check('bonus adds ₹500', bon.json.me.stats.saved === before + 500);
    const badBonus = await call('POST', '/api/bonus', { amount: -5 }, a.json.token);
    check('negative bonus rejected', badBonus.status === 400);

    // plan edit + CSV + reset + leave
    const plan = await call('POST', '/api/plan', { multiplier: 2 }, b.json.token);
    check('plan edit multiplier 2x goal', plan.json.me.stats.goal === 133590);
    const csv = await call('GET', '/api/export.csv', null, a.json.token);
    check('CSV export has header + 365 rows', csv.text.startsWith('day,date,amount,saved,note') && csv.text.split('\n').length >= 366);
    const reset = await call('POST', '/api/reset', {}, b.json.token);
    check('reset clears progress', reset.json.me.stats.saved === 0 && reset.json.me.stats.daysDone === 0);
    const leave = await call('DELETE', '/api/me', null, b.json.token);
    check('leave deletes participant', leave.status === 200);
    const st2 = (await call('GET', '/api/state')).json;
    check('leaderboard back to 1 after leave', st2.leaderboard.length === 1);
  } finally {
    srv.kill(); try { fs.unlinkSync(dataFile); } catch {}
  }
  console.log(`\nIntegration: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
