// Consultas a Inciti: dibujar un área, elegir una comuna o repetir una consulta
// recurrente. Los tres caminos terminan en la misma vista previa.
import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { calcAreaKm2, flattenEntities, queryArea } from '../../../js/api.js';
import { COMUNAS_RM, contornoComuna } from '../lib/geo.js';
import { dec, plural } from '../lib/util.js';
import { dibujarPoligono } from './dibujo.js';

const SelectorComuna = ({ valor, onChange }) => (
  <select value={valor} aria-label="Comuna" onChange={e => onChange(e.target.value)}>
    <option value="">-- Selecciona una comuna --</option>
    {COMUNAS_RM.map(c => <option key={c}>{c}</option>)}
  </select>
);

/**
 * pantalla: 'area' | 'comuna' | 'recurrentes'
 * onDatos(filas, entidades) entrega el resultado; onCerrar vuelve a donde estaba.
 */
export function Consultas({ pantalla, setPantalla, RQ, onDatos, onCerrar }) {
  const [paso, setPaso] = useState(null); // { texto } mientras consulta
  const [error, setError] = useState(null);
  const [previa, setPrevia] = useState(null); // { entidades, rq }
  const [rqDibujo, setRqDibujo] = useState(null); // consulta recurrente a la que se le está dibujando el área
  const turno = useRef(0); // descarta respuestas de consultas que el usuario ya abandonó
  useEffect(() => () => { turno.current++; }, []);

  async function consultar(obtenerPoligono, rq = null) {
    const n = ++turno.current, vigente = () => n === turno.current;
    setError(null); setPaso({ texto: 'Preparando consulta…' });
    try {
      const poligono = await obtenerPoligono();
      if (!vigente()) return;
      // El área se guarda antes de consultar, para no perderla si Inciti falla.
      if (rqDibujo) { await RQ.updateQuery(rqDibujo.id, { polygon: poligono }); rq = rqDibujo; setRqDibujo(null); }
      const entidades = await queryArea({ polygons: [poligono], onProgress: texto => vigente() && setPaso({ texto }) });
      if (!vigente()) return;
      if (!entidades.length) throw new Error('No hay proyectos dentro del área consultada.');
      setPrevia({ entidades, rq });
    } catch (err) {
      console.error('[Inciti]', err);
      if (vigente()) setError(err.message);
    } finally {
      if (vigente()) setPaso(null);
    }
  }

  function cargar(sel) {
    const filas = flattenEntities(sel);
    if (!filas.length) { setError('Los proyectos seleccionados no tienen datos de venta disponibles.'); return; }
    if (previa.rq && RQ.isOwner(previa.rq))
      RQ.updateQuery(previa.rq.id, { rememberedSelection: sel.map(clave), lastRunAt: new Date().toISOString() })
        .catch(err => console.error('[Consultas recurrentes]', err));
    onDatos(filas, sel);
  }

  const volver = () => {
    if (rqDibujo) { setRqDibujo(null); setPantalla('recurrentes'); } else onCerrar();
  };
  const ejecutar = rq => {
    if (rq.type === 'comuna') consultar(() => contornoComuna(rq.comuna), rq);
    else if (rq.polygon?.length >= 3) consultar(async () => rq.polygon, rq);
    else redibujar(rq);
  };
  const redibujar = rq => { setRqDibujo(rq); setPantalla('area'); };

  return (
    <div className="consultas">
      {error && <div className="consulta-error" role="alert">{error}<button type="button" aria-label="Cerrar" onClick={() => setError(null)}>×</button></div>}
      {paso && <div className="rq-loading-overlay">
        <div className="rq-loading-scene"><div className="rq-skyline">{[1, 2, 3, 4, 5, 6, 7].map(i => <span key={i} />)}</div><div className="rq-scanline" /><div className="rq-pin">📍</div></div>
        <p className="rq-loading-text">{paso.texto}</p>
        <button type="button" className="area-btn cancel" onClick={() => { turno.current++; setPaso(null); }}>Cancelar</button>
      </div>}
      {previa ? <VistaPrevia key={pantalla} {...previa} onVolver={() => setPrevia(null)} onCargar={cargar} />
        : pantalla === 'recurrentes' ? <Recurrentes RQ={RQ} onEjecutar={ejecutar} onRedibujar={redibujar} onVolver={onCerrar} onError={setError} />
          : <Area key={pantalla} comuna={pantalla === 'comuna'} titulo={rqDibujo?.label} onConsultar={consultar} onVolver={volver} />}
    </div>
  );
}

