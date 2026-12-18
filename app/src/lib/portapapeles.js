// Única implementación de "copiar imagen" y "copiar tabla" (antes había 9
// copias de la primera y 4 de la segunda, con mejoras distintas en cada una).

/** Copia el gráfico como PNG 4×, con margen blanco y la proporción pedida ('auto' o ancho/alto). */
export function copiarGrafico(chart, proporcion) {
  const { width, height } = chart;
  const dpr = chart.options.devicePixelRatio ?? window.devicePixelRatio;
  const anns = Object.values(chart.options.plugins?.annotation?.annotations ?? {}).filter(a => a?.label);
  const orig = anns.map(a => [a.label.xAdjust ?? 0, a.label.yAdjust ?? 0]);
  const area = { w: chart.chartArea.width, h: chart.chartArea.height };

  chart.options.devicePixelRatio = 4;
  chart.resize(width, proporcion === 'auto' ? height : Math.round(width / proporcion));
  // Las etiquetas movidas a mano se reubican en proporción al área del gráfico.
  const kx = chart.chartArea.width / area.w, ky = chart.chartArea.height / area.h;
  anns.forEach((a, i) => { a.label.xAdjust = orig[i][0] * kx; a.label.yAdjust = orig[i][1] * ky; });
  chart.update('none');

  const m = 64, src = chart.canvas;
  const out = document.createElement('canvas');
  out.width = src.width + m * 2; out.height = src.height + m * 2;
  const c = out.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, out.width, out.height);
  c.drawImage(src, m, m);

  anns.forEach((a, i) => { [a.label.xAdjust, a.label.yAdjust] = orig[i]; });
  chart.options.devicePixelRatio = dpr;
  chart.resize(width, height);
  chart.update('none');

  const blob = new Promise((ok, err) => out.toBlob(b => b ? ok(b) : err(new Error('No se pudo generar la imagen.'))));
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

/** Copia una <table> con estilos en línea, para pegarla en PowerPoint/Excel tal como se ve. */
export function copiarTabla(table, notaHtml = '') {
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
  return copiarHtml(clon.outerHTML + notaHtml);
}

export function copiarHtml(cuerpo) {
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>${cuerpo}</body></html>`;
  return navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }) })]);
}
