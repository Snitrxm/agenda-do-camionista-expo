/// <reference types="node" />
// Pesquisa do Início por dia, cliente ou local (domain/week → searchDays).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchDays } from '../src/domain/week';
import { fromWall } from '../src/lib/timezone';
import { DayStruct } from '../src/types/models';

const TZ = 'Europe/Lisbon';
const date = fromWall(2026, 11, 17, 6, 0, 0, TZ).toISOString();
const day: DayStruct = {
  id: 'd17',
  userId: 'u',
  date,
  weekStart: false,
  createdAt: date,
  updatedAt: date,
  actions: [
    { id: 'a1', dayId: 'd17', action: 'Carregamento', date, local: 'Santa Perpètua de Mogoda - España', cliente: 'Lípidos', createdAt: date, updatedAt: date },
    { id: 'a2', dayId: 'd17', action: 'Descarga', date, local: 'Meruelo - España', empresaLocal: 'Leche celta Meruelo', createdAt: date, updatedAt: date },
  ],
};
const found = (q: string) => searchDays([day], q, TZ).length === 1;

test('Pesquisa pelo dia, cliente e local; vazio mostra tudo', () => {
  for (const q of ['17', '17/11', 'novembro', 'Lípidos', 'leche celta', 'MERUELO', '']) assert.ok(found(q), q);
});

test('Pesquisa ignora acentos e espaços a mais', () => {
  for (const q of ['lipidos', 'perpetua', 'espana', '  meruelo   leche ']) assert.ok(found(q), q);
});

test('Todas as palavras têm de aparecer', () => {
  assert.equal(found('meruelo lactogal'), false);
  assert.equal(found('18/11'), false);
});
