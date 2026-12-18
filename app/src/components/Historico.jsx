import { useMemo, useState } from 'react';
import { flattenEntitiesHistorico } from '../../../js/multifamily/api.js';
import { COLORES, VISTAS, graficoHistorico } from '../charts/historico.js';
import { leerCsv } from '../lib/excel.js';
import { absorcion, arriendo, ordenPrograma, periodosDe, programaDe, serie, stock, vacancia, vacanciaPortfolio } from '../lib/historico.js';
import { dec, entero } from '../lib/util.js';
import { PanelGrafico } from './Graficos.jsx';
import { Icono } from './Icono.jsx';
import { Boton, Capa, Check, Segmentado, Selector, useOpciones } from './ui.jsx';

// Hojas publicadas con el arriendo mensual de los portfolios de SITU.
const HOJAS = {
  IRR: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vR_SrPMC9v_h6szyyZUjhqywYeyrwp8AwiguskyC7PzNt8CCE_W6HA_wUTrKA1PWew77AAC1qhVR88i/pub?gid=777209700&single=true&output=csv',
  ECH: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRAuordQ35zGoq-VV0PTJYtoebha0PyUuWS1YTPLo69nTzytyNzg9AtOUMegCmhV1Q7_Ouiv8YGQCXv/pub?gid=1582918076&single=true&output=csv',
};
async function leerPortfolio() {
  return Object.fromEntries(await Promise.all(Object.entries(HOJAS).map(async ([k, url]) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`la hoja de ${k} respondió ${r.status}.`);
    return [k, vacanciaPortfolio(leerCsv(await r.text()))];
  })));
}

function Delta({ ahora, antes, bueno }) { // bueno: 1 si subir es bueno, -1 si es malo, 0 neutro
  if (ahora == null || !antes) return null;
  const p = (ahora - antes) / Math.abs(antes) * 100;
  return <span className={`hist-kpi-delta ${!p || !bueno ? 'vs-zero' : p * bueno > 0 ? 'vs-pos' : 'vs-neg'}`}>{p ? p > 0 ? '▲' : '▼' : '·'} {dec(Math.abs(p), 1)}%</span>;
}

function Kpis({ filas }) {
  const periodos = periodosDe(filas), ult = periodos.at(-1), ant = periodos.at(-2);
  const par = fn => { const s = serie(filas, fn); return { ahora: s.get(ult), antes: s.get(ant) }; };
  const rent = par(arriendo), vac = par(vacancia), st = par(stock), abs = par(absorcion).ahora;
  const unicos = col => new Set(filas.map(r => r[col]).filter(Boolean)).size;
  const tarjeta = (color, label, valor, sub) => (
    <div key={label} className="hist-kpi-card" style={{ '--hist-kpi-accent': color }}>
      <span className="hist-kpi-label">{label}</span><span className="hist-kpi-value">{valor}</span><span className="hist-kpi-sub">{sub}</span>
    </div>);
  return <div className="hist-kpis">
    {tarjeta('#2563eb', 'Arriendo UF prom.', <>{dec(rent.ahora, 1)} <Delta {...rent} bueno={1} /></>, `Último período: ${ult}`)}
    {tarjeta('#dc2626', 'Vacancia', <>{dec(vac.ahora, 1)}% <Delta {...vac} bueno={-1} /></>, `Último período: ${ult}`)}
    {tarjeta('#d97706', 'Stock total', <>{entero(st.ahora)} <Delta {...st} bueno={0} /></>, 'Unidades · último período')}
    {tarjeta(abs < 0 ? '#dc2626' : '#16a34a', 'Absorción neta', abs == null ? '—' : (abs >= 0 ? '+' : '') + entero(abs), `Unidades · ${ant ?? '—'} → ${ult}`)}
    {tarjeta('#059669', 'Proyectos', unicos('Proyecto'), 'Con los filtros actuales')}
    {tarjeta('#6d28d9', 'Comunas', unicos('Comuna'), `${periodos.length} períodos de histórico`)}
  </div>;
}

