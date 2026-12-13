/**
 * Ajustes guardados na conta (carrega ao abrir, grava em "Guardar"):
 * matrículas por omissão, validade dos documentos (e avisos por email) e os
 * dados da empresa para a folha de serviço.
 */

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { getErrorMessage } from '../../api/client';
import { fetchSettings, updateSettings } from '../../api/settings';
import { DOCUMENT_KINDS, DocumentExpiries, DocumentKind, EMPTY_DOCUMENT_EXPIRIES, expiryField } from '../../domain/documentExpiry';
import { currentLanguage, strings } from '../../i18n';
import { getCurrentUser } from '../../stores/authStore';
import { documentExpiriesFrom, useDocumentsStore } from '../../stores/documentsStore';
import { CompanySheetFields } from '../worksheet/companySheet';
import { pickCompanyLogo } from './companyLogo';

const showError = (message: string) => Alert.alert(strings().settings.errorTitle, message, [{ text: strings().common.ok }]);

/** Campos da folha de serviço como texto (vazio = não configurado). */
export type CompanyForm = { [K in keyof CompanySheetFields]-?: string };

const EMPTY_COMPANY: CompanyForm = {
  companyName: '',
  companyLogo: '',
  sheetTitle: '',
  sheetPreparedBy: '',
  sheetApprovedBy: '',
  sheetTrailerLabel: '',
  sheetNote: '',
};

export function useSettingsForm() {
  const [isLoading, setLoading] = useState(true);
  const [isSaving, setSaving] = useState(false);
  const [form, setForm] = useState({ id: '', defaultTruckPlate: '', defaultTrailerPlate: '' });
  const [company, setCompany] = useState<CompanyForm>(EMPTY_COMPANY);
  // Só envia os dados da empresa se mudaram (o logótipo pode ser grande).
  const [companyChanged, setCompanyChanged] = useState(false);
  const [documents, setDocuments] = useState<DocumentExpiries>(EMPTY_DOCUMENT_EXPIRIES);
  const [expiryEmailAlerts, setExpiryEmailAlerts] = useState(true);

  useEffect(() => {
    const userId = getCurrentUser()?.id;
    if (!userId) return;
    fetchSettings(userId)
      .then((r) => {
        setLoading(false);
        setForm({ id: r.id, defaultTruckPlate: r.defaultTruckPlate ?? '', defaultTrailerPlate: r.defaultTrailerPlate ?? '' });
        setDocuments(documentExpiriesFrom(r));
        setExpiryEmailAlerts(r.expiryEmailAlerts ?? true);
        setCompany(
          Object.fromEntries(Object.keys(EMPTY_COMPANY).map((k) => [k, (r[k as keyof CompanyForm] as string | null | undefined) ?? ''])) as CompanyForm
        );
      })
      .catch((e) => {
        setLoading(false);
        showError(getErrorMessage(e));
      });
  }, []);

  const setCompanyField = (key: keyof CompanyForm, value: string) => {
    setCompany((c) => ({ ...c, [key]: value }));
    setCompanyChanged(true);
  };

  /** Galeria → logótipo reduzido (PNG). */
  const chooseLogo = async () => {
    try {
      const logo = await pickCompanyLogo();
      if (logo) setCompanyField('companyLogo', logo);
    } catch (e) {
      showError(getErrorMessage(e));
    }
  };

  /** Grava e fecha os Ajustes. */
  const save = async () => {
    setSaving(true);
    try {
      await updateSettings(form.id, {
        defaultTruckPlate: form.defaultTruckPlate,
        defaultTrailerPlate: form.defaultTrailerPlate,
        ...Object.fromEntries(DOCUMENT_KINDS.map((k) => [expiryField(k), documents[k]])),
        expiryEmailAlerts,
        language: currentLanguage(),
      });
      useDocumentsStore.getState().setExpiries(documents);
      if (companyChanged) {
        const body = Object.fromEntries(Object.entries(company).map(([k, v]) => [k, k === 'companyLogo' ? v : v.trim()]));
        await updateSettings(form.id, body);
      }
      setSaving(false);
      router.back();
    } catch (e) {
      setSaving(false);
      showError(getErrorMessage(e));
    }
  };

  return {
    isLoading,
    isSaving,
    form,
    company,
    setTruckPlate: (defaultTruckPlate: string) => setForm((f) => ({ ...f, defaultTruckPlate })),
    setTrailerPlate: (defaultTrailerPlate: string) => setForm((f) => ({ ...f, defaultTrailerPlate })),
    setCompanyField,
    documents,
    setDocument: (kind: DocumentKind, expiresOn: string | null) => setDocuments((d) => ({ ...d, [kind]: expiresOn })),
    expiryEmailAlerts,
    setExpiryEmailAlerts,
    chooseLogo,
    removeLogo: () => setCompanyField('companyLogo', ''),
    save,
  };
}
