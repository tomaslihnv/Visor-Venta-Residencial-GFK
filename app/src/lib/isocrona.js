// Isócronas de OpenRouteService, a través del proxy (la key vive en el Worker). Aparte de geo.js porque necesita el login.
import { INCITI_PROXY_URL } from '../../../js/config.js';
import { getIdToken } from '../../../shared/auth.js';
import { reducir } from './geo.js';

export const PERFILES = [['foot-walking', 'A pie'], ['driving-car', 'En auto'], ['cycling-regular', 'En bicicleta']];

/** Área alcanzable en `minutos` desde `centro` (OpenRouteService, a través del proxy). */
export async function isocrona(centro, { perfil, minutos }) {
  const res = await fetch(INCITI_PROXY_URL.replace(/\/$/, '') + '/isocrona', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${await getIdToken()}` },
    body: JSON.stringify({ perfil, minutos, lat: centro.lat, lng: centro.lng }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error?.message ?? d.error ?? `No se pudo calcular la isócrona (error ${res.status}).`);
  const anillo = d.features?.[0]?.geometry?.coordinates?.[0];
  if (!anillo?.length) throw new Error('OpenRouteService no devolvió un área para ese punto.');
  return { tipo: 'isocrona', centro: { lat: centro.lat, lng: centro.lng }, perfil, minutos, pts: reducir(anillo) };
}
