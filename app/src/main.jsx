import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import 'leaflet/dist/leaflet.css';
import '../../styles.css';
import './app.css';
import { App } from './App.jsx';
import venta from './visores/venta.js';
import renta from './visores/renta.js';

const root = document.getElementById('root');
const visor = { venta, renta }[root.dataset.visor];
// Síncrono a propósito: shared/auth.js agrega el usuario a .topbar-actions una
// sola vez, apenas resuelve la sesión, así que la barra ya tiene que existir.
flushSync(() => createRoot(root).render(<App visor={visor} />));
