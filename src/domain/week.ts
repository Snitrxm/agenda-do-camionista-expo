/**
 * Visão da semana no Início: contadores semanais, dia em curso, prazo do
 * repouso semanal, avisos e pesquisa de dias.
 *
 * Todas as funções são puras; o fuso horário é passado por parâmetro.
 *
 * @module domain/week
 */

import { dateLocale, strings } from '../i18n';
import { formatAppDate, parseISO } from '../lib/dateFormat';
import { addDays, dayOrdinal, formatDate, isToday, partsInTz, startOfDay } from '../lib/timezone';
import { DayActionStruct, DayStruct } from '../types/models';
import { actionDisplayName } from './actionTypes';
import { getDayLimit } from './amplitude';
import { isDayOpen } from './days';
import { isFractionedNineHourRest } from './fractionedRest';
import {
  Compensation,
  compensationForNextWeeklyRest,
  formatDayMonth,
  formatHoursCompact,
  lastWeeklyRestDeparture,
  lastWeeklyRestEnd,
  mustTakeRegularWeeklyRest,
  nineHourRestCountedAsNormal,
  weeklyRestWithCompensationMs,
} from './restTracking';

const H = 3600 * 1000;

/** Contadores do cartão "ESTA SEMANA". */
export interface WeekCounters {
  /** Dias com Repouso 9H não fracionado e com menos de 11h de repouso real (reduzidas). Máximo legal: 3. */
  reducedRests: number;
  /** Dias com Repouso 11H, ou com Repouso 9H que durou 11h ou mais. */
  normalRests: number;
  /** Dias desta semana com 9h01 ou mais de condução ("10H"). Máximo: 2. */
  extendedDrivingDays: number;
  /** Dias de trabalho (com Partida) desde o último repouso semanal. Máximo: 6. */
  workDays: number;
}

export const EMPTY_WEEK_COUNTERS: WeekCounters = { reducedRests: 0, normalRests: 0, extendedDrivingDays: 0, workDays: 0 };

/** Segunda-feira 00:00 desta semana e a segunda-feira seguinte, no fuso `tz`. */
function currentWeekRange(tz: string, now: number): [Date, Date] {
  const startOfToday = startOfDay(new Date(now), tz);
  const weekday = partsInTz(startOfToday, tz).weekday;
  const daysFromMonday = weekday === 1 ? 6 : weekday - 2;
  const monday = addDays(startOfToday, -daysFromMonday, tz);
  return [monday, addDays(monday, 7, tz)];
}

function daysCreatedThisWeek(days: DayStruct[], tz: string, now: number): DayStruct[] {
  const [monday, nextMonday] = currentWeekRange(tz, now);
  return days.filter((day) => {
    const date = parseISO(day.createdAt);
    return !!date && date >= monday && date < nextMonday;
  });
}

function actionsThisWeek(days: DayStruct[], tz: string, now: number): DayActionStruct[] {
  const [monday, nextMonday] = currentWeekRange(tz, now);
  return days
    .flatMap((d) => d.actions ?? [])
    .filter((a) => {
      const date = parseISO(a.date);
      return !!date && date >= monday && date < nextMonday;
    });
}

function maxDate(dates: (Date | null | undefined)[]): Date | null {
  let m: Date | null = null;
  for (const d of dates) if (d && (!m || d > m)) m = d;
  return m;
}

/**
 * Calcula os contadores semanais.
 *
 * A "semana" dos contadores de repouso começa no mais recente entre:
 * - o último dia marcado como início da semana;
 * - o fim do último repouso semanal (24H / 45H / 45H+21H…, ou 9H/11H que
 *   durou 24h ou mais): a Partida seguinte ou, sem ela, registo + duração.
 * Assim, terminado um repouso semanal, as reduzidas, os 11H e os dias voltam a 0.
 *
 * Um Repouso 9H cujo repouso real chegou às 11h conta como 11H, não como reduzida.
 *
 * @returns `null` quando não há nenhuma ação na semana de calendário atual
 *          (nesse caso o Início mantém os contadores anteriores).
 */
