import { useEffect, useMemo, useRef, useState } from 'react';
import { avisar, pedir } from '../../../shared/aviso.js';
import { initMyProjects } from '../../../shared/myProjects.js';
import { initMyProjectsModal } from '../../../shared/myProjectsModal.js';
import { initSavedFilters } from '../../../shared/savedFilters.js';
import { initSavedFiltersModal } from '../../../shared/savedFiltersModal.js';
import { cargar, limites, limitesPorTipo, opcionesMulti, serializar } from '../lib/filtros.js';
import { geocodificar } from '../lib/geo.js';
import { descargar, guardarLocal, leerLocal, monthKeyToQuarter, norm, plural, quarterSortKey } from '../lib/util.js';
import { abrirVentana } from '../lib/teclado.js';
import { Icono } from './Icono.jsx';
import { Check, Panel } from './ui.jsx';

// Mismas colecciones de Firestore y ventanas que usan los visores antiguos.
const MyProjects = initMyProjects(), ModalProyectos = initMyProjectsModal();
const SavedFilters = initSavedFilters(), ModalFiltros = initSavedFiltersModal();

// ── Mi Proyecto ──
// Mismas claves de localStorage que los visores antiguos: el proyecto elegido se
// conserva al pasar de uno a otro. Venta y Renta comparten las de acá; los demás traen las suyas.
const COMUN = {
  id: 'visor_mp_selected_id_v1', local: 'visor_mp_toggles_v1', incluir: ['inComp', 'inMapa', 'inDistrib', 'inSvp', 'inProy'],
  nombreTipo: t => t.dormitorios === 'Estudio' ? 'S' : t.dormitorios ? `${t.dormitorios}D` : '',
};
const INCLUIR = { inComp: 'Resumen', inMapa: 'Mapa', inDistrib: 'Distribución', inSvp: 'Dispersión', inCruz: 'Cruz', inProy: 'Proyectos' };

/** visor.miProyecto.campos (el primero es la superficie) → proyecto escrito a mano en este navegador; si no, uno compartido de Firestore. */
export function useMiProyecto(visor) {
  const cfg = visor.miProyecto ?? COMUN, aMano = !!cfg.campos;
  const [id, setId] = useState(() => { try { return (cfg.id && localStorage.getItem(cfg.id)) || null; } catch { return null; } });
  const [compartido, setProyecto] = useState(null);
  const [local, setLocal] = useState(() => leerLocal(cfg.local, {})), [geo, setGeo] = useState({ estado: '' });
  const proyecto = useMemo(() => !aMano ? compartido : local.proyecto?.trim() ? { nombre: local.proyecto, direccion: local.direccion } : null,
    [aMano, compartido, local.proyecto, local.direccion]);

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
    vacancia: local.vacancia ?? null,
    tipologias: aMano ? [{ id: 'mp', nombre: proyecto?.nombre, sup: local[cfg.campos[0][0]] ?? null, ufm2: local.ufm2 ?? null, precio: local.precio ?? null }]
      : (proyecto?.tipologias ?? []).map(t => ({
        id: t.id, nombre: cfg.nombreTipo(t), sup: t.sup ?? null, cantidad: t.cantidad ?? null, ufm2: t[visor.ufm2Proyecto] ?? null,
      })),
    ...Object.fromEntries(cfg.incluir.map(k => [k, !!proyecto && !!local[k]])),
  }), [id, proyecto, direccion, geo, local, visor]);

  return {
    mp, cfg, local, proyecto,
    elegir(p) { try { localStorage.setItem(cfg.id, p.id); } catch { /* modo privado */ } setId(p.id); setProyecto(p); },
    quitar() { try { localStorage.removeItem(cfg.id); } catch { /* modo privado */ } setId(null); },
    cambiar(k, v) { const n = { ...local, [k]: v }; setLocal(n); guardarLocal(cfg.local, n); },
  };
}

const GEO = { buscando: ['mp-geo-searching', 'Buscando…'], ok: ['mp-geo-ok', 'Ubicado'], no: ['mp-geo-err', 'Dirección no encontrada'], error: ['mp-geo-err', 'Error de red'] };

const abrirProyectos = opciones => abrirVentana(() => ModalProyectos.open(opciones), '#mypModalOverlay');