export function Historico({ ctx }) {
  const [ops, set] = useOpciones('historico', {
    vista: 'arriendo', programas: [], proyecto: '', desde: '', hasta: '', juntar: false, fs: 11, prop: 'auto', grilla: true, valores: true,
    colorBarra: '#2a78d6', colorLinea: '#16a34a', movidas: {}, portfolio: null, propia: null,
  });
  const [aviso, setAviso] = useState(null);
  const { entidades, raw, filas } = ctx;
  const todas = useMemo(() => {
    // El histórico trae programas que hoy ya no existen: se sacan solo los que el filtro lateral dejó fuera.
    const clave = r => `${r['Proyecto']}::${r['Programa']}`, pasan = new Set(filas.map(clave)), fuera = new Set(raw.map(clave).filter(k => !pasan.has(k)));
    return flattenEntitiesHistorico(entidades).filter(r => !fuera.has(clave(r))).map(r => ({ ...r, Programa: programaDe(r['Programa']) }));
  }, [entidades, raw, filas]);
  const programas = useMemo(() => [...new Set(todas.map(r => r['Programa']))].filter(Boolean).sort(ordenPrograma), [todas]);
  const proyectos = useMemo(() => [...new Set(todas.map(r => r['Proyecto']))].sort((a, b) => a.localeCompare(b, 'es')), [todas]);
  const proyecto = proyectos.includes(ops.proyecto) ? ops.proyecto : '';
  const elegidas = useMemo(() => proyecto ? todas.filter(r => r['Proyecto'] === proyecto) : todas, [todas, proyecto]);
  const sel = useMemo(() => ops.programas.filter(p => programas.includes(p)), [ops.programas, programas]);
  const config = useMemo(() => graficoHistorico(elegidas, { ...ops, programas: sel }), [elegidas, ops, sel]);

  if (!entidades.length) return <p className="hint">El histórico está disponible para proyectos consultados a Inciti (por área, comuna o consulta recurrente): el Excel trae un solo período.</p>;
  const periodos = periodosDe(todas).map(p => [p, p]), deKpis = sel.length ? elegidas.filter(r => sel.includes(r['Programa'])) : elegidas;
  const portfolio = async () => {
    if (ops.portfolio) return set({ portfolio: null });
    setAviso('Leyendo las hojas de SITU…');
    try { set({ portfolio: await leerPortfolio(), vista: 'vacancia' }); setAviso(null); }
    catch (err) { console.error(err); setAviso(`No se pudo cargar el portfolio: ${err.message}`); }
  };
  const cargarPropia = async file => {
    if (!file) return;
    try {
      const d = JSON.parse(await file.text()), validas = Array.isArray(d) ? d.filter(r => r.periodo && (r.vacancia_pct != null || r.arriendo_uf != null)) : [];
      if (!validas.length) throw new Error('se espera [{ "periodo": "2024-Q1", "vacancia_pct": 5, "arriendo_uf": 12 }]');
      set({ propia: { nombre: file.name.replace(/\.json$/i, ''), filas: validas } }); setAviso(null);
    } catch (err) { setAviso(`No se pudo leer ${file.name}: ${err.message}`); }
  };
  const color = (k, label) => <label className="ctrl distrib-color-ctrl"><span className="ctrl-label">{label}</span><input type="color" value={ops[k]} onChange={e => set({ [k]: e.target.value })} /></label>;

  return <>
    {deKpis.length > 0 && <Kpis filas={deKpis} />}
    <PanelGrafico config={config} ops={ops} set={set} resumen={ctx.resumen} controles={<>
      <Segmentado label="Vista" valor={ops.vista} opciones={VISTAS} onChange={vista => set({ vista })} />
      <div className="chips" role="group" aria-label="Programas">{programas.map(p => {
        const on = sel.includes(p);
        return <button key={p} type="button" aria-pressed={on} className={on ? 'activo' : ''} style={{ borderColor: COLORES[p], ...(on && { background: COLORES[p] }) }}
          onClick={() => set({ programas: on ? sel.filter(x => x !== p) : [...sel, p] })}>{p}</button>;
      })}</div>
      <Selector label="Proyecto" valor={proyecto} opciones={[['', 'Todos'], ...proyectos.map(p => [p, p])]} onChange={p => set({ proyecto: p })} />
      <Selector label="Desde" valor={ops.desde} opciones={[['', 'Inicio'], ...periodos]} onChange={desde => set({ desde })} />
      <Selector label="Hasta" valor={ops.hasta} opciones={[['', 'Fin'], ...periodos]} onChange={hasta => set({ hasta })} />
    </>} capas={<>
      <Capa activo={ops.juntar} title="Una sola serie con los programas elegidos, en vez de una por programa" onClick={() => set({ juntar: !ops.juntar })}>Juntar programas</Capa>
      <Capa activo={ops.portfolio} title="Agrega la vacancia de los portfolios de SITU (vista Vacancia)" onClick={portfolio}>Portfolio SITU</Capa>
      {ops.propia ? <Boton activo title="Quitar la serie propia" onClick={() => set({ propia: null })}><Icono n="ok" />{ops.propia.nombre}</Boton>
        : <label className="ratio-btn con-archivo" title="JSON con periodo, vacancia_pct y arriendo_uf (vistas Arriendo y Vacancia)">
          <input type="file" accept=".json" className="oculto-visual" onChange={e => { cargarPropia(e.target.files[0]); e.target.value = ''; }} /><Icono n="mas" />Serie propia</label>}
      {aviso && <span className="muted" role="status">{aviso}</span>}
    </>} visual={<>
      {color('colorBarra', 'Barras')}{color('colorLinea', 'Línea')}
      <Check valor={ops.grilla} onChange={grilla => set({ grilla })}>Cuadrícula</Check>
      <Check valor={ops.valores} onChange={valores => set({ valores })}>Mostrar valores</Check>
    </>} />
  </>;
}
