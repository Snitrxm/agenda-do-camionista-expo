/// <reference types="node" />
// Folha de serviço configurável por empresa (features/worksheet/companySheet).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { companySheetFrom } from '../src/features/worksheet/companySheet';

test('Sem configuração → folha genérica (sem logótipo, sem rodapés, "Reboque")', () => {
  assert.deepEqual(companySheetFrom(null), {
    companyName: null,
    logo: null,
    title: 'Registo de Serviço',
    preparedBy: null,
    approvedBy: null,
    trailerLabel: 'Reboque',
    note: null,
  });
});

test('Configurada → usa os dados da empresa (sem espaços nas pontas)', () => {
  const c = companySheetFrom({
    companyName: ' Transportes Silva ',
    companyLogo: 'data:image/png;base64,iVBORw0KGgo=',
    sheetTitle: 'MOG.01 – Registo de Serviço',
    sheetPreparedBy: 'Responsável de Qualidade',
    sheetApprovedBy: 'Gerência',
    sheetTrailerLabel: 'Cisterna',
    sheetNote: 'Dados copiados da aplicação X',
  });
  assert.equal(c.companyName, 'Transportes Silva');
  assert.equal(c.logo, 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(c.title, 'MOG.01 – Registo de Serviço');
  assert.equal(c.trailerLabel, 'Cisterna');
  assert.equal(c.preparedBy, 'Responsável de Qualidade');
  assert.equal(c.note, 'Dados copiados da aplicação X');
});

test('Campos vazios voltam ao genérico; logótipo que não é imagem é ignorado', () => {
  const c = companySheetFrom({ sheetTitle: '   ', sheetTrailerLabel: '', companyLogo: 'https://x/logo.png' });
  assert.equal(c.title, 'Registo de Serviço');
  assert.equal(c.trailerLabel, 'Reboque');
  assert.equal(c.logo, null);
});
