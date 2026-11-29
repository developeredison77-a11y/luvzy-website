import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './app/App';
// Self-hosted Inter (variable weights): the design's base typeface, so every OS renders the same font.
import '@fontsource-variable/inter';
import './styles.css';
import './app/overrides.css';

document.documentElement.lang = 'en';
document.documentElement.dir = 'ltr';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
