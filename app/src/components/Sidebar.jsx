import { useEffect, useMemo, useRef, useState } from 'react';
import { initMyProjects } from '../../../shared/myProjects.js';
import { initMyProjectsModal } from '../../../shared/myProjectsModal.js';
import { initSavedFilters } from '../../../shared/savedFilters.js';
import { initSavedFiltersModal } from '../../../shared/savedFiltersModal.js';
import { cargar, limites, limitesPorTipo, opcionesMulti, serializar } from '../lib/filtros.js';
import { geocodificar } from '../lib/geo.js';
import { descargar, guardarLocal, leerLocal, norm, plural } from '../lib/util.js';
import { Check, Panel } from './ui.jsx';

// Mismas colecciones de Firestore y ventanas que usan los visores antiguos.
const MyProjects = initMyProjects(), ModalProyectos = initMyProjectsModal();
const SavedFilters = initSavedFilters(), ModalFiltros = initSavedFiltersModal();

// ── Mi Proyecto ──
// Mismas claves que el visor de Venta antiguo: el proyecto elegido se conserva
// al pasar de uno a otro, y también entre Venta y Renta.
const K_ID = 'visor_mp_selected_id_v1', K_INCLUIR = 'visor_mp_toggles_v1';
const leerId = () => { try { return localStorage.getItem(K_ID); } catch { return null; } };
const INCLUIR = [['inComp', 'Resumen'], ['inMapa', 'Mapa'], ['inDistrib', 'Distribución'], ['inSvp', 'Dispersión'], ['inProy', 'Proyectos']];

export function useMiProyecto(visor) {
  const [id, setId] = useState(leerId), [proyecto, setProyecto] = useState(null);
  const [incluir, setIncluir] = useState(() => leerLocal(K_INCLUIR, {})), [geo, setGeo] = useState({ estado: '' });

  // Suscrito a Firestore: si el proyecto se edita, los gráficos se actualizan solos.
  useEffect(() => {
    if (!id) { setProyecto(null); return; }
    const leer = () => { const p = MyProjects.getProject(id); if (p) setProyecto(p); };
    leer();
    return MyProjects.onChange(leer);
  }, [id]);

  const direccion = proyecto?.direccion?.trim() ?? '';
  useEffect(() => {
    if (direccion.length < 5) { setGeo({ estado: '' }); return; }
    let vigente = true;
    setGeo({ estado: 'buscando' });
    geocodificar(direccion).then(coords => ({ coords, estado: coords ? 'ok' : 'no' }), () => ({ estado: 'error' })).then(g => vigente && setGeo(g));
    return () => { vigente = false; };
  }, [direccion]);

  const mp = useMemo(() => ({
    id, nombre: proyecto?.nombre ?? '', direccion, coords: geo.coords, geo: geo.estado,
    tipologias: (proyecto?.tipologias ?? []).map(t => ({
      id: t.id, nombre: t.dormitorios === 'Estudio' ? 'S' : t.dormitorios ? `${t.dormitorios}D` : '',
      sup: t.sup ?? null, cantidad: t.cantidad ?? null, ufm2: t[visor.ufm2Proyecto] ?? null,
    })),
    ...Object.fromEntries(INCLUIR.map(([k]) => [k, !!proyecto && !!incluir[k]])),
  }), [id, proyecto, direccion, geo, incluir, visor]);

  return {
    mp, incluir, proyecto,
    elegir(p) { try { localStorage.setItem(K_ID, p.id); } catch { /* modo privado */ } setId(p.id); setProyecto(p); },
    quitar() { try { localStorage.removeItem(K_ID); } catch { /* modo privado */ } setId(null); },
    alternar(k, v) { const n = { ...incluir, [k]: v }; setIncluir(n); guardarLocal(K_INCLUIR, n); },
  };
}

const GEO = { buscando: ['mp-geo-searching', 'Buscando…'], ok: ['mp-geo-ok', '✓ Ubicado'], no: ['mp-geo-err', '✗ Dirección no encontrada'], error: ['mp-geo-err', '✗ Error de red'] };

