// Consultas a Inciti: dibujar un área, elegir una comuna o repetir una consulta
// recurrente. Los tres caminos terminan en la misma vista previa.
import { useEffect, useMemo, useRef, useState } from 'react';
import { avisar, confirmar } from '../../../shared/aviso.js';
import { contornoComuna } from '../lib/geo.js';
import { norm, plural } from '../lib/util.js';
import { useEscape } from '../lib/teclado.js';
import { AreaDibujada, PorComuna, SelectorComuna } from './Area.jsx';
import { CargandoConsulta } from './Cargando.jsx';
import { Icono } from './Icono.jsx';
import { Dialogo } from './ui.jsx';

/**
 * pantalla: 'area' | 'comuna' | 'recurrentes'
 * onDatos(filas, entidades) entrega el resultado; onCerrar vuelve a donde estaba.
 */
export function Consultas({ visor, mp, pantalla, setPantalla, RQ, onDatos, onCerrar }) {
  const [paso, setPaso] = useState(null); // { texto } mientras consulta
  const [error, setError] = useState(null);
  const [previa, setPrevia] = useState(null); // { entidades, rq, poligono }
  const [rqDibujo, setRqDibujo] = useState(null); // consulta recurrente a la que se le está dibujando el área
  const turno = useRef(0); // descarta respuestas de consultas que el usuario ya abandonó
  useEffect(() => () => { turno.current++; }, []);
  // El foco entra a la pantalla que se abre y al cerrarla vuelve al botón de la barra.
  const div = useRef(), [origen] = useState(() => document.activeElement);
  useEffect(() => { if (!div.current.contains(document.activeElement)) div.current.focus(); }, [pantalla, previa, paso]);
  useEffect(() => () => { if (document.activeElement === document.body) origen?.focus(); }, [origen]); // al cerrar, el foco vuelve al botón que abrió

  async function consultar(obtenerPoligono, rq = null) {
    const n = ++turno.current, vigente = () => n === turno.current;
    setError(null); setPaso({ texto: 'Preparando consulta…' });
    try {
      const poligono = await obtenerPoligono();
      if (!vigente()) return;
      // El área se guarda antes de consultar, para no perderla si Inciti falla.
      if (rqDibujo) { await RQ.updateQuery(rqDibujo.id, { polygon: poligono }); rq = rqDibujo; setRqDibujo(null); }
      const entidades = await visor.api.queryArea({ polygons: [poligono], onProgress: texto => vigente() && setPaso({ texto }) });
      if (!vigente()) return;
      if (!entidades.length) throw new Error('No hay proyectos dentro del área consultada.');
      setPrevia({ entidades, rq, poligono });
    } catch (err) {
      console.error('[Inciti]', err);
      if (vigente()) setError(err.message);
    } finally {
      if (vigente()) setPaso(null);
    }
  }

  function cargar(sel) {
    const filas = visor.api.flattenEntities(sel);
    if (!filas.length) { setError('Los proyectos seleccionados no tienen datos disponibles.'); return; }
    if (previa.rq && RQ.isOwner(previa.rq))
      RQ.updateQuery(previa.rq.id, { rememberedSelection: sel.map(clave), lastRunAt: new Date().toISOString() })
        .catch(err => console.error('[Consultas recurrentes]', err));
    onDatos(filas, sel, previa.poligono);
  }

  const volver = () => {
    if (rqDibujo) { setRqDibujo(null); setPantalla('recurrentes'); } else onCerrar();
  };
  const cancelar = () => { turno.current++; setPaso(null); };
  useEscape(() => paso ? cancelar() : previa ? setPrevia(null) : volver());
  const ejecutar = rq => {
    if (rq.type === 'comuna') consultar(() => contornoComuna(rq.comuna), rq);
    else if (rq.polygon?.length >= 3) consultar(async () => rq.polygon, rq);
    else redibujar(rq);
  };
  const soloGuardar = pts => RQ.updateQuery(rqDibujo.id, { polygon: pts }).then(volver, err => setError(err.message));
  const redibujar = rq => { setRqDibujo(rq); setPantalla('area'); };

  return (
    <div className="consultas" ref={div} tabIndex={-1}>
      {error && <div className="consulta-error" role="alert">{error}<button type="button" aria-label="Cerrar" onClick={() => setError(null)}><Icono n="cerrar" /></button></div>}
      {paso && <CargandoConsulta texto={paso.texto} onCancelar={cancelar} />}
      {previa ? <VistaPrevia visor={visor} {...previa} onVolver={() => setPrevia(null)} onCargar={cargar} />
        : pantalla === 'recurrentes' ? <Recurrentes RQ={RQ} onEjecutar={ejecutar} onRedibujar={redibujar} onVolver={onCerrar} />
          : pantalla === 'comuna' ? <PorComuna onConsultar={consultar} onVolver={volver} />
            : <AreaDibujada guardada={rqDibujo && { titulo: rqDibujo.label, polygon: rqDibujo.polygon }} mp={mp} onVolver={volver}
              onConsultar={pts => consultar(async () => pts)} onGuardar={rqDibujo ? soloGuardar : null} />}
    </div>
  );
}

