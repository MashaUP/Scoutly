import '@fontsource-variable/figtree';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { ConMessaggi } from './componenti/base.tsx';
import './stile.css';

createRoot(document.getElementById('radice')!).render(<StrictMode><ConMessaggi><App /></ConMessaggi></StrictMode>);
