/// <reference types="node" />
// Repouso 9H que, na prática, durou 11h ou mais: conta como 11H e não gasta reduzida.
// Correr: npm test

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countReducedRests, getDayLimit } from '../src/domain/amplitude';
import { getRestLabel, getRestPeriod } from '../src/domain/restTracking';
import { computeWeekCounters } from '../src/domain/week';
import { fromWall } from '../src/lib/timezone';
import { DayActionStruct, DayStruct } from '../src/types/models';

const TZ = 'Europe/Lisbon';
const H = 3600 * 1000;
const MIN = 60 * 1000;
let seq = 0;

// 30/11/2026 é segunda-feira; 05/12 sábado; 06/12 domingo.
const at = (d: number, h: number, m = 0) => (d >= 30 ? fromWall(2026, 11, d, h, m, 0, TZ) : fromWall(2026, 12, d, h, m, 0, TZ));
const plus = (base: Date, ms: number) => new Date(base.getTime() + ms);

function act(action: string, date: Date): DayActionStruct {
  const iso = date.toISOString();
  return { id: `a${++seq}`, dayId: 'd', action, date: iso, local: 'Pontedeume - Espanha', createdAt: iso, updatedAt: iso };
}
const day = (weekStart: boolean, ...actions: DayActionStruct[]): DayStruct => {
  const id = `d${++seq}`;
  return {
    id,
    userId: 'u',
    date: actions[0].date,
    weekStart,
    createdAt: actions[0].date,
    updatedAt: actions[0].date,
    actions: actions.map((a) => ({ ...a, dayId: id })),
  };
};

/** Sábado 05/12 (início da semana) com Repouso 9H às 23:35 e Partida no domingo `restMs` depois. */
function saturday(restMs: number | null) {
  const restStart = at(5, 23, 35);
  const sat = day(true, act('Partida', at(5, 9)), act('Pausa 9H', restStart));
  const rest = sat.actions![1];
  const days = restMs == null ? [sat] : [sat, day(false, act('Partida', plus(restStart, restMs)))];
  return { rest, restStart, days };
}

test('Repouso 9H com Partida 11h01 depois → conta como 11H: reduzidas 0/3, Repouso 11H 1', () => {
  const { rest, restStart, days } = saturday(11 * H + MIN);
  const c = computeWeekCounters(days, TZ, plus(restStart, 11 * H + 12 * MIN).getTime());
  assert.equal(c?.reducedRests, 0);
  assert.equal(c?.normalRests, 1);
  assert.equal(getRestPeriod(rest, days)?.countedAsNormalDaily, true);
  const l = getRestLabel(rest, days);
  assert.equal(l?.kind, 'daily-normal');
  assert.equal(l?.text, 'Real: 11h01 · contou como 11H ✓');
});

test('Repouso 9H com Partida 10h59 depois → continua a ser reduzida', () => {
  const { rest, restStart, days } = saturday(10 * H + 59 * MIN);
  const c = computeWeekCounters(days, TZ, plus(restStart, 12 * H).getTime());
  assert.equal(c?.reducedRests, 1);
  assert.equal(c?.normalRests, 0);
  assert.equal(getRestLabel(rest, days)?.text, 'Real: 10h59 ✓');
});

test('Repouso 9H ainda sem Partida: reduzida até às 11h; a partir daí já conta como 11H', () => {
  const { restStart, days } = saturday(null);
  const before = computeWeekCounters(days, TZ, plus(restStart, 10 * H).getTime());
  assert.equal(before?.reducedRests, 1);
  assert.equal(before?.normalRests, 0);
  const after = computeWeekCounters(days, TZ, plus(restStart, 11 * H).getTime());
  assert.equal(after?.reducedRests, 0);
  assert.equal(after?.normalRests, 1);
});

test('3 Repousos 9H mas um durou 11h30 → só 2 reduzidas: limite 15h e Repouso 9H permitido', () => {
  const days = [
    day(true, act('Partida', at(30, 6)), act('Pausa 9H', at(30, 20))), // 10h → reduzida
    day(false, act('Partida', at(1, 6)), act('Pausa 9H', at(1, 19))), // 11h30 → conta como 11H
    day(false, act('Partida', at(2, 6, 30)), act('Pausa 9H', at(2, 20))), // 10h → reduzida
  ];
  const today = day(false, act('Partida', at(3, 6)));
  days.push(today);
  assert.equal(countReducedRests(days, TZ, at(3, 6).getTime()), 2);
  const limit = getDayLimit(today, days, TZ, at(3, 10).getTime());
  assert.equal(limit.reducedRests, 2);
  assert.equal(limit.limitHours, 15);
  assert.equal(limit.canTakeNineHourRest, true);

  const c = computeWeekCounters(days, TZ, at(3, 10).getTime());
  assert.equal(c?.reducedRests, 2);
  assert.equal(c?.normalRests, 1);
});

test('Repouso 9H com Partida 30h depois → conta como semanal, não como 11H', () => {
  const { rest, days } = saturday(30 * H);
  const period = getRestPeriod(rest, days);
  assert.equal(period?.countedAsWeekly, 'reduced');
  assert.equal(period?.countedAsNormalDaily, false);
  assert.equal(getRestLabel(rest, days)?.kind, 'weekly-reduced');
});

test('Repouso 11H não muda: continua a contar como 11H', () => {
  const restStart = at(5, 23, 35);
  const days = [day(true, act('Partida', at(5, 9)), act('Pausa 11H', restStart)), day(false, act('Partida', plus(restStart, 12 * H)))];
  const c = computeWeekCounters(days, TZ, plus(restStart, 13 * H).getTime());
  assert.equal(c?.reducedRests, 0);
  assert.equal(c?.normalRests, 1);
  assert.equal(getRestLabel(days[0].actions![1], days)?.text, 'Real: 12h00 ✓');
});
