import { regresion } from '../lib/estadistica.js';
import { dec, findCol } from '../lib/util.js';
import { EVENTOS, PALETA, ROJO, arrastre, caja, etiquetas, fuente, linea, marcaAjustes } from './comun.js';

/**
 * Una métrica contra otra (normalmente superficie vs precio), un punto por fila.
 * ops: { x, y, tipo, fs, prop, tendencia, prediccion, promedio, resumen, marcas: [valor en X], triangulo: {pos} }
 */
export function graficoDispersion({ filas, columns, cols, visor, mp, mpTipos }, ops) {
  const cfg = visor.dispersion, mx = cfg.x.find(x => x.id === ops.x), my = cfg.y.find(y => y.id === ops.y);
  const cx = findCol(columns, mx.cands, true), cy = findCol(columns, my.cands, true);
  if (!cx || !cy) return null;
  const cg = cfg.grupo ? findCol(columns, cfg.grupo) : null;
  const { fs } = ops, enX = v => `${v.toLocaleString('es-CL')} ${mx.unidad}`, texto = v => `${my.fmt(v)} ${my.unidad}`;

  const series = new Map(), puntos = [];
  const visibles = ops.tipo ? filas.filter(r => visor.tipoDe(r[cols.tipo]) === ops.tipo) : filas;
  for (const r of visibles) {
    const x = Number(r[cx]), y = Number(r[cy]);
    if (!(x > 0 && y > 0)) continue;
    const s = cg ? String(r[cg] || '—').trim() : 'Muestras';
    const p = { x, y, label: String(r[cols.proy] ?? '—') };
    if (!series.has(s)) series.set(s, []);
    series.get(s).push(p); puntos.push(p);
  }
  if (!puntos.length) return null;

  const propios = !mp.inSvp ? [] : mpTipos
    .filter(t => !ops.tipo || t.nombre === ops.tipo)
    .map(t => ({ x: mx.mp?.(t), y: my.mp?.(t), label: `${mp.nombre || 'Mi Proyecto'} ${t.nombre}`, nombre: t.nombre }))
    .filter(p => p.x != null && p.y != null);

  const datasets = [...series].sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true })).map(([label, data], i) => ({
    label, data, backgroundColor: PALETA[i % PALETA.length] + 'AA', borderColor: PALETA[i % PALETA.length],
    borderWidth: 1, pointRadius: 5, pointHoverRadius: 7,
  }));
  if (propios.length) datasets.unshift({
    label: mp.nombre || 'Mi Proyecto', data: propios, backgroundColor: '#1e293b', borderColor: '#1e293b',
    borderWidth: 2, pointRadius: 7, pointHoverRadius: 9,
  });

  let x0 = Infinity, x1 = -Infinity;
  for (const p of puntos) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); }
  const reg = ops.tendencia && puntos.length >= 3 ? regresion(puntos) : null;
  const recta = x => reg.m * x + reg.b;
  if (reg) datasets.push({
    label: `Tendencia  (R² = ${dec(reg.r2, 2)},  R² aj. = ${dec(reg.r2adj, 2)})`,
    data: [{ x: x0, y: recta(x0) }, { x: x1, y: recta(x1) }],
    showLine: true, borderColor: 'rgba(30,58,95,0.75)', backgroundColor: 'transparent',
    borderWidth: 2, borderDash: [7, 4], pointRadius: 0, order: -1,
  });

  const annotations = {};
  if (ops.promedio) {
    const prom = puntos.reduce((s, p) => s + p.y, 0) / puntos.length;
    annotations.prom = linea({ yMin: prom, yMax: prom }, `Prom.: ${texto(prom)}`, ROJO, fs);
  }
  for (const m2 of ops.marcas) {
    annotations[`v${m2}`] = linea({ xMin: m2, xMax: m2, ...(reg && { yMax: recta(m2) }) }, enX(m2), ROJO, fs, { label: { xAdjust: 4 } });
    if (reg) annotations[`h${m2}`] = linea({ yMin: recta(m2), yMax: recta(m2), xMax: m2 }, texto(recta(m2)), ROJO, fs, { label: { yAdjust: -10 } });
  }

  // Triángulo de pendiente: se arrastra a lo largo de la recta.
  let zona = null;
  const triangulo = {
    id: 'triangulo',
    afterDraw({ ctx: c, scales: { x: sx, y: sy }, chartArea: a }) {
      zona = null;
      if (!reg || x1 === x0) return;
      const xa = x0 + (x1 - x0) * ops.triangulo.pos, xb = xa + (x1 - x0) * 0.14;
      const pa = sx.getPixelForValue(xa), pb = sx.getPixelForValue(xb);
      const ya = sy.getPixelForValue(recta(xa)), yb = sy.getPixelForValue(recta(xb));
      if (pa < a.left || pb > a.right || Math.min(ya, yb) < a.top || Math.max(ya, yb) > a.bottom) return;
      c.save();
      c.beginPath(); c.moveTo(pa, ya); c.lineTo(pb, ya); c.lineTo(pb, yb); c.closePath();
      c.fillStyle = 'rgba(30,58,95,0.10)'; c.fill();
      c.strokeStyle = 'rgba(30,58,95,0.35)'; c.stroke();
      const yc = ya + (yb > ya ? -22 : 22);
      c.beginPath(); c.moveTo(pb, ya); c.lineTo(pb + 20, yc);
      c.setLineDash([3, 3]); c.strokeStyle = '#9ca3af'; c.stroke();
      c.restore();
      const t = `+1 ${mx.unidad}  →  ${reg.m >= 0 ? '+' : ''}${Math.abs(reg.m) < 0.1 ? reg.m.toLocaleString('es-CL', { maximumSignificantDigits: 2 }) : dec(reg.m, 2)} ${my.unidad}`;
      const r = caja(c, [t], pb + 24, yc - (fs + 14) / 2, { fs, color: '#1e3a5f', borde: '#d1d5db' });
      zona = { x: pa, y: Math.min(ya, yb, r.y), r: r.x + r.w, b: Math.max(ya, yb, r.y + r.h) };
    },
  };
  const moverTriangulo = {
    tocar: (_, x, y) => zona && x >= zona.x && x <= zona.r && y >= zona.y && y <= zona.b,
    mover: (chart, _, x) => {
      ops.triangulo.pos = Math.max(0.02, Math.min(0.78, (chart.scales.x.getValueForPixel(x) - x0) / (x1 - x0)));
    },
  };

  const prediccion = {
    id: 'prediccion',
    afterDraw({ ctx: c, scales: { x: sx, y: sy }, chartArea: a }) {
      if (!reg || !ops.prediccion) return;
      for (const p of propios) {
        const px = sx.getPixelForValue(p.x), py = sy.getPixelForValue(recta(p.x));
        if (px < a.left || px > a.right || py < a.top || py > a.bottom) continue;
        c.save();
        c.setLineDash([4, 3]); c.strokeStyle = '#64748b'; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(px, Math.min(Math.max(sy.getPixelForValue(p.y), a.top), a.bottom)); c.lineTo(px, py); c.stroke();
        c.setLineDash([]); c.strokeStyle = ROJO; c.lineWidth = 2;
        c.beginPath(); c.moveTo(px - 5, py - 5); c.lineTo(px + 5, py + 5); c.moveTo(px + 5, py - 5); c.lineTo(px - 5, py + 5); c.stroke();
        c.restore();
        const derecha = px + 160 > a.right;
        caja(c, [`${p.nombre}: ${texto(recta(p.x))}`], px + (derecha ? -10 : 10), py - (fs + 14) / 2, { fs, color: ROJO, derecha });
      }
    },
  };

  const cuadro = {
    id: 'cuadro',
    afterDraw({ ctx: c, chartArea: a }) { if (cfg.resumen && ops.resumen) caja(c, cfg.resumen(visibles, columns), a.left + 8, a.top + 8, { fs, color: '#1e3a5f', borde: '#cbd5e1' }); },
  };

  const eje = text => ({ title: { display: true, text, ...fuente(fs) }, ticks: { callback: v => v.toLocaleString('es-CL'), ...fuente(fs) } });
  return {
    type: 'scatter',
    data: { datasets },
    plugins: [prediccion, triangulo, cuadro, arrastre(moverTriangulo, etiquetas), marcaAjustes(fs, ops.prop)],
    options: {
      events: EVENTOS,
      plugins: {
        legend: { position: 'top', labels: fuente(fs) },
        tooltip: { filter: i => !i.dataset.showLine, callbacks: {
          label: ({ raw: d }) => `${d.label}: ${enX(d.x)} · ${texto(d.y)}` } },
        annotation: { annotations },
      },
      scales: { x: eje(mx.label), y: eje(my.label) },
    },
  };
}
