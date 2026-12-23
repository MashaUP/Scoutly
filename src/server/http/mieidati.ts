// Tutto quello che Scoutly sa di una persona, in un file che si può rileggere (importa.ts). Mai chiavi, sessioni o identificativi delle chat.

import type { Contesto } from '../contesto.ts';
import type { Utente } from './accesso.ts';

export async function righeEsporta(ctx: Contesto, u: Utente): Promise<object> {
  const q = (sql: string): Promise<object[]> => ctx.db.q(sql, [u.id]);
  return {
    formato: 'scoutly-dati', schema: 3, versione: ctx.versione, quando: ctx.ora().toISOString(),
    utente: (await q(`select email, nome, fuso, lingua, tema, orari, intervallo, silenzio_da, silenzio_a, riepilogo_ora, avvisa_ribassi, avvisi_giro, avvisi_ora, cadenza, solo_occasioni, fonti_spente, ruolo, creato_il, ultimo_accesso from utenti where id = $1`))[0],
    gruppi: await q('select nome, ordine from gruppi where utente_id = $1 order by ordine, nome'),
    ricerche: await q(`select r.titolo, r.spec, r.stato, r.orari, r.intervallo, r.notifiche, r.ordine, r.priorita, r.preferita, r.avvisa_se, g.nome as gruppo, r.creata_il, r.modificata_il, r.scade_il, r.archiviata_il, r.cestinata_il
      from ricerche r left join gruppi g on g.id = r.gruppo_id where r.utente_id = $1 and r.speciale is null order by r.ordine, r.creata_il`),
    canali: await q(`select tipo, case when tipo in ('email', 'whatsapp') then indirizzo else etichetta end as nome, stato, di_serie, creato_il, confermato_il from canali where utente_id = $1 order by creato_il`),
    // Di eBay solo il link e quello che ha scritto la persona: i dati dell'annuncio la sua licenza non li fa esportare.
    watchlist: await q(`select distinct on (a.id) a.fonte, a.url, case when a.fonte <> 'ebay' then a.titolo end as titolo, case when a.fonte <> 'ebay' then a.prezzo end as prezzo, case when a.fonte <> 'ebay' then r.prezzo_salvato end as prezzo_salvato, a.valuta,
        r.nota, r.tag, r.passo, r.salvato_il, r.acquistato_il, r.archiviato_il from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and r.salvato_il is not null and a.url <> '' order by a.id, r.salvato_il`),
    trovati: await q(`select a.fonte, a.titolo, a.url, a.prezzo, a.valuta, r.esito, r.punti, r.motivi, r.trovato_il, r.visto_il, r.salvato_il, r.non_centra_il, r.ignorato_il, r.acquistato_il, r.archiviato_il, r.passo, r.nota, r.tag
      from riscontri r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and not a.svuotato and a.fonte <> 'ebay' order by r.trovato_il`),
    avvisi: await q(`select c.tipo as canale, a.tipo, a.stato, a.creato_il, a.inviato_il from avvisi a join canali c on c.id = a.canale_id where a.utente_id = $1 order by a.creato_il desc limit 5000`),
    notifiche: await q('select tipo, testo, valori, creata_il, letta_il from notifiche where utente_id = $1 order by creata_il desc'),
    segnalazioni: await q(`select s.codice, s.categoria, s.titolo, s.testo, s.stato, s.creata_il, s.diagnostica, s.immagine is not null as con_immagine,
        (select coalesce(jsonb_agg(jsonb_build_object('quando', m.quando, 'da', m.da, 'testo', m.testo, 'stato', m.stato) order by m.quando), '[]') from segnalazioni_messaggi m where m.segnalazione_id = s.id) as messaggi
      from segnalazioni s where s.utente_id = $1 order by s.creata_il`),
    telegram_gruppi: await q('select titolo, tipo, aggiunta_il from telegram_chat where utente_id = $1 order by titolo'),
    dispositivi: await q('select dispositivo, creata_il, usata_il from sessioni where utente_id = $1 order by usata_il desc'),
    condivisioni: await q('select tipo, creata_il, scade_il, revocata_il, usata from condivisioni where utente_id = $1 order by creata_il'),
  };
}
