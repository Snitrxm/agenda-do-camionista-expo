/**
 * Escolher o logótipo da empresa na galeria: reduzido para no máximo
 * 400 px de largura (ou 200 px de altura) e guardado como PNG em data URL,
 * para ir no PATCH /settings e entrar no PDF da folha de serviço.
 */

import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

const MAX_W = 400;
const MAX_H = 200;

/** Abre a galeria; devolve o logótipo ("data:image/png;base64,…") ou `null` se cancelar. */
export async function pickCompanyLogo(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (result.canceled || result.assets.length === 0) return null;
  const { uri, width, height } = result.assets[0];

  const context = ImageManipulator.manipulate(uri);
  const scale = Math.min(1, MAX_W / (width || MAX_W), MAX_H / (height || MAX_H));
  if (scale < 1) context.resize({ width: Math.round(width * scale), height: Math.round(height * scale) });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.PNG, base64: true });
  return saved.base64 ? `data:image/png;base64,${saved.base64}` : null;
}