export function MiProyecto({ miProyecto: { mp, incluir, proyecto, elegir, quitar, alternar } }) {
  const [clase, texto] = GEO[mp.geo] ?? [];
  return (
    <Panel titulo="Mi Proyecto" className="mp-panel-top">
      {proyecto ? <div>
        <strong>{mp.nombre}</strong><br /><span className="muted">{mp.direccion || 'Sin dirección'}</span>
        {texto && <div className={`mp-geo-status ${clase}`}>{texto}</div>}
      </div> : <p className="hint">Ningún proyecto seleccionado.</p>}
      <div className="fila-botones">
        <button type="button" className="area-btn primary" onClick={() => ModalProyectos.open({ onSelect: elegir })}>{proyecto ? 'Cambiar' : 'Elegir proyecto'}</button>
        {proyecto && MyProjects.canEdit(proyecto) && <button type="button" className="area-btn" onClick={() => ModalProyectos.open({ onSelect: elegir, editProjectId: mp.id })}>Editar</button>}
        {proyecto && <button type="button" className="area-btn cancel" onClick={quitar}>Quitar</button>}
      </div>
      {proyecto && <div className="mp-includes">
        <span className="mp-label">Incluir en:</span>
        {INCLUIR.map(([k, t]) => <Check key={k} className="mp-check-row" valor={!!incluir[k]} onChange={v => alternar(k, v)}>{t}</Check>)}
      </div>}
    </Panel>
  );
}

// ── Filtros ──
const MAGIC = 'visor-filtros-v1'; // formato de los .json que ya exportan los visores antiguos