export function MiProyecto({ miProyecto: { mp, cfg, local, proyecto, elegir, quitar, cambiar } }) {
  const [clase, texto] = GEO[mp.geo] ?? [];
  const estado = texto && <div className={`mp-geo-status ${clase}`} role="status">{texto}</div>;
  // Se guarda al salir del campo o con Enter: la dirección se busca una sola vez, no en cada letra.
  const campo = (k, label, numero) => <label key={k} className="mp-field"><span className="mp-label sin-mayus">{label}</span>
    <input className="mp-input" type="text" inputMode={numero ? 'decimal' : undefined} key={`${k}${local[k]}`} defaultValue={numero ? es(local[k]) : local[k] ?? ''}
      onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={e => {
        const v = numero ? leerNumero(e.target.value) : e.target.value;
        if (v === undefined) e.target.value = es(local[k]);
        else if (v !== (local[k] ?? (numero ? null : ''))) cambiar(k, v);
      }} /></label>;
  return (
    <Panel titulo="Mi Proyecto" className="mp-panel-top">
      {cfg.campos ? <>{campo('proyecto', 'Nombre')}{campo('direccion', 'Dirección')}{estado}
        <div className="campos-mp">{cfg.campos.map(([k, l]) => campo(k, l, true))}</div></>
        : proyecto ? <div>
          <strong>{mp.nombre}</strong><br /><span className="muted">{mp.direccion || 'Sin dirección'}</span>{estado}
        </div> : <p className="hint">Ningún proyecto seleccionado.</p>}
      {!cfg.campos && <div className="fila-botones">
        <button type="button" className="area-btn primary" onClick={() => abrirProyectos({ onSelect: elegir })}>{proyecto ? 'Cambiar' : 'Elegir proyecto'}</button>
        {proyecto && MyProjects.canEdit(proyecto) && <button type="button" className="area-btn" onClick={() => abrirProyectos({ onSelect: elegir, editProjectId: mp.id })}>Editar</button>}
        {proyecto && <button type="button" className="area-btn cancel" onClick={quitar}>Quitar</button>}
      </div>}
      {proyecto && cfg.vacancia && campo('vacancia', 'Vacancia (%)', true)}
      {proyecto && <div className="mp-includes">
        <span className="mp-label">Incluir en:</span>
        {cfg.incluir.map(k => <Check key={k} className="mp-check-row" valor={!!local[k]} onChange={v => cambiar(k, v)}>{INCLUIR[k]}</Check>)}
      </div>}
    </Panel>
  );
}

// ── Filtros ──
const MAGIC = 'visor-filtros-v1'; // formato de los .json que ya exportan los visores antiguos

