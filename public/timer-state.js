/* Shared date and reset handling for the Room and Set Timer pages. */
(function () {
  const PLAN_KEY = 'flametech-timer-state';
  const HISTORY_KEY = 'flametech-session-history';
  const LAST_PLAN_KEY = 'flametech-last-plan';
  const DAY_START_HOUR = 0; // New day starts at 00:00; use 3 or 4 to study past midnight.
  const DEBUG = false;
  let forcedToday = null;
  // DEV ONLY, remove before release: ?fakeDate=YYYY-MM-DD uses that local day for plan dates.
  const fakeDate = new URLSearchParams(location.search).get('fakeDate');
  const isDateKey = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
  const localKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  function now() {
    const date = new Date();
    const targetDate = forcedToday || fakeDate;
    if (isDateKey(targetDate)) {
      const [year, month, day] = targetDate.split('-').map(Number);
      date.setFullYear(year, month - 1, day);
    }
    return date;
  }
  function getLocalDateKey(date = new Date()) { return !arguments.length && forcedToday ? forcedToday : !arguments.length && isDateKey(fakeDate) ? fakeDate : localKey(date); }
  function todayKey() { if (forcedToday) return forcedToday; const date = now(); date.setHours(date.getHours() - DAY_START_HOUR); return getLocalDateKey(date); }
  function timestamp(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  function migrationDate(state, today) {
    const dateKeys = [];
    const stamps = [timestamp(state?.run?.endTimestamp), timestamp(state?.run?.startedAt)];
    (state?.sessions || []).forEach((session) => (session?.tasks || []).forEach((task) => {
      if (isDateKey(task?.completedAt)) dateKeys.push(task.completedAt);
      stamps.push(timestamp(task?.completedAt), timestamp(task?.startedAt));
    }));
    const newest = Math.max(0, ...stamps);
    const dated = newest ? getLocalDateKey(new Date(newest)) : '';
    return [...dateKeys, dated].filter(Boolean).sort().pop() || today;
  }
  function rawState() {
    try {
      const state = JSON.parse(localStorage.getItem(PLAN_KEY) || 'null');
      if (!state || !Array.isArray(state.sessions) || !state.run) return null;
      const today = todayKey();
      if (!isDateKey(state.planDate)) {
        state.planDate = migrationDate(state, today);
        localStorage.setItem(PLAN_KEY, JSON.stringify(state));
      }
      return state;
    } catch { return null; }
  }
  function readHistory() {
    try { const value = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); return Array.isArray(value) ? value : []; }
    catch { return []; }
  }
  function saveHistory(history) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); window.dispatchEvent(new Event('flametech-session-history-change')); }
    catch { /* Preserve the plan if history storage is unavailable. */ }
  }
  function addMissingCompletions(state) {
    const history = readHistory();
    let changed = false;
    (state.sessions || []).forEach((session) => (session.tasks || []).forEach((task) => {
      if (task.status !== 'done') return;
      const completionId = task.completionId || `${session.id}:${task.id}:legacy-${state.planDate}`;
      if (history.some((row) => row?.tasks?.some((item) => item.completionId === completionId))) return;
      const date = isDateKey(task.completedAt) ? task.completedAt : timestamp(task.completedAt) ? getLocalDateKey(new Date(timestamp(task.completedAt))) : state.planDate;
      let row = history.find((item) => item.date === date && item.sessionTitle === session.title);
      if (!row) { row = { date, sessionTitle: session.title, tasks: [] }; history.push(row); }
      row.tasks.push({ title: task.title, minutes: task.minutes, difficulty: task.difficulty, completionId });
      changed = true;
    }));
    if (changed) saveHistory(history);
  }
  function emptyState(today) {
    return { planDate: today, sessions: [], run: { running: false, paused: false, awaitingNext: false, finished: false, sessionIndex: 0, taskIndex: 0, endTimestamp: null, remainingMsWhenPaused: null } };
  }
  let timerChannel = null;
  let observedPlanDate = null;
  let lastDayChange = '';
  function announceDayChange(oldDate, newDate) {
    const changeKey = `${oldDate}->${newDate}`;
    if (isDateKey(oldDate) && isDateKey(newDate) && oldDate < newDate && lastDayChange !== changeKey) {
      lastDayChange = changeKey;
      window.dispatchEvent(new CustomEvent('flametech-day-change', { detail: { oldDate, newDate } }));
    }
  }
  function broadcast(state) {
    observedPlanDate = state.planDate;
    try { localStorage.setItem(PLAN_KEY, JSON.stringify(state)); } catch { /* The in-memory consumers still receive the update. */ }
    window.dispatchEvent(new CustomEvent('flametech-timer-state-change', { detail: state }));
    window.dispatchEvent(new CustomEvent('flametech-timer-change', { detail: state }));
    timerChannel?.postMessage(state);
  }
  function planSnapshot(state) {
    const sessions = (state.sessions || []).map((session) => ({
      id: session.id, title: session.title,
      tasks: (session.tasks || []).map((task) => ({ id: task.id, title: task.title, minutes: task.minutes, difficulty: task.difficulty })),
    }));
    const doneTasks = (state.sessions || []).flatMap((session) => session.tasks || []).filter((task) => task.status === 'done');
    return { date: state.planDate, sessions, summary: { sessions: sessions.length, tasksCompleted: doneTasks.length, focusMinutes: doneTasks.reduce((sum, task) => sum + (Number(task.minutes) || 0), 0) } };
  }
  function getRobotStopIndex(state) {
    const sessions = Array.isArray(state?.sessions) ? state.sessions : [];
    const run = state?.run;
    const runningSession = Number(run?.sessionIndex);
    if ((run?.running || run?.paused || run?.awaitingNext) && Number.isInteger(runningSession) && runningSession >= 0 && runningSession < sessions.length) return runningSession;
    if (sessions.length > 0 && sessions.every((session) => Array.isArray(session.tasks) && session.tasks.length > 0 && session.tasks.every((task) => task.status === 'done'))) return sessions.length;

    let lastCompletedSession = -1;
    let lastCompletedAt = -Infinity;
    sessions.forEach((session, sessionIndex) => (session.tasks || []).forEach((task) => {
      if (task.status !== 'done') return;
      const completionTimestamp = Number(String(task.completionId || '').match(/:(\d+)$/)?.[1]);
      const completedAt = typeof task.completedAt === 'number' ? task.completedAt : Date.parse(task.completedAt || '');
      const timestamp = Number.isFinite(completionTimestamp) ? completionTimestamp : Number.isFinite(completedAt) ? completedAt : -Infinity;
      if (timestamp >= lastCompletedAt) {
        lastCompletedAt = timestamp;
        lastCompletedSession = sessionIndex;
      }
    }));
    return lastCompletedSession;
  }
  function dailyReset(state, today) {
    const lastPlan = planSnapshot(state);
    addMissingCompletions(state);
    try { localStorage.setItem(LAST_PLAN_KEY, JSON.stringify(lastPlan)); } catch { /* Reset still proceeds if the template cannot be saved. */ }
    const clean = emptyState(today);
    broadcast(clean);
    announceDayChange(state.planDate, today);
    if (DEBUG) console.log('[day] reset', state.planDate, '->', today);
    return clean;
  }
  function ensureToday(options = {}) {
    if (isDateKey(options.forceDate)) forcedToday = options.forceDate;
    const state = rawState();
    if (!state) return null;
    const today = isDateKey(options.forceDate) ? options.forceDate : todayKey();
    if (state.planDate > today) return state;
    if (state.planDate === today) return state;
    if (state.run.running && !state.run.paused && !state.run.awaitingNext) return state;
    if (state.run.awaitingNext && !options.releaseWaiting) return state;
    return dailyReset(state, today);
  }
  function readState() { return ensureToday(); }
  function readLastPlan() {
    try { const value = JSON.parse(localStorage.getItem(LAST_PLAN_KEY) || 'null'); return value && Array.isArray(value.sessions) ? value : null; }
    catch { return null; }
  }
  function dismissLastPlanNotice(date) {
    const lastPlan = readLastPlan();
    if (!lastPlan) return;
    lastPlan.dismissedDate = date;
    try { localStorage.setItem(LAST_PLAN_KEY, JSON.stringify(lastPlan)); } catch { /* Keep the notice dismissible for this page. */ }
  }
  function resetPlan(state) {
    const clean = emptyState(todayKey());
    broadcast(clean);
    return clean;
  }
  let boundaryTimer = null;
  function scheduleBoundary() {
    if (boundaryTimer !== null) window.clearTimeout(boundaryTimer);
    const date = now();
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate(), DAY_START_HOUR, 0, 1, 0);
    if (next <= date) next.setDate(next.getDate() + 1);
    boundaryTimer = window.setTimeout(() => { boundaryTimer = null; ensureToday(); scheduleBoundary(); }, Math.max(1, next.getTime() - date.getTime()));
  }
  function onUnload() { if (boundaryTimer !== null) window.clearTimeout(boundaryTimer); boundaryTimer = null; }
  window.addEventListener('focus', ensureToday);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ensureToday(); });
  window.addEventListener('beforeunload', onUnload, { once: true });
  timerChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('flametech-timer') : null;
  timerChannel?.addEventListener('message', (event) => {
    const nextDate = event.data?.planDate;
    if (isDateKey(nextDate)) { announceDayChange(observedPlanDate, nextDate); observedPlanDate = nextDate; }
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== PLAN_KEY) return;
    try {
      const oldDate = JSON.parse(event.oldValue || 'null')?.planDate;
      const nextDate = JSON.parse(event.newValue || 'null')?.planDate;
      announceDayChange(oldDate || observedPlanDate, nextDate);
      if (isDateKey(nextDate)) observedPlanDate = nextDate;
      ensureToday();
    } catch { /* Ignore incomplete storage events. */ }
  });
  ensureToday();
  observedPlanDate = rawState()?.planDate || null;
  scheduleBoundary();
  window.__flametechTimerState = { DAY_START_HOUR, getLocalDateKey, todayKey, now, readState, ensureToday, readLastPlan, dismissLastPlanNotice, resetPlan, getRobotStopIndex };
  // DEV ONLY: force the daily reset path without waiting for midnight.
  window.__flametechDebug = { ...(window.__flametechDebug || {}), runDailyReset: () => { const date = now(); date.setDate(date.getDate() + 1); return ensureToday({ forceDate: getLocalDateKey(date) }); } };
})();
