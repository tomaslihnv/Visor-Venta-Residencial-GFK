// Evolución trimestral de Multifamily: gráfico a partir de las series de lib/historico.js.
import { absorcion, arriendo, ordenPrograma, periodosDe, serie, stock, vacancia } from '../lib/historico.js';
import { EVENTOS, alfa, arrastre, fuente, marcaAjustes, negrita } from './comun.js';

// Máximo 8 colores: más dejan de distinguirse, así que los programas poco frecuentes van juntos en OTROS.
export const COLORES = { ESTUDIO: '#2a78d6', LOFT: '#008300', '1D1B': '#e87ba4', '1D2B': '#eda100', '2D1B': '#1baf7a', '2D2B': '#eb6834', '3D1B': '#4a3aa7', OTROS: '#64748b' };
const COLOR_PORTFOLIO = { IRR: '#2563eb', ECH: '#16a34a' };
const colorDe = p => COLORES[p] ?? '#94a3b8';

export const VISTAS = [['arriendo', 'Arriendo UF'], ['vacancia', 'Vacancia'], ['stock', 'Stock'], ['stockvac', 'Stock + Vacancia'], ['absorcion', 'Absorción'], ['stockabs', 'Stock + Absorción']];
const n1 = v => v.toLocaleString('es-CL', { maximumFractionDigits: 1 }), n0 = v => Math.round(v).toLocaleString('es-CL'), signo = v => (v >= 0 ? '+' : '') + n0(v);
const MEDIDA = {
  arriendo:  { fn: arriendo, fmt: v => `${n1(v)} UF`, eje: 'Arriendo UF', todos: 'Promedio mercado' },
  vacancia:  { fn: vacancia, fmt: v => `${n1(v)}%`, eje: 'Vacancia (%)', todos: 'Vacancia (%)' },
  stock:     { fn: stock, fmt: n0, eje: 'Stock (unidades)', todos: 'Stock total' },
  absorcion: { fn: absorcion, fmt: signo, eje: 'Absorción neta (unidades)', todos: 'Absorción neta' },
};

/**
 * ops: { vista, programas, juntar, desde, hasta, fs, prop, grilla, valores, colorBarra, colorLinea, movidas,
 *        portfolio: {IRR: {periodo: %}, …}|null, propia: { nombre, filas }|null }
 */