export function computeWeekCounters(days: DayStruct[], tz: string, now: number = Date.now()): WeekCounters | null {
  if (actionsThisWeek(days, tz, now).length === 0) return null;

  const lastWeekStartDate = maxDate(days.filter((d) => d.weekStart).map((d) => parseISO(d.date)));
  const weeklyEnd = lastWeeklyRestEnd(days);
  const endOfLastWeeklyRest = weeklyEnd != null ? new Date(weeklyEnd) : null;
  const effectiveStart = maxDate([lastWeekStartDate, endOfLastWeeklyRest]);

  const actionsSinceStart = effectiveStart
    ? days
        .flatMap((d) => d.actions ?? [])
        .filter((a) => {
          const date = parseISO(a.date);
          return !!date && date >= effectiveStart;
        })
    : [];

  const distinctDays = (actions: DayActionStruct[]) =>
    new Set(
      actions
        .map((a) => parseISO(a.date))
        .filter((d): d is Date => !!d)
        .map((d) => dayOrdinal(d, tz))
    ).size;

  const nineHour = actionsSinceStart.filter((a) => a.action === 'Pausa 9H');
  // Marcou 9H mas descansou 11h ou mais → conta como 11H e não gasta reduzida.
  const lastedElevenHours = new Set(nineHour.filter((rest) => nineHourRestCountedAsNormal(rest, days, now)));
  const reduced = nineHour
    .filter((rest) => !lastedElevenHours.has(rest))
    .filter((rest) => {
      const sameDayActions = days.find((d) => d.id === rest.dayId)?.actions ?? [];
      return !isFractionedNineHourRest(rest, sameDayActions);
    });
  const normal = actionsSinceStart.filter((a) => a.action === 'Pausa 11H' || lastedElevenHours.has(a));
  const departures = actionsSinceStart.filter((a) => a.action === 'Partida');

  return {
    reducedRests: distinctDays(reduced),
    normalRests: distinctDays(normal),
    extendedDrivingDays: daysCreatedThisWeek(days, tz, now).filter((d) => (d.drivingMinutes ?? 0) >= 541).length,
    workDays: distinctDays(departures),
  };
}

/** Dia de hoje (no fuso `tz`) que está em aberto — o "dia em curso". */
export function findDayInProgress(days: DayStruct[], tz: string): DayStruct | undefined {
  return days.find((day) => {
    if (!isDayOpen(day)) return false;
    const date = parseISO(day.date);
    return !!date && isToday(date, tz);
  });
}

/**
 * Prazo para começar o repouso semanal: início da semana + 6 dias (144h).
 * O início da semana é a mais recente entre a Partida do último dia marcado
 * como início da semana e a Partida que fechou o último repouso semanal
 * (incluindo um 9H/11H que durou 24h ou mais). `null` se não houver nenhuma.
 */
export function weeklyRestDeadline(days: DayStruct[]): Date | null {
  // Último dia com início da semana (em empate, o primeiro — como max(by:) do Swift).
  let lastWeekStartDay: DayStruct | undefined;
  let best = -Infinity;
  for (const d of days.filter((x) => x.weekStart)) {
    const t = parseISO(d.date)?.getTime() ?? -Infinity;
    if (lastWeekStartDay === undefined || t > best) {
      best = t;
      lastWeekStartDay = d;
    }
  }
  const departure = lastWeekStartDay?.actions?.find((a) => a.action === 'Partida');
  const markedStart = departure ? parseISO(departure.date)?.getTime() ?? null : null;
  const afterWeeklyRest = lastWeeklyRestDeparture(days);
  const candidates = [markedStart, afterWeeklyRest].filter((v): v is number => v != null);
  if (!candidates.length) return null;
  return new Date(Math.max(...candidates) + (7 * 24 - 24) * H);
}

/** Até quando o dia em curso pode ir. */
export interface DayEnd {
  /** a mais cedo entre o limite de amplitude (13h/15h) e o prazo do repouso semanal; `null` sem Partida */
  limit: number | null;
  /** prazo para começar o repouso semanal (ms) */
  weeklyRestBy: number | null;
  /** o limite vem do repouso semanal (último dia da semana) */
  byWeeklyRest: boolean;
}

/**
 * Hora limite do dia: no último dia antes do repouso semanal, o repouso
 * tem de começar até ao prazo, mesmo que a amplitude permitisse ir além.
 */
export function dayEndLimit(day: DayStruct, days: DayStruct[], tz: string, now: number = Date.now()): DayEnd {
  const amplitude = getDayLimit(day, days, tz, now).limit;
  const weeklyRestBy = weeklyRestDeadline(days)?.getTime() ?? null;
  if (amplitude == null) return { limit: null, weeklyRestBy, byWeeklyRest: false };
  const byWeeklyRest = weeklyRestBy != null && weeklyRestBy < amplitude;
  return { limit: byWeeklyRest ? weeklyRestBy : amplitude, weeklyRestBy, byWeeklyRest };
}

// ---------------------------------------------------------------------------
// Avisos
// ---------------------------------------------------------------------------

/** 0 = urgente (vermelho), 1 = aviso (laranja), 2 = informação (azul). */
export type WarningSeverity = 0 | 1 | 2;

export interface Warning {
  id: string;
  title: string;
  explanation: string;
  severity: WarningSeverity;
}

/**
 * Avisos da cápsula do Início, ordenados por gravidade (mais grave primeiro).
 *
 * @param compensations compensações (pendentes e feitas); as pendentes não provisórias geram um aviso
 */
