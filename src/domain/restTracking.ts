/**
 * Repouso real e compensação do repouso semanal reduzido.
 *
 * Regras:
 * - **Repouso real** = Partida seguinte − hora em que o repouso foi registado.
 *   Enquanto não houver Partida seguinte, conta até agora.
 * - **Repouso semanal 24H** gera uma compensação de `45h − repouso real`
 *   (21h provisórias enquanto não houver Partida seguinte). Com 45h ou mais
 *   de repouso real não há compensação ("contou como normal").
 * - **Pagamento automático**: um repouso real posterior, dentro do prazo,
 *   paga a compensação se for ≥ 9h + X (diário) ou ≥ 45h + X (semanal).
 *   Com várias pendentes paga primeiro a de prazo mais curto; cada repouso
 *   paga no máximo uma.
 * - **Prazo**: fim da 3.ª semana a seguir à semana do repouso reduzido.
 * - Repouso real abaixo do registado (9H, 11H, 24H, 45H) → "incompleto".
 * - **Repouso diário que afinal foi semanal**: um 9H/11H cuja Partida seguinte
 *   chega 24h ou mais depois do registo conta como repouso semanal
 *   (24h–45h → reduzido, com compensação de 45h − real; 45h+ → normal).
 *   O tipo registado pelo motorista não muda: é uma propriedade calculada
 *   (`RestPeriod.countedAsWeekly`).
 * - **Repouso 9H que afinal foi de 11h**: um 9H cujo repouso real chegou às
 *   11h (sem passar a semanal) conta como repouso diário normal (11H) e não
 *   gasta uma reduzida. Vale logo que passam as 11h, mesmo sem Partida (já
 *   cumpriu). Também é calculado (`RestPeriod.countedAsNormalDaily`).
 *
 * Tempos em milissegundos (ms) desde a época.
 *
 * @module domain/restTracking
 */

import { dateLocale, strings } from '../i18n';
import { addDays, formatDate, fromWall, partsInTz } from '../lib/timezone';
import { DayActionStruct, DayStruct } from '../types/models';
import { DAILY_RESTS, REST_REGISTERED_HOURS, REST_TOTAL_HOURS, WEEKLY_RESTS, weeklyRestHours } from './actionTypes';

const H = 3600 * 1000;

const ts = (iso: string): number | null => {
  const v = Date.parse(iso);
  return isNaN(v) ? null : v;
};

/** Tipo de repouso semanal: reduzido (24h–45h) ou normal (45h+). */
export type WeeklyKind = 'reduced' | 'normal';

/** Um repouso registado e a sua duração real. */
export interface RestPeriod {
  action: DayActionStruct;
  /** hora do registo do repouso */
  start: number;
  /** Partida seguinte, ou `null` se ainda não houve */
  end: number | null;
  /** repouso real (até agora, se ainda não houve Partida) */
  realMs: number;
  /** registado como semanal (24H, 45H…) */
  registeredWeekly: boolean;
  /** repouso diário (9H/11H) que, com a Partida, durou 24h+ e conta como semanal */
  countedAsWeekly: WeeklyKind | null;
  /** conta como semanal (registado ou calculado) */
  weekly: boolean;
  /** Repouso 9H que durou 11h ou mais (sem passar a semanal): conta como 11H, não como reduzida */
  countedAsNormalDaily: boolean;
}

/**
 * Um repouso diário conta como semanal quando já houve Partida e o repouso
 * real chegou às 24h: reduzido abaixo de 45h, normal a partir de 45h.
 */
export function countedAsWeeklyKind(action: string, realMs: number, end: number | null): WeeklyKind | null {
  if (!DAILY_RESTS.has(action) || end == null || realMs < 24 * H) return null;
  return realMs >= 45 * H ? 'normal' : 'reduced';
}

/**
 * Um Repouso 9H conta como repouso diário normal (11H) quando o repouso real
 * chegou às 11h — com ou sem Partida, porque já cumpriu — e não passou a
 * semanal (24h ou mais até à Partida).
 */
