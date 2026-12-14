import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/table.css';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

const root = createRoot(rootEl);

if (import.meta.env.DEV) {
  import('../../tests/fixtures/table').then(({ TableFixtureApp }) => {
    root.render(React.createElement(TableFixtureApp));
  });
} else {
  root.render(
    React.createElement(
      'main',
      { className: 'kabbo-fixture-shell' },
      React.createElement('p', { style: { padding: '16px' } }, 'Kabbo client shell'),
    ),
  );
}
