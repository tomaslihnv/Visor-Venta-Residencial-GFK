import * as XLSX from 'xlsx';

const hoja = (wb, nombre) => XLSX.utils.sheet_to_json(wb.Sheets[nombre], { defval: '', raw: true });

/** Lee el Excel y devuelve { hojas, leer(nombre) }. Lanza si el archivo no es válido. */
export async function abrirExcel(file) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  return {
    hojas: wb.SheetNames,
    leer(nombre) {
      if (!wb.SheetNames.includes(nombre))
        throw new Error(`No encontré la hoja "${nombre}" en el archivo. Hojas disponibles: ${wb.SheetNames.join(', ')}`);
      const rows = hoja(wb, nombre);
      if (!rows.length) throw new Error(`La hoja "${nombre}" está vacía.`);
      return rows;
    },
  };
}

/** hojas: { nombre: filas[] } */
export function descargarExcel(hojas, archivo) {
  const wb = XLSX.utils.book_new();
  for (const [nombre, filas] of Object.entries(hojas))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas),
      nombre.replace(/[[\]:*?/\\]/g, '').slice(0, 31) || 'Hoja', true);
  XLSX.writeFile(wb, archivo);
}

export function csv(columns, rows) {
  const q = v => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\ufeff' + [columns.map(q).join(','), ...rows.map(r => columns.map(c => q(r[c])).join(','))].join('\n');
}
