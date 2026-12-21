import { useEffect, useMemo, useRef, useState } from 'react';
import { Chart, PALETA, limite } from '../charts/comun.js';
import { graficoProyectos } from '../charts/proyectos.js';
import { graficoDispersion } from '../charts/dispersion.js';
import { graficoDistribucion } from '../charts/distribucion.js';
import { useEscape } from '../lib/teclado.js';
import { findCol, ordenTipologia } from '../lib/util.js';
import { CopiarGrafico } from './Copiar.jsx';
import { Icono } from './Icono.jsx';
import { Capa, Check, Deslizador, Flotante, RangoEje, Segmentado, Selector, useOpciones } from './ui.jsx';

/**
 * Marco común de todos los gráficos. Arriba, qué se grafica (`controles`) y las acciones; abajo, qué se le
 * agrega encima (`capas`, con los filtros activos si hay `resumen`). `config` es una configuración de Chart.js (o null si no hay datos).
 */
export function PanelGrafico({ config, ops, set, controles, capas, visual, resumen }) {
  const canvas = useRef(), chart = useRef(), movidas = useRef({});
  const [copiando, setCopiando] = useState(false);
  const [abierto, setAbierto] = useState(false), [filtros, setFiltros] = useState(false);
  useEscape(() => setAbierto(false), abierto);

  useEffect(() => {
    if (!config) return;
    // Las etiquetas movidas a mano siguen en su lugar al cambiar el formato, mientras digan lo mismo.
    const etiquetas = Object.entries(config.options.plugins?.annotation?.annotations ?? {}).filter(([, a]) => a.label);
    for (const [k, { label }] of etiquetas) if (movidas.current[k]?.content === label.content) Object.assign(label, movidas.current[k]);
    const options = { responsive: true, maintainAspectRatio: false, animation: { duration: 300 }, ...config.options };
    const c = chart.current, previos = c?.config.plugins ?? [], nuevos = config.plugins ?? [];
    // Mismo tipo y mismos plugins: se actualiza el gráfico que ya está, en vez de rearmarlo desde cero.
    if (c && c.config.type === config.type && previos.length === nuevos.length && previos.every((p, i) => p === nuevos[i])) {
      c.data = config.data; c.options = options; c.update();
    } else {
      c?.destroy();
      chart.current = new Chart(canvas.current, { ...config, options });
    }
    return () => {
      for (const [k, { label: { content, xAdjust, yAdjust } }] of etiquetas) movidas.current[k] = { content, xAdjust, yAdjust };
    };
  }, [config]);
  // Sin datos el canvas desaparece: el gráfico se va con él.
  useEffect(() => { if (!config) { chart.current?.destroy(); chart.current = null; } }, [config]);
  useEffect(() => () => chart.current?.destroy(), []);

  return (
    <>
      <div className="chart-controls">
        {controles}
        <div className="acciones">
          <button type="button" className={`ctrl-opts-btn${abierto ? ' active' : ''}`} aria-expanded={abierto} onClick={() => setAbierto(!abierto)}><Icono n="ajustes" /> Visual</button>
          <button type="button" className="primary-btn" disabled={!config} onClick={() => setCopiando(true)}><Icono n="copiar" /> Copiar imagen</button>
        </div>
        {(capas || resumen) && <div className="capas" role="group" aria-label="Mostrar en el gráfico">
          <span className="ctrl-label">Mostrar</span>
          {resumen && <Capa activo={filtros} onClick={() => setFiltros(!filtros)} title="Los filtros activos, sobre el gráfico y en la imagen copiada">Filtros activos ({resumen.length})</Capa>}
          {capas}
        </div>}
        {abierto && (
          <div className="ctrl-opts open">
            {ops.fs && <Deslizador label="Texto" min={8} max={36} valor={ops.fs} texto={`${ops.fs}px`} onChange={fs => set({ fs })} />}
            {visual}
          </div>
        )}
      </div>
      <div className="chart-wrap">
        {config ? <canvas ref={canvas} role="img" aria-label="Gráfico. Los mismos datos están como tabla en las pestañas Resumen y Datos." /> : <p className="hint sin-datos">Sin datos suficientes para este gráfico con los filtros actuales.</p>}
        {filtros && <Flotante titulo="Filtros activos" filas={resumen} vacio="Sin filtros aplicados" onCerrar={() => setFiltros(false)} />}
      </div>
      {copiando && config && <CopiarGrafico {...{ chart, config, ops, set, resumen }} conFiltros={filtros} setConFiltros={setFiltros} onCerrar={() => setCopiando(false)} />}
    </>
  );
}

const disponibles = (metricas, columns) => metricas.filter(m => m.agg === 'cuenta' || findCol(columns, m.cands, true));
const comoOpciones = metricas => metricas.map(m => [m.id, m.label]);
const ejes = (ops, set, k) => <RangoEje key={k} label={`Eje ${k.toUpperCase()}`} min={ops[`${k}Min`]} max={ops[`${k}Max`]} onChange={(lado, v) => set({ [k + lado]: v })} />;

