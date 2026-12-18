import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { initRecurringQueries } from '../../shared/recurringQueries.js';
import { tiposVisibles } from './lib/comparativa.js';
import { abrirExcel } from './lib/excel.js';
import { aplicarFiltros, filtrosVacios, resolverFiltros, resumenFiltros } from './lib/filtros.js';
import { geocodificar, puntosMapa } from './lib/geo.js';
import { detectColType, entero, findCol, guardarLocal, leerLocal } from './lib/util.js';
import { Consultas } from './components/Consultas.jsx';
import { Dispersion, Distribucion, Proyectos } from './components/Graficos.jsx';
import { Absorcion, Actualizacion } from './components/Historia.jsx';
import { Mapa } from './components/Mapa.jsx';
import { Filtros, MiProyecto, useMiProyecto } from './components/Sidebar.jsx';
import { Datos, Resumen } from './components/Tablas.jsx';

const NAV = [['venta', 'Venta'], ['renta', 'Renta'], ['../multifamily', 'Multifamily'], ['../oficinas', 'Oficinas'], ['../bodegas', 'Bodegas'],
  ['../parquesindustriales', 'Parques Ind.'], ['../stripcenters', 'Strip Centers'], ['../suelos', 'Suelos'], ['../barrio', 'Barrio']];
const K_UMBRAL = 'visor_vel_umbral_pct_v1';

const SIN_DATOS = { raw: [], columns: [], cols: {}, defs: [], entidades: [] };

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
      const coords = {};
      for (let i = 0; i < dirs.length && vigente; i++) {
        setGeo({ coords: { ...coords }, hechas: i, total: dirs.length });
        coords[dirs[i]] = await geocodificar(dirs[i]).catch(() => null);
        await new Promise(r => setTimeout(r, 1100));
      }
      if (vigente) setGeo({ coords, hechas: dirs.length, total: dirs.length });
    })();
    return () => { vigente = false; };
  }, [raw, cols]);
  return geo;
}

