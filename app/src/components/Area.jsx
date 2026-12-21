// Pantallas con mapa para elegir dónde consultar: área dibujada o comuna.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { COMUNAS_RM, contornoComuna, geocodificar, zonasDeConsulta } from '../lib/geo.js';
import { dec, plural } from '../lib/util.js';
import { useAtajos } from '../lib/teclado.js';
import { useCapaBase } from './bases.jsx';
import { HERRAMIENTAS, useEditor } from './dibujo.js';
import { OpcionesIsocrona, useIsocrona } from './Isocrona.jsx';
import { Icono } from './Icono.jsx';

export const SelectorComuna = ({ valor, onChange, ...props }) => (
  <select value={valor} aria-label="Comuna" onChange={e => onChange(e.target.value)} {...props}>
    <option value="">-- Selecciona una comuna --</option>
    {COMUNAS_RM.map(c => <option key={c}>{c}</option>)}
  </select>
);

/** Mapa a pantalla completa. ajustar = puntos a encuadrar al abrir. */
export function useMapa(div, { centro, ajustar, zoom = 11, base = 'calles' }) {
  const mapa = useRef();
  useEffect(() => {
    const m = mapa.current = L.map(div.current).setView(centro ?? [-33.45, -70.65], centro ? 14 : zoom);
    if (ajustar) m.fitBounds(L.latLngBounds(ajustar), { padding: [60, 60] });
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(div.current);
    return () => { ro.disconnect(); m.remove(); };
  }, []);
  useCapaBase(mapa, base);
  return mapa;
}

// La última área dibujada, para ajustarla y volver a consultar sin partir de cero.
let ultima = null;

/**
 * guardada: { titulo, polygon } cuando se define el área de una consulta recurrente.
 * onConsultar(pts) consulta; onGuardar(pts), si viene, solo la guarda.
 */
