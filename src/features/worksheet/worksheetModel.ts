/**
 * Folha de serviço: período
 * de … até … (datas escolhidas), linhas da tabela (cada Descarga ligada ao Carregamento por
 * descarregar), contadores e abastecimentos.
 *
 * Funções puras; o fuso horário é passado por parâmetro.
 */

import { isDayOpen } from '../../domain/days';
import { dateLocale, strings } from '../../i18n';
import { parseISO } from '../../lib/dateFormat';
import { DayActionStruct, DayStruct } from '../../types/models';
import { formatDecimal, formatInteger } from '../../lib/numbers';
import { addDays, capitalizedWords, formatDate, fromWall, partsInTz, startOfDay } from '../../lib/timezone';

/** Período da folha: de `from` até `until`, os dois dias incluídos. Para um só dia, a mesma data nos dois. */
export interface DateRange {
  from: Date;
  until: Date;
}

/** Por omissão: do dia 1 do mês atual até hoje (no fuso `tz`). */
export function defaultRange(now: Date, tz: string): DateRange {
  const p = partsInTz(now, tz);
  return { from: fromWall(p.year, p.month, 1, 12, 0, 0, tz), until: now };
}

/** Início do dia "De" e início do dia a seguir ao "Até" (intervalo [início, fim[). */
export function rangeBounds(range: DateRange, tz: string): [Date, Date] {
  return [startOfDay(range.from, tz), addDays(startOfDay(range.until, tz), 1, tz)];
}

/** Erro de validação das datas (`null` se estiverem certas): "Até" não pode ser antes de "De". */
export function rangeError(range: DateRange, tz: string): string | null {
  return startOfDay(range.until, tz) < startOfDay(range.from, tz) ? strings().worksheet.untilBeforeFrom : null;
}

const isSingleDay = (range: DateRange, tz: string) => startOfDay(range.from, tz).getTime() === startOfDay(range.until, tz).getTime();
const ddmmyyyy = (d: Date, tz: string) => formatDate(d, 'dd/MM/yyyy', tz, 'pt_PT');

/**
 * Período no cabeçalho do PDF (sempre em português):
 * `{ label: "Período:", value: "15/11/2026 a 16/11/2026" }` ou `{ label: "Dia:", value: "15/11/2026" }`.
 */
export function rangeHeader(range: DateRange, tz: string): { label: string; value: string } {
  if (isSingleDay(range, tz)) return { label: 'Dia:', value: ddmmyyyy(range.from, tz) };
  return { label: 'Período:', value: `${ddmmyyyy(range.from, tz)} a ${ddmmyyyy(range.until, tz)}` };
}

/** Título do período no ecrã ("15 nov. 2026 a 16 nov. 2026" ou "Domingo, 15 nov. 2026"). */
export function rangeTitle(range: DateRange, tz: string): string {
  const locale = dateLocale('pt_PT');
  if (isSingleDay(range, tz)) return capitalizedWords(formatDate(range.from, 'EEEE, d MMM yyyy', tz, locale));
  return strings().dates.range(formatDate(range.from, 'd MMM yyyy', tz, locale), formatDate(range.until, 'd MMM yyyy', tz, locale));
}

/**
 * Nome do ficheiro (sem extensão): "Registo servico 12-AB-34 15-11-2026 a 16-11-2026".
 * As datas levam "-" em vez de "/" (a "/" não é permitida em nomes de ficheiro).
 */
export function fileBaseName(plate: string | null, range: DateRange, tz: string): string {
  const d = (x: Date) => formatDate(x, 'dd-MM-yyyy', tz, 'pt_PT');
  return `Registo servico ${plate ?? 'matricula'} ${d(range.from)} a ${d(range.until)}`;
}

export interface WorkSheetRow {
  id: string;
  dayNumber: number;
  dayDate: Date;
  cliente: string | null;
  quantidadeText: string | null;
  localCarga: string | null;
  localDescarga: string | null;
  cargaDescargaText: string;
  kmInicial: number | null;
  kmFinal: number | null;
}

export interface WorkSheetCounts {
  abastecimentos: number;
  lavagens: number;
  oficina: number;
}

export interface FuelingEntry {
  dayNumber: number;
  posto: string;
  km: number | null;
  gasoleoL: number | null;
  adblueL: number | null;
}

const byDate = <T extends { date: string }>(arr: T[]) =>
  arr
    .map((a, i) => ({ a, i }))
    .sort((x, y) => (parseISO(x.a.date)?.getTime() ?? -Infinity) - (parseISO(y.a.date)?.getTime() ?? -Infinity) || x.i - y.i)
    .map((x) => x.a);

/** Dias cuja data cai entre "De" e "Até" (inclusive), por ordem de data. */
export function daysInRange(days: DayStruct[], range: DateRange, tz: string): DayStruct[] {
  const [start, end] = rangeBounds(range, tz);
  return byDate(
    days.filter((d) => {
      const date = parseISO(d.date);
      return !!date && date >= start && date < end;
    })
  );
}

