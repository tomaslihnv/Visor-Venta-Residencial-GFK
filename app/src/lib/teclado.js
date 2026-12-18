import { useEffect, useRef } from 'react';

/** ¿El foco está en algo donde se escribe? Ahí los atajos de una letra no aplican. */
export const esCampo = el => !!el?.matches?.('input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file]), textarea, select');

// ── Esc: cierra siempre lo que está más arriba, de a una capa ──
const capas = [];
// Las ventanas de shared/ también las usan los visores antiguos y no manejan
// Esc; se cierran desde acá con su propio botón, sin modificarlas.
const COMPARTIDAS = [['#mypFormView', '#mypFormBackBtn'], ['#mypModalOverlay', '#mypCloseBtn'], ['#sfModalOverlay', '#sfCloseBtn']];
const visible = sel => document.querySelector(sel)?.checkVisibility();
const hayVentana = () => !!document.querySelector('dialog[open], :popover-open') || COMPARTIDAS.some(([v]) => visible(v));
let volverA = null;
/** Al cambiar de visor: lo que abrió el anterior ya no tiene a quién devolverle la elección. */
export const cerrarCompartidas = () => ['#mypCloseBtn', '#sfCloseBtn'].forEach(b => document.querySelector(b)?.click());

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open], :popover-open')) return; // <dialog> y los avisos se cierran solos
  const ventana = COMPARTIDAS.find(([v]) => visible(v));
  if (ventana) {
    document.querySelector(ventana[1]).click();
    if (!hayVentana()) volverA?.focus();
  } else if (e.target.matches?.('input, textarea') && esCampo(e.target) && e.target.value) e.target.blur(); // con algo escrito, primero se sale del campo
  else capas.at(-1)?.();
});

/** Mientras `activo`, Esc llama a fn (si no hay otra capa abierta encima). */
export function useEscape(fn, activo = true) {
  const ref = useRef(); ref.current = fn;
  useEffect(() => {
    if (!activo) return;
    const capa = () => ref.current();
    capas.push(capa);
    return () => { capas.splice(capas.indexOf(capa), 1); };
  }, [activo]);
}

/** Atajos de una tecla: { r: fn, '?': fn }. No corren al escribir, con Ctrl/Alt ni con una ventana abierta. */
export function useAtajos(teclas, activo = true) {
  const ref = useRef(); ref.current = teclas;
  useEffect(() => {
    if (!activo) return;
    const tecla = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || esCampo(e.target) || hayVentana()) return;
      // Enter y espacio sobre un botón o enlace ya hacen lo suyo.
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('button, a, summary, [role=button]')) return;
      const fn = ref.current[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (fn) { e.preventDefault(); fn(); }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [activo]);
}

/** Ctrl+Z / Cmd+Z, sin quitárselo a los campos de texto. */
export function useDeshacer(fn, activo = true) {
  const ref = useRef(); ref.current = fn;
  useEffect(() => {
    if (!activo) return;
    const tecla = e => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !esCampo(e.target) && !hayVentana()) { e.preventDefault(); ref.current(); }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [activo]);
}

/** Abre una ventana de shared/ dejando el foco adentro; con Esc vuelve a donde estaba. */
export function abrirVentana(abrir, overlay) {
  volverA = document.activeElement;
  abrir();
  requestAnimationFrame(() => [...document.querySelectorAll(`${overlay} button, ${overlay} input`)].find(b => b.checkVisibility())?.focus());
}

/** Props para que un elemento que no es <button> se pueda usar con Tab + Enter/espacio. */
export const comoBoton = fn => ({
  role: 'button', tabIndex: 0, onClick: fn,
  onKeyDown: e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fn(e); } },
});

/** Flechas ← → Inicio Fin entre los hermanos de una lista de pestañas. */
export function moverFoco(e) {
  const items = [...e.currentTarget.children], i = items.indexOf(document.activeElement);
  const n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key];
  if (i < 0 || n == null) return;
  e.preventDefault();
  const sig = items.at(n % items.length);
  sig.focus(); sig.click();
}
