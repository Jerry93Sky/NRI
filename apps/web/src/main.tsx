import React from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
import { App } from './ui/App';
import './ui/styles.css';
import './features/experience/hearth.css';
import './features/experience/doors.css';

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
