// Dalla pagina letta agli avvisi: salva gli annunci, li confronta con ogni ricerca iscritta, mette in coda chi avvisare.
// Tutto nella stessa transazione: un annuncio giusto ha sempre il suo avviso in coda, e se il processo si ferma a metà non resta niente.

import { giudica } from '../../condiviso/confronto.ts';
import { fineSilenzio, inSilenzio } from '../../condiviso/orari.ts';
import type { AnnuncioLetto, Fonte, Giudizio, Spec, TipoCanale } from '../../condiviso/tipi.ts';
import type { Contesto } from '../contesto.ts';
import type { Db } from '../db.ts';
import type { FiltroLetto } from '../fonti/vinted.ts';

export type PaginaSalvata = { annunci: AnnuncioLetto[]; totale: number | null; filtri: FiltroLetto[]; note: string[] };
export type Riepilogo = { nuovi: number; avvisi: number };

type Iscritta = {
  ricerca_id: string; utente_id: string; spec: Spec; avviata_il: Date | null; fuso: string;
  silenzio_da: number | null; silenzio_a: number | null;
};
type RigaAnnuncio = { id: string; id_esterno: string; prezzo: number | null; nuovo: boolean; prima: number | null };

/** Inserisce o aggiorna gli annunci e dice quali sono nuovi e quale prezzo avevano. */
export async function salvaAnnunci(t: Db, fonte: Fonte, annunci: AnnuncioLetto[], ora: Date): Promise<Map<string, RigaAnnuncio>> {
  if (!annunci.length) return new Map();
  const unici = [...new Map(annunci.map((a) => [a.id, a])).values()];
  const vecchi = new Map((await t.q<{ id_esterno: string; prezzo: number | null }>('select id_esterno, prezzo from annunci where fonte = $1 and id_esterno = any($2::text[])', [fonte, unici.map((a) => a.id)])).map((r) => [r.id_esterno, r.prezzo]));
  const righe = await t.q<{ id: string; id_esterno: string; prezzo: number | null }>(`insert into annunci (fonte, id_esterno, url, titolo, marca, taglia, condizione, prezzo, prezzo_totale, valuta, foto, visto_il, ricontrollato_il)
    select $1, x.id, x.url, x.titolo, x.marca, x.taglia, x.condizione, x.prezzo, x."prezzoTotale", x.valuta, x.foto, $3, $3
    from jsonb_to_recordset($2::jsonb) as x(id text, url text, titolo text, marca text, taglia text, condizione text, prezzo int, "prezzoTotale" int, valuta text, foto text)
    on conflict (fonte, id_esterno) do update set url = excluded.url, titolo = excluded.titolo, marca = excluded.marca, taglia = excluded.taglia, condizione = excluded.condizione,
      prezzo_prima = case when annunci.prezzo is distinct from excluded.prezzo and annunci.prezzo is not null then annunci.prezzo else annunci.prezzo_prima end,
      prezzo = excluded.prezzo, prezzo_totale = excluded.prezzo_totale, foto = excluded.foto, ricontrollato_il = excluded.ricontrollato_il, svuotato = false
    returning id, id_esterno, prezzo`, [fonte, JSON.stringify(unici), ora]);
  return new Map(righe.map((r) => [r.id_esterno, { ...r, nuovo: !vecchi.has(r.id_esterno), prima: vecchi.get(r.id_esterno) ?? null }]));
}

const spec = (s: unknown): Spec => s as Spec;

/**
 * Confronta una pagina con le ricerche iscritte al piano.
 * `soloRicerca` e `iniziale` servono quando si attiva una ricerca dall'anteprima: si registra tutto, non si avvisa nessuno.
 */
