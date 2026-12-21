// Análisis de Barrio: se dibuja una zona y se ven sus puntos de interés (POIs) por categoría.
import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { fetchPois } from '../../../js/barrio/api.js';
import { paintUserChip } from '../../../shared/auth.js';
import { proyectosCargados } from '../App.jsx';
import { useEscape } from '../lib/teclado.js';
import { esc, plural } from '../lib/util.js';
import { useMapa } from './Area.jsx';
import { SelectorBase, useBase } from './bases.jsx';
import { CargandoConsulta } from './Cargando.jsx';
import { HERRAMIENTAS, useEditor } from './dibujo.js';
import { Icono } from './Icono.jsx';
import { OpcionesIsocrona, useIsocrona } from './Isocrona.jsx';
import { Check, Selector, VisorId } from './ui.jsx';

const GRUPOS = {
  park: ['Parques', '#22c55e'], school: ['Colegios', '#f59e0b'], university: ['Universidad', '#0891b2'], supermarket: ['Supermercados', '#8b5cf6'],
  mall: ['Mall', '#a855f7'], pharmacy: ['Farmacias', '#ec4899'], salud: ['Salud', '#06b6d4'], fuel: ['Combustible', '#f97316'],
  bank: ['Bancos', '#3b82f6'], retail: ['Retail', '#84cc16'], police: ['Comisaría', '#334155'],
};
/** [[id, nombre, color, cantidad]] de las categorías presentes; las que no conocemos van al final. */
const categorias = poi => [...new Set([...Object.keys(GRUPOS), ...Object.keys(poi.byGroup)])].filter(g => poi.byGroup[g] > 0)
  .map(g => [g, ...(GRUPOS[g] ?? [g, '#94a3b8']), poi.byGroup[g]]);
const INICIAL = { ver: true, nombres: false, opacidad: 0.85 };

let sesion = {}; // la zona y sus POIs siguen ahí al volver de otro visor