const clave = e => String(e.id || e.name);
const comunaDe = e => e.location?.commune || e.location?.comuna || '';
const unicos = (xs, f) => [...new Set(xs.map(f))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));

function VistaPrevia({ visor, entidades, rq, onVolver, onCargar }) {
  const [sel, setSel] = useState(() => new Set(rq?.rememberedSelection ?? entidades.map(clave)));
  const [f, setF] = useState({ nombre: '' }); // { nombre, [índice de columna]: valor }
  const columnas = [['Comuna', 'Todas las comunas', comunaDe], ...visor.api.previa];
  const visibles = useMemo(() => entidades.filter(e => (e.name ?? '').toLowerCase().includes(f.nombre.trim().toLowerCase())
    && columnas.every(([, , de], i) => !f[i] || de(e) === f[i])), [entidades, f]);
  const elegidas = entidades.filter(e => sel.has(clave(e)));
  const marcar = (es, si) => setSel(s => { const n = new Set(s); for (const e of es) n[si ? 'add' : 'delete'](clave(e)); return n; });
  return (
    <div className="previa">
      <div className="rq-header">
        <div><h2>Inciti encontró {plural(entidades.length, 'proyecto')}</h2><p className="hint">Elige cuáles cargar en el visor. {rq?.rememberedSelection && 'Se marcaron los de la última vez.'}</p></div>
        <div className="rq-header-actions">
          <button type="button" className="area-btn cancel" onClick={onVolver}>Volver</button>
          <button type="button" className="area-btn primary" autoFocus disabled={!elegidas.length} onClick={() => onCargar(elegidas)}>Cargar {elegidas.length}</button>
        </div>
      </div>
      <div className="previa-filtros">
        <input type="search" placeholder="Filtrar por nombre…" aria-label="Filtrar por nombre" value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} />
        {columnas.map(([col, todas, de], i) => <select key={col} aria-label={col} value={f[i] ?? ''} onChange={e => setF({ ...f, [i]: e.target.value })}>
          <option value="">{todas}</option>{unicos(entidades, de).map(o => <option key={o}>{o}</option>)}</select>)}
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr>
            <th><input type="checkbox" aria-label="Marcar todos los visibles" checked={visibles.length > 0 && visibles.every(e => sel.has(clave(e)))} onChange={e => marcar(visibles, e.target.checked)} /></th>
            <th>Proyecto</th>{columnas.map(([c]) => <th key={c}>{c}</th>)}
          </tr></thead>
          <tbody>{visibles.map(e => (
            <tr key={clave(e)} className="clicable" onClick={() => marcar([e], !sel.has(clave(e)))}>
              <td><input type="checkbox" aria-label={e.name} checked={sel.has(clave(e))} onClick={ev => ev.stopPropagation()} onChange={ev => marcar([e], ev.target.checked)} /></td>
              <td><strong>{e.name || '—'}</strong></td>{columnas.map(([c, , de]) => <td key={c}>{de(e) || '—'}</td>)}
            </tr>))}</tbody>
        </table>
      </div>
    </div>
  );
}

