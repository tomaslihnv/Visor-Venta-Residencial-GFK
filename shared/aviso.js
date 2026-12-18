// ── Avisos junto al botón que los provocó ──────────────────────────────────
// Reemplazan a alert / confirm / prompt del navegador:
//   avisar(boton, 'No se pudo guardar.');
//   if (await confirmar(boton, '¿Eliminar "X"?', 'Eliminar')) …
//   const nombre = await pedir(boton, 'Nombre del filtro', 'valor inicial'); // null si cancela
// popover="auto" ya trae lo difícil: Esc, cerrar con un clic afuera, quedar
// encima de todo y devolver el foco.

function _injectStyles() {
  if (document.getElementById('avisoStyles')) return;
  const style = document.createElement('style');
  style.id = 'avisoStyles';
  style.textContent = `
    .aviso {
      position: fixed; inset: auto; margin: 0; box-sizing: border-box;
      width: max-content; max-width: min(300px, calc(100vw - 16px)); padding: 12px 14px;
      background: #fff; color: #1e293b; border: 1px solid #cbd5e1; border-radius: 8px;
      box-shadow: 0 8px 28px rgba(15,23,42,.22); font: 13px/1.45 system-ui, -apple-system, sans-serif;
    }
    .aviso.alerta-boton { background: #fef2f2; border-color: #fca5a5; color: #991b1b; }
    .aviso p { margin: 0; overflow-wrap: anywhere; }
    .aviso label { display: block; font-weight: 600; }
    .aviso input { display: block; width: 260px; max-width: 100%; box-sizing: border-box; margin-top: 6px; padding: 7px 9px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; font-weight: 400; }
    .aviso .aviso-botones { display: flex; justify-content: flex-end; gap: 6px; margin-top: 10px; }
    @media (prefers-reduced-motion: no-preference) {
      .aviso { animation: aviso-entra .16s ease-out; }
      @keyframes aviso-entra { from { opacity: 0; transform: translateY(var(--desde, -6px)); } }
    }
  `;
  document.head.appendChild(style);
}

/** Abre el aviso pegado al botón. Resuelve con lo que se haya puesto en el.valor al cerrarse. */
function _abrir(boton, el) {
  _injectStyles();
  el.classList.add('aviso');
  el.popover = 'auto';
  // Con un <dialog> abierto, lo que está fuera de él no se puede usar.
  (boton?.closest('dialog') ?? document.body).appendChild(el);

  let r = { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 3, bottom: innerHeight / 3 };
  const colocar = () => {
    if (boton?.isConnected) r = boton.getBoundingClientRect();
    const ancho = el.offsetWidth, alto = el.offsetHeight, gap = 8;
    const arriba = r.bottom + gap + alto > innerHeight && r.top - gap - alto >= 0;
    el.style.left = Math.max(gap, Math.min((r.left + r.right - ancho) / 2, innerWidth - ancho - gap)) + 'px';
    el.style.top  = (arriba ? r.top - gap - alto : r.bottom + gap) + 'px';
    el.style.setProperty('--desde', arriba ? '6px' : '-6px');
  };
  el.showPopover();
  colocar();

  return new Promise(resolve => {
    const fin = new AbortController(), { signal } = fin;
    addEventListener('scroll', colocar, { capture: true, signal });
    addEventListener('resize', colocar, { signal });
    el.addEventListener('toggle', e => {
      if (e.newState !== 'closed') return;
      fin.abort(); el.remove(); resolve(el.valor ?? null);
    }, { signal });
  });
}

export function avisar(boton, texto) {
  const el = document.createElement('div'), p = document.createElement('p');
  el.className = 'alerta-boton';
  el.setAttribute('role', 'alert');
  p.textContent = texto;
  el.append(p);
  return _abrir(boton, el);
}

function _formulario(contenido, aceptar, leer) {
  const el = document.createElement('form'), fila = document.createElement('div');
  fila.className = 'aviso-botones';
  fila.innerHTML = '<button type="button" class="area-btn cancel">Cancelar</button><button class="area-btn primary"></button>';
  const [no, si] = fila.children;
  si.textContent = aceptar;
  no.addEventListener('click', () => el.hidePopover());
  el.addEventListener('submit', e => { e.preventDefault(); el.valor = leer(); el.hidePopover(); });
  el.append(contenido, fila);
  return { el, no };
}

export async function confirmar(boton, texto, aceptar = 'Aceptar') {
  const p = document.createElement('p');
  p.textContent = texto;
  const { el, no } = _formulario(p, aceptar, () => true);
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-label', texto);
  no.autofocus = true; // lo que se confirma acá borra o sobrescribe: Enter sin mirar no debe hacerlo
  return !!await _abrir(boton, el);
}

export function pedir(boton, etiqueta, inicial = '') {
  const label = document.createElement('label'), input = document.createElement('input');
  Object.assign(input, { type: 'text', value: inicial, required: true, pattern: '.*\\S.*', autofocus: true });
  label.append(etiqueta, input);
  const { el } = _formulario(label, 'Guardar', () => input.value.trim());
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', etiqueta);
  const listo = _abrir(boton, el);
  input.select();
  return listo;
}