export function AreaDibujada({ guardada, mp, onConsultar, onGuardar, onVolver }) {
  const div = useRef(), [inicial] = useState(() => guardada
    ? guardada.polygon?.length >= 3 ? { tipo: 'poligono', pts: abrir(guardada.polygon) } : null
    : ultima);
  const mapa = useMapa(div, { centro: mp.coords, ajustar: inicial?.pts });
  const [iso, setIso] = useIsocrona();
  const [editor, dib] = useEditor(mapa, true, { modo: inicial ? null : 'poligono', forma: inicial }, iso);
  const { modo, trazando, vertices, forma, puedeDeshacer } = dib;
  const [busca, setBusca] = useState(''), [aviso, setAviso] = useState(null), lugar = useRef(null);
  useEffect(() => { if (!guardada && forma) ultima = forma; }, [forma, guardada]);

  useEffect(() => {
    if (!mp.coords) return;
    const m = L.circleMarker(mp.coords, { radius: 7, color: '#96323C', weight: 3, fillColor: '#fff', fillOpacity: 1 }).bindTooltip(mp.nombre || 'Mi Proyecto', { permanent: true, direction: 'top', offset: [0, -6] }).addTo(mapa.current);
    return () => m.remove();
  }, [mp.coords, mp.nombre]);

  const listo = forma && !trazando, zonas = listo ? zonasDeConsulta(forma.pts) : 0;
  const consultar = () => listo && onConsultar(forma.pts);
  useAtajos({ Enter: consultar }, !!listo);

  // La herramienta elegida (radio, rectángulo o isócrona) armada desde ese punto; con polígono, un radio de 1 km.
  const desdeEn = centro => {
    editor.current.desde(centro);
    mapa.current.flyTo(centro, 14, { duration: 0.6 });
  };
  const buscar = async e => {
    e.preventDefault();
    const q = busca.trim();
    if (q.length < 3) return;
    setAviso('Buscando…');
    const c = await geocodificar(/chile/i.test(q) ? q : `${q}, Chile`).catch(() => undefined);
    if (!mapa.current?.getContainer().isConnected) return; // cerró la pantalla mientras buscaba
    if (!c) { setAviso(c === null ? 'No encontré esa dirección. Prueba agregando la comuna.' : 'Error de red al buscar.'); return; }
    setAviso(null);
    lugar.current?.remove();
    lugar.current = L.circleMarker(c, { radius: 6, color: '#f59e0b', weight: 3, fillColor: '#fff', fillOpacity: 1 }).bindTooltip(q).addTo(mapa.current);
    // Con la herramienta Radio el área queda armada en el lugar: se puede hacer todo sin mouse.
    if ((modo && modo !== 'poligono') || (forma && forma.tipo !== 'poligono')) desdeEn(c); else mapa.current.flyTo(c, 15, { duration: 0.6 });
  };

  return (
    <div className="area-consulta">
      <div ref={div} className="mapa-lienzo" />
      <div className="barra-dibujo">
        <form onSubmit={buscar} role="search">
          <input type="search" placeholder="Ir a una dirección…" aria-label="Ir a una dirección" value={busca} onChange={e => { setBusca(e.target.value); setAviso(null); }} />
        </form>
        <div className="grupo" role="group" aria-label="Herramientas de dibujo">
          {HERRAMIENTAS.map(([id, t, k]) => <button key={id} type="button" className="area-btn" aria-pressed={modo === id} title={`Tecla ${k}`} onClick={() => editor.current.usar(modo === id ? null : id)}><Icono n={id} /> {t}</button>)}
        </div>
        {mp.coords && <button type="button" className="area-btn" title={`Radio, rectángulo o isócrona (la herramienta elegida) desde ${mp.nombre}`} onClick={() => desdeEn(mp.coords)}><Icono n="casa" /> Desde Mi Proyecto</button>}
        <OpcionesIsocrona iso={iso} setIso={setIso} dib={dib} />
        <div className="grupo">
          <button type="button" className="area-btn" disabled={!puedeDeshacer} title="Ctrl+Z o retroceso" onClick={() => editor.current.deshacer()}><Icono n="deshacer" /> Deshacer</button>
          <button type="button" className="area-btn" disabled={!forma} onClick={() => { editor.current.limpiar(); editor.current.usar('poligono'); }}>Borrar</button>
        </div>
        {aviso && <span className="area-draw-status" role="status">{aviso}</span>}
      </div>

      <div className="area-draw-bar barra-consulta">
        <div className="area-draw-status" aria-live="polite">
          {guardada && <strong>{guardada.titulo} · </strong>}
          {listo ? <>
            <strong>{dec(forma.km2, 1)} km²</strong>
            {forma.cruzada ? <span className="alerta"> · Los bordes se cruzan: ajusta los puntos.</span>
              : zonas > 30 ? <span className="alerta"> · Área grande: {zonas} consultas seguidas a Inciti, puede demorar.</span>
                : <> · {plural(zonas, 'consulta')} a Inciti · Arrastra los puntos para ajustar.</>}
          </> : trazando && modo === 'poligono' ? <><strong>{plural(vertices, 'punto')}</strong> · {vertices < 3 ? 'mínimo 3' : 'clic en el primero o Enter para cerrar'}</>
            : modo === 'poligono' ? 'Marca los puntos del área haciendo clic en el mapa.'
              : modo === 'isocrona' ? 'Haz clic en el punto de partida.' : modo ? 'Arrastra sobre el mapa para dibujar.' : 'Elige una herramienta para dibujar.'}
        </div>
        {listo && forma.tipo === 'radio' && <label className="campo-km">Radio
          <input key={forma.km} type="number" min="0.1" max="20" step="0.1" defaultValue={+forma.km.toFixed(2)}
            onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={e => { const km = Number(e.target.value); if (km > 0 && km !== +forma.km.toFixed(2)) editor.current.radio(forma.centro, Math.min(20, km)); }} /> km</label>}
        <button type="button" className="area-btn cancel" title="Esc" onClick={onVolver}>Cancelar</button>
        {onGuardar && <button type="button" className="area-btn" disabled={!listo || forma.cruzada} onClick={() => onGuardar(forma.pts)}>Solo guardar</button>}
        <button type="button" className="area-btn primary" disabled={!listo || forma.cruzada} title="Enter" onClick={consultar}>{guardada ? 'Guardar y consultar' : 'Consultar Inciti'}</button>
      </div>
    </div>
  );
}

// Algunos polígonos guardados repiten el primer punto al final; editarlos así dejaría dos puntos encimados.
const abrir = pts => { const a = pts[0], z = pts.at(-1); return a.lat === z.lat && a.lng === z.lng ? pts.slice(0, -1) : pts; };

export function PorComuna({ onConsultar, onVolver }) {
  const div = useRef(), mapa = useMapa(div, {}), [nombre, setNombre] = useState(''), capa = useRef(null);
  const obtener = async () => {
    const pts = await contornoComuna(nombre);
    if (mapa.current.getContainer().isConnected) {
      capa.current?.remove();
      capa.current = L.polygon(pts, { color: '#3b82f6', weight: 2, fillOpacity: 0.12, interactive: false }).addTo(mapa.current);
      mapa.current.fitBounds(capa.current.getBounds(), { padding: [40, 40] });
    }
    return pts;
  };
  return (
    <div className="area-consulta">
      <div ref={div} className="mapa-lienzo" />
      <form className="comuna-query-panel comuna-flotante" onSubmit={e => { e.preventDefault(); if (nombre) onConsultar(obtener); }}>
        <div className="comuna-query-title">Consultar por comuna (RM)</div>
        <div className="comuna-query-row"><SelectorComuna valor={nombre} onChange={setNombre} autoFocus /></div>
        <div className="comuna-query-row">
          <button className="area-btn primary" disabled={!nombre}>Consultar</button>
          <button type="button" className="area-btn cancel" title="Esc" onClick={onVolver}>Cerrar</button>
        </div>
      </form>
    </div>
  );
}