export function trucksInPeriod(daysIn: DayStruct[]): string[] {
  return Array.from(new Set(daysIn.map((d) => (d.truckPlate ?? '').trim()).filter((v) => v.length > 0)));
}

export function trailerInPeriod(daysIn: DayStruct[]): string | null {
  return daysIn.map((d) => (d.trailerPlate ?? '').trim()).find((v) => v.length > 0) ?? null;
}

export function filterByPlate(daysIn: DayStruct[], plate: string | null): DayStruct[] {
  return plate == null ? daysIn : daysIn.filter((d) => d.truckPlate === plate);
}

function cityFromLocal(local: string): string {
  const trimmed = local.trim();
  if (!trimmed) return '';
  const idx = trimmed.indexOf('-');
  const parts = idx === -1 ? [trimmed] : [trimmed.slice(0, idx).trim(), trimmed.slice(idx + 1).trim()];
  const first = parts[0] ?? '';
  if (!first && parts.length > 1) return parts[1];
  return first;
}

function localText(a: DayActionStruct | null | undefined): string | null {
  if (!a) return null;
  const empresa = (a.empresaLocal ?? '').trim();
  const cidade = cityFromLocal(a.local);
  const localTrimmed = a.local.trim();
  if (empresa && cidade) return `${empresa}, ${cidade}`;
  if (empresa && localTrimmed) return `${empresa}, ${localTrimmed}`;
  if (empresa) return empresa;
  if (cidade) return cidade;
  if (localTrimmed) return localTrimmed;
  return null;
}

function quantidadeText(a: DayActionStruct): string | null {
  if (a.quantidade == null) return null;
  return `${formatDecimal(a.quantidade, 0)} ${a.unidade ?? 'L'}`;
}

let rowSeq = 0;

/** km do dia: `null` quando não foi registado (vazio ou 0, que é o que o formulário grava quando vazio). */
const dayKm = (km: number | null | undefined): number | null => (km == null || km === 0 ? null : km);

/**
 * A cisterna vai vazia num dia só de condução? Decide pela carga ou descarga
 * mais próxima, em TODOS os dias (pode ser fora do período da folha):
 * - a seguinte é uma Descarga → ia carregada; um Carregamento → ia vazia;
 * - sem nenhuma a seguir, a anterior: Carregamento → carregada; Descarga ou nada → vazia.
 *
 * Olha primeiro para a seguinte porque uma descarga esquecida (não registada)
 * deixava a cisterna "carregada" para sempre.
 */
function emptyTankChecker(allDays: DayStruct[]) {
  const events = allDays
    .flatMap((d) => d.actions ?? [])
    .filter((a) => a.action === 'Carregamento' || a.action === 'Descarga')
    .map((a) => ({ action: a.action, time: parseISO(a.date)?.getTime() ?? -Infinity }))
    .sort((x, y) => x.time - y.time);
  return (dayStart: number, dayEnd: number): boolean => {
    const next = events.find((e) => e.time > dayEnd);
    if (next) return next.action === 'Carregamento';
    const prev = lastIndex(events, (e) => e.time < dayStart);
    return prev < 0 || events[prev].action === 'Descarga';
  };
}

/** Local de carga num dia só de condução com a cisterna vazia (texto do PDF, sempre em português). */
export const EMPTY_TANK = 'Em vazio';