export async function registraPagina(ctx: Contesto, t: Db, pianoId: string, pagina: PaginaSalvata, opzioni: { soloRicerca?: string; iniziale?: boolean } = {}): Promise<Riepilogo> {
  const ora = ctx.ora();
  const piano = (await t.uno<{ fonte: Fonte }>('select fonte from piani where id = $1', [pianoId]))!;
  const iscritte = await t.q<Iscritta>(`select rp.ricerca_id, r.utente_id, r.spec, rp.avviata_il, u.fuso, u.silenzio_da, u.silenzio_a
    from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id join utenti u on u.id = r.utente_id
    where rp.piano_id = $1 and ($2::uuid is null or r.id = $2) and (r.stato = 'attiva' or $2 is not null) and not ($3 = any(u.fonti_spente)) for update of rp`, [pianoId, opzioni.soloRicerca ?? null, piano.fonte]);

  const giudizi = iscritte.map((i) => ({ i, g: pagina.annunci.map((a) => ({ a, g: giudica(spec(i.spec), a) })).filter((x) => x.g.corrispondenza !== 'estranea') }));
  const utili = new Map(giudizi.flatMap(({ g }) => g.map((x) => [x.a.id, x.a] as const)));
  const righe = await salvaAnnunci(t, piano.fonte, [...utili.values()], ora);
  const somma: Riepilogo = { nuovi: 0, avvisi: 0 };
  for (const { i, g } of giudizi) {
    const iniziale = opzioni.iniziale === true || !i.avviata_il;
    const r = await registraGiudizi(ctx, t, i, g.map((x) => ({ riga: righe.get(x.a.id)!, g: x.g })), iniziale);
    somma.nuovi += r.nuovi;
    somma.avvisi += r.avvisi;
    if (iniziale) await t.q('update ricerche_piani set avviata_il = $3 where ricerca_id = $1 and piano_id = $2', [i.ricerca_id, pianoId, ora]);
  }
  return somma;
}

/** Scrive gli esiti di una ricerca e mette in coda gli avvisi per quelli nuovi. */
export async function registraGiudizi(ctx: Contesto, t: Db, i: Omit<Iscritta, 'avviata_il' | 'spec'>, trovati: { riga: RigaAnnuncio; g: Giudizio }[], iniziale: boolean): Promise<Riepilogo> {
  const ora = ctx.ora();
  if (!trovati.length) return { nuovi: 0, avvisi: 0 };
  const gia = new Map((await t.q<{ annuncio_id: string; esito: string; non_centra_il: Date | null }>('select annuncio_id, esito, non_centra_il from riscontri where ricerca_id = $1 and annuncio_id = any($2::uuid[])', [i.ricerca_id, trovati.map((x) => x.riga.id)])).map((r) => [r.annuncio_id, r]));
  let nuovi = 0;
  const avvisare: { annuncio: string; tipo: 'nuovo' | 'ribasso' }[] = [];
  for (const { riga, g } of trovati) {
    const prima = gia.get(riga.id);
    const campi = [g.esito, g.corrispondenza, g.punti, JSON.stringify(g.motivi), g.etichette];
    if (!prima) {
      await t.q(`insert into riscontri (utente_id, ricerca_id, annuncio_id, esito, corrispondenza, punti, motivi, etichette, iniziale, trovato_il, visto_il)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) on conflict (ricerca_id, annuncio_id) do nothing`, [i.utente_id, i.ricerca_id, riga.id, ...campi, iniziale, ora, iniziale ? ora : null]);
      if (!iniziale && g.esito !== 'scartato') nuovi++;
      if (!iniziale && g.esito === 'avviso') avvisare.push({ annuncio: riga.id, tipo: 'nuovo' });
    } else if (riga.prima !== null && riga.prezzo !== null && riga.prima !== riga.prezzo) {
      // Il prezzo è cambiato: un annuncio prima troppo caro può essere diventato giusto.
      const ribasso = riga.prezzo < riga.prima && g.esito === 'avviso' && prima.esito !== 'avviso' && !prima.non_centra_il && !iniziale;
      await t.q(`update riscontri set esito = $3, corrispondenza = $4, punti = $5, motivi = $6, etichette = $7,
        ribasso = case when $8 then true else ribasso end, trovato_il = case when $8 then $9 else trovato_il end, visto_il = case when $8 then null else visto_il end, iniziale = case when $8 then false else iniziale end
        where ricerca_id = $1 and annuncio_id = $2`, [i.ricerca_id, riga.id, ...campi, ribasso, ora]);
      if (ribasso) { nuovi++; avvisare.push({ annuncio: riga.id, tipo: 'ribasso' }); }
    }
  }
  return { nuovi, avvisi: avvisare.length ? await accodaAvvisi(ctx, t, i, avvisare) : 0 };
}

