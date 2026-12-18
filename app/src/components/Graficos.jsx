import { useEffect, useMemo, useRef, useState } from 'react';
import { Chart, PALETA, PROPORCIONES, limite } from '../charts/comun.js';
import { graficoProyectos } from '../charts/proyectos.js';
import { graficoDispersion } from '../charts/dispersion.js';
import { graficoDistribucion } from '../charts/distribucion.js';
import { copiarGrafico } from '../lib/portapapeles.js';
import { findCol, ordenTipologia } from '../lib/util.js';
import { Boton, BotonCopiar, Check, Deslizador, Flotante, RangoEje, Segmentado, Selector, useOpciones } from './ui.jsx';

/**
 * Marco común de todos los gráficos: controles, panel "Visual", copiar imagen y
 * filtros activos. `config` es una configuración de Chart.js (o null si no hay datos).
 */
export function PanelGrafico({ config, ops, set, controles, visual, resumen }) {
  const canvas = useRef(), chart = useRef();
  const [abierto, setAbierto] = useState(false), [filtros, setFiltros] = useState(false);

  useEffect(() => {
    if (!config) return;
    chart.current = new Chart(canvas.current, {
      ...config,
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 300 }, ...config.options },
    });
    return () => { chart.current.destroy(); chart.current = null; };
  }, [config]);

  return (
    <>
      <div className="chart-controls">
        {controles}
        {resumen && <Boton activo={filtros} onClick={() => setFiltros(!filtros)} title="Mostrar los filtros activos sobre el gráfico">≣ Filtros</Boton>}
        <button type="button" className={`ctrl-opts-btn${abierto ? ' active' : ''}`} aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>⚙ Visual</button>
        <BotonCopiar accion={() => copiarGrafico(chart.current, ops.prop)}>Copiar imagen</BotonCopiar>
        {abierto && (
          <div className="ctrl-opts open">
            {ops.fs && <Deslizador label="Texto" min={8} max={36} valor={ops.fs} texto={`${ops.fs}px`} onChange={fs => set({ fs })} />}
            <Segmentado label="Proporción al copiar" valor={ops.prop} opciones={PROPORCIONES} onChange={prop => set({ prop })} />
            {visual}
          </div>
        )}
      </div>
      <div className="chart-wrap">
        {config ? <canvas ref={canvas} /> : <p className="hint sin-datos">Sin datos suficientes para este gráfico con los filtros actuales.</p>}
        {filtros && <Flotante titulo="Filtros activos" filas={resumen} vacio="Sin filtros aplicados" onCerrar={() => setFiltros(false)} />}
      </div>
    </>
  );
}

const disponibles = (metricas, columns) => metricas.filter(m => m.agg === 'cuenta' || findCol(columns, m.cands, true));
const comoOpciones = metricas => metricas.map(m => [m.id, m.label]);
const ejes = (ops, set, k) => <RangoEje key={k} label={`Eje ${k.toUpperCase()}`} min={ops[`${k}Min`]} max={ops[`${k}Max`]} onChange={(lado, v) => set({ [k + lado]: v })} />;

export function Proyectos({ ctx }) {
  const metricas = disponibles(ctx.visor.proyectos, ctx.columns);
  const [ops, set] = useOpciones('proyectos', { metrica: ctx.visor.proyectos[0].id, fs: 11, prop: 'auto', mediana: true, vertical: false, yMin: '', yMax: '' });
  const config = useMemo(() => graficoProyectos(ctx, ops), [ctx, ops]);
  return (
    <PanelGrafico config={config} ops={ops} set={set} resumen={ctx.resumen}
      controles={<>
        <Selector label="Métrica" valor={ops.metrica} opciones={comoOpciones(metricas)} onChange={metrica => set({ metrica })} />
        <Boton activo={ops.mediana} onClick={() => set({ mediana: !ops.mediana })}>Mediana</Boton>
      </>}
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
        <button className="marker-btn pct-btn" title="Agregar">+</button>
      </div>
    </form>
  );
}

