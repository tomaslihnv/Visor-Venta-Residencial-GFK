// "Copiar imagen" y "Copiar tabla": se elige el formato viendo cómo va a quedar.
import { useEffect, useMemo, useState } from 'react';
import { PROPORCIONES } from '../charts/comun.js';
import { copiarImagen, copiarTabla, formatearTabla, imagenGrafico } from '../lib/portapapeles.js';
import { Icono } from './Icono.jsx';
import { BotonCopiar, Check, Deslizador, Dialogo, Segmentado, useOpciones } from './ui.jsx';

/** ops/set son las opciones del gráfico: lo que se cambia acá también queda en la pantalla. */
export function CopiarGrafico({ chart, config, ops, set, resumen, conFiltros, setConFiltros, onCerrar }) {
  const [{ fondo }, setFormato] = useOpciones('copiar-imagen', { fondo: true });
  const [vista, setVista] = useState(null);
  const formato = { prop: ops.prop, fondo, pie: conFiltros && resumen };
  useEffect(() => {
    // Al frame siguiente: cambiar el texto o la proporción vuelve a crear el gráfico después de este efecto.
    const id = requestAnimationFrame(() => setVista(imagenGrafico(chart.current, formato, 1.5).toDataURL()));
    return () => cancelAnimationFrame(id);
  }, [config, ops.prop, fondo, conFiltros, resumen]);
  return (
    <Dialogo titulo="Copiar imagen" className="ancha" onCerrar={onCerrar}>
      <div className="copiar">
        <div className="copiar-vista damero">{vista && <img src={vista} alt="Vista previa de la imagen" />}</div>
        <div className="copiar-opciones">
          <Segmentado label="Proporción" valor={ops.prop} opciones={PROPORCIONES} onChange={prop => set({ prop })} />
          {ops.fs && <Deslizador label="Texto" min={8} max={36} valor={ops.fs} texto={`${ops.fs}px`} onChange={fs => set({ fs })} />}
          <Segmentado label="Fondo" valor={fondo} opciones={[[true, 'Blanco'], [false, 'Transparente']]} onChange={v => setFormato({ fondo: v })} />
          {resumen && <Check valor={conFiltros} onChange={setConFiltros}>Filtros activos al pie</Check>}
          <BotonCopiar data-foco="" accion={() => copiarImagen(imagenGrafico(chart.current, formato, 4))} alCopiar={onCerrar}><Icono n="copiar" /> Copiar</BotonCopiar>
        </div>
      </div>
    </Dialogo>
  );
}

const ESTILOS = [['diseno', 'Con diseño'], ['simple', 'Sin colores'], ['datos', 'Solo datos']];
const PARA = {
  diseno: 'Tal como se ve, para PowerPoint o Word.',
  simple: 'Texto oscuro y líneas finas, para documentos sobrios.',
  datos: 'Solo los valores: toma el formato de donde la pegues, por ejemplo Excel.',
};

/** html() entrega la tabla con sus estilos en línea; se llama recién al abrir. */
export function BotonCopiarTabla({ html }) {
  const [tabla, setTabla] = useState(null);
  return <>
    <button type="button" className="primary-btn" onClick={() => setTabla(html())}><Icono n="copiar" /> Copiar tabla</button>
    {tabla && <CopiarTabla html={tabla} onCerrar={() => setTabla(null)} />}
  </>;
}

function CopiarTabla({ html, onCerrar }) {
  const [ops, set] = useOpciones('copiar-tabla', { estilo: 'diseno', fs: 8 });
  const vista = useMemo(() => `<!DOCTYPE html><meta charset="utf-8"><body style="margin:12px">${formatearTabla(html, ops)}`, [html, ops]);
  return (
    <Dialogo titulo="Copiar tabla" className="ancha" onCerrar={onCerrar}>
      <div className="copiar">
        {/* En un iframe los estilos de la página no la tocan: se ve como va a llegar al otro programa. */}
        <iframe className="copiar-vista" title="Vista previa de la tabla" sandbox="" srcDoc={vista} />
        <div className="copiar-opciones">
          <Segmentado label="Formato" valor={ops.estilo} opciones={ESTILOS} onChange={estilo => set({ estilo })} />
          <p className="hint">{PARA[ops.estilo]}</p>
          {ops.estilo !== 'datos' && <Deslizador label="Texto" min={6} max={16} valor={ops.fs} texto={`${ops.fs}pt`} onChange={fs => set({ fs })} />}
          <BotonCopiar data-foco="" accion={() => copiarTabla(html, ops)} alCopiar={onCerrar}><Icono n="copiar" /> Copiar</BotonCopiar>
        </div>
      </div>
    </Dialogo>
  );
}
