// Pantalla de carga: consultas a Inciti (con avance y consejos de uso) y lectura de un Excel (solo la escena).
import { useContext, useEffect, useState } from 'react';
import { avanceDe, consejos } from '../lib/consejos.js';
import { VisorId } from './ui.jsx';

const EDIFICIOS = [44, 72, 56, 92, 64, 108, 78, 50, 86, 60, 38]; // alto en px
const CADA = 8; // segundos por consejo

export function Cargando({ texto, className = '', children }) {
  return (
    <div className={`rq-loading-overlay cargando ${className}`}>
      <div className="ciudad" aria-hidden="true">
        {EDIFICIOS.map((alto, i) => <div key={i} className="edificio" style={{ height: alto, '--i': i }}><i /><i /></div>)}
        <div className="barrido" />
      </div>
      <p className="rq-loading-text" role="status">{texto}</p>
      {children}
    </div>
  );
}

export function CargandoConsulta({ texto, onCancelar }) {
  const visorId = useContext(VisorId);
  const [lista] = useState(() => consejos(visorId)), [n, setN] = useState(0), [seg, setSeg] = useState(0);
  useEffect(() => { const t = setInterval(() => setSeg(s => s + 1), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { const t = setTimeout(() => setN(n + 1), CADA * 1000); return () => clearTimeout(t); }, [n]);
  const avance = avanceDe(texto), [donde, consejo] = lista[n % lista.length];
  return (
    <Cargando texto={texto}>
      <div className={`avance${avance == null ? ' continuo' : ''}`} role="progressbar" aria-label="Avance de la consulta"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={avance == null ? undefined : Math.round(avance * 100)}>
        <div style={avance == null ? undefined : { transform: `scaleX(${Math.max(avance, 0.03)})` }} />
      </div>
      <p className="avance-detalle">{avance != null && `${Math.round(avance * 100)}% · `}{seg} s</p>
      <button type="button" className="consejo" title="Ver otro consejo" onClick={() => setN(n + 1)}>
        <span key={n} className="consejo-texto"><strong>{donde}</strong>{consejo}</span>
      </button>
      <button type="button" className="area-btn cancel" autoFocus onClick={onCancelar}>Cancelar</button>
    </Cargando>
  );
}
