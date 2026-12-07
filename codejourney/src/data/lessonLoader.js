const modules = import.meta.glob('./lessons/*.json');

const memo = new Map();

export function loadTopic(topicId) {
  if (memo.has(topicId)) return memo.get(topicId);
  const key = `./lessons/${topicId}.json`;
  const loader = modules[key];
  const promise = loader ? loader().then((m) => m.default || m) : Promise.resolve([]);
  memo.set(topicId, promise);
  return promise;
}
