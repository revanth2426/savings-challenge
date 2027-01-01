'use strict';
const $ = id => document.getElementById(id);
const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const siteUrl = location.origin + location.pathname.replace(/index\.html$/, '');
let token = localStorage.getItem('savings365-token') || '';
let me = null, board = [], filter = 'all';

function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 3400); }
async function api(method, path, body) {
  const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Something went wrong — try again.');
  return data;
}
async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg || 'Copied ✓'); }
  catch { prompt('Copy this:', text); }
}

/* invite — URL always from location.origin, never hardcoded */
function inviteText() {
  const mine = me ? ` I have saved ${inr(me.stats.saved)} so far (${me.stats.daysDone}/365 days).` : '';
  return `Join my 365-Day Savings Challenge! 💰 Save ₹1 on day 1, growing daily — ₹66,795 saved in a year. We each track our own days and see everyone's progress on the leaderboard.${mine} Join here with just your name: ${siteUrl}`;
}
function refreshInvite() {
  $('siteLink').value = siteUrl;
  $('whatsappBtn').href = 'https://wa.me/?text=' + encodeURIComponent(inviteText());
}
$('copyLinkBtn').onclick = () => copyText(siteUrl, 'Link copied ✓ Send it to friends');
$('copyInviteBtn').onclick = () => copyText(inviteText(), 'Invite copied ✓ (link included)');
$('shareBtn').onclick = async () => {
  if (navigator.share) { try { await navigator.share({ title: '365-Day Savings Challenge', text: inviteText(), url: siteUrl }); } catch {} }
  else copyText(inviteText(), 'Invite copied ✓ (link included)');
};

/* confetti */
function confetti() {
  const c = $('confetti'), ctx = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const parts = Array.from({ length: 130 }, () => ({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * .4,
    vx: (Math.random() - .5) * 3, vy: 3 + Math.random() * 4, s: 5 + Math.random() * 7,
    col: ['#ffd166', '#2ee6a8', '#4cc9f0', '#ff5d8f', '#ffb703'][Math.floor(Math.random() * 5)], r: Math.random() * 6.28 }));
  const t0 = performance.now();
  (function frame(t) {
    ctx.clearRect(0, 0, c.width, c.height);
    for (const p of parts) { p.x += p.vx; p.y += p.vy; p.r += .08;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.col; ctx.fillRect(-p.s/2, -p.s/2, p.s, p.s * .6); ctx.restore(); }
    if (t - t0 < 2400) requestAnimationFrame(frame); else ctx.clearRect(0, 0, c.width, c.height);
  })(t0);
}

/* modal */
function modal(title, bodyHtml, actions) {
  $('modalTitle').textContent = title; $('modalBody').innerHTML = bodyHtml;
  const box = $('modalActions'); box.innerHTML = '';
  for (const a of actions) {
    const b = document.createElement('button'); b.className = 'btn small' + (a.cls ? ' ' + a.cls : ''); b.textContent = a.label;
    b.onclick = () => { if (!a.keep) $('modal').classList.add('hidden'); a.fn && a.fn(); };
    box.appendChild(b);
  }
  $('modal').classList.remove('hidden');
}
$('modal').addEventListener('click', e => { if (e.target === $('modal')) $('modal').classList.add('hidden'); });

/* join / recover */
$('joinMult').onchange = e => $('customMultWrap').classList.toggle('hidden', e.target.value !== 'custom');
$('joinBtn').onclick = async () => {
  const mult = $('joinMult').value === 'custom' ? Number($('joinMultCustom').value) : Number($('joinMult').value);
  try {
    const d = await api('POST', '/api/join', { name: $('joinName').value, mode: $('joinMode').value,
      multiplier: mult, startDate: $('joinStart').value, goal: $('joinGoal').value });
    token = d.token; localStorage.setItem('savings365-token', token); me = d.me;
    renderAll(); confetti();
    modal('🎉 You’re in, ' + me.name + '!',
      `<p class="muted">Save your <b>recovery key</b> now — it restores your tracker on a new phone. Keep it private, don’t share it.</p>
       <div class="linkrow"><input readonly value="${esc(token)}" id="keyShow"><button class="btn small" id="keyCopy">Copy key</button></div>`,
      [{ label: 'Done, start saving' }]);
    $('keyCopy').onclick = () => copyText(token, 'Recovery key copied ✓');
  } catch (e) { toast(e.message); }
};
$('recoverBtn').onclick = async () => {
  const key = $('recoverKey').value.trim(); if (!key) return toast('Paste your recovery key first.');
  token = key;
  try { const d = await api('POST', '/api/recover'); localStorage.setItem('savings365-token', token); me = d.me; renderAll(); toast('Welcome back, ' + me.name + ' 👋'); }
  catch (e) { token = ''; toast(e.message); }
};

