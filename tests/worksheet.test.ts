/// <reference types="node" />
// Testes da folha de serviço: uma linha por carga/descarga (dia repetido), só com o que aconteceu nesse dia, e km (features/worksheet/worksheetModel).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildRows,
  chunkPages,
  daysInRange,
  fileBaseName,
  missingFinalKmWarnings,
  rangeError,
  rangeHeader,
  sheetCells,
} from '../src/features/worksheet/worksheetModel';
import { fromWall } from '../src/lib/timezone';
import { DayActionStruct, DayStruct } from '../src/types/models';

const TZ = 'Europe/Lisbon';
let seq = 0;
const at = (y: number, m: number, d: number, h: number, min = 0) => fromWall(y, m, d, h, min, 0, TZ).toISOString();

function act(action: string, date: string, extra: Partial<DayActionStruct> = {}): DayActionStruct {
  return { id: `a${++seq}`, dayId: '', action, date, local: '', createdAt: date, updatedAt: date, ...extra };
}
function day(date: string, departureKm: number | null, arriveKm: number | null, actions: DayActionStruct[]): DayStruct {
  const id = `d${++seq}`;
  return {
    id,
    userId: 'u',
    date,
    weekStart: false,
    departureKm,
    arriveKm,
    createdAt: date,
    updatedAt: date,
    actions: actions.map((a) => ({ ...a, dayId: id })),
  };
}
/** Linha como na tabela do PDF: Dia | Cliente | Local de carga | Local de descarga | Descarga | Km ini | Km fin */
const table = (days: DayStruct[], all = days) =>
  buildRows(days, TZ, all).map((r) => {
    const c = sheetCells(r);
    return [c.day, c.client, c.loadPlace, c.unloadPlace, c.unloaded, c.kmStart, c.kmEnd];
  });

const load = (date: string, company: string) => act('Carregamento', date, { cliente: 'Lactogal', empresaLocal: company });

test('Dia 16 com descarga e nova carga → 2 linhas por ordem de hora (descarga com km inicial; carga com km final)', () => {
  const d15 = day(at(2026, 11, 15, 6), 46500, 46610, [
    act('Partida', at(2026, 11, 15, 6)),
    load(at(2026, 11, 15, 9), 'Lactogal Modivas'),
    act('Chegada', at(2026, 11, 15, 18)),
  ]);
  const d16 = day(at(2026, 11, 16, 6), 46610, 47000, [
    act('Partida', at(2026, 11, 16, 6)),
    act('Descarga', at(2026, 11, 16, 9), { cliente: 'Lactogal', empresaLocal: 'Inleit', local: 'Curtis - España', quantidade: 25000, unidade: 'L' }),
    load(at(2026, 11, 16, 13), 'Lactogal Lugo'),
    act('Chegada', at(2026, 11, 16, 19)),
  ]);
  assert.deepEqual(table([d15, d16]), [
    ['15', 'Lactogal', 'Lactogal Modivas', '–', '–', '46 500', '46 610'],
    ['16', '', '–', 'Inleit, Curtis', '25 000 L', '46 610', '–'],
    ['16', 'Lactogal', 'Lactogal Lugo', '–', '–', '–', '47 000'],
  ]);
});

test('Carga a 30/11 e descarga a 1/12 → a linha de 1/12 não repete o cliente nem o local de carga de 30/11', () => {
  const d30 = day(at(2026, 11, 30, 6), 46000, 46300, [act('Partida', at(2026, 11, 30, 6)), load(at(2026, 11, 30, 10), 'Lactogal Modivas')]);
  const d1 = day(at(2026, 12, 1, 6), 46300, 46700, [
    act('Partida', at(2026, 12, 1, 6)),
    act('Descarga', at(2026, 12, 1, 9), { cliente: 'Lactogal', empresaLocal: 'Inleit', local: 'Curtis - España', quantidade: 25000, unidade: 'L' }),
  ]);
  const all = [d30, d1];
  const december = daysInRange(all, { from: new Date(at(2026, 12, 1, 12)), until: new Date(at(2026, 12, 31, 12)) }, TZ);
  assert.deepEqual(
    december.map((d) => d.id),
    [d1.id]
  );
  assert.deepEqual(table(december, all), [['1', '', '–', 'Inleit, Curtis', '25 000 L', '46 300', '46 700']]);
});

