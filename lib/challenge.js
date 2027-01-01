'use strict';
/** Pure challenge maths — shared by server and tests. */
const DAYS = 365;
const BASE_TOTAL = (DAYS * (DAYS + 1)) / 2; // 66795

function amountForDay(day, mode, multiplier) {
  const base = mode === 'reverse' ? DAYS + 1 - day : day;
  return base * multiplier;
}
function goalTotal(multiplier) { return BASE_TOTAL * multiplier; }

function parseDate(s) { // YYYY-MM-DD -> UTC ms
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return null;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return ms;
}
function fmtDate(ms) { return new Date(ms).toISOString().slice(0, 10); }
function dayDate(startDate, day) { return fmtDate(parseDate(startDate) + (day - 1) * 86400000); }
/** Day number (1..365, may be <1 or >365) for a calendar date. */
function dayNumberFor(startDate, dateStr) {
  return Math.round((parseDate(dateStr) - parseDate(startDate)) / 86400000) + 1;
}
function todayIST(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function computeStats(p, todayStr) {
  const { mode, multiplier, startDate } = p.plan;
  const marks = p.marks || {};
  const markedDays = Object.keys(marks).map(Number).filter(d => d >= 1 && d <= DAYS).sort((a, b) => a - b);
  const savedFromDays = markedDays.reduce((s, d) => s + amountForDay(d, mode, multiplier), 0);
  const bonusTotal = (p.bonus || []).reduce((s, b) => s + b.amount, 0);
  const saved = savedFromDays + bonusTotal;
  const goal = goalTotal(multiplier);
  const todayNum = dayNumberFor(startDate, todayStr);
  const dueDay = Math.max(0, Math.min(DAYS, todayNum)); // days that should be done by today
  let plannedByToday = 0;
  for (let d = 1; d <= dueDay; d++) plannedByToday += amountForDay(d, mode, multiplier);
  // One mark a day is enough: marking ANY day (e.g. Day 213) counts as today's
  // saving. You are only "missed/behind" if total days marked < days due.
  const markDatesIST = markedDays.map(d => marks[d] && marks[d].at ? todayIST(new Date(marks[d].at)) : dayDate(startDate, d));
  const markedToday = markDatesIST.includes(todayStr);
  const todayInvested = markedDays.filter((d,i)=>markDatesIST[i]===todayStr).reduce((sum,d)=>sum+amountForDay(d,mode,multiplier),0);
  const todayDone = dueDay > 0 && (markedToday || markedDays.length >= dueDay);
  const missedCount = Math.max(0, dueDay - markedDays.length);
  const missedDays = [];
  for (let d = 1; d <= DAYS && missedDays.length < missedCount; d++) if (!marks[d]) missedDays.push(d);
  const catchUpAmount = missedDays.reduce((s, d) => s + amountForDay(d, mode, multiplier), 0);

  // streaks over consecutive marked day-numbers
  let bestStreak = 0, run = 0, prev = null;
  for (const d of markedDays) { run = (prev !== null && d === prev + 1) ? run + 1 : 1; bestStreak = Math.max(bestStreak, run); prev = d; }
  // Current streak = consecutive calendar days (IST) with at least one mark,
  // ending today or yesterday (today not yet marked doesn't break it).
  const uniqDates = [...new Set(markDatesIST)].sort();
  let currentStreak = 0;
  if (uniqDates.length) {
    let cursorMs = parseDate(todayStr);
    if (!uniqDates.includes(todayStr)) cursorMs -= 86400000;
    const dateSet = new Set(uniqDates);
    while (dateSet.has(fmtDate(cursorMs))) { currentStreak++; cursorMs -= 86400000; }
  }
  bestStreak = Math.max(bestStreak, currentStreak);

  // weekly / monthly (by challenge-day date)
  const monthMap = {};
  for (let d = 1; d <= DAYS; d++) {
    const key = dayDate(startDate, d).slice(0, 7);
    monthMap[key] = monthMap[key] || { month: key, planned: 0, saved: 0, daysPlanned: 0, daysDone: 0 };
    monthMap[key].planned += amountForDay(d, mode, multiplier);
    monthMap[key].daysPlanned++;
    if (marks[d]) { monthMap[key].saved += amountForDay(d, mode, multiplier); monthMap[key].daysDone++; }
  }
  const months = Object.values(monthMap).sort((a, b) => a.month.localeCompare(b.month));
  let last7Saved = 0, last7Done = 0, last30Saved = 0;
  for (let d = Math.max(1, dueDay - 6); d <= dueDay; d++) if (marks[d]) { last7Saved += amountForDay(d, mode, multiplier); last7Done++; }
  for (let d = Math.max(1, dueDay - 29); d <= dueDay; d++) if (marks[d]) last30Saved += amountForDay(d, mode, multiplier);

  // cumulative planned vs saved (sampled every day, client may downsample)
  const cumulative = []; let cp = 0, cs = 0;
  for (let d = 1; d <= DAYS; d++) {
    cp += amountForDay(d, mode, multiplier);
    if (marks[d]) cs += amountForDay(d, mode, multiplier);
    cumulative.push({ day: d, planned: cp, saved: cs });
  }

  // finish forecast at current pace (days done per elapsed day)
  let forecastDate = null;
  if (markedDays.length >= DAYS) forecastDate = dayDate(startDate, DAYS);
  else if (dueDay > 0 && markedDays.length > 0) {
    const pace = markedDays.length / dueDay; // fraction
    if (pace > 0) {
      const remainingDays = DAYS - markedDays.length;
      const calDaysNeeded = Math.ceil(remainingDays / pace);
      forecastDate = fmtDate(parseDate(todayStr) + calDaysNeeded * 86400000);
    }
  }

  const milestones = [1000, 5000, 10000, 25000, 50000, BASE_TOTAL].map(v => ({
    amount: v * multiplier, reached: saved >= v * multiplier,
  }));
  const streakBadges = [7, 30, 100, 365].map(v => ({ days: v, reached: bestStreak >= v }));

  return {
    saved, savedFromDays, bonusTotal, goal, remaining: Math.max(0, goal - saved),
    percent: Math.min(100, Math.round((saved / goal) * 1000) / 10),
    daysDone: markedDays.length, todayNum, dueDay,
    todayAmount: todayNum >= 1 && todayNum <= DAYS ? amountForDay(todayNum, mode, multiplier) : null,
    todayMarked: todayDone, todayDone, markedToday, todayInvested, missedCount,
    plannedByToday, paceDiff: savedFromDays - plannedByToday,
    missedDays, catchUpAmount, currentStreak, bestStreak,
    months, last7Saved, last7Done, last30Saved, cumulative, forecastDate,
    milestones, streakBadges,
    startDate, endDate: dayDate(startDate, DAYS),
  };
}

module.exports = { DAYS, BASE_TOTAL, amountForDay, goalTotal, parseDate, fmtDate, dayDate, dayNumberFor, todayIST, computeStats };
