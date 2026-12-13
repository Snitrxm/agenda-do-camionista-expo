/// <reference types="node" />
// Validade dos documentos do motorista e avisos do Início (domain/documentExpiry).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daysUntil, documentWarnings, expiryStatus, isIsoDate, levelFor } from '../src/domain/documentExpiry';

test('Dias de calendário até à validade (atravessa meses, anos e a mudança de hora)', () => {
  assert.equal(daysUntil('2026-12-03', '2026-12-03'), 0);
  assert.equal(daysUntil('2027-01-31', '2026-12-03'), 59);
  assert.equal(daysUntil('2027-03-29', '2027-03-27'), 2);
  assert.equal(daysUntil('2026-12-01', '2026-12-03'), -2);
});

test('Níveis: 60 dias → informação, 30 → aviso, 15 → urgente, depois caducado', () => {
  assert.equal(levelFor(61), 'ok');
  assert.equal(levelFor(60), 'notice');
  assert.equal(levelFor(31), 'notice');
  assert.equal(levelFor(30), 'soon');
  assert.equal(levelFor(16), 'soon');
  assert.equal(levelFor(15), 'critical');
  assert.equal(levelFor(0), 'critical');
  assert.equal(levelFor(-1), 'expired');
});

test('Datas inválidas ou vazias não contam', () => {
  assert.equal(isIsoDate('2027-02-30'), false);
  assert.equal(isIsoDate('31/01/2027'), false);
  assert.equal(expiryStatus(null, '2026-12-03'), null);
  assert.equal(expiryStatus('', '2026-12-03'), null);
  assert.deepEqual(expiryStatus('2027-01-02', '2026-12-03'), { daysLeft: 30, level: 'soon' });
});

test('Avisos do Início: só os que caducam em 60 dias ou menos, com a gravidade certa', () => {
  const w = documentWarnings(
    { licenceC: '2030-01-01', licenceCE: '2027-01-20', cam: '2027-01-31', tachographCard: '2026-12-10', adrCard: '2026-11-30' },
    '2026-12-03'
  );
  assert.deepEqual(
    w.map((x) => [x.id, x.severity, x.title]),
    [
      ['documento-licenceCE', 2, 'Carta de condução C+E caduca em 48 dias'],
      ['documento-cam', 2, 'CAM caduca em 59 dias'],
      ['documento-tachographCard', 0, 'Cartão de tacógrafo caduca em 7 dias'],
      ['documento-adrCard', 0, 'Cartão ADR caducou'],
    ]
  );
  assert.match(w[3].explanation, /30\/11\/2026/);
});

test('Outras cartas (A, B, D, T) também avisam', () => {
  const w = documentWarnings({ licenceB: '2026-12-20', licenceD: '2027-03-01' }, '2026-12-03');
  assert.deepEqual(
    w.map((x) => x.title),
    ['Carta de condução B caduca em 17 dias']
  );
});

test('Caduca hoje e amanhã', () => {
  const w = documentWarnings({ cam: '2026-12-03', adrCard: '2026-12-04' }, '2026-12-03');
  assert.deepEqual(
    w.map((x) => x.title),
    ['CAM caduca hoje', 'Cartão ADR caduca amanhã']
  );
});
