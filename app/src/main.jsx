import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import 'leaflet/dist/leaflet.css';
import '../../styles.css';
import './app.css';
import { App } from './App.jsx';
import { Barrio } from './components/Barrio.jsx';
import { Icono } from './components/Icono.jsx';
import { cerrarCompartidas } from './lib/teclado.js';
import { bodegas, parquesindustriales, stripcenters, suelos } from './visores/comerciales.js';
import venta from './visores/venta.js';
import renta from './visores/renta.js';
import multifamily from './visores/multifamily.js';
import oficinas from './visores/oficinas.js';

const root = document.getElementById('root');
// Barrio no carga un Excel ni tiene pestañas: trae su propia pantalla.
const VISORES = { venta, renta, multifamily, oficinas, bodegas, parquesindustriales, stripcenters, suelos,
  barrio: { id: 'barrio', titulo: 'Análisis de Barrio', Pantalla: Barrio } };
const NAV = [['venta', 'Venta'], ['renta', 'Renta'], ['multifamily', 'Multifamily'], ['oficinas', 'Oficinas'], ['bodegas', 'Bodegas'],
  ['parquesindustriales', 'Parques Industriales'], ['stripcenters', 'Strip Centers'], ['suelos', 'Suelos'], ['barrio', 'Barrio']];

/** Cambia entre los visores sin recargar. Cada uno conserva su .html: abrirlo directo o recargar funciona igual. */
function Sitio() {
  const [id, setId] = useState(root.dataset.visor);
  useEffect(() => {
    // La ruta manda; puede venir sin .html según el servidor.
    const alVolver = () => { const v = location.pathname.match(/([a-z]+)(\.html)?$/)?.[1]; if (VISORES[v]) setId(v); };
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
  }, []);
  useEffect(() => { document.title = VISORES[id].titulo; return cerrarCompartidas; }, [id]);
  const ir = (e, v) => {
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // abrir en otra pestaña sigue igual
    e.preventDefault();
    document.getElementById('menu-visores').hidePopover();
    if (v !== id) { history.pushState(null, '', e.currentTarget.href); setId(v); }
  };
  const { Pantalla = App } = VISORES[id];
  // En la barra se ve solo el mercado actual; los demás están en el menú. popover ya trae Esc y cerrar con un clic afuera.
  const menu = <div className="brand">
    <h1><button type="button" className="menu-btn" popoverTarget="menu-visores" title="Cambiar de mercado"><Icono n="menu" /> {VISORES[id].titulo.replace('Visor ', '')}</button></h1>
    <nav id="menu-visores" popover="auto" className="menu-visores" aria-label="Mercados">{NAV.map(([h, t]) => <a key={h} href={`${h}.html`} onClick={e => ir(e, h)} aria-current={h === id ? 'page' : undefined}>{t}</a>)}</nav>
  </div>;
  return (
    <>
      <a className="saltar" href="#contenido">Ir al contenido</a>
      <Pantalla key={id} visor={VISORES[id]} menu={menu} />
    </>
  );
}

// Síncrono a propósito: shared/auth.js agrega el usuario a .topbar-actions una
// sola vez, apenas resuelve la sesión, así que la barra ya tiene que existir.
flushSync(() => createRoot(root).render(<Sitio />));
