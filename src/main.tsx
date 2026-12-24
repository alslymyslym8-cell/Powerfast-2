import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { PowerFastProvider } from './store/usePowerFastStore';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PowerFastProvider>
      <App />
    </PowerFastProvider>
  </React.StrictMode>,
);