test('c) Carga e descarga no mesmo dia → 2 linhas: a carga com km inicial, a descarga com km final', () => {
  const d = day(at(2026, 11, 17, 6), 47000, 47350, [
    act('Partida', at(2026, 11, 17, 6)),
    load(at(2026, 11, 17, 8), 'Lactogal Modivas'),
    act('Descarga', at(2026, 11, 17, 12), { cliente: 'Lactogal', empresaLocal: 'Inleit', local: 'Curtis - España', quantidade: 24000, unidade: 'L' }),
    act('Chegada', at(2026, 11, 17, 18)),
  ]);
  assert.deepEqual(table([d]), [
    ['17', 'Lactogal', 'Lactogal Modivas', '–', '–', '47 000', '–'],
    ['17', '', '–', 'Inleit, Curtis', '24 000 L', '–', '47 350'],
  ]);
});

test('d) Jornada terminada sem km de chegada → "Falta o km final do dia X"', () => {
  const closedNoKm = day(at(2026, 11, 18, 6), 47350, null, [act('Partida', at(2026, 11, 18, 6)), act('Pausa 11H', at(2026, 11, 18, 19))]);
  const closedKmZero = day(at(2026, 11, 19, 6), 47600, 0, [act('Partida', at(2026, 11, 19, 6)), act('Chegada', at(2026, 11, 19, 18))]);
  const closedOk = day(at(2026, 11, 20, 6), 47900, 48200, [act('Partida', at(2026, 11, 20, 6)), act('Chegada', at(2026, 11, 20, 18))]);
  const stillOpen = day(at(2026, 11, 21, 6), 48200, null, [act('Partida', at(2026, 11, 21, 6))]);
  assert.deepEqual(missingFinalKmWarnings([closedNoKm, closedKmZero, closedOk, stillOpen], TZ), [
    'Falta o km final do dia 18',
    'Falta o km final do dia 19',
  ]);
});

test('Dia só a conduzir antes de uma descarga (caso de 13/12) → a cisterna ia carregada: "–", não "Em vazio"', () => {
  const d12 = day(at(2026, 12, 12, 5), 57797, 58552, [
    act('Partida', at(2026, 12, 12, 5)),
    act('Carregamento', at(2026, 12, 12, 6), { empresaLocal: 'Lactogal', local: 'Modivas - Portugal' }),
    act('Descarga', at(2026, 12, 12, 14), { local: 'Navia - Espanha' }),
  ]);
  const d13 = day(at(2026, 12, 13, 5), 58552, 59305, [act('Partida', at(2026, 12, 13, 5)), act('Pausa 11H', at(2026, 12, 13, 16))]);
  const d14 = day(at(2026, 12, 14, 5), 59305, 59892, [act('Partida', at(2026, 12, 14, 5)), act('Descarga', at(2026, 12, 14, 13), { local: 'Santa Perpètua de Mogoda - Espanha' })]);
  assert.deepEqual(table([d13, d14], [d12, d13, d14]), [
    ['13', '', '–', '–', '–', '58 552', '59 305'],
    ['14', '', '–', 'Santa Perpètua de Mogoda', '–', '59 305', '59 892'],
  ]);
});

test('Dia sem cargas nem descargas e sem nada na cisterna → 1 linha "Em vazio" com os km', () => {
  const d = day(at(2026, 11, 22, 6), 48200, 48500, [act('Partida', at(2026, 11, 22, 6)), act('Chegada', at(2026, 11, 22, 18))]);
  assert.deepEqual(table([d]), [['22', '', 'Em vazio', '–', '–', '48 200', '48 500']]);
});

