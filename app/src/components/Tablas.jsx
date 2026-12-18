import { useMemo, useRef, useState } from 'react';
import { calcularComparativa, soloStudio, tipoDelProyecto } from '../lib/comparativa.js';
import { csv } from '../lib/excel.js';
import { htmlTabla } from '../lib/portapapeles.js';
import { descargar, dec, fmt, plural } from '../lib/util.js';
import { BotonCopiarTabla } from './Copiar.jsx';
import { Icono } from './Icono.jsx';
import { Th, useOpciones } from './ui.jsx';

/** Nota al pie de la tabla copiada: con qué corte se calculó la velocidad de venta. */
function notaVelocidad(umbral) {
  const corte = umbral >= 100 ? 'hasta agotar su stock' : `hasta que se vendió el ${umbral}% de su stock (quedando ${100 - umbral}% disponible)`;
  return `<p style="font-family:'Roboto',Arial,sans-serif;font-size:7pt;color:#6b7280;margin:4px 0 0;">* Vel. Venta: promedio de unidades vendidas por mes de cada tipología, desde su inicio de venta ${corte}, o hasta la fecha si aún no llega a ese punto. Vel. Venta Proyecto: promedio ponderado por stock de cada tipología.</p>`;
}

function Vs({ mp, prom, className }) {
  if (mp == null || !prom) return <td className={className}>—</td>;
  const p = Math.round((mp - prom) / prom * 100);
  return <td className={`${className} ${p > 0 ? 'vs-pos' : p < 0 ? 'vs-neg' : 'vs-zero'}`}><strong>{p >= 0 ? '+' : ''}{p}%</strong></td>;
}