export function countedAsNormalDaily(action: string, realMs: number, end: number | null): boolean {
  return action === 'Pausa 9H' && realMs >= 11 * H && countedAsWeeklyKind(action, realMs, end) == null;
}

/** Tipo de semanal de um repouso (`null` se não for semanal). */
export function weeklyKind(r: RestPeriod): WeeklyKind | null {
  if (r.countedAsWeekly) return r.countedAsWeekly;
  if (!r.registeredWeekly) return null;
  if (r.action.action === 'Pausa 24H') return r.end != null && r.realMs >= 45 * H ? 'normal' : 'reduced';
  return 'normal';
}

function allActions(days: DayStruct[]): DayActionStruct[] {
  return days.flatMap((d) => d.actions ?? []);
}

function sortedDepartures(days: DayStruct[]): number[] {
  return allActions(days)
    .filter((a) => a.action === 'Partida')
    .map((a) => ts(a.date))
    .filter((v): v is number => v != null)
    .sort((a, b) => a - b);
}

/** Repouso real de uma ação de repouso; `null` se a data for inválida. */
export function getRestPeriod(action: DayActionStruct, days: DayStruct[], now: number = Date.now()): RestPeriod | null {
  const start = ts(action.date);
  if (start == null) return null;
  const end = sortedDepartures(days).find((p) => p > start) ?? null;
  const realMs = Math.max(0, (end ?? now) - start);
  const registeredWeekly = WEEKLY_RESTS.has(action.action);
  const countedAsWeekly = countedAsWeeklyKind(action.action, realMs, end);
  return {
    action,
    start,
    end,
    realMs,
    registeredWeekly,
    countedAsWeekly,
    weekly: registeredWeekly || countedAsWeekly != null,
    countedAsNormalDaily: countedAsNormalDaily(action.action, realMs, end),
  };
}

/**
 * `true` se este Repouso 9H durou, na prática, 11h ou mais: conta como 11H e
 * não gasta uma reduzida. `now` só interessa enquanto não houver Partida seguinte.
 */
export function nineHourRestCountedAsNormal(action: DayActionStruct, days: DayStruct[], now: number = Date.now()): boolean {
  return action.action === 'Pausa 9H' && (getRestPeriod(action, days, now)?.countedAsNormalDaily ?? false);
}

/** Todos os repousos diários e semanais, por ordem cronológica. */
export function listRestPeriods(days: DayStruct[], now: number = Date.now()): RestPeriod[] {
  return allActions(days)
    .filter((a) => a.action in REST_REGISTERED_HOURS)
    .map((a) => getRestPeriod(a, days, now))
    .filter((r): r is RestPeriod => r != null)
    .sort((a, b) => a.start - b.start);
}

/**
 * Fim de um repouso semanal, onde começa a semana seguinte: a Partida
 * seguinte; sem Partida (só nos registados), registo + duração do semanal.
 */
function weeklyRestEnd(r: RestPeriod): number {
  return r.end ?? r.start + weeklyRestHours(r.action.action) * H;
}

/**
 * Fim do último repouso semanal (registado ou calculado) que termina até
 * `before`. `null` se não houver.
 */
export function lastWeeklyRestEnd(days: DayStruct[], before: number = Infinity): number | null {
  const ends = listRestPeriods(days, Number.isFinite(before) ? before : Date.now())
    .filter((r) => r.weekly)
    .map(weeklyRestEnd)
    .filter((e) => e <= before);
  return ends.length ? Math.max(...ends) : null;
}

/** Partida que fechou o último repouso semanal (registado ou calculado). */
export function lastWeeklyRestDeparture(days: DayStruct[]): number | null {
  const ends = listRestPeriods(days)
    .filter((r) => r.weekly && r.end != null)
    .map((r) => r.end as number);
  return ends.length ? Math.max(...ends) : null;
}

/** Repousos semanais já terminados (com Partida até `now`), por ordem. */
function finishedWeeklyRests(days: DayStruct[], now: number): RestPeriod[] {
  return listRestPeriods(days, now).filter((r) => r.weekly && r.end != null && r.end <= now);
}

