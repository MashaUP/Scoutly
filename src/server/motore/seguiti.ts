// La watchlist: gli annunci salvati e quelli seguiti da un link. Non dipende dalle ricerche: se una ricerca si elimina, i salvati restano.
// Dentro, sono riscontri come gli altri, appesi a una ricerca nascosta («seguiti») che non legge niente: così elenchi, dettaglio, prezzi e ribassi
// funzionano senza un secondo giro di codice.

import { limitiDi } from '../../condiviso/piani.ts';
import { nomeDaLink } from '../../condiviso/richieste.ts';
import { SITO_FONTE, SPEC_VUOTA, type Fonte } from '../../condiviso/tipi.ts';
import type { Contesto } from '../contesto.ts';
import type { Db } from '../db.ts';
import { ErroreRichiesta } from './errori.ts';

export const TITOLO_SEGUITI = 'Annunci seguiti';

export async function contenitore(ctx: Contesto, t: Db, utenteId: string): Promise<string> {
  const c = await t.uno<{ id: string }>(`select id from ricerche where utente_id = $1 and speciale = 'seguiti'`, [utenteId]);
  if (c) return c.id;
  const nuovo = await t.uno<{ id: string }>(`insert into ricerche (utente_id, titolo, spec, stato, notifiche, speciale, creata_il, modificata_il) values ($1, $2, $3, 'pausa', true, 'seguiti', $4, $4)
    on conflict (utente_id) where speciale = 'seguiti' do update set titolo = excluded.titolo returning id`, [utenteId, TITOLO_SEGUITI, JSON.stringify({ ...SPEC_VUOTA, nome: TITOLO_SEGUITI, fonti: [] }), ctx.ora()]);
  return nuovo!.id;
}

/** Prima di togliere una ricerca: quello che la persona ha salvato, comprato o annotato passa tra i seguiti. */
export async function tieniSalvati(ctx: Contesto, t: Db, utenteId: string, ricercaId: string): Promise<number> {
  const quanti = (await t.uno<{ n: number }>('select count(*)::int as n from riscontri where ricerca_id = $1 and (salvato_il is not null or acquistato_il is not null or nota is not null) and nascosto_il is null', [ricercaId]))!.n;
  if (!quanti) return 0;
  await t.q(`insert into riscontri (utente_id, ricerca_id, annuncio_id, esito, corrispondenza, punti, motivi, etichette, iniziale, ribasso, trovato_il, visto_il, salvato_il, acquistato_il, tag, nota, passo, archiviato_il, prezzo_salvato)
    select utente_id, $2, annuncio_id, 'avviso', case when corrispondenza = 'esclusa' then 'parziale' else corrispondenza end, punti, motivi, etichette, true, ribasso, trovato_il, coalesce(visto_il, $3), salvato_il, acquistato_il, tag, nota, passo, archiviato_il, prezzo_salvato
    from riscontri where ricerca_id = $1 and (salvato_il is not null or acquistato_il is not null or nota is not null) and nascosto_il is null on conflict (ricerca_id, annuncio_id) do nothing`, [ricercaId, await contenitore(ctx, t, utenteId), ctx.ora()]);
  return quanti;
}

/** Marketplace e numero di un annuncio dal suo indirizzo, senza aprirlo. Solo forme viste sui siti veri. */
export function daIndirizzo(testo: string): { fonte: Fonte; id: string; url: string; nome: string | null } | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(testo.trim()) ? testo.trim() : `https://${testo.trim()}`); } catch { return null; }
  const host = u.hostname.toLowerCase();
  const nome = nomeDaLink(u.href)?.nome ?? null;
  const v = SITO_FONTE.vinted.test(host) ? u.pathname.match(/^\/items\/(\d{3,15})(?:-[^/]*)?\/?$/) : null;
  if (v) return { fonte: 'vinted', id: v[1]!, url: `https://${host}${u.pathname}`, nome };
  const e = SITO_FONTE.ebay.test(host) ? u.pathname.match(/^\/itm\/(?:[^/]+\/)?(\d{9,15})\/?$/) : null;
  if (e) return { fonte: 'ebay', id: `v1|${e[1]!}|0`, url: `https://www.ebay.it/itm/${e[1]!}`, nome };
  const s = SITO_FONTE.subito.test(host) ? u.pathname.match(/-(\d{6,15})\.htm$/) : null;
  if (s) return { fonte: 'subito', id: s[1]!, url: `https://www.subito.it${u.pathname}`, nome };
  return null;
}

