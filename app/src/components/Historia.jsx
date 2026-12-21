// Pestañas que necesitan la serie mensual de la API de Inciti (hoy, solo Venta).
import { useMemo, useState } from 'react';
import { alfa, negrita } from '../charts/comun.js';
import { FRESH_COL } from '../lib/filtros.js';
import { descargarExcel } from '../lib/excel.js';
import { monthKeyToQuarter, ordenTipologia, plural, quarterSortKey } from '../lib/util.js';
import { PanelGrafico } from './Graficos.jsx';
import { Icono } from './Icono.jsx';
import { Boton, Capa, Check, Selector, useOpciones } from './ui.jsx';

const SoloApi = () => <p className="hint">Esta vista solo está disponible para proyectos consultados a Inciti (por área, comuna o consulta recurrente): el Excel no trae el histórico mensual.</p>;

export function Actualizacion({ ctx, F, setF }) {
  const [ops, set] = useOpciones('actualizacion', { prop: 'auto' });
  const { raw, cols } = ctx;
  // Un punto por proyecto, sobre todos los datos: si no, el filtro escondería los trimestres que permite elegir.
  const porProyecto = useMemo(() => {
    const m = new Map();
    for (const r of raw) { const p = r[cols.proy], q = monthKeyToQuarter(r[FRESH_COL]); if (p && q && !m.has(p)) m.set(p, q); }
    return m;
  }, [raw, cols]);
  const config = useMemo(() => {
    const trimestres = [...new Set(porProyecto.values())].sort((a, b) => quarterSortKey(a) - quarterSortKey(b));
    if (!trimestres.length) return null;
    const n = trimestres.map(q => [...porProyecto.values()].filter(x => x === q).length);
    const color = q => !F.freshMin || quarterSortKey(q) >= quarterSortKey(F.freshMin) ? '#16a34a' : '#94a3b8';
    return {
      type: 'bar',
      data: { labels: trimestres, datasets: [{ data: n, backgroundColor: trimestres.map(q => alfa(color(q), 0.55)), borderColor: trimestres.map(color), borderWidth: 1, borderRadius: 2 }] },
      options: {
        layout: { padding: { top: 24 } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: i => ` ${plural(i.raw, 'proyecto')} con su último dato en ese trimestre` } } },
        scales: {
          x: { title: { display: true, text: 'Trimestre de última actualización' }, grid: { display: false } },
          y: { beginAtZero: true, title: { display: true, text: 'Proyectos' }, ticks: { precision: 0 } },
        },
      },
      plugins: [{ id: 'conteos', afterDatasetsDraw(chart) {
        const c = chart.ctx;
        c.save(); c.font = negrita(11); c.fillStyle = '#334155'; c.textAlign = 'center'; c.textBaseline = 'bottom';
        chart.getDatasetMeta(0).data.forEach((b, i) => c.fillText(n[i], b.x, b.y - 3));
        c.restore();
      } }],
    };
  }, [porProyecto, F.freshMin]);

  if (!config) return <SoloApi />;
  const pasan = [...porProyecto.values()].filter(q => !F.freshMin || quarterSortKey(q) >= quarterSortKey(F.freshMin)).length;
  return <PanelGrafico config={config} ops={ops} set={set} controles={<>
    <Selector label="Mostrar desde" valor={F.freshMin ?? ''} opciones={[['', 'Sin filtro'], ...config.data.labels.map(q => [q, `${q} en adelante`])]}
      onChange={q => setF({ ...F, freshMin: q || null })} />
    <span className="muted">{F.freshMin ? `${pasan} de ${plural(porProyecto.size, 'proyecto')} con datos desde ${F.freshMin}` : `${plural(porProyecto.size, 'proyecto')} en total`}</span>
  </>} />;
}

/** Serie mensual por tipología de los proyectos que pasan los filtros. */
function serieMensual(entidades, filas) {
  const permitidos = new Set(filas.map(r => `${r['Edificio']}::${r['Tipología']}`)), acum = new Map();
  for (const e of entidades) for (const p of e.periods ?? []) for (const s of p.stages ?? []) for (const g of s.programs ?? []) {
    const tipo = String(g.program ?? '').replace(/^(\d+D)\d+B$/i, '$1');
    if (!permitidos.has(`${e.name}::${tipo}`)) continue;
    const k = `${p.key}::${tipo}`;
    if (!acum.has(k)) acum.set(k, { key: p.key, mes: p.label ?? p.key, tipo, disp: 0, ventas: 0, precio: 0, n: 0 });
    const a = acum.get(k), precio = Number(g.priceUF);
    a.disp += Number(g.available) || 0; a.ventas += Number(g.netSales) || 0;
    if (precio > 0) { a.precio += precio; a.n++; }
  }
  return [...acum.values()].sort((a, b) => a.key.localeCompare(b.key));
}

const pctAbsorcion = (ventas, disp) => disp > 0 ? +(ventas / disp * 100).toFixed(1) : null;

// Lo que se puede mostrar u ocultar en el gráfico de absorción.
const SERIES_ABS = [
  ['disp', 'Oferta'], ['ventas', 'Ventas'], ['pct', '% Absorción'], ['precio', 'Precio'],
];

