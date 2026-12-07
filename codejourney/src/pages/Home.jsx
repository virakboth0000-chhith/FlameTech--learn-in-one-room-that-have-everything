import { REGIONS, TOPIC_META } from '../data/topics';
import manifest from '../data/lessons/_manifest.json';
import TopicCard from '../components/TopicCard';
import { useProgress } from '../hooks/useProgress';
import './Home.css';

export default function Home() {
  const { xp, streak, completedCount } = useProgress();

  const totalLessons = Object.values(manifest).reduce((a, b) => a + b, 0);
  const totalDone = Object.keys(manifest).reduce((a, id) => a + completedCount(id), 0);

  return (
    <div className="home">
      <section className="hero container">
        <p className="hero-eyebrow mono">37,000 pages, filtered down to one trail map</p>
        <h1 className="serif hero-title">
          Your coding journey<br />starts on the trail.
        </h1>
        <p className="hero-sub">
          Every course below is a real path — pick one up where you left off,
          or break new ground on a language you haven&rsquo;t hiked yet.
        </p>
        <div className="hero-stats">
          <div className="hero-stat">
            <span className="hero-stat-num serif">{totalDone}</span>
            <span className="hero-stat-label">lessons completed</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-num serif">{totalLessons.toLocaleString()}</span>
            <span className="hero-stat-label">lessons on the map</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-num serif">{streak}</span>
            <span className="hero-stat-label">day streak</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-num serif">{xp}</span>
            <span className="hero-stat-label">XP earned</span>
          </div>
        </div>
      </section>

      {REGIONS.map((region) => (
        <section className="region" key={region.id}>
          <div className="container region-head">
            <h2 className="serif region-name">{region.name}</h2>
            <p className="region-tagline muted">{region.tagline}</p>
          </div>
          <div className="region-row container scrollbar-thin">
            {region.topics
              .filter((id) => TOPIC_META[id] && manifest[id])
              .map((id) => (
                <TopicCard
                  key={id}
                  topicId={id}
                  meta={TOPIC_META[id]}
                  total={manifest[id] || 0}
                  done={completedCount(id)}
                />
              ))}
          </div>
        </section>
      ))}

      <footer className="home-footer container muted">
        Built from your own filtered W3Schools archive — everything here runs locally, no account needed.
        <p className="logo-credit">Language logos by Devicon (MIT) and Simple Icons (CC0). Logos belong to their respective owners.</p>
      </footer>
    </div>
  );
}