export function App({ visor }) {
  const [fuente, setFuente] = useState(visor.fuentes[0][0]), [nombre, setNombre] = useState('');
  const [datos, setDatos] = useState(SIN_DATOS), [F, setFiltros] = useState(() => filtrosVacios([]));
  const [historial, setHistorial] = useState([]); // filtros antes de cada selección por zona
  const [search, setSearch] = useState(''), [umbral, setUmbral] = useState(() => leerLocal(K_UMBRAL, 85));
  const [tab, setTab] = useState('mapa'), [consulta, setConsulta] = useState(null), [encima, setEncima] = useState(false);
  const [error, setError] = useState(null), [intento, setIntento] = useState(0); // cada clic en la barra parte una consulta limpia
  const miProyecto = useMiProyecto(visor), { mp } = miProyecto;
  const RQ = useMemo(() => visor.api ? initRecurringQueries(visor.mercado) : null, [visor]);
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
      visor, raw, filas, columns, cols, entidades, mp, puntos,
      mpTipos: tiposVisibles(mp, F, filas, cols, visor),
      orden: new Map(puntos.map((p, i) => [p.nombre, i + 1])),
      resumen: resumenFiltros(F, defs),
    };
  }, [visor, raw, filas, columns, cols, entidades, defs, mp, F, geo.coords]);

  function recibir(filasNuevas, { fuente, entidades = [], nombre }) {
    if (!filasNuevas.length) throw new Error('El archivo no tiene filas con datos utilizables (revisa la fuente elegida).');
    const d = preparar(visor, filasNuevas, fuente, entidades, umbral);
    setDatos(d); setFiltros(filtrosVacios(d.defs)); setHistorial([]); setSearch(''); setNombre(nombre); setConsulta(null); setError(null);
  }
  async function cargarArchivo(file) {
    if (!file) return;
    try {
      const { filas, fuente: f } = await visor.leerExcel(await abrirExcel(file), fuente);
      recibir(filas, { fuente: f, nombre: file.name });
    } catch (err) { console.error(err); setError(`No se pudo cargar "${file.name}": ${err.message}`); }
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
  const tabs = [['mapa', 'Mapa'], ['proyectos', 'Proyectos'], ['dispersion', 'Dispersión'], ['distribucion', 'Distribución'], ['resumen', 'Resumen'],
    ...(visor.api ? [['actualizacion', 'Actualización'], ['absorcion', 'Absorción']] : []), ['datos', 'Datos']];
  const noApi = 'Próximamente — Inciti aún no dispone de arriendos individuales en su endpoint.';
  const botonConsulta = (id, texto) => <button type="button" className={`ghost-btn${consulta === id ? ' activo' : ''}`} disabled={!visor.api} title={visor.api ? undefined : noApi} onClick={() => { setConsulta(id); setIntento(intento + 1); }}>{texto}</button>;

  return (
    <>
      <nav className="app-nav">{NAV.map(([h, t]) => <a key={h} href={`${h}.html`} className={`nav-link${h === visor.id ? ' active' : ''}`}>{t}</a>)}</nav>
      <header className="topbar">
        <div className="brand"><span className="logo-dot" /><h1>{visor.titulo}</h1></div>
        <div className="topbar-actions">
          <div className="source-pills" role="radiogroup" aria-label="Fuente del Excel">
            {visor.fuentes.map(([id, t]) => <label key={id} className="source-pill"><input type="radio" name="source" checked={fuente === id} onChange={() => setFuente(id)} hidden /><span>{t}</span></label>)}
          </div>
          <label className="file-btn"><input type="file" accept=".xlsx,.xls" hidden onChange={e => { cargarArchivo(e.target.files[0]); e.target.value = ''; }} /><span>Cargar Excel</span></label>
          <span className="file-name" title={nombre}>{nombre}</span>
          {botonConsulta('area', '📍 Dibujar Área')}
          {botonConsulta('comuna', '🏙 Por Comuna')}
          {visor.api && botonConsulta('recurrentes', '🔁 Consultas Recurrentes')}
          <button type="button" className="ghost-btn" disabled={!raw.length} onClick={() => { setF(filtrosVacios(defs)); setSearch(''); }}>Limpiar filtros</button>
        </div>
      </header>

      <main className="layout">
        <aside className="sidebar">
          <MiProyecto miProyecto={miProyecto} />
          <Filtros visor={visor} datos={datos} filas={filas} F={F} setF={setF} proyectoId={miProyecto.proyecto && mp.id} />
        </aside>
        <section className={`content${consulta ? ' sin-margen' : ''}`}>
          {error && <div className="consulta-error" role="alert">{error}<button type="button" aria-label="Cerrar" onClick={() => setError(null)}>×</button></div>}
          {consulta && <Consultas key={intento} pantalla={consulta} setPantalla={setConsulta} RQ={RQ} onCerrar={() => setConsulta(null)}
            onDatos={(f, sel) => recibir(f, { fuente: 'inciti', entidades: sel, nombre: `Inciti · ${sel.length} proyectos (${f.length} registros)` })} />}
          {!consulta && !raw.length && <div className={`dropzone${encima ? ' dragover' : ''}`} {...soltar}><div className="dropzone-inner">
            <h2>Arrastra tu Excel aquí</h2>
            <p>o usa <strong>Cargar Excel</strong>. Elige antes la fuente: {visor.fuentes.map(([id, t, d], i) => <span key={id}>{i > 0 && ' o '}<strong>{t}</strong> ({d})</span>)}.</p>
          </div></div>}
          {raw.length > 0 && <div className="dashboard" hidden={!!consulta} {...soltar}>
            <div className="kpis">
              {[{ label: 'Registros', value: entero(filas.length), sub: `de ${entero(raw.length)}` },
                ...visor.kpis(filas, { cols, tiene: c => columns.some(x => x.name === c) }).filter(Boolean)]
                .map(k => <div key={k.label} className="kpi-card"><div className="label">{k.label.split('m²').flatMap((s, i) => i ? [<span key={i} className="keep-case">m²</span>, s] : [s])}</div><div className="value">{k.value}</div>{k.sub && <div className="sub">{k.sub}</div>}</div>)}
            </div>
            <div className="tabs" role="tablist">{tabs.map(([id, t]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={`tab${tab === id ? ' active' : ''}`} onClick={() => setTab(id)}>{t}</button>)}</div>
            {/* El mapa no se desmonta: conserva posición, zoom y zona marcada. */}
            <div className={`tab-panel${tab === 'mapa' ? ' active' : ''}`}>
              <Mapa ctx={ctx} activo={tab === 'mapa' && !consulta} estadoGeo={estadoGeo} onZona={seleccionarZona} onDeshacer={historial.length ? deshacer : null} />
            </div>
            {tab !== 'mapa' && <div className="tab-panel active" role="tabpanel">
              {tab === 'proyectos' && <Proyectos ctx={ctx} />}
              {tab === 'dispersion' && <Dispersion ctx={ctx} />}
              {tab === 'distribucion' && <Distribucion ctx={ctx} />}
              {tab === 'resumen' && <Resumen ctx={ctx} F={F} umbral={umbral} setUmbral={v => { setUmbral(v); guardarLocal(K_UMBRAL, v); }} />}
              {tab === 'actualizacion' && <Actualizacion ctx={ctx} F={F} setF={setF} />}
              {tab === 'absorcion' && <Absorcion ctx={ctx} />}
              {tab === 'datos' && <Datos ctx={ctx} search={search} setSearch={setSearch} />}
            </div>}
          </div>}
        </section>
      </main>
    </>
  );
}
