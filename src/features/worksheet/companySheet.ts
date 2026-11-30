/**
 * Dados da empresa na folha de serviço (logótipo, título, rodapés, nome do
 * reboque, nota), configurados por cada utilizador em Ajustes e guardados
 * na conta (`/settings`). Sem configuração, a folha sai genérica.
 *
 * Os textos por omissão ficam em português: o PDF é sempre em português.
 */

import { SettingsStruct } from '../../types/models';

export interface CompanySheet {
  companyName: string | null;
  /** data URL da imagem ("data:image/png;base64,…") */
  logo: string | null;
  /** título/código no canto superior direito */
  title: string;
  /** rodapé "Elaborado por: …" (`null` → não aparece) */
  preparedBy: string | null;
  /** rodapé "Aprovado por: …" (`null` → não aparece) */
  approvedBy: string | null;
  /** nome do reboque, ex.: "Cisterna" */
  trailerLabel: string;
  /** nota no topo da página de abastecimentos (`null` → não aparece) */
  note: string | null;
}

export const DEFAULT_SHEET_TITLE = 'Registo de Serviço';
export const DEFAULT_TRAILER_LABEL = 'Reboque';

/** Campos da conta usados pela folha (os mesmos nomes da API). */
export type CompanySheetFields = Pick<
  SettingsStruct,
  'companyName' | 'companyLogo' | 'sheetTitle' | 'sheetPreparedBy' | 'sheetApprovedBy' | 'sheetTrailerLabel' | 'sheetNote'
>;

const clean = (s: string | null | undefined) => (s ?? '').trim() || null;

/** Configuração da folha a partir das definições da conta, com os valores genéricos por omissão. */
export function companySheetFrom(settings: Partial<CompanySheetFields> | null | undefined): CompanySheet {
  const logo = clean(settings?.companyLogo);
  return {
    companyName: clean(settings?.companyName),
    logo: logo && /^data:image\/(png|jpeg);base64,/.test(logo) ? logo : null,
    title: clean(settings?.sheetTitle) ?? DEFAULT_SHEET_TITLE,
    preparedBy: clean(settings?.sheetPreparedBy),
    approvedBy: clean(settings?.sheetApprovedBy),
    trailerLabel: clean(settings?.sheetTrailerLabel) ?? DEFAULT_TRAILER_LABEL,
    note: clean(settings?.sheetNote),
  };
}
