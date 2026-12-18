/**
 * Estado da Folha de serviço (datas De / Até, matrícula, dados da empresa) e exportação para
 * PDF / CSV com partilha. Com "Até" antes de "De" há erro e não exporta.
 *
 * Cada PDF exportado fica no histórico (`worksheetExportsStore`); exportar
 * de novo o mesmo período pede confirmação.
 *
 * Trabalha sobre um instantâneo dos dias tirado quando o ecrã abre.
 */

import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { fetchSettings } from '../../../api/settings';
import { strings } from '../../../i18n';
import { formatDate, fromWall, isoDateInTz } from '../../../lib/timezone';
import { getCurrentUser } from '../../../stores/authStore';
import { useDaysStore } from '../../../stores/daysStore';
import { timeZoneId, useSettingsStore } from '../../../stores/settingsStore';
import { useWorksheetExportsStore } from '../../../stores/worksheetExportsStore';
import { exportOverlap, formatExportRange, PdfExport } from '../exportHistory';
import { CompanySheet, companySheetFrom } from '../companySheet';
import { makeCsv, writeCsvFile } from '../worksheetCsv';
import {
  buildFuelingEntries,
  buildRows,
  counts,
  DateRange,
  daysInRange,
  defaultRange,
  fileBaseName,
  filterByPlate,
  missingFinalKmWarnings,
  rangeError,
  rangeHeader,
  rangeTitle,
  trailerInPeriod,
  trucksInPeriod,
} from '../worksheetModel';
import { makeWorkSheetPdf } from '../worksheetPdf';

export function useWorkSheet() {
  const [days] = useState(() => useDaysStore.getState().days);
  const tz = timeZoneId(useSettingsStore((s) => s.timeZone));
  const [range, setRange] = useState<DateRange>(() => defaultRange(new Date(), tz));
  const [selectedTruckPlate, setSelectedTruckPlate] = useState<string | null>(null);
  // Dados da empresa (Ajustes → Folha de serviço); genérica até chegarem ou se falhar.
  const [company, setCompany] = useState<CompanySheet>(() => companySheetFrom(null));
  useEffect(() => {
    const userId = getCurrentUser()?.id;
    if (!userId) return;
    fetchSettings(userId)
      .then((r) => setCompany(companySheetFrom(r)))
      .catch((e) => console.log(e));
  }, []);
  const [lastSyncLabel] = useState(() => {
    const d = new Date();
    return strings().worksheet.todayAt(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  });

  const error = rangeError(range, tz);
  const inPeriod = useMemo(() => (error ? [] : daysInRange(days, range, tz)), [days, range, tz, error]);
  const trucks = trucksInPeriod(inPeriod);
  const trailer = trailerInPeriod(inPeriod);
  const filtered = filterByPlate(inPeriod, selectedTruckPlate);
  // `days` inteiro: a carga de uma descarga pode estar fora do período.
  const rows = useMemo(() => buildRows(filtered, tz, days), [filtered, tz, days]);
  const truckPlate = selectedTruckPlate ?? trucks[0] ?? null;

  // Histórico de PDFs exportados: avisa se o período (ou parte dele) já foi exportado.
  const exportHistory = useWorksheetExportsStore((st) => st.history);
  useEffect(() => {
    useWorksheetExportsStore.getState().load();
  }, []);
  const fromIso = isoDateInTz(range.from, tz);
  const untilIso = isoDateInTz(range.until, tz);
  const overlap = error ? { same: null, overlapping: [] } : exportOverlap(exportHistory, fromIso, untilIso);
  const exportedWhen = (e: PdfExport) => formatDate(new Date(e.exportedAt), strings().worksheet.exportedWhenPattern, tz, 'pt_PT');
  /** Volta a escolher o período de uma exportação do histórico. */
  const selectExport = (e: PdfExport) => {
    const at = (iso: string) => {
      const [y, m, d] = iso.split('-').map(Number);
      return fromWall(y, m, d, 12, 0, 0, tz);
    };
    setRange({ from: at(e.from), until: at(e.until) });
  };

  const sharePdf = async () => {
    if (error) return;
    const t = strings();
    if (overlap.same) {
      const again = await new Promise<boolean>((resolve) =>
        Alert.alert(t.worksheet.exportAgainTitle, t.worksheet.exportAgainMessage(formatExportRange(fromIso, untilIso), exportedWhen(overlap.same!)), [
          { text: t.common.cancel, style: 'cancel', onPress: () => resolve(false) },
          { text: t.worksheet.exportAgain, onPress: () => resolve(true) },
        ])
      );
      if (!again) return;
    }
    try {
      const header = rangeHeader(range, tz);
      const uri = await makeWorkSheetPdf(
        {
          title: rangeTitle(range, tz),
          periodLabel: header.label,
          periodValue: header.value,
          truckPlate,
          trailerPlate: trailer,
          motorista: getCurrentUser()?.name ?? '—',
          rows: buildRows(filtered, tz, days),
          fuelings: buildFuelingEntries(filtered, tz),
          company,
        },
        `${fileBaseName(truckPlate, range, tz)}.pdf`
      );
      useWorksheetExportsStore.getState().add({ from: fromIso, until: untilIso, plate: truckPlate });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
    } catch (e) {
      console.log(e);
    }
  };

  const shareCsv = async () => {
    if (error) return;
    try {
      const uri = writeCsvFile(makeCsv(buildRows(filtered, tz, days), getCurrentUser()?.name ?? ''), `${fileBaseName(truckPlate, range, tz)}.csv`);
      await Sharing.shareAsync(uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' });
    } catch (e) {
      console.log(e);
    }
  };

  return {
    range,
    setFrom: (from: Date) => setRange((r) => ({ ...r, from })),
    setUntil: (until: Date) => setRange((r) => ({ ...r, until })),
    /** "Até" antes de "De": mensagem de erro; os botões de exportar ficam desativados */
    error,
    title: rangeTitle(range, tz),
    trucks,
    trailer,
    company,
    selectedTruckPlate,
    setSelectedTruckPlate,
    rows,
    counts: counts(filtered),
    warnings: missingFinalKmWarnings(filtered, tz),
    lastSyncLabel,
    sharePdf,
    shareCsv,
    exportHistory,
    /** exportação do mesmo período e outras com dias em comum */
    exportOverlap: overlap,
    exportedWhen,
    selectExport,
    currentExportRange: { from: fromIso, until: untilIso },
  };
}
