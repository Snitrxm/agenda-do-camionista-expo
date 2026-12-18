/**
 * Histórico de PDFs da folha de serviço exportados (ver
 * `features/worksheet/exportHistory`). Guardado só no telemóvel, um por conta.
 *
 * @module stores/worksheetExportsStore
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { PdfExport, recordExport } from '../features/worksheet/exportHistory';
import { getCurrentUser } from './authStore';

/** Uma cópia por conta (o telemóvel pode ser partilhado). */
const storageKey = (userId: string) => `exportacoesFolha:${userId}`;

interface WorksheetExportsState {
  history: PdfExport[];
  load: () => Promise<void>;
  add: (entry: Omit<PdfExport, 'id' | 'exportedAt'>) => void;
}

export const useWorksheetExportsStore = create<WorksheetExportsState>((set, get) => ({
  history: [],
  load: async () => {
    const userId = getCurrentUser()?.id;
    if (!userId) return;
    try {
      const raw = await AsyncStorage.getItem(storageKey(userId));
      set({ history: raw ? (JSON.parse(raw) as PdfExport[]) : [] });
    } catch {
      set({ history: [] });
    }
  },
  add: (entry) => {
    const now = new Date();
    const history = recordExport(get().history, { ...entry, id: `${now.getTime()}`, exportedAt: now.toISOString() });
    set({ history });
    const userId = getCurrentUser()?.id;
    if (userId) AsyncStorage.setItem(storageKey(userId), JSON.stringify(history)).catch(() => {});
  },
}));
