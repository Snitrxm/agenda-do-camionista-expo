/**
 * Validade dos documentos do motorista (cartas A, B, C, C+E, D, T, CAM, tacógrafo, ADR).
 *
 * Guardada na conta (`/settings`) e copiada para o telemóvel, para o Início
 * avisar mesmo sem rede. Os Ajustes atualizam-na depois de gravar.
 *
 * @module stores/documentsStore
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { fetchSettings } from '../api/settings';
import { DOCUMENT_KINDS, DocumentExpiries, EMPTY_DOCUMENT_EXPIRIES, expiryField, isIsoDate } from '../domain/documentExpiry';
import { SettingsStruct } from '../types/models';
import { getCurrentUser } from './authStore';

/** Uma cópia por conta (o telemóvel pode ser partilhado). */
const storageKey = (userId: string) => `validadeDocumentos:${userId}`;

/** Datas dos documentos a partir das definições da conta (ignora datas inválidas). */
export function documentExpiriesFrom(settings: Partial<SettingsStruct> | null | undefined): DocumentExpiries {
  const out = { ...EMPTY_DOCUMENT_EXPIRIES };
  for (const kind of DOCUMENT_KINDS) {
    const v = settings?.[expiryField(kind)];
    out[kind] = isIsoDate(v) ? v : null;
  }
  return out;
}

interface DocumentsState {
  expiries: DocumentExpiries;
  /** Lê a cópia local e depois atualiza a partir da conta. */
  load: () => Promise<void>;
  setExpiries: (expiries: DocumentExpiries) => void;
}

export const useDocumentsStore = create<DocumentsState>((set, get) => ({
  expiries: EMPTY_DOCUMENT_EXPIRIES,
  load: async () => {
    const userId = getCurrentUser()?.id;
    if (!userId) return;
    let expiries = EMPTY_DOCUMENT_EXPIRIES;
    try {
      const raw = await AsyncStorage.getItem(storageKey(userId));
      if (raw) expiries = { ...EMPTY_DOCUMENT_EXPIRIES, ...JSON.parse(raw) };
    } catch {}
    set({ expiries });
    try {
      get().setExpiries(documentExpiriesFrom(await fetchSettings(userId)));
    } catch {
      // Sem rede: fica a cópia local.
    }
  },
  setExpiries: (expiries) => {
    set({ expiries });
    const userId = getCurrentUser()?.id;
    if (userId) AsyncStorage.setItem(storageKey(userId), JSON.stringify(expiries)).catch(() => {});
  },
}));
