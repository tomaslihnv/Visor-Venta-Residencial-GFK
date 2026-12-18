// Única implementación de "copiar imagen" y "copiar tabla" (antes había 9
// copias de la primera y 4 de la segunda, con mejoras distintas en cada una).

/**
 * El gráfico en un canvas aparte, con margen. prop: 'auto' o ancho/alto; fondo: false = transparente;
 * pie: [{ label, value }] de filtros para escribir abajo. `escala` 4 para copiar, menos para la vista previa.
 */
export function imagenGrafico(chart, { prop, fondo = true, pie }, escala) {
  chart.stop(); // si aún se está animando, Chart.js posterga el cambio de tamaño y la imagen sale en blanco
  const { width, height } = chart;
  const dpr = chart.options.devicePixelRatio ?? window.devicePixelRatio;
  const anns = Object.values(chart.options.plugins?.annotation?.annotations ?? {}).filter(a => a?.label);
  const orig = anns.map(a => [a.label.xAdjust ?? 0, a.label.yAdjust ?? 0]);
  const area = { w: chart.chartArea.width, h: chart.chartArea.height };

  chart.options.devicePixelRatio = escala;
  chart.resize(width, prop === 'auto' ? height : Math.round(width / prop));
  // Las etiquetas movidas a mano se reubican en proporción al área del gráfico.
  const kx = chart.chartArea.width / area.w, ky = chart.chartArea.height / area.h;
  anns.forEach((a, i) => { a.label.xAdjust = orig[i][0] * kx; a.label.yAdjust = orig[i][1] * ky; });
  chart.update('none');

  const m = 16 * escala, alto = 16 * escala, src = chart.canvas, letra = `${11 * escala}px system-ui, sans-serif`;
  const out = document.createElement('canvas'), c = out.getContext('2d');
  const lineas = [];
  c.font = letra;
  for (const f of pie || []) {
    const t = `${f.label}: ${f.value}`, junto = lineas.length ? `${lineas.at(-1)}  ·  ${t}` : t;
    if (lineas.length && c.measureText(junto).width <= src.width) lineas[lineas.length - 1] = junto; else lineas.push(t);
  }
  out.width = src.width + m * 2; out.height = src.height + m * 2 + lineas.length * alto;
  if (fondo) { c.fillStyle = '#fff'; c.fillRect(0, 0, out.width, out.height); }
  c.drawImage(src, m, m);
  c.font = letra; c.fillStyle = '#64748b'; c.textBaseline = 'top';
  lineas.forEach((l, i) => c.fillText(l, m, m + src.height + i * alto + 6 * escala, src.width));

  anns.forEach((a, i) => { [a.label.xAdjust, a.label.yAdjust] = orig[i]; });
  chart.options.devicePixelRatio = dpr;
  chart.resize(width, height);
  chart.update('none');

  return out;
}

export function copiarImagen(canvas) {
  const blob = new Promise((ok, err) => canvas.toBlob(b => b ? ok(b) : err(new Error('No se pudo generar la imagen.'))));
  return navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

function estiloCelda(el) {
  const c = getComputedStyle(el);
  const s = [
    `font-family:'Roboto',Arial,sans-serif`, 'font-size:8pt', 'mso-font-size-alt:8', 'padding:3pt 7pt',
    'vertical-align:middle', 'white-space:nowrap', 'mso-wrap-style:none',
    `color:${c.color}`, `font-weight:${c.fontWeight}`, `text-align:${c.textAlign}`,
  ];
  if (c.backgroundColor !== 'rgba(0, 0, 0, 0)') s.push(`background-color:${c.backgroundColor}`);
  if (c.fontStyle === 'italic') s.push('font-style:italic');
  if (c.textTransform === 'uppercase') s.push('text-transform:uppercase');
  for (const lado of ['Top', 'Right', 'Bottom', 'Left'])
    if (parseFloat(c[`border${lado}Width`]) > 0)
      s.push(`border-${lado.toLowerCase()}:${c[`border${lado}Width`]} ${c[`border${lado}Style`]} ${c[`border${lado}Color`]}`);
  if (el.tagName === 'TD' && el.closest('tbody') && !parseFloat(c.borderBottomWidth)) s.push('border-bottom:1px solid #f1f5f9');
  return s.join(';');
}

/** Una <table> de la página como HTML con estilos en línea, para pegarla en PowerPoint/Excel tal como se ve. */
export function htmlTabla(table, notaHtml = '') {
  const clon = table.cloneNode(true);
  const dst = [...clon.querySelectorAll('th, td')];
  [...table.querySelectorAll('th, td')].forEach((src, i) => {
    const d = dst[i];
    d.setAttribute('style', estiloCelda(src));
    d.removeAttribute('class');
    d.setAttribute('nowrap', 'nowrap');
    if (src.closest('tr') === table.querySelector('tbody tr')) d.setAttribute('width', Math.ceil(src.getBoundingClientRect().width));
    // PowerPoint ignora font-size en <td>; en un <span> interno lo respeta.
    d.innerHTML = `<span style="font-size:8pt;font-family:'Roboto',Arial,sans-serif;">${d.innerHTML}</span>`;
  });
  clon.querySelectorAll('tr').forEach(tr => tr.removeAttribute('class'));
  clon.removeAttribute('class');
  clon.setAttribute('style', `border-collapse:collapse;font-family:'Roboto',Arial,sans-serif;font-size:8pt;`);
  return clon.outerHTML + notaHtml;
}

/** estilo: 'diseno' (tal cual) | 'simple' (sin colores) | 'datos' (sin formato). Espera estilos en línea con la letra en 8pt. */
export function formatearTabla(html, { estilo, fs }) {
  if (estilo === 'datos') return '<style>td, th { border: 1px solid #d4d4d4; padding: 2px 8px; font: 12px system-ui; white-space: nowrap; }</style>'
    + html.replace(/ (style|width)="[^"]*"/g, '').replace('<table', '<table style="border-collapse:collapse"');
  const t = html.replaceAll('font-size:8pt', `font-size:${fs}pt`).replaceAll('mso-font-size-alt:8', `mso-font-size-alt:${fs}`);
  return estilo !== 'simple' ? t : t.replace(/(<t[dh]\b[^>]*? style=")([^"]*)/g, (_, antes, css) =>
    `${antes}${css.split(';').filter(x => x && !/^\s*(background|color|border|font-style)/.test(x)).join(';')};color:#111;border-bottom:1px solid #cbd5e1`);
}

/** Filas separadas por tabulaciones; una celda combinada ocupa el lugar de todas las que cubre. */
function soloTexto(html) {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  return [...body.querySelectorAll('tr')].map(tr => [...tr.cells].map(c => c.textContent.trim() + '\t'.repeat(c.colSpan - 1)).join('\t')).join('\n');
}

export function copiarTabla(html, ops) {
  if (ops.estilo === 'datos') return navigator.clipboard.writeText(soloTexto(html));
  const doc = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>${formatearTabla(html, ops)}</body></html>`;
  return navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([doc], { type: 'text/html' }) })]);
}
