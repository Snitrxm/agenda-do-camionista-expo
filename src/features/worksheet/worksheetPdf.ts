/**
 * PDF da folha de serviço, A4 horizontal, com os dados da empresa do
 * utilizador (logótipo, título, rodapés, nome do reboque, nota — ver
 * `companySheet`); sem configuração sai genérica:
 * 1. tabela de serviços (dia, motorista, cliente, carga, descarga, km),
 *    em tantas folhas quantas as precisas ({@link SERVICE_ROWS_PER_PAGE} linhas cada);
 * 2. abastecimentos, lavagens, manutenções e observações (também repetida
 *    se houver mais de {@link FUEL_ROWS_PER_PAGE} abastecimentos).
 */

import { formatDecimal, formatInteger } from '../../lib/numbers';
import { fillRect, htmlDocument, image, line, renderPdf, strokeRect, text } from '../../lib/pdf';
import { CompanySheet } from './companySheet';
import { chunkPages, FuelingEntry, sheetCells, WorkSheetRow } from './worksheetModel';

const PAGE_W = 842;
const PAGE_H = 595;
const margin = 20;
const GRAY_LINE = 'rgb(153,153,153)'; // UIColor(white: 0.6)
const HEADER_FILL = 'rgb(235,235,235)'; // UIColor(white: 0.92)

export interface WorkSheetPdfContext {
  title: string;
  /** "Período:" ou "Dia:" */
  periodLabel: string;
  /** "15/11/2026 a 16/11/2026" ou "15/11/2026" */
  periodValue: string;
  truckPlate: string | null;
  trailerPlate: string | null;
  motorista: string;
  rows: WorkSheetRow[];
  fuelings: FuelingEntry[];
  company: CompanySheet;
}

/** Linhas da tabela de serviços que cabem numa folha. */
export const SERVICE_ROWS_PER_PAGE = 22;
/** Linhas de abastecimentos que cabem numa folha. */
export const FUEL_ROWS_PER_PAGE = 10;

type Col = [string, number];
const sumW = (cols: Col[]) => cols.reduce((a, c) => a + c[1], 0);

function labelBox(out: string[], label: string, value: string, x: number, y: number, width: number, height: number) {
  const labelW = 64;
  out.push(text(label, x, y + 3, labelW, height, { size: 10, weight: 600 }));
  out.push(strokeRect(x + labelW, y, width - labelW, height, 0.6, '#000'));
  out.push(text(value, x + labelW + 4, y + 3, width - labelW - 8, height, { size: 10, weight: 700 }));
}

function topHeader(out: string[], showMatricula: boolean, data: WorkSheetPdfContext) {
  const y = 20;
  const c = data.company;
  // Logótipo da empresa (cabe numa caixa 120×44 sem deformar); sem logótipo, o nome da empresa.
  if (c.logo) out.push(image(c.logo, margin, y - 4, 120, 44, true));
  else if (c.companyName) out.push(text(c.companyName, margin, y + 6, 160, 30, { size: 12, weight: 700, lines: 2 }));

  const d = new Date();
  const todayStr = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  out.push(text(c.title, PAGE_W - margin - 260, y, 260, 14, { size: 10, align: 'right' }));
  out.push(text(`Data: ${todayStr}`, PAGE_W - margin - 260, y + 14, 260, 14, { size: 10, align: 'right' }));

  if (showMatricula) {
    const boxW = 150;
    const boxH = 20;
    const boxesX = PAGE_W / 2 - boxW - 20;
    labelBox(out, 'Matrícula:', data.truckPlate ?? '', boxesX, y - 2, boxW, boxH);
    // Período numa caixa larga (de uma coluna à outra): "Período: 15/11/2026 a 16/11/2026".
    labelBox(out, data.periodLabel, data.periodValue, boxesX, y + boxH + 2, boxW * 2 + 40, boxH);
    labelBox(out, `${c.trailerLabel}:`, data.trailerPlate ?? '', PAGE_W / 2 + 20, y - 2, boxW, boxH);
  } else if (c.note) {
    out.push(text(`(*) ${c.note}`, margin + 150, y + 10, 400, 14, { size: 9 }));
  }
}

function footer(out: string[], company: CompanySheet, pageNumber: number, pageCount: number) {
  const y = PAGE_H - 28;
  if (company.preparedBy) out.push(text(`Elaborado por: ${company.preparedBy}`, margin, y, 260, 14, { size: 10 }));
  out.push(text(`Página ${pageNumber} de ${pageCount}`, PAGE_W / 2 - 60, y, 120, 14, { size: 10, align: 'center' }));
  if (company.approvedBy) out.push(text(`Aprovado por: ${company.approvedBy}`, PAGE_W - margin - 260, y, 260, 14, { size: 10, align: 'right' }));
}

