import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {
  applyEmbedDocumentClass,
  initEarlyAuthSyncBuffer,
  initEmbedAutoResize,
  isEmbedMode,
} from './utils/embedMode';

const embedActive = isEmbedMode();
applyEmbedDocumentClass(embedActive);
initEarlyAuthSyncBuffer();

if (embedActive || (typeof window !== 'undefined' && window.parent !== window)) {
  initEmbedAutoResize();
}

createRoot(document.getElementById('root')!).render(<App />);
