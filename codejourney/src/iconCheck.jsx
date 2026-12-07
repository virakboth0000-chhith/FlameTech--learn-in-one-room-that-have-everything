import React from 'react';
import { createRoot } from 'react-dom/client';
import { TOPIC_META, allTopicIds } from './data/topics';
import { renderLangIcon } from './lib/langIcons';

function IconCheck() {
  return allTopicIds().map((id) => {
    const name = TOPIC_META[id].name;
    return (
      <div className="pair" key={id}>
        <div className="sample dark">{renderLangIcon(name, 36)}<span>{name}</span></div>
        <div className="sample light">{renderLangIcon(name, 36)}<span>{name}</span></div>
      </div>
    );
  });
}

createRoot(document.getElementById('icons')).render(<IconCheck />);
