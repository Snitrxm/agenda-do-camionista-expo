/**
 * Folha de serviço: datas De / Até, matrícula e reboque, pré-visualização
 * da página 1, contadores, exportação (PDF e CSV/Excel) e histórico de PDFs exportados.
 */

import { router, useNavigation } from 'expo-router';
import React, { useLayoutEffect } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useStrings } from '../../hooks/useStrings';
import { ToolbarButton } from '../../ui/menus';
import { colors } from '../../ui/theme';
import { ExportButtons, ExportHistoryCard, ExportOverlapNotice, PeriodCard, PreviewCard, SyncCard, WorkSheetWarnings } from './components/WorkSheetCards';
import { useWorkSheet } from './hooks/useWorkSheet';

export function WorkSheetScreen() {
  const navigation = useNavigation();
  const sheet = useWorkSheet();
  const s = useStrings();

  useLayoutEffect(() => {
    navigation.setOptions({ headerLeft: () => <ToolbarButton title={s.common.close} onPress={() => router.back()} /> });
  }, [navigation, s]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <PeriodCard
        title={sheet.title}
        range={sheet.range}
        onFrom={sheet.setFrom}
        onUntil={sheet.setUntil}
        error={sheet.error}
        trucks={sheet.trucks}
        trailer={sheet.trailer}
        company={sheet.company}
        selectedTruckPlate={sheet.selectedTruckPlate}
        onSelectTruck={sheet.setSelectedTruckPlate}
      />
      <ExportOverlapNotice overlap={sheet.exportOverlap} exportedWhen={sheet.exportedWhen} />
      <WorkSheetWarnings warnings={sheet.warnings} />
      <PreviewCard rows={sheet.rows} counts={sheet.counts} />
      <ExportButtons onPdf={sheet.sharePdf} onCsv={sheet.shareCsv} disabled={sheet.error != null} />
      <ExportHistoryCard history={sheet.exportHistory} current={sheet.currentExportRange} exportedWhen={sheet.exportedWhen} onSelect={sheet.selectExport} />
      <SyncCard lastSyncLabel={sheet.lastSyncLabel} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { padding: 16, gap: 16 },
});
