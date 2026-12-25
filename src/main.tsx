import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { registerPropTrackWebMcpTools } from './lib/webmcp';

registerSW({ immediate: true });
registerPropTrackWebMcpTools();

createRoot(document.getElementById('root')!).render(<App />);
