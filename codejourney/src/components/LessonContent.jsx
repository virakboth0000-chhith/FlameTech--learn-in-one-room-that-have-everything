import { useParams } from 'react-router-dom';
import { TOPIC_META } from '../data/topics';
import PracticeCode from './PracticeCode';

export default function LessonContent({ blocks, lessonTitle }) {
  const { topicId, slug } = useParams();
  const meta = TOPIC_META[topicId];
  const language = meta?.name || topicId;

  const groups = [];
  let currentList = null;
  let codeIndex = 0;
  let lastHeading = lessonTitle;

  for (const block of blocks) {
    if (block.type === 'listitem') {
      if (!currentList) {
        currentList = { type: 'list', items: [] };
        groups.push(currentList);
      }
      currentList.items.push(block.text);
    } else {
      currentList = null;
      if (block.type === 'heading' || block.type === 'subheading') {
        lastHeading = block.text;
      }
      if (block.type === 'code') {
        groups.push({ ...block, codeIndex, point: lastHeading });
        codeIndex += 1;
      } else {
        groups.push(block);
      }
    }
  }

  return (
    <div className="lesson-content">
      {groups.map((g, i) => {
        if (g.type === 'list') {
          return (
            <ul key={i} className="lesson-list">
              {g.items.map((item, j) => <li key={j}>{item}</li>)}
            </ul>
          );
        }
        if (g.type === 'heading') {
          return <h2 key={i} className="serif lesson-h2">{g.text}</h2>;
        }
        if (g.type === 'subheading') {
          return <h3 key={i} className="lesson-h3">{g.text}</h3>;
        }
        if (g.type === 'code') {
          return (
            <div key={i} className="lesson-code-block">
              <pre className="lesson-code mono scrollbar-thin"><code>{g.text}</code></pre>
              <PracticeCode
                topicId={topicId}
                language={language}
                lessonTitle={g.point || lessonTitle}
                originalCode={g.text}
                practiceId={`${slug}::code${g.codeIndex}`}
              />
            </div>
          );
        }
        if (g.type === 'table') {
          const rows = g.text.split('\n').map((r) => r.split(' | '));
          return (
            <div key={i} className="lesson-table-wrap scrollbar-thin">
              <table className="lesson-table">
                <tbody>
                  {rows.map((cells, r) => (
                    <tr key={r}>
                      {cells.map((c, ci) => <td key={ci}>{c}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return <p key={i} className="lesson-p">{g.text}</p>;
      })}
    </div>
  );
}
