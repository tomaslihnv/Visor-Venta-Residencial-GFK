import { INCITI_PROXY_URL } from './config.js';
import { getIdToken } from '../shared/auth.js';

const ENDPOINT_PATH = 'get_insights_pro';
const MAX_AREA_KM2  = 25;

// ── Área ───────────────────────────────────────────────────────────────────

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

  const centerLat  = (minLat + maxLat) / 2;
  const boxH       = Math.abs(maxLat - minLat) * 111;
  const boxW       = Math.abs(maxLng - minLng) * 111 * Math.cos(centerLat * Math.PI / 180);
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

// ── Normalización ──────────────────────────────────────────────────────────

function _average(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

// Velocidad de venta de una tipología: promedio mensual de netSales desde su
// primer período hasta el mes en que se consume `umbral` (0–1) de su stock —
// es decir, cuando quedan disponibles ≤ stock × (1 − umbral) — inclusive, por
// si esa fue la venta que cruzó el corte. Si nunca llega al umbral, se usa
// hasta el último período reportado. umbral = 1 equivale a "hasta agotar".
//
// Por qué cortar antes de agotar: las últimas unidades de una tipología se
// venden mucho más lento (cola de rezagados), y esos meses deprimen el
// promedio sin representar el ritmo comercial real del producto.
//
// serie: [{ sales, available, stock }, ...] en orden cronológico.
export function velRate(serie, umbral) {
  const ventas = [];
  for (const m of serie ?? []) {
    ventas.push(m.sales);
    const limite = m.stock > 0 ? m.stock * (1 - umbral) : 0;
    if (m.available <= limite + 1e-9) break;
  }
  return _average(ventas);
}

export function flattenEntities(entities) {
  return entities.flatMap(entity => {
    const loc     = entity.location ?? {};
    const periods = entity.periods ?? [];
    const period  = periods[periods.length - 1];
    if (!period) return [];

    const lat    = loc.lat ?? null, lng = loc.lng ?? null;
    const stages = period.stages ?? [];

    const totalStock  = stages.reduce((s, st) => s + (st.totalStock     ?? 0), 0);
    const totalOferta = stages.reduce((s, st) => s + (st.availableUnits ?? 0), 0);

    // Promedio de netSales por (etapa, programa) sobre la vida VENDIBLE del
    // proyecto (desde su primer período hasta el mes en que se agota esa
    // tipología — available llega a 0 — o hasta el último período reportado
    // si nunca se agota). netSales ya viene mensual y neto por tipología
    // directo de Inciti (no es acumulado).
    //
    // Se usa PROMEDIO, no mediana: con tipologías de poco stock (típico en
    // 1D, con 5-30 unidades repartidas en 30-70+ meses) la venta es tan
    // dispersa que más de la mitad de los meses da 0 aunque el proyecto
    // venda de forma constante — la mediana estructuralmente da 0 en esos
    // casos sin importar qué tan bien venda en términos absolutos. El
    // promedio (total vendido / meses de vida vendible) sí refleja ese
    // ritmo real, y el corte al agotarse (abajo) ya elimina el sesgo
    // opuesto (la cola de meses muertos post-agotamiento inflaría la
    // cantidad de meses sin bajar el numerador, deprimiendo el promedio).
    //
    // Corte: Inciti sigue reportando una tipología agotada (available=0,
    // netSales=0) durante meses o años después de venderse — esos meses no
    // son "no vendió", son "ya no quedaba nada que vender". El corte ya no
    // es fijo al agotarse: se guarda la serie mensual COMPLETA y velRate()
    // la corta según el % de stock consumido que el usuario elige en el
    // input de "Vel. Venta" (ver recomputeVelVenta en data.js).
    const velSeriesByKey = new Map();
    for (const p of periods) {
      for (const st of (p.stages ?? [])) {
        for (const prog of (st.programs ?? [])) {
          const key = `${st.stageCode}::${prog.program}`;
          if (!velSeriesByKey.has(key)) velSeriesByKey.set(key, []);
          velSeriesByKey.get(key).push({
            sales:     Number(prog.netSales)  || 0,
            available: Number(prog.available) || 0,
            stock:     Number(prog.stock)     || 0,
          });
        }
      }
    }

    const base = {
      'Edificio':    entity.name         ?? entity.id ?? '',
      'Propietario': entity.developer    ?? entity.owner ?? '',
      'Tipo':        entity.propertyType ?? entity.type ?? 'Departamento',
      'Estado':      entity.status       ?? '',
      'Comuna':      loc.commune         ?? loc.comuna ?? '',
      'Periodo':     period.label        ?? period.key ?? '',
      // Último período en que Inciti registró datos para este proyecto —
      // NO es "hoy": cada proyecto se deja de encuestar en momentos distintos
      // (algunos siguen al día, otros quedaron con la última foto de hace
      // años), y periods[] nunca se corta porque el proyecto se vendió (el
      // último período casi siempre sigue con availableUnits > 0). Ver tab
      // "Actualización" para la distribución real de esto.
      'Última Actualización': period.key ?? '',
    };
    if (lat != null && lng != null) { base['__lat'] = Number(lat); base['__lng'] = Number(lng); }
    if (totalStock > 0) base['% Vendido'] = (totalStock - totalOferta) / totalStock;

    return stages.flatMap(stage => {
      const dates = stage.dates ?? {};
      return (stage.programs ?? []).map(prog => {
        const velKey = `${stage.stageCode}::${prog.program}`;
        const row = {
          ...base,
          'Tipología':           (prog.program ?? '').replace(/^(\d+D)\d+B$/i, '$1'),
          'Disponibles':         _num(prog.available),
          // Inciti manda priceUF/ufPerM2 = 0 en tipologías agotadas (0
          // disponibles, no hay precio publicado). El stock existe, el
          // precio no: null ("sin dato") en vez de 0 para no bajar promedios.
          'Ticket UF':           _price(prog.priceUF),
          'UF/m²':               _price(prog.ufPerM2),
          'Útil (m²)':           _num(prog.avgUsefulM2),
          'Interior (m²)':       _num(prog.avgUsefulM2),
          'Terraza (m²)':        _num(prog.avgTerraceM2),
          'Stock Programa':      _num(prog.stock),
          'Oferta Programa':     _num(prog.available),
          'Fecha inicio':        dates.constructionStart?.slice(0, 10) ?? '',
          'Fecha inicio ventas': dates.salesStart?.slice(0, 10)        ?? '',
          'Fecha entrega':       dates.delivery?.slice(0, 10)          ?? '',
          // Placeholder inicial (sobre TODAS las tipologías del proyecto) —
          // recomputeVelVenta() la recalcula sobre el subconjunto filtrado en
          // cada applyFilters(). Tiene que existir en la fila desde acá, no
          // solo agregarse después: state.columns se arma una sola vez al
          // cargar los datos (antes de que corra ningún filtro), así que si
          // la clave no está presente en este punto la columna nunca aparece
          // y el resto de la app (comparativa, KPIs, mapa) no la encuentra.
          'Vel. Venta (un./mes)': null,
        };
        // Serie mensual propia de ESTA etapa+tipología — recomputeVelVenta()
        // la corta con velRate() según el % de stock consumido elegido y
        // promedia por tipología sobre las filas filtradas. No enumerable:
        // no aparece como columna en la tabla ni en el CSV exportado.
        Object.defineProperty(row, '__velSerie', { value: velSeriesByKey.get(velKey) ?? [] });
        return row;
      });
      // Antes se descartaban las filas con Ticket UF ≤ 0, lo que borraba del
      // Resumen las tipologías agotadas junto con su stock. Ahora se conservan.
    });
  });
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

function _num(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

function _price(v) {
  const n = _num(v);
  return n != null && n > 0 ? n : null;
}

// ── Fetch ──────────────────────────────────────────────────────────────────

async function _fetchPolygon(polygon) {
  const url = INCITI_PROXY_URL.replace(/\/$/, '') + '/' + ENDPOINT_PATH;
  const token = await getIdToken();
  const res = await fetch(url, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body:    JSON.stringify({ market: 'residencial', polygons: [polygon] }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Error ${res.status}${text ? ': ' + text : ''}`);
  }
  return res.json();
}

export async function queryArea({ polygons, onProgress } = {}) {
  if (!INCITI_PROXY_URL) {
    throw new Error('Falta configurar INCITI_PROXY_URL en js/config.js.');
  }

  const cells = _gridPartition((polygons ?? [])[0] ?? []);
  const total = cells.length;

  if (total > 1) onProgress?.(`Área grande — dividida en ${total} zonas. Consultando…`);
  else           onProgress?.('Conectando con Inciti…');

  const seen = new Map();
  let fetched = 0;

  let caidas = 0;

  for (const cell of cells) {
    if (total > 1) onProgress?.(`Consultando zona ${++fetched} de ${total}…`);
    let payload;
    try { payload = await _fetchPolygon(cell); }
    catch (err) {
      if (total === 1) throw err;
      console.warn('[Inciti/venta] Error en sub-zona:', err.message);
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

  if (!seen.size) {
    throw new Error(caidas ? 'Inciti no pudo consultar sus proyectos en este momento (la fuente no respondió). Vuelve a intentar en unos minutos.' : 'El área seleccionada no contiene proyectos residenciales en Inciti.');
  }

  const originalPolygon = (polygons ?? [])[0] ?? [];
  const all = [...seen.values()];
  if (originalPolygon.length < 3) return all;

  return all.filter(e => {
    const lat = e.location?.lat, lng = e.location?.lng;
    return lat != null && lng != null && _pointInPolygon(lat, lng, originalPolygon);
  });
}