export function buildWarnings(
  days: DayStruct[],
  counters: WeekCounters,
  tz: string,
  compensations: Compensation[] = [],
  now: number = Date.now()
): Warning[] {
  const t = strings().domain.warnings;
  const out: Warning[] = [];

  if (mustTakeRegularWeeklyRest(days, now)) {
    out.push({ id: 'semanal-45h', title: t.regularWeeklyRestNextTitle, explanation: t.regularWeeklyRestNextText, severity: 0 });
  }

  for (const c of compensations.filter((x) => !x.done && !x.provisional)) {
    out.push({
      id: `compensacao-${c.id}`,
      title: t.compensationPendingTitle(formatHoursCompact(c.amountMs), formatDayMonth(c.deadline - 60000, tz)),
      explanation: t.compensationPendingText,
      severity: 1,
    });
  }

  const remainingReduced = Math.max(0, 3 - counters.reducedRests);
  const remainingExtended = Math.max(0, 2 - counters.extendedDrivingDays);

  if (counters.reducedRests >= 3) {
    out.push({
      id: 'reduzidas-0',
      title: t.reducedUsedTitle,
      explanation: t.reducedUsedText,
      severity: 0,
    });
  } else if (remainingReduced === 1) {
    out.push({
      id: 'reduzidas-1',
      title: t.oneReducedLeftTitle,
      explanation: t.oneReducedLeftText,
      severity: 1,
    });
  }

  if (remainingExtended === 1) {
    out.push({
      id: 'conducao-10h',
      title: t.oneExtendedDayLeftTitle,
      explanation: t.oneExtendedDayLeftText,
      severity: 1,
    });
  }

  const deadline = weeklyRestDeadline(days);
  if (deadline) {
    const hoursLeft = (deadline.getTime() - now) / H;
    if (hoursLeft <= 24 && hoursLeft >= 0) {
      out.push({
        id: 'repouso-semanal',
        title: t.weeklyRestSoonTitle,
        explanation: [
          t.weeklyRestSoonText(formatDate(deadline, 'EEE dd/MM, HH:mm', tz, dateLocale('pt_PT'))),
          withCompensationText(compensations, deadline.getTime()),
        ]
          .filter(Boolean)
          .join(' '),
        severity: 0,
      });
    }
  }

  return sortWarnings(out);
}

/** Ordena avisos por gravidade (mais grave primeiro), mantendo a ordem entre iguais. */
export function sortWarnings(warnings: Warning[]): Warning[] {
  return warnings
    .map((w, i) => ({ w, i }))
    .sort((x, y) => x.w.severity - y.w.severity || x.i - y.i)
    .map((x) => x.w);
}

/** "Faça 45h + 20h41 de compensação = 65h41." se houver compensação a juntar ao próximo semanal. */
export function withCompensationText(compensations: Compensation[], at: number): string | null {
  const c = compensationForNextWeeklyRest(compensations, at);
  if (!c) return null;
  return strings().domain.warnings.weeklyRestWithCompensation(formatHoursCompact(c.amountMs), formatHoursCompact(weeklyRestWithCompensationMs(c)));
}

// ---------------------------------------------------------------------------
// Pesquisa
// ---------------------------------------------------------------------------

/** Texto pesquisável de um dia: datas, matrículas, notas e ações. */
function searchText(day: DayStruct, tz: string): string {
  const parts: string[] = [];
  const date = parseISO(day.date);
  if (date) {
    for (const f of ['dd/MM/yyyy', "dd 'de' MMMM yyyy", 'EEEE, dd MMMM yyyy', 'MMMM yyyy', 'dd MMM']) {
      parts.push(formatDate(date, f, tz, dateLocale('pt_PT')));
    }
  }
  parts.push(formatAppDate(day.date));
  if (day.truckPlate) parts.push(day.truckPlate);
  if (day.trailerPlate) parts.push(day.trailerPlate);
  if (day.observations) parts.push(day.observations);
  for (const a of day.actions ?? []) {
    parts.push(a.action, actionDisplayName(a.action), a.local);
    if (a.cliente) parts.push(a.cliente);
    if (a.empresaLocal) parts.push(a.empresaLocal);
    if (a.posto) parts.push(a.posto);
    if (a.additionalInformations) parts.push(a.additionalInformations);
  }
  return parts.join(' | ');
}

/** Minúsculas e sem acentos ("Perpètua" → "perpetua", "España" → "espana"). */
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt');

/**
 * Filtra os dias pela pesquisa. Várias palavras separadas por espaço têm
 * TODAS de aparecer (E lógico); maiúsculas/minúsculas e acentos são ignorados.
 */
export function searchDays(days: DayStruct[], query: string, tz: string): DayStruct[] {
  const q = query.trim();
  if (!q) return days;
  const terms = q.split(/\s+/).filter((t) => t.length > 0).map(normalize);
  return days.filter((day) => {
    const haystack = normalize(searchText(day, tz));
    return terms.every((t) => haystack.includes(t));
  });
}
