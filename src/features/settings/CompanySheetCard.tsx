/**
 * Ajustes → "FOLHA DE SERVIÇO": dados da empresa que aparecem no PDF
 * (nome, logótipo, título, rodapés, nome do reboque e nota). Guardados na
 * conta com o botão "Guardar" dos Ajustes.
 */

import React from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStrings } from '../../hooks/useStrings';
import { Icon } from '../../ui/Icon';
import { Card, Divider, SectionHeader } from '../../ui/primitives';
import { colors, fontSize, text } from '../../ui/theme';
import { DEFAULT_SHEET_TITLE, DEFAULT_TRAILER_LABEL } from '../worksheet/companySheet';
import { CompanyForm } from './useSettingsForm';

interface Props {
  company: CompanyForm;
  onChange: (key: keyof CompanyForm, value: string) => void;
  onChooseLogo: () => void;
  onRemoveLogo: () => void;
}

export function CompanySheetCard({ company, onChange, onChooseLogo, onRemoveLogo }: Props) {
  const t = useStrings().settings;
  return (
    <Card style={styles.gap16}>
      <SectionHeader icon="doc.text" title={t.sheetTitle} />

      <Field label={t.companyName} value={company.companyName} placeholder={t.companyNamePlaceholder} onChange={(v) => onChange('companyName', v)} />
      <Divider />

      <View style={styles.gap8}>
        <Text style={text(fontSize.caption, '600', colors.textSecondary)}>{t.logo}</Text>
        {company.companyLogo ? (
          <View style={styles.logoRow}>
            <Image source={{ uri: company.companyLogo }} style={styles.logo} resizeMode="contain" />
            <View style={styles.flex} />
            <SmallButton label={t.changeLogo} onPress={onChooseLogo} />
            <SmallButton label={t.removeLogo} onPress={onRemoveLogo} danger />
          </View>
        ) : (
          <Pressable onPress={onChooseLogo} style={({ pressed }) => [styles.pickLogo, { opacity: pressed ? 0.6 : 1 }]}>
            <Icon name="photo" size={fontSize.body} color={colors.primary} />
            <Text style={text(fontSize.body, '600', colors.primary)}>{t.chooseLogo}</Text>
          </Pressable>
        )}
      </View>
      <Divider />

      <Field label={t.documentTitle} value={company.sheetTitle} placeholder={DEFAULT_SHEET_TITLE} onChange={(v) => onChange('sheetTitle', v)} />
      <Field label={t.preparedBy} value={company.sheetPreparedBy} placeholder={t.preparedByPlaceholder} onChange={(v) => onChange('sheetPreparedBy', v)} />
      <Field label={t.approvedBy} value={company.sheetApprovedBy} placeholder={t.approvedByPlaceholder} onChange={(v) => onChange('sheetApprovedBy', v)} />
      <Field
        label={t.trailerLabel}
        value={company.sheetTrailerLabel}
        placeholder={DEFAULT_TRAILER_LABEL}
        onChange={(v) => onChange('sheetTrailerLabel', v)}
      />
      <Field label={t.sheetNote} value={company.sheetNote} placeholder={t.sheetNotePlaceholder} onChange={(v) => onChange('sheetNote', v)} />

      <View style={styles.row6}>
        <Icon name="info.circle.fill" size={fontSize.caption} color={colors.primary} />
        <Text style={[text(fontSize.caption, '400', colors.textSecondary), styles.flex]}>{t.sheetHint}</Text>
      </View>
    </Card>
  );
}

function Field({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.gap8}>
      <Text style={text(fontSize.caption, '600', colors.textSecondary)}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        autoCorrect={false}
        style={styles.input}
      />
    </View>
  );
}

function SmallButton({ label, onPress, danger = false }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={({ pressed }) => [styles.smallButton, { opacity: pressed ? 0.6 : 1 }]}>
      <Text style={text(fontSize.subheadline, '600', danger ? colors.red : colors.primary)}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap8: { gap: 8 },
  gap16: { gap: 16 },
  row6: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: { ...text(fontSize.body), padding: 16, backgroundColor: colors.fill, borderRadius: 12 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 120, height: 44 },
  pickLogo: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    backgroundColor: 'rgba(14,148,136,0.12)',
    borderRadius: 10,
  },
  smallButton: { paddingVertical: 6, paddingHorizontal: 4 },
});
