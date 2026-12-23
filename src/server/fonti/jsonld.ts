// Nome e foto di un oggetto dal blocco JSON-LD «Product» della sua pagina (campi di schema.org: `name`, `image`).
// Se la pagina non li dice restano quelli che c'erano: qui non si indovina.

import { senzaEntita } from './vinted.ts';

export function nomeEFoto(p: Record<string, unknown>): { titolo: string | null; foto: string | null } {
  const titolo = typeof p.name === 'string' ? senzaEntita(p.name).replace(/\s+/g, ' ').trim().slice(0, 300) : '';
  const prima = Array.isArray(p.image) ? (p.image as unknown[])[0] : p.image;
  const grezza = typeof prima === 'string' ? prima : prima && typeof prima === 'object' ? (prima as { url?: unknown; contentUrl?: unknown }).url ?? (prima as { contentUrl?: unknown }).contentUrl : null;
  const foto = typeof grezza === 'string' && /^https:\/\/[^\s"'<>]{4,900}$/.test(senzaEntita(grezza)) ? senzaEntita(grezza) : null;
  return { titolo: titolo || null, foto };
}
