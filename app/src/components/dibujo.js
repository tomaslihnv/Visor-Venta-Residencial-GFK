// Editor de áreas sobre un mapa Leaflet. Lo usan la consulta a Inciti y
// "Seleccionar zona", para que dibujar sea igual en todas partes.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { calcAreaKm2 } from '../../../js/api.js';
import { circulo, seCruza } from '../lib/geo.js';
import { isocrona } from '../lib/isocrona.js';
import { dec } from '../lib/util.js';
import { useAtajos, useDeshacer, useEscape } from '../lib/teclado.js';

const CERCA = 14; // px para cerrar haciendo clic sobre el primer punto
const AZUL = '#2563eb';
const limpio = ({ lat, lng }) => ({ lat, lng });
const rectangulo = (a, b) => [a, { lat: a.lat, lng: b.lng }, b, { lat: b.lat, lng: a.lng }].map(limpio);
const VACIO = { modo: null, trazando: false, calculando: false, error: null, vertices: 0, forma: null, puedeDeshacer: false };

/**
 * Herramientas: 'poligono' (clic a clic), 'rectangulo' y 'radio' (arrastrar, o
 * clic-mover-clic) e 'isocrona' (clic en el punto de partida; la calcula `pedirIso`).
 * Terminada la forma, sus puntos se arrastran para ajustarla.
 * forma = { tipo, pts, centro?, km?, perfil?, minutos? }; todo cambio se puede deshacer.
 */
