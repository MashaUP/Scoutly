// I messaggi che partono dal server (Telegram, email, notifiche del browser, WhatsApp) nella lingua di chi li riceve.
// Gli errori dell'API restano in italiano: li traduce la pagina, che sa in che lingua si sta guardando.

import { dizionario, traduttore, type Lingua, type Traduttore } from '../condiviso/lingua.ts';
import { TUTTE } from '../condiviso/lingue/indice.ts';

const pronti = new Map<Lingua, Traduttore>();
export function parla(l: Lingua | string | null | undefined): Traduttore {
  const lingua = (l === 'en' || l === 'fr' || l === 'de' ? l : 'it') as Lingua;
  let t = pronti.get(lingua);
  if (!t) pronti.set(lingua, t = traduttore(lingua, dizionario(TUTTE, lingua)));
  return t;
}