function tableHeader(out: string[], cols: Col[], originX: number, y: number, height: number) {
  const totalW = sumW(cols);
  out.push(fillRect(originX, y, totalW, height, HEADER_FILL));
  let x = originX;
  cols.forEach(([title, w], i) => {
    if (i > 0) out.push(line(x, y, x, y + height, 0.5, '#000'));
    out.push(text(title, x + 3, y + 3, w - 6, height - 6, { size: 9, weight: 600, align: 'center', lines: 2 }));
    x += w;
  });
  out.push(line(originX, y + height, originX + totalW, y + height, 0.5, '#000'));
}

function emptyRow(out: string[], cols: Col[], originX: number, y: number, height: number) {
  let x = originX;
  cols.forEach(([, w], i) => {
    if (i > 0) out.push(line(x, y, x, y + height, 0.4, GRAY_LINE));
    x += w;
  });
  out.push(line(originX, y + height, originX + sumW(cols), y + height, 0.4, GRAY_LINE));
}

function rowValues(out: string[], cols: Col[], values: string[], originX: number, y: number, height: number, centered: (i: number) => boolean) {
  let x = originX;
  cols.forEach(([, w], i) => {
    const value = values[i] ?? '';
    const align = centered(i) ? 'center' : 'left';
    // Dia com várias cargas/descargas: se não cabe numa linha, letra menor em duas linhas.
    // (largura média de um carácter ≈ 0,48 do tamanho da letra)
    if (value.length * 9 * 0.48 > w - 6) {
      const twoLines = value.length * 7 * 0.48 > w - 6;
      out.push(text(value, x + 3, twoLines ? y + 1 : y + 5, w - 6, twoLines ? height - 2 : height - 6, { size: 7, align, lines: 2 }));
    }
    else out.push(text(value, x + 3, y + 4, w - 6, height - 6, { size: 9, align }));
    x += w;
  });
}

/** Uma folha da tabela de serviços com as linhas `rows`. */
function servicePage(data: WorkSheetPdfContext, rows: WorkSheetRow[], pageNumber: number, pageCount: number): string {
  const out: string[] = [];
  topHeader(out, true, data);

  const tableTop = 80;
  const cols: Col[] = [
    ['Dia', 40],
    ['Motorista', 110],
    ['Cliente', 110],
    ['Local de carga', 155],
    ['Local de descarga', 155],
    ['Descarga\n(Kg ou L)', 95],
    ['Kms iniciais', 65],
    ['Kms finais', 65],
  ];
  const tableWidth = sumW(cols);
  const headerH = 30;
  const rowH = 20;
  const originX = margin + (PAGE_W - 2 * margin - tableWidth) / 2;

  tableHeader(out, cols, originX, tableTop, headerH);
  const totalRows = SERVICE_ROWS_PER_PAGE;

  let y = tableTop + headerH;
  for (let i = 0; i < totalRows; i++) {
    emptyRow(out, cols, originX, y, rowH);
    const r = rows[i];
    if (r) {
      const c = sheetCells(r);
      rowValues(
        out,
        cols,
        [c.day, data.motorista, c.client, c.loadPlace, c.unloadPlace, c.unloaded, c.kmStart, c.kmEnd],
        originX,
        y,
        rowH,
        (i2) => i2 === 0 || i2 >= 5
      );
    }
    y += rowH;
  }
  out.push(strokeRect(originX, tableTop, tableWidth, headerH + totalRows * rowH, 0.8, '#000'));
  footer(out, data.company, pageNumber, pageCount);
  return out.join('');
}

function sectionTitle(out: string[], title: string, x: number, y: number, width: number) {
  out.push(text(title, x, y, width, 16, { size: 11, weight: 700, align: 'center' }));
}

