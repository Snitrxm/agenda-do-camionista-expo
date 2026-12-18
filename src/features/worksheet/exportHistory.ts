/**
 * Histórico de PDFs da folha de serviço exportados, para o motorista saber
 * que períodos já enviou e não exportar o mesmo duas vezes.
 *
 * Datas "YYYY-MM-DD" (dias de calendário, no fuso das definições). Funções
 * puras; a gravação no telemóvel está em `stores/worksheetExportsStore`.
 */

/** Uma exportação do PDF. */
export interface PdfExport {
  id: string;
  /** primeiro dia do período ("YYYY-MM-DD") */
  from: string;
  /** último dia do período ("YYYY-MM-DD"), incluído */
  until: string;
  /** matrícula da folha (`null` sem matrícula) */
  plate: string | null;
  /** quando foi exportado (ISO 8601) */
  exportedAt: string;
}

/** Exportações guardadas no máximo (as mais antigas saem). */
export const MAX_EXPORTS = 200;

/** Junta uma exportação ao histórico (a mais recente primeiro). */
export function recordExport(history: PdfExport[], entry: PdfExport): PdfExport[] {
  return [entry, ...history].slice(0, MAX_EXPORTS);
}

/** Como o período escolhido se cruza com o que já foi exportado. */
export interface ExportOverlap {
  /** última exportação exatamente do mesmo período (`null` se nunca foi exportado) */
  same: PdfExport | null;
  /** outras exportações com dias em comum (a mais recente primeiro) */
  overlapping: PdfExport[];
}

/**
 * Exportações do mesmo período ou com dias em comum, seja qual for a
 * matrícula (normalmente o motorista só tem um camião).
 */
export function exportOverlap(history: PdfExport[], from: string, until: string): ExportOverlap {
  const same = history.find((e) => e.from === from && e.until === until) ?? null;
  const overlapping = history.filter((e) => !(e.from === from && e.until === until) && e.from <= until && e.until >= from);
  return { same, overlapping };
}

/** "01/12/2026 a 15/12/2026", ou "15/12/2026" para um só dia. */
export function formatExportRange(from: string, until: string): string {
  const d = (iso: string) => iso.split('-').reverse().join('/');
  return from === until ? d(from) : `${d(from)} a ${d(until)}`;
}
