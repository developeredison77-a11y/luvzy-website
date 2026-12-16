import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './app/App';
// Self-hosted Inter (variable weights): the design's base typeface, so every OS renders the same font.
import '@fontsource-variable/inter';
import './styles.css';
import './app/overrides.css';

// A page's code that fails to download (a new deploy replaced it, or the connection dropped) reloads the site once
// instead of leaving a blank screen. Never more than once in 10 s, so a file that stays missing cannot cause a reload loop.
window.addEventListener('vite:preloadError', (event) => {
  try {
    const key = 'luvzy:chunk-reload';
    if (Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 10_000) return;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

document.documentElement.lang = 'en';
document.documentElement.dir = 'ltr';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
