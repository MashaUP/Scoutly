import { conservazioneValida, type Conservazione } from '../../condiviso/conservazione.ts';
import { leggiImpostazione, type Contesto } from '../contesto.ts';

/** Le durate scelte da chi gestisce, o quelle di serie. */
export async function conservazione(ctx: Contesto): Promise<Conservazione> {
  const scritte = await leggiImpostazione(ctx, 'conservazione');
  try { return conservazioneValida(scritte ? JSON.parse(scritte) : null); } catch { return conservazioneValida(null); }
}
