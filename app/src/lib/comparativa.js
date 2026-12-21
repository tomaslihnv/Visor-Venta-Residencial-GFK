import { findCol, fmtTipo, num, ordenTipologia, promedio } from './util.js';

/**
 * Tabla resumen: una fila por proyecto, con columnas generales (cfg.info) y un
 * bloque de métricas por tipología (cfg.metricas). Devuelve números; el
 * componente solo los dibuja. Con cfg.por las filas son otra columna (ej. submercado).
 */
export function calcularComparativa(filas, columns, cols, visor, ordenMapa) {
  const cfg = visor.comparativa;
  const tipoDe = r => visor.tipoDe(r[cols.tipo]);
  const tipos = cols.tipo ? [...new Set(filas.map(tipoDe).filter(Boolean))].sort(ordenTipologia) : [];
  const metricas = cfg.metricas.map(m => ({ ...m, col: findCol(columns, m.cands) })).filter(m => m.col);
  const info = cfg.info.filter(i => !i.rol || cols[i.rol]);
  const sumar = vs => { const n = vs.map(num).filter(v => !isNaN(v)); return n.length ? n.reduce((a, b) => a + b, 0) : null; };
  const medir = fs => metricas.map(m => { const vs = fs.map(r => r[m.col]); return m.agg === 'suma' ? sumar(vs) : promedio(vs.map(visor.num)); });

  const por = cfg.por ? findCol(columns, cfg.por) : cols.proy;
  const grupos = Map.groupBy(filas, r => String(r[por] ?? '').trim());
  grupos.delete('');
  const proyectos = [...grupos].map(([nombre, fs]) => ({
    nombre,
    info: info.map(i => i.texto ? String(fs[0][cols[i.rol]] ?? '') : i.valor(fs, cols)),
    // Sin columna de tipología, un único bloque con todas las filas.
    bloques: tipos.length ? tipos.map(t => medir(fs.filter(r => tipoDe(r) === t))) : [medir(fs)],
  }));
  if (cfg.por) proyectos.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  else if (ordenMapa.size) proyectos.sort((a, b) => (ordenMapa.get(a.nombre) ?? 1e9) - (ordenMapa.get(b.nombre) ?? 1e9));

  // El promedio de mercado es el promedio de los proyectos, no de las filas.
  return {
    por, tipos, info, metricas, proyectos,
    promInfo: info.map((c, i) => c.texto || c.sinPromedio ? null : promedio(proyectos.map(p => p.info[i]))),
    promBloques: (tipos.length ? tipos : [null]).map((_, t) =>
      metricas.map((_, m) => promedio(proyectos.map(p => visor.num(p.bloques[t][m]))))),
  };
}

// ── Cruce entre las tipologías de los datos y las de Mi Proyecto ──
// Los datos de Venta traen los studios como 1D. Si el usuario filtra solo por
// 'S', las filas 1D representan studios y se comparan contra la 'S' del proyecto.
export const soloStudio = F => {
  const sel = F.multi.tipologia ?? [];
  return sel.includes('S') && !sel.some(t => fmtTipo(t) === '1D');
};

export function tipoDelProyecto(mp, tipo, F) {
  const buscar = n => mp.tipologias.find(t => fmtTipo(t.nombre).toUpperCase() === String(n).toUpperCase());
  return (tipo === '1D' && soloStudio(F) && buscar('S')) || buscar(tipo);
}

/** Tipologías de Mi Proyecto que corresponde mostrar según el filtro de tipología activo. */
export function tiposVisibles(mp, F, filas, cols, visor) {
  const sel = F.multi[visor.claveTipo ?? 'tipologia'] ?? [];
  const presentes = new Set(sel.length || !cols.tipo ? [] : filas.map(r => visor.tipoDe(r[cols.tipo])));
  return mp.tipologias.filter(t => {
    if (!t.nombre) return false;
    if (sel.length) return sel.some(s => s === t.nombre || (s !== 'S' && visor.tipoDe(s) === visor.tipoDe(t.nombre)));
    return !cols.tipo || presentes.has(visor.tipoDe(t.nombre)) || (t.nombre === 'S' && presentes.has('1D'));
  });
}
