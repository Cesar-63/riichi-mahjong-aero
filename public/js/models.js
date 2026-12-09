// Which model each character wears: the table's (models/personajes/), or the
// new one made with Meshy (models/personajes/v2/, a pilot: #127) for those
// that have one, when the player switches them on (Configuración, or the
// lab). Read where the models are loaded: the table and the town.
import { NEW_MODELS } from './shared/characters.js';

const KEY = 'mj.newModels';
const DIR = 'models/personajes/';

export function newModelsOn() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}
export function setNewModels(on) {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* storage unavailable */ }
}
export const hasNewModel = (id) => NEW_MODELS.includes(id);
// fresh: the new one if there is one (by default, as the player chose)
export const modelUrl = (id, fresh = newModelsOn()) => (fresh && hasNewModel(id) ? `${DIR}v2/${id}.glb` : `${DIR}${id}.glb`);