export function Absorcion({ ctx }) {
  const [ops, set] = useOpciones('absorcion', { prop: 'auto', desde: '', hasta: '', grilla: true, series: { disp: true, ventas: true, pct: true, precio: true } });
  const [sel, setSel] = useState([]);
  const { entidades, filas } = ctx;
  const serie = useMemo(() => serieMensual(entidades, filas), [entidades, filas]);
  const tipos = useMemo(() => [...new Set(serie.map(s => s.tipo))].sort(ordenTipologia), [serie]);
  const meses = useMemo(() => [...new Map(serie.map(s => [s.key, s.mes]))].sort(([a], [b]) => a.localeCompare(b)), [serie]);
  const config = useMemo(() => {
    const activos = sel.filter(t => tipos.includes(t)), porMes = new Map();
    for (const s of serie) {
      if (activos.length && !activos.includes(s.tipo)) continue;
      if ((ops.desde && s.key < ops.desde) || (ops.hasta && s.key > ops.hasta)) continue;
      const m = porMes.get(s.key) ?? { mes: s.mes, disp: 0, ventas: 0, precio: 0, n: 0 };
      for (const k of ['disp', 'ventas', 'precio', 'n']) m[k] += s[k];
      porMes.set(s.key, m);
    }
    const ver = ops.series;
    if (!porMes.size || !SERIES_ABS.some(([k]) => ver[k])) return null;
    const m = [...porMes.values()];
    const linea = (label, data, color, yAxisID, extra) => ({ type: 'line', label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0, tension: 0.15, yAxisID, ...extra });
    const datasets = [
      ver.disp && { type: 'bar', label: 'Unidades disponibles (oferta)', data: m.map(x => x.disp), backgroundColor: alfa('#3b82f6', 0.55), borderColor: '#3b82f6', borderWidth: 1, borderRadius: 2, yAxisID: 'y', order: 3 },
      ver.ventas && linea('Ventas netas del mes', m.map(x => x.ventas), '#16a34a', 'y1', { order: 2 }),
      ver.pct && linea('% Absorción (ventas / oferta)', m.map(x => pctAbsorcion(x.ventas, x.disp)), '#7c3aed', 'y3', { spanGaps: true, pointRadius: 2, order: 1 }),
      ver.precio && linea('Precio promedio (Ticket UF)', m.map(x => x.n ? +(x.precio / x.n).toFixed(1) : null), '#f59e0b', 'y2', { borderDash: [5, 3], spanGaps: true, order: 0 }),
    ].filter(Boolean);
    // Solo los ejes de lo que se ve; el primero va a la izquierda y es el único que dibuja la cuadrícula.
    const titulos = { y: 'Unidades disponibles', y1: 'Ventas netas del mes', y3: '% Absorción', y2: 'Precio promedio (UF)' };
    const ids = Object.keys(titulos).filter(id => datasets.some(d => d.yAxisID === id));
    const scales = Object.fromEntries(ids.map((id, i) => [id, {
      type: 'linear', position: i ? 'right' : 'left', beginAtZero: id !== 'y2', title: { display: true, text: titulos[id] },
      ticks: id === 'y3' ? { callback: v => `${v}%` } : { precision: 0 },
      grid: { display: ops.grilla, drawOnChartArea: !i },
    }]));
    return {
      type: 'bar',
      data: { labels: m.map(x => x.mes), datasets },
      options: {
        interaction: { mode: 'index', intersect: false },
        plugins: { tooltip: { callbacks: { label: i => ` ${i.dataset.label}: ${i.raw == null ? '—' : i.raw.toLocaleString('es-CL')}${i.dataset.yAxisID === 'y3' && i.raw != null ? '%' : ''}` } } },
        scales: {
          x: { title: { display: true, text: 'Mes' }, ticks: { maxRotation: 45, autoSkip: false }, grid: { display: ops.grilla } },
          ...scales,
        },
      },
    };
  }, [serie, tipos, sel, ops.desde, ops.hasta, ops.grilla, ops.series]);

  if (!entidades.length) return <SoloApi />;
  // El Excel lleva siempre todas las tipologías, una por hoja, aunque el gráfico muestre solo algunas.
  const exportar = () => descargarExcel(Object.fromEntries(tipos.map(t => [t, serie.filter(s => s.tipo === t).map(s => ({
    'Mes': s.mes, 'Período Key': s.key, 'Unidades Disponibles': s.disp, 'Ventas Netas': s.ventas,
    '% Absorción': pctAbsorcion(s.ventas, s.disp),
    'Precio Promedio (UF)': s.n ? +(s.precio / s.n).toFixed(1) : null,
  }))])), `absorcion_por_tipologia_${Date.now()}.xlsx`);
  return <PanelGrafico config={config} ops={ops} set={set} resumen={ctx.resumen} controles={<>
    <div className="distrib-ratio-row">
      <Boton activo={!sel.length} onClick={() => setSel([])}>Todas</Boton>
      {tipos.map(t => <Boton key={t} activo={sel.includes(t)} onClick={() => setSel(sel.includes(t) ? sel.filter(x => x !== t) : [...sel, t])}>{t}</Boton>)}
    </div>
    <Selector label="Desde" valor={ops.desde} opciones={[['', 'Inicio'], ...meses]} onChange={desde => set({ desde })} />
    <Selector label="Hasta" valor={ops.hasta} opciones={[['', 'Fin'], ...meses]} onChange={hasta => set({ hasta })} />
    <button type="button" className="ctrl-opts-btn" disabled={!tipos.length} title="Una hoja por tipología, con la serie mensual" onClick={exportar}><Icono n="bajar" /> Exportar XLSX</button>
  </>} capas={SERIES_ABS.map(([k, label]) =>
    <Capa key={k} activo={ops.series[k]} onClick={() => set({ series: { ...ops.series, [k]: !ops.series[k] } })}>{label}</Capa>)}
  visual={<Check valor={ops.grilla} onChange={grilla => set({ grilla })}>Cuadrícula</Check>} />;
}