export function Filtros({ visor, datos, filas, F, setF, proyectoId }) {
  const { defs, raw } = datos;
  // Las ventanas compartidas guardan las funciones al abrirse; el ref les da siempre el estado vigente.
  const actual = useRef(); actual.current = { F, defs, raw };
  const leer = () => serializar(actual.current.F);
  const aplicar = data => { const a = actual.current; setF(cargar(a.F, data, a.defs, a.raw)); };

  const conProyecto = fn => () => proyectoId ? fn() : alert('Selecciona un proyecto en "Mi Proyecto" primero.');
  const guardar = conProyecto(async () => {
    const nombre = prompt('Nombre del filtro:')?.trim();
    if (nombre) await SavedFilters.addFilter({ projectId: proyectoId, visorId: visor.id, nombre, filters: leer() }).catch(err => alert(err.message));
  });
  const abrir = conProyecto(() => ModalFiltros.open({ projectId: proyectoId, visorId: visor.id, getState: leer, applyState: aplicar }));
  const exportar = () => {
    const nombre = prompt('Nombre del archivo:', `${visor.id}-filtros-${new Date().toLocaleDateString('sv')}`)?.replace(/[\\/:*?"<>|]/g, '').trim();
    if (nombre) descargar(JSON.stringify({ _magic: MAGIC, visor: visor.id, name: nombre, timestamp: new Date().toISOString(), filters: leer() }, null, 2), `${nombre}.json`, 'application/json');
  };
  const importar = data => {
    if (data?._magic !== MAGIC) throw new Error('No es un archivo de filtros válido.');
    if (!raw.length) throw new Error('Carga los datos antes de aplicar filtros.');
    aplicar(data.filters);
    return `✓ "${data.name ?? 'Filtros'}" cargado`;
  };

  return (
    <Panel titulo="Filtros" onJson={importar} acciones={<>
      <span className="badge">{filas.length.toLocaleString('es-CL')} / {raw.length.toLocaleString('es-CL')}</span>
      {raw.length > 0 && <span className="mp-header-actions">
        <button type="button" className="mp-icon-btn" title="Guardar filtros con nombre (atado a Mi Proyecto)" onClick={guardar}>💾</button>
        <button type="button" className="mp-icon-btn" title="Cargar un filtro guardado" onClick={abrir}>📂</button>
      </span>}
    </>}>
      {!raw.length ? <p className="hint">Carga datos para empezar.</p> : <>
        <div className="filters">{defs.filter(d => d.type !== 'desde').map(d =>
          <Filtro key={d.key} def={d} {...{ visor, datos, filas, F, setF }} />)}</div>
        {F.excluidos.length > 0 && <div className="aviso-excluidos">{plural(F.excluidos.length, 'proyecto')} fuera por zona <button type="button" onClick={() => setF({ ...F, excluidos: [] })}>Restaurar</button></div>}
        <button type="button" className="filter-io-btn" title="También puedes arrastrar un .json aquí para cargarlo." onClick={exportar}>⇩ Exportar filtros</button>
      </>}
    </Panel>
  );
}

function Filtro({ def, visor, datos: { raw, cols }, filas, F, setF }) {
  if (def.type === 'multi') return <Multi def={def} raw={raw} sel={F.multi[def.key]} onChange={v => setF({ ...F, multi: { ...F.multi, [def.key]: v } })} />;
  if (def.type === 'rangoTipo' && cols.tipo) return <RangosPorTipo {...{ def, visor, raw, cols, F, setF }} />;
  return <Grupo titulo={def.label} activo={F.ranges[def.key].min != null || F.ranges[def.key].max != null} onLimpiar={() => setF({ ...F, ranges: { ...F.ranges, [def.key]: { min: null, max: null } } })}>
    <Rango label={def.label} valor={F.ranges[def.key]} lim={limites(filas, def.col, def.decimales)} onChange={r => setF({ ...F, ranges: { ...F.ranges, [def.key]: r } })} />
  </Grupo>;
}

function RangosPorTipo({ def, visor, raw, cols, F, setF }) {
  const lims = useMemo(() => limitesPorTipo(raw, def.col, cols.tipo, visor.tipoDe), [raw, def.col, cols.tipo, visor]);
  const sel = (F.multi.tipologia ?? []).map(t => t === 'S' ? '1D' : visor.tipoDe(t));
  const activo = Object.values(F.supRanges).some(r => r.min != null || r.max != null);
  return <Grupo titulo={def.label} activo={activo} onLimpiar={() => setF({ ...F, supRanges: {} })}>
    {Object.entries(lims).filter(([t]) => !sel.length || sel.includes(t) || (t === 'S' && F.multi.tipologia.includes('S'))).map(([t, lim]) => (
      <div key={t} className="rango-tipo"><span>{t}</span>
        <Rango label={`${def.label} ${t}`} valor={F.supRanges[t]} lim={lim} onChange={r => setF({ ...F, supRanges: { ...F.supRanges, [t]: r } })} /></div>))}
  </Grupo>;
}

const Grupo = ({ titulo, activo, onLimpiar, children }) => (
  <div className="filter-group">
    <div className="grupo-titulo"><span>{titulo}</span>{activo && <button type="button" onClick={onLimpiar}>Limpiar</button>}</div>
    {children}
  </div>
);

/** Sin nada marcado no filtra. Pocas opciones → botones; muchas → lista con buscador. */
function Multi({ def, raw, sel, onChange }) {
  const opciones = useMemo(() => opcionesMulti(def, raw), [def, raw]), [q, setQ] = useState('');
  if (!opciones.length) return null;
  const f = def.fmt ?? String, alternar = o => onChange(sel.includes(o) ? sel.filter(x => x !== o) : [...sel, o]);
  return (
    <Grupo titulo={def.label} activo={sel.length > 0} onLimpiar={() => onChange([])}>
      {opciones.length <= 8
        ? <div className="chips">{opciones.map(o => <button key={o} type="button" aria-pressed={sel.includes(o)} className={sel.includes(o) ? 'activo' : ''} onClick={() => alternar(o)}>{f(o)}</button>)}</div>
        : <>
          <input type="search" className="filter-search" placeholder={`Buscar entre ${opciones.length}…`} aria-label={`Buscar ${def.label}`} value={q} onChange={e => setQ(e.target.value)} />
          <div className="multi">{opciones.filter(o => norm(f(o)).includes(norm(q)))
            .map(o => <label key={o}><input type="checkbox" checked={sel.includes(o)} onChange={() => alternar(o)} /> {f(o)}</label>)}</div>
          {sel.length > 0 && <span className="muted">{plural(sel.length, 'seleccionado')}</span>}
        </>}
    </Grupo>
  );
}

const es = v => v == null ? '' : v.toLocaleString('es-CL', { maximumFractionDigits: 2 });
/** '4.500,5' → 4500.5. Un solo punto seguido de 1 o 2 dígitos es decimal ('0.35'). */
function leerNumero(s) {
  const t = s.trim();
  if (!t) return null;
  const n = Number(/^-?\d*\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, '').replace(',', '.'));
  return isNaN(n) ? undefined : n;
}

/** Los límites reales de los datos se ven como sugerencia gris; vacío = sin límite. */
function Rango({ label, valor, lim, onChange }) {
  const v = valor ?? { min: null, max: null };
  const campo = (k, t) => (
    <input type="text" inputMode="decimal" aria-label={`${label} ${t}`} key={`${k}${v[k]}`} defaultValue={es(v[k])} placeholder={lim ? es(lim[k]) : t}
      onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={e => { const n = leerNumero(e.target.value); if (n === undefined) e.target.value = es(v[k]); else if (n !== v[k]) onChange({ ...v, [k]: n }); }} />
  );
  return <div className="range-row">{campo('min', 'mínimo')}<span>–</span>{campo('max', 'máximo')}</div>;
}
