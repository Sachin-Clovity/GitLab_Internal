import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom';
import { view } from '@forge/bridge';
import App from './App';
import IssuePanelApp from './IssuePanelApp';
import './index.css';

function Root() {
  const [ctx, setCtx] = useState(null);

  useEffect(() => {
    view.getContext()
      .then(setCtx)
      .catch(() => setCtx({}));
  }, []);

  if (!ctx) return null;

  const moduleType = ctx.moduleType || ctx.extension?.type || '';

  if (moduleType === 'jira:issuePanel') {
    const issueKey = ctx.extension?.issue?.key || ctx.extension?.issueKey || null;
    return <IssuePanelApp issueKey={issueKey} />;
  }

  return <App />;
}

ReactDOM.render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
  document.getElementById('root'),
);
