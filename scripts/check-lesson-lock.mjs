/* DEV ONLY, remove before release: exercises the lock helpers embedded in codejourney.html. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = path.join(root, 'codejourney.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const topicMatch = html.match(/const TOPIC_META = (\{.*?\});/s);
if (!topicMatch) throw new Error('Could not find TOPIC_META in codejourney.html');
const topics = Object.keys(JSON.parse(topicMatch[1]));
const lockBlock = html.match(/\/\/ LOCK HELPERS SOURCE START[^\n]*\s*([\s\S]*?)\s*\/\/ LOCK HELPERS SOURCE END/);
if (!lockBlock) throw new Error('Could not find embedded lock helper block in codejourney.html');

const context = {
  UNIT_SIZE: 10,
  LOCK_WITHIN_WAYPOINT: true,
  LOCK_BETWEEN_WAYPOINTS: false,
  lessonSlugCountCache: new WeakMap(),
  waypointTodoCache: new WeakMap(),
  progressState: { completed: {}, xp: 0 },
  saveProgress() {},
};
vm.createContext(context);
vm.runInContext(`
${lockBlock[1]}
globalThis.api = { lessonProgressKey, isLessonDone, completedCount, completedRangeCount, firstTodoInWaypoint, getLessonLockState, canOpenLesson, completeLessonInState };
`, context);
const api = context.api;

let failures = 0;
let seed = 0x4a17c9;
function random() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; }
function stateFor(topic, lessons, indices) {
  const completed = {};
  for (const index of indices) completed[api.lessonProgressKey(lessons, index)] = true;
  return { completed: { [topic]: completed }, practice: {}, xp: 0, streak: 0, lastVisit: null };
}
function check(condition, message, errors) { if (!condition) errors.push(message); }

for (const topic of topics) {
  const file = path.join(root, 'codejourney', 'src', 'data', 'lessons', `${topic}.json`);
  let lessons = [];
  try { const value = JSON.parse(fs.readFileSync(file, 'utf8')); lessons = Array.isArray(value) ? value : []; }
  catch (error) { failures++; console.log(`FAIL ${topic}: ${error.message}`); continue; }

  const randomA = [], randomB = [];
  lessons.forEach((_, i) => { if (random() < .23) randomA.push(i); if (random() < .31) randomB.push(i); });
  const skipped = lessons.length >= 6 ? [0, 1, 2, 5] : randomA;
  const scenarios = [
    { name: 'fresh', done: [] },
    { name: 'skipped-history', done: skipped },
    { name: 'random-a', done: randomA },
    { name: 'random-b', done: randomB },
  ];
  const errors = [];

  for (const scenario of scenarios) {
    const state = stateFor(topic, lessons, scenario.done);
    const waypoints = Math.ceil(lessons.length / 10);
    for (let waypoint = 0; waypoint < waypoints; waypoint++) {
      const start = waypoint * 10, end = Math.min(lessons.length, start + 10);
      const current = [];
      let expectedDone = 0;
      for (let index = start; index < end; index++) {
        const done = api.isLessonDone(topic, lessons, index, state);
        const lock = api.getLessonLockState(topic, lessons, index, state);
        if (done) expectedDone++;
        if (lock.current) current.push(index);
        if (scenario.name === 'fresh') {
          check(api.canOpenLesson(topic, lessons, index, state) === (index === start), `${scenario.name}: lesson ${index + 1} open state`, errors);
        }
        if (lock.locked) {
          check(!api.canOpenLesson(topic, lessons, index, state), `${scenario.name}: locked lesson ${index + 1} opened`, errors);
          const attempted = api.completeLessonInState(state, topic, lessons, index);
          check(!attempted.accepted && attempted.state === state, `${scenario.name}: locked lesson ${index + 1} marked done`, errors);
        }
        if (done) check(api.canOpenLesson(topic, lessons, index, state), `${scenario.name}: done lesson ${index + 1} not reviewable`, errors);
      }
      check(current.length === (expectedDone < end - start ? 1 : 0), `${scenario.name}: waypoint ${waypoint + 1} has ${current.length} current lessons`, errors);
      check(api.completedRangeCount(topic, lessons, start, end, state) === expectedDone, `${scenario.name}: waypoint ${waypoint + 1} count mismatch`, errors);
      if (current.length) {
        const beforeXp = state.xp;
        const once = api.completeLessonInState(state, topic, lessons, current[0]);
        const twice = api.completeLessonInState(once.state, topic, lessons, current[0]);
        check(once.accepted && api.isLessonDone(topic, lessons, current[0], once.state), `${scenario.name}: current lesson completion rejected`, errors);
        check(twice.accepted && twice.state.xp === beforeXp + 10, `${scenario.name}: completion was not idempotent`, errors);
      }
    }
    check(api.completedCount(topic, lessons, state) === scenario.done.filter(i => i >= 0 && i < lessons.length && api.isLessonDone(topic, lessons, i, state)).length, `${scenario.name}: total count mismatch`, errors);
  }
  if (errors.length) { failures++; console.log(`FAIL ${topic}: ${errors.slice(0, 5).join('; ')}`); }
  else console.log(`PASS ${topic}`);
}

const edgeErrors = [];
const empty = [];
const single = [{ slug: 'only-lesson' }];
const oddIds = [{ slug: 'repeat' }, { slug: 'repeat' }, {}, { slug: 'last' }];
const emptyState = stateFor('edge', empty, []);
check(api.completedCount('edge', empty, emptyState) === 0 && api.firstTodoInWaypoint('edge', empty, 0, emptyState) === -1, 'empty waypoint failed', edgeErrors);
const singleState = stateFor('edge', single, []);
check(api.getLessonLockState('edge', single, 0, singleState).current && api.canOpenLesson('edge', single, 0, singleState), 'single lesson did not unlock', edgeErrors);
const singleOnce = api.completeLessonInState(singleState, 'edge', single, 0);
const singleTwice = api.completeLessonInState(singleOnce.state, 'edge', single, 0);
check(singleOnce.accepted && singleTwice.state.xp === 10 && api.completedCount('edge', single, singleTwice.state) === 1, 'single lesson was not idempotent', edgeErrors);
const resetState = stateFor('edge', oddIds, []);
check(api.getLessonLockState('edge', oddIds, 0, resetState).current && api.getLessonLockState('edge', oddIds, 1, resetState).locked, 'reset state did not re-lock lessons', edgeErrors);
const oddState = { completed: { edge: { repeat: true } }, xp: 0 };
check(api.lessonProgressKey(oddIds, 0) === '__codejourney_lesson_index_0' && api.lessonProgressKey(oddIds, 2) === '__codejourney_lesson_index_2', 'duplicate/missing IDs did not use index keys', edgeErrors);
check(api.getLessonLockState('edge', oddIds, 2, oddState).current && api.getLessonLockState('edge', oddIds, 3, oddState).locked, 'duplicate/missing ID order failed', edgeErrors);
const staleState = { completed: { edge: { deletedLesson: true } }, xp: 0 };
check(api.completedCount('edge', single, staleState) === 0, 'stale completion key counted', edgeErrors);
const betweenContext = {
  UNIT_SIZE: 10,
  LOCK_WITHIN_WAYPOINT: true,
  LOCK_BETWEEN_WAYPOINTS: true,
  lessonSlugCountCache: new WeakMap(),
  waypointTodoCache: new WeakMap(),
  progressState: { completed: {}, xp: 0 },
  saveProgress() {},
};
vm.createContext(betweenContext);
vm.runInContext(`${lockBlock[1]}\nglobalThis.api = { lessonProgressKey, getLessonLockState, firstTodoInWaypoint };`, betweenContext);
const betweenApi = betweenContext.api;
const twelve = Array.from({ length: 12 }, (_, i) => ({ slug: `lesson-${i}` }));
const betweenFresh = stateFor('edge', twelve, []);
check(betweenApi.getLessonLockState('edge', twelve, 10, betweenFresh).locked, 'between-waypoint switch failed to lock next waypoint', edgeErrors);
const firstWaypointDone = stateFor('edge', twelve, Array.from({ length: 10 }, (_, i) => i));
check(!betweenApi.getLessonLockState('edge', twelve, 10, firstWaypointDone).locked, 'between-waypoint switch did not unlock after prior completion', edgeErrors);

const progressBlock = html.match(/function emptyProgress\(\)[\s\S]*?(?=function bumpStreak\()/);
if (!progressBlock) edgeErrors.push('progress parser block missing');
else {
  const progressContext = { PROGRESS_KEY: 'codejourney.progress.v1', localStorage: { getItem: () => '{bad json' } };
  vm.createContext(progressContext);
  vm.runInContext(`${progressBlock[0]}\nglobalThis.parseProgress = loadProgress;`, progressContext);
  const recovered = progressContext.parseProgress();
  check(recovered.completed && Object.keys(recovered.completed).length === 0, 'corrupt progress JSON did not recover empty', edgeErrors);
}
if (edgeErrors.length) { failures++; console.log(`FAIL edge cases: ${edgeErrors.join('; ')}`); }
else console.log('PASS edge cases: empty/single waypoint, duplicate/missing IDs, stale keys, corrupt JSON, idempotent reset state');

console.log(`RESULT ${topics.length - failures}/${topics.length} languages OK; ${failures} failures`);
if (failures) process.exitCode = 1;