/* rendering */
function dayAmount(d) { const base = me.plan.mode === 'reverse' ? 366 - d : d; return base * me.plan.multiplier; }
function dayDateStr(d) {
  const ms = Date.parse(me.plan.startDate + 'T00:00:00Z') + (d - 1) * 86400000;
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
function renderMe() {
  const joined = !!me;
  $('joinCard').classList.toggle('hidden', joined);
  $('meSection').classList.toggle('hidden', !joined);
  refreshInvite();
  if (!joined) return;
  const s = me.stats;
  const todayFmt = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
  if (s.todayNum < 1) {
    $('todayLine').textContent = `${todayFmt} · Challenge starts ${dayDateStr(1)} — Day 1 is coming!`;
    $('todayAmt').textContent = inr(dayAmount(1));
    $('markTodayBtn').textContent = '💰 Invest — choose any day'; $('markTodayBtn').className = 'btn big';
    $('markTodayBtn').onclick = () => investPicker(1);
  } else if (s.todayNum > 365) {
    $('todayLine').textContent = `${todayFmt} · Challenge complete 🎉`;
    $('todayAmt').textContent = inr(s.saved);
    $('markTodayBtn').textContent = '365 days done — well saved!'; $('markTodayBtn').className = 'btn big done'; $('markTodayBtn').onclick = null;
  } else {
    $('todayLine').textContent = s.todayDone
      ? `${todayFmt} · ✓ Invested today${s.todayInvested ? ' ' + inr(s.todayInvested) : ''} · Day ${s.todayNum} of 365`
      : `${todayFmt} · Day ${s.todayNum} of 365${me.plan.goal ? ' · 🎯 ' + me.plan.goal : ''}`;
    $('todayAmt').textContent = s.todayDone ? (s.todayInvested ? inr(s.todayInvested) : '✓ Done') : inr(s.todayAmount);
    if (s.todayDone) {
      $('markTodayBtn').textContent = '✓ Done for today — tap to invest more';
      $('markTodayBtn').className = 'btn big done';
      $('markTodayBtn').onclick = () => investPicker();
    } else {
      $('markTodayBtn').textContent = '💰 Invest today — choose any amount';
      $('markTodayBtn').className = 'btn big';
      $('markTodayBtn').onclick = () => investPicker(s.todayNum);
    }
  }
  $('paceLine').textContent = s.dueDay === 0 ? 'Plan starts soon — you can invest in advance.'
    : s.todayDone ? `🟢 Today's invest is done. Total saved is ${inr(Math.abs(s.paceDiff))} ${s.paceDiff >= 0 ? 'more' : 'less'} than the day-by-day plan — no problem, one invest a day is the target.`
    : `🟠 No invest yet today. Pick any amount above and mark it — that is enough for today.`;
  $('catchupRow').classList.toggle('hidden', s.missedDays.length === 0);
  if (s.missedDays.length) $('catchupBtn').textContent = `You missed ${s.missedDays.length} day(s) — tap to mark ${inr(s.catchUpAmount)} and catch up`;

  $('savedLine').textContent = `${inr(s.saved)} saved`;
  $('pctLine').textContent = `${s.percent}% of ${inr(s.goal)}`;
  $('barFill').style.width = s.percent + '%';
  const stats = [
    [s.daysDone + ' / 365', 'days done'], [inr(s.remaining), 'remaining'],
    ['🔥 ' + s.currentStreak, 'day streak'], ['🏅 ' + s.bestStreak, 'best streak'],
    [inr(s.last7Saved), 'saved last 7 days'], [inr(s.last30Saved), 'saved last 30 days'],
    [inr(s.bonusTotal), 'bonus saved'], [dayDateStr(365), 'finish date'],
    [s.forecastDate ? new Date(s.forecastDate + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—', 'forecast at this pace'],
  ];
  $('statGrid').innerHTML = stats.map(([v, l]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');
  $('badges').innerHTML =
    s.milestones.map(m => `<span class="badge${m.reached ? '' : ' off'}">${m.reached ? '🏆' : '🔒'} ${inr(m.amount)}</span>`).join('') +
    s.streakBadges.map(m => `<span class="badge${m.reached ? '' : ' off'}">${m.reached ? '🔥' : '🔒'} ${m.days}-day streak</span>`).join('');

  renderGrid(); renderCharts();
  $('editName').value = me.name; $('editGoal').value = me.plan.goal || '';
  $('editMode').value = me.plan.mode; $('editMult').value = me.plan.multiplier; $('editStart').value = me.plan.startDate;
  $('myKey').value = token;
}
/* Invest picker: choose any unmarked day, or a random one. One invest a day is the target. */
function investPicker(preselect) {
  const unmarked = [];
  for (let d = 1; d <= 365; d++) if (!me.marks[d]) unmarked.push(d);
  if (!unmarked.length) return toast('All 365 days done 🎉');
  let selected = unmarked.includes(preselect) ? preselect : unmarked[0];
  const body = `<p class="muted">One invest a day is the target. Pick any unmarked day below, or tap Random — then pay that amount and mark it. Saved days are locked 🔒, they cannot be unmarked.</p>
    <div class="linkrow"><button class="btn small" id="randomDayBtn">🎲 Random day</button></div>
    <p id="investSel" style="font-size:20px;font-weight:800;color:#ffd166;margin:10px 0"></p>
    <div id="investGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:7px;max-height:38vh;overflow-y:auto;padding:2px"></div>`;
  modal('💰 Invest today', body, [
    { label: 'Pay & mark ✓', fn: () => markDay(selected, true) },
    { label: 'Close', cls: 'ghost' },
  ]);
  const grid = $('investGrid');
  function draw() {
    $('investSel').textContent = `Day ${selected} — pay ${inr(dayAmount(selected))}`;
    grid.innerHTML = unmarked.map(d =>
      `<button class="day${d === selected ? ' today' : ''}" data-d="${d}"><b>Day ${d}</b>${inr(dayAmount(d))}</button>`).join('');
    grid.querySelectorAll('.day').forEach(el => el.onclick = () => { selected = Number(el.dataset.d); draw(); });
    const sel = grid.querySelector('.day.today'); if (sel) sel.scrollIntoView({ block: 'center' });
  }
  $('randomDayBtn').onclick = () => { selected = unmarked[Math.floor(Math.random() * unmarked.length)]; draw(); };
  draw();
}
function renderGrid() {
  const s = me.stats, frag = [];
  for (let d = 1; d <= 365; d++) {
    const saved = !!me.marks[d];
    const missed = !saved && (s.missedDays || []).includes(d);
    if (filter === 'done' && !saved) continue;
    if (filter === 'missed' && !missed) continue;
    if (filter === 'upcoming' && (saved || d <= s.dueDay)) continue;
    frag.push(`<button class="day${saved ? ' saved' : ''}${missed ? ' missed' : ''}${d === s.todayNum ? ' today' : ''}" data-day="${d}">
      <b>${saved ? '✓ ' : ''}Day ${d}</b>${inr(dayAmount(d))}</button>`);
  }
  $('dayGrid').innerHTML = frag.join('') || '<p class="muted">Nothing here yet.</p>';
  $('dayGrid').querySelectorAll('.day').forEach(el => el.onclick = () => dayModal(Number(el.dataset.day)));
}
$('gridFilters').addEventListener('click', e => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  filter = b.dataset.f;
  document.querySelectorAll('#gridFilters .chip').forEach(c => c.classList.toggle('active', c === b));
  renderGrid();
});
function dayModal(d) {
  const saved = !!me.marks[d];
  modal(`Day ${d} — ${inr(dayAmount(d))}`,
    `<p class="muted">${dayDateStr(d)}${saved ? ' · ✓ saved & locked 🔒' : ''}</p>
     <label>Private note (only you see this)<input id="dayNote" maxlength="140" value="${esc(saved ? me.marks[d].note : '')}" placeholder="e.g. UPI to savings account"></label>`,
    [
      { label: saved ? 'Save note' : `💰 Pay ${inr(dayAmount(d))} & mark ✓`, fn: () => markDay(d, true, $('dayNote').value) },
      { label: 'Close', cls: 'ghost' },
    ]);
}
function renderCharts() {
  const s = me.stats;
  $('monthChart').innerHTML = s.months.map(m => {
    const label = new Date(m.month + '-02T00:00:00Z').toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    const pct = m.planned ? Math.min(100, m.saved / m.planned * 100) : 0;
    return `<div class="monthRow"><span>${label}</span><div class="monthBar"><div style="width:${pct}%"></div></div>
      <span>${inr(m.saved)} / ${inr(m.planned)}</span></div>`;
  }).join('');
  const pts = me.cumulative, W = 680, H = 200, max = Math.max(...pts.map(p => p.planned), 1);
  const line = key => pts.map((p, i) => `${(i / (pts.length - 1) * W).toFixed(1)},${(H - p[key] / max * (H - 18)).toFixed(1)}`).join(' ');
  $('cumChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Cumulative savings chart">
    <polyline points="${line('planned')}" fill="none" stroke="#5b6bb5" stroke-width="2" stroke-dasharray="5 4"/>
    <polyline points="${line('saved')}" fill="none" stroke="#2ee6a8" stroke-width="3"/>
    <text x="4" y="14">— saved · - - planned · goal ${inr(s.goal)}</text></svg>`;
  $('forecastLine').textContent = s.forecastDate
    ? `At your current pace you finish around ${new Date(s.forecastDate + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}.`
    : 'Mark your first days to see a finish forecast.';
}
function renderBoard() {
  $('groupLine').textContent = board.length
    ? `${board.length} saver(s) · together saved ${inr(board.reduce((s, r) => s + r.saved, 0))} 💪`
    : 'No one has joined yet — be the first, then invite friends with the link above.';
  $('leaderboard').innerHTML = board.map(r => `
    <div class="lbRow${me && r.id === me.id ? ' me' : ''}">
      <div class="rank">${r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : '#' + r.rank}</div>
      <div class="lbMain">
        <div class="lbName">${esc(r.name)}${me && r.id === me.id ? ' (you)' : ''}${r.isAdmin ? ' 🛡️ Admin' : ''}${r.goalName ? ' · 🎯 ' + esc(r.goalName) : ''}</div>
        <div class="lbSub">${r.daysDone}/365 days · 🔥 ${r.currentStreak} streak · ${r.mode}${r.multiplier !== 1 ? ' ' + r.multiplier + '×' : ''}</div>
        ${r.badges.map(b => `<span class="badge">${esc(b)}</span>`).join('')}
        <div class="miniBar"><div style="width:${r.percent}%"></div></div>
      </div>
      <div class="lbAmt"><b>${inr(r.saved)}</b><div class="lbSub">${r.percent}%</div>
      ${me && me.isAdmin && r.id !== me.id ? `<button class="btn small dangerBtn" data-remove="${r.id}" data-name="${esc(r.name)}">Remove</button>` : ''}</div>
    </div>`).join('');
  $('leaderboard').querySelectorAll('[data-remove]').forEach(b => b.onclick = () =>
    modal('Remove member?', `<p class="muted">Remove <b>${esc(b.dataset.name)}</b> from the challenge? Their tracker and progress will be deleted for everyone. This cannot be undone.</p>`,
      [{ label: 'Yes, remove', cls: 'dangerBtn', fn: async () => {
          try { await api('POST', '/api/admin/remove', { id: b.dataset.remove }); loadBoard(); toast(b.dataset.name + ' removed'); }
          catch (e) { toast(e.message); } } },
       { label: 'Cancel', cls: 'ghost' }]));
}
function renderAll() { renderMe(); renderBoard(); }

/* actions */
async function markDay(day, marked, note) {
  try {
    const before = me.stats.milestones.filter(m => m.reached).length;
    const d = await api('POST', '/api/mark', { day, marked, note });
    me = d.me; renderAll(); loadBoard();
    if (marked) {
      confetti();
      const after = me.stats.milestones.filter(m => m.reached).length;
      toast(after > before ? `🏆 Milestone reached: ${inr(me.stats.milestones[after - 1].amount)} saved!` : `Day ${day} saved ✓ Total ${inr(me.stats.saved)}`);
    } else toast(`Day ${day} unmarked`);
  } catch (e) { toast(e.message); }
}
$('catchupBtn').onclick = async () => {
  try { const d = await api('POST', '/api/catchup'); me = d.me; renderAll(); loadBoard(); confetti();
    toast(`Caught up ${d.caughtUpDays} day(s) — ${inr(d.caughtUpAmount)} ✓`); }
  catch (e) { toast(e.message); }
};
$('bonusBtn').onclick = () => modal('Add bonus saving',
  `<label>Amount (₹)<input id="bonusAmt" type="number" min="1" placeholder="500"></label>
   <label>Note (optional)<input id="bonusNote" maxlength="140" placeholder="e.g. birthday money"></label>`,
  [{ label: 'Add bonus ✓', fn: async () => {
      try { const d = await api('POST', '/api/bonus', { amount: Number($('bonusAmt').value), note: $('bonusNote').value });
        me = d.me; renderAll(); loadBoard(); confetti(); toast('Bonus added ✓ Total ' + inr(me.stats.saved)); }
      catch (e) { toast(e.message); } } },
   { label: 'Cancel', cls: 'ghost' }]);
$('copyProgressBtn').onclick = () => copyText(
  `💰 365-Day Savings Challenge: I have saved ${inr(me.stats.saved)} of ${inr(me.stats.goal)} (${me.stats.percent}%, ${me.stats.daysDone}/365 days, 🔥 ${me.stats.currentStreak}-day streak). Join me: ${siteUrl}`,
  'Progress copied ✓');
$('csvBtn').onclick = async () => {
  try {
    const r = await fetch('/api/export.csv', { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) throw new Error('Export failed');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob()); a.download = '365-savings-progress.csv'; a.click();
    URL.revokeObjectURL(a.href);
  } catch (e) { toast(e.message); }
};
$('savePlanBtn').onclick = async () => {
  try { const d = await api('POST', '/api/plan', { name: $('editName').value, goal: $('editGoal').value,
      mode: $('editMode').value, multiplier: Number($('editMult').value), startDate: $('editStart').value });
    me = d.me; renderAll(); loadBoard(); toast('Plan updated ✓'); }
  catch (e) { toast(e.message); }
};
$('copyKeyBtn').onclick = () => copyText(token, 'Recovery key copied ✓ Keep it private');
$('resetBtn').onclick = () => modal('Reset my progress?',
  '<p class="muted">All your marked days and bonus savings will be cleared. This cannot be undone.</p>',
  [{ label: 'Yes, reset', cls: 'dangerBtn', fn: async () => {
      try { const d = await api('POST', '/api/reset'); me = d.me; renderAll(); loadBoard(); toast('Progress reset'); }
      catch (e) { toast(e.message); } } },
   { label: 'Cancel', cls: 'ghost' }]);
$('leaveBtn').onclick = () => modal('Leave the challenge?',
  '<p class="muted">Your name and progress will be deleted from the leaderboard for everyone. This cannot be undone.</p>',
  [{ label: 'Yes, delete me', cls: 'dangerBtn', fn: async () => {
      try { await api('DELETE', '/api/me'); token = ''; me = null; localStorage.removeItem('savings365-token');
        renderAll(); loadBoard(); toast('You have left the challenge'); }
      catch (e) { toast(e.message); } } },
   { label: 'Cancel', cls: 'ghost' }]);

/* load + poll */
async function loadBoard() {
  try { const d = await api('GET', '/api/state'); board = d.leaderboard; renderBoard(); } catch {}
}
(async () => {
  refreshInvite();
  await loadBoard();
  if (token) {
    try { const d = await api('GET', '/api/me'); me = d.me; }
    catch { token = ''; localStorage.removeItem('savings365-token'); }
  }
  renderAll();
  setInterval(loadBoard, 15000);
})();
