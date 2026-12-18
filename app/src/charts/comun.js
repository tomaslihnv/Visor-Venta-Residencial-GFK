import Chart from 'chart.js/auto';
import anotaciones from 'chartjs-plugin-annotation';
Chart.register(anotaciones);
export { Chart };

export const ROJO = '#ef4444', NARANJO = '#f97316';
export const COLOR_MP = '#96323C', COLOR_BARRA = '#DDE0E3';
export const PALETA = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4',
  '#ec4899', '#84cc16', '#f97316', '#6366f1', '#14b8a6', '#a855f7'];
export const PROPORCIONES = [['auto', 'Auto'], ['1.78', '16:9'], ['1.33', '4:3'], ['1', '1:1']];

export const alfa = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');
export const negrita = fs => `bold ${fs}px system-ui, sans-serif`;
export const fuente = fs => ({ font: { size: fs } });

/** '12,5' o '12.5' → 12.5; vacío o inválido → undefined (Chart.js ajusta solo). */
export function limite(s) {
  const v = parseFloat(String(s ?? '').replace(',', '.'));
  return isNaN(v) ? undefined : v;
}
export function rango(min, max) {
  const a = limite(min), b = limite(max);
  return a != null && b != null && a > b ? [b, a] : [a, b]; // invertidos: se ordenan
}

/** Línea de referencia con etiqueta (marcadores, Mi Proyecto, promedio). */
export function linea(coords, texto, color, fs, extra = {}) {
  return {
    type: 'line', ...coords,
    borderColor: color, borderWidth: 1.5, borderDash: [6, 4], ...extra,
    label: {
      content: texto, display: true, position: 'start', clip: false, color,
      backgroundColor: 'rgba(255,255,255,0.92)', padding: { x: 4, y: 2 },
      font: { size: fs, weight: 'bold' }, ...extra.label,
    },
  };
}

/** Caja con texto dibujada sobre el canvas. Devuelve su rectángulo. */
export function caja(c, lineas, x, y, { fs, color, borde = color, derecha }) {
  c.save();
  c.font = negrita(fs);
  const pad = 5, alto = fs + 4;
  const w = Math.max(...lineas.map(l => c.measureText(l).width)) + pad * 2, h = lineas.length * alto + pad * 2;
  const x0 = derecha ? x - w : x;
  c.setLineDash([]);
  c.fillStyle = 'rgba(255,255,255,0.94)'; c.fillRect(x0, y, w, h);
  if (borde) { c.strokeStyle = borde; c.lineWidth = 1; c.strokeRect(x0, y, w, h); }
  c.fillStyle = color; c.textAlign = 'left'; c.textBaseline = 'top';
  lineas.forEach((l, i) => c.fillText(l, x0 + pad, y + pad + 2 + i * alto));
  c.restore();
  return { x: x0, y, w, h };
}

/** Proporción y tamaño de letra usados, para poder repetir el mismo gráfico después. */
export const marcaAjustes = (fs, prop) => ({
  id: 'marcaAjustes',
  afterDraw({ ctx, chartArea: { right, top } }) {
    ctx.save();
    ctx.font = '10px system-ui, sans-serif'; ctx.fillStyle = '#c8c8c8';
    ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(`${PROPORCIONES.find(([v]) => v === prop)[1]} · ${fs}px`, right - 2, top + 4);
    ctx.restore();
  },
});

// ── Arrastre sobre el gráfico ──
// Chart.js reenvía a los plugins cualquier evento del canvas listado en
// options.events, así no hay que agregar ni quitar listeners a mano.
export const EVENTOS = ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove', 'mousedown', 'mouseup'];

/**
 * grupos: [{ tocar(chart, x, y) → objetivo|null, mover(chart, objetivo, x, y) }]
 * en orden de prioridad. Un solo plugin para todos, porque comparten el cursor.
 */
export function arrastre(...grupos) {
  let activo = null;
  const buscar = (chart, x, y) => {
    for (const g of grupos) { const o = g.tocar(chart, x, y); if (o) return { g, o }; }
    return null;
  };
  return {
    id: 'arrastre',
    beforeEvent(chart, { event: { x, y, native } }) {
      const tipo = native?.type;
      if (tipo === 'mousedown') {
        activo = buscar(chart, x, y);
        if (activo) { native.preventDefault(); chart.canvas.style.cursor = 'grabbing'; return false; }
      } else if (activo && (tipo === 'mouseup' || tipo === 'mouseout')) {
        activo = null; chart.canvas.style.cursor = '';
      } else if (tipo === 'mousemove') {
        if (activo) { activo.g.mover(chart, activo.o, x, y); chart.update('none'); return false; }
        chart.canvas.style.cursor = buscar(chart, x, y) ? 'grab' : '';
      }
    },
  };
}

/** Permite mover con el mouse las etiquetas de las líneas de referencia. */
export const etiquetas = {
  tocar(chart, x, y) {
    const { x: sx, y: sy } = chart.scales;
    for (const a of Object.values(chart.config.options.plugins.annotation?.annotations ?? {})) {
      const vertical = a.xMin != null && a.xMin === a.xMax;
      // La etiqueta nace en el inicio de la línea: arriba si es vertical, a la izquierda si es horizontal.
      const ax = vertical ? sx.getPixelForValue(a.xMin) : sx.left;
      const ay = !vertical ? sy.getPixelForValue(a.yMin) : a.yMax != null ? sy.getPixelForValue(a.yMax) : sy.top;
      const { label } = a, c = chart.ctx, fs = label.font.size;
      c.save(); c.font = negrita(fs);
      const w = c.measureText(label.content).width + 8;
      c.restore();
      const ox = label.xAdjust ?? 0, oy = label.yAdjust ?? 0;
      const cx = ax + ox + (vertical ? 0 : w / 2), cy = ay + oy + (vertical ? fs : 0);
      if (Math.abs(x - cx) < w / 2 + 6 && Math.abs(y - cy) < fs + 6) return { label, dx: ox - x, dy: oy - y };
    }
    return null;
  },
  mover(_, { label, dx, dy }, x, y) { label.xAdjust = x + dx; label.yAdjust = y + dy; },
};
