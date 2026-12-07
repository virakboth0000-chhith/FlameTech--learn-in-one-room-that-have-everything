import { Link } from 'react-router-dom';
import { renderLangIcon } from '../lib/langIcons';
import './TopicCard.css';

export default function TopicCard({ topicId, meta, total, done }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  const started = done > 0;
  const finished = total > 0 && done === total;

  return (
    <Link to={`/trail/${topicId}`} className={`topic-card${finished ? ' is-finished' : ''}`}>
      <div className="topic-card-top">
        <span className="topic-badge">{renderLangIcon(meta.name, 36)}</span>
        {finished && <span className="topic-summit" title="Summit reached">Summit</span>}
      </div>
      <h3 className="serif topic-name">{meta.name}</h3>
      <p className="topic-tagline">{meta.short}</p>
      <div className="topic-progress-row">
        <div className="topic-progress-track">
          <div className="topic-progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="topic-progress-label mono">{done}/{total}</span>
      </div>
      <span className="topic-cta">{started ? 'Continue trail →' : 'Start trail →'}</span>
    </Link>
  );
}