export function Proyectos({ ctx }) {
  const metricas = disponibles(ctx.visor.proyectos, ctx.columns);
  const grupos = (ctx.visor.agruparPor ?? []).filter(([c]) => findCol(ctx.columns, [c]));
  const [ops, set] = useOpciones('proyectos', { grupo: null, metrica: ctx.visor.proyectos[0].id, fs: 11, prop: 'auto', mediana: true, vertical: false, yMin: '', yMax: '' });
  const grupo = grupos.some(([c]) => c === ops.grupo) ? ops.grupo : grupos[0]?.[0];
  const config = useMemo(() => graficoProyectos(ctx, { ...ops, grupo }), [ctx, ops, grupo]);
  return (
    <PanelGrafico config={config} ops={ops} set={set} resumen={ctx.resumen}
      controles={<>
        {grupos.length > 1 && <Selector label="Agrupar por" valor={grupo} opciones={grupos} onChange={g => set({ grupo: g })} />}
        <Selector label="Métrica" valor={ops.metrica} opciones={comoOpciones(metricas)} onChange={metrica => set({ metrica })} />
      </>}
      capas={<Capa activo={ops.mediana} onClick={() => set({ mediana: !ops.mediana })}>Mediana</Capa>}
      visual={<>
        <Segmentado label="Nombres" valor={ops.vertical} opciones={[[false, 'Diagonal'], [true, 'Vertical']]} onChange={vertical => set({ vertical })} />
        {ejes(ops, set, 'y')}
      </>} />
  );
}

/** Campo numérico + botón para agregar un marcador; con `color` deja elegirlo. */
function AgregarMarca({ label, placeholder, min = 0, max = Infinity, conColor, onAgregar }) {
  const [texto, setTexto] = useState(''), [color, setColor] = useState('#6b7280'), turno = useRef(0);
  const agregar = e => {
    e.preventDefault();
    const v = limite(texto);
    if (v == null || v < min || v > max) return;
    onAgregar(v, color);
    setTexto(''); setColor(PALETA[turno.current++ % PALETA.length]);
  };
  return (
    <form className="ctrl distrib-marker-group" onSubmit={agregar}>
      <label>{label}</label>
      <div className="marker-add">
        <input type="text" inputMode="decimal" className="axis-range-input" value={texto} placeholder={placeholder} aria-label={label} onChange={e => setTexto(e.target.value)} />
        {conColor && <input type="color" value={color} title="Color del marcador" onChange={e => setColor(e.target.value)} />}
        <button className="marker-btn pct-btn" title="Agregar" aria-label="Agregar"><Icono n="mas" /></button>
      </div>
    </form>
  );
}

export function Dispersion({ ctx }) {
  const cfg = ctx.visor.dispersion, xs = disponibles(cfg.x, ctx.columns), ys = disponibles(cfg.y, ctx.columns);
  const [ops, set] = useOpciones('dispersion', {
    x: cfg.x[0].id, y: cfg.y[0].id, resumen: true, tipo: '', fs: 12, prop: 'auto', tendencia: cfg.tendencia, prediccion: false, promedio: false, marcas: [], triangulo: { pos: 0.22 },
  });
  const mx = cfg.x.find(x => x.id === ops.x);
  const config = useMemo(() => graficoDispersion(ctx, ops), [ctx, ops]);
  const tipos = useMemo(() => !ctx.cols.tipo ? [] :
    [...new Set(ctx.filas.map(r => ctx.visor.tipoDe(r[ctx.cols.tipo])).filter(Boolean))].sort(ordenTipologia), [ctx]);
  return (
    <PanelGrafico config={config} ops={ops} set={set} resumen={ctx.resumen}
      controles={<>
        {xs.length > 1 && <Selector label="Eje X" valor={ops.x} opciones={comoOpciones(xs)} onChange={x => set({ x, marcas: [] })} />}
        {ys.length > 1 && <Selector label="Eje Y" valor={ops.y} opciones={comoOpciones(ys)} onChange={y => set({ y })} />}
        {tipos.length > 1 && <Selector label={ctx.visor.claveTipo ? 'Programa' : 'Tipología'} valor={tipos.includes(ops.tipo) ? ops.tipo : ''} opciones={[['', 'Todas'], ...tipos.map(t => [t, t])]} onChange={tipo => set({ tipo })} />}
      </>}
      capas={<>
        <Capa activo={ops.tendencia} onClick={() => set({ tendencia: !ops.tendencia })}>Tendencia</Capa>
        <Capa activo={ops.prediccion} disabled={!ops.tendencia} title="Precio que la tendencia predice para Mi Proyecto" onClick={() => set({ prediccion: !ops.prediccion })}>Predicción MP</Capa>
        <Capa activo={ops.promedio} onClick={() => set({ promedio: !ops.promedio })}>Promedio</Capa>
        {cfg.resumen && <Capa activo={ops.resumen} onClick={() => set({ resumen: !ops.resumen })}>Cuadro resumen</Capa>}
        <AgregarMarca label={`Marcar ${mx.label}`} placeholder="ej: 50" min={0.01} onAgregar={v => set({ marcas: [...new Set([...ops.marcas, v])] })} />
        <div className="marker-tags">
          {ops.marcas.map(m => <span key={m} className="marker-tag pct-tag">{m.toLocaleString('es-CL')} {mx.unidad} <button type="button" aria-label="Quitar" onClick={() => set({ marcas: ops.marcas.filter(x => x !== m) })}><Icono n="cerrar" /></button></span>)}
        </div>
      </>} />
  );
}

