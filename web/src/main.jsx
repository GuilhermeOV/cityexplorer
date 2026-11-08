import React from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import '@fontsource/bricolage-grotesque/600.css';
import '@fontsource/bricolage-grotesque/800.css';
import '@fontsource/figtree/400.css';
import '@fontsource/figtree/600.css';
import './estilos.css';
import App from './App.jsx';

createRoot(document.getElementById('raiz')).render(<React.StrictMode><App /></React.StrictMode>);
