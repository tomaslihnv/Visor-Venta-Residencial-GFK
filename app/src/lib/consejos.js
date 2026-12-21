// Mini tutorial que se lee mientras carga una consulta a Inciti: [dónde está, qué se puede hacer].
// Si cambias o renombras un botón, actualiza acá su consejo.
const COMUNES = [
  ['Mapa', 'Usa "Seleccionar zona" para dibujar un área y quedarte solo con esos proyectos, o excluirlos.'],
  ['Mapa', 'En Mostrar, "Zona consultada" dibuja el área que se pidió a Inciti; con Intensidad regulas su color.'],
  ['Mapa', 'Con "Color" pintas cada proyecto según su valor: rojo es más barato y azul más caro.'],
  ['Mapa', '¿Es para una presentación? Elige el mapa base "Gris con calles" o "Claro sin nombres": los pines resaltan mucho más.'],
  ['Mapa', 'Haz clic en un proyecto de la lista de la derecha para centrar el mapa en él.'],
  ['Mapa', '¿Sacaste proyectos por error? Ctrl + Z deshace la última selección por zona.'],
  ['Mapa y Resumen', 'El número de cada pin en el mapa es el mismo N° de la tabla Resumen.'],
  ['Dibujar Área', 'Elige la herramienta con una tecla: P polígono, R rectángulo, C radio. Con Enter consultas.'],
  ['Dibujar Área', 'Si el área no quedó bien, arrastra sus puntos para ajustarla. No hace falta dibujarla de nuevo.'],
  ['Recurrentes', 'Guarda las áreas o comunas que consultas seguido y repítelas con un clic. Recuerdan los proyectos que elegiste, y arriba puedes buscarlas por nombre, comuna o dueño.'],
  ['Filtros', 'En los rangos, el número gris es el límite real de tus datos. Deja el campo vacío para no limitar.'],
  ['Filtros', '"Exportar filtros" los guarda en un archivo. Para volver a usarlos, arrástralo sobre el panel Filtros.'],
  ['Dispersión', 'Escribe un valor en "Marcar" y agrégala con + para destacarla en el gráfico.'],
  ['Distribución', 'Marca un percentil para ver qué valor le corresponde. El 50 es la mediana. Las etiquetas se arrastran con el mouse, y en Histograma puedes sumar la curva KDE.'],
  ['Gráficos', '"Copiar imagen" muestra cómo va a quedar: elige ahí la proporción, el tamaño del texto y el fondo.'],
  ['Gráficos', 'En "Mostrar" agregas o quitas elementos: los que tienen + no están en el gráfico, los que tienen visto bueno sí.'],
  ['Mapa', 'Para presentar, usa el botón de pantalla completa y quita la "Lista": queda solo el mapa.'],
  ['Mapa y Resumen', 'Al copiar una tabla puedes elegir "Solo datos" para Excel o "Con diseño" para PowerPoint.'],
  ['Filtros', '"Todos" y "Ninguno" marcan o desmarcan la lista completa. Si buscaste algo, solo lo que encontraste.'],
  ['Datos', 'Haz clic en un encabezado para ordenar la tabla. "Exportar CSV" baja solo lo que pasa los filtros.'],
  ['Teclado', 'Con las teclas 1 a 9 saltas de una pestaña a otra. Aprieta ? para ver todos los atajos.'],
  ['Visores', 'Puedes pasar a otro visor y volver: los datos y filtros que cargaste siguen ahí.'],
];
const PROYECTO = [
  ['Mi Proyecto', 'Elige tu proyecto en el panel izquierdo y marca en "Incluir en" dónde quieres compararlo con el mercado.'],
  ['Filtros', 'Con un proyecto elegido, puedes guardar tus filtros con nombre y volver a cargarlos con los íconos del panel Filtros.'],
];
const A_MANO = [
  ['Mi Proyecto', 'Escribe los datos de tu proyecto en el panel izquierdo y marca en "Incluir en" dónde quieres compararlo.'],
  ['Proyectos', 'Con "Agrupar por" cambias las barras: por comuna, por estado o una por cada propiedad.'],
];
const POR_VISOR = {
  venta: [...PROYECTO,
    ['Resumen', 'En "Vel. Venta hasta" eliges hasta qué % vendido del stock se mide la velocidad de venta.'],
    ['Actualización', 'Con "Mostrar desde" dejas fuera los proyectos cuyos datos no se actualizan hace tiempo.'],
    ['Absorción', 'Compara por mes o por trimestre la oferta, las ventas, el % de absorción (ventas del mes / oferta) y el precio. En Mostrar eliges qué barras y líneas ver; en Visual puedes quitar la cuadrícula. Abajo va la frase de resumen para el informe.'],
  ],
  multifamily: [...PROYECTO,
    ['Histórico', 'Elige un proyecto, un programa y un período para ver cómo cambiaron el arriendo y la vacancia.'],
    ['Histórico', '"Portfolio SITU" agrega la vacancia de nuestros portfolios para compararla con el mercado.'],
    ['Cruz', '"Agrupar por programa" deja un solo punto por proyecto y programa, con sus promedios.'],
  ],
  bodegas: A_MANO, parquesindustriales: A_MANO, stripcenters: A_MANO, suelos: A_MANO,
  oficinas: [
    ['Mi Proyecto', 'Escribe los datos de tu edificio en el panel izquierdo y marca en "Incluir en" dónde quieres compararlo.'],
  ],
};

const BARRIO = [
  ['Mapa base', 'Para una presentación usa "Gris con calles" o "Claro sin nombres": los puntos resaltan mucho más.'],
  ['Categorías', 'Desmarca las que no te sirven: salen del mapa y también del resumen.'],
  ['Categorías', 'Marca "Nombres" para rotular cada punto en el mapa. Conviene hacerlo en pocas categorías a la vez.'],
  ['Categorías', 'Con la barra de opacidad puedes atenuar una categoría sin ocultarla.'],
  ['Zona', 'Elige la herramienta con una tecla: P polígono, R rectángulo, C radio, I isócrona.'],
  ['Isócrona', 'La isócrona marca hasta dónde se llega a pie, en auto o en bicicleta en los minutos que elijas.'],
  ['Barrio', 'Los proyectos que cargaste en otros visores aparecen en Barrio: haz clic en uno para armar la zona desde ahí.'],
  ['Zona', 'Con "Ajustar zona" mueves los puntos del área y vuelves a consultar, sin dibujarla de nuevo.'],
  ['Resumen', 'Quita "Resumen en el mapa" si quieres capturar solo los puntos.'],
];

/** Los consejos del visor y los comunes, en orden aleatorio. */
export const consejos = visorId => (visorId === 'barrio' ? BARRIO : [...(POR_VISOR[visorId] ?? []), ...COMUNES])
  .map(c => [Math.random(), c]).sort(([a], [b]) => a - b).map(([, c]) => c);

/** "Consultando zona 3 de 8…" → 0.25 (zonas ya listas), o null si el mensaje no trae avance. */
export function avanceDe(texto) {
  const [, n, total] = texto.match(/zona (\d+) de (\d+)/) ?? [];
  return total ? (n - 1) / total : null;
}
