import { mediana, medianaPonderada } from '../lib/estadistica.js';
import { findCol, num, promedioPonderado } from '../lib/util.js';
import { COLOR_BARRA, COLOR_MP, ROJO, caja, fuente, marcaAjustes, negrita, rango } from './comun.js';

/** Barras por proyecto, o por ops.grupo si el visor permite agrupar por otra columna. ops: { metrica, fs, prop, mediana, vertical, yMin, yMax } */
export function graficoProyectos({ filas, columns, cols, visor, mp, mpTipos }, ops) {
  const m = visor.proyectos.find(x => x.id === ops.metrica);
  const cuenta = m.agg === 'cuenta', suma = m.agg === 'suma';
  const col = cuenta ? null : findCol(columns, m.cands, true);
  const por = ops.grupo ? findCol(columns, [ops.grupo]) : cols.proy;
  if (!por || (!cuenta && !col)) return null;

  const grupos = new Map(), stock = new Map();
  for (const r of filas) {
    const p = String(r[por] ?? '').trim(), v = cuenta ? 1 : visor.num(r[col]);
    if (p && visor.medianaPorStock) stock.set(p, (stock.get(p) ?? 0) + (num(r[cols.stock]) || 0));
    if (!p || isNaN(v)) continue;
    if (!grupos.has(p)) grupos.set(p, []);
    grupos.get(p).push([v, Number(r[cols.peso]) || 1]);
  }
  const barras = [...grupos].map(([nombre, pares]) => ({
    nombre, v: cuenta || suma ? pares.reduce((s, [v]) => s + v, 0) : promedioPonderado(pares),
  }));
  const med = !ops.mediana ? null // sin incluir Mi Proyecto
    : visor.medianaPorStock && cols.stock ? medianaPonderada(barras.map(b => [b.v, stock.get(b.nombre)])) : mediana(barras.map(b => b.v));

  let mpVal = null;
  if (mp.inProy && mp.nombre && (m.mp || m.mpProyecto)) {
    mpVal = m.mpProyecto ? m.mpProyecto(mp)
      : suma ? mpTipos.reduce((s, t) => s + (m.mp(t) ?? 0), 0) || null
        : promedioPonderado(mpTipos.map(t => [m.mp(t), Number(t.cantidad) || 0]));
    if (mpVal != null) barras.push({ nombre: mp.nombre, v: mpVal, mp: true });
  }
  barras.sort((a, b) => b.v - a.v);
  if (!barras.length) return null;

  const { fs } = ops, [min, max] = rango(ops.yMin, ops.yMax);
  return {
    type: 'bar',
    data: {
      labels: barras.map(b => b.nombre),
      datasets: [{ label: m.label, data: barras.map(b => b.v), borderRadius: 3,
        backgroundColor: barras.map(b => b.mp ? COLOR_MP : COLOR_BARRA) }],
    },
    options: {
      layout: { padding: { top: 40, right: 20, bottom: 12, left: 12 } },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: i => ` ${m.fmt(i.raw)}` } } },
      scales: {
        x: { ticks: { maxRotation: ops.vertical ? 90 : 45, minRotation: ops.vertical ? 90 : 30, ...fuente(fs) }, grid: { display: false } },
        y: { beginAtZero: true, min, max, ticks: { callback: v => m.fmt(v), ...fuente(fs) }, grid: { display: false } },
      },
    },
    plugins: [{
      id: 'valores',
      afterDatasetsDraw(chart) {
        const c = chart.ctx;
        c.save();
        c.font = negrita(fs); c.textAlign = 'center'; c.textBaseline = 'bottom';
        chart.getDatasetMeta(0).data.forEach((b, i) => {
          c.fillStyle = barras[i].mp ? COLOR_MP : '#374151';
          c.fillText(m.fmt(barras[i].v), b.x, b.y - 3);
        });
        c.font = `${fs}px system-ui, sans-serif`; c.fillStyle = '#666'; c.textAlign = 'left';
        c.fillText(m.label, 4, Math.max(chart.chartArea.top - 22, fs + 4));
        c.restore();
      },
    }, {
      id: 'mediana',
      afterDraw(chart) {
        if (med == null) return;
        const { ctx: c, chartArea: a, scales } = chart, y = scales.y.getPixelForValue(med);
        if (y < a.top || y > a.bottom) return;
        const lineas = [`Mediana${visor.medianaPorStock && cols.stock ? ' (por stock)' : ''}: ${m.fmt(med)} ${m.unidad}`.trim()];
        if (mpVal > 0 && med !== mpVal) {
          const d = (med - mpVal) / mpVal * 100;
          lineas.push(`(${Math.round(Math.abs(d))}% ${d > 0 ? 'mayor' : 'menor'} al proyecto)`);
        }
        const r = caja(c, lineas, a.right, y - (lineas.length * (fs + 4) + 10) / 2, { fs, color: ROJO, borde: null, derecha: true });
        c.save();
        c.setLineDash([6, 4]); c.strokeStyle = ROJO; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(a.left, y); c.lineTo(r.x - 4, y); c.stroke();
        c.restore();
      },
    }, marcaAjustes(fs, ops.prop)],
  };
}
