import { Link } from 'react-router-dom';
import './TopBar.css';

export default function TopBar({ xp, streak }) {
  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <Link to="/" className="topbar-logo">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M4 26 L11 12 L15.5 19 L20 7 L28 26" stroke="var(--accent)" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="28" cy="26" r="2.6" fill="var(--moss)" />
          </svg>
          <span className="serif topbar-title">CodeJourney</span>
        </Link>
        <div className="topbar-stats">
          <div className="stat stat-streak" title={`${streak}-day streak`}>
            <span className="stat-mark" aria-hidden="true">S</span>
            <span>{streak}</span>
          </div>
          <div className="stat stat-xp" title={`${xp} XP earned`}>
            <span className="stat-mark" aria-hidden="true">XP</span>
            <span>{xp} XP</span>
          </div>
        </div>
      </div>
    </header>
  );
}
