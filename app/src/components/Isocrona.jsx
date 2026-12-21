// Modo y minutos de la herramienta Isócrona, iguales en todos los mapas que dibujan áreas.
import { useState } from 'react';
import { PERFILES } from '../lib/isocrona.js';
import { ISO_INICIAL } from './dibujo.js';
import { Selector } from './ui.jsx';

let ultimas = ISO_INICIAL; // la última elección sigue al cambiar de pantalla

export function useIsocrona() {
  const [iso, set] = useState(ultimas);
  return [iso, patch => set(o => ultimas = { ...o, ...patch })];
}

/** Se muestra con la herramienta Isócrona elegida o con una isócrona dibujada. dib = estado del editor. */
export function OpcionesIsocrona({ iso, setIso, dib }) {
  if (dib.modo !== 'isocrona' && dib.forma?.tipo !== 'isocrona') return null;
  return <div className="opciones-isocrona">
    <Selector label="Modo" valor={iso.perfil} opciones={PERFILES} onChange={perfil => setIso({ perfil })} />
    <label className="ctrl"><span className="ctrl-label">Minutos</span>
      <input type="number" min="1" max="60" step="1" defaultValue={iso.minutos} key={iso.minutos}
        onBlur={e => { const m = Math.round(Number(e.target.value)); if (m >= 1 && m <= 60 && m !== iso.minutos) setIso({ minutos: m }); else e.target.value = iso.minutos; }}
        onKeyDown={e => e.key === 'Enter' && e.target.blur()} /></label>
    <p className="hint" role="status">{dib.calculando ? 'Calculando el área alcanzable…' : dib.error ? <span className="error-texto">{dib.error}</span> : 'Hasta 60 minutos, calculado con OpenRouteService.'}</p>
  </div>;
}