test('Dia só a conduzir com carga na cisterna → sem cliente, tudo "–"; com a cisterna vazia → "Em vazio"', () => {
  const d18 = day(at(2026, 11, 18, 6), 48505, 49218, [act('Partida', at(2026, 11, 18, 6)), load(at(2026, 11, 18, 10), 'Lactogal Modivas')]);
  const d19 = day(at(2026, 11, 19, 6), 49218, 49877, [act('Partida', at(2026, 11, 19, 6)), act('Chegada', at(2026, 11, 19, 18))]);
  const d20 = day(at(2026, 11, 20, 6), 49877, 50300, [
    act('Partida', at(2026, 11, 20, 6)),
    act('Descarga', at(2026, 11, 20, 9), { empresaLocal: 'Inleit', quantidade: 24000, unidade: 'L' }),
  ]);
  const d21 = day(at(2026, 11, 21, 6), 50300, 50600, [act('Partida', at(2026, 11, 21, 6)), act('Chegada', at(2026, 11, 21, 18))]);
  const all = [d18, d19, d20, d21];
  assert.deepEqual(table(all), [
    ['18', 'Lactogal', 'Lactogal Modivas', '–', '–', '48 505', '49 218'],
    ['19', '', '–', '–', '–', '49 218', '49 877'],
    ['20', '', '–', 'Inleit', '24 000 L', '49 877', '50 300'],
    ['21', '', 'Em vazio', '–', '–', '50 300', '50 600'],
  ]);
});

test('Várias cargas no dia → uma linha por ação, por ordem de hora, com o dia repetido', () => {
  const d = day(at(2026, 11, 23, 6), 1000, 1500, [
    act('Partida', at(2026, 11, 23, 6)),
    act('Carregamento', at(2026, 11, 23, 7), { cliente: 'Mimosa', empresaLocal: 'Mimosa Porto' }),
    act('Carregamento', at(2026, 11, 23, 8), { cliente: 'Lactogal', empresaLocal: 'Lactogal Modivas' }),
    act('Descarga', at(2026, 11, 23, 12), { empresaLocal: 'Inleit', quantidade: 10000, unidade: 'kg' }),
  ]);
  assert.deepEqual(table([d]), [
    ['23', 'Mimosa', 'Mimosa Porto', '–', '–', '1000', '–'],
    ['23', 'Lactogal', 'Lactogal Modivas', '–', '–', '–', '–'],
    ['23', '', '–', 'Inleit', '10 000 kg', '–', '1500'],
  ]);
});

test('PDF do Alexandre: dia 17 só com descarga → sem cliente nem local de carga (as cargas foram a 13/11 e 16/11)', () => {
  const d13 = day(at(2026, 11, 13, 6), 46607, 47099, [act('Partida', at(2026, 11, 13, 6)), act('Carregamento', at(2026, 11, 13, 9), { empresaLocal: 'Mídias' })]);
  const d16 = day(at(2026, 11, 16, 6), 47099, 47810, [
    act('Partida', at(2026, 11, 16, 6)),
    act('Carregamento', at(2026, 11, 16, 10), { cliente: 'Lactogal', empresaLocal: 'Lactogal', local: 'Modivas - Portugal' }),
  ]);
  const d17 = day(at(2026, 11, 17, 6), 47810, 48505, [
    act('Partida', at(2026, 11, 17, 6)),
    act('Descarga', at(2026, 11, 17, 10), {
      cliente: 'Leche celta Meruelo',
      empresaLocal: 'Leche celta Meruelo',
      local: 'Meruelo - España',
      quantidade: 24017,
      unidade: 'L',
    }),
  ]);
  const all = [d13, d16, d17];
  assert.deepEqual(table([d17], all), [['17', '', '–', 'Leche celta Meruelo, Meruelo', '24 017 L', '47 810', '48 505']]);
});

// Exemplo do pedido: dia 15 carga Lactogal em Lactogal Modivas; dia 16 descarga em Inleit (Curtis), 25 000 L.
function example() {
  const d15 = day(at(2026, 11, 15, 6), 46500, 46610, [
    act('Partida', at(2026, 11, 15, 6)),
    load(at(2026, 11, 15, 9), 'Lactogal Modivas'),
    act('Chegada', at(2026, 11, 15, 18)),
  ]);
  const d16 = day(at(2026, 11, 16, 6), 46610, 47000, [
    act('Partida', at(2026, 11, 16, 6)),
    act('Descarga', at(2026, 11, 16, 9), { empresaLocal: 'Inleit', local: 'Curtis - España', quantidade: 25000, unidade: 'L' }),
    act('Chegada', at(2026, 11, 16, 19)),
  ]);
  return [d15, d16];
}
const range = (from: [number, number], until: [number, number]) => ({
  from: new Date(at(2026, from[0], from[1], 12)),
  until: new Date(at(2026, until[0], until[1], 12)),
});

