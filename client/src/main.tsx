import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/outfit';
import '@fontsource/fraunces/latin-900.css';
import './styles/room.css';
import './styles/club.css';
import './styles/game.css';
import './styles/harbor.css';
import './styles/salon.css';
import { App } from './App';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

const root = createRoot(rootEl);

if (import.meta.env.DEV && window.location.search.includes('fixture=1')) {
  import('../../tests/fixtures/table').then(({ TableFixtureApp }) => {
    root.render(React.createElement(TableFixtureApp));
  });
} else {
  root.render(React.createElement(App));
}