export function crearEditor(map, { onCambio, modo: modoInicial = null, forma: formaInicial = null, pedirIso }) {
  const cont = map.getContainer(), capa = L.layerGroup().addTo(map), tiradores = L.layerGroup().addTo(map);
  const area = L.polygon([], { color: AZUL, weight: 2.5, fillOpacity: 0.12, interactive: false }).addTo(capa);
  const trazoLinea = L.polyline([], { color: AZUL, weight: 2.5, interactive: false }).addTo(capa);
  const guia = L.polyline([], { color: AZUL, weight: 1.5, dashArray: '5 4', interactive: false }).addTo(capa);
  const puntos = L.layerGroup().addTo(capa);
  const ayuda = L.tooltip({ direction: 'right', offset: [16, 0], className: 'ayuda-dibujo', interactive: false });
  const zoomDobleClic = map.doubleClickZoom.enabled();

  let modo = null, forma = formaInicial, trazo = [], ancla = null, presionado = null, historial = [];
  let calculando = false, error = null, turnoIso = 0, vivo = true;

  const px = ll => map.latLngToContainerPoint(ll);
  const cerca = (a, b, d) => px(a).distanceTo(px(b)) < d;
  const guardar = () => historial.push(forma);
  const conRadio = (centro, km) => ({ tipo: 'radio', centro: limpio(centro), km, pts: circulo(centro, km) });
  const desdeAncla = ll => modo === 'radio' ? conRadio(ancla, Math.max(0.05, map.distance(ancla, ll) / 1000)) : { tipo: 'rectangulo', pts: rectangulo(ancla, ll) };

  function avisar() {
    onCambio({
      modo, trazando: trazo.length > 0 || !!ancla || calculando, calculando, error, vertices: trazo.length, puedeDeshacer: trazo.length > 0 || historial.length > 0,
      forma: forma && { ...forma, km2: calcAreaKm2(forma.pts), cruzada: seCruza(forma.pts) },
    });
  }

  function pintar(previa = forma) {
    area.setLatLngs(previa?.pts ?? []);
    trazoLinea.setLatLngs(trazo); guia.setLatLngs([]); puntos.clearLayers();
    trazo.forEach((p, i) => L.circleMarker(p, { radius: i ? 4 : 7, color: AZUL, weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(puntos));
    tiradores.clearLayers();
    if (forma && !modo) ponerTiradores();
  }

  // ── Ajustar una forma terminada ──
  function ponerTiradores(enfocar = -1) {
    tiradores.clearLayers();
    const { tipo, pts } = forma;
    if (tipo === 'isocrona') { // el borde lo da el recorrido: solo se mueve el punto de partida
      const m = L.marker(forma.centro, { draggable: true, icon: L.divIcon({ className: 'tirador centro', iconSize: [14, 14] }), title: 'Punto de partida: arrastra para recalcular', zIndexOffset: 2000 }).addTo(tiradores);
      m.on('dragend', () => calcularIso(limpio(m.getLatLng())));
      return;
    }
    const tirador = (ll, clase, titulo, { alEmpezar, alMover, alQuitar }) => {
      const m = L.marker(ll, { draggable: true, icon: L.divIcon({ className: `tirador ${clase}`, iconSize: [14, 14] }), title: titulo, zIndexOffset: 2000 }).addTo(tiradores);
      m.on('dragstart', () => { guardar(); alEmpezar?.(); });
      m.on('drag', () => { alMover(limpio(m.getLatLng()), m); area.setLatLngs(forma.pts); });
      m.on('dragend', () => { ponerTiradores(); avisar(); });
      if (alQuitar) m.on('contextmenu', alQuitar);
      const el = m.getElement();
      el.setAttribute('aria-label', titulo);
      el.addEventListener('keydown', e => {
        const d = { ArrowUp: [0, -8], ArrowDown: [0, 8], ArrowLeft: [-8, 0], ArrowRight: [8, 0] }[e.key];
        if (d) {
          e.preventDefault(); e.stopPropagation();
          guardar(); alEmpezar?.();
          alMover(limpio(map.containerPointToLatLng(px(m.getLatLng()).add(d))), m);
          area.setLatLngs(forma.pts);
          const i = tiradores.getLayers().indexOf(m);
          ponerTiradores(i); avisar();
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && alQuitar) { e.preventDefault(); e.stopPropagation(); alQuitar(); }
      });
      return m;
    };

    if (tipo === 'radio') {
      const este = f => ({ lat: f.centro.lat, lng: Math.max(...f.pts.map(p => p.lng)) });
      let borde;
      const centro = tirador(forma.centro, 'centro', 'Centro: arrastra para mover el área', {
        alMover: ll => { forma = conRadio(ll, forma.km); borde.setLatLng(este(forma)); } });
      borde = tirador(este(forma), '', 'Borde: arrastra para cambiar el radio', {
        alMover: ll => { forma = conRadio(centro.getLatLng(), Math.max(0.05, map.distance(centro.getLatLng(), ll) / 1000)); } });
    } else {
      const ms = pts.map((p, i) => tirador(p, '', tipo === 'rectangulo' ? `Esquina ${i + 1}: arrastra para ajustar`
        : `Punto ${i + 1} de ${pts.length}: arrastra para mover${pts.length > 3 ? ', clic derecho o Supr para quitar' : ''}`, {
        alMover(ll) {
          const n = [...forma.pts];
          n[i] = ll;
          if (tipo === 'rectangulo') { // los vecinos siguen a la esquina; la opuesta queda fija
            const op = n[(i + 2) % 4], a = { lat: ll.lat, lng: op.lng }, b = { lat: op.lat, lng: ll.lng };
            [n[(i + 1) % 4], n[(i + 3) % 4]] = i % 2 ? [b, a] : [a, b];
            ms.forEach((m, k) => k !== i && m.setLatLng(n[k]));
          }
          forma = { ...forma, pts: n };
        },
        alQuitar: tipo === 'poligono' && pts.length > 3 ? () => {
          guardar(); forma = { ...forma, pts: forma.pts.filter((_, k) => k !== i) };
          area.setLatLngs(forma.pts); ponerTiradores(Math.min(i, forma.pts.length - 1)); avisar();
        } : null,
      }));
      // En la mitad de cada lado: arrastrar agrega un punto nuevo. Inciti acepta menos de 100.
      if (tipo === 'poligono' && pts.length < 90) pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length];
        tirador({ lat: (p.lat + q.lat) / 2, lng: (p.lng + q.lng) / 2 }, 'medio', 'Arrastra para agregar un punto', {
          alEmpezar: () => { forma = { ...forma, pts: forma.pts.toSpliced(i + 1, 0, p) }; },
          alMover: ll => { forma = { ...forma, pts: forma.pts.with(i + 1, ll) }; },
        });
      });
    }
    if (enfocar >= 0) tiradores.getLayers()[enfocar]?.getElement().focus();
  }

  // ── Dibujar ──
  function usar(m) {
    cancelarTrazo();
    modo = m;
    cont.classList.toggle('dibujando', !!m);
    map.dragging[m === 'rectangulo' || m === 'radio' ? 'disable' : 'enable']();
    // El segundo clic del doble clic que cierra no debe, además, acercar el mapa.
    if (m) map.doubleClickZoom.disable(); else if (zoomDobleClic) setTimeout(() => map.doubleClickZoom.enable(), 300);
    if (!m) ayuda.remove();
    pintar(); avisar();
  }
  function terminar(f) {
    trazo = []; ancla = presionado = null; forma = f;
    usar(null);
  }
  function cerrar() { if (trazo.length >= 3) terminar({ tipo: 'poligono', pts: trazo }); }
  function cancelarTrazo() {
    if (calculando) { turnoIso++; calculando = false; avisar(); }
    if (!trazo.length && !ancla) return;
    trazo = []; ancla = presionado = null;
    forma = historial.pop() ?? null; // vuelve la forma que había antes de empezar
    pintar(); avisar();
  }
  function deshacer() {
    if (trazo.length > 1) { trazo = trazo.slice(0, -1); pintar(); avisar(); }
    else if (trazo.length || ancla) cancelarTrazo();
    else if (historial.length) { forma = historial.pop(); pintar(); avisar(); }
  }
  function poner(f) { trazo = []; ancla = null; guardar(); terminar(f); }

  async function calcularIso(centro) {
    const n = ++turnoIso;
    calculando = true; error = null; ayuda.remove(); avisar();
    try {
      const f = await pedirIso(centro);
      if (vivo && n === turnoIso) poner(f);
    } catch (err) {
      if (vivo && n === turnoIso) { error = err.message; pintar(); }
    } finally {
      if (vivo && n === turnoIso) { calculando = false; avisar(); }
    }
  }

  /** La herramienta activa (o la de la forma actual) aplicada desde un punto: un proyecto, por ejemplo. */
  function desde(c) {
    c = limpio(c);
    const t = modo ?? forma?.tipo;
    if (t === 'isocrona') return calcularIso(c);
    if (t === 'rectangulo') {
      const [a, , b] = forma?.tipo === 'rectangulo' ? forma.pts : [];
      const dLat = a ? Math.abs(b.lat - a.lat) / 2 : 0.5 / 111.2, dLng = a ? Math.abs(b.lng - a.lng) / 2 : 0.5 / (111.2 * Math.cos(c.lat * Math.PI / 180));
      return poner({ tipo: 'rectangulo', pts: rectangulo({ lat: c.lat - dLat, lng: c.lng - dLng }, { lat: c.lat + dLat, lng: c.lng + dLng }) });
    }
    poner(conRadio(c, forma?.tipo === 'radio' ? forma.km : 1));
  }

  function textoAyuda(ll, previa) {
    if (modo === 'isocrona') return 'Clic en el punto de partida';
    if (modo === 'radio') return previa ? `${dec(previa.km, 2)} km` : 'Arrastra desde el centro hacia afuera';
    if (modo === 'rectangulo') return previa ? `${dec(calcAreaKm2(previa.pts), 1)} km²` : 'Arrastra de una esquina a la otra';
    if (!trazo.length) return 'Clic para marcar el primer punto';
    if (trazo.length < 3) return 'Clic para agregar otro punto';
    return cerca(trazo[0], ll, CERCA) ? 'Clic para cerrar' : `${dec(calcAreaKm2([...trazo, ll]), 1)} km² · Enter para cerrar`;
  }

  const eventos = {
    click(e) {
      if (modo === 'isocrona') return calcularIso(limpio(e.latlng));
      if (modo !== 'poligono') return;
      if (trazo.length >= 3 && cerca(trazo[0], e.latlng, CERCA)) return cerrar();
      if (trazo.length && cerca(trazo.at(-1), e.latlng, 4)) return; // segundo clic de un doble clic
      if (!trazo.length) { guardar(); forma = null; }
      trazo = [...trazo, limpio(e.latlng)];
      pintar(); avisar();
    },
    dblclick: () => { if (modo === 'poligono') cerrar(); },
    mousedown(e) {
      if ((modo !== 'rectangulo' && modo !== 'radio') || e.originalEvent.button) return;
      presionado = e.latlng;
      if (!ancla) { guardar(); forma = null; ancla = limpio(e.latlng); avisar(); }
    },
    mousemove(e) {
      if (!modo) return;
      const previa = ancla ? desdeAncla(e.latlng) : null;
      if (previa) area.setLatLngs(previa.pts);
      if (trazo.length) {
        guia.setLatLngs([trazo.at(-1), e.latlng, ...(trazo.length > 1 ? [trazo[0]] : [])]);
        puntos.getLayers()[0].setStyle({ fillColor: trazo.length >= 3 && cerca(trazo[0], e.latlng, CERCA) ? AZUL : '#fff' });
      }
      ayuda.setLatLng(e.latlng).setContent(textoAyuda(e.latlng, previa)).addTo(map);
    },
    mouseup(e) {
      // Sirve tanto arrastrar como hacer clic, mover y volver a hacer clic.
      if (ancla && presionado && !cerca(ancla, e.latlng, 6)) terminar(desdeAncla(e.latlng));
      presionado = null;
    },
    mouseout: () => ayuda.remove(),
  };
  map.on(eventos);
  usar(modoInicial);

  return {
    usar, cerrar, cancelarTrazo, deshacer, desde,
    limpiar() { if (forma) { guardar(); terminar(null); } },
    radio: (centro, km) => poner(conRadio(centro, km)),
    destruir() {
      onCambio = () => {}; vivo = false;
      trazo = []; forma = ancla = null; // el mapa puede estar ya eliminado: no volver a ponerle tiradores
      usar(null); map.off(eventos); capa.remove(); tiradores.remove();
    },
  };
}

