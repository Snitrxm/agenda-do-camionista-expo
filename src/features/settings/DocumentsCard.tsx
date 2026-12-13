/**
 * Ajustes → "DOCUMENTOS": validade das cartas de condução, CAM, cartão de
 * tacógrafo e cartão ADR, e se também quer avisos por email. C, C+E, CAM,
 * tacógrafo e ADR estão sempre à vista; as cartas A, B, D e T só depois de
 * acrescentadas ("Adicionar outra carta"). Guardado na
 * conta com o botão "Guardar" dos Ajustes.
 */

import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { DOCUMENT_KINDS, DocumentExpiries, DocumentKind, ExpiryLevel, expiryStatus, MAIN_DOCUMENT_KINDS } from '../../domain/documentExpiry';
import { useStrings } from '../../hooks/useStrings';
import { DatePicker } from '../../ui/DatePicker';
import { Icon } from '../../ui/Icon';
import { openMenu } from '../../ui/menus';
import { Card, Divider, SectionHeader, Tag } from '../../ui/primitives';
import { colors, fontSize, text } from '../../ui/theme';

interface Props {
  expiries: DocumentExpiries;
  today: string;
  emailAlerts: boolean;
  onChange: (kind: DocumentKind, expiresOn: string | null) => void;
  onEmailAlertsChange: (on: boolean) => void;
}

const LEVEL_COLORS: Record<ExpiryLevel, { color: string; background: string }> = {
  ok: { color: colors.restGreen, background: colors.restGreenBg },
  notice: { color: colors.blue, background: 'rgba(0,122,255,0.12)' },
  soon: { color: colors.warningText, background: colors.warningBg },
  critical: { color: colors.dangerText, background: colors.dangerBg },
  expired: { color: colors.dangerText, background: colors.dangerBg },
};

/** "YYYY-MM-DD" ↔ data local do seletor (meio-dia, para não mudar de dia). */
const toDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function DocumentsCard({ expiries, today, emailAlerts, onChange, onEmailAlertsChange }: Props) {
  const s = useStrings();
  const t = s.settings;
  // Por ordem: as principais e as outras cartas que já têm data.
  const visible = DOCUMENT_KINDS.filter((k) => MAIN_DOCUMENT_KINDS.includes(k) || expiries[k] != null);
  const others = DOCUMENT_KINDS.filter((k) => !visible.includes(k));
  const addOther = () =>
    openMenu(
      others.map((k) => ({ label: s.domain.documents.names[k], value: k })),
      (k) => onChange(k as DocumentKind, today)
    );
  return (
    <Card style={styles.gap16}>
      <SectionHeader icon="person.text.rectangle" title={t.documentsTitle} />
      {visible.map((kind) => {
        const expiresOn = expiries[kind];
        const status = expiryStatus(expiresOn, today);
        return (
          <React.Fragment key={kind}>
            <View style={styles.gap8}>
              <View style={styles.row}>
                <Text style={[text(fontSize.body, '600'), styles.flex]}>{s.domain.documents.names[kind]}</Text>
                {status && <Tag label={t.daysLeft(status.daysLeft)} {...LEVEL_COLORS[status.level]} />}
              </View>
              {expiresOn ? (
                <View style={styles.row}>
                  <Text style={[text(fontSize.subheadline, '400', colors.textSecondary), styles.flex]}>{t.expiresOn}</Text>
                  <DatePicker value={toDate(expiresOn)} onChange={(d) => onChange(kind, toIso(d))} />
                  <Pressable onPress={() => onChange(kind, null)} hitSlop={8} accessibilityLabel={t.removeExpiry}>
                    <Icon name="xmark.circle.fill" size={fontSize.title3} color={colors.gray} />
                  </Pressable>
                </View>
              ) : (
                <Pressable onPress={() => onChange(kind, today)} style={({ pressed }) => [styles.addButton, { opacity: pressed ? 0.6 : 1 }]}>
                  <Icon name="calendar" size={fontSize.body} color={colors.primary} />
                  <Text style={text(fontSize.subheadline, '600', colors.primary)}>{t.addExpiry}</Text>
                </Pressable>
              )}
            </View>
            <Divider />
          </React.Fragment>
        );
      })}
      {others.length > 0 && (
        <>
          <Pressable onPress={addOther} style={({ pressed }) => [styles.addButton, { opacity: pressed ? 0.6 : 1 }]}>
            <Icon name="plus" size={fontSize.body} color={colors.primary} />
            <Text style={text(fontSize.subheadline, '600', colors.primary)}>{t.addOtherLicence}</Text>
          </Pressable>
          <Divider />
        </>
      )}
      <View style={styles.row}>
        <Icon name="envelope.fill" size={fontSize.body} color={colors.textSecondary} />
        <Text style={[text(fontSize.body), styles.flex]}>{t.emailAlerts}</Text>
        <Switch value={emailAlerts} onValueChange={onEmailAlertsChange} trackColor={{ true: colors.primary }} />
      </View>
      <View style={styles.row6}>
        <Icon name="info.circle.fill" size={fontSize.caption} color={colors.primary} />
        <Text style={[text(fontSize.caption, '400', colors.textSecondary), styles.flex]}>{t.documentsHint}</Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap8: { gap: 8 },
  gap16: { gap: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  row6: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  addButton: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    backgroundColor: 'rgba(14,148,136,0.12)',
    borderRadius: 10,
  },
});
