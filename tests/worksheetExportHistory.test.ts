/// <reference types="node" />
// Histórico de PDFs exportados da folha de serviço (features/worksheet/exportHistory).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportOverlap, formatExportRange, MAX_EXPORTS, PdfExport, recordExport } from '../src/features/worksheet/exportHistory';

const e = (id: string, from: string, until: string): PdfExport => ({ id, from, until, plate: '4785 NKR', exportedAt: '2026-12-18T10:00:00.000Z' });

test('Mesmo período já exportado → "same" é a exportação mais recente desse período', () => {
  const history = [e('3', '2026-12-01', '2026-12-15'), e('2', '2026-11-01', '2026-11-30'), e('1', '2026-12-01', '2026-12-15')];
  const r = exportOverlap(history, '2026-12-01', '2026-12-15');
  assert.equal(r.same?.id, '3');
  assert.deepEqual(r.overlapping, []);
});

test('Período com dias em comum → "overlapping"; períodos encostados sem dias em comum não contam', () => {
  const history = [e('a', '2026-12-01', '2026-12-15'), e('b', '2026-11-01', '2026-11-30'), e('c', '2026-12-16', '2026-12-31')];
  const r = exportOverlap(history, '2026-12-10', '2026-12-16');
  assert.equal(r.same, null);
  assert.deepEqual(r.overlapping.map((x) => x.id), ['a', 'c']);
  assert.deepEqual(exportOverlap(history, '2026-10-01', '2026-10-31'), { same: null, overlapping: [] });
});

test('Histórico: a mais recente primeiro e no máximo MAX_EXPORTS', () => {
  let h: PdfExport[] = [];
  for (let i = 0; i < MAX_EXPORTS + 5; i++) h = recordExport(h, e(String(i), '2026-12-01', '2026-12-02'));
  assert.equal(h.length, MAX_EXPORTS);
  assert.equal(h[0].id, String(MAX_EXPORTS + 4));
});

test('Texto do período: "01/12/2026 a 15/12/2026" ou um só dia', () => {
  assert.equal(formatExportRange('2026-12-01', '2026-12-15'), '01/12/2026 a 15/12/2026');
  assert.equal(formatExportRange('2026-12-15', '2026-12-15'), '15/12/2026');
});
