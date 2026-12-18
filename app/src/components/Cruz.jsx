import { useMemo } from 'react';
import { EVENTOS, PALETA, arrastre, etiquetas, fuente, linea, marcaAjustes } from '../charts/comun.js';
import { mediana } from '../lib/estadistica.js';
import { findCol, norm, promedio } from '../lib/util.js';
import { PanelGrafico } from './Graficos.jsx';
import { Capa, useOpciones } from './ui.jsx';

const RADIO = 8, GRIS = '#6b7280';
const noReporta = v => ['no', 'n', 'false', '0', 'no reporta'].includes(norm(v).trim());

/** Superficie vs UF/m² con los ejes centrados en la mediana: cuatro cuadrantes de mercado. Color = operador. */
function graficoCruz({ filas, columns, cols, visor, mp, mpTipos }, { fs, prop, agrupar }) {
  const { x: mx, y: my } = visor.cruz, cx = findCol(columns, mx.cands, true), cy = findCol(columns, my.cands, true);
  if (!cx || !cy) return null;
  let puntos = filas.map(r => ({
    x: Number(r[cx]), y: Number(r[cy]), label: String(r[cols.proy] ?? '—'), tipo: visor.tipoDe(r[cols.tipo]),
    op: String(r[cols.admin] || '—'), oculto: !!cols.reporta && noReporta(r[cols.reporta]), n: 1,
  })).filter(p => p.x > 0 && p.y > 0);
  if (!puntos.length) return null;
  if (agrupar) puntos = [...Map.groupBy(puntos, p => `${p.label}__${p.tipo}`).values()].map(g => ({
    ...g[0], x: promedio(g.map(p => p.x)), y: promedio(g.map(p => p.y)), oculto: g.some(p => p.oculto), n: g.length }));

  const propios = !mp.inCruz ? [] : mpTipos.map(t => ({ x: mx.mp(t), y: my.mp(t), label: mp.nombre, tipo: t.nombre, n: t.cantidad }))
    .filter(p => p.x != null && p.y != null);
  const datasets = [...Map.groupBy(puntos, p => norm(p.op).trim()).values()].map((data, i) => { // 'Bluehome' y 'BlueHome' son el mismo
    const color = PALETA[i % PALETA.length], label = data[0].op;
    return { label, data, backgroundColor: color + 'CC', borderColor: color, borderWidth: 1.5, pointRadius: RADIO, pointHoverRadius: RADIO + 2 };
  });
  if (propios.length) {
    const r = propios.map(p => p.n > 0 ? Math.min(RADIO + 9, RADIO + Math.sqrt(p.n) * 1.6) : RADIO + 1); // más unidades, más grande
    datasets.unshift({ label: mp.nombre, data: propios, backgroundColor: '#1e293b', borderColor: '#1e293b', pointStyle: 'rectRot', pointRadius: r, pointHoverRadius: r });
  }

  const eje = (k, m) => {
    const med = mediana(puntos.map(p => p[k])), lado = Math.max(...[...puntos, ...propios].map(p => Math.abs(p[k] - med))) * 1.08 || 1;
    return { med, escala: { min: med - lado, max: med + lado, title: { display: true, text: m.label, ...fuente(fs) },
      ticks: { callback: v => v.toLocaleString('es-CL', { maximumFractionDigits: 2 }), ...fuente(fs) } } };
  };
  const x = eje('x', mx), y = eje('y', my);
  return {
    type: 'scatter', data: { datasets },
    options: {
      events: EVENTOS,
      scales: { x: x.escala, y: y.escala },
      plugins: {
        legend: { position: 'top', labels: fuente(fs) },
        annotation: { annotations: {
          x: linea({ xMin: x.med, xMax: x.med }, `Mediana: ${mx.fmt(x.med)} ${mx.unidad}`, GRIS, fs),
          y: linea({ yMin: y.med, yMax: y.med }, `Mediana: ${my.fmt(y.med)} ${my.unidad}`, GRIS, fs),
        } },
        tooltip: { callbacks: { label: ({ raw: p }) => [p.label, p.tipo, `${mx.fmt(p.x)} ${mx.unidad}`, `${my.fmt(p.y)} ${my.unidad}`,
          p.oculto && 'No reporta', p.n > 1 && `${p.n} ${propios.includes(p) ? 'unidades' : 'registros'}`].filter(Boolean).join(' · ') } },
      },
    },
    plugins: [{
      id: 'noReporta',
      afterDatasetsDraw(chart) {
        const c = chart.ctx;
        c.save(); c.setLineDash([4, 3]); c.lineWidth = 1.5;
        chart.data.datasets.forEach((ds, i) => {
          const meta = chart.getDatasetMeta(i);
          if (!meta.hidden) meta.data.forEach((el, k) => {
            if (!ds.data[k].oculto) return;
            c.strokeStyle = ds.borderColor; c.beginPath(); c.arc(el.x, el.y, RADIO + 3, 0, Math.PI * 2); c.stroke();
          });
        });
        c.restore();
      },
    }, arrastre(etiquetas), marcaAjustes(fs, prop)],
  };
}

export function Cruz({ ctx }) {
  const [ops, set] = useOpciones('cruz', { fs: 11, prop: 'auto', agrupar: false });
  const config = useMemo(() => graficoCruz(ctx, ops), [ctx, ops]);
  return <PanelGrafico config={config} ops={ops} set={set} resumen={ctx.resumen} capas={<>
    <Capa activo={ops.agrupar} title="Un punto por proyecto y programa, con sus promedios" onClick={() => set({ agrupar: !ops.agrupar })}>Agrupar por programa</Capa>
    <span className="muted">Color: operador{ctx.cols.reporta && ' · Anillo punteado: no reporta'}</span>
  </>} />;
}