export function Barrio({ visor, menu }) {
  const div = useRef(), turno = useRef(0);
  const [base, setBase] = useBase();
  const [zona, setZona] = useState(sesion.zona ?? null), [poi, setPoi] = useState(sesion.poi ?? null);
  const [ops, setOps] = useState(sesion.ops ?? {}), [cuadro, setCuadro] = useState(sesion.cuadro ?? true);
  const [editando, setEditando] = useState(!zona);
  const [paso, setPaso] = useState(null), [error, setError] = useState(null);
  const mapa = useMapa(div, { ajustar: zona?.pts, zoom: 13, base });
  const [iso, setIso] = useIsocrona();
  const [editor, dib] = useEditor(mapa, editando, { modo: zona ? null : 'poligono', forma: zona }, iso);
  const { modo, trazando, vertices, forma, puedeDeshacer } = dib;
  const proyectos = useMemo(proyectosCargados, []), [verProy, setVerProy] = useState(sesion.verProy ?? true);
  const listo = forma && !trazando && !forma.cruzada;
  const op = g => ops[g] ?? INICIAL, cambiar = (g, patch) => setOps({ ...ops, [g]: { ...op(g), ...patch } });
  const grupos = poi ? categorias(poi) : [], mayor = Math.max(...grupos.map(g => g[3]));

  useEffect(() => { sesion = { zona, poi, ops, cuadro, verProy }; });
  useEffect(paintUserChip, []);
  useEffect(() => () => { turno.current++; }, []);
  const cancelar = () => { turno.current++; setPaso(null); };
  useEscape(cancelar, !!paso);

  useEffect(() => {
    if (editando || !zona) return;
    const p = L.polygon(zona.pts, { color: '#2563eb', weight: 2, fillOpacity: 0.06, interactive: false }).addTo(mapa.current);
    return () => p.remove();
  }, [editando, zona]);

  useEffect(() => {
    if (!poi) return;
    const capa = L.layerGroup().addTo(mapa.current);
    for (const { lat, lng, name, group } of poi.items) {
      const { ver, nombres, opacidad } = op(group), color = GRUPOS[group]?.[1] ?? '#94a3b8';
      if (!ver || !lat || !lng) continue;
      const m = L.circleMarker([lat, lng], { radius: 7, color: '#fff', weight: 1.5, fillColor: color, fillOpacity: opacidad, opacity: Math.min(opacidad * 1.5, 1) }).addTo(capa);
      if (name) m.bindTooltip(nombres ? `<span class="punto" style="background:${color}"></span>${esc(name)}` : esc(name),
        { permanent: nombres, direction: 'top', offset: [0, -8], className: nombres ? 'poi-nombre' : '' });
    }
    return () => capa.remove();
  }, [poi, ops]);

  // Proyectos de los otros visores: clic en uno arma la herramienta elegida desde ahí.
  useEffect(() => {
    if (!verProy || !proyectos.length) return;
    const capa = L.layerGroup().addTo(mapa.current);
    for (const p of proyectos) L.marker(p, { icon: L.divIcon({ className: 'barrio-proyecto', iconSize: [14, 14] }), title: `${p.nombre} · ${p.mercado}`, keyboard: false })
      .bindTooltip(`<b>${esc(p.nombre)}</b><br>${esc(p.mercado)}${editando ? '<br>Clic: zona desde aquí' : ''}`, { direction: 'top', offset: [0, -8] })
      .on('click', () => editando && editor.current.desde(p)).addTo(capa);
    return () => capa.remove();
  }, [proyectos, verProy, editando]);
  const desdeProyecto = i => {
    const p = proyectos[i];
    if (!p) return;
    mapa.current.flyTo(p, 14, { duration: 0.6 });
    if (editando) editor.current.desde(p); else { setEditando(true); setTimeout(() => editor.current?.desde(p)); } // el editor se crea al activarse
  };

  async function consultar() {
    const n = ++turno.current, f = forma;
    setError(null); setPaso('Buscando los puntos de interés de la zona…');
    try {
      const r = await fetchPois(f.pts);
      if (n !== turno.current) return;
      if (!r.poi?.items?.length) throw new Error('No se encontraron puntos de interés en la zona.');
      setPoi(r.poi); setZona(f); setCuadro(true); setEditando(false);
    } catch (err) {
      console.error('[barrio]', err);
      if (n === turno.current) setError(err.message);
    } finally { if (n === turno.current) setPaso(null); }
  }
  const borrar = () => { setPoi(null); setZona(null); setOps({}); if (editando) { editor.current.limpiar(); editor.current.usar('poligono'); } else setEditando(true); };
  const verTodos = ver => setOps(Object.fromEntries(grupos.map(([g]) => [g, { ...op(g), ver }])));

  return (
    <VisorId value={visor.id}>
      <header className="topbar">{menu}<div className="topbar-actions" /></header>
      <main className="layout">
        <aside className="sidebar barrio">
          <section><h2>Mapa base</h2><SelectorBase valor={base} onChange={setBase} /></section>
          <section>
            <h2>Zona de análisis</h2>
            {editando ? <>
              <div className="grupo" role="group" aria-label="Herramientas de dibujo">{HERRAMIENTAS.map(([id, t, k]) =>
                <button key={id} type="button" className="area-btn" aria-pressed={modo === id} title={`Tecla ${k}`} onClick={() => editor.current.usar(modo === id ? null : id)}><Icono n={id} /> {t}</button>)}</div>
              <OpcionesIsocrona iso={iso} setIso={setIso} dib={dib} />
              <p className="hint" aria-live="polite">{forma?.cruzada ? 'Los bordes se cruzan: ajusta los puntos.' : listo ? 'Zona lista. Arrastra los puntos para ajustarla.'
                : trazando && modo === 'poligono' ? `${plural(vertices, 'punto')} · ${vertices < 3 ? 'mínimo 3' : 'clic en el primero o Enter para cerrar'}`
                  : modo === 'poligono' ? 'Marca los puntos de la zona haciendo clic en el mapa.' : modo === 'isocrona' ? 'Haz clic en el punto de partida o en un proyecto.' : modo ? 'Arrastra sobre el mapa para dibujar.' : 'Elige una herramienta para dibujar.'}</p>
              <div className="fila-botones">
                <button type="button" className="area-btn primary" disabled={!listo} onClick={consultar}>Consultar POIs</button>
                <button type="button" className="area-btn" disabled={!puedeDeshacer} aria-label="Deshacer" title="Deshacer (Ctrl+Z)" onClick={() => editor.current.deshacer()}><Icono n="deshacer" /></button>
                {zona ? <button type="button" className="area-btn cancel" onClick={() => setEditando(false)}>Cancelar</button>
                  : <button type="button" className="area-btn cancel" disabled={!forma} onClick={borrar}>Borrar</button>}
              </div>
            </> : <div className="fila-botones">
              <button type="button" className="area-btn primary" onClick={() => setEditando(true)}>Ajustar zona</button>
              <button type="button" className="area-btn cancel" onClick={borrar}>Borrar</button>
            </div>}
          </section>
          <section>
            <h2>Proyectos</h2>
            {proyectos.length ? <>
              <Check valor={verProy} onChange={setVerProy}>{`Ver ${plural(proyectos.length, 'proyecto')} en el mapa`}</Check>
              <Selector label="Zona desde un proyecto" valor="" onChange={desdeProyecto}
                opciones={[['', 'Elegir…'], ...proyectos.map((p, i) => [i, `${p.nombre} · ${p.mercado}`])]} />
              <p className="hint">Se arma con la herramienta elegida (radio, rectángulo o isócrona). También puedes hacer clic en el proyecto en el mapa.</p>
            </> : <p className="hint">Carga datos en otro visor (Venta, Renta, Oficinas…) y aquí aparecerán sus proyectos para armar zonas desde ellos.</p>}
          </section>
          {poi && <section>
            <h2>{poi.total} puntos de interés</h2>
            <Check valor={cuadro} onChange={setCuadro}>Resumen en el mapa</Check>
            <div className="fila-botones">
              <button type="button" className="area-btn" onClick={() => verTodos(true)}>Mostrar todos</button>
              <button type="button" className="area-btn" onClick={() => verTodos(false)}>Ocultar todos</button>
            </div>
            {grupos.map(([g, nombre, color, n]) => <div key={g} className="poi-categoria" style={{ '--color': color }}>
              <label><input type="checkbox" checked={op(g).ver} onChange={e => cambiar(g, { ver: e.target.checked })} /><span className="punto" /><span className="poi-titulo">{nombre}</span><b>{n}</b></label>
              <div className="poi-barra"><div style={{ width: `${n / mayor * 100}%` }} /></div>
              {op(g).ver && <div className="poi-controles">
                <input type="range" min="0.1" max="1" step="0.05" aria-label={`Opacidad de ${nombre}`} title="Opacidad" value={op(g).opacidad} onChange={e => cambiar(g, { opacidad: Number(e.target.value) })} />
                <Check valor={op(g).nombres} onChange={nombres => cambiar(g, { nombres })}>Nombres</Check>
              </div>}
            </div>)}
          </section>}
        </aside>
        <section id="contenido" tabIndex={-1} className="content sin-margen">
          <div ref={div} className="mapa-lienzo" />
          {error && <div className="consulta-error sobre-mapa" role="alert">{error}<button type="button" aria-label="Cerrar" onClick={() => setError(null)}><Icono n="cerrar" /></button></div>}
          {poi && cuadro && <div className="poi-cuadro">
            <button type="button" aria-label="Ocultar resumen" onClick={() => setCuadro(false)}><Icono n="cerrar" /></button>
            <strong>{poi.total}</strong><span>puntos de interés</span>
            {grupos.filter(([g]) => op(g).ver).map(([g, nombre, color, n]) => <div key={g} style={{ '--color': color }}><span className="punto" /><span className="poi-titulo">{nombre}</span><b>{n}</b></div>)}
          </div>}
        </section>
      </main>
      {paso && <CargandoConsulta texto={paso} onCancelar={cancelar} />}
    </VisorId>
  );
}
