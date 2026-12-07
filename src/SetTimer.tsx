import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react';
import RobotFace from './RobotFace';
import './set-timer.css';
import { getDayKey, getDaySummary, type ProgressRow } from './sessionProgress';

type Mode = 'timer' | 'stopwatch';
type Priority = 'low' | 'medium' | 'high';
type Task = { id: string; title: string; minutes: number; priority: Priority; done: boolean; createdOn?: string; completedOn?: string };
type Habit = { id: string; title: string; checks: string[] };
type DayLog = { sessions: number; focusSec: number };
type Saved = { goal: number; duration: number; tasks: Task[]; habits: Habit[]; log: Record<string, DayLog> };
type Lap = { n: number; split: number; total: number };
type CalEvent = string | { title?: string; text?: string };
type PlanTask = { id: string; title: string; minutes: number; difficulty: 'easy' | 'medium' | 'hard'; status: 'todo' | 'active' | 'done'; completedAt?: string; completionId?: string };
type PlanSession = { id: string; title: string; status: 'todo' | 'active' | 'done'; tasks: PlanTask[] };
type PlanState = { planDate?: string; selectedSessionId?: string; selectedTaskId?: string; sessions: PlanSession[]; run: { running: boolean; paused: boolean; awaitingNext: boolean; finished?: boolean; sessionIndex: number; taskIndex: number; endTimestamp: number | null; startedAt?: number | null; remainingMsWhenPaused: number | null } };
type HistoryRow = ProgressRow;
type LastPlan = { date: string; sessions: { id: string; title: string; tasks: { id: string; title: string; minutes: number; difficulty: PlanTask['difficulty'] }[] }[]; summary?: { sessions: number; tasksCompleted: number; focusMinutes: number }; dismissedDate?: string };
type TimerStateApi = { DAY_START_HOUR?: number; getLocalDateKey: (date?: Date) => string; todayKey: () => string; now: () => Date; readState: () => PlanState | null; ensureToday: (options?: { forceDate?: string; releaseWaiting?: boolean }) => PlanState | null; readLastPlan: () => LastPlan | null; dismissLastPlanNotice: (date: string) => void; resetPlan: (state?: PlanState) => PlanState; getRobotStopIndex: (state: PlanState | null) => number };
type TimerPageTab = 'today' | 'plan' | 'progress';
declare global { interface Window { __flametechTimerState?: TimerStateApi; __flametechDebug?: Record<string, (() => unknown) | undefined> } }
const PLAN_KEY = 'flametech-timer-state';
const HISTORY_KEY = 'flametech-session-history';
const SET_TIMER_TAB_KEY = 'flametech-settimer-tab';
const SET_TIMER_PATH_OPEN_KEY = 'flametech-settimer-path-open';
const SET_TIMER_CALENDAR_OPEN_KEY = 'flametech-settimer-calendar-open';
const MAX_SESSIONS = 10;
const MAX_TASKS_PER_SESSION = 20;
const PROGRESS_TAB_SESSIONS_LABEL = 'SESSIONS';
const SESSION_COUNT_MODE = 'completed';
const DAILY_FOCUS_GOAL_MIN = 120;
const DAILY_SESSION_GOAL = 3;
const FUTURE_LINE: 'dashed' | 'solid' | 'none' = 'dashed'; // 'dashed' | 'solid' | 'none'
const dayApi = () => window.__flametechTimerState;
const currentDay = () => dayApi()?.todayKey() || dayApi()?.getLocalDateKey() || '';
const emptyPlan = (): PlanState => ({ planDate: currentDay(), sessions: [], run: { running: false, paused: false, awaitingNext: false, finished: false, sessionIndex: 0, taskIndex: 0, endTimestamp: null, remainingMsWhenPaused: null } });
function readPlan(): PlanState { try { const p = dayApi()?.readState() || JSON.parse(localStorage.getItem(PLAN_KEY) || 'null'); if (p && Array.isArray(p.sessions) && p.run) return { ...p, planDate: p.planDate || currentDay(), run: { ...p.run, awaitingNext: p.run.awaitingNext === true, finished: p.run.finished === true } }; } catch { /* Start with a clean plan. */ } return emptyPlan(); }
function readSessionHistory(): HistoryRow[] { try { const rows = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); return Array.isArray(rows) ? rows : []; } catch { return []; } }
function readTimerPageTab(): TimerPageTab {
  const hashTab = window.location.hash.slice(1).toLowerCase();
  if (hashTab === 'plan' || hashTab === 'progress' || hashTab === 'today') return hashTab;
  try {
    const savedTab = localStorage.getItem(SET_TIMER_TAB_KEY);
    if (savedTab === 'plan' || savedTab === 'progress') return savedTab;
  } catch { /* Tabs remain usable when storage is unavailable. */ }
  return 'today';
}

function readPathOpen(): boolean {
  try {
    const savedState = localStorage.getItem(SET_TIMER_PATH_OPEN_KEY);
    return savedState === null ? true : savedState === 'true';
  } catch { return true; }
}

function readCalendarOpen(): boolean {
  try { return localStorage.getItem(SET_TIMER_CALENDAR_OPEN_KEY) === 'true'; } catch { return false; }
}

function nextPlanTask(plan: PlanState): { sessionIndex: number; taskIndex: number; kind: 'task' | 'session' } | null {
  const { sessionIndex, taskIndex } = plan.run;
  const current = plan.sessions[sessionIndex];
  if (!current) return null;
  const sameSessionTask = current.tasks.findIndex((task, index) => index > taskIndex && task.status !== 'done');
  if (sameSessionTask >= 0) return { sessionIndex, taskIndex: sameSessionTask, kind: 'task' };
  for (let index = sessionIndex + 1; index < plan.sessions.length; index++) {
    const nextTaskIndex = plan.sessions[index].tasks.findIndex((task) => task.status !== 'done');
    if (nextTaskIndex >= 0) return { sessionIndex: index, taskIndex: nextTaskIndex, kind: 'session' };
  }
  return null;
}

function recordCompletedTask(session: PlanSession, task: PlanTask, completionId: string) {
  const history = readSessionHistory();
  if (history.some((row) => row.tasks.some((entry) => entry.completionId === completionId))) return;
  const date = dayApi()?.getLocalDateKey(dayApi()?.now()) || localKey(new Date());
  let row = history.find((entry) => entry.date === date && (entry.sessionId === session.id || (!entry.sessionId && entry.sessionTitle === session.title)));
  if (!row) { row = { date, sessionId: session.id, sessionTitle: session.title, plannedTasks: session.tasks.length, completed: false, tasks: [] }; history.push(row); }
  row.sessionId = session.id;
  row.plannedTasks = session.tasks.length;
  row.tasks.push({ title: task.title, minutes: task.minutes, difficulty: task.difficulty, completionId });
  row.completed = row.tasks.length >= row.plannedTasks;
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    window.dispatchEvent(new Event('flametech-session-history-change'));
  } catch { /* Keep the completed task even if history storage is full. */ }
}

