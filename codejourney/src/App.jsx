import { Route, Routes } from 'react-router-dom';
import TopBar from './components/TopBar';
import Home from './pages/Home';
import Trail from './pages/Trail';
import Lesson from './pages/Lesson';
import { useProgress } from './hooks/useProgress';

export default function App() {
  const { xp, streak } = useProgress();

  return (
    <>
      <TopBar xp={xp} streak={streak} />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/trail/:topicId" element={<Trail />} />
        <Route path="/trail/:topicId/:slug" element={<Lesson />} />
      </Routes>
    </>
  );
}
