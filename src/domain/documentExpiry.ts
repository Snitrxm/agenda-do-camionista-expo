/**
 * Validade dos documentos do motorista (cartas de condução A, B, C, C+E, D
 * e T, CAM, cartão de tacógrafo e cartão ADR) e níveis de aviso no Início.
 *
 * As datas são "YYYY-MM-DD" (dia de calendário, sem hora): o documento é
 * válido até ao fim desse dia.
 *
 * Níveis (dias que faltam):
 * - ≤ 60 → informação (azul)
 * - ≤ 30 → aviso (laranja)
 * - ≤ 15, hoje ou caducado → urgente (vermelho)
 *
 * Os emails (backend) começam aos 30 dias — ver `EMAIL_THRESHOLDS_DAYS` no
 * backend (`src/documents/document-expiry.ts`).
 */

import { strings } from '../i18n';
import type { Warning, WarningSeverity } from './week';

export type DocumentKind =
  | 'licenceA'
  | 'licenceB'
  | 'licenceC'
  | 'licenceCE'
  | 'licenceD'
  | 'licenceT'
  | 'cam'
  | 'tachographCard'
  | 'adrCard';

/** Ordem em que aparecem nos Ajustes. */
export const DOCUMENT_KINDS: DocumentKind[] = ['licenceA', 'licenceB', 'licenceC', 'licenceCE', 'licenceD', 'licenceT', 'cam', 'tachographCard', 'adrCard'];

/** Sempre visíveis nos Ajustes; as outras cartas (A, B, D, T) só aparecem depois de as acrescentar. */
export const MAIN_DOCUMENT_KINDS: DocumentKind[] = ['licenceC', 'licenceCE', 'cam', 'tachographCard', 'adrCard'];

/** Data de validade de cada documento ("YYYY-MM-DD"; `null` = não indicado). */
export type DocumentExpiries = Record<DocumentKind, string | null>;

export const EMPTY_DOCUMENT_EXPIRIES: DocumentExpiries = {
  licenceA: null,
  licenceB: null,
  licenceC: null,
  licenceCE: null,
  licenceD: null,
  licenceT: null,
  cam: null, tachographCard: null, adrCard: null };

/** Nome do campo na API (`/settings`), ex.: `camExpiresOn`. */
export const expiryField = (kind: DocumentKind) => `${kind}ExpiresOn` as const;

/** Dias antes da validade em que o Início começa a avisar. */
export const NOTICE_DAYS = 60;
export const SOON_DAYS = 30;
export const CRITICAL_DAYS = 15;

export type ExpiryLevel = 'ok' | 'notice' | 'soon' | 'critical' | 'expired';

export interface ExpiryStatus {
  /** dias até à validade (0 = caduca hoje, negativo = caducado) */
  daysLeft: number;
  level: ExpiryLevel;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "YYYY-MM-DD" válido? */
export function isIsoDate(s: string | null | undefined): s is string {
  const m = s ? DATE_RE.exec(s) : null;
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

const dayNumber = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** Dias de calendário de `today` até `expiresOn` (ambos "YYYY-MM-DD"). */
export function daysUntil(expiresOn: string, today: string): number {
  return Math.round(dayNumber(expiresOn) - dayNumber(today));
}

export function levelFor(daysLeft: number): ExpiryLevel {
  if (daysLeft < 0) return 'expired';
  if (daysLeft <= CRITICAL_DAYS) return 'critical';
  if (daysLeft <= SOON_DAYS) return 'soon';
  if (daysLeft <= NOTICE_DAYS) return 'notice';
  return 'ok';
}

/** Estado de um documento; `null` se não tiver data (ou a data for inválida). */
export function expiryStatus(expiresOn: string | null | undefined, today: string): ExpiryStatus | null {
  if (!isIsoDate(expiresOn)) return null;
  const daysLeft = daysUntil(expiresOn, today);
  return { daysLeft, level: levelFor(daysLeft) };
}

const SEVERITY: Record<Exclude<ExpiryLevel, 'ok'>, WarningSeverity> = { notice: 2, soon: 1, critical: 0, expired: 0 };

/** "2027-01-31" → "31/01/2027" */
export const formatIsoDate = (iso: string) => iso.split('-').reverse().join('/');

/** Avisos do Início para os documentos que caducam nos próximos 60 dias (ou já caducaram). */
export function documentWarnings(expiries: Partial<DocumentExpiries>, today: string): Warning[] {
  const t = strings().domain.documents;
  const out: Warning[] = [];
  for (const kind of DOCUMENT_KINDS) {
    const expiresOn = expiries[kind];
    const status = expiryStatus(expiresOn, today);
    if (!status || status.level === 'ok') continue;
    const name = t.names[kind];
    const date = formatIsoDate(expiresOn as string);
    const { daysLeft, level } = status;
    out.push({
      id: `documento-${kind}`,
      title: daysLeft < 0 ? t.expiredTitle(name) : daysLeft === 0 ? t.expiresTodayTitle(name) : t.expiresInTitle(name, daysLeft),
      explanation: daysLeft < 0 ? t.expiredText(date) : level === 'notice' ? t.noticeText(date) : t.renewText(date),
      severity: SEVERITY[level],
    });
  }
  return out;
}
