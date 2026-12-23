// «Diagnostica account»: prove vere, fatte adesso. Il database risponde? Il lavoro gira? Il bot può scrivere nelle tue chat? Le email possono partire?
// Il risultato si può copiare e allegare a una segnalazione: niente chiavi, indirizzi, nomi o parole cercate.

import { NOME_FONTE, NOME_STATO_MERCATO, type Fonte } from '../../condiviso/tipi.ts';
import { postaPronta } from '../avvisi/email.ts';
import { nomeDelBot, telegram } from '../avvisi/telegram.ts';
import { whatsappPronto } from '../avvisi/whatsapp.ts';
import { leggiImpostazione, type Contesto } from '../contesto.ts';
import { oscura, testoErrore } from '../registro.ts';
import type { Utente } from './accesso.ts';
import { marketplace } from './dati.ts';

export type Esito = 'bene' | 'attenzione' | 'male' | 'spento';
/** `testo` e `rimedio` sono frasi in italiano: la pagina le traduce. */
export type Prova = { area: 'servizio' | 'avvisi' | 'marketplace' | 'ricerche'; nome: string; esito: Esito; testo: string; rimedio?: string; dove?: string };
export type Diagnosi = {
  quando: string; versione: string; modo: string; durataMs: number; prove: Prova[];
  scansioni: { fonte: Fonte; quando: string; esito: 'riuscita' | 'fallita'; annunci: number | null; nuovi: number | null; durataMs: number | null; errore: string | null }[];
  errori: { quando: string; dove: string; testo: string }[];
};

const conTempo = async <T>(fai: Promise<T>, ms: number): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  try { return await Promise.race([fai, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('Non ha risposto in tempo')), ms); })]); } finally { clearTimeout(timer); }
};

