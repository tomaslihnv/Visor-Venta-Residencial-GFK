import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { paintUserChip } from '../../shared/auth.js';
import { initRecurringQueries } from '../../shared/recurringQueries.js';
import { tiposVisibles } from './lib/comparativa.js';
import { abrirExcel } from './lib/excel.js';
import { aplicarFiltros, filtrosVacios, resolverFiltros, resumenFiltros } from './lib/filtros.js';
import { geocodificar, puntosMapa } from './lib/geo.js';
import { moverFoco, useAtajos, useEscape } from './lib/teclado.js';
import { detectColType, entero, findCol, guardarLocal, leerLocal } from './lib/util.js';
import { Cargando } from './components/Cargando.jsx';
import { Consultas } from './components/Consultas.jsx';
import { Dispersion, Distribucion, Proyectos } from './components/Graficos.jsx';
import { Cruz } from './components/Cruz.jsx';
import { Absorcion, Actualizacion } from './components/Historia.jsx';
import { Historico } from './components/Historico.jsx';
import { Mapa } from './components/Mapa.jsx';
import { Icono } from './components/Icono.jsx';
import { Filtros, MiProyecto, useMiProyecto } from './components/Sidebar.jsx';
import { Datos, Resumen } from './components/Tablas.jsx';
import { Dialogo, VisorId } from './components/ui.jsx';

const TABS = [['mapa', 'Mapa'], ['proyectos', 'Proyectos'], ['dispersion', 'Dispersión'], ['cruz', 'Cruz'], ['distribucion', 'Distribución'], ['resumen', 'Resumen'],
  ['actualizacion', 'Actualización'], ['absorcion', 'Absorción'], ['historico', 'Histórico'], ['datos', 'Datos']];
const OPCIONALES = ['cruz', 'actualizacion', 'absorcion', 'historico']; // solo en los visores que las piden en `pestanas`
const ATAJOS = [
  ['En todas partes', [['Esc', 'Cierra lo último que abriste, de a una cosa a la vez'], ['Tab', 'Recorre los controles; Enter o espacio los activa'], ['?', 'Muestra esta ayuda']]],
  ['Gráficos y tablas', [['1 … 9', 'Va a esa pestaña'], ['← →', 'Pasa a la pestaña vecina, con el foco en las pestañas'], ['/', 'Busca en la tabla de datos'],
    ['Ctrl + Z', 'En el mapa, deshace la última selección por zona']]],
  ['Al dibujar un área', [['P  R  C', 'Polígono, rectángulo o radio'], ['Enter', 'Cierra el polígono; con el área lista, consulta'],
    ['Ctrl + Z', 'Quita el último punto o deshace el último ajuste (también retroceso)'],
    ['Flechas', 'Mueven el punto que tiene el foco'], ['Supr', 'Quita ese punto'], ['Esc', 'Descarta el trazo; otra vez, sale']]],
];
const K_UMBRAL = 'visor_vel_umbral_pct_v1';

const SIN_DATOS = { raw: [], columns: [], cols: {}, defs: [], entidades: [] };

// Viven mientras la pestaña esté abierta: al volver a un visor, sus datos y filtros siguen como estaban.
const sesion = {}; // por visor
const recurrentes = {}; // por mercado: cada una deja una suscripción a Firestore abierta
const ubicadas = {}; // dirección → coordenadas (null si no existe)

/** Proyectos con ubicación de los visores ya cargados en esta pestaña: Barrio los usa como punto de partida. */
export const proyectosCargados = () => Object.values(sesion).flatMap(({ datos, mercado }) =>
  datos?.raw?.length ? puntosMapa(datos.raw, datos.cols, ubicadas).map(({ nombre, lat, lng }) => ({ nombre, lat, lng, mercado })) : []);

/** Prepara una carga: tipos de columna, rol de cada columna y filtros disponibles. */
function preparar(visor, filas, fuente, entidades, umbral) {
  visor.recalcular(filas, { fuente, umbral }); // antes de detectar tipos: llena Vel. Venta
  const columns = [...new Set(filas.flatMap(Object.keys))].map(name => ({ name, type: detectColType(filas.map(r => r[name])) }));
  const cols = Object.fromEntries(Object.entries(visor.roles).map(([k, cands]) => [k, findCol(columns, cands)]));
  return { raw: filas, columns, cols, defs: resolverFiltros(visor.filtros, columns), fuente, entidades };
}