export function Filtros({ visor, datos, filas, F, setF, proyectoId, activos, onLimpiar }) {
  const { defs, raw } = datos;
  // Las ventanas compartidas guardan las funciones al abrirse; el ref les da siempre el estado vigente.
  const actual = useRef(); actual.current = { F, defs, raw };
  const leer = () => serializar(actual.current.F);
  const aplicar = data => { const a = actual.current; setF(cargar(a.F, data, a.defs, a.raw)); };

  const conProyecto = fn => e => proyectoId ? fn(e.currentTarget) : avisar(e.currentTarget, 'Selecciona un proyecto en "Mi Proyecto" primero.');
  const guardar = conProyecto(async boton => {
    const nombre = await pedir(boton, 'Nombre del filtro');
    if (nombre) await SavedFilters.addFilter({ projectId: proyectoId, visorId: visor.id, nombre, filters: leer() }).catch(err => avisar(boton, err.message));
  });
  const abrir = conProyecto(() => abrirVentana(() => ModalFiltros.open({ projectId: proyectoId, visorId: visor.id, getState: leer, applyState: aplicar }), '#sfModalOverlay'));
  const exportar = async e => {
    const nombre = (await pedir(e.currentTarget, 'Nombre del archivo', `${visor.id}-filtros-${new Date().toLocaleDateString('sv')}`))?.replace(/[\\/:*?"<>|]/g, '').trim();
    if (nombre) descargar(JSON.stringify({ _magic: MAGIC, visor: visor.id, name: nombre, timestamp: new Date().toISOString(), filters: leer() }, null, 2), `${nombre}.json`, 'application/json');
  };
  const importar = data => {
    if (data?._magic !== MAGIC) throw new Error('No es un archivo de filtros válido.');
    if (!raw.length) throw new Error('Carga los datos antes de aplicar filtros.');
    aplicar(data.filters);
    return `"${data.name ?? 'Filtros'}" cargado`;
  };

  return (
    <Panel titulo="Filtros" onJson={importar} acciones={<>
      <span className="badge">{filas.length.toLocaleString('es-CL')} / {raw.length.toLocaleString('es-CL')}</span>
      {raw.length > 0 && !visor.miProyecto?.campos && <span className="mp-header-actions">
        <button type="button" className="mp-icon-btn" aria-label="Guardar filtros" title="Guardar filtros con nombre (atado a Mi Proyecto)" onClick={guardar}><Icono n="guardar" /></button>
        <button type="button" className="mp-icon-btn" aria-label="Cargar filtros guardados" title="Cargar un filtro guardado" onClick={abrir}><Icono n="carpeta" /></button>
      </span>}
    </>}>
      {!raw.length ? <p className="hint">Carga datos para empezar.</p> : <>
        {activos > 0 && <div className="filtros-activos"><span>{activos === 1 ? '1 filtro activo' : `${activos} filtros activos`}</span><button type="button" onClick={onLimpiar}>Limpiar todo</button></div>}
        <div className="filters">{defs.map(d =>
          <Filtro key={d.key} def={d} {...{ visor, datos, filas, F, setF }} />)}</div>
        {F.excluidos.length > 0 && <div className="aviso-excluidos">{plural(F.excluidos.length, 'proyecto')} fuera por zona <button type="button" onClick={() => setF({ ...F, excluidos: [] })}>Restaurar</button></div>}
        <button type="button" className="filter-io-btn" title="También puedes arrastrar un .json aquí para cargarlo." onClick={exportar}><Icono n="bajar" /> Exportar filtros</button>
      </>}
    </Panel>
  );
}

function Filtro({ def, visor, datos: { raw, cols }, filas, F, setF }) {
  if (def.type === 'multi') return <Multi def={def} raw={raw} sel={F.multi[def.key]} onChange={v => setF({ ...F, multi: { ...F.multi, [def.key]: v } })} />;
  if (def.type === 'desde') return <Desde def={def} raw={raw} valor={F.freshMin} onChange={freshMin => setF({ ...F, freshMin })} />;
  if (def.type === 'rangoTipo' && cols.tipo) return <RangosPorTipo {...{ def, visor, raw, cols, F, setF }} />;
  return <Grupo titulo={def.label} activo={F.ranges[def.key].min != null || F.ranges[def.key].max != null} onLimpiar={() => setF({ ...F, ranges: { ...F.ranges, [def.key]: { min: null, max: null } } })}>
    <Rango label={def.label} valor={F.ranges[def.key]} lim={limites(filas, def.col, def.decimales)} onChange={r => setF({ ...F, ranges: { ...F.ranges, [def.key]: r } })} />
  </Grupo>;
}

/** Trimestre de la última actualización. Es el mismo filtro de la pestaña Actualización. */
function Desde({ def, raw, valor, onChange }) {
  const trimestres = useMemo(() => [...new Set(raw.map(r => monthKeyToQuarter(r[def.col])).filter(Boolean))].sort((a, b) => quarterSortKey(a) - quarterSortKey(b)), [raw, def]);
  if (!trimestres.length) return null;
  return <Grupo titulo={def.label} activo={!!valor} onLimpiar={() => onChange(null)}>
    <select className="filter-search" aria-label={def.label} value={valor ?? ''} onChange={e => onChange(e.target.value || null)}>
      <option value="">Sin filtro</option>{trimestres.map(q => <option key={q}>{q}</option>)}
    </select>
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

const Grupo = ({ titulo, activo, onLimpiar, acciones, children }) => (
  <div className="filter-group">
    <div className="grupo-titulo"><span>{titulo}</span>{acciones ?? (activo && <button type="button" onClick={onLimpiar}>Limpiar</button>)}</div>
    {children}
  </div>
);

/** Sin nada marcado no filtra. Pocas opciones → botones; muchas → lista con buscador. */
function Multi({ def, raw, sel, onChange }) {
  const opciones = useMemo(() => opcionesMulti(def, raw), [def, raw]), [q, setQ] = useState('');
  if (!opciones.length) return null;
  const f = def.fmt ?? String, alternar = o => onChange(sel.includes(o) ? sel.filter(x => x !== o) : [...sel, o]);
  // Con una búsqueda escrita, Todos y Ninguno actúan solo sobre lo encontrado.
  const visibles = opciones.filter(o => norm(f(o)).includes(norm(q))), faltan = visibles.filter(o => !sel.includes(o)), que = q ? 'los encontrados' : 'todos';
  return (
    <Grupo titulo={def.label} acciones={<span className="todos-ninguno">
      <button type="button" aria-label={`${def.label}: seleccionar ${que}`} title={`Seleccionar ${que}`} disabled={!faltan.length} onClick={() => onChange([...sel, ...faltan])}>Todos</button>
      <button type="button" aria-label={`${def.label}: deseleccionar ${que}`} title={`Deseleccionar ${que}`} disabled={faltan.length === visibles.length} onClick={() => onChange(sel.filter(o => !visibles.includes(o)))}>Ninguno</button>
    </span>}>
      {opciones.length <= 8
        ? <div className="chips">{opciones.map(o => <button key={o} type="button" aria-pressed={sel.includes(o)} className={sel.includes(o) ? 'activo' : ''} onClick={() => alternar(o)}>{f(o)}</button>)}</div>
        : <>
          <input type="search" className="filter-search" placeholder={`Buscar entre ${opciones.length}…`} aria-label={`Buscar ${def.label}`} value={q} onChange={e => setQ(e.target.value)} />
          <div className="multi">{visibles.map(o => <label key={o}><input type="checkbox" checked={sel.includes(o)} onChange={() => alternar(o)} /> {f(o)}</label>)}</div>
          <span className="muted">{sel.length ? `${sel.length} de ${opciones.length} seleccionados` : 'Sin selección se muestran todos'}</span>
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
