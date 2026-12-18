// Mapas base. La elección se recuerda y vale para todos los visores.
// Sin CARTO a propósito: desde que piden clave, sus mapas muestran "API KEY REQUIRED".
import { useEffect, useState } from 'react';
import L from 'leaflet';
import { guardarLocal, leerLocal } from '../lib/util.js';

const OSM = { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© <a href="https://openstreetmap.org/copyright">OpenStreetMap</a> contributors' };
const esri = (mapa, extra) => ({ url: `https://server.arcgisonline.com/ArcGIS/rest/services/${mapa}/MapServer/tile/{z}/{y}/{x}`, attribution: 'Tiles © Esri', ...extra });
const BASES = {
  gris:     { label: 'Gris con calles', capas: [{ ...OSM, className: 'base-gris' }] },
  claro:    { label: 'Claro sin nombres', capas: [esri('Canvas/World_Light_Gray_Base', { maxNativeZoom: 16 })] },
  oscuro:   { label: 'Oscuro', capas: [esri('Canvas/World_Dark_Gray_Base', { maxNativeZoom: 16 })] },
  topo:     { label: 'Topográfico', capas: [esri('World_Topo_Map')] },
  calles:   { label: 'Calles a color', capas: [OSM] },
  satelite: { label: 'Satélite', capas: [esri('World_Imagery')] },
  hibrido:  { label: 'Satélite con calles', capas: [esri('World_Imagery'), esri('Reference/World_Transportation', { attribution: '' })] },
};
const K_BASE = 'visor_mapa_base_v1';

export function useBase() {
  const [base, setBase] = useState(() => { const b = leerLocal(K_BASE, 'gris'); return BASES[b] ? b : 'gris'; });
  return [base, b => { setBase(b); guardarLocal(K_BASE, b); }];
}

/** Pone la base en el mapa (ref). Llamar después del efecto que crea el mapa. */
export function useCapaBase(mapa, base) {
  useEffect(() => {
    const capas = BASES[base].capas.map(({ url, ...o }, i) => L.tileLayer(url, { maxZoom: 19, zIndex: i + 1, ...o }).addTo(mapa.current));
    return () => capas.forEach(c => c.remove());
  }, [base]);
}

export function SelectorBase({ valor, onChange }) {
  return <select className="selector-base" aria-label="Mapa base" title="Mapa base" value={valor} onChange={e => onChange(e.target.value)}>
    <optgroup label="Para presentar">{['gris', 'claro', 'oscuro', 'topo'].map(opcion)}</optgroup>
    <optgroup label="Para explorar">{['calles', 'satelite', 'hibrido'].map(opcion)}</optgroup>
  </select>;
}
const opcion = b => <option key={b} value={b}>{BASES[b].label}</option>;