function Area({ comuna, titulo, onConsultar, onVolver }) {
  const div = useRef(), mapa = useRef(), dibujo = useRef();
  const [vertices, setVertices] = useState(null); // null = sin dibujar; número = dibujando
  const [pol, setPol] = useState(null), [nombre, setNombre] = useState('');

  useEffect(() => {
    const m = mapa.current = L.map(div.current, { doubleClickZoom: false }).setView([-33.45, -70.65], 11);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(m);
    if (titulo) dibujar();
    return () => { dibujo.current?.cancelar(); m.remove(); };
  }, []);

  useEffect(() => {
    if (!pol) return;
    const capa = L.polygon(pol, { color: '#3b82f6', weight: 2, fillOpacity: 0.12 }).addTo(mapa.current);
    mapa.current.fitBounds(capa.getBounds(), { padding: [40, 40] });
    return () => capa.remove();
  }, [pol]);

  function dibujar() {
    dibujo.current?.cancelar();
    setPol(null); setVertices(0);
    dibujo.current = dibujarPoligono(mapa.current, { onCambio: setVertices, onListo: p => { dibujo.current = null; setVertices(null); setPol(p); } });
  }
  function borrar() { dibujo.current?.cancelar(); dibujo.current = null; setVertices(null); setPol(null); }

  const estado = pol ? <><strong>Área: {dec(calcAreaKm2(pol), 1)} km²</strong> ({pol.length} vértices)</>
    : vertices == null ? <>Haz clic en <strong>Dibujar zona</strong> para comenzar.</>
      : vertices === 0 ? 'Haz clic en el mapa para agregar el primer vértice.'
        : <><strong>{plural(vertices, 'vértice')}</strong>{vertices < 3 ? ' · Sigue agregando (mínimo 3).' : ' · Clic en el primer punto para cerrar.'}</>;

  return (
    <div className="area-consulta">
      <div ref={div} className="mapa-lienzo" />
      {comuna ? (
        <div className="comuna-query-panel comuna-flotante">
          <div className="comuna-query-title">Consultar por comuna (RM)</div>
          <div className="comuna-query-row"><SelectorComuna valor={nombre} onChange={setNombre} /></div>
          <div className="comuna-query-row">
            <button type="button" className="area-btn primary" disabled={!nombre} onClick={() => onConsultar(async () => { const p = await contornoComuna(nombre); setPol(p); return p; })}>Consultar</button>
            <button type="button" className="area-btn cancel" onClick={onVolver}>Cerrar</button>
          </div>
        </div>
      ) : (
        <div className="area-draw-bar">
          <span className="area-draw-status">{titulo && <strong>{titulo} · </strong>}{estado}</span>
          <div className="area-draw-divider" />
          <button type="button" className="area-btn primary" disabled={vertices != null} onClick={dibujar}>{pol ? 'Redibujar' : 'Dibujar zona'}</button>
          <button type="button" className="area-btn" disabled={!pol && vertices == null} onClick={borrar}>Borrar</button>
          <button type="button" className="area-btn" disabled={!(vertices >= 3)} onClick={() => dibujo.current.cerrar()}>Cerrar polígono</button>
          <button type="button" className="area-btn primary" disabled={!pol} onClick={() => onConsultar(async () => pol)}>Consultar Inciti</button>
          <button type="button" className="area-btn cancel" onClick={onVolver}>Cancelar</button>
        </div>
      )}
    </div>
  );
}

const clave = e => String(e.id || e.name);
const comunaDe = e => e.location?.commune || e.location?.comuna || '';
const duenoDe = e => e.developer || e.owner || '';
const unicos = (xs, f) => [...new Set(xs.map(f))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));

