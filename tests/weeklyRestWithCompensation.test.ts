/// <reference types="node" />
// Último dia antes do repouso semanal e compensação junta ao próximo semanal de 45h.
// Caso real: repouso de 24h19 (23→24/11) contou como semanal reduzido → 20h41 a compensar;
// a semana começou a 24/11 às 18:57, por isso o semanal tem de começar até 30/11 às 18:57.
// Correr: npm test

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCompensations, compensationForNextWeeklyRest, formatHoursCompact } from '../src/domain/restTracking';
import { buildWarnings, computeWeekCounters, dayEndLimit, EMPTY_WEEK_COUNTERS, weeklyRestDeadline } from '../src/domain/week';
import { fromWall } from '../src/lib/timezone';
import { DayActionStruct, DayStruct } from '../src/types/models';

const TZ = 'Europe/Lisbon';
const H = 3600 * 1000;
let seq = 0;
const at = (d: number, h: number, m = 0) => fromWall(2026, 11, d, h, m, 0, TZ);

function act(action: string, date: Date): DayActionStruct {
  const iso = date.toISOString();
  return { id: `a${++seq}`, dayId: 'd', action, date: iso, local: 'Tapia de Casariego - Espanha', createdAt: iso, updatedAt: iso };
}
const day = (weekStart: boolean, ...actions: DayActionStruct[]): DayStruct => {
  const id = `d${++seq}`;
  return { id, userId: 'u', date: actions[0].date, weekStart, createdAt: actions[0].date, updatedAt: actions[0].date, actions: actions.map((a) => ({ ...a, dayId: id })) };
};

/** Semana de 24/11 a 30/11 como nas imagens; hoje 30/11 com Partida às 05:18. */
function alexandreWeek() {
  const restOf24h19 = act('Pausa 11H', at(23, 18, 38));
  const days = [
    day(false, act('Partida', at(23, 5, 7)), restOf24h19),
    day(true, act('Partida', at(24, 18, 57)), act('Pausa 9H', at(25, 1, 45))),
    day(false, act('Partida', at(25, 10, 49)), act('Pausa 11H', at(25, 20, 25))),
    day(false, act('Partida', at(26, 9, 49)), act('Pausa 11H', at(26, 16, 44))),
    day(false, act('Partida', at(27, 4, 52)), act('Pausa 11H', at(27, 18, 0))),
    day(false, act('Partida', at(28, 6, 0)), act('Pausa 11H', at(28, 18, 0))),
    day(false, act('Partida', at(29, 6, 0)), act('Pausa 11H', at(29, 17, 39))),
    day(false, act('Partida', at(30, 5, 18))),
  ];
  return { days, restOf24h19, today: days[days.length - 1] };
}
const NOW = at(30, 14, 35).getTime();

test('Último dia: "pode ir até" é o prazo do repouso semanal (18:57), não as 15h de amplitude (20:18)', () => {
  const { days, today } = alexandreWeek();
  assert.equal(weeklyRestDeadline(days)?.getTime(), at(30, 18, 57).getTime());
  const end = dayEndLimit(today, days, TZ, NOW);
  assert.equal(end.limit, at(30, 18, 57).getTime());
  assert.equal(end.byWeeklyRest, true);
});

test('Dia normal a meio da semana: o limite continua a ser a amplitude', () => {
  const { days } = alexandreWeek();
  const upTo27 = days.slice(0, 5);
  const d27 = upTo27[4];
  const end = dayEndLimit(d27, upTo27, TZ, at(27, 10).getTime());
  assert.equal(end.limit, at(27, 4, 52).getTime() + 15 * H);
  assert.equal(end.byWeeklyRest, false);
});

test('O 24h19 deixou 20h41 a compensar → o próximo semanal é 45h + 20h41 = 65h41 (aviso de último dia)', () => {
  const { days, restOf24h19 } = alexandreWeek();
  const comps = buildCompensations(days, TZ, {}, NOW);
  const c = compensationForNextWeeklyRest(comps, at(30, 18, 57).getTime());
  assert.ok(c);
  assert.equal(c.id, restOf24h19.id);
  assert.equal(formatHoursCompact(c.amountMs), '20h41');

  const counters = computeWeekCounters(days, TZ, NOW) ?? EMPTY_WEEK_COUNTERS;
  const w = buildWarnings(days, counters, TZ, comps, NOW).find((x) => x.id === 'repouso-semanal');
  assert.ok(w);
  assert.match(w.explanation, /Faça 45h \+ 20h41 de compensação = 65h41\./);
});

test('Repouso de 45H às 18:30 e Partida 65h41 depois → compensação paga; 65h depois → continua pendente', () => {
  const { days, restOf24h19, today } = alexandreWeek();
  const weekly = act('Pausa 45H', at(30, 18, 30));
  today.actions = [...(today.actions ?? []), { ...weekly, dayId: today.id }];
  const leaveAt = (ms: number) => [...days, day(false, act('Partida', new Date(at(30, 18, 30).getTime() + ms)))];

  const paid = buildCompensations(leaveAt(65 * H + 41 * 60000), TZ, {}, fromWall(2026, 12, 4, 0, 0, 0, TZ).getTime());
  assert.equal(paid.find((c) => c.id === restOf24h19.id)?.done, true);

  const short = buildCompensations(leaveAt(65 * H), TZ, {}, fromWall(2026, 12, 4, 0, 0, 0, TZ).getTime());
  assert.equal(short.find((c) => c.id === restOf24h19.id)?.done, false);
});

test('Repouso de 45H ainda em curso que já passou das 65h41 → compensação paga, sem aviso pendente', () => {
  const { days, restOf24h19, today } = alexandreWeek();
  const weeklyStart = at(30, 15, 15);
  today.actions = [...(today.actions ?? []), { ...act('Pausa 45H', weeklyStart), dayId: today.id }];

  const before = weeklyStart.getTime() + 65 * H;
  const pending = buildCompensations(days, TZ, {}, before);
  assert.equal(pending.find((c) => c.id === restOf24h19.id)?.done, false);

  const now = weeklyStart.getTime() + 71 * H + 3 * 60000;
  const comps = buildCompensations(days, TZ, {}, now);
  const c = comps.find((x) => x.id === restOf24h19.id);
  assert.equal(c?.done, true);
  assert.equal(c?.doneAt, weeklyStart.getTime() + 65 * H + 41 * 60000);

  const counters = computeWeekCounters(days, TZ, now) ?? EMPTY_WEEK_COUNTERS;
  assert.equal(buildWarnings(days, counters, TZ, comps, now).some((w) => w.id.startsWith('compensacao-')), false);
  // o cartão do repouso continua a mostrar "Já cumpriu as 45h e a compensação"
  assert.equal(compensationForNextWeeklyRest(comps, weeklyStart.getTime())?.id, restOf24h19.id);
});
