import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { dentro } from '../lib/geo.js';
import { dec, entero, esc, findCol, ordenTipologia, plural, promedio } from '../lib/util.js';
import { comoBoton, useDeshacer, useEscape } from '../lib/teclado.js';
import { SelectorBase, useBase, useCapaBase } from './bases.jsx';
import { HERRAMIENTAS, useEditor } from './dibujo.js';
import { OpcionesIsocrona, useIsocrona } from './Isocrona.jsx';
import { BotonCopiarTabla } from './Copiar.jsx';
import { Icono } from './Icono.jsx';
import { Capa, Deslizador, Flotante, Segmentado, seguirPuntero } from './ui.jsx';

const ESCALA = [[239, 68, 68], [245, 158, 11], [34, 197, 94], [59, 130, 246]]; // barato → caro
function colorValor(v, min, max) {
  if (min === max) return '#94a3b8';
  const t = Math.max(0, Math.min(1, (v - min) / (max - min))) * 3, i = Math.min(2, Math.floor(t));
  return `rgb(${ESCALA[i].map((c, k) => Math.round(c + (ESCALA[i + 1][k] - c) * (t - i))).join(',')})`;
}

const fila = (k, v) => v === '' || v == null ? '' : `<tr><td class="pp-key">${esc(k)}</td><td class="pp-val">${v}</td></tr>`;

/** Métricas que se muestran en popup, ranking y tabla: las mismas de Distribución, salvo que el visor elija otras. */
const metricasDe = ctx => (ctx.visor.mapa.metricas ?? ctx.visor.distribucion.metricas)
  .map(m => ({ ...m, col: findCol(ctx.columns, m.cands, true) })).filter(m => m.col);

