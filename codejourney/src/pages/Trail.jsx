import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { TOPIC_META } from '../data/topics';
import { renderLangIcon } from '../lib/langIcons';
import { loadTopic } from '../data/lessonLoader';
import { useProgress } from '../hooks/useProgress';
import './Trail.css';

const UNIT_SIZE = 10;
const NODE_GAP = 92;
const AMPLITUDE = 84;

function buildPathPoints(count) {
  const points = [];
  for (let i = 0; i < count; i++) {
    const x = Math.sin(i * 0.85) * AMPLITUDE;
    const y = i * NODE_GAP + 40;
    points.push({ x, y });
  }
  return points;
}

function smoothPath(points, centerX) {
  if (points.length === 0) return '';
  let d = `M ${centerX + points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    const midY = (prev.y + cur.y) / 2;
    d += ` C ${centerX + prev.x} ${midY}, ${centerX + cur.x} ${midY}, ${centerX + cur.x} ${cur.y}`;
  }
  return d;
}

export default function Trail() {
  const { topicId } = useParams();
  const navigate = useNavigate();
  const meta = TOPIC_META[topicId];
  const { isCompleted, completedCount } = useProgress();
  const [lessons, setLessons] = useState(null);

  useEffect(() => {
    let alive = true;
    setLessons(null);
    loadTopic(topicId).then((data) => {
      if (alive) setLessons(data);
    });
    return () => { alive = false; };
  }, [topicId]);

  const units = useMemo(() => {
    if (!lessons) return [];
    const out = [];
    for (let i = 0; i < lessons.length; i += UNIT_SIZE) {
      out.push(lessons.slice(i, i + UNIT_SIZE));
    }
    return out;
  }, [lessons]);

  const firstIncompleteUnit = useMemo(() => {
    if (!lessons) return 0;
    const idx = lessons.findIndex((l) => !isCompleted(topicId, l.slug));
    return idx === -1 ? 0 : Math.floor(idx / UNIT_SIZE);
  }, [lessons, topicId, isCompleted]);

  const [activeUnit, setActiveUnit] = useState(0);
  useEffect(() => setActiveUnit(firstIncompleteUnit), [firstIncompleteUnit]);

  if (!meta) {
    return (
      <div className="container" style={{ padding: '60px 0' }}>
        <p>Unknown trail.</p>
        <Link to="/">← Back to map</Link>
      </div>
    );
  }

  const total = lessons?.length ?? 0;
  const done = completedCount(topicId);
  const currentUnitLessons = units[activeUnit] || [];
  const points = buildPathPoints(currentUnitLessons.length);
  const centerX = 190;
  const svgHeight = points.length ? points[points.length - 1].y + 60 : 120;

  return (
    <div className="trail-page">
      <div className="container trail-head">
        <Link to="/" className="trail-back">← Map</Link>
        <div className="trail-head-row">
          <span className="trail-badge">{renderLangIcon(meta.name, 48)}</span>
          <div>
            <h1 className="serif trail-title">{meta.name}</h1>
            <p className="muted trail-sub">{meta.short}</p>
          </div>
        </div>
        <div className="trail-progress-row">
          <div className="trail-progress-track">
            <div
              className="trail-progress-fill"
              style={{ width: total ? `${(done / total) * 100}%` : '0%' }}
            />
          </div>
          <span className="mono trail-progress-label">{done}/{total} lessons</span>
        </div>

        {units.length > 1 && (
          <div className="unit-chips scrollbar-thin">
            {units.map((_, i) => (
              <button
                key={i}
                className={`unit-chip${i === activeUnit ? ' is-active' : ''}`}
                onClick={() => setActiveUnit(i)}
              >
                Waypoint {i + 1}
              </button>
            ))}
          </div>
        )}
      </div>

      {!lessons && <p className="container muted">Loading trail…</p>}

      {lessons && (
        <div className="container">
          <svg
            className="trail-svg"
            width="380"
            height={svgHeight}
            viewBox={`0 0 380 ${svgHeight}`}
          >
            <path
              d={smoothPath(points, centerX)}
              fill="none"
              stroke="var(--path-dim)"
              strokeWidth="4"
              strokeDasharray="2 14"
              strokeLinecap="round"
            />
          </svg>
          <div className="trail-nodes" style={{ height: svgHeight }}>
            {currentUnitLessons.map((lesson, i) => {
              const complete = isCompleted(topicId, lesson.slug);
              const globalIndex = activeUnit * UNIT_SIZE + i;
              const isNext = !complete && globalIndex === (lessons.findIndex((l) => !isCompleted(topicId, l.slug)));
              return (
                <button
                  key={lesson.slug}
                  className={`trail-node${complete ? ' is-done' : ''}${isNext ? ' is-next' : ''}`}
                  style={{ left: centerX + points[i].x, top: points[i].y }}
                  onClick={() => navigate(`/trail/${topicId}/${lesson.slug}`)}
                  title={lesson.title}
                >
                  <span className="trail-node-icon" aria-hidden="true">
                    {complete ? '✓' : '●'}
                  </span>
                  <span className="trail-node-label">{lesson.title}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