export function Distribucion({ ctx }) {
  const cfg = ctx.visor.distribucion, metricas = disponibles(cfg.metricas, ctx.columns);
  const [ops, set] = useOpciones('distribucion', {
    metrica: cfg.metricas[0].id, modo: cfg.modos[0][0], fs: 11, prop: 'auto', color: '#3b82f6', relleno: true, grilla: true, bins: 0,
    normal: false, kde: true, verMp: true, marcas: [], xMin: '', xMax: '', yMin: '', yMax: '',
  });
  const config = useMemo(() => graficoDistribucion(ctx, ops), [ctx, ops]);
  const unidad = cfg.metricas.find(m => m.id === ops.metrica).unidad;
  const agregar = tipo => (v, color) => set({ marcas: [...ops.marcas.filter(m => m.tipo !== tipo || m.v !== v), { tipo, v, color }].sort((a, b) => a.v - b.v) });
  const cambiar = (m, color) => set({ marcas: ops.marcas.map(x => x === m ? { ...m, color } : x) });
  return (
    <PanelGrafico config={config} ops={ops} set={set} resumen={ctx.resumen}
      controles={<>
        <Segmentado label="Vista" valor={ops.modo} opciones={cfg.modos} onChange={modo => set({ modo })} />
        <Selector label="Valores" valor={ops.metrica} opciones={comoOpciones(metricas)} onChange={metrica => set({ metrica, xMin: '', xMax: '', yMin: '', yMax: '' })} />
        {ops.modo === 'hist' && <Deslizador label="Barras" min={4} max={80} valor={ops.bins || 4} texto={ops.bins || 'Auto'} onChange={b => set({ bins: b === 4 ? 0 : b })} />}
      </>}
      capas={<>
        <Capa activo={ops.verMp} onClick={() => set({ verMp: !ops.verMp })}>Mi Proyecto</Capa>
        {ops.modo === 'hist' && <Capa activo={ops.kde} title="Curva de densidad (KDE) sobre las barras" onClick={() => set({ kde: !ops.kde })}>Curva KDE</Capa>}
        {ops.modo !== 'logn' && !(ops.modo === 'hist' && !cfg.enPorcentaje) && <Capa activo={ops.normal} title="Comparar con una distribución normal" onClick={() => set({ normal: !ops.normal })}>Dist. normal</Capa>}
        <AgregarMarca label="Marcar percentil" placeholder="ej: 50" min={1} max={99} conColor onAgregar={agregar('pct')} />
        <AgregarMarca label={`Marcar valor (${unidad})`} placeholder="valor" conColor onAgregar={agregar('valor')} />
        {ops.marcas.length > 0 && <div className="marker-tags">
          {ops.marcas.map(m => (
            <span key={m.tipo + m.v} className="marker-tag pct-tag">
              <input type="color" value={m.color} title="Color del marcador" onChange={e => cambiar(m, e.target.value)} />
              {m.tipo === 'pct' ? `P${m.v}` : `${m.v.toLocaleString('es-CL')} ${unidad}`}
              <button type="button" aria-label="Quitar" onClick={() => set({ marcas: ops.marcas.filter(x => x !== m) })}><Icono n="cerrar" /></button>
            </span>
          ))}
        </div>}
      </>}
      visual={<>
        <label className="ctrl distrib-color-ctrl"><span className="ctrl-label">Color</span><input type="color" value={ops.color} onChange={e => set({ color: e.target.value })} /></label>
        {ops.modo !== 'hist' && <Check valor={ops.relleno} onChange={relleno => set({ relleno })}>Área bajo la curva</Check>}
        <Check valor={ops.grilla} onChange={grilla => set({ grilla })}>Cuadrícula</Check>
        {ops.modo !== 'acum' && ejes(ops, set, 'x')}
        {ops.modo !== 'cdf' && ejes(ops, set, 'y')}
      </>} />
  );
}
