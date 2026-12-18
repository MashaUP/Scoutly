// Quanto restano i dati (informativa privacy, SECURITY.md). Gira ogni ora.

import type { Contesto } from '../contesto.ts';

/**
 * eBay: la licenza non permette di mostrare dati più vecchi di 6 ore. Chi non è stato aggiornato (dalla ricerca o, per i preferiti,
 * dalla pagina dell'annuncio) perde titolo, prezzo, foto e descrizione; resta il link per aprirlo su eBay. Gira ogni 10 minuti.
 */
export async function pulisciEbay(ctx: Contesto): Promise<number> {
  // Le 6 ore le chiede la licenza dell'interfaccia ufficiale: senza chiavi Scoutly legge le pagine del sito e la licenza non c'è.
  if (!(await ctx.servizi()).ebay) return 0;
  const r = await ctx.db.q(`update annunci set titolo = '', marca = null, taglia = null, condizione = null, prezzo = null, prezzo_totale = null, prezzo_prima = null, foto = null,
      descrizione = null, luogo = null, svuotato = true where fonte = 'ebay' and not svuotato and ricontrollato_il < $1 returning id`, [new Date(ctx.ora().getTime() - 6 * 3600_000)]);
  return r.length;
}

export async function pulisci(ctx: Contesto): Promise<void> {
  const fa = (giorni: number): Date => new Date(ctx.ora().getTime() - giorni * 86_400_000);
  const q = (sql: string, ...v: unknown[]): Promise<unknown> => ctx.db.q(sql, v);
  // Le pagine lette per un'anteprima servono solo finché la ricerca si attiva.
  await q('update letture set risultati = null where risultati is not null and finita_il < $1', new Date(ctx.ora().getTime() - 30 * 60_000));
  await q('delete from letture where creata_il < $1', fa(30));
  // Un annuncio che Vinted non mostra più da 30 giorni perde il contenuto. Resta il numero, così non torna come «nuovo».
  await q(`update annunci a set titolo = '', url = '', marca = null, taglia = null, condizione = null, prezzo = null, prezzo_totale = null, prezzo_prima = null, foto = null, descrizione = null, luogo = null, svuotato = true
    where not svuotato and ricontrollato_il < $1 and not exists (select 1 from riscontri r where r.annuncio_id = a.id and (r.salvato_il is not null or r.acquistato_il is not null))`, fa(30));
  await pulisciEbay(ctx);
  // Le descrizioni che nessuno è riuscito a leggere in un giorno non si aspettano più.
  await q('delete from attese_descrizione where chiesta_il < $1', fa(1));
  await q('delete from riepiloghi where giorno < ($1::timestamptz)::date', fa(60));
  await q('delete from ricerche_modifiche where quando < $1', fa(730));
  await q(`delete from riscontri r using annunci a where a.id = r.annuncio_id and r.esito = 'scartato' and r.salvato_il is null and r.non_centra_il is null and a.ricontrollato_il < $1`, fa(7));
  await q('delete from annunci where svuotato and ricontrollato_il < $1', fa(365));
  await q(`delete from annunci a where ricontrollato_il < $1 and not exists (select 1 from riscontri r where r.annuncio_id = a.id)`, fa(7));
  await q('delete from sessioni where scade_il < $1', ctx.ora());
  await q('delete from codici where scade_il < $1', ctx.ora());
  await q('delete from bozze where creata_il < $1', fa(1));
  await q('delete from posta where ricevuta_il < $1', fa(7));
  await q('delete from errori where quando < $1', fa(30));
  await q(`delete from canali where stato = 'da_confermare' and creato_il < $1`, fa(7));
  await q('delete from uso_fonti where giorno < ($1::timestamptz)::date', fa(400));
  await q(`delete from piani p where creato_il < $1 and not exists (select 1 from ricerche_piani rp where rp.piano_id = p.id)`, fa(1));
  // Le ricerche con una scadenza si mettono in pausa da sole.
  await q(`update ricerche set stato = 'pausa', problema = 'Scaduta: riattivala se ti serve ancora' where stato = 'attiva' and scade_il < $1`, ctx.ora());
}