/** Editor atado a un mapa (ref) mientras `activo`. iso = { perfil, minutos } de las isócronas. Devuelve [ref del editor, estado]. */
export function useEditor(mapa, activo, inicial, iso = ISO_INICIAL) {
  const editor = useRef(null), [estado, setEstado] = useState(VACIO), isoActual = useRef(iso);
  isoActual.current = iso;
  useEffect(() => {
    if (!activo) return;
    editor.current = crearEditor(mapa.current, { onCambio: setEstado, pedirIso: c => isocrona(c, isoActual.current), ...inicial });
    return () => { editor.current.destruir(); editor.current = null; setEstado(VACIO); };
  }, [activo]);
  // Cambiar el modo o los minutos recalcula la isócrona que ya está dibujada.
  const forma = estado.forma;
  useEffect(() => {
    if (!estado.modo && forma?.tipo === 'isocrona' && (forma.perfil !== iso.perfil || forma.minutos !== iso.minutos)) editor.current?.desde(forma.centro);
  }, [iso.perfil, iso.minutos]);
  useEscape(() => editor.current.cancelarTrazo(), activo && estado.trazando);
  useDeshacer(() => editor.current.deshacer(), activo);
  useAtajos({
    p: () => editor.current.usar('poligono'), r: () => editor.current.usar('rectangulo'), c: () => editor.current.usar('radio'), i: () => editor.current.usar('isocrona'),
    Backspace: () => editor.current.deshacer(),
  }, activo);
  useAtajos({ Enter: () => editor.current.cerrar() }, activo && estado.trazando);
  return [editor, estado];
}

export const HERRAMIENTAS = [['poligono', 'Polígono', 'P'], ['rectangulo', 'Rectángulo', 'R'], ['radio', 'Radio', 'C'], ['isocrona', 'Isócrona', 'I']];
export const ISO_INICIAL = { perfil: 'foot-walking', minutos: 15 };