/** Un avviso per annuncio e canale. Se lo stesso annuncio va bene per due ricerche della stessa persona, l'avviso è uno e le elenca. */
async function accodaAvvisi(ctx: Contesto, t: Db, i: Omit<Iscritta, 'avviata_il' | 'spec'>, annunci: { annuncio: string; tipo: 'nuovo' | 'ribasso' }[]): Promise<number> {
  const ora = ctx.ora();
  const scelti = await t.q<{ id: string; tipo: TipoCanale }>(`select c.id, c.tipo from canali c where c.utente_id = $1 and c.stato = 'attivo'
    and (c.id in (select canale_id from ricerche_canali where ricerca_id = $2) or (c.di_serie and not exists (select 1 from ricerche_canali where ricerca_id = $2)))`, [i.utente_id, i.ricerca_id]);
  const zitti = inSilenzio(i.silenzio_da, i.silenzio_a, i.fuso, ora);
  for (const c of scelti) {
    // L'email non suona: le ore di silenzio valgono per telefono e browser.
    const quando = zitti && c.tipo !== 'email' ? fineSilenzio(i.silenzio_a!, i.fuso, ora) : ora;
    for (const a of annunci) {
      await t.q(`insert into avvisi (utente_id, canale_id, annuncio_id, ricerche, tipo, prossimo_il, creato_il) values ($1, $2, $3, array[$4]::uuid[], $5, $6, $7)
        on conflict (canale_id, annuncio_id, tipo) do update set ricerche = (select array_agg(distinct x) from unnest(avvisi.ricerche || excluded.ricerche) x) where avvisi.stato = 'in_attesa'`,
      [i.utente_id, c.id, a.annuncio, i.ricerca_id, a.tipo, quando, ora]);
    }
  }
  return annunci.length;
}

/** Giudica da capo gli annunci già trovati, dopo un cambio di regole. Non avvisa mai. */
export async function rigiudica(t: Db, ricercaId: string, s: Spec): Promise<number> {
  const righe = await t.q<{ id: string; titolo: string; prezzo: number | null; prezzo_totale: number | null; condizione: string | null; valuta: string; salvato_il: Date | null; non_centra_il: Date | null; svuotato: boolean; esito: string }>(`select r.id, r.salvato_il, r.non_centra_il, r.esito, a.titolo, a.prezzo, a.prezzo_totale, a.condizione, a.valuta, a.svuotato
    from riscontri r join annunci a on a.id = r.annuncio_id where r.ricerca_id = $1`, [ricercaId]);
  let cambiati = 0;
  for (const r of righe) {
    if (r.svuotato) continue;
    const g = giudica(s, { titolo: r.titolo, prezzo: r.prezzo, prezzoTotale: r.prezzo_totale, condizione: r.condizione, valuta: r.valuta });
    if (g.esito !== r.esito) cambiati++;
    if (g.corrispondenza === 'estranea') {
      if (r.salvato_il) await t.q(`update riscontri set esito = 'scartato', corrispondenza = 'esclusa', punti = 0, motivi = $2, etichette = '{}' where id = $1`, [r.id, JSON.stringify(g.motivi)]);
      else await t.q('delete from riscontri where id = $1', [r.id]);
    } else await t.q('update riscontri set esito = $2, corrispondenza = $3, punti = $4, motivi = $5, etichette = $6 where id = $1', [r.id, g.esito, g.corrispondenza, g.punti, JSON.stringify(g.motivi), g.etichette]);
  }
  return cambiati;
}
