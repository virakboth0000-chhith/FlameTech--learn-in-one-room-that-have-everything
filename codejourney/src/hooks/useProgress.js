import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'codejourney.progress.v1';

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) throw new Error('empty');
    const parsed = JSON.parse(raw);
    return {
      completed: parsed.completed || {},
      practice: parsed.practice || {},
      xp: parsed.xp || 0,
      streak: parsed.streak || 0,
      lastVisit: parsed.lastVisit || null
    };
  } catch {
    return { completed: {}, practice: {}, xp: 0, streak: 0, lastVisit: null };
  }
}

function bumpStreak(state) {
  const today = todayStr();
  if (state.lastVisit === today) return state;
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const streak = state.lastVisit === yesterday ? state.streak + 1 : 1;
  return { ...state, streak, lastVisit: today };
}

let cache = null;

export function useProgress() {
  const [state, setState] = useState(() => {
    if (!cache) cache = bumpStreak(loadState());
    return cache;
  });

  useEffect(() => {
    cache = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  const isCompleted = useCallback(
    (topic, slug) => !!state.completed[topic]?.[slug],
    [state]
  );

  const completedCount = useCallback(
    (topic) => Object.keys(state.completed[topic] || {}).length,
    [state]
  );

  const completeLesson = useCallback((topic, slug) => {
    setState((prev) => {
      if (prev.completed[topic]?.[slug]) return prev;
      return {
        ...prev,
        xp: prev.xp + 10,
        completed: {
          ...prev.completed,
          [topic]: { ...(prev.completed[topic] || {}), [slug]: true }
        }
      };
    });
  }, []);

  // Practice-code XP is tracked separately from "mark complete" so each
  // regenerated code block (per waypoint > lesson) can award its own +10 XP,
  // once, the first time the user types it correctly.
  const isPracticeDone = useCallback(
    (topic, practiceId) => !!state.practice[topic]?.[practiceId],
    [state]
  );

  const completePractice = useCallback((topic, practiceId) => {
    setState((prev) => {
      if (prev.practice[topic]?.[practiceId]) return prev;
      return {
        ...prev,
        xp: prev.xp + 10,
        practice: {
          ...prev.practice,
          [topic]: { ...(prev.practice[topic] || {}), [practiceId]: true }
        }
      };
    });
  }, []);

  return {
    xp: state.xp,
    streak: state.streak,
    isCompleted,
    completedCount,
    completeLesson,
    isPracticeDone,
    completePractice
  };
}
