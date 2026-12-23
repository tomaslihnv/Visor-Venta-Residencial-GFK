import { INCITI_PROXY_URL } from '../config.js';
import { getIdToken } from '../../shared/auth.js';

const ENDPOINT_PATH = 'get_insights_pro';
const MAX_AREA_KM2  = 25;

export function calcAreaKm2(polygon) {
  if (!polygon || polygon.length < 3) return 0;
  const n = polygon.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += polygon[i].lng * polygon[j].lat;
    area -= polygon[j].lng * polygon[i].lat;
  }
  const centerLat = polygon.reduce((s, v) => s + v.lat, 0) / n;
  return Math.abs(area) / 2 * 111 * 111 * Math.cos(centerLat * Math.PI / 180);
}

function _gridPartition(polygon) {
  const lats   = polygon.map(v => v.lat);
  const lngs   = polygon.map(v => v.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const centerLat = (minLat + maxLat) / 2;
  const boxH = Math.abs(maxLat - minLat) * 111;
  const boxW = Math.abs(maxLng - minLng) * 111 * Math.cos(centerLat * Math.PI / 180);
  if (boxH * boxW <= MAX_AREA_KM2) return [polygon];
  const MAX_SIDE = 4.5;
  const cols = Math.ceil(boxW / MAX_SIDE);
  const rows = Math.ceil(boxH / MAX_SIDE);
  const dLat = (maxLat - minLat) / rows;
  const dLng = (maxLng - minLng) / cols;
  const cells = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      cells.push([
        { lat: minLat + r * dLat,       lng: minLng + c * dLng       },
        { lat: minLat + r * dLat,       lng: minLng + (c + 1) * dLng },
        { lat: minLat + (r + 1) * dLat, lng: minLng + (c + 1) * dLng },
        { lat: minLat + (r + 1) * dLat, lng: minLng + c * dLng       },
      ]);
  return cells;
}

function _num(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

function _surfaceM2(entity) {
  const chars = entity.characteristics ?? {};
  if (chars.usableM2  != null) return _num(chars.usableM2);
  if (chars.totalM2   != null) return _num(chars.totalM2);
  if (chars.gla       != null) return _num(chars.gla);
  const s = entity.surfaces;
  if (s == null) return null;
  if (typeof s === 'number') return _num(s);
  return _num(s.total ?? s.area ?? s.usable ?? s.totalM2);
}

export function flattenEntities(entities) {
  return entities.flatMap(entity => {
    if (!entity.periods?.length) return [];

    const loc    = entity.location ?? {};
    const actors = entity.actors   ?? {};

    const period = entity.periods.slice().reverse()
      .find(p => (p.avgPrice ?? 0) > 0 || (p.finalPrice ?? 0) > 0 || (p.vacancyPercent ?? 0) >= 0)
      ?? entity.periods[entity.periods.length - 1];

    const lat = loc.lat ?? null, lng = loc.lng ?? null;

    // Precio UF/m² puede venir de entity.prices o period
    const entityPrices = entity.prices ?? {};
    const ufm2 = _num(period.priceUfPerM2 ?? entityPrices.ufPerM2 ?? entityPrices.uf);

    const row = {
      'Nombre':          entity.name      ?? entity.id ?? '',
      'Propietario':     actors.owner     ?? actors.name ?? actors.developer ?? '',
      'Estado':          entity.status    ?? '',
      'Comuna':          loc.commune      ?? loc.comuna ?? '',
      'Período':         period.label     ?? period.key ?? '',
      'USD/m²':          _num(period.avgPrice   ?? period.finalPrice),
      'Precio Final (USD)': _num(period.finalPrice ?? period.avgPrice),
      'UF/m²':           ufm2,
      'Superficie (m²)': _surfaceM2(entity),
      'Lotes':           _num(entity.lots?.count ?? (typeof entity.lots === 'number' ? entity.lots : null)),
      'Vacancia (%)':    _num(period.vacancyPercent),
      'Vacancia (m²)':   _num(period.vacancyM2),
    };
    if (lat != null && lng != null) { row['__lat'] = Number(lat); row['__lng'] = Number(lng); }

    return [row];
  }).filter(r => (r['Superficie (m²)'] ?? 0) > 0 || r['Vacancia (%)'] != null || (r['USD/m²'] ?? 0) > 0);
}

function _pointInPolygon(lat, lng, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].lng, yi = poly[i].lat;
    const xj = poly[j].lng, yj = poly[j].lat;
    if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi))
      inside = !inside;
  }
  return inside;
}

async function _fetchPolygon(polygon) {
  const url = INCITI_PROXY_URL.replace(/\/$/, '') + '/' + ENDPOINT_PATH;
  const token = await getIdToken();
  const res = await fetch(url, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body:    JSON.stringify({ market: 'parquesindustriales', polygons: [polygon] }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Error ${res.status}${text ? ': ' + text : ''}`);
  }
  return res.json();
}

export async function queryArea({ polygons, onProgress } = {}) {
  if (!INCITI_PROXY_URL) throw new Error('Falta configurar INCITI_PROXY_URL en js/config.js.');

  const srcPolygon = (polygons ?? [])[0] ?? [];
  const cells      = _gridPartition(srcPolygon);
  const total      = cells.length;

  if (total > 1) onProgress?.(`Área grande — dividida en ${total} zonas. Consultando…`);
  else           onProgress?.('Conectando con Inciti…');

  const seen    = new Map();
  let   fetched = 0;

  let caidas = 0;

  for (const cell of cells) {
    if (total > 1) onProgress?.(`Consultando zona ${++fetched} de ${total}…`);
    let payload;
    try { payload = await _fetchPolygon(cell); }
    catch (err) {
      if (total === 1) throw err;
      console.warn('[Inciti/parquesindustriales] Error en sub-zona:', err.message);
      continue;
    }
    // Fuente caída (failedModules): no es lo mismo que un área sin datos, conviene reintentar.
    if ([].concat(payload.failedModules ?? []).includes('projects') || payload.failedModules?.projects) { caidas++; continue; }
    if (payload.modulesAvailable?.projects === false || payload.projects == null) continue;
    for (const entity of (payload.projects?.entities ?? [])) {
      const key = entity.id ?? entity.name ?? String(seen.size);
      if (!seen.has(key)) seen.set(key, entity);
    }
  }

  if (!seen.size) throw new Error(caidas ? 'Inciti no pudo consultar sus proyectos en este momento (la fuente no respondió). Vuelve a intentar en unos minutos.' : 'El área seleccionada no contiene parques industriales en Inciti.');

  const all = [...seen.values()];
  if (srcPolygon.length < 3) return all;
  return all.filter(e => {
    const lat = e.location?.lat, lng = e.location?.lng;
    return lat != null && lng != null && _pointInPolygon(lat, lng, srcPolygon);
  });
}