function VistaPrevia({ entidades, rq, onVolver, onCargar }) {
  const [sel, setSel] = useState(() => new Set(rq?.rememberedSelection ?? entidades.map(clave)));
  const [f, setF] = useState({ nombre: '', comuna: '', dueno: '' });
  const visibles = useMemo(() => entidades.filter(e => (e.name ?? '').toLowerCase().includes(f.nombre.trim().toLowerCase())
    && (!f.comuna || comunaDe(e) === f.comuna) && (!f.dueno || duenoDe(e) === f.dueno)), [entidades, f]);
  const elegidas = entidades.filter(e => sel.has(clave(e)));
  const marcar = (es, si) => setSel(s => { const n = new Set(s); for (const e of es) n[si ? 'add' : 'delete'](clave(e)); return n; });
  const lista = (k, todas, opciones) => <select aria-label={todas} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })}><option value="">{todas}</option>{opciones.map(o => <option key={o}>{o}</option>)}</select>;
  return (
    <div className="previa">
      <div className="rq-header">
        <div><h2>Inciti encontró {plural(entidades.length, 'proyecto')}</h2><p className="hint">Elige cuáles cargar en el visor. {rq?.rememberedSelection && 'Se marcaron los de la última vez.'}</p></div>
        <div className="rq-header-actions">
          <button type="button" className="area-btn cancel" onClick={onVolver}>Volver</button>
          <button type="button" className="area-btn primary" disabled={!elegidas.length} onClick={() => onCargar(elegidas)}>Cargar {elegidas.length}</button>
        </div>
      </div>
      <div className="previa-filtros">
        <input type="text" placeholder="Filtrar por nombre…" aria-label="Filtrar por nombre" value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} />
        {lista('comuna', 'Todas las comunas', unicos(entidades, comunaDe))}
        {lista('dueno', 'Todas las inmobiliarias', unicos(entidades, duenoDe))}
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr>
            <th><input type="checkbox" aria-label="Marcar todos los visibles" checked={visibles.length > 0 && visibles.every(e => sel.has(clave(e)))} onChange={e => marcar(visibles, e.target.checked)} /></th>
            <th>Edificio</th><th>Comuna</th><th>Inmobiliaria</th>
          </tr></thead>
          <tbody>{visibles.map(e => (
            <tr key={clave(e)} className="clicable" onClick={() => marcar([e], !sel.has(clave(e)))}>
              <td><input type="checkbox" aria-label={e.name} checked={sel.has(clave(e))} onClick={ev => ev.stopPropagation()} onChange={ev => marcar([e], ev.target.checked)} /></td>
              <td><strong>{e.name || '—'}</strong></td><td>{comunaDe(e) || '—'}</td><td>{duenoDe(e) || '—'}</td>
            </tr>))}</tbody>
        </table>
      </div>
    </div>
  );
}

