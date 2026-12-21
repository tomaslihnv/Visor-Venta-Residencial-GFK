// Único juego de íconos de la app: trazo de línea, del mismo grosor y del color del texto. Nada de emojis.
const TRAZOS = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  abajo: 'm6 9 6 6 6-6',
  derecha: 'm9 6 6 6-6 6',
  cerrar: 'M18 6 6 18M6 6l12 12',
  mas: 'M12 5v14M5 12h14',
  ok: 'M20 6 9 17l-5-5',
  subir: 'M12 15V3M7 8l5-5 5 5M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
  bajar: 'M12 3v12M7 10l5 5 5-5M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
  copiar: 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2',
  guardar: 'M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM7 3v5h8V3M7 21v-7h10v7',
  carpeta: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
  ajustes: 'M3 6h10M19 6h2M3 12h2M11 12h10M3 18h8M17 18h4M19 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM11 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM17 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  deshacer: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  zona: 'M5 3a2 2 0 0 0-2 2M9 3h1M14 3h1M19 3a2 2 0 0 1 2 2M21 9v1M21 14v1M21 19a2 2 0 0 1-2 2M14 21h1M9 21h1M5 21a2 2 0 0 1-2-2M3 14v1M3 9v1',
  ampliar: 'M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3',
  reducir: 'M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3',
  poligono: 'm12 3 9 6.5L17.5 20h-11L3 9.5Z',
  rectangulo: 'M3 6h18v12H3Z',
  radio: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  isocrona: 'M12 3c4.5 0 8 2.5 8 6.5 0 2.5-1.5 3.5-1 6s-2.5 5-6 4-4 1.5-7-1S3.5 12 4 9s3.5-6 8-6Z M12 11.5h.01',
  casa: 'm3 11 9-8 9 8M5 9.5V21h14V9.5',
  comuna: 'M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 10h5a1 1 0 0 1 1 1v10M2 21h20M8 8h2M8 12h2M8 16h2',
  repetir: 'm17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3',
  teclado: 'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8',
};

export const Icono = ({ n }) => <svg className="icono" viewBox="0 0 24 24" aria-hidden="true"><path d={TRAZOS[n]} /></svg>;