function popup(p, ctx, metricas) {
  const { cols, columns, visor } = ctx, estado = findCol(columns, ['estado']);
  const links = p.filas.map(r => r.Link).filter(l => /^https?:\/\//.test(l)).slice(0, 5);
  return `<table class="map-popup">
    ${fila(cols.proy, `<strong>${esc(p.nombre)}</strong>`)}
    ${fila(cols.dueno, esc(p.filas[0][cols.dueno]))}${estado ? fila('Estado', esc(p.filas[0][estado])) : ''}
    ${cols.tipo ? fila('Tipologías', esc([...new Set(p.filas.map(r => visor.tipoDe(r[cols.tipo])).filter(Boolean))].sort(ordenTipologia).join(', '))) : ''}
    ${cols.peso ? fila('Disponibles', entero(p.filas.reduce((s, r) => s + (Number(r[cols.peso]) || 0), 0))) : ''}
    ${(visor.mapa.popup ?? []).map(x => {
      const c = findCol(columns, x.cands);
      return c ? fila(x.label, x.suma ? entero(p.filas.reduce((s, r) => s + (Number(r[c]) || 0), 0)) : esc(p.filas[0][c])) : '';
    }).join('')}
    ${metricas.map(m => fila(m.label, p.valores[m.id] == null ? '' : m.fmt(p.valores[m.id]))).join('')}
    ${links.length ? fila('Publicación', links.map((l, i) => `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer">Ver${links.length > 1 ? ` ${i + 1}` : ''}</a>`).join(' · ')) : ''}
  </table>`;
}

const ICONO_MP = `<div class="mp-map-marker"><svg width="36" height="36" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" fill="#fff" stroke="#96323C" stroke-width="2.5"/><polyline points="8,23 18,13 28,23" fill="none" stroke="#96323C" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`;

/** Disponibles por tipología; si no viene, el stock, y si tampoco, la cantidad de publicaciones. */
function resumenStock({ filas, cols, visor }) {
  const n = new Map(), col = cols.peso ?? cols.stock;
  let total = 0;
  for (const r of filas) {
    const v = col ? Number(r[col]) || 0 : 1, t = visor.tipoDe(r[cols.tipo]) || '—';
    n.set(t, (n.get(t) ?? 0) + v); total += v;
  }
  return [{ label: cols.peso ? 'Total disponible' : col ? 'Stock total' : 'Publicaciones', value: entero(total) },
    ...(cols.tipo ? [...n] : []).sort(([a], [b]) => ordenTipologia(a, b)).map(([t, v]) => ({ label: t, value: `${entero(v)} (${total ? Math.round(v / total * 100) : 0}%)` }))];
}

export function Mapa({ ctx, activo, estadoGeo, onZona, onDeshacer }) {
  const marco = useRef(), div = useRef(), mapa = useRef(), vista = useRef(null);
  const [calor, setCalor] = useState(null); // null = numerado; si no, id de la métrica
  const [base, setBase] = useBase(), [widget, setWidget] = useState({});
  const [seleccionando, setSeleccionando] = useState(false);
  const [marcada, setMarcada] = useState(null), [dejar, setDejar] = useState(true);
  const [ancho, setAncho] = useState(null), [lista, setLista] = useState(true), [completa, setCompleta] = useState(false);

  const metricas = useMemo(() => metricasDe(ctx), [ctx]);
  const puntos = useMemo(() => ctx.puntos.map(p => ({
    ...p, valores: Object.fromEntries(metricas.map(m => [m.id, promedio(p.filas.map(r => ctx.visor.num(r[m.col])))])),
  })), [ctx, metricas]);
  const calores = ctx.visor.mapa.calor.filter(c => metricas.some(m => m.id === c.id));
  const mCalor = calores.find(c => c.id === calor);
  const valores = mCalor ? puntos.map(p => p.valores[calor]).filter(v => v != null) : [];
  const min = Math.min(...valores), max = Math.max(...valores);

  // ── Mapa base ──
  useEffect(() => {
    const m = mapa.current = L.map(div.current, { zoomSnap: 0.5, wheelPxPerZoomLevel: 350 }).setView([-33.45, -70.65], 11);
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(div.current);
    return () => { ro.disconnect(); m.remove(); };
  }, []);

  useCapaBase(mapa, base);

  // ── Pantalla completa ──
  // El mapa llena la ventana por CSS; la pantalla completa del navegador va encima, si la permite.
  const ampliar = si => {
    setCompleta(si);
    if (si) marco.current.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen();
  };
  useEffect(() => {
    const cambio = () => { if (!document.fullscreenElement) setCompleta(false); }; // salió con Esc o F11
    document.addEventListener('fullscreenchange', cambio);
    return () => document.removeEventListener('fullscreenchange', cambio);
  }, []);
  useEffect(() => { if (!activo) ampliar(false); }, [activo]); // al pasar a otra pestaña con el teclado
  useEscape(() => ampliar(false), completa);

  // ── Marcadores ──
  useEffect(() => {
    if (!activo) return;
    const g = L.layerGroup().addTo(mapa.current), { mp } = ctx;
    puntos.forEach((p, i) => {
      const v = p.valores[calor];
      const marca = mCalor
        ? L.circleMarker(p, { radius: 9, fillColor: v == null ? '#94a3b8' : colorValor(v, min, max), color: '#fff', weight: 1.5, fillOpacity: 0.96, className: 'price-marker' })
        : L.marker(p, { icon: L.divIcon({ className: '', html: `<div class="num-marker">${i + 1}</div>`, iconSize: [28, 28], popupAnchor: [0, -16] }) });
      marca.bindPopup(() => popup(p, ctx, metricas), { maxWidth: 340 }).addTo(g);
    });
    if (mp.inMapa && mp.coords) {
      const tipos = mp.tipologias.filter(t => t.nombre).map(t =>
        fila(t.nombre, metricas.filter(m => m.mp?.(t) != null).map(m => `${m.fmt(m.mp(t))} ${m.unidad}`).join(' · ') || '—')).join('');
      L.marker(mp.coords, { icon: L.divIcon({ className: '', html: ICONO_MP, iconSize: [36, 36], popupAnchor: [0, -20] }), zIndexOffset: 1000 })
        .bindPopup(`<table class="map-popup">${fila('Mi Proyecto', `<strong>${esc(mp.nombre)}</strong>`)}${tipos}</table>`, { maxWidth: 340 }).addTo(g);
    }
    return () => g.remove();
  }, [activo, puntos, ctx, metricas, calor, mCalor, min, max]);

  // Encuadra una sola vez por carga de datos: filtrar no debe mover el mapa.
  useEffect(() => {
    if (!activo || !puntos.length || vista.current === ctx.raw) return;
    vista.current = ctx.raw;
    mapa.current.invalidateSize();
    mapa.current.fitBounds(puntos.map(p => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 16 });
    setMarcada(null); setSeleccionando(false);
  }, [activo, puntos, ctx.raw]);

  // ── Selección por zona ──
  const [iso, setIso] = useIsocrona();
  const [editor, dib] = useEditor(mapa, seleccionando && activo, { modo: 'poligono' }, iso);
  const zona = dib.trazando ? null : dib.forma?.pts;
  useEscape(() => setSeleccionando(false), seleccionando && activo);
  useDeshacer(() => onDeshacer(), !!onDeshacer && activo && !seleccionando);

  // La zona que se consultó a Inciti, con la intensidad que se elija.
  const verArea = !!ctx.area && widget.area !== false, intensidad = widget.intensidad ?? 15;
  useEffect(() => {
    if (!verArea) return;
    const capa = L.polygon(ctx.area, { color: '#96323C', weight: 2, fillColor: '#96323C', fillOpacity: intensidad / 100, opacity: Math.min(1, 0.4 + intensidad / 100), interactive: false }).addTo(mapa.current);
    return () => capa.remove();
  }, [verArea, ctx.area, intensidad]);

  useEffect(() => {
    if (!marcada) return;
    const capa = L.polygon(marcada, { color: '#1e3a5f', weight: 2.5, fillColor: '#3b82f6', fillOpacity: 0.07, interactive: false }).addTo(mapa.current);
    return () => capa.remove();
  }, [marcada]);

  const enZona = useMemo(() => zona ? puntos.filter(p => dentro(p, zona)).map(p => p.nombre) : [], [zona, puntos]);
  const resolver = mantener => { onZona(enZona, mantener); setMarcada(dejar ? zona : null); setSeleccionando(false); };

  const mRank = mCalor ?? calores[0];
  const ranking = !mRank ? [] : puntos.filter(p => p.valores[mRank.id] != null).sort((a, b) => b.valores[mRank.id] - a.valores[mRank.id]);

  const tabla = () => {
    const { cols } = ctx, conStock = !!cols.stock, b = 'font-size:8pt;padding:6px 10px;white-space:nowrap;font-family:Roboto,Arial,sans-serif;';
    const td = (v, num, extra = '') => `<td style="${b}border:1px solid #e5e7eb;color:#0f172a;text-align:${num ? 'right' : 'left'};${extra}">${esc(v)}</td>`;
    const th = v => `<th style="${b}background:#1e3a5f;color:#fff;font-weight:700;border:1px solid #1e3a5f;text-align:left;">${esc(v)}</th>`;
    const stock = p => p.filas.reduce((s, r) => s + (Number(r[cols.stock]) || 0), 0);
    const negrita = 'font-weight:700;background:#f8fafc;';
    const cuerpo = puntos.map((p, i) => `<tr>${td(i + 1)}${td(p.nombre)}${td(p.filas[0][cols.dueno] || '—')}${conStock ? td(entero(stock(p)), true) : ''}${metricas.map(m => td(p.valores[m.id] == null ? '—' : m.fmt(p.valores[m.id]), true)).join('')}</tr>`).join('');
    const pie = `<tr>${td('')}${td('Resumen', false, negrita)}${td('')}${conStock ? td(entero(puntos.reduce((s, p) => s + stock(p), 0)), true, negrita) : ''}${metricas.map(m => { const v = promedio(puntos.map(p => p.valores[m.id])); return td(v == null ? '—' : m.fmt(v), true, negrita); }).join('')}</tr>`;
    return `<table style="border-collapse:collapse;"><thead><tr>${['N°', cols.proy, cols.dueno ?? '', ...(conStock ? ['Stock total'] : []), ...metricas.map(m => m.label)].map(th).join('')}</tr></thead><tbody>${cuerpo}</tbody><tfoot>${pie}</tfoot></table>`;
  };

  const alternar = k => setWidget({ ...widget, [k]: !widget[k] });
  const redimensionar = e => { const w = e.currentTarget.nextSibling.offsetWidth; seguirPuntero(e, dx => setAncho(Math.max(180, Math.min(680, w - dx)))); };

  return (
    <>
      {estadoGeo && <div className={`geocode-status ${estadoGeo.tipo}`}>{estadoGeo.texto}</div>}
      <div ref={marco} className={`map-wrapper${base === 'oscuro' ? ' dark-mode' : ''}${completa ? ' completa' : ''}`}>
        <div className="map-main">
          <div className="map-toolbar">
            {calores.length > 0 && <Segmentado label="Color" valor={mCalor?.id ?? null} opciones={[[null, 'Numerado'], ...calores.map(c => [c.id, c.label])]} onChange={setCalor} />}
            <div className="capas" role="group" aria-label="Mostrar en el mapa">
              <span className="ctrl-label">Mostrar</span>
              <Capa activo={widget.filtros} onClick={() => alternar('filtros')}>Filtros ({ctx.resumen.length})</Capa>
              <Capa activo={widget.resumen} onClick={() => alternar('resumen')}>Resumen</Capa>
              <Capa activo={lista} title="La lista de proyectos de la derecha" onClick={() => setLista(!lista)}>Lista</Capa>
              {ctx.area && <Capa activo={verArea} title="El área que se consultó a Inciti" onClick={() => setWidget({ ...widget, area: !verArea })}>Zona consultada</Capa>}
              {verArea && <Deslizador label="Intensidad" min={0} max={60} valor={intensidad} texto={`${intensidad}%`} onChange={v => setWidget({ ...widget, intensidad: v })} />}
            </div>
            <button type="button" aria-pressed={seleccionando} className={`map-mode-btn${seleccionando ? ' active' : ''}`} title="Dibuja un área para mantener o excluir proyectos. Esc para salir." onClick={() => setSeleccionando(!seleccionando)}><Icono n="zona" /> Seleccionar zona</button>
            {onDeshacer && <button type="button" className="map-mode-btn map-undo-btn" title="Deshacer la última selección (Ctrl+Z)" onClick={onDeshacer}><Icono n="deshacer" /> Deshacer</button>}
            {marcada && <button type="button" className="map-mode-btn map-clearpoly-btn" onClick={() => setMarcada(null)}><Icono n="cerrar" /> Limpiar zona</button>}
            <div className="acciones">
              <SelectorBase valor={base} onChange={setBase} />
              <BotonCopiarTabla html={tabla} />
            </div>
          </div>
          <div className="map mapa-marco">
            <div ref={div} className="mapa-lienzo" />
            <button type="button" className="mapa-completa" aria-label={completa ? 'Salir de pantalla completa' : 'Pantalla completa'} title={completa ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa'}
                onClick={() => ampliar(!completa)}><Icono n={completa ? 'reducir' : 'ampliar'} /></button>
            {mCalor && valores.length > 0 && <div className="map-price-legend mapa-leyenda"><span className="leg-lbl">{mCalor.fmt(min)}</span><div className="leg-bar" /><span className="leg-lbl">{mCalor.fmt(max)} {mCalor.unidad}</span></div>}
            <div className="map-count-ctrl mapa-contador">{puntos.length ? `Mostrando ${plural(puntos.length, 'proyecto')}` : 'Sin proyectos ubicados con los filtros actuales'}</div>
            {widget.filtros && <Flotante titulo="Filtros activos" filas={ctx.resumen} vacio="Sin filtros aplicados" onCerrar={() => alternar('filtros')} />}
            {widget.resumen && <Flotante titulo="Resumen" top={widget.filtros ? 130 : 10} filas={resumenStock(ctx)} onCerrar={() => alternar('resumen')} />}
            {seleccionando && <div className="map-sel-panel mapa-seleccion">
              <div className="grupo" role="group" aria-label="Herramientas de dibujo">{HERRAMIENTAS.map(([id, t, k]) =>
                <button key={id} type="button" className="area-btn" aria-label={t} aria-pressed={dib.modo === id} title={`${t} (tecla ${k})`} onClick={() => editor.current.usar(id)}><Icono n={id} /></button>)}
                <button type="button" className="area-btn" aria-label="Deshacer" title="Deshacer (Ctrl+Z)" disabled={!dib.puedeDeshacer} onClick={() => editor.current.deshacer()}><Icono n="deshacer" /></button></div>
              <OpcionesIsocrona iso={iso} setIso={setIso} dib={dib} />
              <div className="map-sel-count" aria-live="polite">{zona ? `${plural(enZona.length, 'proyecto')} en la zona` : dib.modo === 'isocrona' ? 'Haz clic en el punto de partida' : 'Dibuja la zona en el mapa'}</div>
              <button type="button" className="sel-btn sel-btn-keep" disabled={!enZona.length} onClick={() => resolver(true)}>Mantener solo estos</button>
              <button type="button" className="sel-btn sel-btn-excl" disabled={!enZona.length} onClick={() => resolver(false)}>Excluir estos</button>
              <label className="sel-check-row"><input type="checkbox" checked={dejar} onChange={e => setDejar(e.target.checked)} /><span>Dejar zona marcada</span></label>
              <button type="button" className="sel-btn sel-btn-ghost" onClick={() => setSeleccionando(false)}>Cancelar</button>
            </div>}
          </div>
        </div>
        {lista && <>
        <div className="map-ranking-resizer" onPointerDown={redimensionar} role="separator" aria-orientation="vertical" aria-label="Ancho de la lista" tabIndex={0}
          onKeyDown={e => { const d = { ArrowLeft: 30, ArrowRight: -30 }[e.key]; if (d) { e.preventDefault(); setAncho(Math.max(180, Math.min(680, e.currentTarget.nextSibling.offsetWidth + d))); } }} />
        <div className="map-ranking" style={ancho ? { width: ancho } : undefined}>
          {mRank && <div className="map-ranking-title">Proyectos ({ranking.length}) · <span className="sin-mayus">{mRank.label}</span> ↓</div>}
          {ranking.map((p, i) => (
            <div key={p.nombre} className="map-ranking-item clicable" {...comoBoton(() => mapa.current.panTo(p))}>
              <span className="rk-pos">#{i + 1}</span>
              <div className="rk-name">{p.nombre}</div>
              <div className="rk-prop">{p.filas[0][ctx.cols.dueno]}</div>
              <div className="rk-metrics">{metricas.map(m => p.valores[m.id] != null && <div key={m.id} className={`rk-metric${m.id === mRank.id ? ' rk-ufm2' : ''}`}><span>{m.id === 'util' ? 'm² útil' : m.label} </span>{m.id === 'util' ? dec(p.valores.util, 1) : m.fmt(p.valores[m.id])}</div>)}</div>
            </div>
          ))}
        </div>
        </>}
      </div>
    </>
  );
}