/** Aggiunge un annuncio alla watchlist dal suo link. La pagina si legge al primo momento libero: titolo, prezzo e foto arrivano da lì. */
export async function seguiDaLink(ctx: Contesto, u: { id: string; piano: string; piano_fino: Date | null }, testo: string): Promise<{ id: string; nuovo: boolean; fonte: Fonte }> {
  const a = daIndirizzo(testo);
  if (!a) throw new ErroreRichiesta('Non riconosco il link: va bene un annuncio di Vinted, eBay o Subito.');
  return segui(ctx, u, a);
}

export async function segui(ctx: Contesto, u: { id: string; piano: string; piano_fino: Date | null }, a: { fonte: Fonte; id: string; url: string; nome: string | null }): Promise<{ id: string; nuovo: boolean; fonte: Fonte }> {
  const ora = ctx.ora();
  const n = (await ctx.db.uno<{ n: number }>('select count(distinct annuncio_id)::int as n from riscontri_vivi where utente_id = $1 and salvato_il is not null', [u.id]))!.n;
  const tetto = limitiDi(u, ora).seguiti;
  if (n >= tetto) throw new ErroreRichiesta(`Segui già ${tetto} annunci: togline qualcuno prima di aggiungerne altri.`);
  return ctx.db.tx(async (t) => {
    // Mai visto prima: si parte dal nome scritto nel link. «Ricontrollato» vecchio di due giorni: è il primo da leggere tra i salvati.
    const riga = (await t.uno<{ id: string; prezzo: number | null }>(`insert into annunci (fonte, id_esterno, url, titolo, visto_il, ricontrollato_il) values ($1, $2, $3, $4, $5, $6)
      on conflict (fonte, id_esterno) do update set url = case when annunci.svuotato then excluded.url else annunci.url end, titolo = case when annunci.svuotato then excluded.titolo else annunci.titolo end, svuotato = false returning id, prezzo`,
    [a.fonte, a.id, a.url, a.nome ?? 'Annuncio da leggere', ora, new Date(ora.getTime() - 2 * 86_400_000)]))!;
    const gia = await t.uno<{ id: string; salvato_il: Date | null }>('select id, salvato_il from riscontri_vivi where utente_id = $1 and annuncio_id = $2 order by (salvato_il is not null) desc, trovato_il limit 1', [u.id, riga.id]);
    if (gia) {
      await t.q('update riscontri set salvato_il = coalesce(salvato_il, $2), prezzo_salvato = coalesce(prezzo_salvato, $3), ignorato_il = null, non_centra_il = null, archiviato_il = null where id = $1', [gia.id, ora, riga.prezzo]);
      return { id: gia.id, nuovo: gia.salvato_il === null, fonte: a.fonte };
    }
    const r = (await t.uno<{ id: string }>(`insert into riscontri (utente_id, ricerca_id, annuncio_id, esito, corrispondenza, punti, motivi, iniziale, trovato_il, visto_il, salvato_il, prezzo_salvato)
      values ($1, $2, $3, 'avviso', 'precisa', 100, $4, true, $5, $5, $5, $6) returning id`, [u.id, await contenitore(ctx, t, u.id), riga.id, JSON.stringify([{ tipo: 'ok', testo: 'Lo segui tu' }]), ora, riga.prezzo]))!;
    return { id: r.id, nuovo: true, fonte: a.fonte };
  });
}