/* Session setup, path map, and timestamp-based task runner. */
function SessionPlanner({ onStartNow }: { onStartNow: () => void }) {
  const [plan, setPlan] = useState<PlanState>(readPlan);
  const [dayKey, setDayKey] = useState(() => currentDay());
  const [noticeDismissed, setNoticeDismissed] = useState(() => dayApi()?.readLastPlan()?.dismissedDate === currentDay());
  const planChannel = useRef<BroadcastChannel | null>(null);
  const [, setHistoryVersion] = useState(0);
  const [editing, setEditing] = useState(() => plan.sessions.length === 0);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [restartAfterEdit, setRestartAfterEdit] = useState(false);
  const [editStartIndex, setEditStartIndex] = useState(0);
  const [drafts, setDrafts] = useState<PlanSession[]>(() => plan.sessions.map((session) => ({ ...session, tasks: session.tasks.map((task) => ({ ...task })) })));
  const [taskFormSessionId, setTaskFormSessionId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskMinutes, setTaskMinutes] = useState(25);
  const [difficulty, setDifficulty] = useState<PlanTask['difficulty']>('medium');
  const [pendingPreset, setPendingPreset] = useState<'pomodoro' | 'deep-work' | 'study-3x45' | 'custom' | null>(null);
  const [left, setLeft] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('flametech-timer');
    planChannel.current = channel;
    const receivePlan = (event: MessageEvent<PlanState>) => {
      const nextPlan = event.data;
      if (!nextPlan?.run || !Array.isArray(nextPlan.sessions)) return;
      window.dispatchEvent(new Event('flametech-session-history-change'));
      setPlan((current) => JSON.stringify(current) === JSON.stringify(nextPlan) ? current : nextPlan);
    };
    channel.addEventListener('message', receivePlan);
    return () => { channel.removeEventListener('message', receivePlan); channel.close(); planChannel.current = null; };
  }, []);
  useEffect(() => {
    const latest = dayApi()?.ensureToday();
    if (latest?.planDate && plan.planDate && latest.planDate > plan.planDate) { setPlan(latest); return; }
    const state = { ...plan, planDate: plan.planDate || currentDay() };
    localStorage.setItem(PLAN_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent("flametech-timer-state-change", { detail: state }));
    planChannel.current?.postMessage(state);
    window.dispatchEvent(new Event('flametech-session-history-change'));
  }, [plan]);
  useEffect(() => {
    const onDay = (event: Event) => {
      const detail = (event as CustomEvent<{ oldDate?: string; newDate?: string }>).detail;
      const nextDay = detail?.newDate || currentDay();
      setDayKey(nextDay);
      setNoticeDismissed(dayApi()?.readLastPlan()?.dismissedDate === nextDay);
      setDrafts([]); setTaskTitle(''); setEditing(true); setEditingTaskId(null); setRestartAfterEdit(false); setTaskFormSessionId(null); setError(''); setNotice('');
    };
    window.addEventListener('flametech-day-change', onDay);
    return () => window.removeEventListener('flametech-day-change', onDay);
  }, []);
  useEffect(() => {
    if (localStorage.getItem(HISTORY_KEY)) return;
    try {
      const old = JSON.parse(localStorage.getItem('flametechTaskHistory') || 'null');
      if (!old || typeof old !== 'object') return;
      const migrated: HistoryRow[] = Object.entries(old).flatMap(([date, items]) => Array.isArray(items) ? [{ date, sessionTitle: 'Previous tasks', tasks: items.filter((t) => t && (t.completed || t.done)).map((t) => ({ title: String(t.title || 'Task'), minutes: Number(t.duration || t.minutes) || 0, difficulty: ({ low: 'easy', high: 'hard' } as Record<string, string>)[String(t.priority || '').toLowerCase()] || String(t.difficulty || t.priority || 'medium').toLowerCase() })) }] : []).filter((row) => row.tasks.length > 0);
      if (migrated.length) { localStorage.setItem(HISTORY_KEY, JSON.stringify(migrated)); window.dispatchEvent(new Event('flametech-session-history-change')); setHistoryVersion((n) => n + 1); }
    } catch { /* Leave the original legacy history untouched if conversion fails. */ }
  }, []);
  const activeSession = plan.sessions[plan.run.sessionIndex]; const activeTask = activeSession?.tasks[plan.run.taskIndex];
  useEffect(() => {
    const { sessionIndex, taskIndex, endTimestamp } = plan.run;
    if (!plan.run.running || plan.run.awaitingNext || !endTimestamp) return;
    let completionRequested = false;
    const tick = () => {
      const ms = Math.max(0, endTimestamp - Date.now());
      setLeft(ms);
      if (ms === 0 && !completionRequested) {
        completionRequested = true;
        completeTask(sessionIndex, taskIndex, endTimestamp);
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [plan.run.running, plan.run.awaitingNext, plan.run.sessionIndex, plan.run.taskIndex, plan.run.endTimestamp]);

  const completeTask = (expectedSessionIndex: number, expectedTaskIndex: number, expectedEndTimestamp: number) => setPlan((old) => {
    const run = old.run;
    const session = old.sessions[expectedSessionIndex];
    const task = session?.tasks[expectedTaskIndex];
    if (!task || !run.running || run.paused || run.awaitingNext || run.sessionIndex !== expectedSessionIndex || run.taskIndex !== expectedTaskIndex || run.endTimestamp !== expectedEndTimestamp || task.status !== 'active' || Date.now() < expectedEndTimestamp) return old;

    const completionId = `${session.id}:${task.id}:${expectedEndTimestamp}`;
    recordCompletedTask(session, task, completionId);
    const sessions = old.sessions.map((item) => ({ ...item, tasks: item.tasks.map((entry) => ({ ...entry })) }));
    const completedSession = sessions[expectedSessionIndex];
    completedSession.tasks[expectedTaskIndex].status = 'done';
    completedSession.tasks[expectedTaskIndex].completedAt = dayApi()?.getLocalDateKey(dayApi()?.now()) || localKey(new Date());
    completedSession.tasks[expectedTaskIndex].completionId = completionId;
    completedSession.status = completedSession.tasks.every((entry) => entry.status === 'done') ? 'done' : 'active';
    return {
      sessions,
      run: { ...run, running: false, paused: false, awaitingNext: true, finished: false, endTimestamp: null, remainingMsWhenPaused: null },
    };
  });
  const beginEditing = (index: number) => {
    if (plan.run.awaitingNext || plan.run.finished) return;
    if (editing) {
      if (plan.run.running && !restartAfterEdit) {
        if (!window.confirm('Editing will restart the current session timer. Continue?')) return;
        setRestartAfterEdit(true);
        setPlan((current) => ({ ...current, run: { ...current.run, running: false, paused: true, remainingMsWhenPaused: Math.max(0, (current.run.endTimestamp || 0) - Date.now()), endTimestamp: null } }));
      }
      return true;
    }
    if (plan.run.running && !window.confirm('Editing will restart the current session timer. Continue?')) return;
    const copy = plan.sessions.map((session) => ({ ...session, tasks: session.tasks.map((task) => ({ ...task })) }));
    setRestartAfterEdit(plan.run.running);
    if (plan.run.running) setPlan((current) => ({ ...current, run: { ...current.run, running: false, paused: true, remainingMsWhenPaused: Math.max(0, (current.run.endTimestamp || 0) - Date.now()), endTimestamp: null } }));
    setEditStartIndex(index); setDrafts(copy); setEditing(true); setError(''); setNotice(''); setTaskTitle(''); setEditingTaskId(null); setTaskFormSessionId(null);
    document.getElementById('st-session-planner')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
  };
  const editSession = (index: number) => { beginEditing(index); };
  const resetPlan = () => {
    if (!window.confirm('Reset your session plan? Your Session History will be kept.')) return;
    const clean = dayApi()?.resetPlan(plan) || emptyPlan();
    setPlan(clean); setDrafts([]); setEditing(true); setEditingTaskId(null); setRestartAfterEdit(false); setTaskFormSessionId(null); setError(''); setNotice('');
  };
  useEffect(() => {
    const onEdit = (event: Event) => editSession((event as CustomEvent<{ index?: number }>).detail?.index || 0);
    const onReset = () => resetPlan();
    const onStorage = (event: StorageEvent) => { if (event.key === PLAN_KEY) setPlan(readPlan()); };
    const onNextTask = (event: Event) => { const nextState = (event as CustomEvent<PlanState>).detail; if (nextState) setPlan(nextState); };
    const onStateChange = (event: Event) => { const nextState = (event as CustomEvent<PlanState>).detail; if (nextState) setPlan((current) => JSON.stringify(current) === JSON.stringify(nextState) ? current : nextState); };
    window.addEventListener('flametech-edit-session-plan', onEdit); window.addEventListener('flametech-reset-session-plan', onReset); window.addEventListener('flametech-next-session-task', onNextTask); window.addEventListener('flametech-timer-state-change', onStateChange); window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener('flametech-edit-session-plan', onEdit); window.removeEventListener('flametech-reset-session-plan', onReset); window.removeEventListener('flametech-next-session-task', onNextTask); window.removeEventListener('flametech-timer-state-change', onStateChange); window.removeEventListener('storage', onStorage); };
  }, [plan]);
  const begin = (firstTask = false) => setPlan((p) => {
    const sessions: PlanSession[] = p.sessions.map((s): PlanSession => ({ ...s, tasks: s.tasks.map((t) => ({ ...t, status: t.status === 'active' ? 'todo' : t.status })) }));
    if (!sessions.length || p.run.awaitingNext || p.run.finished) return p;
    const selectedSession = firstTask ? -1 : Math.max(0, sessions.findIndex((session) => session.id === p.selectedSessionId));
    const sessionIndex = selectedSession >= 0 && sessions[selectedSession]?.tasks.some((task) => task.id === p.selectedTaskId && task.status !== 'done')
      ? selectedSession
      : sessions.findIndex((session) => session.tasks.some((task) => task.status !== 'done'));
    if (sessionIndex < 0) return p;
    const selectedTask = firstTask ? -1 : sessions[sessionIndex].tasks.findIndex((task) => task.id === p.selectedTaskId && task.status !== 'done');
    const taskIndex = selectedTask >= 0 ? selectedTask : sessions[sessionIndex].tasks.findIndex((task) => task.status !== 'done');
    if (taskIndex < 0) return p;
    sessions.forEach((session) => { session.status = session.tasks.length > 0 && session.tasks.every((task) => task.status === 'done') ? 'done' : 'todo'; });
    sessions[sessionIndex].status = 'active'; sessions[sessionIndex].tasks[taskIndex].status = 'active';
    return { ...p, planDate: p.planDate || currentDay(), selectedSessionId: sessions[sessionIndex].id, selectedTaskId: sessions[sessionIndex].tasks[taskIndex].id, sessions, run: { running: true, paused: false, awaitingNext: false, finished: false, sessionIndex, taskIndex, endTimestamp: Date.now() + sessions[sessionIndex].tasks[taskIndex].minutes * 60000, startedAt: Date.now(), remainingMsWhenPaused: null } };
  });
  const pause = () => setPlan((p) => { if (p.run.awaitingNext) return p; const remaining = Math.max(0, (p.run.endTimestamp || 0) - Date.now()); return { ...p, run: { ...p.run, running: false, paused: true, endTimestamp: null, remainingMsWhenPaused: remaining } }; });
  const resume = () => setPlan((p) => p.run.awaitingNext ? p : ({ ...p, run: { ...p.run, running: true, paused: false, endTimestamp: Date.now() + (p.run.remainingMsWhenPaused || 0) } }));
  const stop = () => setPlan((p) => ({ ...p, run: { ...p.run, running: false, paused: false, endTimestamp: null } }));
  const advance = () => setPlan((p) => {
    if (!p.run.awaitingNext) return p;
    const target = nextPlanTask(p);
    if (!target) return { ...p, run: { ...p.run, awaitingNext: false, finished: true, running: false, paused: false, endTimestamp: null } };
    const sessions: PlanSession[] = p.sessions.map((session) => ({ ...session, tasks: session.tasks.map((task): PlanTask => ({ ...task, status: task.status === 'active' ? 'todo' : task.status })) }));
    const task = sessions[target.sessionIndex].tasks[target.taskIndex]; task.status = 'active'; sessions[target.sessionIndex].status = 'active';
    return { ...p, sessions, run: { running: true, paused: false, awaitingNext: false, finished: false, sessionIndex: target.sessionIndex, taskIndex: target.taskIndex, endTimestamp: Date.now() + task.minutes * 60000, startedAt: Date.now(), remainingMsWhenPaused: null } };
  });
  useEffect(() => {
    const onCommand = (event: Event) => { const detail = (event as CustomEvent<string | { action: string; sessionId?: string; taskId?: string }>).detail; if (typeof detail === 'string') { if (detail === 'start') begin(); else if (detail === 'pause') pause(); else if (detail === 'resume') resume(); else if (detail === 'stop') stop(); else if (detail === 'next') advance(); } else if (detail?.action === 'select') setPlan((p) => p.run.running || p.run.paused ? p : ({ ...p, selectedSessionId: detail.sessionId, selectedTaskId: detail.taskId })); };
    window.addEventListener('flametech-session-command', onCommand);
    return () => window.removeEventListener('flametech-session-command', onCommand);
  });
  const requestReset = () => window.dispatchEvent(new CustomEvent('flametech-reset-session-plan'));
  const lastPlan = dayApi()?.readLastPlan();
  const showNewDay = !!lastPlan && lastPlan.date < dayKey && !noticeDismissed;
  const loadYesterdayPlan = () => {
    if (!lastPlan) return;
    const sessions = lastPlan.sessions.map((session, index) => ({ id: `yesterday-${dayKey}-${index}`, title: session.title, status: 'todo' as const, tasks: session.tasks.map((task, taskIndex) => ({ id: `yesterday-${dayKey}-${index}-${taskIndex}`, title: task.title, minutes: task.minutes, difficulty: task.difficulty, status: 'todo' as const })) }));
    setDrafts(sessions); setEditing(true); setTaskTitle(''); setTaskFormSessionId(null); setError(''); setNotice('Yesterday’s plan loaded as a template. Finish setup to save it.');
  };
  const dismissNewDay = () => { dayApi()?.dismissLastPlanNotice(dayKey); setNoticeDismissed(true); };
  const visibleSessions = editing ? drafts : plan.sessions;
  const makeId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const openAddTask = (session: PlanSession) => {
    if (session.tasks.length >= MAX_TASKS_PER_SESSION) { setError(`A session can have at most ${MAX_TASKS_PER_SESSION} tasks.`); return; }
    if (plan.run.awaitingNext || plan.run.finished) { setError('Stop or finish the current path before changing its plan.'); return; }
    if (!editing) { setDrafts(plan.sessions.map((item) => ({ ...item, tasks: item.tasks.map((task) => ({ ...task })) }))); setEditing(true); setRestartAfterEdit(false); }
    setTaskFormSessionId(session.id); setEditingTaskId(null); setTaskTitle(''); setTaskMinutes(25); setDifficulty('medium'); setError('');
  };
  const openEditTask = (sessionIndex: number, task: PlanTask) => {
    if (!beginEditing(sessionIndex)) return;
    setTaskFormSessionId((editing ? drafts[sessionIndex] : plan.sessions[sessionIndex])?.id || null);
    setEditingTaskId(task.id); setTaskTitle(task.title); setTaskMinutes(task.minutes); setDifficulty(task.difficulty); setError('');
  };
  const saveTask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (plan.run.awaitingNext || plan.run.finished) { setError('Stop or finish the current path before changing its plan.'); return; }
    const sessionIndex = visibleSessions.findIndex((session) => session.id === taskFormSessionId);
    const session = visibleSessions[sessionIndex];
    if (!session) { setError('Choose a session before adding a task.'); return; }
    if (!taskTitle.trim()) { setError('Enter a task name.'); return; }
    if (!Number.isInteger(taskMinutes) || taskMinutes < 1) { setError('Task duration must be a whole number of at least 1 minute.'); return; }
    const existing = editingTaskId ? session.tasks.find((task) => task.id === editingTaskId) : null;
    if (!existing && session.tasks.length >= MAX_TASKS_PER_SESSION) { setError(`A session can have at most ${MAX_TASKS_PER_SESSION} tasks.`); return; }
    const source = editing ? drafts : plan.sessions;
    const next = source.map((item) => item.id !== session.id ? item : {
      ...item,
      tasks: editingTaskId
        ? item.tasks.map((task) => task.id === editingTaskId ? { ...task, title: taskTitle.trim(), minutes: taskMinutes, difficulty } : task)
        : [...item.tasks, { id: makeId('task'), title: taskTitle.trim(), minutes: taskMinutes, difficulty, status: 'todo' as const }],
    });
    setDrafts(next); setEditing(true); setTaskFormSessionId(null); setEditingTaskId(null); setTaskTitle(''); setError('');
  };
  const deleteTask = (sessionIndex: number, sessionId: string, taskId: string) => {
    if (!editing && !beginEditing(sessionIndex)) return;
    const source = editing ? drafts : plan.sessions;
    setDrafts(source.map((session) => session.id === sessionId ? { ...session, tasks: session.tasks.filter((task) => task.id !== taskId) } : session));
    if (editingTaskId === taskId) { setEditingTaskId(null); setTaskFormSessionId(null); }
    setEditing(true); setError('');
  };
  const moveTask = (sessionIndex: number, sessionId: string, taskId: string, direction: -1 | 1) => {
    if (!editing && !beginEditing(sessionIndex)) return;
    const source = editing ? drafts : plan.sessions;
    setDrafts(source.map((session) => {
      if (session.id !== sessionId) return session;
      const tasks = [...session.tasks];
      const index = tasks.findIndex((task) => task.id === taskId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= tasks.length) return session;
      [tasks[index], tasks[target]] = [tasks[target], tasks[index]];
      return { ...session, tasks };
    }));
    setEditing(true);
  };
  const toggleTask = (sessionIndex: number, sessionId: string, taskId: string) => {
    if (!editing && !beginEditing(sessionIndex)) return;
    const source = editing ? drafts : plan.sessions;
    setDrafts(source.map((session) => session.id !== sessionId ? session : {
      ...session,
      tasks: session.tasks.map((task) => task.id === taskId ? { ...task, status: task.status === 'done' ? 'todo' : 'done' } : task),
    }));
    setEditing(true);
  };
  const deleteSession = (sessionIndex: number, sessionId: string) => {
    if (visibleSessions.length <= 1) { setError('Keep at least one session in your plan.'); return; }
    if (!editing && !beginEditing(sessionIndex)) return;
    const source = editing ? drafts : plan.sessions;
    setDrafts(source.filter((session) => session.id !== sessionId));
    setEditStartIndex((index) => Math.min(index, Math.max(0, source.length - 2)));
    if (taskFormSessionId === sessionId) { setTaskFormSessionId(null); setEditingTaskId(null); }
    setEditing(true); setError('');
  };
  const addSession = () => {
    if (visibleSessions.length >= MAX_SESSIONS) { setError(`A plan can have at most ${MAX_SESSIONS} sessions.`); return; }
    if (plan.run.awaitingNext || plan.run.finished) { setError('Stop or finish the current path before changing its plan.'); return; }
    const source = editing ? drafts : plan.sessions;
    setDrafts([...source, { id: makeId('session'), title: `Session ${source.length + 1}`, status: 'todo', tasks: [] }]);
    setEditing(true); setError('');
  };
  const presets: { id: 'pomodoro' | 'deep-work' | 'study-3x45' | 'custom'; label: string; sessions: number; minutes: number }[] = [
    { id: 'pomodoro', label: 'Pomodoro', sessions: 3, minutes: 25 },
    { id: 'deep-work', label: 'Deep work', sessions: 1, minutes: 50 },
    { id: 'study-3x45', label: 'Study 3x45', sessions: 3, minutes: 45 },
    { id: 'custom', label: 'Custom', sessions: 1, minutes: 0 },
  ];
  const applyPreset = (presetId: typeof presets[number]['id']) => {
    const preset = presets.find((item) => item.id === presetId);
    if (!preset) return;
    if (plan.sessions.length && pendingPreset !== presetId) { setPendingPreset(presetId); return; }
    if (plan.run.running) setPlan((current) => ({ ...current, run: { ...current.run, running: false, paused: false, awaitingNext: false, endTimestamp: null, remainingMsWhenPaused: null } }));
    const sessions = Array.from({ length: preset.sessions }, (_, index): PlanSession => ({
      id: makeId(`preset-${preset.id}`), title: `Session ${index + 1}`, status: 'todo',
      tasks: preset.minutes ? [{ id: makeId('task'), title: preset.id === 'deep-work' ? 'Deep work' : preset.id === 'study-3x45' ? 'Study task' : 'Focus task', minutes: preset.minutes, difficulty: 'medium', status: 'todo' }] : [],
    }));
    setDrafts(sessions); setEditing(true); setRestartAfterEdit(false); setPendingPreset(null); setTaskFormSessionId(null); setError(''); setNotice(`${preset.label} preset ready. Finish setup to save it.`);
  };
  const cancelEditing = () => {
    setDrafts(plan.sessions.map((session) => ({ ...session, tasks: session.tasks.map((task) => ({ ...task })) })));
    setEditing(plan.sessions.length === 0); setTaskFormSessionId(null); setEditingTaskId(null);
    if (restartAfterEdit) setPlan((current) => ({ ...current, run: { ...current.run, running: true, paused: false, endTimestamp: Date.now() + (current.run.remainingMsWhenPaused || 0), remainingMsWhenPaused: null } }));
    setRestartAfterEdit(false); setError(''); setNotice('');
  };
  const finishSetup = () => {
    if (!drafts.length) { setError('Add at least one session.'); return; }
    if (drafts.length > MAX_SESSIONS) { setError(`A plan can have at most ${MAX_SESSIONS} sessions.`); return; }
    if (drafts.some((session) => !session.title.trim())) { setError('Enter a title for every session.'); return; }
    if (drafts.some((session) => session.tasks.length > MAX_TASKS_PER_SESSION)) { setError(`A session can have at most ${MAX_TASKS_PER_SESSION} tasks.`); return; }
    const invalidTask = drafts.flatMap((session) => session.tasks).find((task) => !task.title.trim() || !Number.isInteger(task.minutes) || task.minutes < 1);
    if (invalidTask) { setError(`Check “${invalidTask.title || 'untitled task'}”: enter a task name and a whole number of at least 1 minute.`); return; }
    const sessions: PlanSession[] = drafts.map((session) => ({ ...session, title: session.title.trim(), status: session.tasks.length > 0 && session.tasks.every((task) => task.status === 'done') ? 'done' : 'todo', tasks: session.tasks.map((task) => ({ ...task })) }));
    const sessionIndex = Math.min(editStartIndex, sessions.length - 1);
    const shouldRestart = restartAfterEdit && !!sessions[sessionIndex]?.tasks.length;
    if (shouldRestart) {
      sessions[sessionIndex].tasks = sessions[sessionIndex].tasks.map((task) => ({ ...task, status: 'todo' }));
      sessions[sessionIndex].status = 'active';
      sessions[sessionIndex].tasks[0].status = 'active';
    }
    setPlan((current) => ({
      ...current,
      planDate: currentDay(),
      sessions,
      run: shouldRestart
        ? { running: true, paused: false, awaitingNext: false, finished: false, sessionIndex, taskIndex: 0, endTimestamp: Date.now() + sessions[sessionIndex].tasks[0].minutes * 60000, remainingMsWhenPaused: null }
        : current.run.running && !restartAfterEdit
          ? current.run
          : { ...current.run, running: false, paused: false, awaitingNext: false, finished: false, endTimestamp: null, remainingMsWhenPaused: null },
    }));
    setEditing(false); setRestartAfterEdit(false); setEditingTaskId(null); setTaskFormSessionId(null); setError(''); setNotice('Session plan saved.');
  };
  const chooseTask = (session: PlanSession, task: PlanTask) => {
    if (plan.run.running || plan.run.paused) return;
    window.dispatchEvent(new CustomEvent('flametech-session-command', { detail: { action: 'select', sessionId: session.id, taskId: task.id } }));
  };
  const startNow = () => { begin(true); onStartNow(); };
  const summaryTasks = visibleSessions.reduce((total, session) => total + session.tasks.length, 0);
  const summaryMinutes = visibleSessions.reduce((total, session) => total + session.tasks.reduce((minutes, task) => minutes + task.minutes, 0), 0);
  const formatPlannedTime = `${Math.floor(summaryMinutes / 60)}h ${String(summaryMinutes % 60).padStart(2, '0')}m`;
  return <section id="st-session-planner" className="st-card st-session-planner">
    <div className="st-card-head"><div><span className="st-eyebrow">SESSION SETUP</span><h2><i className="fas fa-list-check st-title-icon" aria-hidden="true" /> Sessions &amp; tasks</h2></div><div className="st-path-actions">{plan.sessions.length > 0 && !editing && <button type="button" className="st-icon-btn" title="Edit plan" aria-label="Edit plan" onClick={() => beginEditing(0)}><i className="fas fa-pen" /></button>}<button type="button" className="st-icon-btn" title="Reset session plan" aria-label="Reset session plan" onClick={requestReset}><i className="fas fa-rotate-left" /></button></div></div>
    {showNewDay && <div className="st-new-day-notice" role="status"><p><b>New day, fresh start.</b>{(lastPlan.summary?.focusMinutes || 0) > 0 ? ` Yesterday: ${lastPlan.summary?.sessions || 0} sessions, ${lastPlan.summary?.focusMinutes || 0} min focused.` : ''}</p><div>{lastPlan.sessions.length > 0 && <button type="button" className="st-btn primary small" onClick={loadYesterdayPlan}>Use yesterday’s plan</button>}<button type="button" className="st-icon-btn" aria-label="Dismiss new day message" onClick={dismissNewDay}><i className="fas fa-xmark" /></button></div></div>}
    {notice && <p className="st-plan-notice" role="status">{notice}</p>}
    <div className="st-plan-presets" aria-label="Plan presets">
      {presets.map((preset) => <button key={preset.id} type="button" className="st-plan-preset" onClick={() => applyPreset(preset.id)}>{preset.label}</button>)}
    </div>
    {pendingPreset && <div className="st-plan-confirm" role="group" aria-label="Confirm preset replacement">
      <p>{plan.run.running ? 'Replacing the plan will stop the running task.' : 'This will replace your current plan.'} Continue?</p>
      <button type="button" className="st-btn primary small" onClick={() => applyPreset(pendingPreset)}>Replace plan</button>
      <button type="button" className="st-btn small" onClick={() => setPendingPreset(null)}>Cancel</button>
    </div>}
    {visibleSessions.length > 0 && <p className="st-plan-summary" aria-live="polite">{visibleSessions.length} {visibleSessions.length === 1 ? 'session' : 'sessions'} · {summaryTasks} {summaryTasks === 1 ? 'task' : 'tasks'} · {formatPlannedTime} planned</p>}
    {visibleSessions.length === 0 && !editing && <p className="st-plan-empty">Choose a preset or add a session to start planning.</p>}
    <div className="st-plan-session-list">
      {visibleSessions.map((session, sessionIndex) => <article className="st-plan-session-card" key={session.id}>
        <div className="st-plan-session-heading">
          {editing && (!plan.run.running || restartAfterEdit)
            ? <input value={session.title} aria-label={`Session ${sessionIndex + 1} title`} onChange={(event) => { const value = event.target.value; setDrafts((current) => current.map((item) => item.id === session.id ? { ...item, title: value } : item)); setError(''); }} />
            : <h3>{session.title}</h3>}
          {(!editing || (plan.run.running && !restartAfterEdit)) && <button type="button" className="st-icon-btn" title={`Edit ${session.title}`} aria-label={`Edit ${session.title}`} onClick={() => beginEditing(sessionIndex)}><i className="fas fa-pen" /></button>}
          {editing && (!plan.run.running || restartAfterEdit) && <button type="button" className="st-icon-btn" title={`Delete ${session.title}`} aria-label={`Delete ${session.title}`} onClick={() => deleteSession(sessionIndex, session.id)} disabled={visibleSessions.length <= 1}><i className="fas fa-trash" /></button>}
        </div>
        <ul className="st-plan-task-list">
          {session.tasks.map((task, taskIndex) => <li key={task.id} className={`st-plan-task-card ${task.status}`}>
            <button type="button" className="st-plan-task-select" onClick={() => chooseTask(session, task)} disabled={plan.run.running || plan.run.paused} aria-label={`Select ${task.title}, ${task.minutes} minutes`}>
              <span className="st-plan-task-name">{task.title}</span><span className="st-plan-task-duration">{task.minutes} min</span>
            </button>
            {editing && (!plan.run.running || restartAfterEdit) && <div className="st-plan-task-actions">
              <button type="button" title="Move task up" aria-label={`Move ${task.title} up`} onClick={() => moveTask(sessionIndex, session.id, task.id, -1)} disabled={taskIndex === 0}><i className="fas fa-arrow-up" /></button>
              <button type="button" title="Move task down" aria-label={`Move ${task.title} down`} onClick={() => moveTask(sessionIndex, session.id, task.id, 1)} disabled={taskIndex === session.tasks.length - 1}><i className="fas fa-arrow-down" /></button>
              <button type="button" title={task.status === 'done' ? 'Mark task not done' : 'Mark task done'} aria-label={`${task.status === 'done' ? 'Mark not done' : 'Mark done'}: ${task.title}`} onClick={() => toggleTask(sessionIndex, session.id, task.id)}><i className={`fas ${task.status === 'done' ? 'fa-circle-check' : 'fa-circle'}`} /></button>
              <button type="button" title="Edit task" aria-label={`Edit ${task.title}`} onClick={() => openEditTask(sessionIndex, task)}><i className="fas fa-pen" /></button>
              <button type="button" title="Delete task" aria-label={`Delete ${task.title}`} onClick={() => deleteTask(sessionIndex, session.id, task.id)}><i className="fas fa-trash" /></button>
            </div>}
            <span className={`st-difficulty-badge ${task.difficulty}`}>{task.difficulty[0].toUpperCase() + task.difficulty.slice(1)}</span>
          </li>)}
        </ul>
        {session.tasks.length === 0 && <p className="st-plan-empty">No tasks yet. Add your first task.</p>}
        {taskFormSessionId === session.id && <form className="st-plan-task-form" onSubmit={saveTask} onKeyDown={(event: KeyboardEvent<HTMLFormElement>) => { if (event.key === 'Escape') { event.preventDefault(); setTaskFormSessionId(null); setEditingTaskId(null); setError(''); } }}>
          <label>Task title<input autoFocus required value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="What will you focus on?" /></label>
          <label>Minutes<input type="number" min="1" step="1" required value={taskMinutes} onChange={(event) => setTaskMinutes(event.currentTarget.valueAsNumber)} /></label>
          <div className="st-quick-times" aria-label="Quick task duration">{[15, 25, 45, 60].map((minutes) => <button key={minutes} type="button" className={taskMinutes === minutes ? 'selected' : ''} aria-pressed={taskMinutes === minutes} onClick={() => setTaskMinutes(minutes)}>{minutes}</button>)}</div>
          <label>Difficulty<select value={difficulty} onChange={(event) => setDifficulty(event.target.value as PlanTask['difficulty'])}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
          <div className="st-plan-form-actions"><button type="submit" className="st-btn primary small">{editingTaskId ? 'Save task' : 'Save'}</button><button type="button" className="st-btn small" onClick={() => { setTaskFormSessionId(null); setEditingTaskId(null); setError(''); }}>Cancel</button></div>
        </form>}
        {!taskFormSessionId && <button type="button" className="st-btn small st-plan-add-task" onClick={() => openAddTask(session)} disabled={session.tasks.length >= MAX_TASKS_PER_SESSION}>+ Task</button>}
      </article>)}
    </div>
    {editing && <button type="button" className="st-btn st-plan-add-session" onClick={addSession} disabled={visibleSessions.length >= MAX_SESSIONS}>+ Session</button>}
    {error && <p role="alert" className="st-plan-error">{error}</p>}
    <div className="st-session-setup-footer">
      <button type="button" className="st-btn" onClick={requestReset}>Reset plan</button>
      {editing
        ? <div><button type="button" className="st-btn" onClick={cancelEditing}>Cancel</button><button type="button" className="st-btn primary" onClick={finishSetup}>Finish setup</button></div>
        : <button type="button" className="st-btn primary" onClick={startNow} disabled={!plan.sessions.some((session) => session.tasks.some((task) => task.status !== 'done')) || plan.run.running || plan.run.paused || plan.run.awaitingNext || plan.run.finished}>Start now</button>}
    </div>
  </section>;
}

