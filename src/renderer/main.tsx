import './sentry';

import { createRoot } from 'react-dom/client';
import './system-languages';
import './i18n';
import './assets/context-menu.css';
import './assets/ai-markdown.scss';
import './assets/sermon-view.scss';
import './assets/app.scss';
import './assets/books.scss';
import App from './App';

const root = document.getElementById('root');
if (root) {
    createRoot(root).render(<App />);
}