/**
 * Os dois últimos repousos semanais foram reduzidos → o próximo tem de ser
 * de 45h.
 */
export function mustTakeRegularWeeklyRest(days: DayStruct[], now: number = Date.now()): boolean {
  const done = finishedWeeklyRests(days, now);
  if (done.length < 2) return false;
  return done.slice(-2).every((r) => weeklyKind(r) === 'reduced');
}

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------

/** Duração como "28h00". */
export function formatHoursMinutes(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  return `${Math.floor(totalMin / 60)}h${String(totalMin % 60).padStart(2, '0')}`;
}

/** Duração arredondada ao minuto, sem ":00" ("17h", "16h30"). */
export function formatHoursCompact(ms: number): string {
  const totalMin = Math.round(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

/** "sexta 20/11 16:00" */
export function formatDayTime(ms: number, tz: string): string {
  return formatDate(new Date(ms), 'EEE dd/MM HH:mm', tz, dateLocale('pt_PT'));
}

/** "20/11" */
export function formatDayMonth(ms: number, tz: string): string {
  return formatDate(new Date(ms), 'dd/MM', tz, dateLocale('pt_PT'));
}

// ---------------------------------------------------------------------------
// Etiqueta "Real: …" nos dias recentes
// ---------------------------------------------------------------------------

/**
 * - `compensate`: 24H com repouso real entre 24h e 45h (laranja)
 * - `counted-as-normal`: 24H com 45h ou mais (verde)
 * - `weekly-reduced`: 9H/11H que durou 24h–45h → contou como semanal reduzido (laranja)
 * - `weekly-normal`: 9H/11H que durou 45h+ → contou como semanal normal (verde)
 * - `daily-normal`: 9H que durou 11h ou mais → contou como 11H (verde)
 * - `incomplete`: repouso real abaixo do registado (vermelho)
 * - `ok`: repouso cumprido (verde)
 */
export type RestLabelKind = 'compensate' | 'counted-as-normal' | 'weekly-reduced' | 'weekly-normal' | 'daily-normal' | 'incomplete' | 'ok';

export interface RestLabel {
  kind: RestLabelKind;
  text: string;
}

/** Etiqueta do repouso real. `null` se não for um repouso ou ainda não houver Partida seguinte. */
export function getRestLabel(action: DayActionStruct, days: DayStruct[]): RestLabel | null {
  const registered = REST_REGISTERED_HOURS[action.action];
  if (registered == null) return null;
  const period = getRestPeriod(action, days);
  if (!period || period.end == null) return null;
  const t = strings().domain.restLabel;
  const real = t.real(formatHoursMinutes(period.realMs));

  if (action.action === 'Pausa 24H') {
    if (period.realMs >= 45 * H) return { kind: 'counted-as-normal', text: t.countedAsNormal(real) };
    if (period.realMs < 24 * H) return { kind: 'incomplete', text: t.incomplete(real) };
    return { kind: 'compensate', text: t.compensate(real, formatHoursCompact(45 * H - period.realMs)) };
  }
  if (period.countedAsWeekly === 'reduced') return { kind: 'weekly-reduced', text: t.countedAsWeeklyReduced(real) };
  if (period.countedAsWeekly === 'normal') return { kind: 'weekly-normal', text: t.countedAsWeeklyNormal(real) };
  if (period.countedAsNormalDaily) return { kind: 'daily-normal', text: t.countedAsNormalDaily(real) };
  if (period.realMs < registered * H) return { kind: 'incomplete', text: t.incomplete(real) };
  return { kind: 'ok', text: t.ok(real) };
}

// ---------------------------------------------------------------------------
// Compensações
// ---------------------------------------------------------------------------

/** Prazo da compensação: segunda-feira 00:00 a seguir à 3.ª semana após a semana do repouso. */
export function compensationDeadline(restStart: number, tz: string): number {
  const p = partsInTz(new Date(restStart), tz);
  const daysFromMonday = p.weekday === 1 ? 6 : p.weekday - 2;
  const monday = addDays(fromWall(p.year, p.month, p.day, 0, 0, 0, tz), -daysFromMonday, tz);
  return addDays(monday, 4 * 7, tz).getTime();
}

/** Marcação manual "Feita" (guardada no telemóvel). */
export interface ManualCompletion {
  /** ISO da hora em que foi marcada */
  date: string;
}

export interface Compensation {
  /** id do repouso que originou a compensação ("Pausa 24H" ou 9H/11H que contou como semanal reduzido) */
  id: string;
  rest: RestPeriod;
  /** horas a compensar (ms) */
  amountMs: number;
  /** repouso ainda em curso → 21h provisórias */
  provisional: boolean;
  /** limite para compensar (ms) */
  deadline: number;
  done: boolean;
  doneAt: number | null;
  /** repouso que pagou a compensação (`null` se manual ou pendente) */
  paidBy: RestPeriod | null;
  markedManually: boolean;
}

/**
 * Todas as compensações (pendentes e feitas), já com o pagamento automático aplicado.
 *
 * @param manual mapa id da compensação → marcação manual "Feita"
 */
export function buildCompensations(
  days: DayStruct[],
  tz: string,
  manual: Record<string, ManualCompletion> = {},
  now: number = Date.now()
): Compensation[] {
  const rests = listRestPeriods(days, now);

  const comps: Compensation[] = rests
    .filter((r) => r.action.action === 'Pausa 24H' || r.countedAsWeekly === 'reduced')
    .filter((r) => r.end == null || r.realMs < 45 * H)
    .map((r) => {
      const provisional = r.end == null;
      const m = manual[r.action.id];
      return {
        id: r.action.id,
        rest: r,
        amountMs: provisional ? 21 * H : 45 * H - r.realMs,
        provisional,
        deadline: compensationDeadline(r.start, tz),
        done: !!m,
        doneAt: m ? ts(m.date) : null,
        paidBy: null,
        markedManually: !!m,
      };
    });

  // Repousos por ordem; cada um paga no máximo uma compensação. Um repouso
  // em curso também paga, logo que chega à base + compensação (já cumpriu,
  // mesmo sem Partida). Em curso e com 24h+, vai contar como semanal → base 45h.
  for (const r of rests) {
    const weekly = r.weekly || (r.end == null && r.realMs >= 24 * H);
    const base = weekly ? 45 * H : 9 * H;
    const candidates = comps
      .filter((c) => !c.done && !c.provisional)
      .filter((c) => c.rest.end != null && r.start >= c.rest.end) // repouso posterior
      .filter((c) => r.start <= c.deadline) // dentro do prazo
      .filter((c) => r.realMs >= base + c.amountMs)
      .sort((a, b) => a.deadline - b.deadline);
    const c = candidates[0];
    if (c) {
      c.done = true;
      c.doneAt = r.end ?? r.start + base + c.amountMs;
      c.paidBy = r;
    }
  }

  return comps;
}

/**
 * Compensação a juntar ao próximo repouso semanal de 45h: a pendente com o
 * prazo mais curto, de um repouso que terminou até `at` e ainda dentro do prazo.
 * Fica 45h + compensação no mesmo repouso (regra europeia: a compensação
 * junta-se, de seguida, a um repouso de 9h ou mais antes do fim da 3.ª semana).
 */
export function compensationForNextWeeklyRest(comps: Compensation[], at: number): Compensation | null {
  return (
    comps
      // inclui a que já foi paga pelo próprio repouso que começa em `at` (ainda em curso)
      .filter((c) => !c.done || (c.paidBy != null && c.paidBy.end == null && c.paidBy.start === at))
      .filter((c) => !c.provisional && c.rest.end != null && c.rest.end <= at && at < c.deadline)
      .sort((a, b) => a.deadline - b.deadline)[0] ?? null
  );
}

/** Repouso semanal de 45h + compensação: duração total a cumprir (ms). */
export const weeklyRestWithCompensationMs = (c: Compensation) => 45 * H + c.amountMs;

/** Compensações a mostrar: pendentes + feitas há menos de 2 dias. */
export function visibleCompensations(comps: Compensation[], now: number = Date.now()): Compensation[] {
  return comps.filter((c) => !c.done || (c.doneAt != null && now - c.doneAt < 2 * 24 * H));
}

// ---------------------------------------------------------------------------
// Repouso em curso
// ---------------------------------------------------------------------------

/** Última ação já registada (até `now`), com a sua hora. */
function lastAction(days: DayStruct[], now: number): { a: DayActionStruct; ts: number } | undefined {
  const actions = allActions(days)
    .map((a) => ({ a, ts: ts(a.date) }))
    .filter((x): x is { a: DayActionStruct; ts: number } => x.ts != null && x.ts <= now)
    .sort((x, y) => x.ts - y.ts);
  return actions[actions.length - 1];
}

/** Repouso semanal em curso: a última ação é um repouso semanal (sem Partida depois). */
export function ongoingWeeklyRest(days: DayStruct[], now: number = Date.now()): RestPeriod | null {
  const last = lastAction(days, now);
  if (!last || !WEEKLY_RESTS.has(last.a.action)) return null;
  return getRestPeriod(last.a, days, now);
}

export interface OngoingRest {
  action: DayActionStruct;
  start: number;
  /** hora a que pode sair */
  end: number;
  weekly: boolean;
}

/**
 * Repouso diário (9H/11H) em curso há 24h ou mais, ainda sem Partida:
 * se sair agora vai contar como repouso semanal.
 */
export function ongoingDailyRestPast24h(days: DayStruct[], now: number = Date.now()): RestPeriod | null {
  const last = lastAction(days, now);
  if (!last || !DAILY_RESTS.has(last.a.action) || now - last.ts < 24 * H) return null;
  return getRestPeriod(last.a, days, now);
}

// ---------------------------------------------------------------------------
// Partida depois de um repouso diário que afinal foi semanal
// ---------------------------------------------------------------------------

export interface DepartureWeeklyCheck {
  /** o repouso diário que passou a contar como semanal */
  rest: RestPeriod;
  kind: WeeklyKind;
  /** horas a compensar (0 se normal) */
  compensationMs: number;
  /** prazo da compensação (ms) */
  deadline: number;
  /** semanal anterior também reduzido → o próximo tem de ser de 45h */
  mustTakeRegularNext: boolean;
}

/**
 * Ao gravar (ou corrigir) uma Partida: o repouso diário que ela fecha durou
 * 24h ou mais? Se sim, conta como semanal e devolve o que muda. `null` caso contrário.
 */
export function checkDepartureAfterRest(
  days: DayStruct[],
  departure: DayActionStruct,
  tz: string,
  now: number = Date.now()
): DepartureWeeklyCheck | null {
  const dep = ts(departure.date);
  if (dep == null || departure.action !== 'Partida') return null;
  const rests = listRestPeriods(days, now);
  const rest = rests.filter((r) => r.end === dep && r.countedAsWeekly).pop();
  if (!rest || !rest.countedAsWeekly) return null;
  const kind = rest.countedAsWeekly;
  const previous = rests.filter((r) => r.weekly && r.end != null && r.end <= rest.start).pop();
  return {
    rest,
    kind,
    compensationMs: kind === 'reduced' ? 45 * H - rest.realMs : 0,
    deadline: compensationDeadline(rest.start, tz),
    mustTakeRegularNext: kind === 'reduced' && !!previous && weeklyKind(previous) === 'reduced',
  };
}

/** Qualquer repouso em curso (3H+, 9H, 11H, semanais): a última ação é esse repouso. */
export function ongoingRest(days: DayStruct[], now: number = Date.now()): OngoingRest | null {
  const last = lastAction(days, now);
  if (!last) return null;
  const hours = REST_TOTAL_HOURS[last.a.action];
  if (hours == null) return null;
  return { action: last.a, start: last.ts, end: last.ts + hours * H, weekly: WEEKLY_RESTS.has(last.a.action) };
}