export function Resumen({ ctx, F, umbral, setUmbral }) {
  const tabla = useRef(), { filas, columns, cols, visor, mp, orden } = ctx;
  const t = useMemo(() => calcularComparativa(filas, columns, cols, visor, orden), [filas, columns, cols, visor, orden]);
  const conApi = ctx.entidades.length > 0 && !!cols.vel; // solo Venta mide velocidad
  const bloques = t.tipos.length ? t.tipos : [null];
  const propio = bloques.map(b => b ? tipoDelProyecto(mp, b, F) : mp.tipologias[0]);
  const clase = m => `comp-num${m === 0 ? ' comp-sep' : ''}`;
  const val = (v, f) => v == null ? '—' : f(v);
  const numerado = orden.size > 0 && !visor.comparativa.por;

  return (
    <>
      <div className="panel-toolbar">
        {conApi ? <div className="vel-umbral" title="La velocidad de venta de cada tipología se calcula desde su inicio de ventas hasta que se vende este % de su stock (o hasta hoy si aún no llega). 100% = hasta agotar.">
          <label htmlFor="umbral">Vel. Venta hasta</label>
          <span className="vel-umbral-field">
            <input id="umbral" type="number" min="1" max="100" key={umbral} defaultValue={umbral}
              onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
              onBlur={e => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= 100) setUmbral(v); else e.target.value = umbral; }} />
            <span className="vel-umbral-suffix">%</span>
          </span>
          <span className="vel-umbral-text">vendido</span>
        </div> : <div />}
        <BotonCopiarTabla html={() => htmlTabla(tabla.current, conApi ? notaVelocidad(umbral) : '')} />
      </div>
      <div className="comp-container"><div className="comp-wrap">
        <table className="comp-table" ref={tabla}>
          <thead>
            <tr className="comp-head-top">
              <th className="comp-th-section" colSpan={1 + numerado + t.info.length} />
              {bloques.map(b => <th key={b} colSpan={t.metricas.length} className="comp-th-tipo">{!b ? 'Indicadores' : b === '1D' && soloStudio(F) ? 'S' : b}</th>)}
            </tr>
            <tr className="comp-head-sub">
              {numerado && <th className="comp-th-num">N°</th>}
              <th className="comp-th-label">{t.por}</th>
              {t.info.map(i => <Th key={i.label} ayuda={i.ayuda} className={`comp-th-label${i.texto ? '' : ' comp-num'}`}>{i.label}</Th>)}
              {bloques.map(b => t.metricas.map((m, k) => <Th key={b + m.label} ayuda={m.ayuda} className={`comp-th-metric ${clase(k)}`}>{m.label}</Th>))}
            </tr>
          </thead>
          <tbody>
            {t.proyectos.map(p => (
              <tr key={p.nombre}>
                {numerado && <td className="comp-num comp-map-num">{orden.get(p.nombre) ?? '—'}</td>}
                <td className="comp-edificio">{p.nombre}</td>
                {t.info.map((i, k) => <td key={k} className={i.texto ? '' : 'comp-num'}>{i.texto ? p.info[k] || '—' : val(p.info[k], i.fmt)}</td>)}
                {p.bloques.map((b, j) => b.map((v, k) => <td key={`${j}-${k}`} className={clase(k)}>{val(v, t.metricas[k].fmt)}</td>))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="comp-promedio">
              {numerado && <td />}
              <td><strong>Promedio</strong></td>
              {t.info.map((i, k) => <td key={k} className="comp-num"><strong>{i.texto || i.sinPromedio ? '' : val(t.promInfo[k], i.fmt)}</strong></td>)}
              {t.promBloques.map((b, j) => b.map((v, k) => <td key={`${j}-${k}`} className={clase(k)}><strong>{val(v, t.metricas[k].fmt)}</strong></td>))}
            </tr>
            {mp.inComp && mp.nombre && <>
              <tr className="comp-situ">
                {numerado && <td />}
                <td className="comp-edificio"><strong>{mp.nombre}</strong></td>
                {t.info.map((_, k) => <td key={k} />)}
                {propio.map((tp, j) => t.metricas.map((m, k) => <td key={`${j}-${k}`} className={clase(k)}>{val(tp && m.mp?.(tp), m.fmt)}</td>))}
              </tr>
              <tr className="comp-situ-vs">
                {numerado && <td />}
                <td className="situ-vs-label"><em>{mp.nombre} vs Promedio</em></td>
                {t.info.map((_, k) => <td key={k} />)}
                {propio.map((tp, j) => t.metricas.map((m, k) => <Vs key={`${j}-${k}`} className={clase(k)} mp={tp && m.mp?.(tp)} prom={t.promBloques[j][k]} />))}
              </tr>
            </>}
          </tfoot>
        </table>
      </div></div>
    </>
  );
}

const vacio = v => v == null || v === '';

export function Datos({ ctx, search, setSearch }) {
  const { filas, visor } = ctx;
  const [{ col, asc, porPag }, set] = useOpciones('datos', { col: null, asc: true, porPag: 50 });
  const [pagina, setPagina] = useState(0);
  const columnas = ctx.columns.filter(c => !c.name.startsWith('__') && !visor.tabla.ocultas.includes(c.name));
  const ordenadas = useMemo(() => {
    const c = ctx.columns.find(x => x.name === col);
    if (!c) return filas;
    const s = asc ? 1 : -1;
    return [...filas].sort((a, b) => {
      const x = a[col], y = b[col];
      if (vacio(x) || vacio(y)) return vacio(x) - vacio(y); // los vacíos, siempre al final
      return s * (c.type === 'number' ? Number(x) - Number(y) : String(x).localeCompare(String(y), 'es', { numeric: true }));
    });
  }, [filas, ctx.columns, col, asc]);
  const total = Math.max(1, Math.ceil(filas.length / porPag)), pag = Math.min(pagina, total - 1);

  const celda = (c, v) => c.name === 'Link' && /^https?:\/\//.test(v)
    ? <td key={c.name}><a href={v} target="_blank" rel="noopener noreferrer" className="table-link">Ver</a></td>
    : <td key={c.name} className={c.type === 'number' ? 'num' : ''}>{v instanceof Date ? v.toLocaleDateString('es-CL') : fmt(v)}</td>;

  return (
    <>
      <div className="panel-toolbar">
        <input id="buscar-tabla" type="search" placeholder="Buscar en la tabla…" aria-label="Buscar en la tabla" value={search} onChange={e => setSearch(e.target.value)} />
        <div className="toolbar-right">
          <span className="muted">{plural(filas.length, 'fila')}</span>
          <button type="button" className="primary-btn" disabled={!filas.length}
            onClick={() => descargar(csv(ctx.columns.map(c => c.name), filas), `datos_filtrados_${Date.now()}.csv`, 'text/csv;charset=utf-8')}><Icono n="bajar" /> Exportar CSV</button>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr>{columnas.map(c => {
            const activa = c.name === col;
            return <Th key={c.name} ayuda={visor.tabla.ayudas[c.name]} className={activa ? `sort-${asc ? 'asc' : 'desc'}` : ''} aria-sort={activa ? (asc ? 'ascending' : 'descending') : undefined}
              onClick={() => { set({ col: c.name, asc: activa ? !asc : true }); setPagina(0); }}>{c.name}<span className="sort-arrow">{activa ? (asc ? '▲' : '▼') : '↕'}</span></Th>;
          })}</tr></thead>
          <tbody>{ordenadas.slice(pag * porPag, (pag + 1) * porPag).map((r, i) => <tr key={i}>{columnas.map(c => celda(c, r[c.name]))}</tr>)}</tbody>
        </table>
      </div>
      <div className="pagination">
        <button type="button" disabled={pag === 0} onClick={() => setPagina(pag - 1)}>‹ Anterior</button>
        <span>Página {dec(pag + 1, 0)} de {dec(total, 0)}</span>
        <button type="button" disabled={pag >= total - 1} onClick={() => setPagina(pag + 1)}>Siguiente ›</button>
        <select aria-label="Filas por página" value={porPag} onChange={e => { set({ porPag: Number(e.target.value) }); setPagina(0); }}>{[25, 50, 100, 250].map(n => <option key={n}>{n}</option>)}</select>
      </div>
    </>
  );
}
