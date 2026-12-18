import L from 'leaflet';

const CERCA = 14; // px para "cerrar" haciendo clic sobre el primer vértice

/**
 * Dibuja un polígono a clics sobre un mapa Leaflet. Lo usan tanto "Seleccionar
 * zona" como el área de consulta a Inciti. Se cierra con clic en el primer
 * vértice, con doble clic o llamando a cerrar(). Devuelve { cerrar, cancelar }.
 */
export function dibujarPoligono(map, { onCambio, onListo }) {
  const capa = L.layerGroup().addTo(map), pts = [], cont = map.getContainer();
  const trazo = L.polyline([], { color: '#2563eb', weight: 2.5, interactive: false }).addTo(capa);
  const guia = L.polyline([], { color: '#2563eb', weight: 1.5, dashArray: '5 4', opacity: 0.6, interactive: false }).addTo(capa);
  let inicio = null;
  const dobleClic = map.doubleClickZoom.enabled();
  map.doubleClickZoom.disable();
  cont.style.cursor = 'crosshair';

  const enInicio = ll => pts.length >= 3 && map.latLngToContainerPoint(pts[0]).distanceTo(map.latLngToContainerPoint(ll)) < CERCA;
  const clic = e => {
    if (enInicio(e.latlng)) return cerrar();
    // El segundo clic de un doble clic cae en el mismo lugar: no es un vértice nuevo.
    const ult = pts[pts.length - 1];
    if (ult && map.latLngToContainerPoint(ult).distanceTo(map.latLngToContainerPoint(e.latlng)) < 4) return;
    pts.push(e.latlng);
    trazo.setLatLngs(pts);
    const m = L.circleMarker(e.latlng, { radius: pts.length === 1 ? 7 : 4, color: '#2563eb', weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(capa);
    inicio ??= m;
    onCambio?.(pts.length);
  };
  const mover = e => {
    if (!pts.length) return;
    guia.setLatLngs([pts[pts.length - 1], e.latlng]);
    inicio.setStyle({ fillColor: enInicio(e.latlng) ? '#2563eb' : '#fff' });
  };
  const doble = () => { if (pts.length >= 3) cerrar(); };
  map.on({ click: clic, mousemove: mover, dblclick: doble });

  function cancelar() {
    map.off({ click: clic, mousemove: mover, dblclick: doble });
    capa.remove();
    cont.style.cursor = '';
    if (dobleClic) setTimeout(() => map.doubleClickZoom.enable(), 0);
  }
  function cerrar() {
    if (pts.length < 3) return;
    cancelar();
    onListo(pts.map(({ lat, lng }) => ({ lat, lng })));
  }
  return { cerrar, cancelar };
}
