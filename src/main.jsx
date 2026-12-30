import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import './styles.css';
import App from './App.jsx';
import Intro from './components/Intro.jsx';
import ErrorScreen from './components/ErrorScreen.jsx';
import { applyTheme } from './lib/theme.js';
import './lib/install.js';

applyTheme();
createRoot(document.getElementById('root')).render(<>
    <ErrorScreen>
      <App />
    </ErrorScreen>
    <Intro />
  </>);

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js');