function Recurrentes({ RQ, onEjecutar, onRedibujar, onVolver }) {
  const [todas, setTodas] = useState(RQ.getQueries()), [dueno, setDueno] = useState(null), [form, setForm] = useState(null), [busca, setBusca] = useState('');
  useEffect(() => RQ.onChange(q => setTodas([...q])), [RQ]);
  const nombreDueno = q => q.ownerName || q.ownerEmail || 'otro usuario';
  const otros = new Map(todas.filter(q => !RQ.isOwner(q)).map(q => [q.ownerUid, nombreDueno(q)]));
  // Busca en el nombre, la comuna y el dueño, sin tildes ni mayúsculas.
  const texto = norm(busca.trim());
  const lista = todas.filter(q => (!dueno || (dueno === 'mias' ? RQ.isOwner(q) : q.ownerUid === dueno))
    && (!texto || norm([q.label, q.comuna, nombreDueno(q)].join(' ')).includes(texto)));

  const guardar = async e => {
    e.preventDefault();
    const boton = e.currentTarget.querySelector('.primary');
    const { id, type } = form, label = form.label.trim(), comuna = type === 'comuna' ? form.comuna : null;
    setForm({ ...form, guardando: true });
    try {
      if (id) await RQ.updateQuery(id, { label, type, comuna, ...(type === 'comuna' && { polygon: null }) });
      else {
        const nueva = await RQ.addQuery({ label, type, comuna });
        if (type === 'polygon') return onRedibujar(nueva);
      }
      setForm(null);
    } catch (err) { avisar(boton, err.message); setForm({ ...form, guardando: false }); }
  };
  const eliminar = async (q, boton) => await confirmar(boton, `¿Eliminar la consulta recurrente "${q.label}"?`, 'Eliminar') && RQ.deleteQuery(q.id).catch(err => avisar(boton, err.message));

  return (
    <div className="recurrentes">
      <div className="rq-header">
        <h2>Consultas Recurrentes</h2>
        <div className="rq-header-actions">
          <input type="search" className="rq-busca" placeholder="Buscar consulta…" aria-label="Buscar consulta" autoFocus value={busca} onChange={e => setBusca(e.target.value)} />
          <button type="button" className="area-btn cancel" onClick={onVolver}>Volver</button>
        </div>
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
                {mia && q.type === 'polygon' && !sinArea && <button type="button" className="area-btn" onClick={() => onRedibujar(q)}>Ajustar área</button>}
                {mia && <button type="button" className="area-btn" onClick={() => setForm({ id: q.id, label: q.label, type: q.type, comuna: q.comuna ?? '' })}>Editar</button>}
                {mia && <button type="button" className="area-btn cancel" onClick={e => eliminar(q, e.currentTarget)}>Eliminar</button>}
              </div>
            </div>
          );
        })}
        {texto && !lista.length && <p className="hint">Ninguna consulta coincide con "{busca.trim()}".</p>}
        <button type="button" className="rq-card-add" onClick={() => setForm({ label: '', type: 'comuna', comuna: '' })}><Icono n="mas" /> Nueva consulta</button>
      </div>
      {form && <Dialogo titulo={`${form.id ? 'Editar' : 'Nueva'} consulta recurrente`} onCerrar={() => setForm(null)}>
        <form className="formulario" onSubmit={guardar}>
          <label className="mp-field"><span className="mp-label">Nombre</span>
            <input className="mp-input" autoFocus required pattern=".*\S.*" placeholder="Ej: Las Condes, o Torre X + comparables" value={form.label} onChange={e => setForm({ ...form, label: e.target.value })} /></label>
          <div className="opciones-tipo">{[['comuna', 'Comuna'], ['polygon', 'Área dibujada']].map(([v, t]) => <label key={v}><input type="radio" name="tipo" checked={form.type === v} onChange={() => setForm({ ...form, type: v })} /> {t}</label>)}</div>
          {form.type === 'comuna' ? <div className="comuna-query-row"><SelectorComuna valor={form.comuna} onChange={comuna => setForm({ ...form, comuna })} /></div>
            : <p className="hint">{form.id ? 'El área se cambia con "Ajustar área".' : 'Al guardar te pediremos dibujar el área en el mapa.'}</p>}
          <div className="comuna-query-row fin">
            <button type="button" className="area-btn cancel" onClick={() => setForm(null)}>Cancelar</button>
            <button className="area-btn primary" disabled={form.guardando || (form.type === 'comuna' && !form.comuna)}>{form.guardando ? 'Guardando…' : 'Guardar'}</button>
          </div>
        </form>
      </Dialogo>}
    </div>
  );
}
