// Talks to the same cinder-proxy backend that powers AI.html / cinder-chat.
// LOCAL: http://localhost:3001 | PRODUCTION: reverse-proxy /api/chat to it.
const API_ENDPOINT =
  window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'http://localhost:3001/api/chat'
    : '/api/chat';

/**
 * Ask Cinder to write a brand-new practice example that teaches the exact
 * same syntax point as `originalCode`, without being a straight copy of it.
 */
export async function regenerateLessonCode({ language, lessonTitle, originalCode }) {
  const system =
    "You are Cinder, FlameTech's coding tutor for the CodeJourney app. " +
    'You write short, original practice snippets. Reply with ONLY the raw code — ' +
    'no explanations, no markdown code fences, no commentary before or after it.';

  const prompt = [
    `Language/topic: ${language}`,
    `Lesson point: "${lessonTitle}"`,
    '',
    'Here is the original example code from this exact point in the lesson:',
    '---',
    originalCode,
    '---',
    '',
    `Write ONE new ${language} code example that teaches the exact same syntax point / ` +
      'concept as the example above, but is not a copy of it — change the variable names, ' +
      'strings, numbers, or context. Keep it about the same length and difficulty. ' +
      'Reply with ONLY the raw code, nothing else.',
  ].join('\n');

  const res = await fetch(API_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'cinder-proxy',
      max_tokens: 600,
      task: 'code',
      system,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const detail =
      data?.error?.message || (typeof data?.error === 'string' ? data.error : `HTTP ${res.status}`);
    throw new Error(detail);
  }

  let text = (data?.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();

  // Strip stray markdown fences in case the model adds them anyway.
  text = text.replace(/^```[^\n]*\n?/, '').replace(/```\s*$/, '').trim();

  if (!text) throw new Error('Cinder returned an empty response.');
  return text;
}