export function graficoHistorico(filas, ops) {
  const { vista, fs } = ops, visibles = ops.programas.length ? filas.filter(r => ops.programas.includes(r['Programa'])) : filas;
  const periodos = periodosDe(filas).filter(p => (!ops.desde || p >= ops.desde) && (!ops.hasta || p <= ops.hasta));
  if (!periodos.length || !visibles.length) return null;
  const lineas = ['arriendo', 'vacancia', 'stock'].includes(vista);
  const desglosar = !ops.juntar && (lineas || ops.programas.length > 0);
  // Se calcula sobre todos los períodos: acotar el eje no cambia el valor del primer punto visible.
  const datos = (fs, id) => { const s = serie(fs, MEDIDA[id].fn); return periodos.map(p => s.get(p) ?? null); };
  const porPrograma = f => !desglosar ? [f(null, visibles)]
    : [...Map.groupBy(visibles, r => r['Programa'])].sort(([a], [b]) => ordenPrograma(a, b)).map(([p, fs]) => f(p, fs));
  const linea = (label, data, color, medida, extra) => ({ type: 'line', label, data, medida, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 4, tension: 0.3, spanGaps: true, ...extra });
  const barras = id => porPrograma((p, fs) => {
    const data = datos(fs, id), color = v => p ? colorDe(p) : id === 'stock' ? ops.colorBarra : v >= 0 ? '#16a34a' : '#dc2626';
    return { type: 'bar', label: p ?? MEDIDA[id].todos, data, medida: id, stack: 'a', order: 2, borderWidth: 1, barPercentage: 1, categoryPercentage: 0.92,
      backgroundColor: data.map(v => alfa(color(v), 0.55)), borderColor: data.map(v => alfa(color(v), 0.85)),
      ...(id === 'absorcion' && { pct: datosPct(fs) }) };
  });
  const datosPct = fs => { const s = serie(fs, (b, a) => { const v = absorcion(b, a); return v == null || !stock(a) ? null : v / stock(a) * 100; }); return periodos.map(p => s.get(p) ?? null); };

  let datasets;
  if (lineas) datasets = porPrograma((p, fs) => linea(p ?? MEDIDA[vista].todos, datos(fs, vista), p ? colorDe(p) : ops.colorLinea, vista));
  else if (vista === 'absorcion') datasets = barras('absorcion');
  else {
    const id = vista === 'stockvac' ? 'vacancia' : 'absorcion';
    datasets = [...barras('stock'), linea(MEDIDA[id].todos, datos(visibles, id), ops.colorLinea, id, { yAxisID: 'y1', order: 0 })];
  }
  if (ops.propia && (vista === 'arriendo' || vista === 'vacancia')) {
    const k = vista === 'arriendo' ? 'arriendo_uf' : 'vacancia_pct';
    datasets.push(linea(ops.propia.nombre, periodos.map(p => ops.propia.filas.find(r => r.periodo === p)?.[k] ?? null), '#e11d48', vista, { borderDash: [10, 4] }));
  }
  if (ops.portfolio && vista === 'vacancia') for (const [k, v] of Object.entries(ops.portfolio))
    datasets.push(linea(`${k} (portfolio)`, periodos.map(p => v[p] ?? null), COLOR_PORTFOLIO[k], vista, { borderDash: [6, 3], pointStyle: 'triangle' }));

  // Valores sobre cada punto o barra: se apartan para no pisarse y se pueden arrastrar.
  let cajas = [];
  const movidas = ops.movidas[vista] ??= {};
  const valores = {
    id: 'valores',
    afterDatasetsDraw(chart) {
      const c = chart.ctx;
      cajas = [];
      if (!ops.valores) return;
      c.save(); c.font = negrita(fs); c.textAlign = 'center'; c.textBaseline = 'middle';
      chart.data.datasets.forEach((ds, i) => {
        const meta = chart.getDatasetMeta(i);
        if (meta.hidden) return;
        meta.data.forEach((el, k) => {
          const v = ds.data[k];
          if (v == null) return;
          const clave = `${ds.label}|${periodos[k]}`, texto = MEDIDA[ds.medida].fmt(v), w = c.measureText(texto).width + 4, h = fs + 3;
          const dir = ds.type === 'bar' && v < 0 ? 1 : -1, libre = y => !cajas.some(q => Math.abs(q.x - x) < (q.w + w) / 2 && Math.abs(q.y - y) < h);
          let x = el.x, y = el.y + dir * (h / 2 + (ds.type === 'bar' ? 2 : 5));
          if (movidas[clave]) { x += movidas[clave].dx; y += movidas[clave].dy; }
          else for (let n = 0; n < 8 && !libre(y); n++) y = Math.min(chart.height - h, Math.max(h / 2, y + dir * h));
          c.fillStyle = ds.type !== 'bar' ? ds.borderColor : ds.medida !== 'absorcion' ? '#334155' : v >= 0 ? '#16a34a' : '#dc2626';
          c.fillText(texto, x, y);
          cajas.push({ clave, x, y, w, h });
        });
      });
      c.restore();
    },
  };
  const mover = {
    tocar(_, x, y) {
      const q = cajas.findLast(q => Math.abs(x - q.x) < q.w / 2 && Math.abs(y - q.y) < q.h / 2);
      if (!q) return null;
      const m = movidas[q.clave] ?? { dx: 0, dy: q.y - base(_, q.clave) };
      return { clave: q.clave, dx: m.dx - x, dy: m.dy - y };
    },
    mover(_, o, x, y) { movidas[o.clave] = { dx: x + o.dx, dy: y + o.dy }; },
  };
  /** Altura de la etiqueta sin desplazar: si el anti-choque la había corrido, al tomarla no debe saltar. */
  function base(chart, clave) {
    const i = chart.data.datasets.findIndex(d => clave.startsWith(`${d.label}|`)), ds = chart.data.datasets[i];
    const k = periodos.indexOf(clave.slice(ds.label.length + 1)), dir = ds.type === 'bar' && ds.data[k] < 0 ? 1 : -1;
    return chart.getDatasetMeta(i).data[k].y + dir * ((fs + 3) / 2 + (ds.type === 'bar' ? 2 : 5));
  }

  const y1 = datasets.find(d => d.yAxisID === 'y1')?.medida, y = lineas || vista === 'absorcion' ? vista : 'stock';
  const eje = (id, extra) => ({ beginAtZero: true, title: { display: true, text: MEDIDA[id].eje, ...fuente(fs) }, ticks: fuente(fs), grid: { display: ops.grilla }, ...extra });
  return {
    type: 'bar', data: { labels: periodos, datasets },
    plugins: [valores, arrastre(mover), marcaAjustes(fs, ops.prop)],
    options: {
      events: EVENTOS, interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 8, right: lineas ? 40 : 8 } },
      plugins: { legend: { position: 'top', labels: fuente(fs) }, tooltip: { callbacks: { label({ dataset: ds, dataIndex: k }) {
        const v = ds.data[k], pct = ds.pct?.[k];
        if (v == null) return ` ${ds.label}: —`;
        return ` ${ds.label}: ${MEDIDA[ds.medida].fmt(v)}${['stock', 'absorcion'].includes(ds.medida) ? ' un.' : ''}${pct != null ? ` (${n1(pct)}% del stock)` : ''}`;
      } } } },
      scales: {
        x: { stacked: !lineas, ticks: fuente(fs), grid: { display: ops.grilla } },
        y: eje(y, { stacked: !lineas, grace: '8%' }),
        ...(y1 && { y1: eje(y1, { position: 'right', grace: '8%', grid: { drawOnChartArea: false } }) }),
      },
    },
  };
}
