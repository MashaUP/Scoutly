// Rimettere dentro Scoutly quello che si era esportato: gruppi, ricerche, watchlist, preferenze. Serve per cambiare conto o server, o per
// tornare indietro. Prima si guarda cosa c'è nel file (`prova`), poi si aggiunge: niente di quello che c'è già viene tolto o cambiato.

import { aggiornaSpec } from '../../condiviso/spec.ts';
import { titoloDi } from '../../condiviso/richieste.ts';
import type { Contesto } from '../contesto.ts';
import { ErroreRichiesta } from './errori.ts';
import { controllaIntervallo, controllaOrari, controllaSpec, creaGruppo, salvaRicerca } from './ricerche.ts';
import { annotaAnnuncio, etichetta } from './azioni.ts';
import { seguiDaLink } from './seguiti.ts';

type Persona = { id: string; piano: string; piano_fino: Date | null };
export type EsitoImporta = { ricerche: { nuove: number; gia: number; rifiutate: string[] }; watchlist: { nuovi: number; gia: number; rifiutati: number }; gruppi: number; preferenze: boolean };

const elenco = (v: unknown, massimo: number): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)).slice(0, massimo) : []);
const testo = (v: unknown, n: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');

export async function importa(ctx: Contesto, u: Persona, grezzi: unknown, opzioni: { prova: boolean; preferenze: boolean }): Promise<EsitoImporta> {
  const d = (grezzi && typeof grezzi === 'object' ? grezzi : {}) as Record<string, unknown>;
  if (d.formato !== 'scoutly-dati' || (d.schema !== 2 && d.schema !== 3)) throw new ErroreRichiesta('Questo file non è un\'esportazione dei dati di Scoutly.');
  const esito: EsitoImporta = { ricerche: { nuove: 0, gia: 0, rifiutate: [] }, watchlist: { nuovi: 0, gia: 0, rifiutati: 0 }, gruppi: 0, preferenze: false };

  const gruppi = new Map((await ctx.db.q<{ id: string; nome: string }>('select id, nome from gruppi where utente_id = $1', [u.id])).map((g) => [g.nome.toLowerCase(), g.id]));
  for (const g of elenco(d.gruppi, 50)) {
    const nome = testo(g.nome, 60);
    if (!nome || gruppi.has(nome.toLowerCase())) continue;
    esito.gruppi++;
    gruppi.set(nome.toLowerCase(), opzioni.prova ? '' : await creaGruppo(ctx, u.id, nome));
  }

  // Una ricerca con le stesse regole e lo stesso nome c'è già: non si raddoppia, nemmeno importando due volte lo stesso file.
  const impronta = (titolo: string, spec: unknown): string => `${titolo.toLowerCase()}|${JSON.stringify(aggiornaSpec(spec))}`;
  const mie = new Set((await ctx.db.q<{ titolo: string; spec: unknown }>('select titolo, spec from ricerche_vive where utente_id = $1', [u.id])).map((r) => impronta(r.titolo, r.spec)));
  for (const r of elenco(d.ricerche, 1000)) {
    let nome = testo(r.titolo, 120);
    try {
      const spec = controllaSpec(r.spec);
      nome ||= titoloDi(spec);
      const k = impronta(nome, spec);
      if (mie.has(k)) { esito.ricerche.gia++; continue; }
      mie.add(k);
      if (!opzioni.prova) await salvaRicerca(ctx, u.id, {
        spec, titolo: nome, orari: Array.isArray(r.orari) ? controllaOrari(r.orari) : null, intervallo: typeof r.intervallo === 'number' ? controllaIntervallo(r.intervallo) : null, canali: null,
        scadeIl: typeof r.scade_il === 'string' && Date.parse(r.scade_il) > ctx.ora().getTime() ? new Date(r.scade_il) : null, gruppo: gruppi.get(testo(r.gruppo, 60).toLowerCase()) ?? null,
        notifiche: r.notifiche !== false, stato: r.stato === 'attiva' ? 'attiva' : 'pausa', nota: 'Importata da un file',
      });
      esito.ricerche.nuove++;
    } catch (e) {
      if (!(e instanceof ErroreRichiesta)) throw e;
      if (esito.ricerche.rifiutate.length < 20) esito.ricerche.rifiutate.push(`${nome || 'Senza nome'}: ${e.message}`);
    }
  }

  const seguiti = new Set((await ctx.db.q<{ url: string }>('select a.url from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and r.salvato_il is not null', [u.id])).map((x) => x.url));
  for (const w of elenco(d.watchlist, 5000)) {
    const url = testo(w.url, 1000);
    if (seguiti.has(url)) { esito.watchlist.gia++; continue; }
    try {
      if (!opzioni.prova) {
        const s = await seguiDaLink(ctx, u, url);
        if (typeof w.nota === 'string') await annotaAnnuncio(ctx, u.id, s.id, w.nota);
        if (Array.isArray(w.tag) && w.tag.length) await etichetta(ctx, u.id, s.id, w.tag);
      }
      esito.watchlist.nuovi++;
    } catch (e) {
      if (!(e instanceof ErroreRichiesta)) throw e;
      esito.watchlist.rifiutati++;
    }
  }

  const p = (d.utente && typeof d.utente === 'object' ? d.utente : null) as Record<string, unknown> | null;
  if (opzioni.preferenze && p) {
    esito.preferenze = true;
    if (!opzioni.prova) {
      const ora = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23 ? v : null);
      const orari = Array.isArray(p.orari) ? controllaOrari(p.orari) : null;
      const intervallo = typeof p.intervallo === 'number' ? controllaIntervallo(p.intervallo) : null;
      await ctx.db.q('update utenti set orari = coalesce($2, orari), intervallo = coalesce($3, intervallo), silenzio_da = $4, silenzio_a = $5, riepilogo_ora = $6, avvisa_ribassi = $7 where id = $1',
        [u.id, orari, intervallo, ora(p.silenzio_da), ora(p.silenzio_a), ora(p.riepilogo_ora), p.avvisa_ribassi !== false]);
    }
  }
  return esito;
}
