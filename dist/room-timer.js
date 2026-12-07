/* Room mirror for the persistent session countdown. */
(function () {
  const ROOM_DASHBOARD_SHOW_DOTS = false;
  const KEY = 'flametech-timer-state';
  const DEV_PREVIEW_TICK_MS = 3000;
  const CYCLE_INTERVAL_MS = 5000;
  const CYCLE_FACES = ['focus', 'flat', 'coffee'];
  const DEBUG = false;
  // DEV ONLY, remove before release: ?face=tick|coffee|flat previews the shared face.
  const requestedFace = (() => {
    const direct = new URLSearchParams(location.search).get('face');
    if (direct) return direct;
    try { return new URL(document.referrer).searchParams.get('face'); } catch { return null; }
  })();
  const staticPreviewFace = ['coffee', 'flat'].includes(requestedFace) ? requestedFace : null;
  const dotsPreview = requestedFace === 'dots';
  let dotsPreviewOn = false;
  let dotsPreviewTimer = null;
  let devPreviewCycle = requestedFace === 'tick';
  let hidden = false;
  let previewTickUntil = devPreviewCycle ? Date.now() + DEV_PREVIEW_TICK_MS : 0;
  let cycleIndex = 0;
  let nextCycleAt = 0;
  let ticker = null;
  let completionWatchdog = null;
  let tickRefreshTimeout = null;
  let lastFace = 'focus';
  let observedState = null;
  let dotsStateInitialized = false;
  let dotsTimerActive = false;
  let dotsMode = 'off';
  let timerChannel = null;

  const style = document.createElement('style');
  style.textContent = `
    .ft-room-timer {
      --rt-accent: #34d399;
      --next-btn-h: 22px;
      --next-btn-px: 10px;
      --next-btn-fs: 11px;
      box-sizing: border-box;
      position: relative;
      width: 100%;
      min-width: 0;
      margin: 0;
      padding: 16px 18px;
      border: 1px solid rgba(52, 211, 153, .38);
      border-radius: 22px;
      background: radial-gradient(ellipse at 50% 0, rgba(16, 185, 129, .2), transparent 62%), linear-gradient(135deg, #0b1c2a, #122c3b);
      color: #eef8f4;
      box-shadow: 0 16px 36px rgba(0, 0, 0, .24), inset 0 1px rgba(255, 255, 255, .06);
      display: grid;
      grid-template-columns: minmax(120px, .8fr) minmax(0, 1.2fr) 34px;
      grid-template-rows: 54px auto;
      gap: 10px 14px;
      align-items: center;
      overflow: hidden;
    }
    .light-mode .ft-room-timer {
      background: radial-gradient(ellipse at 50% 0, rgba(16, 185, 129, .13), transparent 62%), linear-gradient(135deg, #fff, #f0f8f4);
      color: #172b3e;
      box-shadow: 0 12px 30px rgba(16, 24, 40, .1);
    }
    .ft-room-timer .robot-host { width: 54px; height: 54px; grid-column: 2; grid-row: 1; justify-self: center; }
    .ft-room-timer .clock {
      grid-column: 1; grid-row: 2; min-width: 0;
      font: 800 clamp(1.4rem, 4vw, 2rem)/1 ui-monospace, SFMono-Regular, Menlo, monospace;
      letter-spacing: -.055em; font-variant-numeric: tabular-nums; white-space: nowrap;
      color: #6fffd2; text-shadow: 0 0 22px rgba(52, 211, 153, .22);
    }
    .light-mode .ft-room-timer .clock { color: #087f70; }
    .ft-room-timer .labels { grid-column: 2; grid-row: 2; min-width: 0; display: grid; grid-template-rows: repeat(4, auto) var(--next-btn-h); gap: 4px; }
    .ft-room-timer .state { font-size: .62rem; font-weight: 900; letter-spacing: .13em; color: var(--rt-accent); }
    .ft-room-timer .session, .ft-room-timer .task { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ft-room-timer .session { font-size: .94rem; font-weight: 850; }
    .ft-room-timer .task { font-size: .8rem; opacity: .8; }
    .ft-room-timer .progress { height: 4px; margin-top: 3px; border-radius: 99px; background: rgba(148, 163, 184, .24); overflow: hidden; }
    .ft-room-timer .progress i { display: block; height: 100%; width: 0; border-radius: inherit; background: linear-gradient(90deg, #10b981, #6fffd2); transition: width .35s ease; }
    .ft-room-timer .next-action { box-sizing: border-box; display: inline-flex; visibility: hidden; align-items: center; justify-content: center; align-self: start; gap: 5px; width: max-content; height: var(--next-btn-h); padding: 3px var(--next-btn-px); border: 0; border-radius: 999px; background: linear-gradient(135deg, #10b981, #059669); color: #fff; font-size: var(--next-btn-fs); line-height: 1; font-weight: 850; box-shadow: 0 5px 12px rgba(16, 185, 129, .22); }
    .ft-room-timer.waiting .next-action { visibility: visible; }
    .ft-room-timer .next-action:hover { filter: brightness(1.08); }
    .ft-room-timer .next-action:active { filter: brightness(.94); transform: translateY(1px); }
    .ft-room-timer button { border: 1px solid rgba(148, 163, 184, .22); border-radius: 50%; width: 32px; height: 32px; cursor: pointer; background: rgba(255, 255, 255, .08); color: inherit; }
    .ft-room-timer button:hover { border-color: rgba(111, 255, 210, .7); background: rgba(52, 211, 153, .18); }
    .light-mode .ft-room-timer button { background: rgba(16, 185, 129, .08); }
    .ft-room-timer .go { grid-column: 1; grid-row: 1; justify-self: start; }
    .ft-room-timer .close { grid-column: 3; grid-row: 1; justify-self: end; }
    .ft-room-timer.paused .state { color: #fbbf24; }
    .ft-room-timer.finished .state { color: #6fffd2; }
    .ft-room-restore { position: relative; margin: 0; border: 1px solid rgba(52, 211, 153, .28); border-radius: 999px; padding: 9px 14px; background: #0f766e; color: #fff; display: none; cursor: pointer; }
    .ft-room-restore .waiting-dot { display: none; width: 8px; height: 8px; margin-left: 7px; border-radius: 50%; background: #fde047; box-shadow: 0 0 9px rgba(253, 224, 71, .8); }
    .ft-room-restore.waiting .waiting-dot { display: inline-block; }
    .light-mode .ft-room-restore { background: #5f8f3f; }
    @media (max-width: 460px) {
      .ft-room-timer { grid-template-columns: minmax(105px, .8fr) minmax(0, 1.2fr) 30px; gap: 8px; padding: 14px; }
      .ft-room-timer .clock { font-size: clamp(1.25rem, 7vw, 1.65rem); }
    }
    @media (max-width: 640px) { .ft-room-timer { --next-btn-h: 30px; } }
  `;
  document.head.appendChild(style);

  const card = document.createElement('aside');
  card.className = 'ft-room-timer';
  card.innerHTML = '<button class="go" aria-label="Open set timer" title="Open Set Timer">↗</button><div class="robot-host" role="img" aria-label="Robot at start" data-robot-face data-expression="focus"></div><button class="close" aria-label="Hide dashboard" title="Hide timer">×</button><strong class="clock">00:00</strong><div class="labels"><span class="state">IN FOCUS</span><b class="session"></b><div class="task"></div><div class="progress"><i></i></div><button type="button" class="next-action" hidden>Next task <span aria-hidden="true">→</span></button></div>';

  const restore = document.createElement('button');
  restore.className = 'ft-room-restore';
  restore.innerHTML = 'Show focus timer <i class="waiting-dot" aria-hidden="true"></i>';
  const todayCard = document.getElementById('planList')?.closest('.r-card');
  if (todayCard) todayCard.after(card, restore);
  else document.body.append(card, restore);

  card.querySelector('.go').onclick = () => { location.href = '/set-timer'; };
  card.querySelector('.close').onclick = () => {
    hidden = true;
    stopRenderInterval();
    setDots('off', 'card-hidden', { instant: true });
    card.style.display = 'none';
    restore.style.display = 'inline-flex';
    renderCard();
  };
  restore.onclick = () => { hidden = false; renderCard(); };
  card.querySelector('.next-action').onclick = advanceWaitingTask;
  if (window.FlameTechRobotFace) {
    const host = card.querySelector('.robot-host');
    host.robotFace = window.FlameTechRobotFace.mount(host, 'focus', { showDots: ROOM_DASHBOARD_SHOW_DOTS });
  }

  function readState() {
    if (window.__flametechTimerState) return window.__flametechTimerState.readState();
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
  }

  function stopRenderInterval() {
    if (ticker !== null) window.clearInterval(ticker);
    ticker = null;
  }

  function stopTicker() {
    stopRenderInterval();
    if (completionWatchdog !== null) window.clearTimeout(completionWatchdog);
    completionWatchdog = null;
    if (tickRefreshTimeout !== null) window.clearTimeout(tickRefreshTimeout);
    tickRefreshTimeout = null;
  }

  function setFace(expression, reason = 'cycle', options = {}) {
    if (document.hidden || hidden || lastFace === expression) return;
    lastFace = expression;
    card.querySelector('.robot-host').robotFace?.setExpression(expression, options);
    if (DEBUG) console.log('[robot] face ->', expression, 'reason:', reason);
  }

  function setDots(mode, reason, options) {
    if (!ROOM_DASHBOARD_SHOW_DOTS) return;
    if (dotsMode === mode && mode !== 'boot' && !options?.instant) return;
    dotsMode = mode;
    card.querySelector('.robot-host').robotFace?.setLoading(mode, reason, options);
  }
  if (dotsPreview && ROOM_DASHBOARD_SHOW_DOTS) {
    dotsPreviewTimer = window.setInterval(() => {
      dotsPreviewOn = !dotsPreviewOn;
      setDots(dotsPreviewOn ? 'on' : 'off', '?face=dots preview');
    }, 3000);
  }

  function saveCompletedHistory(session, task, endTimestamp) {
    const completionId = `${session.id}:${task.id}:${endTimestamp}`;
    try {
      const history = JSON.parse(localStorage.getItem('flametech-session-history') || '[]');
      if (!Array.isArray(history) || history.some((row) => row?.tasks?.some((entry) => entry.completionId === completionId))) return;
      const date = window.__flametechTimerState?.getLocalDateKey(window.__flametechTimerState.now()) || (() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; })();
      let row = history.find((entry) => entry.date === date && entry.sessionTitle === session.title);
      if (!row) { row = { date, sessionTitle: session.title, tasks: [] }; history.push(row); }
      row.tasks.push({ title: task.title, minutes: task.minutes, difficulty: task.difficulty, completionId });
      localStorage.setItem('flametech-session-history', JSON.stringify(history));
      window.dispatchEvent(new Event('flametech-session-history-change'));
    } catch { /* Keep task completion available if history storage is unavailable. */ }
  }

  function completeCurrentTask(reason) {
    const state = readState();
    const run = state?.run;
    const session = state?.sessions?.[run?.sessionIndex];
    const task = session?.tasks?.[run?.taskIndex];
    if (!task || run.awaitingNext || task.status === 'done' || !run.running || run.paused) return false;
    if (reason !== 'debug' && (!run.endTimestamp || run.endTimestamp > Date.now())) return false;

    const completedEndTimestamp = run.endTimestamp;
    task.status = 'done';
    task.completedAt = window.__flametechTimerState?.getLocalDateKey(window.__flametechTimerState.now()) || (() => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; })();
    task.completionId = `${session.id}:${task.id}:${completedEndTimestamp}`;
    session.status = session.tasks.every((entry) => entry.status === 'done') ? 'done' : 'active';
    state.run = { ...run, running: false, paused: false, awaitingNext: true, finished: false, endTimestamp: null, remainingMsWhenPaused: null };
    saveCompletedHistory(session, task, completedEndTimestamp);
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { return false; }
    stopTicker();
    if (DEBUG) console.log('[timer]', reason, state);
    window.dispatchEvent(new CustomEvent('flametech-timer-change', { detail: state }));
    timerChannel?.postMessage(state);
    renderCard();
    return true;
  }

  function startCycle(reason = 'resume') {
    stopTicker();
    cycleIndex = 0;
    nextCycleAt = Date.now() + CYCLE_INTERVAL_MS;
    setFace(CYCLE_FACES[cycleIndex], reason);
    const state = readState();
    const endTimestamp = state?.run?.endTimestamp;
    if (endTimestamp) completionWatchdog = window.setTimeout(() => completeCurrentTask('watchdog'), Math.max(0, endTimestamp - Date.now() + 50));
    ticker = window.setInterval(renderCard, 1000);
  }

  function nextActionInfo(state) {
    const run = state?.run;
    const session = state?.sessions?.[run?.sessionIndex];
    if (!run?.awaitingNext || !session) return null;
    const nextTaskIndex = session.tasks.findIndex((task, index) => index > run.taskIndex && task.status !== 'done');
    if (nextTaskIndex >= 0) return { label: 'Next task', sessionIndex: run.sessionIndex, taskIndex: nextTaskIndex };
    for (let sessionIndex = run.sessionIndex + 1; sessionIndex < state.sessions.length; sessionIndex++) {
      const taskIndex = state.sessions[sessionIndex].tasks.findIndex((task) => task.status !== 'done');
      if (taskIndex >= 0) return { label: 'Next session', sessionIndex, taskIndex };
    }
    return { label: 'Finish', sessionIndex: -1, taskIndex: -1 };
  }

  function advanceWaitingTask() {
    window.__flametechTimerState?.ensureToday({ releaseWaiting: true });
    const previous = readState();
    if (!previous?.run?.awaitingNext) return;
    const state = { ...previous, sessions: previous.sessions.map((session) => ({ ...session, tasks: session.tasks.map((task) => ({ ...task })) })), run: { ...previous.run } };
    const action = nextActionInfo(state);
    if (action && action.sessionIndex >= 0) {
      const currentSession = state.sessions[state.run.sessionIndex];
      currentSession.status = currentSession.tasks.every((task) => task.status === 'done') ? 'done' : 'active';
      const nextSession = state.sessions[action.sessionIndex];
      nextSession.status = 'active';
      const nextTask = nextSession.tasks[action.taskIndex];
      nextTask.status = 'active';
      state.run = {
        ...state.run,
        running: true,
        paused: false,
        awaitingNext: false,
        finished: false,
        sessionIndex: action.sessionIndex,
        taskIndex: action.taskIndex,
        endTimestamp: Date.now() + nextTask.minutes * 60000,
        startedAt: Date.now(),
        remainingMsWhenPaused: null,
      };
    } else {
      state.sessions.forEach((session) => {
        session.status = session.tasks.length > 0 && session.tasks.every((task) => task.status === 'done') ? 'done' : 'todo';
      });
      state.run = { ...state.run, running: false, paused: false, awaitingNext: false, finished: true, endTimestamp: null, remainingMsWhenPaused: null };
    }
    state.planDate = state.planDate || window.__flametechTimerState?.todayKey();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Keep the current waiting state if storage is unavailable. */ }
    window.dispatchEvent(new CustomEvent('flametech-timer-change', { detail: state }));
    timerChannel?.postMessage(state);
    window.dispatchEvent(new CustomEvent('flametech-next-session-task', { detail: state }));
  }

  function renderCard() {
    const state = readState();
    const run = state?.run;
    const robotStopIndex = window.__flametechTimerState?.getRobotStopIndex(state) ?? -1;
    const robotPositionLabel = robotStopIndex < 0 ? 'Robot at start' : robotStopIndex >= (state?.sessions?.length || 0) ? 'Robot at finish' : `Robot on session ${robotStopIndex + 1}`;
    card.querySelector('.robot-host').setAttribute('aria-label', robotPositionLabel);
    const session = state?.sessions?.[run?.sessionIndex];
    const task = session?.tasks?.[run?.taskIndex];
    observedState = state;
    if (DEBUG) console.log('[timer] renderCard', state);
    const running = !!(session && task && run.running && !run.paused && !run.awaitingNext);
    if (running && !run.awaitingNext && run.endTimestamp && run.endTimestamp <= Date.now()) {
      completeCurrentTask('tick');
      return;
    }
    const paused = !!(session && task && run.paused);
    const awaitingNext = !!run?.awaitingNext;
    const finished = !!run?.finished;
    const preview = devPreviewCycle || !!staticPreviewFace || previewTickUntil > Date.now();
    const timerActive = !!(session && task && run?.running && !run.paused && !run.awaitingNext && !finished);
    if (dotsPreview) {
      setDots(dotsPreviewOn ? 'on' : 'off', '?face=dots preview');
    } else {
      const starting = timerActive && dotsStateInitialized && !dotsTimerActive;
      if (!timerActive) setDots('off', paused ? 'paused' : awaitingNext ? 'waiting-next' : finished ? 'finished' : 'idle');
      else if (starting && !document.hidden && !hidden) setDots('boot', 'task-started');
      else if (dotsMode !== 'boot') setDots('on', dotsStateInitialized ? 'timer-running' : 'reload-running');
      dotsTimerActive = timerActive;
      dotsStateInitialized = true;
    }
    if (!running && !paused && !awaitingNext && !finished && !preview) {
      stopTicker();
      setFace('idle', 'no-active-plan');
      card.querySelector('.clock').textContent = '00:00';
      card.querySelector('.session').textContent = '';
      card.querySelector('.task').textContent = '';
      card.querySelector('.progress i').style.width = '0%';
      card.querySelector('.next-action').hidden = true;
      card.classList.remove('paused', 'waiting', 'finished');
      card.style.display = 'none';
      restore.style.display = 'none';
      return;
    }
    if (hidden) {
      stopRenderInterval();
      restore.style.display = 'inline-flex';
      restore.classList.toggle('waiting', awaitingNext);
      return;
    }

    card.style.display = 'grid';
    restore.style.display = 'none';
    restore.classList.toggle('waiting', awaitingNext);
    const ms = awaitingNext || finished ? 0 : paused ? (run.remainingMsWhenPaused || 0) : Math.max(0, (run.endTimestamp || 0) - Date.now());
    const seconds = Math.ceil(ms / 1000);
    const duration = Math.max(1, (task?.minutes || 1) * 60000);
    const progress = awaitingNext || finished ? 100 : Math.min(100, Math.max(0, (1 - ms / duration) * 100));
    card.classList.toggle('paused', paused);
    card.classList.toggle('waiting', awaitingNext);
    card.classList.toggle('finished', finished);
    card.querySelector('.clock').textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    card.querySelector('.session').textContent = session?.title || (finished ? 'Session complete' : '');
    card.querySelector('.task').textContent = task?.title || (finished ? 'Path complete' : '');
    card.querySelector('.state').textContent = awaitingNext ? 'TASK DONE' : finished ? 'All sessions done' : paused ? 'PAUSED' : 'IN FOCUS';
    card.querySelector('.progress i').style.width = `${progress}%`;
    const nextAction = nextActionInfo(state);
    const nextButton = card.querySelector('.next-action');
    nextButton.hidden = !awaitingNext;
    if (awaitingNext) nextButton.innerHTML = `${nextAction?.label || 'Finish'} <span aria-hidden="true">→</span>`;

    if (document.hidden) { stopTicker(); return; }
    if (awaitingNext) { stopTicker(); setFace('tick', 'task-done', { animate: false }); return; }
    if (finished) { stopTicker(); setFace('proud', 'finish'); return; }
    if (paused) { stopTicker(); setFace('paused', 'pause'); return; }
    if (staticPreviewFace) { setFace(staticPreviewFace, 'preview'); return; }
    if (previewTickUntil > Date.now()) {
      setFace('tick', 'preview');
      if (tickRefreshTimeout === null) tickRefreshTimeout = window.setTimeout(() => { tickRefreshTimeout = null; renderCard(); }, 250);
      return;
    }
    if (previewTickUntil) { previewTickUntil = 0; startCycle('cycle'); return; }
    if (running && ticker === null) startCycle('resume');
    if ((running || devPreviewCycle) && Date.now() >= nextCycleAt) {
      cycleIndex = (cycleIndex + 1) % CYCLE_FACES.length;
      setFace(CYCLE_FACES[cycleIndex], 'cycle');
      nextCycleAt = Date.now() + CYCLE_INTERVAL_MS;
    }
  }

  function handlePlanChange(nextState, previousState) {
    try {
      const previousRun = previousState?.run;
      const oldTask = previousState?.sessions?.[previousRun?.sessionIndex]?.tasks?.[previousRun?.taskIndex];
      const nextTask = nextState?.sessions?.[previousRun?.sessionIndex]?.tasks?.[previousRun?.taskIndex];
      const taskJustCompleted = !!oldTask && oldTask.status !== 'done' && nextTask?.status === 'done';
      const newlyWaiting = !!nextState?.run?.awaitingNext && !previousRun?.awaitingNext;
      observedState = nextState;
      if (nextState?.run?.awaitingNext) {
        stopTicker();
        setFace('tick', taskJustCompleted || newlyWaiting ? 'task-done' : 'task-done', { animate: !document.hidden && !hidden && (taskJustCompleted || newlyWaiting) });
      } else if (nextState?.run?.finished) {
        stopTicker();
        setFace('proud', 'finish');
      } else if (nextState?.run?.paused) {
        stopTicker();
        setFace('paused', 'pause');
      } else if (nextState?.run?.running && (!previousRun?.running || previousRun?.paused || previousRun?.awaitingNext)) {
        startCycle('resume');
      } else if (!nextState?.run?.running) {
        stopTicker();
      }
    } catch { /* Ignore invalid saved state. */ }
    renderCard();
  }

  window.addEventListener('storage', (event) => {
    if (event.key !== KEY) return;
    try { handlePlanChange(JSON.parse(event.newValue || 'null'), JSON.parse(event.oldValue || 'null')); }
    catch { renderCard(); }
  });
  window.addEventListener('flametech-timer-state-change', (event) => {
    const nextState = event.detail;
    if (nextState) handlePlanChange(nextState, observedState);
  });
  window.addEventListener('focus', renderCard);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopRenderInterval(); if (dotsTimerActive) setDots('on', 'tab-hidden'); return; }
    const state = readState();
    if (state?.run?.running && !state.run.awaitingNext && state.run.endTimestamp <= Date.now()) completeCurrentTask('visibility');
    renderCard();
  });
  window.addEventListener('beforeunload', () => { stopTicker(); clearInterval(dotsPreviewTimer); setDots('off', 'page-unload', { instant: true }); }, { once: true });
  window.addEventListener('flametech-timer-change', (event) => {
    const nextState = event.detail;
    if (nextState) handlePlanChange(nextState, observedState);
  });
  timerChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('flametech-timer') : null;
  timerChannel?.addEventListener('message', (event) => {
    const nextState = event.data;
    if (nextState?.run && Array.isArray(nextState.sessions)) handlePlanChange(nextState, observedState);
  });
  // DEV ONLY: expose a no-wait completion trigger for Room timer verification.
  window.__flametechDebug = { ...(window.__flametechDebug || {}), forceFinish: () => completeCurrentTask('debug'), getState: () => readState() };
  if (DEBUG) console.log('[timer] render', readState());
  renderCard();})();
