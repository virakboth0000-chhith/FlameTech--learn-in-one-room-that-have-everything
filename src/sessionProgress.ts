export type ProgressTask = { title: string; minutes: number; difficulty: string; done: boolean };
export type ProgressRow = { date: string; sessionId?: string; sessionTitle: string; plannedTasks?: number; completed?: boolean; tasks: { title: string; minutes: number; difficulty: string; completionId?: string }[] };
export type ProgressPlan = { planDate?: string; sessions?: { id: string; title: string; status?: string; tasks: { title: string; minutes: number; difficulty: string; status: string; completedAt?: string }[] }[] };
export type DaySummary = { dayKey: string; sessions: { id: string; title: string; status: 'completed' | 'partial' | 'planned'; plannedTasks: number; completedTasks: number; minutes: number; tasks: ProgressTask[] }[]; sessionsCompleted: number; sessionsPartial: number; tasksCompleted: number; focusMinutes: number; plannedSessions: number };

export function getDayKey(date: Date, dayStartHour = 0): string {
  const local = new Date(date);
  local.setHours(local.getHours() - dayStartHour);
  return `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`;
}

export function getDaySummary(dayKey: string, rows: ProgressRow[], plan?: ProgressPlan | null): DaySummary {
  const byId = new Map<string, DaySummary['sessions'][number]>();
  const oldId = (row: ProgressRow, index: number) => row.sessionId || `legacy:${row.date}:${row.sessionTitle}:${index}`;
  rows.filter((row) => row.date === dayKey).forEach((row, index) => {
    const tasks = row.tasks || [];
    const done = tasks.map((task) => ({ title: task.title, minutes: Number(task.minutes) || 0, difficulty: task.difficulty || 'medium', done: true }));
    if (row.completed === false && !done.length) return;
    byId.set(oldId(row, index), { id: oldId(row, index), title: row.sessionTitle, status: row.completed === false ? 'partial' : 'completed', plannedTasks: row.plannedTasks || done.length, completedTasks: done.length, minutes: done.reduce((n, task) => n + task.minutes, 0), tasks: done });
  });
  if (plan?.planDate === dayKey) (plan.sessions || []).forEach((session) => {
    const id = session.id;
    const existing = byId.get(id);
    const historyTitles = new Set([...byId.values()].map((item) => item.title));
    if (!existing && historyTitles.has(session.title)) return;
    const doneTasks = session.tasks.filter((task) => task.status === 'done');
    const mergedTasks = doneTasks.map((task) => ({ title: task.title, minutes: Number(task.minutes) || 0, difficulty: task.difficulty || 'medium', done: true }));
    const plannedTasks = session.tasks.length;
    const completedTasks = Math.max(existing?.completedTasks || 0, mergedTasks.length);
    const tasks = existing ? [...existing.tasks] : mergedTasks;
    const status = plannedTasks > 0 && completedTasks >= plannedTasks ? 'completed' : completedTasks ? 'partial' : 'planned';
    byId.set(id, { id, title: session.title, status, plannedTasks, completedTasks, minutes: tasks.reduce((n, task) => n + task.minutes, 0), tasks });
  });
  const sessions = [...byId.values()];
  return { dayKey, sessions, sessionsCompleted: sessions.filter((s) => s.status === 'completed').length, sessionsPartial: sessions.filter((s) => s.status === 'partial').length, tasksCompleted: sessions.reduce((n, s) => n + s.completedTasks, 0), focusMinutes: sessions.reduce((n, s) => n + s.minutes, 0), plannedSessions: sessions.filter((s) => s.status !== 'completed').length + sessions.filter((s) => s.status === 'completed').length };
}