type RoadPoint = { x: number; y: number };
type RoadMetrics = { pathKey: string; total: number; stops: number[]; finish: number; stopOffsets: number[]; stopClearances: number[] };
const ROAD_WIDTH = 360;
const PATH_STOP_SPACING = 160;
const PATH_TOP_PADDING = 24;
const PATH_BOTTOM_PADDING = 24;
const PATH_ROBOT_SIZE = 47;
// RobotFace's check path spans y=75..88 with a 3-unit stroke in its 96-unit viewBox.
const PATH_TICK_BADGE_SIZE = PATH_ROBOT_SIZE * (88 - 75 + 3) / 96;
const FINISH_LABEL_GAP = 12;
const FINISH_LABEL_HEIGHT = 26;
const FINISH_LABEL_BOTTOM_PADDING = 28;
const PATH_START_STRAIGHT = 40;
const PATH_FINISH_STRAIGHT = 40;
const PATH_FINISH_OFFSET = 100;
const PATH_ENDPOINT_SCALE = 1.15 * 1.15;
const PATH_ENDPOINT_SIZE = 42 * PATH_ENDPOINT_SCALE;
const PATH_ENDPOINT_RADIUS = PATH_ENDPOINT_SIZE / 2;
const PATH_STOP_STRAIGHT_HALF = 12;
const ROAD_CENTER_X = ROAD_WIDTH / 2;
const ROAD_AMPLITUDE_RATIO = 0.24;
const ROAD_AMPLITUDE = ROAD_WIDTH * ROAD_AMPLITUDE_RATIO;
const ROAD_START: RoadPoint = { x: ROAD_CENTER_X, y: PATH_TOP_PADDING + PATH_ENDPOINT_RADIUS };
const PATH_FIRST_STOP_Y = ROAD_START.y + PATH_START_STRAIGHT + 60;
const STOPS_BESIDE_ROAD = true;
const ROAD_LANE_W = 48;
const ROAD_LANE_MIN_W = 34;
const ROAD_LANE_MAX_W = 56;
const ROAD_LANE_AREA_RATIO = 0.07;
const ROAD_KERB_W = 4;
const STOP_CIRCLE_DIAMETER = 42;
const STOP_CIRCLE_STATE_RING = 3;
const STOP_CIRCLE_CUTOUT_RING = 3;
const STOP_CIRCLE_RADIUS = STOP_CIRCLE_DIAMETER / 2;
const STOP_CIRCLE_GAP = 10;
const STOP_CIRCLE_INITIAL_OFFSET = 48;
const STOP_ROBOT_HALF_WIDTH = 47 / 2;
const STOP_ROBOT_GAP = 8;
const ROAD_DASH_W = 3;
const ROAD_DASH = 14;
const ROAD_GAP = 14;
function roadPath(stops: RoadPoint[], finish: RoadPoint) {
  let path = `M ${ROAD_START.x} ${ROAD_START.y}`;
  if (!stops.length) return `${path} L ${finish.x} ${finish.y}`;
  const first = stops[0];
  const firstEntry = first.y - PATH_STOP_STRAIGHT_HALF;
  const firstCurveStart = ROAD_START.y + PATH_START_STRAIGHT;
  const firstGap = firstEntry - firstCurveStart;
  path += ` L ${ROAD_START.x} ${firstCurveStart} C ${ROAD_START.x} ${firstCurveStart + firstGap / 2}, ${first.x} ${firstEntry - firstGap / 2}, ${first.x} ${firstEntry} L ${first.x} ${first.y + PATH_STOP_STRAIGHT_HALF}`;
  for (let index = 1; index < stops.length; index++) {
    const previous = stops[index - 1];
    const next = stops[index];
    const fromY = previous.y + PATH_STOP_STRAIGHT_HALF;
    const toY = next.y - PATH_STOP_STRAIGHT_HALF;
    const curveHalf = (toY - fromY) / 2;
    path += ` C ${previous.x} ${fromY + curveHalf}, ${next.x} ${toY - curveHalf}, ${next.x} ${toY} L ${next.x} ${next.y + PATH_STOP_STRAIGHT_HALF}`;
  }
  const last = stops[stops.length - 1];
  const fromY = last.y + PATH_STOP_STRAIGHT_HALF;
  const toY = finish.y - PATH_FINISH_STRAIGHT;
  const curveHalf = (toY - fromY) / 2;
  return `${path} C ${last.x} ${fromY + curveHalf}, ${finish.x} ${toY - curveHalf}, ${finish.x} ${toY} L ${finish.x} ${finish.y}`;
}
function SessionPathDashboard({ onOpenPlan }: { onOpenPlan: () => void }) {
  const [plan, setPlan] = useState<PlanState>(readPlan);
  const [mapExpanded, setMapExpanded] = useState(readPathOpen);
  const [desktopLayout, setDesktopLayout] = useState(() => window.matchMedia('(min-width: 1000px)').matches);
  const [roadAreaWidth, setRoadAreaWidth] = useState(() => Math.max(1, window.innerWidth - 32));
  const [robotLoading, setRobotLoading] = useState<'off' | 'on' | 'boot'>('off');
  const [roadMetrics, setRoadMetrics] = useState<RoadMetrics>({ pathKey: '', total: 0, stops: [], finish: 0, stopOffsets: [], stopClearances: [] });
  const [driving, setDriving] = useState(false);
  const [celebration, setCelebration] = useState<'session' | 'journey' | null>(null);
  const [hopping, setHopping] = useState(false);
  const [jumping, setJumping] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const [demoStop, setDemoStop] = useState(-1);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const pathScrollRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const roadRef = useRef<SVGPathElement>(null);
  const drivenRef = useRef<SVGPathElement>(null);
  const avatarRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const celebrationTimerRef = useRef<number | null>(null);
  const avatarLengthRef = useRef(0);
  const previousRouteRef = useRef<number | null>(null);
  const initializedRef = useRef(false);
  const highlightTimerRef = useRef<number | null>(null);
  const hopTimerRef = useRef<number | null>(null);
  const jumpTimerRef = useRef<number | null>(null);
  const taskStatusRef = useRef<Map<string, string> | null>(null);
  const robotTimerActiveRef = useRef<boolean | null>(null);

  useEffect(() => {
    try { localStorage.setItem(SET_TIMER_PATH_OPEN_KEY, String(mapExpanded)); } catch { /* The map remains usable without storage. */ }
  }, [mapExpanded]);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1000px)');
    const updateLayout = () => setDesktopLayout(media.matches);
    updateLayout();
    media.addEventListener?.('change', updateLayout);
    return () => media.removeEventListener?.('change', updateLayout);
  }, []);
  useEffect(() => {
    const canvas = mapRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width > 0) setRoadAreaWidth((previous) => previous === width ? previous : width);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [mapExpanded]);

  useEffect(() => {
    const sync = (event?: Event) => setPlan((event as CustomEvent<PlanState> | undefined)?.detail || readPlan());
    const onStorage = (event: StorageEvent) => { if (event.key === PLAN_KEY) sync(); };
    const onMessage = (event: MessageEvent<PlanState>) => { if (event.data?.run && Array.isArray(event.data.sessions)) setPlan(event.data); };
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('flametech-timer') : null;
    window.addEventListener('flametech-timer-state-change', sync);
    window.addEventListener('flametech-timer-change', sync);
    window.addEventListener('storage', onStorage);
    channel?.addEventListener('message', onMessage);
    return () => { window.removeEventListener('flametech-timer-state-change', sync); window.removeEventListener('flametech-timer-change', sync); window.removeEventListener('storage', onStorage); channel?.removeEventListener('message', onMessage); channel?.close(); };
  }, []);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);
  useEffect(() => {
    const update = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  const params = new URLSearchParams(window.location.search);
  const demoMode = params.get('pathdemo') === '1' || params.has('sessions');
  /* DEV ONLY, remove before release */
  const pathDebug = params.get('pathdebug') === '1';
  const demoCount = Math.max(1, Math.min(20, Number(params.get('sessions')) || (demoMode ? Math.max(1, plan.sessions.length || 5) : plan.sessions.length)));
  const pathSessions = useMemo<PlanSession[]>(() => demoMode ? Array.from({ length: demoCount }, (_, index) => ({ id: `demo-${index}`, title: `Demo session ${String(index + 1).padStart(2, '0')}`, status: 'todo', tasks: [{ id: `demo-task-${index}`, title: 'Sample task', minutes: 25, difficulty: 'medium', status: 'todo' }] })) : plan.sessions, [demoMode, demoCount, plan.sessions]);
  const spacing = PATH_STOP_SPACING;
  const stopPoints = useMemo(() => pathSessions.map((_, index): RoadPoint => ({ x: ROAD_CENTER_X + (index % 2 === 0 ? -ROAD_AMPLITUDE : ROAD_AMPLITUDE), y: PATH_FIRST_STOP_Y + index * spacing })), [pathSessions, spacing]);
  const finishPoint = useMemo<RoadPoint>(() => ({ x: ROAD_CENTER_X, y: pathSessions.length ? PATH_FIRST_STOP_Y + (pathSessions.length - 1) * spacing + PATH_FINISH_OFFSET : ROAD_START.y + PATH_FINISH_OFFSET }), [pathSessions.length, spacing]);
  const normalMapHeight = finishPoint.y + PATH_ENDPOINT_RADIUS + PATH_BOTTOM_PADDING;
  const pathScale = roadAreaWidth / ROAD_WIDTH;
  const finishedMapHeight = finishPoint.y + (PATH_ROBOT_SIZE / 2 + PATH_TICK_BADGE_SIZE + FINISH_LABEL_GAP + FINISH_LABEL_HEIGHT + FINISH_LABEL_BOTTOM_PADDING) / pathScale;
  const mapHeight = plan.run.finished ? Math.max(normalMapHeight, finishedMapHeight) : normalMapHeight;
  const roadLaneWidth = roadAreaWidth > 0 ? Math.max(ROAD_LANE_MIN_W, Math.min(ROAD_LANE_MAX_W, roadAreaWidth * ROAD_LANE_AREA_RATIO)) : ROAD_LANE_W;
  const roadStyle = {
    '--road-lane-w': `${roadLaneWidth}px`,
    '--road-kerb-w': `${ROAD_KERB_W}px`,
    '--road-dash-w': `${ROAD_DASH_W}px`,
    '--road-dash': `${ROAD_DASH} ${ROAD_GAP}`,
    '--path-endpoint-size': `${PATH_ENDPOINT_SIZE}px`,
    '--path-robot-size': `${PATH_ROBOT_SIZE}px`,
    '--stop-circle-size': `${STOP_CIRCLE_DIAMETER}px`,
    '--stop-circle-state-ring': `${STOP_CIRCLE_STATE_RING}px`,
    '--stop-circle-cutout-ring': `${STOP_CIRCLE_CUTOUT_RING}px`,
  } as CSSProperties;
  const pathD = useMemo(() => roadPath(stopPoints, finishPoint), [stopPoints, finishPoint]);
  const firstTodoSession = plan.sessions.findIndex((session) => session.status !== 'done' && (!session.tasks.length || session.tasks.some((task) => task.status !== 'done')));
  const selectedTodoSession = plan.sessions.findIndex((session) => session.id === plan.selectedSessionId && session.tasks.some((task) => task.status !== 'done'));
  const nextTask = plan.run.awaitingNext ? nextPlanTask(plan) : null;
  const nextSessionIndex = demoMode
    ? Math.max(0, Math.min(pathSessions.length - 1, demoStop < 0 ? 0 : demoStop))
    : plan.run.finished ? -1
      : plan.run.running || plan.run.paused ? plan.run.sessionIndex
        : plan.run.awaitingNext ? nextTask?.sessionIndex ?? plan.run.sessionIndex
          : selectedTodoSession >= 0 ? selectedTodoSession : firstTodoSession;
  const robotStopIndex = demoMode
    ? Math.max(-1, Math.min(pathSessions.length, demoStop))
    : dayApi()?.getRobotStopIndex(plan) ?? -1;
  const routeIndex = robotStopIndex;
  const robotLabel = routeIndex < 0 ? 'Robot at start' : routeIndex >= pathSessions.length ? 'Robot at finish' : `Robot on session ${routeIndex + 1}`;
  const activeRoute = plan.run.running && !plan.run.paused && !plan.run.awaitingNext && !plan.run.finished;
  const robotExpression = driving ? 'traveling' : routeIndex === pathSessions.length && routeIndex >= 0 ? 'proud' : celebration === 'journey' ? 'celebrating' : celebration === 'session' ? 'happy' : plan.run.awaitingNext ? 'tick' : plan.run.paused ? 'paused' : plan.run.running ? 'focus' : 'idle';
  useEffect(() => {
    const active = activeRoute && !driving;
    const previous = robotTimerActiveRef.current;
    if (!active) setRobotLoading('off');
    else if (previous === null) setRobotLoading('on');
    else if (!previous && pageVisible) setRobotLoading('boot');
    else setRobotLoading('on');
    robotTimerActiveRef.current = active;
  }, [activeRoute, driving, pageVisible]);
  const pathSummary = getDaySummary(currentDay(), readSessionHistory(), plan);
  const doneSessions = pathSummary.sessionsCompleted;
  const totalMinutes = plan.sessions.reduce((sum, session) => sum + session.tasks.reduce((minutes, task) => minutes + task.minutes, 0), 0);
  const progress = pathSummary.plannedSessions ? Math.round(doneSessions / pathSummary.plannedSessions * 100) : 0;
  const nextTarget = nextTask;
  const requestEdit = (index: number) => {
    onOpenPlan();
    window.dispatchEvent(new CustomEvent('flametech-edit-session-plan', { detail: { index } }));
  };
  const requestReset = () => window.dispatchEvent(new CustomEvent('flametech-reset-session-plan'));
  const requestSetup = onOpenPlan;
  const toggleMore = (index: number) => setExpanded((current) => { const next = new Set(current); next.has(index) ? next.delete(index) : next.add(index); return next; });
  const highlightCard = (index: number) => {
    setHighlighted(index);
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => { setHighlighted(null); highlightTimerRef.current = null; }, 1500);
  };
  const revealAvatar = () => {
    const avatar = avatarRef.current, scroller = pathScrollRef.current;
    if (!avatar || !scroller || document.hidden) return;
    const a = avatar.getBoundingClientRect(), s = scroller.getBoundingClientRect();
    if (scroller.scrollHeight <= scroller.clientHeight) {
      if (a.top < 0 || a.bottom > window.innerHeight) avatar.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' });
      return;
    }
    const activeCard = mapRef.current?.querySelector<HTMLElement>('.st-road-card.active');
    const card = activeCard?.getBoundingClientRect();
    const leftEdge = card ? Math.min(a.left, card.left) : a.left;
    const rightEdge = card ? Math.max(a.right, card.right) : a.right;
    if (a.top < s.top || a.bottom > s.bottom || leftEdge < s.left || rightEdge > s.right) {
      const top = scroller.scrollTop + a.top - s.top - (s.height - a.height) / 2;
      const horizontalOverflow = rightEdge - leftEdge > s.width
        ? a.left - s.left - (s.width - a.width) / 2
        : leftEdge < s.left ? leftEdge - s.left : rightEdge > s.right ? rightEdge - s.right : 0;
      const left = scroller.scrollLeft + horizontalOverflow;
      scroller.scrollTo({ top, left, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  };
  const pathScrollMaxHeight = desktopLayout && !plan.run.finished && mapHeight * roadAreaWidth / ROAD_WIDTH > 1000 ? '1000px' : 'none';
  const positionAvatar = (point: RoadPoint, length: number, tilt = 0) => {
    const avatar = avatarRef.current;
    if (!avatar) return;
    avatarLengthRef.current = length;
    avatar.style.left = `${point.x / ROAD_WIDTH * 100}%`;
    avatar.style.top = `${point.y / mapHeight * 100}%`;
    avatar.style.transform = `translate(-50%, -50%) rotate(${tilt}deg)`;
    if (drivenRef.current) drivenRef.current.setAttribute('stroke-dasharray', `${length} ${Math.max(roadMetrics.total, 1)}`);
  };
  const stopDist = (stop: number) => stop < 0 ? 0 : stop >= pathSessions.length ? roadMetrics.finish : roadMetrics.stops[stop] || 0;
  useEffect(() => {
    const path = roadRef.current;
    if (!path || !pathD) return;
    const matrix = path.getScreenCTM();
    if (!matrix) return;
    const total = path.getTotalLength();
    const lengthAtY = (y: number) => {
      let low = 0; let high = total;
      for (let iteration = 0; iteration < 22; iteration++) {
        const middle = (low + high) / 2;
        if (path.getPointAtLength(middle).y < y) low = middle; else high = middle;
      }
      return (low + high) / 2;
    };
    const stops = stopPoints.map((stop) => lengthAtY(stop.y));
    const toScreen = (point: RoadPoint) => ({
      x: matrix.a * point.x + matrix.c * point.y + matrix.e,
      y: matrix.b * point.x + matrix.d * point.y + matrix.f,
    });
    const scale = Math.max(Math.hypot(matrix.a, matrix.b), Math.hypot(matrix.c, matrix.d));
    const sampleCount = Math.max(1, Math.ceil(total * scale / 6));
    const pathSamples = Array.from({ length: sampleCount + 1 }, (_, index) => toScreen(path.getPointAtLength(total * index / sampleCount)));
    const circleClearanceBase = roadLaneWidth / 2 + ROAD_KERB_W + STOP_CIRCLE_RADIUS;
    const minimumCenterDistance = (center: RoadPoint) => pathSamples.reduce((minimum, sample) => Math.min(minimum, Math.hypot(center.x - sample.x, center.y - sample.y)), Infinity);
    const stopOffsets = stopPoints.map((stop, index) => {
      const screenStop = toScreen(stop);
      const side = index % 2 === 0 ? 1 : -1;
      const requiredDistance = Math.max(circleClearanceBase + STOP_CIRCLE_GAP, STOP_ROBOT_HALF_WIDTH + STOP_CIRCLE_RADIUS + STOP_ROBOT_GAP);
      let offset = STOP_CIRCLE_INITIAL_OFFSET;
      while (minimumCenterDistance({ x: screenStop.x + side * offset, y: screenStop.y }) < requiredDistance) offset += 1;
      return offset;
    });
    const stopClearances = stopPoints.map((stop, index) => {
      const screenStop = toScreen(stop);
      const side = index % 2 === 0 ? 1 : -1;
      return minimumCenterDistance({ x: screenStop.x + side * stopOffsets[index], y: screenStop.y }) - circleClearanceBase;
    });
    setRoadMetrics({ pathKey: pathD, total, stops, finish: lengthAtY(finishPoint.y), stopOffsets, stopClearances });
  }, [pathD, stopPoints, finishPoint, mapExpanded, roadAreaWidth, roadLaneWidth]);
  useEffect(() => {
    if (!pathDebug || !roadMetrics.stopClearances.length) return;
    console.table(roadMetrics.stopClearances.map((clearance, index) => ({ stop: index + 1, clearance: `${clearance.toFixed(1)} px`, result: clearance >= 8 ? 'PASS' : 'FAIL' })));
  }, [pathDebug, roadMetrics.stopClearances]);
  useEffect(() => {
    if (roadMetrics.pathKey !== pathD || !roadMetrics.total) return;
    const path = roadRef.current;
    if (!path) return;
    const targetLength = stopDist(routeIndex);
    const targetPoint = routeIndex < 0 ? ROAD_START : path.getPointAtLength(targetLength);
    if (!initializedRef.current) {
      initializedRef.current = true;
      previousRouteRef.current = routeIndex;
      positionAvatar(targetPoint, targetLength);
      requestAnimationFrame(revealAvatar);
      return;
    }
    const fromRoute = previousRouteRef.current;
    if (fromRoute === routeIndex && frameRef.current === null) { if (!activeRoute || reducedMotion || !pageVisible) setDriving(false); positionAvatar(targetPoint, targetLength); if (pageVisible) requestAnimationFrame(revealAvatar); return; }
    if (frameRef.current !== null) { cancelAnimationFrame(frameRef.current); frameRef.current = null; }
    const fromLength = Math.max(0, Math.min(roadMetrics.total, avatarLengthRef.current));
    const distance = Math.abs(targetLength - fromLength);
    const routeChanged = fromRoute !== routeIndex;
    if (routeChanged) {
      setCelebration(null);
      if (celebrationTimerRef.current !== null) { window.clearTimeout(celebrationTimerRef.current); celebrationTimerRef.current = null; }
    }
    const canDrive = routeChanged && !reducedMotion && pageVisible && !document.hidden;
    if (!canDrive) {
      previousRouteRef.current = routeIndex;
      setDriving(false);
      if (routeChanged && pageVisible && !document.hidden && (distance > roadMetrics.total * .6 || reducedMotion)) {
        setJumping(true);
        if (jumpTimerRef.current !== null) window.clearTimeout(jumpTimerRef.current);
        positionAvatar(targetPoint, targetLength);
        jumpTimerRef.current = window.setTimeout(() => { setJumping(false); jumpTimerRef.current = null; }, 300);
      } else positionAvatar(targetPoint, targetLength);
      if (routeChanged && pageVisible) requestAnimationFrame(revealAvatar);
      if (routeChanged && routeIndex >= 0 && pageVisible && !document.hidden && !reducedMotion) {
        const isJourneyFinish = routeIndex === pathSessions.length;
        setCelebration(isJourneyFinish ? 'journey' : 'session');
        if (celebrationTimerRef.current !== null) window.clearTimeout(celebrationTimerRef.current);
        celebrationTimerRef.current = window.setTimeout(() => { setCelebration(null); celebrationTimerRef.current = null; }, isJourneyFinish ? 2600 : 1500);
        if (!isJourneyFinish) highlightCard(routeIndex);
      }
      return;
    }
    previousRouteRef.current = routeIndex;
    const duration = Math.max(900, Math.min(2600, distance / 220 * 1000));
    const startedAt = performance.now();
    setDriving(true);
    const driveFrame = (now: number) => {
      const raw = Math.min(1, (now - startedAt) / duration);
      const eased = raw * raw * (3 - 2 * raw);
      const length = fromLength + (targetLength - fromLength) * eased;
      const point = path.getPointAtLength(length);
      const nextPoint = path.getPointAtLength(Math.min(roadMetrics.total, length + 2));
      const tilt = Math.max(-8, Math.min(8, Math.atan2(nextPoint.x - point.x, nextPoint.y - point.y) * 180 / Math.PI));
      positionAvatar({ x: point.x, y: point.y }, length, tilt);
      if (raw < 1) frameRef.current = requestAnimationFrame(driveFrame);
      else {
        frameRef.current = null;
        positionAvatar(targetPoint, targetLength);
        setDriving(false);
        const isJourneyFinish = routeIndex === pathSessions.length;
        if (pageVisible && !document.hidden && !reducedMotion) setCelebration(isJourneyFinish ? 'journey' : 'session');
        if (celebrationTimerRef.current !== null) window.clearTimeout(celebrationTimerRef.current);
        celebrationTimerRef.current = window.setTimeout(() => { setCelebration(null); celebrationTimerRef.current = null; }, isJourneyFinish ? 2600 : 1500);
        if (!isJourneyFinish) highlightCard(routeIndex);
        revealAvatar();
      }
    };
    frameRef.current = requestAnimationFrame(driveFrame);
    return () => { if (frameRef.current !== null) { cancelAnimationFrame(frameRef.current); frameRef.current = null; } };
  }, [routeIndex, pathD, roadMetrics, reducedMotion, activeRoute, plan.run.finished, pageVisible, mapExpanded]);
  useEffect(() => {
    const statuses = new Map(plan.sessions.flatMap((session) => session.tasks.map((task) => [`${session.id}:${task.id}`, task.status] as const)));
    const previous = taskStatusRef.current;
    taskStatusRef.current = statuses;
    if (!previous) return;
    const justFinished = [...statuses].some(([id, status]) => status === 'done' && previous.get(id) !== 'done');
    const hasMoreTasks = plan.sessions.some((session) => session.status !== 'done' && session.tasks.some((task) => task.status !== 'done'));
    if (!justFinished || !hasMoreTasks || driving || frameRef.current !== null || reducedMotion || !pageVisible) return;
    setHopping(true);
    if (hopTimerRef.current !== null) window.clearTimeout(hopTimerRef.current);
    hopTimerRef.current = window.setTimeout(() => { setHopping(false); hopTimerRef.current = null; }, 400);
  }, [plan.sessions, driving, reducedMotion, pageVisible]);
  useEffect(() => {
    const onUnload = () => { if (frameRef.current !== null) cancelAnimationFrame(frameRef.current); if (hopTimerRef.current !== null) window.clearTimeout(hopTimerRef.current); if (jumpTimerRef.current !== null) window.clearTimeout(jumpTimerRef.current); };
    window.addEventListener('beforeunload', onUnload, { once: true });
    return () => { window.removeEventListener('beforeunload', onUnload); if (frameRef.current !== null) cancelAnimationFrame(frameRef.current); if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current); if (celebrationTimerRef.current !== null) window.clearTimeout(celebrationTimerRef.current); if (hopTimerRef.current !== null) window.clearTimeout(hopTimerRef.current); if (jumpTimerRef.current !== null) window.clearTimeout(jumpTimerRef.current); };
  }, []);

  function renderPath(state: PlanState) {
    const drivenLength = avatarLengthRef.current;
    const robotState = robotExpression === 'tick' || robotExpression === 'proud' ? 'done' : robotExpression === 'celebrating' ? 'celebrating' : robotExpression === 'happy' || robotExpression === 'traveling' ? 'happy' : robotExpression === 'focus' ? 'focus' : robotExpression === 'paused' ? 'paused' : 'idle';
    return <>
      {state.sessions.length > 0 && <div className="st-path-progress"><div><span>{doneSessions} of {pathSummary.plannedSessions} sessions · {progress}%</span><span>{totalMinutes} planned min</span></div><div className="st-path-progress-bar"><i style={{ width: `${progress}%` }} /></div></div>}
      <div className={`st-path-scroll ${state.run.running && !state.run.paused && !state.run.awaitingNext ? 'is-running' : ''}`} ref={pathScrollRef} style={{ maxHeight: pathScrollMaxHeight, overflow: state.run.finished ? 'visible' : undefined }}>
        <div className="st-road-map" style={{ aspectRatio: `${ROAD_WIDTH} / ${mapHeight}` }}>
          <div className="st-road-canvas" ref={mapRef} style={{ ...roadStyle, width: '100%', aspectRatio: `${ROAD_WIDTH} / ${mapHeight}` }}>
            <svg className="st-road-svg" viewBox={`0 0 ${ROAD_WIDTH} ${mapHeight}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              <defs>
                <mask id="st-road-travel-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={ROAD_WIDTH} height={mapHeight}>
                  <rect x="0" y="0" width={ROAD_WIDTH} height={mapHeight} fill="black" />
                  <path ref={drivenRef} d={pathD} fill="none" stroke="white" strokeWidth="80" strokeDasharray={`${drivenLength} ${Math.max(roadMetrics.total, 1)}`} />
                </mask>
              </defs>
              <path className="st-road-edge" d={pathD} />
              <path className="st-road-surface" d={pathD} />
              <path ref={roadRef} className="st-road-center" d={pathD} />
              <path className="st-road-driven" d={pathD} mask="url(#st-road-travel-mask)" />
            </svg>
            <span className={`st-road-endpoint start ${robotStopIndex === -1 ? 'robot-at-start' : ''}`} style={{ left: `${ROAD_START.x / ROAD_WIDTH * 100}%`, top: `${ROAD_START.y / mapHeight * 100}%` }} aria-label="Start"><i className="fas fa-play" aria-hidden="true" /></span>
            {pathSessions.map((session, index) => {
              const point = stopPoints[index]; const allDone = session.tasks.length > 0 && session.tasks.every((task) => task.status === 'done');
              const status = allDone ? 'done' : index === nextSessionIndex || session.tasks.some((task) => task.status === 'active') || (state.run.awaitingNext && state.run.sessionIndex === index) ? 'active' : 'todo';
              const side = index % 2 === 0 ? 'right' : 'left';
              const circleOffset = roadMetrics.stopOffsets[index] || STOP_CIRCLE_INITIAL_OFFSET;
              const circleGroupOffset = circleOffset - STOP_CIRCLE_DIAMETER / 2;
              const connectorLength = Math.max(0, circleOffset - STOP_CIRCLE_RADIUS);
              const shownTasks = expanded.has(index) ? session.tasks : session.tasks.slice(0, 1);
              const moreCount = session.tasks.length - shownTasks.length;
              return <Fragment key={session.id}>
                {STOPS_BESIDE_ROAD && <span className={`st-road-dot ${status}`} style={{ left: `${point.x / ROAD_WIDTH * 100}%`, top: `${point.y / mapHeight * 100}%` }} />}
                {STOPS_BESIDE_ROAD && <span className={`st-road-connector ${side} ${status}`} style={{ left: `${point.x / ROAD_WIDTH * 100}%`, top: `${point.y / mapHeight * 100}%`, width: `${connectorLength}px` }} />}
                <div className={`st-road-stop-group ${STOPS_BESIDE_ROAD ? 'beside' : 'on-road'} ${side}`} style={{ left: `${point.x / ROAD_WIDTH * 100}%`, top: `${point.y / mapHeight * 100}%`, '--stop-group-offset': `${circleGroupOffset}px` } as CSSProperties}>
                  <button type="button" className={`st-road-pin ${status} ${highlighted === index ? 'arrived' : ''}`} aria-label={`Highlight session ${index + 1}: ${session.title}`} onClick={() => highlightCard(index)}>{status === 'done' ? <i className="fas fa-check" aria-hidden="true" /> : <span>{index + 1}</span>}</button>
                  <article className={`st-road-card ${status} ${highlighted === index ? 'highlighted' : ''}`}>
                    <span className="st-road-card-tab">{String(index + 1).padStart(2, '0')}</span><button type="button" className="st-road-card-edit" aria-label={`Edit session ${index + 1}: ${session.title}`} title={`Edit ${session.title}`} onClick={() => requestEdit(index)}><i className="fas fa-pen" /></button>
                    <strong className="st-road-card-title">{session.title}</strong>
                    <ul>{shownTasks.map((task) => { const taskIndex = session.tasks.findIndex((entry) => entry.id === task.id); const isNext = nextTarget?.sessionIndex === index && nextTarget.taskIndex === taskIndex; return <li key={task.id} className={`${task.status}${isNext ? ' up-next' : ''}`}><i className="st-road-task-status" aria-hidden="true">{task.status === 'done' ? '✓' : ''}</i><span>{task.title} · {task.minutes} min · {task.difficulty}{isNext && <small className="st-road-next">up next</small>}</span></li>; })}</ul>
                    {session.tasks.length > 1 && <button className="st-road-more" type="button" onClick={() => toggleMore(index)}>{expanded.has(index) ? 'Show less' : `+${moreCount} more`}</button>}
                  </article>
                </div>
              </Fragment>;
            })}
            {!pathSessions.length && <div className="st-road-empty-callout"><b>No sessions yet</b><button type="button" className="st-btn primary small" onClick={requestSetup}>Plan your day</button></div>}
            <div className={`st-path-avatar ${robotStopIndex === -1 ? 'at-start' : ''} ${driving ? 'driving' : ''} ${hopping ? 'hopping' : ''} ${jumping ? 'jumping' : ''} ${celebration ? `celebrating ${celebration}` : ''}`} ref={avatarRef} data-expression={robotExpression} aria-label={robotLabel}>
              <span className="st-path-avatar-shadow" /><span className="st-path-avatar-bob"><RobotFace state={robotState} loading={robotLoading} loadingReason={driving ? 'arrived-at-session' : 'timer-state'} size={PATH_ROBOT_SIZE} label={robotLabel} /></span>
            </div>
            <span className="st-road-endpoint finish" style={{ left: `${finishPoint.x / ROAD_WIDTH * 100}%`, top: `${finishPoint.y / mapHeight * 100}%` }} aria-label="Finish"><i className="fas fa-flag-checkered" aria-hidden="true" /></span>
            {state.run.finished && <div className="st-path-finish-message" style={{ top: `calc(${finishPoint.y / mapHeight * 100}% + ${PATH_ROBOT_SIZE / 2 + PATH_TICK_BADGE_SIZE + FINISH_LABEL_GAP}px)`, height: `${FINISH_LABEL_HEIGHT}px` }} role="status">We did it!</div>}
          </div>
        </div>
      </div>
      {pathDebug && <pre className="st-path-debug">{stopPoints.map((_, index) => {
        const clearance = roadMetrics.stopClearances[index];
        return `Stop ${index + 1}: ${Number.isFinite(clearance) ? `${clearance.toFixed(1)} px` : 'measuring'} · ${Number.isFinite(clearance) && clearance >= 8 ? 'PASS' : Number.isFinite(clearance) ? 'FAIL' : '—'}`;
      }).join('\n')}</pre>}
    </>;
  }

  const stripRobotState = robotExpression === 'tick' || robotExpression === 'proud' ? 'done' : robotExpression === 'celebrating' ? 'celebrating' : robotExpression === 'happy' || robotExpression === 'traveling' ? 'happy' : robotExpression === 'focus' ? 'focus' : robotExpression === 'paused' ? 'paused' : 'idle';
  return <section className="st-card st-session-path" aria-label="Session path map">
    <div className="st-card-head"><div><span className="st-eyebrow">YOUR LEARNING PATH</span><h2>Session Path</h2></div><div className="st-path-actions"><button type="button" className="st-icon-btn" title="Edit sessions" aria-label="Edit sessions" onClick={() => { requestSetup(); if (plan.sessions.length) requestEdit(0); }}><i className="fas fa-pen" /></button><button type="button" className="st-icon-btn" title="Reset session plan" aria-label="Reset session plan" onClick={requestReset}><i className="fas fa-rotate-left" /></button></div></div>
    <button type="button" className="st-path-strip" aria-expanded={mapExpanded} aria-controls="st-expanded-path-map" onClick={() => setMapExpanded((open) => !open)}>
      <span className="st-path-strip-start" aria-label="Start">{robotStopIndex === -1 && <RobotFace state={stripRobotState} loading={robotLoading} size={22} label="Robot at start" />}<span>Start</span></span>
      {plan.sessions.map((session, index) => {
        const done = session.tasks.length > 0 && session.tasks.every((task) => task.status === 'done');
        const current = index === nextSessionIndex && !done;
        const hasRobot = robotStopIndex === index;
        return <span className={`st-path-strip-stop ${done ? 'done' : current ? 'current' : 'todo'}`} key={session.id} aria-label={`Session ${index + 1}: ${done ? 'done' : current ? 'current' : 'upcoming'}`}>
          {hasRobot ? <RobotFace state={stripRobotState} loading={robotLoading} size={22} label={robotLabel} /> : done ? <i className="fas fa-check" aria-hidden="true" /> : <span>{index + 1}</span>}
        </span>;
      })}
      <span className="st-path-strip-finish" aria-label="Finish"><i className="fas fa-flag-checkered" aria-hidden="true" />{robotStopIndex === pathSessions.length && pathSessions.length > 0 && <RobotFace state={stripRobotState} loading={robotLoading} size={22} label="Robot at finish" />}</span>
      <span className="st-path-strip-label">{mapExpanded ? 'Hide map' : 'Show map'}</span>
    </button>
    {/* DEV ONLY, remove before release: use ?pathdemo=1 (optionally ?sessions=6) to animate the route without changing timer state. */}
    {demoMode && <div className="st-path-demo-controls"><span>DEV ONLY · path movement preview</span><button type="button" onClick={() => setDemoStop((stop) => Math.max(-1, stop - 1))} disabled={demoStop <= -1}>Prev stop</button><button type="button" onClick={() => setDemoStop((stop) => Math.min(pathSessions.length, stop + 1))} disabled={demoStop >= pathSessions.length}>Next stop</button></div>}
    <div id="st-expanded-path-map" hidden={!mapExpanded}>{mapExpanded && renderPath(demoMode ? { ...plan, sessions: pathSessions } : plan)}</div>
  </section>;
}
const STORE = 'flametech-settimer-v1';
const EVENTS = 'flametech-calendar-events';
const THEME = 'flametech-theme';
const PRESETS = [15, 25, 45, 60];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const RING = 2 * Math.PI * 104;

const pad = (n: number) => String(n).padStart(2, '0');
const mmss = (ms: number) => { const s = Math.ceil(Math.max(0, ms) / 1000); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
const hms = (ms: number) => { const s = Math.floor(ms / 1000); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`; };
const localKey = (d: Date) => dayApi()?.getLocalDateKey(d) || '';
/* Same key format as calendar.html, so both calendars share events. */
const eventKey = (d: Date) => d.toISOString().slice(0, 10);
const eventFromKey = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  if (!y || !m || !d) return null;
  for (const o of [0, 1, -1]) { const c = new Date(y, m - 1, d + o); if (eventKey(c) === k) return c; }
  return null;
};
const label = (e: CalEvent) => (typeof e === 'string' ? e : e.title || e.text || 'Event');

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        goal: Number.isFinite(raw.goal) ? raw.goal : 4,
        duration: Number(raw.duration) > 0 ? Number(raw.duration) : 25,
        tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
        habits: Array.isArray(raw.habits) ? raw.habits : [],
        log: raw.log && typeof raw.log === 'object' ? raw.log : {},
      };
    }
  } catch { /* use defaults */ }
  return { goal: 4, duration: 25, tasks: [], habits: [], log: {} };
}

