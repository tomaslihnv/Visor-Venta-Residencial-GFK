import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { placeTooltip } from '../../../js/utils.js';

// ponytail: memoria a nivel de módulo porque hay un visor por página. Hace que
// las opciones de un gráfico sobrevivan al cambiar de pestaña.
const memoria = {};
export function useOpciones(id, iniciales) {
  const [ops, set] = useState(() => memoria[id] ??= iniciales);
  return [ops, patch => set(o => memoria[id] = { ...o, ...patch })];
}

export function BotonCopiar({ accion, children, ...props }) {
  const [aviso, setAviso] = useState(null);
  const copiar = async () => {
    try { await accion(); setAviso('¡Copiado!'); }
    catch (err) { console.error(err); setAviso('No se pudo copiar'); }
    setTimeout(() => setAviso(null), 2000);
  };
  return <button type="button" className="primary-btn" disabled={!!aviso} onClick={copiar} {...props}>{aviso ?? children}</button>;
}

/** Grupo de botones excluyentes. opciones: [[valor, etiqueta], …] */
export function Segmentado({ label, valor, opciones, onChange }) {
  return (
    <div className="ctrl distrib-ratio-ctrl" role="group" aria-label={label}>
      {label && <label>{label}</label>}
      <div className="distrib-ratio-row">
        {opciones.map(([v, t]) => (
          <button key={String(v)} type="button" aria-pressed={v === valor} className={`ratio-btn${v === valor ? ' active' : ''}`} onClick={() => onChange(v)}>{t}</button>
        ))}
      </div>
    </div>
  );
}

export function Boton({ activo, ...props }) {
  return <button type="button" aria-pressed={!!activo} className={`ratio-btn${activo ? ' active' : ''}`} {...props} />;
}

export function Selector({ label, valor, opciones, onChange }) {
  return (
    <label className="ctrl">
      <span className="ctrl-label">{label}</span>
      <select value={valor} onChange={e => onChange(e.target.value)}>
        {opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}

export function Check({ valor, onChange, children, className = 'toggle-check' }) {
  return <label className={className}><input type="checkbox" checked={valor} onChange={e => onChange(e.target.checked)} /><span>{children}</span></label>;
}

export function Deslizador({ label, valor, min, max, onChange, texto }) {
  return (
    <label className="ctrl distrib-font-ctrl">
      <span className="ctrl-label">{label}</span>
      <span className="distrib-font-row">
        <input type="range" min={min} max={max} value={valor} onChange={e => onChange(Number(e.target.value))} />
        <span>{texto}</span>
      </span>
    </label>
  );
}

export function RangoEje({ label, min, max, onChange }) {
  const campo = (k, v, ph) => <input type="text" inputMode="decimal" className="axis-range-input" placeholder={ph} aria-label={`${label} ${ph}`} value={v} onChange={e => onChange(k, e.target.value)} />;
  return (
    <div className="ctrl axis-range-ctrl">
      <label>{label}</label>
      <div className="axis-range-row">{campo('Min', min, 'mín')}<span>–</span>{campo('Max', max, 'máx')}</div>
    </div>
  );
}

/** Sigue al puntero hasta soltarlo. mover(dx, dy) recibe el desplazamiento total. */
export function seguirPuntero(e, mover, alSoltar) {
  e.preventDefault();
  const { clientX: x, clientY: y } = e, fin = new AbortController(), { signal } = fin;
  document.addEventListener('pointermove', ev => mover(ev.clientX - x, ev.clientY - y), { signal });
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { fin.abort(); alSoltar?.(); }, { signal });
}

/** Tarjeta flotante arrastrable dentro de un contenedor con position: relative. */
export function Flotante({ titulo, filas, vacio, top = 10, onCerrar }) {
  const ref = useRef(), [pos, setPos] = useState(null);
  const arrastrar = e => {
    if (e.target.closest('button')) return;
    const { offsetLeft: l, offsetTop: t } = ref.current;
    seguirPuntero(e, (dx, dy) => setPos({ left: l + dx, top: t + dy }));
  };
  return (
    <div ref={ref} className="map-filter-widget" style={pos ?? { right: 12, top }}>
      <div className="mfw-header" onPointerDown={arrastrar}>
        <span>{titulo}</span>
        <button type="button" className="mfw-close" aria-label="Cerrar" onClick={onCerrar}>×</button>
      </div>
      <div className="mfw-body">
        {filas.length ? filas.map(f => <div key={f.label} className="mfw-row"><span className="mfw-label">{f.label}</span><span className="mfw-value">{f.value}</span></div>)
          : <div className="mfw-empty">{vacio}</div>}
      </div>
    </div>
  );
}

/** <th> con explicación al pasar el mouse o enfocar. */
export function Th({ ayuda, children, className = '', ...props }) {
  const [rect, setRect] = useState(null), tip = useRef();
  useEffect(() => { if (rect) { placeTooltip(tip.current, rect); tip.current.style.opacity = 1; } }, [rect]);
  if (!ayuda) return <th className={className} {...props}>{children}</th>;
  return (
    <th className={`${className} has-tooltip`} onMouseEnter={e => setRect(e.currentTarget.getBoundingClientRect())} onMouseLeave={() => setRect(null)} {...props}>
      {children}
      {rect && createPortal(<div ref={tip} className="table-tooltip-global">{ayuda}</div>, document.body)}
    </th>
  );
}

/** Panel plegable del sidebar, que además acepta soltar un .json encima. */
export function Panel({ titulo, acciones, onJson, children, className = '' }) {
  const [abierto, setAbierto] = useState(true), [encima, setEncima] = useState(false), [aviso, setAviso] = useState(null);
  const soltar = async e => {
    setEncima(false);
    const file = [...e.dataTransfer.files].find(f => f.name.endsWith('.json'));
    if (!file) return;
    e.preventDefault(); e.stopPropagation();
    let r;
    try { r = { tipo: 'ok', texto: onJson(JSON.parse(await file.text())) }; }
    catch (err) { r = { tipo: 'error', texto: err instanceof SyntaxError ? 'El archivo no es un JSON válido.' : err.message }; }
    setAviso(r);
    setTimeout(() => setAviso(null), 4000);
  };
  const drop = onJson && {
    onDragOver: e => { if ([...e.dataTransfer.items].some(i => i.kind === 'file')) { e.preventDefault(); setEncima(true); } },
    onDragLeave: () => setEncima(false), onDrop: soltar,
  };
  return (
    <div className={`mp-panel ${className}${encima ? ' filter-drop-active' : ''}`} {...drop}>
      <div className="mp-panel-header">
        <button type="button" className="panel-titulo" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
          <span className="mp-chevron">{abierto ? '▾' : '▸'}</span><span className="mp-panel-title">{titulo}</span>
        </button>
        {acciones}
      </div>
      {abierto && <div className="mp-panel-body">{children}{aviso && <span className={`filter-io-feedback filter-io-fb-${aviso.tipo}`}>{aviso.texto}</span>}</div>}
    </div>
  );
}
