// Pestañas que necesitan la serie mensual de la API de Inciti (hoy, solo Venta).
import { useMemo, useState } from 'react';
import { alfa, fuente, negrita } from '../charts/comun.js';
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
const pct1 = v => `${v.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
// "2024-Q1" → "1T 24", como en los informes.
const nombreTrimestre = q => `${q.slice(6)}T ${q.slice(2, 4)}`;

// Rotula cada punto del % de absorción y enmarca el último, como en los informes.
const rotulosPct = { id: 'rotulosPct', afterDatasetsDraw(chart, _, { fs = 12 }) {
  const i = chart.data.datasets.findIndex(d => d.yAxisID === 'y3');
  if (i < 0 || !chart.isDatasetVisible(i)) return;
  const c = chart.ctx, d = chart.data.datasets[i], pts = chart.getDatasetMeta(i).data;
  const ultimo = d.data.findLastIndex(v => v != null);
  c.save(); c.textAlign = 'center'; c.textBaseline = 'bottom';
  pts.forEach((p, j) => {
    const v = d.data[j]; if (v == null) return;
    const t = pct1(v), y = p.y - 8, alto = fs + 7;
    c.font = j === ultimo ? negrita(fs) : `${fs - 1}px system-ui, sans-serif`;
    if (j === ultimo) {
      const w = c.measureText(t).width + 10;
      c.fillStyle = '#fff'; c.fillRect(p.x - w / 2, y - alto + 2, w, alto);
      c.strokeStyle = d.borderColor; c.lineWidth = 2; c.strokeRect(p.x - w / 2, y - alto + 2, w, alto);
      c.fillStyle = d.borderColor;
    } else c.fillStyle = '#475569';
    c.fillText(t, p.x, y);
  });
  c.restore();
} };

// Lo que se puede mostrar u ocultar en el gráfico de absorción.
const SERIES_ABS = [
  ['disp', 'Oferta'], ['ventas', 'Ventas'], ['pct', '% Absorción'], ['precio', 'Precio'],
];

export function Absorcion({ ctx }) {
  const [ops, set] = useOpciones('absorcion', { prop: 'auto', fs: 12, periodo: 'mes', desde: '', hasta: '', grilla: true, series: { disp: true, ventas: true, pct: true, precio: true } });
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
      const q = ops.periodo === 'trimestre' && monthKeyToQuarter(s.key);
      const k = q || s.key;
      const m = porMes.get(k) ?? { mes: q ? nombreTrimestre(q) : s.mes, disp: 0, ventas: 0, precio: 0, n: 0, meses: new Set() };
      for (const k of ['disp', 'ventas', 'precio', 'n']) m[k] += s[k];
      m.meses.add(s.key);
      porMes.set(k, m);
    }
    const ver = ops.series;
    if (!porMes.size || !SERIES_ABS.some(([k]) => ver[k])) return null;
    // Por trimestre: ventas del trimestre, oferta promedio de sus meses y % = absorción mensual promedio.
    // Un trimestre con menos de 3 meses de datos (el último, casi siempre) se marca: sus ventas no son del trimestre completo.
    const m = [...porMes.values()].map(x => ({ ...x, pct: pctAbsorcion(x.ventas, x.disp), disp: Math.round(x.disp / x.meses.size),
      mes: ops.periodo === 'trimestre' && x.meses.size < 3 ? `${x.mes} (${x.meses.size === 1 ? '1 mes' : '2 meses'})` : x.mes }));
    const linea = (label, data, color, yAxisID, extra) => ({ type: 'line', label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0, tension: 0.15, yAxisID, ...extra });
    const datasets = [
      ver.disp && { type: 'bar', label: 'Unidades disponibles (oferta)', data: m.map(x => x.disp), backgroundColor: alfa('#3b82f6', 0.55), borderColor: '#3b82f6', borderWidth: 1, borderRadius: 2, yAxisID: 'y', order: 3 },
      ver.ventas && linea(ops.periodo === 'trimestre' ? 'Ventas netas del trimestre' : 'Ventas netas del mes', m.map(x => x.ventas), '#16a34a', 'y1', { order: 2 }),
      ver.pct && linea('% Absorción mensual (ventas / oferta)', m.map(x => x.pct), '#96323C', 'y3', { spanGaps: true, borderWidth: 3, cubicInterpolationMode: 'monotone', order: 1 }),
      ver.precio && linea('Precio promedio (Ticket UF)', m.map(x => x.n ? +(x.precio / x.n).toFixed(1) : null), '#f59e0b', 'y2', { borderDash: [5, 3], spanGaps: true, order: 0 }),
    ].filter(Boolean);
    // Solo los ejes de lo que se ve; el primero va a la izquierda y es el único que dibuja la cuadrícula.
    const titulos = { y: 'Unidades disponibles', y1: 'Ventas netas', y3: '% Absorción mensual', y2: 'Precio promedio (UF)' };
    const ids = Object.keys(titulos).filter(id => datasets.some(d => d.yAxisID === id));
    const scales = Object.fromEntries(ids.map((id, i) => [id, {
      type: 'linear', position: i ? 'right' : 'left', beginAtZero: id !== 'y2', title: { display: true, text: titulos[id], ...fuente(ops.fs) },
      ticks: { ...(id === 'y3' ? { callback: pct1 } : { precision: 0 }), ...fuente(ops.fs) }, grace: id === 'y3' ? '25%' : 0,
      grid: { display: ops.grilla, drawOnChartArea: !i },
    }]));
    return {
      type: 'bar',
      data: { labels: m.map(x => x.mes), datasets },
      plugins: [rotulosPct],
      options: {
        layout: { padding: { top: 20 } },
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: fuente(ops.fs) }, rotulosPct: { fs: ops.fs }, tooltip: { titleFont: { size: ops.fs }, bodyFont: { size: ops.fs }, callbacks: { label: i => ` ${i.dataset.label}: ${i.raw == null ? '—' : i.raw.toLocaleString('es-CL')}${i.dataset.yAxisID === 'y3' && i.raw != null ? '%' : ''}` } } },
        scales: {
          x: { title: { display: true, text: ops.periodo === 'trimestre' ? 'Trimestre' : 'Mes', ...fuente(ops.fs) }, ticks: { maxRotation: 45, autoSkip: false, ...fuente(ops.fs) }, grid: { display: ops.grilla } },
          ...scales,
        },
      },
    };
  }, [serie, tipos, sel, ops.fs, ops.periodo, ops.desde, ops.hasta, ops.grilla, ops.series]);

  // La frase de los informes, sobre los meses y tipologías que se ven.
  const frase = useMemo(() => {
    const activos = sel.filter(t => tipos.includes(t)), m = new Set();
    let ventas = 0, disp = 0;
    for (const s of serie) {
      if ((activos.length && !activos.includes(s.tipo)) || (ops.desde && s.key < ops.desde) || (ops.hasta && s.key > ops.hasta)) continue;
      ventas += s.ventas; disp += s.disp; m.add(s.key);
    }
    if (!m.size || !disp) return null;
    return `En promedio, trimestralmente se venden alrededor de ${Math.round(ventas / m.size * 3).toLocaleString('es-CL')} unidades, el equivalente a un ${pct1(ventas / disp * 100)} del stock disponible al mes.`;
  }, [serie, tipos, sel, ops.desde, ops.hasta]);

  if (!entidades.length) return <SoloApi />;
  // El Excel lleva siempre todas las tipologías, una por hoja, aunque el gráfico muestre solo algunas.
  const exportar = () => descargarExcel(Object.fromEntries(tipos.map(t => [t, serie.filter(s => s.tipo === t).map(s => ({
    'Mes': s.mes, 'Período Key': s.key, 'Unidades Disponibles': s.disp, 'Ventas Netas': s.ventas,
    '% Absorción': pctAbsorcion(s.ventas, s.disp),
    'Precio Promedio (UF)': s.n ? +(s.precio / s.n).toFixed(1) : null,
  }))])), `absorcion_por_tipologia_${Date.now()}.xlsx`);
  return <><PanelGrafico config={config} ops={ops} set={set} resumen={ctx.resumen} controles={<>
    <Selector label="Agrupar" valor={ops.periodo} opciones={[['mes', 'Por mes'], ['trimestre', 'Por trimestre']]} onChange={periodo => set({ periodo })} />
    <div className="distrib-ratio-row">
      <Boton activo={!sel.length} onClick={() => setSel([])}>Todas</Boton>
      {tipos.map(t => <Boton key={t} activo={sel.includes(t)} onClick={() => setSel(sel.includes(t) ? sel.filter(x => x !== t) : [...sel, t])}>{t}</Boton>)}
    </div>
    <Selector label="Desde" valor={ops.desde} opciones={[['', 'Inicio'], ...meses]} onChange={desde => set({ desde })} />
    <Selector label="Hasta" valor={ops.hasta} opciones={[['', 'Fin'], ...meses]} onChange={hasta => set({ hasta })} />
    <button type="button" className="ctrl-opts-btn" disabled={!tipos.length} title="Una hoja por tipología, con la serie mensual" onClick={exportar}><Icono n="bajar" /> Exportar XLSX</button>
  </>} capas={SERIES_ABS.map(([k, label]) =>
    <Capa key={k} activo={ops.series[k]} onClick={() => set({ series: { ...ops.series, [k]: !ops.series[k] } })}>{label}</Capa>)}
  visual={<Check valor={ops.grilla} onChange={grilla => set({ grilla })}>Cuadrícula</Check>} />
  {frase && <p className="hint">{frase}</p>}</>;
}