test('a) De 15/11 a 16/11 com o exemplo → 2 linhas, cada uma só com o seu dia', () => {
  const all = example();
  const r = range([11, 15], [11, 16]);
  assert.deepEqual(table(daysInRange(all, r, TZ), all), [
    ['15', 'Lactogal', 'Lactogal Modivas', '–', '–', '46 500', '46 610'],
    ['16', '', '–', 'Inleit, Curtis', '25 000 L', '46 610', '47 000'],
  ]);
  assert.equal(rangeError(r, TZ), null);
  assert.deepEqual(rangeHeader(r, TZ), { label: 'Período:', value: '15/11/2026 a 16/11/2026' });
  assert.equal(fileBaseName('12-AB-34', r, TZ), 'Registo servico 12-AB-34 15-11-2026 a 16-11-2026');
});

test('b) De 16/11 a 16/11 → 1 linha, só com a descarga do dia 16', () => {
  const all = example();
  const r = range([11, 16], [11, 16]);
  const only16 = daysInRange(all, r, TZ);
  assert.equal(only16.length, 1);
  assert.deepEqual(table(only16, all), [['16', '', '–', 'Inleit, Curtis', '25 000 L', '46 610', '47 000']]);
  assert.deepEqual(rangeHeader(r, TZ), { label: 'Dia:', value: '16/11/2026' });
});

test('d) "Até" antes de "De" → erro (o ecrã desativa os botões)', () => {
  assert.equal(rangeError(range([11, 16], [11, 15]), TZ), '"Até" não pode ser antes de "De".');
  // Mesmo dia com horas diferentes não é erro.
  assert.equal(rangeError({ from: new Date(at(2026, 11, 16, 20)), until: new Date(at(2026, 11, 16, 8)) }, TZ), null);
});

test('PDF: linhas que não cabem numa folha passam para a seguinte (22 por folha)', () => {
  const rows = Array.from({ length: 50 }, (_, i) => i);
  assert.deepEqual(chunkPages(rows, 22).map((p) => p.length), [22, 22, 6]);
  assert.deepEqual(chunkPages(rows.slice(0, 22), 22).map((p) => p.length), [22]);
  // Sem linhas continua a haver uma folha (em branco).
  assert.deepEqual(chunkPages([], 22), [[]]);
});

test('Folha de 14/12: descarga sem carregamento nesse dia → não aparece o cliente da carga de outro dia', () => {
  const d16 = day(at(2026, 11, 16, 6), 1000, 1200, [act('Partida', at(2026, 11, 16, 6)), load(at(2026, 11, 16, 15), 'Lactogal Modivas')]);
  const d17 = day(at(2026, 11, 17, 6), 1200, 1500, [
    act('Partida', at(2026, 11, 17, 6)),
    act('Descarga', at(2026, 11, 17, 9), { cliente: ' lactogal', empresaLocal: 'Inleit', quantidade: 25000, unidade: 'L' }),
  ]);
  const all = [d16, d17];
  assert.deepEqual(table([d17], all), [['17', '', '–', 'Inleit', '25 000 L', '1200', '1500']]);
});

test('Carga descarregada em dois sítios no dia seguinte → 2 linhas, uma por descarga, sem cliente', () => {
  const d16 = day(at(2026, 11, 16, 6), 1000, 1200, [act('Partida', at(2026, 11, 16, 6)), load(at(2026, 11, 16, 15), 'Lactogal Modivas')]);
  const d17 = day(at(2026, 11, 17, 6), 1200, 1500, [
    act('Partida', at(2026, 11, 17, 6)),
    act('Descarga', at(2026, 11, 17, 9), { empresaLocal: 'Inleit', quantidade: 15000, unidade: 'L' }),
    act('Descarga', at(2026, 11, 17, 12), { empresaLocal: 'Queijaria', quantidade: 10000, unidade: 'L' }),
  ]);
  assert.deepEqual(table([d17], [d16, d17]), [
    ['17', '', '–', 'Inleit', '15 000 L', '1200', '–'],
    ['17', '', '–', 'Queijaria', '10 000 L', '–', '1500'],
  ]);
});