export function Dispersion({ ctx }) {
  const cfg = ctx.visor.dispersion, ys = disponibles(cfg.y, ctx.columns);
  const [ops, set] = useOpciones('dispersion', {
    y: cfg.y[0].id, tipo: '', fs: 12, prop: 'auto', tendencia: cfg.tendencia, prediccion: false, promedio: false, marcas: [], triangulo: { pos: 0.22 },
  });
  const config = useMemo(() => graficoDispersion(ctx, ops), [ctx, ops]);
  const tipos = useMemo(() => !ctx.cols.tipo ? [] :
    [...new Set(ctx.filas.map(r => ctx.visor.tipoDe(r[ctx.cols.tipo])).filter(Boolean))].sort(ordenTipologia), [ctx]);
  return (
    <PanelGrafico config={config} ops={ops} set={set} resumen={ctx.resumen}
      controles={<>
        {ys.length > 1 && <Selector label="Eje Y" valor={ops.y} opciones={comoOpciones(ys)} onChange={y => set({ y })} />}
        {tipos.length > 1 && <Selector label="Tipología" valor={tipos.includes(ops.tipo) ? ops.tipo : ''} opciones={[['', 'Todas'], ...tipos.map(t => [t, t])]} onChange={tipo => set({ tipo })} />}
        <div className="distrib-ratio-row">
          <Boton activo={ops.tendencia} onClick={() => set({ tendencia: !ops.tendencia })}>Tendencia</Boton>
          <Boton activo={ops.prediccion} disabled={!ops.tendencia} title="Precio que la tendencia predice para Mi Proyecto" onClick={() => set({ prediccion: !ops.prediccion })}>Predicción MP</Boton>
          <Boton activo={ops.promedio} onClick={() => set({ promedio: !ops.promedio })}>Promedio</Boton>
        </div>
        <AgregarMarca label="Marcar m² útil" placeholder="ej: 50" min={1} onAgregar={v => set({ marcas: [...new Set([...ops.marcas, v])] })} />
        <div className="marker-tags">
          {ops.marcas.map(m => <span key={m} className="marker-tag pct-tag">{m.toLocaleString('es-CL')} m² <button type="button" aria-label="Quitar" onClick={() => set({ marcas: ops.marcas.filter(x => x !== m) })}>×</button></span>)}
        </div>
      </>} />
  );
}

export function Distribucion({ ctx }) {
  const cfg = ctx.visor.distribucion, metricas = disponibles(cfg.metricas, ctx.columns);
  const [ops, set] = useOpciones('distribucion', {
    metrica: cfg.metricas[0].id, modo: 'acum', fs: 11, prop: 'auto', color: '#3b82f6', relleno: true, grilla: true, bins: 0,
    normal: false, verMp: true, marcas: [], xMin: '', xMax: '', yMin: '', yMax: '',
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
        <AgregarMarca label="Marcar percentil" placeholder="ej: 50" min={1} max={99} conColor onAgregar={agregar('pct')} />
        <AgregarMarca label={`Marcar valor (${unidad})`} placeholder="valor" conColor onAgregar={agregar('valor')} />
        <div className="distrib-ratio-row">
          <Boton activo={ops.verMp} onClick={() => set({ verMp: !ops.verMp })}>Mi Proyecto</Boton>
          {ops.modo !== 'logn' && !(ops.modo === 'hist' && !cfg.enPorcentaje) && <Boton activo={ops.normal} title="Comparar con una distribución normal" onClick={() => set({ normal: !ops.normal })}>Dist. normal</Boton>}
        </div>
        {ops.modo === 'hist' && <Deslizador label="Barras" min={4} max={80} valor={ops.bins || 4} texto={ops.bins || 'Auto'} onChange={b => set({ bins: b === 4 ? 0 : b })} />}
        {ops.marcas.length > 0 && <div className="marker-tags">
          {ops.marcas.map(m => (
            <span key={m.tipo + m.v} className="marker-tag pct-tag">
              <input type="color" value={m.color} title="Color del marcador" onChange={e => cambiar(m, e.target.value)} />
              {m.tipo === 'pct' ? `P${m.v}` : `${m.v.toLocaleString('es-CL')} ${unidad}`}
              <button type="button" aria-label="Quitar" onClick={() => set({ marcas: ops.marcas.filter(x => x !== m) })}>×</button>
            </span>
          ))}
        </div>}
      </>}
      visual={<>
        <label className="ctrl distrib-color-ctrl"><span className="ctrl-label">Color</span><input type="color" value={ops.color} onChange={e => set({ color: e.target.value })} /></label>
        {ops.modo !== 'hist' && <Check valor={ops.relleno} onChange={relleno => set({ relleno })}>Área bajo la curva</Check>}
        <Check valor={ops.grilla} onChange={grilla => set({ grilla })}>Cuadrícula</Check>
        {ops.modo !== 'acum' && ejes(ops, set, 'x')}
        {ejes(ops, set, 'y')}
      </>} />
  );
}
