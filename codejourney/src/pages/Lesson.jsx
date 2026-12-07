import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { TOPIC_META } from '../data/topics';
import { renderLangIcon } from '../lib/langIcons';
import { loadTopic } from '../data/lessonLoader';
import { useProgress } from '../hooks/useProgress';
import LessonContent from '../components/LessonContent';
import './Lesson.css';

export default function Lesson() {
  const { topicId, slug } = useParams();
  const navigate = useNavigate();
  const meta = TOPIC_META[topicId];
  const { isCompleted, completeLesson } = useProgress();
  const [lessons, setLessons] = useState(null);
  const [justCompleted, setJustCompleted] = useState(false);

  useEffect(() => {
    let alive = true;
    loadTopic(topicId).then((data) => { if (alive) setLessons(data); });
    return () => { alive = false; };
  }, [topicId]);

  useEffect(() => {
    setJustCompleted(false);
    window.scrollTo(0, 0);
  }, [slug]);

  const index = useMemo(
    () => (lessons ? lessons.findIndex((l) => l.slug === slug) : -1),
    [lessons, slug]
  );
  const lesson = index >= 0 ? lessons[index] : null;
  const prev = index > 0 ? lessons[index - 1] : null;
  const next = lessons && index >= 0 && index < lessons.length - 1 ? lessons[index + 1] : null;

  if (!meta) {
    return <div className="container" style={{ padding: '60px 0' }}><Link to="/">← Back to map</Link></div>;
  }

  const complete = lesson ? isCompleted(topicId, lesson.slug) : false;

  const handleComplete = () => {
    completeLesson(topicId, lesson.slug);
    setJustCompleted(true);
  };

  const goNext = () => {
    if (next) navigate(`/trail/${topicId}/${next.slug}`);
    else navigate(`/trail/${topicId}`);
  };

  return (
    <div className="lesson-page">
      <div className="container lesson-crumb">
        <Link to={`/trail/${topicId}`} className="lesson-crumb-link">
          {renderLangIcon(meta.name, 18)} {meta.name} trail
        </Link>
      </div>

      {!lessons && <p className="container muted">Loading…</p>}
      {lessons && !lesson && (
        <div className="container">
          <p>Couldn&rsquo;t find that lesson.</p>
          <Link to={`/trail/${topicId}`}>← Back to the trail</Link>
        </div>
      )}

      {lesson && (
        <article className="container lesson-article">
          <h1 className="serif lesson-title">{lesson.title}</h1>
          <LessonContent blocks={lesson.blocks} lessonTitle={lesson.title} />

          <div className="lesson-actions">
            {!complete && !justCompleted && (
              <button className="btn btn-accent" onClick={handleComplete}>
                Mark complete · +10 XP
              </button>
            )}
            {(complete || justCompleted) && (
              <div className="lesson-done-banner">
                {justCompleted ? 'Nice — +10 XP earned.' : 'Already completed.'}
              </div>
            )}
            <button className="btn btn-ghost" onClick={goNext}>
              {next ? 'Continue trail →' : 'Back to trail map →'}
            </button>
          </div>

          <div className="lesson-nav">
            {prev ? (
              <button className="lesson-nav-btn" onClick={() => navigate(`/trail/${topicId}/${prev.slug}`)}>
                ← {prev.title}
              </button>
            ) : <span />}
            {next ? (
              <button className="lesson-nav-btn" onClick={() => navigate(`/trail/${topicId}/${next.slug}`)}>
                {next.title} →
              </button>
            ) : <span />}
          </div>
        </article>
      )}
    </div>
  );
}
