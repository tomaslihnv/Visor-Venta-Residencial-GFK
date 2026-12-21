import { ajusteNormal, curvaNormal, curvaPercentiles, histograma, interpolar, kde, logNormal, mediaSigma, valorEnPercentil } from '../lib/estadistica.js';
import { adaptativo, findCol } from '../lib/util.js';
import { EVENTOS, NARANJO, ROJO, alfa, arrastre, caja, etiquetas, fuente, linea, marcaAjustes, negrita, rango } from './comun.js';

/**
 * Modos: 'acum' percentil → valor, 'cdf' lo mismo con los ejes cambiados (valor → % acumulado), 'logn' e 'hist'.
 * ops: { metrica, modo, fs, prop, color, relleno, grilla, bins, normal, kde,
 *        verMp, marcas: [{tipo:'pct'|'valor', v, color}], xMin, xMax, yMin, yMax }
 * Venta cuenta unidades (pondera por Disponibles); Renta muestra % de publicaciones + curva de densidad.
 */
export function graficoDistribucion({ filas, columns, cols, visor, mp, mpTipos }, ops) {
  const cfg = visor.distribucion, m = cfg.metricas.find(x => x.id === ops.metrica);
  const col = findCol(columns, m.cands, true);
  if (!col) return null;
  // Vacancia o rating vienen repetidos en cada programa del edificio: se cuentan una vez.
  const muestra = m.porEdificio && cols.proy ? [...new Map(filas.toReversed().map(r => [r[cols.proy], r])).values()] : filas;
  const datos = muestra.map(r => [visor.num(r[col]), cols.peso ? Math.max(1, Math.round(Number(r[cols.peso]) || 0)) : 1])
    .filter(([v]) => !isNaN(v)).sort((a, b) => a[0] - b[0]);
  if (datos.length < 2) return null;

  const { fs, modo, color } = ops;
  const vals = datos.map(([v]) => v), texto = v => `${adaptativo(v)} ${m.unidad}`;
  const [xMin, xMax] = rango(ops.xMin, ops.xMax), [yMin, yMax] = rango(ops.yMin, ops.yMax);
  const percentiles = curvaPercentiles(vals);
  const pctDe = v => interpolar(percentiles, v, 'y');
  const propios = mp.inDistrib && ops.verMp ? (m.mpProyecto ? [{ t: { id: 'mp', nombre: mp.nombre }, v: m.mpProyecto(mp) }] : mpTipos.map(t => ({ t, v: m.mp?.(t) }))).filter(p => p.v != null) : [];
  const normal = ops.normal ? ajusteNormal(vals, percentiles) : null;

  const annotations = {}, plugins = [arrastre(etiquetas), marcaAjustes(fs, ops.prop)];
  let datasets, scales, tooltip, type = 'line';
  const titulo = text => ({ display: true, text, ...fuente(fs) });
  const grid = { display: ops.grilla };
  const curva = (label, data, extra) => ({ type: 'line', label, data, borderColor: color, backgroundColor: 'transparent', pointRadius: 0, borderWidth: 2, tension: 0.25, ...extra });
  const lineaNormal = data => curva(`Normal (μ=${adaptativo(normal.mu)}, σ=${adaptativo(normal.sigma)})`, data, { borderColor: NARANJO, borderDash: [6, 3] });

  if (modo === 'acum' || modo === 'cdf') {
    const inv = modo === 'cdf', ejes = pts => inv ? pts.map(p => ({ x: p.y, y: p.x })) : pts;
    // Cada referencia se lee en cruz: percentil en un eje, valor en el otro.
    const cruz = (id, pct, v, color, tv, tp, extra) => {
      if (inv) [pct, v, tv, tp] = [v, pct, tp, tv];
      annotations[`v${id}`] = linea({ xMin: pct, xMax: pct, yMax: v }, tp, color, fs, extra);
      annotations[`h${id}`] = linea({ yMin: v, yMax: v, xMax: pct }, tv, color, fs, extra);
    };
    for (const k of ops.marcas) {
      const esPct = k.tipo === 'pct', pct = esPct ? k.v : pctDe(k.v), v = esPct ? interpolar(percentiles, k.v) : k.v;
      cruz(k.tipo + k.v, pct, v, k.color, texto(v), `P${esPct ? k.v : pct.toFixed(1)}`);
    }
    for (const { t, v } of propios) cruz(`mp${t.id}`, pctDe(v), v, ROJO, `${t.nombre}: ${adaptativo(v)}`, `P${pctDe(v).toFixed(1)}`, { borderWidth: 2 });
    datasets = [curva(m.label, ejes(percentiles), { backgroundColor: alfa(color, 0.12), fill: ops.relleno })];
    if (normal) datasets.push(lineaNormal(ejes(normal.curva)));
    tooltip = { title: i => i[0] ? `P${i[0].raw[inv ? 'y' : 'x']}` : '', label: i => ` ${i.dataset.label}: ${texto(i.raw[inv ? 'x' : 'y'])}` };
    const ejePct = { type: 'linear', min: 0, max: 100, title: titulo(inv ? '% de los datos con un valor menor o igual' : 'Percentil (%)'), ticks: { callback: v => v + '%', ...fuente(fs) }, grid };
    const ejeValor = { type: 'linear', min: inv ? xMin : yMin, max: inv ? xMax : yMax, title: titulo(m.label), ticks: { callback: v => v.toLocaleString('es-CL'), ...fuente(fs) }, grid };
    scales = inv ? { x: ejeValor, y: ejePct } : { x: ejePct, y: ejeValor };
  } else {
    // Log-normal e histograma: el valor va en X y las referencias son verticales.
    let altura = () => null;
    if (modo === 'logn') {
      const ln = logNormal(vals);
      if (!ln.length) return null;
      altura = v => interpolar(ln, v);
      datasets = [curva(m.label, ln, { backgroundColor: alfa(color, 0.12), fill: ops.relleno, tension: 0.3 })];
      tooltip = { title: i => i[0] ? texto(i[0].raw.x) : '', label: i => ` P${pctDe(i.raw.x).toFixed(1)}` };
      scales = {
        x: { type: 'linear', min: xMin, max: xMax, title: titulo(m.label), ticks: { callback: v => adaptativo(v), ...fuente(fs) }, grid },
        y: { min: yMin, max: yMax, title: titulo('Densidad'), ticks: { display: false }, grid: { display: false } },
      };
    } else {
      type = 'bar';
      const pct = cfg.enPorcentaje;
      // Con % los valores fuera del rango se agrupan en el extremo (siempre suma 100%,
      // y dos filtros con el mismo rango son comparables barra a barra); contando
      // unidades, el rango simplemente recorta.
      const pares = pct ? vals.map(v => [v, 1]) : datos.filter(([v]) => (xMin == null || v >= xMin) && (xMax == null || v <= xMax));
      if (pares.length < 2) return null;
      const lo = pct ? xMin ?? vals[0] : pares[0][0], hi = pct ? xMax ?? vals[vals.length - 1] : pares[pares.length - 1][0];
      const n = ops.bins || (pct ? Math.min(50, Math.max(10, Math.ceil(Math.log2(pares.length) + 1)))
        : Math.min(40, Math.max(5, Math.ceil(Math.sqrt(pares.length)))));
      const { bins, bw } = histograma(pares, n, lo, hi);
      const total = bins.reduce((s, b) => s + b.n, 0);
      for (const b of bins) b.y = pct ? b.n / total * 100 : b.n;
      datasets = [{ type: 'bar', label: pct ? 'Frecuencia' : m.label, data: bins, backgroundColor: alfa(color, 0.55), borderColor: alfa(color, 0.85),
        borderWidth: 1, borderRadius: 2, barPercentage: 1, categoryPercentage: 1, order: 3 }];
      const borde = 1.5 * Math.max(mediaSigma(vals).sigma, bw);
      const ejeMin = xMin ?? (pct ? Math.max(0, lo - borde) : lo >= 0 ? 0 : lo - bw / 2);
      const ejeMax = xMax ?? (pct ? hi + borde : hi + bw / 2);
      // KDE en la misma escala que las barras: % de datos o unidades (ponderada por disponibles).
      if (ops.kde) {
        const densidad = pct ? kde(vals, bw) : kde(pares.flatMap(([v, w]) => Array(w).fill(v)), bw).map(p => ({ x: p.x, y: p.y * total / 100 }));
        altura = v => interpolar(densidad, v);
        datasets.push(curva('Densidad (KDE)', densidad, { order: 2, tension: 0.4 }));
      }
      if (pct) {
        if (normal) datasets.push({ ...lineaNormal(curvaNormal(normal, bw, ejeMin, ejeMax)), order: 1 });
        plugins.push({
          id: 'conteos',
          afterDatasetsDraw(chart) {
            const meta = chart.getDatasetMeta(0), c = chart.ctx;
            if (meta.hidden) return;
            c.save(); c.font = negrita(fs); c.fillStyle = '#374151'; c.textAlign = 'center'; c.textBaseline = 'bottom';
            meta.data.forEach((b, i) => { if (bins[i].n) c.fillText(bins[i].n, b.x, b.y - 3); });
            c.restore();
          },
        });
      }
      tooltip = {
        title: ([i]) => !i ? '' : i.dataset.type === 'bar' ? `${adaptativo(i.raw.x - bw / 2)} – ${texto(i.raw.x + bw / 2)}` : texto(i.raw.x),
        label: i => !pct ? (i.dataset.type === 'bar' ? ` ${i.raw.n} unidades` : ` Densidad: ${i.raw.y.toFixed(1)} unidades`) : ` ${i.dataset.label}: ${i.raw.y.toFixed(2)}%${i.raw.n != null ? ` (${i.raw.n})` : ''}`,
      };
      const decimales = bw < 1 ? 2 : bw < 10 ? 1 : 0;
      scales = {
        x: { type: 'linear', min: ejeMin, max: ejeMax, offset: false, title: titulo(m.label), grid,
          // Una marca por borde de barra, no en números "redondos" que caen a mitad de una.
          afterBuildTicks: eje => { eje.ticks = Array.from({ length: n + 1 }, (_, k) => ({ value: lo + k * bw })); },
          ticks: { callback: v => v.toLocaleString('es-CL', { minimumFractionDigits: decimales, maximumFractionDigits: decimales }),
            autoSkip: true, autoSkipPadding: 12, maxRotation: pct ? 0 : 45, ...fuente(fs) } },
        y: { beginAtZero: true, min: yMin, max: yMax, grid, title: titulo(pct ? '% de datos' : 'Frecuencia (unidades)'),
          ticks: { callback: v => pct ? `${Math.round(v)}%` : v.toLocaleString('es-CL'), ...fuente(fs) } },
      };
    }
    const vertical = v => ({ xMin: v, xMax: v, ...(altura(v) != null && { yMax: altura(v) }) });
    for (const k of ops.marcas) {
      const v = k.tipo === 'pct' ? valorEnPercentil(vals, k.v) : k.v;
      annotations[k.tipo + k.v] = linea(vertical(v),
        k.tipo === 'pct' ? `P${k.v}: ${texto(v)}` : `${texto(v)} (P${pctDe(v).toFixed(1)})`, k.color, fs);
    }
    for (const { t, v } of propios) annotations[`mp${t.id}`] =
      linea(vertical(v), `P${Math.round(pctDe(v))}: ${texto(v)} (${t.nombre})`, ROJO, fs, { borderWidth: 2 });
  }

  if (normal && modo !== 'logn') plugins.push({
    id: 'statsNormal',
    afterDraw: ({ ctx, chartArea: a }) => {
      caja(ctx, [`μ = ${adaptativo(normal.mu)}   σ = ${adaptativo(normal.sigma)}`, `Ajuste R² = ${normal.r2.toFixed(3)}`],
        a.left + 8, a.top + 8, { fs, color: NARANJO });
    },
  });

  return {
    type, data: { datasets }, plugins,
    options: {
      parsing: false, events: EVENTOS,
      layout: { padding: { top: Math.max(24, fs * 2), right: Math.max(24, fs * 3), bottom: 12, left: Math.max(24, fs * 3) } },
      plugins: {
        legend: { display: type === 'line' || cfg.enPorcentaje || ops.kde, position: 'top', labels: fuente(fs) },
        tooltip: { mode: 'nearest', intersect: false, axis: 'x', callbacks: tooltip },
        annotation: { annotations },
      },
      scales,
    },
  };
}
