import { useRef, useState } from 'react';
import { useProgress } from '../hooks/useProgress';
import RobotFace from '../../../src/RobotFace.jsx';
import { regenerateLessonCode } from '../lib/cinderProxy';
import './PracticeCode.css';
import {getSnippets, expandSnippetAt}from '../lib/snippets';

function normalizeCode(str) {
  return (str || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .trim();
}

function ShadowText({ target, typed }) {
  const chars = [];
  const maxLen = Math.max(target.length, typed.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < target.length) {
      const ch = target[i];
      let cls = 'char-pending';
      if (i < typed.length) cls = typed[i] === ch ? 'char-correct' : 'char-wrong';
      chars.push(<span key={i} className={cls}>{ch}</span>);
    } else {
      chars.push(<span key={i} className="char-extra">{typed[i]}</span>);
    }
  }
  return <>{chars}</>;
}

export default function PracticeCode({ topicId, language, lessonTitle, originalCode, practiceId }) {
  const { isPracticeDone, completePractice } = useProgress();
  const [phase, setPhase] = useState('idle'); // idle | loading | ready | load-error
  const [regenCode, setRegenCode] = useState('');
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState(null); // null | 'correct' | 'incorrect'
  const [justAwarded, setJustAwarded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const textareaRef = useRef(null);

  const awarded = isPracticeDone(topicId, practiceId);

  const snippets = getSnippets(topicId);

  const handleKeyDown = (e) => {
    if (e.key !== 'Tab' || e.shiftKey || e.altKey || e.metaKey) return;
    const el = e.target;
    const res = expandSnippetAt(el.value, el.selectionStart, snippets);
    if (!res ) return;
    e.preventDefault();
    setTyped(res.value);
    setResult(null);
    requestAnimationFrame(() => {el.selectionStart = el.selectionEnd = res.caret;});
  };

  const fetchNewExample = async () => {
    setPhase('loading');
    setLoadError('');
    setResult(null);
    setJustAwarded(false);
    setTyped('');
    try {
      const code = await regenerateLessonCode({ language, lessonTitle, originalCode });
      setRegenCode(code);
      setPhase('ready');
      setTimeout(() => textareaRef.current?.focus(), 50);
    } catch (err) {
      setLoadError(err.message || 'Cinder could not generate a practice example.');
      setPhase('load-error');
    }
  };

  const handleSubmit = () => {
    const isMatch = normalizeCode(typed) === normalizeCode(regenCode);
    if (isMatch) {
      setResult('correct');
      if (!awarded) {
        completePractice(topicId, practiceId);
        setJustAwarded(true);
      }
    } else {
      setResult('incorrect');
    }
  };

  if (phase === 'idle') {
    return (
      <div className="practice-start">
        <button className="btn btn-ghost practice-start-btn" onClick={fetchNewExample}>
          Start practice code
        </button>
      </div>
    );
  }

  if (phase === 'loading') {
    return <div className="practice-loading"><RobotFace state="thinking" size={42} label="Cinder is writing a new example" /><span>Cinder is writing you a new example…</span></div>;
  }

  if (phase === 'load-error') {
    return (
      <div className="practice-error-box">
        <p className="practice-error-text">Couldn&rsquo;t reach Cinder: {loadError}</p>
        <button className="btn btn-ghost" onClick={fetchNewExample}>Try again</button>
      </div>
    );
  }

  return (
    <div className="practice-panel">
      <div className="practice-grid">
        <div className="practice-pane">
          <div className="practice-pane-head practice-cinder-head"><RobotFace state="done" size={26} label="Cinder finished the example" /><span>Cinder&rsquo;s new example</span></div>
          <pre className="practice-code mono scrollbar-thin"><code>{regenCode}</code></pre>
        </div>
        <div className="practice-pane">
          <div className="practice-pane-head">Type it out</div>
          <div className="practice-type-wrap mono scrollbar-thin">
            <pre className="practice-shadow" aria-hidden="true">
              <ShadowText target={regenCode} typed={typed} />
            </pre>
            <textarea
              ref={textareaRef}
              className="practice-type-input"
              value={typed}
              onChange={(e) => { setTyped(e.target.value); setResult(null); }}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              disabled={result === 'correct'}
              placeholder="Start typing the code on the left…"
            />
          </div>
        </div>
      </div>

      <div className="practice-actions">
        {result !== 'correct' && (
          <button className="btn btn-accent" onClick={handleSubmit} disabled={!typed.trim()}>
            Submit
          </button>
        )}
        <button className="btn btn-ghost" onClick={fetchNewExample}>New example</button>
        {result === 'incorrect' && (
          <span className="practice-msg practice-msg-error">
            ✗ Not quite — check against the example and try again.
          </span>
        )}
        {result === 'correct' && (
          <span className="practice-msg practice-msg-success">
            ✓ Correct!{justAwarded ? ' +10 XP earned.' : ' Already completed.'}
          </span>
        )}
      </div>
    </div>
  );
}