function readEvents(): Record<string, CalEvent[]> {
  try { const v = JSON.parse(localStorage.getItem(EVENTS) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}

function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [660, 880, 1100].forEach((f, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.22;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.start(t); o.stop(t + 0.22);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch { /* sound is optional */ }
}

export default function SetTimer({ onClose }: { onClose?: () => void }) {
  const [light, setLight] = useState(() => (localStorage.getItem(THEME) || 'light') === 'light');
  const [pageTab, setPageTab] = useState<TimerPageTab>(readTimerPageTab);
  const [focusDismissed, setFocusDismissed] = useState(false);
  const pageTabButtons = useRef<Array<HTMLButtonElement | null>>([]);
  const chartSvgRef = useRef<SVGSVGElement>(null);
  const [saved, setSaved] = useState<Saved>(load);
  const [sessionHistory, setSessionHistory] = useState<HistoryRow[]>(readSessionHistory);
  const [sharedPlan, setSharedPlan] = useState<PlanState>(readPlan);
  const [clockTick, setClockTick] = useState(0);
  const [mode, setMode] = useState<Mode>('timer');
  const [chartMode, setChartMode] = useState<'focus' | 'sessions' | 'habits'>(() => { const savedTab = localStorage.getItem('flametech-progress-tab'); return savedTab === 'tasks' ? 'sessions' : savedTab === 'habits' || savedTab === 'focus' ? savedTab : 'sessions'; });
  const [historyWeekOffset, setHistoryWeekOffset] = useState(0);
  const [chartSize, setChartSize] = useState({ width: 700, height: 248 });
  const [chartTooltipIndex, setChartTooltipIndex] = useState<number | null>(null);
  const [dayKey, setDayKey] = useState(() => currentDay());
  const [openHistoryDay, setOpenHistoryDay] = useState<string | null>(() => currentDay());
  const [calendarExpanded, setCalendarExpanded] = useState(readCalendarOpen);

  useEffect(() => {
    const svg = chartSvgRef.current;
    if (!svg || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setChartSize((previous) => previous.width === width && previous.height === height ? previous : { width, height });
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  /* countdown timer */
  const [totalMs, setTotalMs] = useState(saved.duration * 60000);
  const [leftMs, setLeftMs] = useState(saved.duration * 60000);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [activeTask, setActiveTask] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const endAt = useRef(0);
  const lastTick = useRef(0);
  const accrued = useRef(0);
  const activeTaskRef = useRef<string | null>(null);
  activeTaskRef.current = activeTask;

  /* stopwatch */
  const [swMs, setSwMs] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const [laps, setLaps] = useState<Lap[]>([]);
  const swBase = useRef(0);

  const today = dayKey;
  const livePlan = sharedPlan;
  const planIsRunning = sharedPlan.run.running && !sharedPlan.run.paused && !sharedPlan.run.awaitingNext;
  const focusMode = planIsRunning && !focusDismissed;
  const todayDate = useMemo(() => { const [year, month, day] = dayKey.split('-').map(Number); return new Date(year, month - 1, day); }, [dayKey]);
  const todayLog = saved.log[today] || { sessions: 0, focusSec: 0 };

  const selectPageTab = (nextTab: TimerPageTab) => {
    setPageTab(nextTab);
    try { localStorage.setItem(SET_TIMER_TAB_KEY, nextTab); } catch { /* Tabs work without persistent storage. */ }
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.hash = nextTab;
      window.history.replaceState(null, '', `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
    } catch { /* The selected tab remains available for this page session. */ }
  };
  const handlePageTabKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const tabs: TimerPageTab[] = ['today', 'plan', 'progress'];
    const currentIndex = tabs.indexOf(pageTab);
    const nextIndex = event.key === 'ArrowRight' ? (currentIndex + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (currentIndex + tabs.length - 1) % tabs.length
        : event.key === 'Home' ? 0
          : event.key === 'End' ? tabs.length - 1 : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    selectPageTab(nextTab);
    pageTabButtons.current[nextIndex]?.focus();
  };

  useEffect(() => {
    const syncHash = () => {
      const nextTab = window.location.hash.slice(1).toLowerCase();
      if (nextTab === 'today' || nextTab === 'plan' || nextTab === 'progress') setPageTab(nextTab);
    };
    const syncStorage = (event: StorageEvent) => {
      if (event.key !== SET_TIMER_TAB_KEY) return;
      if (event.newValue === 'today' || event.newValue === 'plan' || event.newValue === 'progress') setPageTab(event.newValue);
    };
    window.addEventListener('hashchange', syncHash);
    window.addEventListener('storage', syncStorage);
    return () => {
      window.removeEventListener('hashchange', syncHash);
      window.removeEventListener('storage', syncStorage);
    };
  }, []);
  useEffect(() => {
    if (planIsRunning) {
      setFocusDismissed(false);
      if (pageTab !== 'today') selectPageTab('today');
    } else {
      setFocusDismissed(false);
    }
  }, [planIsRunning]);

  useEffect(() => {
    document.documentElement.classList.add('st-page-active');
    document.body.classList.add('st-page-active');
    return () => {
      document.documentElement.classList.remove('st-page-active');
      document.body.classList.remove('st-page-active');
    };
  }, []);
  useEffect(() => {
    const sync = (event?: Event) => setSharedPlan((event as CustomEvent<PlanState> | undefined)?.detail || readPlan());
    const onStorage = (event: StorageEvent) => { if (!event.key || event.key === PLAN_KEY) sync(); };
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('flametech-timer') : null;
    const onMessage = (event: MessageEvent<PlanState>) => { if (event.data?.run && Array.isArray(event.data.sessions)) setSharedPlan(event.data); };
    const ticker = window.setInterval(() => setClockTick(Date.now()), 1000);
    window.addEventListener('flametech-timer-state-change', sync); window.addEventListener('flametech-timer-change', sync); window.addEventListener('flametech-day-change', sync); window.addEventListener('storage', onStorage); channel?.addEventListener('message', onMessage);
    return () => { window.clearInterval(ticker); window.removeEventListener('flametech-timer-state-change', sync); window.removeEventListener('flametech-timer-change', sync); window.removeEventListener('flametech-day-change', sync); window.removeEventListener('storage', onStorage); channel?.removeEventListener('message', onMessage); channel?.close(); };
  }, []);
  useEffect(() => {
    const onDay = (event: Event) => {
      const nextDay = (event as CustomEvent<{ newDate?: string }>).detail?.newDate || currentDay();
      setDayKey(nextDay);
      setOpenHistoryDay(nextDay);
    };
    window.addEventListener('flametech-day-change', onDay);
    return () => window.removeEventListener('flametech-day-change', onDay);
  }, []);

  useEffect(() => { localStorage.setItem(STORE, JSON.stringify(saved)); }, [saved]);
  useEffect(() => { const sync = () => setSessionHistory(readSessionHistory()); const onStorage = (event: StorageEvent) => { if (!event.key || event.key === HISTORY_KEY || event.key === PLAN_KEY) sync(); }; const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('flametech-timer') : null; channel?.addEventListener('message', sync); sync(); window.addEventListener('flametech-session-history-change', sync); window.addEventListener('flametech-timer-change', sync); window.addEventListener('flametech-day-change', sync); window.addEventListener('storage', onStorage); return () => { window.removeEventListener('flametech-session-history-change', sync); window.removeEventListener('flametech-timer-change', sync); window.removeEventListener('flametech-day-change', sync); window.removeEventListener('storage', onStorage); channel?.removeEventListener('message', sync); channel?.close(); }; }, []);
  useEffect(() => {
    const syncMiniTimerSession = () => setSaved(load());
    window.addEventListener('flametech-settimer-update', syncMiniTimerSession);
    return () => window.removeEventListener('flametech-settimer-update', syncMiniTimerSession);
  }, []);
  useEffect(() => {
    const nextTheme = light ? 'light' : 'dark';
    localStorage.setItem(THEME, nextTheme);
    window.dispatchEvent(new CustomEvent('flametech-theme-change', { detail: nextTheme }));
  }, [light]);

  const bumpLog = useCallback((patch: (l: DayLog) => DayLog) => {
    setSaved((s) => {
      const k = localKey(new Date());
      return { ...s, log: { ...s.log, [k]: patch(s.log[k] || { sessions: 0, focusSec: 0 }) } };
    });
  }, []);

  const flush = useCallback(() => {
    const whole = Math.floor(accrued.current);
    if (whole > 0) { accrued.current -= whole; bumpLog((l) => ({ ...l, focusSec: l.focusSec + whole })); }
  }, [bumpLog]);

  const finish = useCallback(() => {
    flush();
    setRunning(false); setFinished(true); setLeftMs(0);
    bumpLog((l) => ({ ...l, sessions: l.sessions + 1 }));
    const id = activeTaskRef.current;
    if (id) setSaved((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: true, completedOn: localKey(new Date()) } : t)) }));
    window.dispatchEvent(new CustomEvent('flametech-mini-focus-control', { detail: { action: 'finish' } }));
    beep();
  }, [flush, bumpLog]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      accrued.current += (now - lastTick.current) / 1000;
      lastTick.current = now;
      if (accrued.current >= 1) flush();
      const left = Math.max(0, endAt.current - now);
      setLeftMs(left);
      if (left <= 0) finish();
    }, 200);
    return () => window.clearInterval(id);
  }, [running, flush, finish]);

  useEffect(() => {
    if (!swRunning) return;
    const id = window.setInterval(() => setSwMs(Date.now() - swBase.current), 100);
    return () => window.clearInterval(id);
  }, [swRunning]);

  useEffect(() => {
    const previous = document.title;
    if (running) document.title = `${mmss(leftMs)} · Focus`;
    return () => { document.title = previous; };
  }, [running, leftMs]);

  const startTimer = () => {
    if (running) return;
    const from = leftMs > 0 ? leftMs : totalMs;
    endAt.current = Date.now() + from; lastTick.current = Date.now();
    setLeftMs(from); setFinished(false); setRunning(true);
    window.dispatchEvent(new CustomEvent('flametech-mini-focus-control', { detail: { action: 'start', durationMs: from } }));
  };
  const pauseTimer = () => { if (!running) return; flush(); setRunning(false); window.dispatchEvent(new CustomEvent('flametech-mini-focus-control', { detail: { action: 'pause' } })); };
  const setLength = (minutes: number, taskId: string | null = null) => {
    const m = Math.min(14400, Math.max(1, Math.round(minutes)));
    flush(); setRunning(false); setFinished(false); setActiveTask(taskId);
    setTotalMs(m * 60000); setLeftMs(m * 60000);
    setSaved((s) => ({ ...s, duration: m }));
  };
  const resetTimer = () => { flush(); setRunning(false); setFinished(false); setLeftMs(totalMs); window.dispatchEvent(new CustomEvent('flametech-mini-focus-control', { detail: { action: 'reset', durationMs: totalMs } })); };

  const startWatch = () => { swBase.current = Date.now() - swMs; setSwRunning(true); };
  const pauseWatch = () => setSwRunning(false);
  const lapWatch = () => setLaps((l) => [{ n: l.length + 1, split: swMs - (l[0]?.total ?? 0), total: swMs }, ...l]);
  const resetWatch = () => { setSwRunning(false); setSwMs(0); setLaps([]); };

  const switchMode = (m: Mode) => { if (m !== mode) { pauseTimer(); pauseWatch(); setMode(m); } };

  /* tasks */
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState(25);
  const [priority, setPriority] = useState<Priority>('medium');
  const [habitTitle, setHabitTitle] = useState('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const addTask = (e: FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    const duration = Math.min(14400, Math.max(1, minutes || 25));
    if (editingTaskId) {
      setSaved((s) => ({ ...s, tasks: s.tasks.map((task) => task.id === editingTaskId ? { ...task, title: t, minutes: duration, priority } : task) }));
      setEditingTaskId(null);
    } else {
      setSaved((s) => ({ ...s, tasks: [{ id: `${Date.now()}`, title: t, minutes: duration, priority, done: false, createdOn: localKey(new Date()) }, ...s.tasks] }));
    }
    setTitle('');
  };
  const editTask = (task: Task) => { setEditingTaskId(task.id); setTitle(task.title); setMinutes(task.minutes); setPriority(task.priority); document.getElementById('st-task-input')?.focus(); };
  const cancelEditTask = () => { setEditingTaskId(null); setTitle(''); };
  const toggleTask = (id: string) => setSaved((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: !t.done, completedOn: !t.done ? localKey(new Date()) : undefined } : t)) }));
  const removeTask = (id: string) => { if (activeTask === id) setActiveTask(null); setSaved((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) })); };
  const runTask = (t: Task) => { setMode('timer'); setLength(t.minutes, t.id); endAt.current = Date.now() + t.minutes * 60000; lastTick.current = Date.now(); setRunning(true); window.dispatchEvent(new CustomEvent('flametech-mini-focus-control', { detail: { action: 'start', durationMs: t.minutes * 60000 } })); };
  useEffect(() => {
    if (!planIsRunning) return;
    if (running) pauseTimer();
    if (swRunning) pauseWatch();
  }, [planIsRunning, running, swRunning]);
  const addHabit = (e: FormEvent) => {
    e.preventDefault(); const value = habitTitle.trim(); if (!value) return;
    setSaved((s) => ({ ...s, habits: [{ id: `${Date.now()}`, title: value, checks: [] }, ...s.habits] })); setHabitTitle('');
  };
  const toggleHabit = (id: string, day: string) => setSaved((s) => ({ ...s, habits: s.habits.map((h) => h.id !== id ? h : { ...h, checks: h.checks.includes(day) ? h.checks.filter((d) => d !== day) : [...h.checks, day] }) }));
  const removeHabit = (id: string) => setSaved((s) => ({ ...s, habits: s.habits.filter((h) => h.id !== id) }));

  /* derived */
  const planToday = sharedPlan.planDate === today && sharedPlan.sessions.some((session) => session.tasks.length > 0);
  const todaySummary = getDaySummary(today, sessionHistory, planToday ? sharedPlan : null);
  const liveTask = sharedPlan.sessions[sharedPlan.run.sessionIndex]?.tasks[sharedPlan.run.taskIndex];
  const liveElapsedMin = sharedPlan.run.running && liveTask ? Math.max(0, (liveTask.minutes * 60000 - Math.max(0, (sharedPlan.run.endTimestamp || Date.now()) - (clockTick || Date.now()))) / 60000) : 0;
  const doneTasks = planToday ? todaySummary.tasksCompleted : saved.tasks.filter((t) => t.done).length;
  const plannedTasksToday = planToday ? sharedPlan.sessions.reduce((n, session) => n + session.tasks.length, 0) : saved.tasks.length;
  const focusTodayMin = todaySummary.focusMinutes + liveElapsedMin;
  const plannedFocusMin = planToday ? sharedPlan.sessions.reduce((n, session) => n + session.tasks.reduce((sum, task) => sum + task.minutes, 0), 0) : DAILY_FOCUS_GOAL_MIN;
  const sessionsGoal = planToday ? sharedPlan.sessions.length : DAILY_SESSION_GOAL;
  const sessionsPct = sessionsGoal ? Math.min(100, Math.round(todaySummary.sessionsCompleted / sessionsGoal * 100)) : 0;
  const streak = useMemo(() => {
    let n = 0; const d = new Date();
    if (!(saved.log[localKey(d)]?.sessions > 0)) d.setDate(d.getDate() - 1);
    while (saved.log[localKey(d)]?.sessions > 0) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }, [saved.log]);
  const bestStreak = useMemo(() => {
    const days = Object.keys(saved.log).filter((key) => saved.log[key]?.sessions > 0).sort();
    let best = 0; let run = 0; let previous: Date | null = null;
    days.forEach((key) => { const date = new Date(`${key}T12:00:00`); if (previous) { const gap = Math.round((date.getTime() - previous.getTime()) / 86400000); run = gap === 1 ? run + 1 : 1; } else run = 1; best = Math.max(best, run); previous = date; });
    return best;
  }, [saved.log]);
  const weekStart = useMemo(() => { const d = new Date(todayDate); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + historyWeekOffset * 7); return d; }, [historyWeekOffset, todayDate]);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart); d.setDate(d.getDate() + i); const key = getDayKey(d, dayApi()?.DAY_START_HOUR || 0); const summary = getDaySummary(key, sessionHistory, key === today ? livePlan : null); return { date: d, key, day: DAYS[d.getDay()], today: key === today, min: summary.focusMinutes || Math.round((saved.log[key]?.focusSec || 0) / 60), sessions: summary.sessionsCompleted, summary, tasks: saved.tasks.filter((t) => t.completedOn === key).length, habits: saved.habits.reduce((n, h) => n + Number(h.checks.includes(key)), 0) }; }), [weekStart, saved.log, saved.tasks, saved.habits, today, sessionHistory, livePlan]);
  const nextWeekAllowed = historyWeekOffset < 1;
  const activeHistoryDays = week.filter((item) => item.key <= today && (item.summary.tasksCompleted > 0 || item.summary.sessionsCompleted > 0 || item.min > 0)).length;
  const weekSessionsTotal = week.reduce((total, item) => total + item.summary.sessionsCompleted, 0);
  const weekFocusTotal = week.reduce((total, item) => total + item.min, 0);
  useEffect(() => { localStorage.setItem('flametech-progress-tab', chartMode); }, [chartMode]);
  useEffect(() => {
    try { localStorage.setItem(SET_TIMER_CALENDAR_OPEN_KEY, String(calendarExpanded)); } catch { /* Calendar remains usable without storage. */ }
  }, [calendarExpanded]);
  const chartValues = week.map((w) => chartMode === 'focus' ? w.min : chartMode === 'sessions' ? w.sessions : w.habits);
  const chartFutureDays = week.map((w) => w.date > todayDate);
  const chartRealIndexes = week.map((_, index) => index).filter((index) => !chartFutureDays[index]);
  const chartDataMax = Math.max(0, ...chartValues.filter((_, index) => !chartFutureDays[index]));
  const chartStep = chartMode === 'focus' ? chartDataMax <= 120 ? 30 : chartDataMax <= 240 ? 60 : 90 : Math.max(1, Math.ceil(Math.max(3, chartDataMax) / 4));
  const chartMax = Math.max(chartMode === 'focus' ? 90 : 3, Math.ceil(chartDataMax / chartStep) * chartStep);
  const chartTicks = Array.from({ length: Math.round(chartMax / chartStep) + 1 }, (_, index) => index * chartStep);
  const chartPlot = { left: 36, right: chartSize.width - 24, top: 28, bottom: chartSize.height - 32 };
  const chartX = (i: number) => chartPlot.left + i * (chartPlot.right - chartPlot.left) / 6;
  const chartY = (value: number) => chartPlot.bottom - Math.max(0, Math.min(chartMax, value)) / chartMax * (chartPlot.bottom - chartPlot.top);
  const chartPoints = chartRealIndexes.map((i) => `${chartX(i)},${chartY(chartValues[i])}`).join(' ');
  const firstFutureIndex = chartFutureDays.findIndex(Boolean);
  const futureIndexes = firstFutureIndex < 0 ? [] : week.map((_, index) => index).filter((index) => index >= firstFutureIndex);
  const lastRealIndex = chartRealIndexes[chartRealIndexes.length - 1];
  const futureLinePoints = futureIndexes.length
    ? chartRealIndexes.length
      ? `${chartX(lastRealIndex)},${chartY(chartValues[lastRealIndex])} ${chartX(firstFutureIndex)},${chartPlot.bottom} ${futureIndexes.slice(1).map((i) => `${chartX(i)},${chartPlot.bottom}`).join(' ')}`
      : futureIndexes.map((i) => `${chartX(i)},${chartPlot.bottom}`).join(' ')
    : '';
  const futureLineClass = `st-chart-future-line${FUTURE_LINE === 'dashed' ? ' dashed' : ''}`;
  const chartArea = chartRealIndexes.length
    ? `M ${chartX(chartRealIndexes[0])} ${chartPlot.bottom} L ${chartRealIndexes.map((i) => `${chartX(i)} ${chartY(chartValues[i])}`).join(' L ')} L ${chartX(chartRealIndexes[chartRealIndexes.length - 1])} ${chartPlot.bottom} Z`
    : '';
  const chartValueUnit = chartMode === 'focus' ? 'min' : chartMode === 'habits' ? 'habits' : 'sessions';
  const chartTooltip = chartTooltipIndex === null ? null : (() => {
    const index = chartTooltipIndex;
    const item = week[index];
    const value = chartFutureDays[index] ? null : chartValues[index];
    const dateLabel = item.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return { index, text: value === null ? `${dateLabel}: upcoming` : `${item.date.toLocaleDateString('en-US', { weekday: 'short' })}, ${dateLabel}: ${value} ${chartValueUnit}` };
  })();
  const weekLabel = `${MONTHS[weekStart.getMonth()].slice(0, 3)} ${weekStart.getDate()} – ${MONTHS[new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6).getMonth()].slice(0, 3)} ${new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6).getDate()}`;
  const completedDays = week.filter((w) => w.summary.focusMinutes > 0 || (w.today && liveElapsedMin > 0)).length;
  const weeklyPct = Math.round(completedDays / 7 * 100);
  const monthTasks = saved.tasks.filter((t) => t.completedOn?.slice(0, 7) === today.slice(0, 7) && t.createdOn?.slice(0, 7) === today.slice(0, 7)).length;
  const monthFocusHours = Math.floor(Object.entries(saved.log).filter(([k]) => k.startsWith(today.slice(0, 7))).reduce((n, [, l]) => n + l.focusSec, 0) / 3600);
  const monthTaskPct = saved.tasks.filter((t) => t.createdOn?.slice(0, 7) === today.slice(0, 7)).length
    ? Math.round(monthTasks / saved.tasks.filter((t) => t.createdOn?.slice(0, 7) === today.slice(0, 7)).length * 100) : 0;
  const focusLabel = `${Math.floor(focusTodayMin / 60)}h ${Math.floor(focusTodayMin % 60)}m`;
  const goalPct = Math.min(100, Math.round(focusTodayMin / Math.max(1, plannedFocusMin) * 100));

  const progress = mode === 'timer' ? (totalMs ? leftMs / totalMs : 0) : (swMs % 60000) / 60000;
  const status = mode === 'timer' ? (finished ? 'Done' : running ? 'Focusing' : leftMs < totalMs ? 'Paused' : 'Ready') : (swRunning ? 'Running' : swMs > 0 ? 'Paused' : 'Ready');
  const shown = mode === 'timer' ? mmss(leftMs) : hms(swMs);
  const waitingTarget = sharedPlan.run.awaitingNext ? nextPlanTask(sharedPlan) : null;
  const storedSelectionValid = sharedPlan.sessions.some((session) => session.id === sharedPlan.selectedSessionId && session.tasks.some((task) => task.id === sharedPlan.selectedTaskId && task.status !== 'done'));
  const selectedSessionIndex = planToday ? Math.max(0, storedSelectionValid ? sharedPlan.sessions.findIndex((session) => session.id === sharedPlan.selectedSessionId) : waitingTarget?.sessionIndex ?? (sharedPlan.run.running || sharedPlan.run.paused ? sharedPlan.run.sessionIndex : sharedPlan.sessions.findIndex((session) => session.tasks.some((task) => task.status !== 'done')))) : -1;
  const selectedSession = selectedSessionIndex >= 0 ? sharedPlan.sessions[selectedSessionIndex] : undefined;
  const selectedTaskIndex = selectedSession ? Math.max(0, storedSelectionValid && sharedPlan.selectedSessionId === selectedSession.id ? selectedSession.tasks.findIndex((task) => task.id === sharedPlan.selectedTaskId) : waitingTarget?.sessionIndex === selectedSessionIndex ? waitingTarget.taskIndex : sharedPlan.run.sessionIndex === selectedSessionIndex && (sharedPlan.run.running || sharedPlan.run.paused) ? sharedPlan.run.taskIndex : selectedSession.tasks.findIndex((task) => task.status !== 'done')) : -1;
  const selectedTask = selectedSession?.tasks[selectedTaskIndex];
  const focusSession = sharedPlan.run.awaitingNext ? sharedPlan.sessions[sharedPlan.run.sessionIndex] : selectedSession;
  const focusTask = sharedPlan.run.awaitingNext
    ? sharedPlan.sessions[sharedPlan.run.sessionIndex]?.tasks[sharedPlan.run.taskIndex]
    : selectedTask;
  const focusSessionIndex = sharedPlan.run.awaitingNext ? sharedPlan.run.sessionIndex : selectedSessionIndex;
  const focusTaskIndex = sharedPlan.run.awaitingNext ? sharedPlan.run.taskIndex : selectedTaskIndex;
  const nextPlanTarget = sharedPlan.run.running || sharedPlan.run.paused || sharedPlan.run.awaitingNext
    ? nextPlanTask(sharedPlan)
    : selectedTask ? { sessionIndex: selectedSessionIndex, taskIndex: selectedTaskIndex } : null;
  const nextPlanTaskItem = nextPlanTarget
    ? sharedPlan.sessions[nextPlanTarget.sessionIndex]?.tasks[nextPlanTarget.taskIndex]
    : undefined;
  const planTimerStatus = sharedPlan.run.running ? 'In focus' : sharedPlan.run.paused ? 'Paused' : sharedPlan.run.awaitingNext ? 'Task done' : sharedPlan.run.finished ? 'All done' : 'Ready';
  const planTimerLeft = sharedPlan.run.running ? Math.max(0, (sharedPlan.run.endTimestamp || Date.now()) - (clockTick || Date.now())) : sharedPlan.run.paused ? sharedPlan.run.remainingMsWhenPaused || 0 : selectedTask ? selectedTask.minutes * 60000 : 0;
  const planTimerProgress = selectedTask?.minutes ? 1 - Math.min(selectedTask.minutes * 60000, planTimerLeft) / (selectedTask.minutes * 60000) : 0;
  const cardStatus = planToday ? planTimerStatus : status;
  const cardShown = planToday ? mmss(planTimerLeft) : shown;
  const cardProgress = planToday ? planTimerProgress : progress;
  const todayRobotState = planToday
    ? sharedPlan.run.awaitingNext ? 'done' : sharedPlan.run.finished ? 'happy' : sharedPlan.run.paused ? 'paused' : sharedPlan.run.running ? 'focus' : 'idle'
    : running || swRunning ? 'focus' : finished ? 'happy' : 'idle';
  const now = new Date();

  return (
    <div className={`st-root ${light ? 'st-light' : 'st-dark'}`}>
      <div className="st-layout">
        <aside className="st-sidebar" aria-label="FlameTech navigation">
          <a className="st-sidebar-brand" href="/home"><span><i className="fas fa-fire" aria-hidden="true" /></span><b>FlameTech</b></a>
          <p className="st-sidebar-label">WORKSPACE</p>
          <nav className="st-sidebar-nav">
            <a href="/home"><i className="fas fa-house" aria-hidden="true" />Room</a>
            <a href="/set-timer" className="active" aria-current="page"><i className="fas fa-stopwatch" aria-hidden="true" />Focus &amp; habits</a>
            <a href="/calendar.html"><i className="fas fa-calendar-days" aria-hidden="true" />Calendar</a>
            <a href="/progress"><i className="fas fa-chart-line" aria-hidden="true" />Progress</a>
          </nav>
          <p className="st-sidebar-label">LEARNING</p>
          <nav className="st-sidebar-nav">
            <a href="/playground"><i className="fas fa-flask" aria-hidden="true" />Code Playground</a>
            <a href="/skills"><i className="fas fa-list-check" aria-hidden="true" />Skills Roadmap</a>
          </nav>
          <div className="st-sidebar-bottom"><a href="/login"><i className="fas fa-user" aria-hidden="true" />Login / Register</a></div>
        </aside>
        <main className="st-main-area">
        <div className="st-shell">
        <header className="st-head">
          <div>
            <p className="st-eyebrow">YOUR PRODUCTIVITY SPACE</p>
            <h1>Focus &amp; Habit Tracker</h1>
            <p>{`${DAYS[now.getDay()]}, ${MONTHS[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()} · Stay focused, build habits, and make progress every day.`}</p>
          </div>
          <div className="st-head-actions">
            <span className="st-system-status"><i /> Your progress saves automatically</span>
            <button type="button" className="st-btn primary small" onClick={() => selectPageTab('plan')}><i className="fas fa-list-check" /> Sessions &amp; tasks</button>
            <button type="button" className="st-round" onClick={() => setLight((v) => !v)} aria-label={light ? 'Switch to dark mode' : 'Switch to light mode'}>
              <i className={`fas ${light ? 'fa-sun' : 'fa-moon'}`} />
            </button>
            {onClose && <button type="button" className="st-pill" onClick={onClose}><i className="fas fa-arrow-left" /> Back</button>}
          </div>
        </header>

        <div className={`st-page-tabs${focusMode ? ' is-focus' : ''}`} role="tablist" aria-label="Set Timer views" onKeyDown={handlePageTabKeyDown}>
          {(['today', 'plan', 'progress'] as const).map((tab, index) => (
            <button
              key={tab}
              ref={(element) => { pageTabButtons.current[index] = element; }}
              type="button"
              role="tab"
              id={`st-tab-${tab}`}
              aria-selected={pageTab === tab}
              aria-controls="st-tab-content"
              tabIndex={pageTab === tab ? 0 : -1}
              onClick={() => selectPageTab(tab)}
            >
              {tab === 'today' ? 'Today' : tab === 'plan' ? 'Plan' : 'Progress'}
            </button>
          ))}
        </div>
        <div id="st-tab-content" className={`st-tab-content st-tab-${pageTab}`} role="tabpanel" aria-labelledby={`st-tab-${pageTab}`} tabIndex={0}>
        <section className="st-stats" aria-label="Today at a glance" hidden={pageTab !== 'progress'}>
          <Stat tone="g" icon="fa-hourglass-half" name="Focus time" value={focusLabel} note={`${todaySummary.sessionsCompleted} completed ${todaySummary.sessionsCompleted === 1 ? 'session' : 'sessions'}`} pct={Math.min(100, goalPct)} />
          <Stat tone="a" icon="fa-bolt" name="Sessions done" value={`${todaySummary.sessionsCompleted}/${sessionsGoal}`} note={`${sessionsPct}% of daily goal`} pct={sessionsPct} />
          <Stat tone="p" icon="fa-list-check" name="Tasks done" value={`${doneTasks}/${plannedTasksToday}`} note={plannedTasksToday ? `${Math.max(0, plannedTasksToday - doneTasks)} still open` : 'No tasks yet'} pct={plannedTasksToday ? (doneTasks / plannedTasksToday) * 100 : 0} />
        </section>

        <div className={`st-dashboard-grid st-tab-grid st-tab-grid-${pageTab}`}>
          <main className="st-main-column">
          <section className="st-card st-timer st-today-card" aria-label="Today focus session" hidden={pageTab !== 'today'}>
            <div className="st-timer-heading"><div><span className="st-eyebrow">TODAY</span><h2><i className="fas fa-bolt st-title-icon" aria-hidden="true" />{planToday ? 'Focus session' : 'Quick Timer'}</h2></div><span className={`st-status ${planToday ? sharedPlan.run.running ? 'active' : '' : running || swRunning ? 'active' : ''}`}><i /> <span aria-live="polite">{cardStatus}</span></span></div>
            <p className="st-today-context">{planToday && focusSession && focusTask
              ? `Session ${focusSessionIndex + 1} of ${sharedPlan.sessions.length} · Task ${focusTaskIndex + 1} of ${focusSession.tasks.length}`
              : 'Quick timer'}</p>
            <RobotFace state={todayRobotState} loading={planToday && sharedPlan.run.running ? 'on' : 'off'} size={64} label="Focus session robot" />
            <div className={`st-ring${planToday ? sharedPlan.run.running ? ' live' : '' : running || swRunning ? ' live' : ''}`}>
              <svg viewBox="0 0 240 240" aria-hidden="true">
                <defs><linearGradient id="stGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="var(--st-p2)" /><stop offset="100%" stopColor="var(--st-pd)" /></linearGradient></defs>
                <circle cx="120" cy="120" r="104" className="st-track" />
                <circle cx="120" cy="120" r="104" className="st-arc" strokeDasharray={RING} strokeDashoffset={RING * (1 - cardProgress)} />
              </svg>
              <div className="st-ring-text" role="timer" aria-label={`${cardStatus}, ${cardShown}`}>
                <strong className={!planToday && mode === 'stopwatch' ? 'sw' : undefined}>{cardShown}</strong>
                <span aria-live="polite">{cardStatus}</span>
              </div>
            </div>
            {planToday && focusSession && focusTask && <div className="st-today-task-title">
              <h3>{focusSession.title}</h3>
              <p>{focusTask.title}</p>
              <span className={`st-difficulty-badge ${focusTask.difficulty}`}>{focusTask.difficulty}</span>
            </div>}
            {planToday ? <div className="st-controls">
              {sharedPlan.run.awaitingNext ? <>
                <span className="st-done" role="status">Task done</span>
                <button type="button" className="st-btn primary" onClick={() => window.dispatchEvent(new CustomEvent('flametech-session-command', { detail: 'next' }))}>Next</button>
              </> : sharedPlan.run.finished ? <span className="st-done" role="status">All sessions done</span> : <>
                <button type="button" className="st-btn primary" onClick={() => window.dispatchEvent(new CustomEvent('flametech-session-command', { detail: sharedPlan.run.running ? 'pause' : sharedPlan.run.paused ? 'resume' : 'start' }))} disabled={!focusTask || focusTask.status === 'done'}>
                  {sharedPlan.run.running ? 'Pause' : sharedPlan.run.paused ? 'Resume' : 'Start'}
                </button>
                {(sharedPlan.run.running || sharedPlan.run.paused) && <button type="button" className="st-btn" onClick={() => window.dispatchEvent(new CustomEvent('flametech-session-command', { detail: 'stop' }))}>Stop</button>}
              </>}
            </div> : <>
              <div className="st-seg" role="tablist" aria-label="Quick timer mode">
                <button type="button" role="tab" aria-selected={mode === 'timer'} className={mode === 'timer' ? 'on' : ''} onClick={() => switchMode('timer')}><i className="fas fa-hourglass-half" /> Timer</button>
                <button type="button" role="tab" aria-selected={mode === 'stopwatch'} className={mode === 'stopwatch' ? 'on' : ''} onClick={() => switchMode('stopwatch')}><i className="fas fa-stopwatch" /> Stopwatch</button>
              </div>
              {mode === 'timer' ? <>
                <div className="st-controls">
                  {running ? <button type="button" className="st-btn" onClick={pauseTimer}><i className="fas fa-pause" /> Pause</button> : <button type="button" className="st-btn primary" onClick={startTimer}><i className="fas fa-play" /> {leftMs < totalMs && !finished ? 'Resume' : 'Start'}</button>}
                  <button type="button" className="st-btn icon" onClick={resetTimer} aria-label="Reset timer"><i className="fas fa-rotate-left" /></button>
                </div>
                <div className="st-presets" role="group" aria-label="Timer length">{PRESETS.map((minutes) => <button key={minutes} type="button" className={totalMs === minutes * 60000 ? 'on' : ''} onClick={() => setLength(minutes)} disabled={running}>{minutes}m</button>)}</div>
                <form className="st-custom" onSubmit={(event) => { event.preventDefault(); const value = Number(custom); if (Number.isInteger(value) && value > 0) { setLength(value); setCustom(''); } }}>
                  <label htmlFor="st-custom-min">Custom minutes</label>
                  <input id="st-custom-min" type="number" min={1} max={180} inputMode="numeric" placeholder="e.g. 30" value={custom} onChange={(event) => setCustom(event.target.value)} disabled={running} />
                  <button type="submit" className="st-pill" disabled={running}>Set</button>
                </form>
                {finished && <p className="st-done"><i className="fas fa-trophy" /> Session complete. Take a short break.</p>}
              </> : <>
                <div className="st-controls">
                  {swRunning ? <button type="button" className="st-btn" onClick={pauseWatch}><i className="fas fa-pause" /> Pause</button> : <button type="button" className="st-btn primary" onClick={startWatch}><i className="fas fa-play" /> {swMs > 0 ? 'Resume' : 'Start'}</button>}
                  <button type="button" className="st-btn" onClick={lapWatch} disabled={!swRunning}><i className="fas fa-flag" /> Lap</button>
                  <button type="button" className="st-btn icon" onClick={resetWatch} aria-label="Reset stopwatch"><i className="fas fa-rotate-left" /></button>
                </div>
                <ul className="st-laps">{laps.length === 0 && <li className="st-empty">Press Lap while running to record a split.</li>}{laps.map((lap) => <li key={lap.n}><span>Lap {lap.n}</span><b>{hms(lap.split)}</b><em>{hms(lap.total)}</em></li>)}</ul>
              </>}
              <button type="button" className="st-btn primary st-plan-day" onClick={() => selectPageTab('plan')}>Plan your day</button>
            </>}
            <p className="st-today-summary">Today: {todaySummary.sessionsCompleted}/{planToday ? todaySummary.plannedSessions : DAILY_SESSION_GOAL} sessions · {focusLabel} focus</p>
            {planToday && <p className="st-today-next">Next: {nextPlanTaskItem ? `${nextPlanTaskItem.title} · ${nextPlanTaskItem.minutes} min` : 'No more tasks planned'}</p>}
            {focusMode && <button type="button" className="st-exit-focus" onClick={() => setFocusDismissed(true)}>Exit focus</button>}
          </section>

          <div hidden={pageTab !== 'plan'}><SessionPlanner onStartNow={() => selectPageTab('today')} /></div>
          <section className={`st-card st-chart ${chartMode}`} aria-label="Weekly progress chart" hidden={pageTab !== 'progress'}>
            <div className="st-chart-head"><div className="st-chart-title"><h2><i className="fas fa-chart-line" /> Daily Progress <span>– Mon to Sun</span></h2><div className="st-week-nav"><button type="button" className="st-icon-btn" onClick={() => setHistoryWeekOffset((n) => n - 1)} aria-label="Previous week"><i className="fas fa-chevron-left" /></button><b>{weekLabel}</b><button type="button" className="st-icon-btn" onClick={() => setHistoryWeekOffset((n) => Math.min(1, n + 1))} disabled={!nextWeekAllowed} aria-label="Next week"><i className="fas fa-chevron-right" /></button></div></div><div className="st-chart-switch" role="tablist" aria-label="Chart data">{(['sessions', 'habits', 'focus'] as const).map((kind) => <button type="button" role="tab" aria-selected={chartMode === kind} key={kind} className={chartMode === kind ? 'on' : ''} onClick={() => setChartMode(kind)}>{kind === 'focus' ? 'Focus' : kind === 'sessions' ? PROGRESS_TAB_SESSIONS_LABEL : 'Habits'}</button>)}</div></div>
            <div className="st-chart-plot-wrap">
              <svg ref={chartSvgRef} className={`st-line-chart ${chartMode}`} viewBox={`0 0 ${chartSize.width} ${chartSize.height}`} preserveAspectRatio="xMidYMid meet" role="group" aria-label={`Daily ${chartMode} progress from Monday to Sunday`}>
                <defs><linearGradient id="st-chart-area-gradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--st-g)" stopOpacity=".18" /><stop offset="100%" stopColor="var(--st-g)" stopOpacity="0" /></linearGradient></defs>
                {chartTicks.map((tick) => <g key={tick}><line x1={chartPlot.left} y1={chartY(tick)} x2={chartPlot.right} y2={chartY(tick)} className="st-chart-gridline" /><text x={chartPlot.left - 8} y={chartY(tick) + 4} textAnchor="end" className="st-chart-axis-label">{tick}</text></g>)}
                {chartMode === 'focus' && <text x="5" y={chartPlot.top - 10} className="st-chart-axis-unit">min</text>}
                {chartArea && <path d={chartArea} className="st-chart-area" />}
                {chartRealIndexes.length > 1 && <polyline points={chartPoints} className="st-chart-line" />}
                {FUTURE_LINE !== 'none' && futureLinePoints && <polyline points={futureLinePoints} className={futureLineClass} />}
                {week.map((item, index) => {
                  const future = chartFutureDays[index];
                  const value = chartValues[index];
                  const x = chartX(index);
                  const y = future ? chartPlot.bottom : chartY(value);
                  const dayLabel = item.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
                  const description = future ? `${item.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}: upcoming` : `${dayLabel}: ${value} ${chartValueUnit}`;
                  const pointLabel = chartMode === 'sessions' && value === 1 && !future ? `${dayLabel}: 1 session` : description;
                  return <g key={item.key}>
                    <circle
                      tabIndex={0}
                      role="button"
                      aria-label={pointLabel}
                      cx={x}
                      cy={y}
                      r={future ? 3 : item.today ? 7 : 5}
                      className={`st-chart-point${item.today ? ' today' : ''}${future ? ' future' : ''}`}
                      onMouseEnter={() => setChartTooltipIndex(index)}
                      onMouseLeave={(event) => { if (document.activeElement !== event.currentTarget) setChartTooltipIndex(null); }}
                      onFocus={() => setChartTooltipIndex(index)}
                      onBlur={() => setChartTooltipIndex(null)}
                      onClick={() => setChartTooltipIndex((current) => current === index ? null : index)}
                      onKeyDown={(event) => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); setChartTooltipIndex((current) => current === index ? null : index); } }}
                    ><title>{pointLabel}</title></circle>
                    {!future && value > 0 && <text x={x} y={Math.max(16, y - 11)} textAnchor="middle" className="st-chart-value">{value}</text>}
                    <text x={x} y={chartSize.height - 8} textAnchor="middle" className={`st-chart-day-label${item.today ? ' today' : ''}${future ? ' future' : ''}`}>{item.day}</text>
                  </g>;
                })}
                {chartRealIndexes.length > 0 && chartRealIndexes.every((index) => chartValues[index] === 0) && <text x={(chartPlot.left + chartPlot.right) / 2} y={(chartPlot.top + chartPlot.bottom) / 2} textAnchor="middle" className="st-chart-empty-label">{chartMode === 'sessions' ? 'No sessions yet this week' : chartMode === 'habits' ? 'No habits yet this week' : 'No focus time yet this week'}</text>}
              </svg>
              {chartTooltip && <div className="st-chart-tooltip" role="tooltip" style={{ left: `${Math.max(22, Math.min(78, chartX(chartTooltip.index) / chartSize.width * 100))}%`, top: `${Math.max(52, chartFutureDays[chartTooltip.index] ? chartPlot.bottom : chartY(chartValues[chartTooltip.index]))}px` }}>{chartTooltip.text}</div>}
            </div>
          </section>
          <section className="st-card st-history" id="st-history" aria-label="Session history" hidden={pageTab !== 'progress'}>
            <div className="st-card-head st-history-head">
              <div><span className="st-eyebrow">LOOK BACK, KEEP GOING</span><h2><i className="fas fa-clock-rotate-left st-title-icon" aria-hidden="true" />Session History</h2></div>
              <div className="st-history-week-nav">
                <div className="st-week-nav">
                  <button type="button" className="st-icon-btn" onClick={() => setHistoryWeekOffset((offset) => offset - 1)} aria-label="Previous week"><i className="fas fa-chevron-left" /></button>
                  <b>{weekLabel}</b>
                  <button type="button" className="st-icon-btn" onClick={() => setHistoryWeekOffset((offset) => Math.min(1, offset + 1))} disabled={!nextWeekAllowed} aria-label="Next week"><i className="fas fa-chevron-right" /></button>
                </div>
                <span>{activeHistoryDays} active {activeHistoryDays === 1 ? 'day' : 'days'} · {weekSessionsTotal} sessions · {weekFocusTotal} focus min</span>
              </div>
            </div>
            <div className="st-history-list">{week.map((historyDay) => {
              const { summary } = historyDay;
              const rows = summary.sessions;
              const isFuture = historyDay.date > todayDate;
              const hasHistory = !isFuture && (summary.tasksCompleted > 0 || summary.sessionsCompleted > 0 || historyDay.min > 0);
              const isOpen = hasHistory && openHistoryDay === historyDay.key;
              const dateLabel = `${historyDay.day}, ${MONTHS[historyDay.date.getMonth()].slice(0, 3)} ${historyDay.date.getDate()}`;
              const dayLabel = <><span>{dateLabel}</span>{historyDay.today && <em>Today</em>}</>;
              const rowSummary = isFuture
                ? 'Upcoming'
                : hasHistory
                  ? `${summary.tasksCompleted} tasks · ${summary.sessionsCompleted} sessions · ${historyDay.min} focus min`
                  : 'No sessions';
              const details = <div className="st-history-details">
                {rows.length ? rows.map((session) => <div key={session.id}>
                  <b>{session.title}</b>
                  {session.tasks.map((task, taskIndex) => <p key={`${session.id}-${taskIndex}`}><i className="fas fa-check" />{task.title} · {task.minutes} min · {task.difficulty}</p>)}
                </div>) : <p className="st-muted-line">No completed planned tasks recorded that day.</p>}
              </div>;
              return <div className={`st-history-day${hasHistory ? '' : ' inactive'}${isFuture ? ' future' : ''}${historyDay.today ? ' today' : ''}`} key={historyDay.key}>
                {hasHistory
                  ? <button type="button" className="st-history-toggle" aria-expanded={isOpen} onClick={() => setOpenHistoryDay(isOpen ? null : historyDay.key)}>
                      <span className="st-history-date"><i className={`fas ${isOpen ? 'fa-chevron-down' : 'fa-chevron-right'}`} />{dayLabel}</span>
                      <small>{rowSummary}</small>
                    </button>
                  : <div className="st-history-static"><span className="st-history-date">{dayLabel}</span><small>{rowSummary}</small></div>}
                {isOpen && details}
              </div>;
            })}</div>
          </section>
          <section className="st-card st-habits" aria-label="Habit tracker" hidden={pageTab !== 'progress'}>
            <div className="st-card-head st-habit-head"><div><span className="st-eyebrow">SMALL STEPS, EVERY DAY</span><h2><i className="fas fa-seedling st-title-icon" aria-hidden="true" />Habit tracker</h2><p className="st-habit-summary">Streak: {streak} {streak === 1 ? 'day' : 'days'} · Best: {bestStreak}d · Weekly consistency: {weeklyPct}%</p><p className="st-habit-summary">This month: {monthTasks} tasks completed ({monthTaskPct}%) · {monthFocusHours}h focus</p></div><span>{saved.habits.reduce((n, h) => n + Number(h.checks.includes(today)), 0)} of {saved.habits.length} today</span></div>
            <div className="st-habit-days"><span>Habit</span>{week.map((w) => <span key={w.key}>{w.day.slice(0, 1)}</span>)}</div>
            <ul className="st-habit-list">{saved.habits.length === 0 && <li className="st-empty">Add one small habit to start building your streak.</li>}{saved.habits.map((h) => <li key={h.id}><strong>{h.title}</strong>{week.map((w) => { const checked = h.checks.includes(w.key); const future = w.key > today; return <button key={w.key} type="button" className={`st-habit-check${checked ? ' done' : ''}`} onClick={() => toggleHabit(h.id, w.key)} aria-label={`${checked ? 'Unmark' : 'Mark'} ${h.title} for ${w.day}`} aria-pressed={checked} disabled={future}>{checked && <i className="fas fa-check" />}</button>; })}<small>{h.checks.length} total</small><button type="button" className="st-icon-btn" onClick={() => removeHabit(h.id)} aria-label={`Delete habit ${h.title}`}><i className="fas fa-xmark" /></button></li>)}</ul>
            <form className="st-habit-form" onSubmit={addHabit}><input aria-label="Habit name" placeholder="Add a habit, e.g. Read 10 pages" value={habitTitle} onChange={(e) => setHabitTitle(e.target.value)} maxLength={60} /><button type="submit" className="st-btn primary small"><i className="fas fa-plus" /> Add habit</button></form>
          </section>
          <div className="st-calendar-fold" hidden={pageTab !== 'progress'}>
            <button type="button" className="st-calendar-toggle st-card" aria-expanded={calendarExpanded} aria-controls="st-calendar-content" onClick={() => setCalendarExpanded((open) => !open)}>
              <span><i className="fas fa-calendar-days st-title-icon" aria-hidden="true" />Calendar</span><i className={`fas ${calendarExpanded ? 'fa-chevron-up' : 'fa-chevron-down'}`} aria-hidden="true" />
            </button>
            <div id="st-calendar-content" hidden={!calendarExpanded}><MiniCalendar hideTitle /></div>
          </div>
          </main>
          <aside className="st-side-column">
            <div hidden={pageTab !== 'today'}><SessionPathDashboard onOpenPlan={() => selectPageTab('plan')} /></div>
          </aside>
        </div>
        </div>
      </div>
        </main>
      </div>
    </div>
  );
}

function Stat({ tone, icon, name, value, note, pct }: { tone: 'p' | 'g' | 'a' | 'r'; icon: string; name: string; value: string; note: string; pct: number }) {
  return <div className={`st-stat ${tone}`}><span className="st-stat-icon"><i className={`fas ${icon}`} /></span><span className="st-stat-name">{name}</span><strong>{value}</strong><small>{note}</small><div className="st-bar"><i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div></div>;
}

function MiniCalendar({ hideTitle = false }: { hideTitle?: boolean }) {
  const [dayKey, setDayKey] = useState(() => currentDay());
  const today = useMemo(() => { const [year, month, day] = dayKey.split('-').map(Number); return new Date(year, month - 1, day); }, [dayKey]);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [sel, setSel] = useState(today);
  const selectedDateRef = useRef(sel);
  useEffect(() => { selectedDateRef.current = sel; }, [sel]);
  const [events, setEvents] = useState<Record<string, CalEvent[]>>(readEvents);
  const [text, setText] = useState('');
  useEffect(() => {
    const onDay = (event: Event) => {
      const { oldDate, newDate } = (event as CustomEvent<{ oldDate?: string; newDate?: string }>).detail || {};
      if (!newDate) return;
      if (oldDate && localKey(selectedDateRef.current) === oldDate) {
        const [year, month, day] = newDate.split('-').map(Number);
        const next = new Date(year, month - 1, day);
        setCursor(new Date(year, month - 1, 1));
        selectedDateRef.current = next;
        setSel(next);
      }
      setDayKey(newDate);
    };
    window.addEventListener('flametech-day-change', onDay);
    return () => window.removeEventListener('flametech-day-change', onDay);
  }, []);
  const commit = (next: Record<string, CalEvent[]>) => { setEvents(next); try { localStorage.setItem(EVENTS, JSON.stringify(next)); } catch { /* storage full */ } };
  const addEvent = (e: FormEvent) => { e.preventDefault(); const value = text.trim(); if (!value) return; const key = eventKey(sel); commit({ ...events, [key]: [...(events[key] || []), value] }); setText(''); };
  const removeEvent = (index: number) => { const key = eventKey(sel); const next = { ...events }; next[key] = (next[key] || []).filter((_, i) => i !== index); if (!next[key].length) delete next[key]; commit(next); };
  const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const days = Array.from({ length: 42 }, (_, i) => new Date(cursor.getFullYear(), cursor.getMonth(), 1 - monthStart.getDay() + i));
  const selectedKey = eventKey(sel);
  const upcoming = Object.entries(events).flatMap(([key, items]) => { const date = eventFromKey(key); return date && localKey(date) >= localKey(today) ? items.map((event) => ({ date, event })) : []; }).sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 3);
  return <section className={`st-card st-cal${hideTitle ? ' st-cal-progress' : ''}`} aria-label="Calendar">
    {hideTitle
      ? <div className="st-cal-compact-head"><b>{MONTHS[cursor.getMonth()]} {cursor.getFullYear()}</b><div className="st-cal-nav"><button type="button" className="st-icon-btn" aria-label="Previous month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}><i className="fas fa-chevron-left" /></button><button type="button" className="st-icon-btn" aria-label="Next month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}><i className="fas fa-chevron-right" /></button></div></div>
      : <div className="st-card-head"><div><span className="st-eyebrow">PLAN AHEAD</span><h2><i className="fas fa-calendar-days st-title-icon" />Calendar</h2></div><div className="st-cal-nav"><button type="button" className="st-icon-btn" aria-label="Previous month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}><i className="fas fa-chevron-left" /></button><button type="button" className="st-icon-btn" aria-label="Next month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}><i className="fas fa-chevron-right" /></button></div></div>}
    {!hideTitle && <p className="st-eyebrow">{MONTHS[cursor.getMonth()]} {cursor.getFullYear()}</p>}
    <div className="st-cal-progress-layout">
      <div className="st-cal-grid">{DAYS.map((day) => <span className="st-wk" key={day}>{day.slice(0, 1)}</span>)}{days.map((day) => { const key = eventKey(day); const dayEvents = events[key] || []; return <button key={key} type="button" className={`st-day${day.getMonth() !== cursor.getMonth() ? ' off' : ''}${localKey(day) === localKey(today) ? ' today' : ''}${localKey(day) === localKey(sel) ? ' sel' : ''}`} onClick={() => setSel(day)} aria-label={`${day.toDateString()}${dayEvents.length ? `, ${dayEvents.length} events` : ''}`}><b>{day.getDate()}</b><span className="st-dots">{dayEvents.slice(0, 3).map((_, i) => <i key={i} className={`c${i + 1}`} />)}</span></button>; })}</div>
      <div className="st-cal-day"><h3>{sel.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</h3><ul>{(events[selectedKey] || []).length ? events[selectedKey].map((event, i) => <li key={`${label(event)}-${i}`}>{label(event)}<button type="button" aria-label={`Delete ${label(event)}`} onClick={() => removeEvent(i)}><i className="fas fa-xmark" /></button></li>) : <li className="st-empty">Nothing planned.</li>}</ul><form onSubmit={addEvent}><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add an event" aria-label="Calendar event"/><button type="submit" className="st-btn primary small" aria-label="Add calendar event"><i className="fas fa-plus" /></button></form></div>
    </div>
    {upcoming.length > 0 && <div className="st-upnext"><b>Coming up</b>{upcoming.map(({ date, event }, i) => <p key={`${eventKey(date)}-${i}`}><b>{date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</b>{label(event)}</p>)}</div>}
  </section>;
}