function lastIndex<T>(list: T[], pred: (x: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (pred(list[i])) return i;
  return -1;
}


/**
 * Linhas da folha de serviço para os dias do período (já filtrados).
 *
 * Uma linha por ação (pedido do motorista): cada **Carregamento** e cada
 * **Descarga** do dia tem a sua linha, por ordem de hora, e o dia repete-se
 * em cada uma, para não haver confusão com a ordem das ações:
 * - Carregamento → cliente e local de carga (descarga "–");
 * - Descarga → local de descarga e quantidade (L ou kg); sem cliente nem local de carga.
 *
 * Nada vem de outros dias. Um dia sem cargas nem descargas (só condução)
 * dá uma linha com "–", ou "Em vazio" se a cisterna está vazia.
 *
 * Km sempre os do dia (nunca os das ações): km iniciais na 1.ª linha do dia
 * e km finais na última (com uma só linha, os dois nela).
 *
 * @param allDays todos os dias do utilizador (para saber se a cisterna vai vazia, ver `emptyTankChecker`)
 */
export function buildRows(daysFiltered: DayStruct[], tz: string, allDays: DayStruct[] = daysFiltered): WorkSheetRow[] {
  const isEmptyTank = emptyTankChecker(allDays);
  const rows: WorkSheetRow[] = [];

  for (const day of daysFiltered) {
    const dayDate = parseISO(day.date) ?? new Date();
    const dayNumber = partsInTz(dayDate, tz).day;
    const actions = byDate(day.actions ?? []);
    const row = (r: Pick<WorkSheetRow, 'cliente' | 'quantidadeText' | 'localCarga' | 'localDescarga'>): WorkSheetRow => ({
      id: `r${rowSeq++}`,
      dayNumber,
      dayDate,
      ...r,
      cargaDescargaText: r.localCarga === EMPTY_TANK ? EMPTY_TANK : `${r.localCarga ?? '–'} → ${r.localDescarga ?? '–'}`,
      kmInicial: null,
      kmFinal: null,
    });

    const dayRows: WorkSheetRow[] = [];
    for (const a of actions) {
      if (a.action === 'Carregamento') {
        dayRows.push(row({ cliente: a.cliente ?? a.empresaLocal ?? null, quantidadeText: null, localCarga: localText(a), localDescarga: null }));
      } else if (a.action === 'Descarga') {
        dayRows.push(row({ cliente: null, quantidadeText: quantidadeText(a), localCarga: null, localDescarga: localText(a) }));
      }
    }
    if (dayRows.length === 0) {
      // Dia só de condução.
      const times = actions.map((a) => parseISO(a.date)?.getTime()).filter((t): t is number => t != null);
      const start = times.length ? Math.min(...times) : dayDate.getTime();
      const end = times.length ? Math.max(...times) : dayDate.getTime();
      dayRows.push(row({ cliente: null, quantidadeText: null, localCarga: isEmptyTank(start, end) ? EMPTY_TANK : null, localDescarga: null }));
    }
    dayRows[0].kmInicial = dayKm(day.departureKm);
    dayRows[dayRows.length - 1].kmFinal = dayKm(day.arriveKm);
    rows.push(...dayRows);
  }
  return rows;
}

/** Texto de cada coluna de uma linha, tal como sai no PDF e no CSV. */
export interface SheetCells {
  day: string;
  client: string;
  /** "–" sem Carregamento nesse dia ("Em vazio" num dia só de condução com a cisterna vazia) */
  loadPlace: string;
  /** "–" sem Descarga nesse dia */
  unloadPlace: string;
  /** quantidade descarregada nesse dia ("25 000 L"); "–" sem Descarga */
  unloaded: string;
  kmStart: string;
  kmEnd: string;
}

/** Converte uma linha nas colunas da folha (km em falta ou omitidos → "–"). */
export function sheetCells(r: WorkSheetRow): SheetCells {
  return {
    day: String(r.dayNumber),
    client: r.cliente ?? '',
    loadPlace: r.localCarga ?? '–',
    unloadPlace: r.localDescarga ?? '–',
    unloaded: r.quantidadeText ?? '–',
    kmStart: r.kmInicial != null ? formatInteger(r.kmInicial) : '–',
    kmEnd: r.kmFinal != null ? formatInteger(r.kmFinal) : '–',
  };
}

/**
 * Avisos da folha: jornadas terminadas (com Partida e já fechadas por
 * Chegada ou repouso) sem km de chegada.
 *
 * @returns ex.: `["Falta o km final do dia 16"]`
 */
export function missingFinalKmWarnings(daysFiltered: DayStruct[], tz: string): string[] {
  return daysFiltered
    .filter((d) => (d.actions ?? []).some((a) => a.action === 'Partida') && !isDayOpen(d) && dayKm(d.arriveKm) == null)
    .map((d) => strings().worksheet.missingFinalKm(partsInTz(parseISO(d.date) ?? new Date(), tz).day));
}

export function counts(daysFiltered: DayStruct[]): WorkSheetCounts {
  const c = { abastecimentos: 0, lavagens: 0, oficina: 0 };
  for (const d of daysFiltered) {
    for (const a of d.actions ?? []) {
      if (a.action === 'Abastecimento') c.abastecimentos++;
      else if (a.action === 'Lavagem') c.lavagens++;
      else if (a.action === 'Oficina') c.oficina++;
    }
  }
  return c;
}

export function buildFuelingEntries(daysFiltered: DayStruct[], tz: string): FuelingEntry[] {
  const out: FuelingEntry[] = [];
  for (const day of daysFiltered) {
    const dayNum = partsInTz(parseISO(day.date) ?? new Date(), tz).day;
    for (const a of day.actions ?? []) {
      if (a.action !== 'Abastecimento') continue;
      const cidade = cityFromLocal(a.local);
      const posto = a.posto ?? '';
      const label = posto && cidade ? `${posto}, ${cidade}` : posto ? posto : cidade;
      out.push({ dayNumber: dayNum, posto: label, km: a.km ?? null, gasoleoL: a.gasoleoL ?? null, adblueL: a.adblueL ?? null });
    }
  }
  return out;
}

/** Divide as linhas em folhas de `perPage`; sempre pelo menos uma folha (vazia). */
export function chunkPages<T>(rows: T[], perPage: number): T[][] {
  if (rows.length === 0) return [[]];
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += perPage) out.push(rows.slice(i, i + perPage));
  return out;
}
