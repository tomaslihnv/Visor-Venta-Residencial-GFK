// Lo que no puede romperse en silencio: filtrar y leer filtros guardados (incluidos los del visor antiguo).
import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarFiltros, cargar, fechaATrimestre, filtrosVacios, resolverFiltros, serializar } from '../src/lib/filtros.js';
import { mediana, regresion } from '../src/lib/estadistica.js';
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
  assert.equal(cuenta(base, { search: 'BAJO' }), 2);
  assert.equal(cuenta({ ...base, multi: { tipologia: ['S'] } }), 1); // los studios vienen como 1D
  assert.equal(cuenta({ ...base, supRanges: { '2D': { min: null, max: 70 } } }), 2);
  assert.equal(cuenta({ ...base, excluidos: ['Bajo'] }), 1);
});

test('filtro guardado: ida y vuelta, y limpia lo que no trae', () => {
  const F = { ...base, multi: { tipologia: ['2D'] }, ranges: { ...base.ranges, ufm2: { min: 75, max: null } }, excluidos: ['Alto'] };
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