/** Coordenadas por dirección, solo para archivos que no las traen. Nominatim pide máximo 1 consulta por segundo. */
function useCoordenadas({ raw, cols }) {
  const [geo, setGeo] = useState({ coords: {} });
  useEffect(() => {
    if (!raw.length || !cols.direccion || raw.some(r => r.__lat != null)) { setGeo({ coords: {} }); return; }
    const dirs = [...new Set(raw.map(r => String(r[cols.direccion] ?? '').trim()).filter(d => d.length > 3))];
    let vigente = true;
    (async () => {
      const coords = Object.fromEntries(dirs.filter(d => d in ubicadas).map(d => [d, ubicadas[d]]));
      for (const d of dirs.filter(d => !(d in ubicadas))) {
        setGeo({ coords: { ...coords }, hechas: Object.keys(coords).length, total: dirs.length });
        try { coords[d] = ubicadas[d] = await geocodificar(d); } catch { coords[d] = null; } // si falló la red no se recuerda
        await new Promise(r => setTimeout(r, 1100));
        if (!vigente) return;
      }
      setGeo({ coords, hechas: dirs.length, total: dirs.length });
    })();
    return () => { vigente = false; };
  }, [raw, cols]);
  return geo;
}

export function App({ visor, menu }) {
  const previo = sesion[visor.id] ?? {};
  const [fuente, setFuente] = useState(previo.fuente ?? visor.fuentes[0][0]), [nombre, setNombre] = useState(previo.nombre ?? '');
  const [datos, setDatos] = useState(previo.datos ?? SIN_DATOS), [F, setFiltros] = useState(() => previo.F ?? filtrosVacios([]));
  const [historial, setHistorial] = useState(previo.historial ?? []); // filtros antes de cada selección por zona
  const [search, setSearch] = useState(previo.search ?? ''), [umbral, setUmbral] = useState(() => leerLocal(K_UMBRAL, 85));
  const [tab, setTab] = useState(previo.tab ?? 'mapa'), [consulta, setConsulta] = useState(null), [encima, setEncima] = useState(false);
  const [error, setError] = useState(null), [intento, setIntento] = useState(0); // cada clic en la barra parte una consulta limpia
  const [ayuda, setAyuda] = useState(false), [leyendo, setLeyendo] = useState(null); // nombre del Excel que se está leyendo
  const miProyecto = useMiProyecto(visor), { mp } = miProyecto;
  const RQ = useMemo(() => visor.api ? recurrentes[visor.mercado] ??= initRecurringQueries(visor.mercado) : null, [visor]);
  useEffect(() => { sesion[visor.id] = { fuente, nombre, datos, F, historial, search, tab, mercado: visor.titulo.replace('Visor ', '') }; });
  useEffect(paintUserChip, []);
  const geo = useCoordenadas(datos);
  const buscar = useDeferredValue(search);

  const { raw, columns, cols, defs, entidades } = datos;
  const filas = useMemo(() => visor.recalcular(
    aplicarFiltros(raw, defs, F, { search: buscar, tipoCol: cols.tipo, tipoDe: visor.tipoDe, proyCol: cols.proy }),
    { fuente: datos.fuente, umbral }), [visor, datos, raw, defs, cols, F, buscar, umbral]);

  // Todo lo que necesitan las pestañas, calculado una sola vez por cambio.
  const ctx = useMemo(() => {
    const puntos = puntosMapa(filas, cols, geo.coords);
    return {
      visor, raw, filas, columns, cols, entidades, mp, puntos, area: datos.area,
      mpTipos: tiposVisibles(mp, F, filas, cols, visor),
      orden: new Map(puntos.map((p, i) => [p.nombre, i + 1])),
      resumen: resumenFiltros(F, defs),
    };
  }, [visor, raw, filas, columns, cols, entidades, defs, mp, F, geo.coords]);

  function recibir(filasNuevas, { fuente, entidades = [], nombre, area = null }) {
    if (!filasNuevas.length) throw new Error('El archivo no tiene filas con datos utilizables (revisa la fuente elegida).');
    const d = { ...preparar(visor, filasNuevas, fuente, entidades, umbral), area }; // area: la zona consultada a Inciti
    setDatos(d); setFiltros(filtrosVacios(d.defs)); setHistorial([]); setSearch(''); setNombre(nombre); setConsulta(null); setError(null);
  }
  async function cargarArchivo(file) {
    if (!file || leyendo) return;
    setLeyendo(file.name); setError(null);
    try {
      // Leer el Excel bloquea la página: esta pausa deja que el aviso alcance a dibujarse.
      await new Promise(r => setTimeout(r, 50));
      const { filas, fuente: f } = await visor.leerExcel(await abrirExcel(file), fuente);
      recibir(filas, { fuente: f, nombre: file.name });
    } catch (err) { console.error(err); setError(`No se pudo cargar "${file.name}": ${err.message}`); }
    finally { setLeyendo(null); }
  }

  const setF = f => { setFiltros(f); setHistorial([]); };
  function seleccionarZona(nombres, mantener) {
    setHistorial([...historial, F]);
    const dentro = new Set(nombres), visibles = ctx.puntos.map(p => p.nombre);
    const quedan = visibles.filter(n => dentro.has(n) === mantener);
    // Donde existe el filtro "Edificio" se usa ese, que los visores antiguos también entienden al cargar un filtro guardado.
    setFiltros(F.multi.edificio
      ? { ...F, multi: { ...F.multi, edificio: quedan } }
      : { ...F, excluidos: [...new Set([...F.excluidos, ...visibles.filter(n => dentro.has(n) !== mantener)])] });
  }
  const deshacer = () => { setFiltros(historial[historial.length - 1]); setHistorial(historial.slice(0, -1)); };
  const soltar = {
    onDragOver: e => { e.preventDefault(); setEncima(true); }, onDragLeave: () => setEncima(false),
    onDrop: e => { e.preventDefault(); setEncima(false); cargarArchivo(e.dataTransfer.files[0]); },
  };

  const estadoGeo = geo.total ? geo.hechas < geo.total ? { tipo: 'running', texto: `Ubicando direcciones: ${geo.hechas} / ${geo.total}…` }
    : { tipo: 'done', texto: `${Object.values(geo.coords).filter(Boolean).length} de ${geo.total} direcciones ubicadas en el mapa.` } : null;
  const tabs = TABS.filter(([id]) => !OPCIONALES.includes(id) || visor.pestanas?.includes(id));
  useEscape(() => setError(null), !!error);
  useAtajos({ '?': () => setAyuda(true) });
  useAtajos({
    ...Object.fromEntries(tabs.map(([id], i) => [i + 1, () => setTab(id)])),
    '/': () => { setTab('datos'); requestAnimationFrame(() => document.getElementById('buscar-tabla')?.focus()); },
  }, raw.length > 0 && !consulta);
  const noApi = 'Próximamente — Inciti aún no dispone de arriendos individuales en su endpoint.';
  const botonConsulta = (id, icono, texto) => <button type="button" className={`ghost-btn${consulta === id ? ' activo' : ''}`} disabled={!visor.api} title={visor.api ? undefined : noApi} onClick={() => { setConsulta(id); setIntento(intento + 1); }}><Icono n={icono} /> {texto}</button>;

  return (
    <VisorId value={visor.id}>
      <header className="topbar">
        {menu}
        <div className="topbar-actions">
          {visor.fuentes.length > 1 && <div className="source-pills" role="radiogroup" aria-label="Fuente del Excel">
            {visor.fuentes.map(([id, t]) => <label key={id} className="source-pill"><input type="radio" name="source" checked={fuente === id} onChange={() => setFuente(id)} className="oculto-visual" /><span>{t}</span></label>)}
          </div>}
          <label className="file-btn" aria-busy={!!leyendo}><input type="file" disabled={!!leyendo} accept=".xlsx,.xls" className="oculto-visual" onChange={e => { cargarArchivo(e.target.files[0]); e.target.value = ''; }} /><span><Icono n="subir" /> {leyendo ? 'Cargando…' : 'Cargar Excel'}</span></label>
          <span className="file-name" title={nombre}>{nombre}</span>
          <div className="consultar" role="group" aria-label="Consultar Inciti"><span>Consultar Inciti</span>
            {botonConsulta('area', 'poligono', 'Dibujar Área')}
            {botonConsulta('comuna', 'comuna', 'Por Comuna')}
            {visor.api && botonConsulta('recurrentes', 'repetir', 'Recurrentes')}
          </div>
          <button type="button" className="ghost-btn" aria-label="Atajos de teclado" title="Atajos de teclado (?)" onClick={() => setAyuda(true)}><Icono n="teclado" /></button>
        </div>
      </header>

      <main className="layout">
        <aside className="sidebar">
          <MiProyecto miProyecto={miProyecto} />
          <Filtros visor={visor} datos={datos} filas={filas} F={F} setF={setF} proyectoId={miProyecto.proyecto && mp.id}
            activos={ctx.resumen.length + !!search.trim()} onLimpiar={() => { setF(filtrosVacios(defs)); setSearch(''); }} />
        </aside>
        <section id="contenido" tabIndex={-1} className={`content${consulta ? ' sin-margen' : ''}`}>
          {error && <div className="consulta-error" role="alert">{error}<button type="button" aria-label="Cerrar" onClick={() => setError(null)}><Icono n="cerrar" /></button></div>}
          {consulta && <Consultas key={intento} visor={visor} mp={mp} pantalla={consulta} setPantalla={setConsulta} RQ={RQ} onCerrar={() => setConsulta(null)}
            onDatos={(f, sel, area) => recibir(f, { fuente: 'inciti', entidades: sel, area, nombre: `Inciti · ${sel.length} proyectos (${f.length} registros)` })} />}
          {!consulta && !raw.length && <div className={`dropzone${encima ? ' dragover' : ''}`} {...soltar}><div className="dropzone-inner">
            <h2>Arrastra tu Excel aquí</h2>
            <p>o usa <strong>Cargar Excel</strong>{visor.api && ', o consulta directo a Inciti desde la barra de arriba'}. {visor.fuentes.length > 1 ? 'Elige antes la fuente: ' : 'Fuente: '}{visor.fuentes.map(([id, t, d], i) => <span key={id}>{i > 0 && ' o '}<strong>{t}</strong> ({d})</span>)}.</p>
          </div></div>}
          {raw.length > 0 && <div className="dashboard" hidden={!!consulta} {...soltar}>
            <div className="kpis">
              {[{ label: 'Registros', value: entero(filas.length), sub: `de ${entero(raw.length)}` },
                ...visor.kpis(filas, { cols, tiene: c => columns.some(x => x.name === c) }).filter(Boolean)]
                .map(k => <div key={k.label} className="kpi-card"><div className="label">{k.label.split('m²').flatMap((s, i) => i ? [<span key={i} className="keep-case">m²</span>, s] : [s])}</div><div className="value">{k.value}</div>{k.sub && <div className="sub">{k.sub}</div>}</div>)}
            </div>
            <div className="tabs" role="tablist" aria-label="Vistas" onKeyDown={moverFoco}>{tabs.map(([id, t]) => <button key={id} type="button" role="tab" aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} className={`tab${tab === id ? ' active' : ''}`} onClick={() => setTab(id)}>{t}</button>)}</div>
            {/* El mapa no se desmonta: conserva posición, zoom y zona marcada. */}
            <div className={`tab-panel${tab === 'mapa' ? ' active' : ''}`} role="tabpanel">
              <Mapa ctx={ctx} activo={tab === 'mapa' && !consulta} estadoGeo={estadoGeo} onZona={seleccionarZona} onDeshacer={historial.length ? deshacer : null} />
            </div>
            {tab !== 'mapa' && <div className="tab-panel active" role="tabpanel">
              {tab === 'proyectos' && <Proyectos ctx={ctx} />}
              {tab === 'dispersion' && <Dispersion ctx={ctx} />}
              {tab === 'cruz' && <Cruz ctx={ctx} />}
              {tab === 'distribucion' && <Distribucion ctx={ctx} />}
              {tab === 'resumen' && <Resumen ctx={ctx} F={F} umbral={umbral} setUmbral={v => { setUmbral(v); guardarLocal(K_UMBRAL, v); }} />}
              {tab === 'actualizacion' && <Actualizacion ctx={ctx} F={F} setF={setF} />}
              {tab === 'absorcion' && <Absorcion ctx={ctx} />}
              {tab === 'historico' && <Historico ctx={ctx} />}
              {tab === 'datos' && <Datos ctx={ctx} search={search} setSearch={setSearch} />}
            </div>}
          </div>}
        </section>
      </main>
      {leyendo && <Cargando texto={`Leyendo ${leyendo}…`} className="leyendo" />}
      {ayuda && <Dialogo titulo="Atajos de teclado" onCerrar={() => setAyuda(false)}>
        {ATAJOS.map(([t, filas]) => <section key={t}><h3>{t}</h3><dl className="atajos">{filas.map(([k, d]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{d}</dd></div>)}</dl></section>)}
      </Dialogo>}
    </VisorId>
  );
}