export async function diagnosi(ctx: Contesto, u: Utente): Promise<Diagnosi> {
  const inizio = performance.now();
  const ora = ctx.ora();
  const prove: Prova[] = [];
  const settimana = new Date(ora.getTime() - 7 * 86_400_000);

  const t0 = performance.now();
  try {
    await conTempo(ctx.db.uno('select 1 as c'), 5000);
    const ms = Math.round(performance.now() - t0);
    prove.push({ area: 'servizio', nome: 'Database', esito: ms > 1000 ? 'attenzione' : 'bene', testo: `Risponde in ${ms} millisecondi.` });
  } catch { prove.push({ area: 'servizio', nome: 'Database', esito: 'male', testo: 'Non risponde.', rimedio: 'Riprova tra qualche minuto; se continua, avvisa chi gestisce Scoutly.' }); }
  const battito = await leggiImpostazione(ctx, 'battito');
  const vivo = battito !== null && ora.getTime() - Date.parse(battito) < 120_000;
  prove.push(vivo ? { area: 'servizio', nome: 'Lavoro in sottofondo', esito: 'bene', testo: 'Attivo: legge i marketplace e manda gli avvisi.' }
    : { area: 'servizio', nome: 'Lavoro in sottofondo', esito: 'male', testo: 'Fermo: nessuna ricerca viene controllata.', rimedio: ctx.cfg.modo === 'casa' ? 'Chiudi e riapri Scoutly.' : 'Di solito riparte da solo in un paio di minuti; se continua, segnala il problema.' });

  // ── Avvisi: ogni canale collegato, provato dove si può farlo senza mandare messaggi.
  const s = await ctx.servizi();
  const canali = await ctx.db.q<{ id: string; tipo: string; indirizzo: string; stato: string; motivo: string | null; ultimo: Date | null; falliti: number }>(`select c.id, c.tipo, c.indirizzo, c.stato, c.motivo,
      (select max(quando) from invii i where i.canale_id = c.id and i.bene) as ultimo, (select count(*)::int from invii i where i.canale_id = c.id and not i.bene and i.quando > $2) as falliti from canali c where c.utente_id = $1 order by c.creato_il`, [u.id, settimana]);
  const NOME: Record<string, string> = { telegram: 'Telegram', gruppo: 'Gruppo Telegram', browser: 'Notifiche del browser', email: 'Email', whatsapp: 'WhatsApp' };
  if (!canali.some((c) => c.stato === 'attivo')) prove.push({ area: 'avvisi', nome: 'Canali', esito: 'male', testo: 'Nessun canale attivo: gli annunci si vedono solo dentro Scoutly.', rimedio: 'Collega Telegram o accendi le notifiche del browser.', dove: '/impostazioni#avvisi' });
  let bot: string | null = null;
  if (canali.some((c) => c.tipo === 'telegram' || c.tipo === 'gruppo')) {
    try { bot = await conTempo(nomeDelBot(ctx), 8000); } catch (e) { prove.push({ area: 'avvisi', nome: 'Bot di Telegram', esito: 'male', testo: `Non risponde: ${testoErrore(e)}`, rimedio: 'Deve guardarci chi gestisce Scoutly.' }); }
  }
  for (const c of canali) {
    const nome = NOME[c.tipo] ?? c.tipo;
    const conto = c.falliti ? ` Messaggi non partiti in sette giorni: ${c.falliti}.` : '';
    if (c.stato === 'da_confermare') { prove.push({ area: 'avvisi', nome, esito: 'attenzione', testo: 'Aspetta la conferma: finché non scrivi il codice non arriva niente.', dove: '/impostazioni#avvisi' }); continue; }
    if (c.stato !== 'attivo') { prove.push({ area: 'avvisi', nome, esito: 'male', testo: c.motivo ?? 'Non funziona più.', rimedio: 'Ricollegalo dalle Impostazioni.', dove: '/impostazioni#avvisi' }); continue; }
    if (c.tipo === 'telegram' || c.tipo === 'gruppo') {
      if (!s.telegram || !bot) { if (!s.telegram) prove.push({ area: 'avvisi', nome, esito: 'male', testo: 'Il bot di Telegram non è configurato.', rimedio: 'Deve guardarci chi gestisce Scoutly.' }); continue; }
      // «Sta scrivendo…»: dimostra che il bot può scrivere in quella chat, senza mandare niente.
      try { await telegram(ctx, 'sendChatAction', { chat_id: c.indirizzo, action: 'typing' }, { attesaMs: 8000 }); prove.push({ area: 'avvisi', nome, esito: c.falliti > 5 ? 'attenzione' : 'bene', testo: `Il bot può scriverti.${conto}` }); } catch (e) { prove.push({ area: 'avvisi', nome, esito: 'male', testo: `Il bot non può scriverti: ${testoErrore(e)}`, rimedio: 'Apri la chat con il bot e premi Avvia, oppure ricollega Telegram.', dove: '/impostazioni#avvisi' }); }
    } else if (c.tipo === 'email') prove.push(await postaPronta(ctx) ? { area: 'avvisi', nome, esito: c.falliti > 5 ? 'attenzione' : 'bene', testo: `Le email possono partire.${conto}` } : { area: 'avvisi', nome, esito: 'male', testo: 'Su questo Scoutly le email non partono ancora.', rimedio: 'Usa Telegram o le notifiche del browser finché chi gestisce non collega un servizio di invio.', dove: '/impostazioni#avvisi' });
    else if (c.tipo === 'whatsapp') prove.push(await whatsappPronto(ctx) ? { area: 'avvisi', nome, esito: c.falliti > 5 ? 'attenzione' : 'bene', testo: `Collegato.${conto}` } : { area: 'avvisi', nome, esito: 'spento', testo: 'WhatsApp è spento su questo Scoutly.' });
    else prove.push({ area: 'avvisi', nome, esito: c.falliti > 5 ? 'attenzione' : 'bene', testo: `Collegate.${conto} Per una prova vera usa «Prova» nelle Impostazioni.` });
  }

  // ── Marketplace
  for (const m of await marketplace(ctx, u)) {
    const esito: Esito = m.statoMercato === 'attivo' || m.statoMercato === 'in_esecuzione' ? 'bene' : m.statoMercato === 'solo_link' || m.statoMercato === 'in_pausa' || m.statoMercato === 'spento' || (m.statoMercato === 'non_configurato') ? 'spento' : m.statoMercato === 'autenticazione' ? 'male' : 'attenzione';
    prove.push({ area: 'marketplace', nome: m.nome, esito, testo: m.motivo ? oscura(m.motivo) : `${NOME_STATO_MERCATO[m.statoMercato]}.`, ...(esito === 'male' || esito === 'attenzione' ? { dove: '/impostazioni#marketplace' } : {}) });
  }

  // ── Ricerche
  const r = (await ctx.db.uno<{ tutte: number; attive: number; problemi: number; ferme: number; mute: number }>(`select count(*)::int as tutte, count(*) filter (where stato = 'attiva')::int as attive, count(*) filter (where problema is not null)::int as problemi,
      count(*) filter (where stato = 'attiva' and exists (select 1 from ricerche_piani rp join piani p on p.id = rp.piano_id where rp.ricerca_id = r.id and p.prossimo_il < $2))::int as ferme, count(*) filter (where stato = 'attiva' and not notifiche)::int as mute
    from ricerche_vive r where utente_id = $1`, [u.id, new Date(ora.getTime() - 6 * 3600_000)]))!;
  prove.push(!r.tutte ? { area: 'ricerche', nome: 'Ricerche', esito: 'spento', testo: 'Non hai ancora ricerche.', dove: '/nuova' }
    : !r.attive ? { area: 'ricerche', nome: 'Ricerche', esito: 'attenzione', testo: `Nessuna ricerca attiva su ${r.tutte}: Scoutly non sta cercando niente.`, dove: '/ricerche' }
      : { area: 'ricerche', nome: 'Ricerche', esito: r.problemi || r.ferme ? 'attenzione' : 'bene', testo: `Attive: ${r.attive} su ${r.tutte}. Con un problema: ${r.problemi}. In ritardo di oltre sei ore: ${r.ferme}. Senza avvisi: ${r.mute}.`, dove: '/ricerche' });

  const scansioni = await ctx.db.q<Diagnosi['scansioni'][number]>(`select fonte, quando, esito, annunci, nuovi, "durataMs", errore from (select distinct l.id, l.fonte, l.finita_il as quando, l.stato as esito, l.quanti as annunci, l.nuovi, l.durata_ms as "durataMs", l.errore
    from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche_vive r on r.id = rp.ricerca_id where r.utente_id = $1 and l.stato in ('riuscita', 'fallita') and l.finita_il is not null) q order by quando desc limit 5`, [u.id]);
  const errori = await ctx.db.q<{ quando: Date; dove: string; testo: string }>(`select * from (
      select l.finita_il as quando, l.fonte as dove, coalesce(l.errore, '') as testo from letture l where l.stato = 'fallita' and l.finita_il > $2 and exists (select 1 from ricerche_piani rp join ricerche_vive r on r.id = rp.ricerca_id where rp.piano_id = l.piano_id and r.utente_id = $1)
      union all select i.quando, i.tipo as dove, coalesce(i.errore, '') as testo from invii i where i.utente_id = $1 and not i.bene and i.quando > $2) q order by quando desc limit 10`, [u.id, settimana]);
  return {
    quando: ora.toISOString(), versione: ctx.versione, modo: ctx.cfg.modo, durataMs: Math.round(performance.now() - inizio), prove, scansioni: scansioni.map((x) => ({ ...x, errore: x.errore ? oscura(x.errore) : null })),
    errori: errori.map((e) => ({ quando: e.quando.toISOString(), dove: NOME_FONTE[e.dove as Fonte] ?? NOME[e.dove] ?? e.dove, testo: oscura(e.testo) })),
  };
}
