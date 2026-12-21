// Lo que no puede romperse en silencio: filtrar y leer filtros guardados (incluidos los del visor antiguo).
import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarFiltros, cargar, fechaATrimestre, filtrosVacios, resolverFiltros, serializar } from '../src/lib/filtros.js';
import { mediana, medianaPonderada, regresion } from '../src/lib/estadistica.js';
import { circulo, seCruza, zonasDeConsulta } from '../src/lib/geo.js';
import { absorcion, serie, vacancia, vacanciaPortfolio } from '../src/lib/historico.js';
import { normalizar } from '../src/lib/excel.js';
import { avanceDe } from '../src/lib/consejos.js';
import { formatearTabla } from '../src/lib/portapapeles.js';
import { fmtTipo } from '../src/lib/util.js';

const filas = [
  { Edificio: 'Alto', Tipología: '1D', Útil: 30, 'UF/m²': 100 },
  { Edificio: 'Bajo', Tipología: '2D', Útil: 60, 'UF/m²': 80 },
  { Edificio: 'Bajo', Tipología: '2D', Útil: 90, 'UF/m²': 70 },
];
const columns = Object.keys(filas[0]).map(name => ({ name, type: typeof filas[0][name] }));
const defs = resolverFiltros([
  { key: 'tipologia', cands: ['tipologia'], type: 'multi', label: 'Tipología', conStudio: true },
  { key: 'sup', cands: ['util'], type: 'rangoTipo', label: 'Útil' },
  { key: 'ufm2', cands: ['uf/m'], type: 'rango', label: 'UF/m²' },
  { key: 'nada', cands: ['no existe'], type: 'multi', label: 'X' },
], columns);
const ops = { tipoCol: 'Tipología', tipoDe: fmtTipo, proyCol: 'Edificio' };
const cuenta = (F, extra) => aplicarFiltros(filas, defs, F, { ...ops, ...extra }).length;
const base = filtrosVacios(defs);

test('filtros', () => {
  assert.equal(defs.length, 3);
  assert.equal(cuenta(base), 3);
  const todos = { ...base, multi: { ...base.multi, tipologia: ['1D', '2D'] } };
  assert.equal(aplicarFiltros([...filas, { Edificio: 'Sin tipo' }], defs, todos, ops).length, 4, 'con todo marcado no se pierden filas sin el dato');
  assert.equal(cuenta(base, { search: 'BAJO' }), 2);
  assert.equal(cuenta({ ...base, multi: { tipologia: ['S'] } }), 1); // los studios vienen como 1D
  assert.equal(cuenta({ ...base, supRanges: { '2D': { min: null, max: 70 } } }), 2);
  assert.equal(cuenta({ ...base, excluidos: ['Bajo'] }), 1);
});

test('filtro guardado: ida y vuelta, y limpia lo que no trae', () => {
  const F = { ...base, multi: { tipologia: ['2D'] }, ranges: { ...base.ranges, ufm2: { min: 75, max: null } }, excluidos: ['Alto'], freshMin: '2025-Q2' };
  const data = JSON.parse(JSON.stringify(serializar(F)));
  assert.deepEqual(cargar(base, data, defs, filas), F);
  assert.deepEqual(cargar(F, { multi: { tipologia: ['9D'] }, excludedProyectos: null }, defs, filas).multi.tipologia, []);
});

test('estadística y fechas', () => {
  assert.equal(mediana([4, 1, 3, 2]), 2.5);
  const r = regresion([{ x: 1, y: 3 }, { x: 2, y: 5 }, { x: 3, y: 7 }]);
  assert.ok(Math.abs(r.m - 2) < 1e-9 && Math.abs(r.b - 1) < 1e-9);
  assert.equal(fechaATrimestre('2027-01-01'), 'Q1 2027');
});

test('filtro guardado por un visor de js/core (rangos en "slider")', () => {
  const F = cargar(base, { multi: {}, slider: { ufm2: { min: 75, max: null } } }, defs, filas);
  assert.deepEqual(F.ranges.ufm2, { min: 75, max: null });
  assert.deepEqual(serializar(F).slider.ufm2, { min: 75, max: null });
});

test('área dibujada', () => {
  const p = (lat, lng) => ({ lat, lng }), cuadrado = [p(0, 0), p(0, 1), p(1, 1), p(1, 0)];
  assert.equal(seCruza(cuadrado), false);
  assert.equal(seCruza([p(0, 0), p(1, 1), p(0, 1), p(1, 0)]), true);
  const c = p(-33.45, -70.65);
  assert.equal(zonasDeConsulta(circulo(c, 1)), 1);
  assert.ok(zonasDeConsulta(circulo(c, 15)) > 1);
});

test('histórico multifamily', () => {
  const f = (k, Stock, Disponibilidad) => ({ 'Período Key': k, Stock, Disponibilidad });
  const datos = [f('2024-Q1', 100, 50), f('2024-Q1', 900, 50), f('2024-Q2', 1000, 60)];
  assert.equal(vacancia(datos.slice(0, 2)), 10); // ponderada por stock, no el promedio de 50% y 5,6%
  assert.deepEqual([...serie(datos, absorcion)], [['2024-Q1', null], ['2024-Q2', 40]]);
  assert.deepEqual(vacanciaPortfolio([{ Fecha: 'ene-24', 'Arriendos acumulados reales (%)': '80%' }, { Fecha: 'feb-24', 'Arriendos acumulados reales (%)': '90%' }]), { '2024-Q1': 15 });
  assert.equal(medianaPonderada([[1, 1], [5, 10], [9, 1]]), 5);
});

test('avance de una consulta a Inciti', () => {
  assert.equal(avanceDe('Consultando zona 3 de 8…'), 0.25);
  assert.equal(avanceDe('Conectando con Inciti…'), null);
});

test('encabezados del Excel de los visores comerciales', () => {
  const [a, b] = normalizar([
    { 'area (m²)': '', 'Superficie (m²)': 500, 'PRECIO UF/M²': 2, Latitud: '-33.4', Longitud: '-70.6', Otra: 'x' },
    { 'area (m²)': 300, 'Superficie (m²)': '', Latitud: '', Longitud: '' },
  ], { 'Área (m²)': 'Superficie (m²)', 'Precio UF/m²': 'UF/m²' });
  assert.deepEqual(a, { 'Superficie (m²)': 500, 'UF/m²': 2, __lat: -33.4, __lng: -70.6, Otra: 'x' });
  assert.deepEqual(b, { 'Superficie (m²)': 300 });
});

test('formato de la tabla copiada', () => {
  const html = '<table><tr><td class="a" style="font-size:8pt;color:red;background:#000;padding:1px"><span style="font-size:8pt;">x</span></td></tr></table>';
  assert.match(formatearTabla(html, { estilo: 'diseno', fs: 10 }), /font-size:10pt;color:red;background:#000/);
  const simple = formatearTabla(html, { estilo: 'simple', fs: 8 });
  assert.ok(!/red|#000/.test(simple) && /padding:1px;color:#111/.test(simple) && simple.includes('<span style="font-size:8pt;">'));
  assert.ok(!/8pt|red/.test(formatearTabla(html, { estilo: 'datos', fs: 8 })));
});