/** Folha de abastecimentos, lavagens, manutenções e observações. */
function extrasPage(data: WorkSheetPdfContext, fuelings: FuelingEntry[], pageNumber: number, pageCount: number): string {
  const out: string[] = [];
  topHeader(out, false, data);

  const topY = 70;
  const usable = PAGE_W - 2 * margin;
  const gap = 12;
  const halfW = (usable - gap) / 2;

  // "(*)" remete para a nota do topo; sem nota, não aparece.
  const mark = data.company.note ? '(*) ' : '';
  sectionTitle(out, `${mark}Abastecimentos`, margin, topY, halfW);
  sectionTitle(out, `${mark}Lavagens`, margin + halfW + gap, topY, halfW);

  const fuelCols: Col[] = [
    ['Dia', 30],
    ['Posto de abastecimento', halfW - 30 - 60 - 55 - 55 - 55],
    ['Quilómetros', 60],
    ['Gasóleo (L)', 55],
    ['Adblue (L)', 55],
    ['Motorista', 55],
  ];
  const rowH = 20;
  const headerH = 22;
  const tableTopY = topY + 18;
  const fuelOriginX = margin;
  tableHeader(out, fuelCols, fuelOriginX, tableTopY, headerH);

  let fuelY = tableTopY + headerH;
  const fuelRows = FUEL_ROWS_PER_PAGE;
  for (let i = 0; i < fuelRows; i++) {
    emptyRow(out, fuelCols, fuelOriginX, fuelY, rowH);
    const e = fuelings[i];
    if (e) {
      rowValues(
        out,
        fuelCols,
        [
          String(e.dayNumber),
          e.posto,
          e.km != null ? formatInteger(e.km) : '',
          e.gasoleoL != null ? formatDecimal(e.gasoleoL) : '',
          e.adblueL != null ? formatDecimal(e.adblueL) : '',
          data.motorista,
        ],
        fuelOriginX,
        fuelY,
        rowH,
        (i2) => i2 === 0 || i2 >= 2
      );
    }
    fuelY += rowH;
  }
  out.push(strokeRect(fuelOriginX, tableTopY, sumW(fuelCols), headerH + fuelRows * rowH, 1, '#000'));

  // Lavagens (direita) — a moldura sai cinzenta como no original
  const washCols: Col[] = [
    ['Dia', 30],
    ['Posto de Lavagem', halfW * 0.45],
    ['Observações', halfW - 30 - halfW * 0.45],
  ];
  const washOriginX = margin + halfW + gap;
  tableHeader(out, washCols, washOriginX, tableTopY, headerH);
  let washY = tableTopY + headerH;
  for (let i = 0; i < fuelRows; i++) {
    emptyRow(out, washCols, washOriginX, washY, rowH);
    washY += rowH;
  }
  out.push(strokeRect(washOriginX, tableTopY, sumW(washCols), headerH + fuelRows * rowH, 1, GRAY_LINE));

  // Registo de manutenções e/ou reparações
  const maintTopY = Math.max(fuelY, washY) + 16;
  sectionTitle(out, 'Registo de manutenções e/ou reparações', margin, maintTopY, usable);
  const maintCols: Col[] = [
    ['Dia', 40],
    ['Oficina', 150],
    ['Trabalho realizado', usable - 40 - 150 - 170],
    ['Quilómetros da viatura', 170],
  ];
  const maintHeadY = maintTopY + 18;
  tableHeader(out, maintCols, margin, maintHeadY, headerH);
  let mY = maintHeadY + headerH;
  const maintRows = 6;
  for (let i = 0; i < maintRows; i++) {
    emptyRow(out, maintCols, margin, mY, rowH);
    mY += rowH;
  }
  out.push(strokeRect(margin, maintHeadY, usable, headerH + maintRows * rowH, 1, GRAY_LINE));

  // Sugestões / Observações
  const sugTopY = mY + 10;
  out.push(text('Sugestões/observações:', margin + 6, sugTopY + 4, 300, 14, { size: 10, weight: 600 }));
  out.push(strokeRect(margin, sugTopY, usable, 60, 1, GRAY_LINE));

  footer(out, data.company, pageNumber, pageCount);
  return out.join('');
}

export async function makeWorkSheetPdf(context: WorkSheetPdfContext, fileName: string): Promise<string> {
  // Linhas que não cabem numa folha passam para a seguinte.
  const serviceChunks = chunkPages(context.rows, SERVICE_ROWS_PER_PAGE);
  const fuelChunks = chunkPages(context.fuelings, FUEL_ROWS_PER_PAGE);
  const pageCount = serviceChunks.length + fuelChunks.length;
  const pages = [
    ...serviceChunks.map((rows, i) => servicePage(context, rows, i + 1, pageCount)),
    ...fuelChunks.map((fuel, i) => extrasPage(context, fuel, serviceChunks.length + i + 1, pageCount)),
  ];
  const html = htmlDocument(pages, PAGE_W, PAGE_H);
  return renderPdf(html, PAGE_W, PAGE_H, fileName);
}