function Recurrentes({ RQ, onEjecutar, onRedibujar, onVolver, onError }) {
  const [todas, setTodas] = useState(RQ.getQueries()), [dueno, setDueno] = useState(null), [form, setForm] = useState(null);
  useEffect(() => RQ.onChange(q => setTodas([...q])), [RQ]);
  const nombreDueno = q => q.ownerName || q.ownerEmail || 'otro usuario';
  const otros = new Map(todas.filter(q => !RQ.isOwner(q)).map(q => [q.ownerUid, nombreDueno(q)]));
  const lista = todas.filter(q => !dueno || (dueno === 'mias' ? RQ.isOwner(q) : q.ownerUid === dueno));

  const guardar = async e => {
    e.preventDefault();
    const { id, type } = form, label = form.label.trim(), comuna = type === 'comuna' ? form.comuna : null;
    setForm({ ...form, guardando: true });
    try {
      if (id) await RQ.updateQuery(id, { label, type, comuna, ...(type === 'comuna' && { polygon: null }) });
      else {
        const nueva = await RQ.addQuery({ label, type, comuna });
        if (type === 'polygon') return onRedibujar(nueva);
      }
      setForm(null);
    } catch (err) { onError(err.message); setForm({ ...form, guardando: false }); }
  };
  const eliminar = q => confirm(`¿Eliminar la consulta recurrente "${q.label}"?`) && RQ.deleteQuery(q.id).catch(err => onError(err.message));

  return (
    <div className="recurrentes">
      <div className="rq-header">
        <h2>Consultas Recurrentes</h2>
        <div className="rq-header-actions"><button type="button" className="area-btn cancel" onClick={onVolver}>Volver</button></div>
      </div>
      {otros.size > 0 && <div className="rq-user-filter">
        {[[null, 'Todos'], ['mias', 'Mías'], ...otros].map(([k, t]) => <button key={k} type="button" className={`rq-user-filter-btn${dueno === k ? ' active' : ''}`} onClick={() => setDueno(k)}>{t}</button>)}
      </div>}
      <div className="rq-grid">
        {lista.map(q => {
          const mia = RQ.isOwner(q), sinArea = q.type === 'polygon' && !(q.polygon?.length >= 3);
          return (
            <div key={q.id} className="rq-card">
              <span className="rq-card-type">{q.type === 'comuna' ? 'Comuna' : 'Área propia'}</span>
              <h3>{q.label}</h3>
              <p className="rq-card-meta">
                {q.lastRunAt ? `Última consulta: ${new Date(q.lastRunAt).toLocaleDateString('es-CL')}` : 'Nunca consultada'}
                {q.rememberedSelection?.length > 0 && ` · ${q.rememberedSelection.length} recordados`}{!mia && ` · de ${nombreDueno(q)}`}
              </p>
              <div className="rq-card-actions">
                {!(sinArea && !mia) && <button type="button" className="area-btn primary" onClick={() => onEjecutar(q)}>{sinArea ? 'Dibujar área' : 'Consultar'}</button>}
                {mia && q.type === 'polygon' && !sinArea && <button type="button" className="area-btn" onClick={() => onRedibujar(q)}>Redibujar área</button>}
                {mia && <button type="button" className="area-btn" onClick={() => setForm({ id: q.id, label: q.label, type: q.type, comuna: q.comuna ?? '' })}>Editar</button>}
                {mia && <button type="button" className="area-btn cancel" onClick={() => eliminar(q)}>Eliminar</button>}
              </div>
            </div>
          );
        })}
        <button type="button" className="rq-card-add" onClick={() => setForm({ label: '', type: 'comuna', comuna: '' })}>+ Nueva consulta</button>
      </div>
      {form && <div className="velo" onKeyDown={e => e.key === 'Escape' && setForm(null)}>
        <form className="comuna-query-panel formulario" onSubmit={guardar} role="dialog" aria-modal="true">
          <div className="comuna-query-title">{form.id ? 'Editar' : 'Nueva'} consulta recurrente</div>
          <label className="mp-field"><span className="mp-label">Nombre</span>
            <input className="mp-input" autoFocus required pattern=".*\S.*" placeholder="Ej: Las Condes, o Torre X + comparables" value={form.label} onChange={e => setForm({ ...form, label: e.target.value })} /></label>
          <div className="opciones-tipo">{[['comuna', 'Comuna'], ['polygon', 'Área dibujada']].map(([v, t]) => <label key={v}><input type="radio" name="tipo" checked={form.type === v} onChange={() => setForm({ ...form, type: v })} /> {t}</label>)}</div>
          {form.type === 'comuna' ? <div className="comuna-query-row"><SelectorComuna valor={form.comuna} onChange={comuna => setForm({ ...form, comuna })} /></div>
            : <p className="hint">{form.id ? 'El área se cambia con "Redibujar área".' : 'Al guardar te pediremos dibujar el área en el mapa.'}</p>}
          <div className="comuna-query-row fin">
            <button type="button" className="area-btn cancel" onClick={() => setForm(null)}>Cancelar</button>
            <button className="area-btn primary" disabled={form.guardando || (form.type === 'comuna' && !form.comuna)}>Guardar</button>
          </div>
        </form>
      </div>}
    </div>
  );
}
