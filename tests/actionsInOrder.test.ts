/// <reference types="node" />
// Ações do dia por ordem cronológica (domain/days → withActionsInOrder).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withActionsInOrder } from '../src/domain/days';
import { DayActionStruct, DayStruct } from '../src/types/models';

const act = (id: string, action: string, date: string): DayActionStruct => ({ id, dayId: 'd', action, date, local: '', createdAt: date, updatedAt: date });
const day = (actions: DayActionStruct[]): DayStruct => ({ id: 'd', userId: 'u', date: actions[0]?.date ?? '', weekStart: false, createdAt: '', updatedAt: '', actions });

test('Carregamento gravado depois, com hora anterior ao repouso (caso de 17/12) → fica antes do repouso', () => {
  const d = day([
    act('1', 'Partida', '2026-12-17T08:04:19.000Z'),
    act('2', 'Descarga', '2026-12-17T15:41:38.000Z'),
    act('3', 'Pausa 45H + Compensação 21H', '2026-12-17T22:49:03.000Z'),
    act('4', 'Carregamento', '2026-12-17T19:00:00.000Z'),
  ]);
  assert.deepEqual(withActionsInOrder(d).actions?.map((a) => a.id), ['1', '2', '4', '3']);
});

test('Mesma hora → mantém a ordem recebida; já ordenado → devolve o mesmo dia', () => {
  const d = day([act('1', 'Partida', '2026-12-17T08:00:00.000Z'), act('2', 'Pausa 45M', '2026-12-17T08:00:00.000Z')]);
  assert.equal(withActionsInOrder(d), d);
});
