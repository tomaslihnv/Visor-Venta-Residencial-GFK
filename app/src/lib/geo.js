import { COMUNAS_RM } from './comunas.js';
export { COMUNAS_RM };

async function nominatim(params) {
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&${new URLSearchParams(params)}`,
    { headers: { 'Accept-Language': 'es' } });
  if (!res.ok) throw new Error('No se pudo conectar con el servicio geográfico.');
  return res.json();
}

/** Dirección → {lat,lng}, o null si no existe. Lanza si falla la red. */
export async function geocodificar(direccion) {
  const [r] = await nominatim({ q: direccion, limit: 1 });
  return r ? { lat: Number(r.lat), lng: Number(r.lon) } : null;
}

/** Contorno de una comuna de la RM, simplificado a ~80 puntos. */
export async function contornoComuna(comuna) {
  const res = await nominatim({ q: `${comuna}, Región Metropolitana, Chile`, polygon_geojson: 1, limit: 6 });
  // El primer resultado puede ser un punto (p. ej. la ciudad de Santiago): se busca el primero que sea un área.
  const geo = res.map(r => r.geojson).find(g => g?.type === 'Polygon' || g?.type === 'MultiPolygon');
  if (!geo) throw new Error(`No se encontró el contorno para la comuna de ${comuna}.`);
  const anillo = geo.type === 'Polygon' ? geo.coordinates[0]
    : geo.coordinates.map(p => p[0]).reduce((a, b) => b.length > a.length ? b : a);
  const pts = reducir(anillo);
  return [...pts, { ...pts[0] }];
}

/** Anillo GeoJSON [[lng, lat]] → ~80 puntos {lat, lng}: Inciti acepta menos de 100. */
export function reducir(anillo) {
  const paso = Math.ceil(anillo.length / 80); // ponytail: salta puntos parejo; Douglas-Peucker si se notan cortes en bordes finos
  return anillo.slice(0, -1).filter((_, i) => i % paso === 0).map(([lng, lat]) => ({ lat, lng }));
}

/** Círculo aproximado por 36 puntos. */
export const circulo = ({ lat, lng }, km) => Array.from({ length: 36 }, (_, i) => {
  const a = i / 18 * Math.PI;
  return { lat: lat + km / 111.2 * Math.cos(a), lng: lng + km / (111.2 * Math.cos(lat * Math.PI / 180)) * Math.sin(a) };
});

/** ¿Dos lados no vecinos del polígono se cruzan? */
export function seCruza(pts) {
  const lado = (a, b, c) => Math.sign((b.lng - a.lng) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lng - a.lng)), n = pts.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (!i && j === n - 1) continue;
    const a = pts[i], b = pts[i + 1], c = pts[j], d = pts[(j + 1) % n];
    if (lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0) return true;
  }
  return false;
}

/** Cuántas consultas hará queryArea (js/api.js): un área de más de 25 km² se divide en celdas de 4,5 km. */
export function zonasDeConsulta(pts) {
  const rango = k => { const v = pts.map(p => p[k]); return [Math.min(...v), Math.max(...v)]; };
  const [s, n] = rango('lat'), [o, e] = rango('lng');
  const alto = (n - s) * 111, ancho = (e - o) * 111 * Math.cos((s + n) / 2 * Math.PI / 180);
  return alto * ancho <= 25 ? 1 : Math.ceil(alto / 4.5) * Math.ceil(ancho / 4.5);
}

export function dentro({ lat, lng }, poligono) {
  let si = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = poligono[i], b = poligono[j];
    if ((a.lat > lat) !== (b.lat > lat) && lng < (b.lng - a.lng) * (lat - a.lat) / (b.lat - a.lat) + a.lng) si = !si;
  }
  return si;
}

/**
 * Un punto por proyecto, ordenado de oeste a este (y de norte a sur si coinciden).
 * Ese orden define el N° que comparten el mapa y la tabla Resumen.
 */
export function puntosMapa(filas, cols, coords) {
  const puntos = new Map();
  for (const r of filas) {
    const c = r.__lat != null ? { lat: Number(r.__lat), lng: Number(r.__lng) } : coords[String(r[cols.direccion] ?? '').trim()];
    if (!c || isNaN(c.lat) || isNaN(c.lng)) continue;
    const nombre = String(r[cols.proy] ?? '').trim() || `${c.lat},${c.lng}`;
    if (!puntos.has(nombre)) puntos.set(nombre, { nombre, ...c, filas: [] });
    puntos.get(nombre).filas.push(r);
  }
  return [...puntos.values()].sort((a, b) => Math.abs(a.lng - b.lng) > 0.0001 ? a.lng - b.lng : b.lat - a.lat);
}
