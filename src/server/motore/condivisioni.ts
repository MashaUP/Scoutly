// Dare una ricerca o un annuncio a un altro utente di Scoutly con un link. Chi lo apre deve entrare con il suo conto: niente è pubblico.
// ricerca: ne fa una copia sua. collabora: le regole restano in comune, risultati e avvisi di ognuno. annuncio: lo mette nella sua watchlist.
// Il link contiene un codice lungo; nel database ne resta solo l'impronta, quindi non si può ricostruire. Si revoca quando si vuole.

import { aggiornaSpec } from '../../condiviso/spec.ts';
import type { Fonte, Spec } from '../../condiviso/tipi.ts';
import { casuale, impronta } from '../cifra.ts';
import type { Contesto } from '../contesto.ts';
import { ErroreRichiesta } from './errori.ts';
import { notificaPersona } from './notifiche.ts';
import { salvaRicerca } from './ricerche.ts';
import { segui } from './seguiti.ts';

export type TipoCondivisione = 'ricerca' | 'collabora' | 'annuncio';
const GIORNI = 30;
const ATTIVE_MAX = 50;
type Persona = { id: string; piano: string; piano_fino: Date | null };

export async function condividi(ctx: Contesto, utenteId: string, d: { tipo: TipoCondivisione; id: string; ruolo: 'editore' | 'lettore'; nota: string | null }): Promise<{ link: string; scadeIl: string }> {
  const ora = ctx.ora();
  const n = (await ctx.db.uno<{ n: number }>('select count(*)::int as n from condivisioni where utente_id = $1 and revocata_il is null and scade_il > $2', [utenteId, ora]))!.n;
  if (n >= ATTIVE_MAX) throw new ErroreRichiesta(`Hai già ${ATTIVE_MAX} link attivi: revocane qualcuno.`, 409);
  const codice = casuale(24);
  const scade = new Date(ora.getTime() + GIORNI * 86_400_000);
  await ctx.db.tx(async (t) => {
    let ricerca: string | null = null;
    let annuncio: string | null = null;
    if (d.tipo === 'annuncio') {
      const r = await t.uno<{ annuncio_id: string; svuotato: boolean }>('select r.annuncio_id, a.svuotato from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.id = $1 and r.utente_id = $2', [d.id, utenteId]);
      if (!r || r.svuotato) throw new ErroreRichiesta('Questo annuncio non è più nell\'elenco.', 404);
      annuncio = r.annuncio_id;
    } else {
      const r = await t.uno<{ id: string; collabora_id: string | null; collabora_ruolo: string | null }>('select id, collabora_id, collabora_ruolo from ricerche where id = $1 and utente_id = $2 and cestinata_il is null and speciale is null for update', [d.id, utenteId]);
      if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
      ricerca = r.id;
      if (d.tipo === 'collabora') {
        if (r.collabora_id && r.collabora_ruolo !== 'proprietario') throw new ErroreRichiesta('Può invitare altre persone solo chi ha creato la ricerca in comune.', 403);
        if (!r.collabora_id) await t.q(`update ricerche set collabora_id = gen_random_uuid(), collabora_ruolo = 'proprietario' where id = $1`, [r.id]);
      }
    }
    await t.q('insert into condivisioni (impronta, utente_id, tipo, ricerca_id, annuncio_id, ruolo, nota, creata_il, scade_il) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
      [impronta(codice), utenteId, d.tipo, ricerca, annuncio, d.tipo === 'collabora' ? d.ruolo : null, d.nota?.slice(0, 300) ?? null, ora, scade]);
  });
  return { link: `${ctx.cfg.url}/condiviso/${codice}`, scadeIl: scade.toISOString() };
}

type Riga = { id: string; tipo: TipoCondivisione; utente_id: string; ricerca_id: string | null; annuncio_id: string | null; ruolo: 'editore' | 'lettore' | null; nota: string | null; scade_il: Date; nome: string };
async function valida(ctx: Contesto, codice: string): Promise<Riga> {
  const r = /^[\w-]{20,64}$/.test(codice) ? await ctx.db.uno<Riga>('select c.*, u.nome from condivisioni c join utenti u on u.id = c.utente_id where c.impronta = $1 and c.revocata_il is null and c.scade_il > $2 and u.attivo', [impronta(codice), ctx.ora()]) : null;
  if (!r) throw new ErroreRichiesta('Questo link non è più valido: chiedine uno nuovo a chi te l\'ha mandato.', 410);
  return r;
}

/** Cosa c'è dietro un link, prima di accettare. Di chi condivide si vede solo il nome che ha scelto. */
export async function guardaCondivisione(ctx: Contesto, utenteId: string, codice: string): Promise<object> {
  const c = await valida(ctx, codice);
  const base = { tipo: c.tipo, da: c.nome, nota: c.nota, ruolo: c.ruolo, scadeIl: c.scade_il.toISOString(), mia: c.utente_id === utenteId };
  if (c.tipo === 'annuncio') {
    // eBay: i dati di un annuncio si mostrano solo se sono recenti, come vuole la sua licenza; il link c'è sempre.
    const a = await ctx.db.uno<{ fonte: Fonte; titolo: string; url: string; prezzo: number | null; valuta: string; foto: string | null; svuotato: boolean }>('select fonte, titolo, url, prezzo, valuta, foto, svuotato from annunci where id = $1', [c.annuncio_id]);
    if (!a?.url) throw new ErroreRichiesta('Questo annuncio non c\'è più.', 410);
    return { ...base, annuncio: { fonte: a.fonte, titolo: a.titolo, url: a.url, prezzo: a.prezzo, valuta: a.valuta, foto: a.foto } };
  }
  const r = await ctx.db.uno<{ titolo: string; spec: unknown; collabora_id: string | null }>('select titolo, spec, collabora_id from ricerche_vive where id = $1', [c.ricerca_id]);
  if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 410);
  const gia = c.tipo === 'collabora' && r.collabora_id ? await ctx.db.uno<{ id: string }>('select id from ricerche_vive where utente_id = $1 and collabora_id = $2', [utenteId, r.collabora_id]) : null;
  return { ...base, ricerca: { titolo: r.titolo, spec: aggiornaSpec(r.spec) }, gia: gia?.id ?? null };
}

/** Accetta: la ricerca (o l'annuncio) entra nel conto di chi apre il link. Restituisce dove andare. */
export async function accettaCondivisione(ctx: Contesto, u: Persona, codice: string): Promise<{ dove: string }> {
  const c = await valida(ctx, codice);
  if (c.tipo === 'annuncio') {
    const a = await ctx.db.uno<{ fonte: Fonte; id_esterno: string; url: string; titolo: string }>('select fonte, id_esterno, url, titolo from annunci where id = $1', [c.annuncio_id]);
    if (!a?.url) throw new ErroreRichiesta('Questo annuncio non c\'è più.', 410);
    const s = await segui(ctx, u, { fonte: a.fonte, id: a.id_esterno, url: a.url, nome: a.titolo || null });
    await usata(ctx, c, u.id);
    return { dove: `/alert/${s.id}` };
  }
  const r = await ctx.db.uno<{ titolo: string; spec: unknown; collabora_id: string | null }>('select titolo, spec, collabora_id from ricerche_vive where id = $1', [c.ricerca_id]);
  if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 410);
  if (c.utente_id === u.id) throw new ErroreRichiesta('Questa ricerca è già tua.', 409);
  if (c.tipo === 'collabora') {
    const gia = await ctx.db.uno<{ id: string }>('select id from ricerche_vive where utente_id = $1 and collabora_id = $2', [u.id, r.collabora_id]);
    if (gia) return { dove: `/ricerche/${gia.id}` };
  }
  // I gruppi Telegram e il link di Vinted di un'altra persona valgono anche qui; i canali no: sono di chi ha condiviso.
  const spec: Spec = aggiornaSpec(r.spec);
  const id = await salvaRicerca(ctx, u.id, { spec, titolo: r.titolo, orari: null, intervallo: null, canali: null, scadeIl: null, stato: 'attiva', nota: c.tipo === 'collabora' ? `In comune con ${c.nome || 'un\'altra persona'}` : 'Creata da un link condiviso' });
  if (c.tipo === 'collabora') await ctx.db.q('update ricerche set collabora_id = $2, collabora_ruolo = $3 where id = $1', [id, r.collabora_id, c.ruolo ?? 'lettore']);
  await usata(ctx, c, u.id);
  return { dove: `/ricerche/${id}` };
}

async function usata(ctx: Contesto, c: Riga, chi: string): Promise<void> {
  await ctx.db.q('update condivisioni set usata = usata + 1 where id = $1', [c.id]);
  if (c.utente_id === chi) return;
  const nome = (await ctx.db.uno<{ nome: string }>('select nome from utenti where id = $1', [chi]))?.nome || 'Una persona';
  await notificaPersona(ctx, ctx.db, c.utente_id, { tipo: 'condivisione', chiave: `condivisa:${c.id}:${chi}`, testo: c.tipo === 'collabora' ? '{0} adesso segue con te la ricerca che hai condiviso.' : '{0} ha usato un link che hai condiviso.', valori: [nome], url: c.ricerca_id ? `/ricerche/${c.ricerca_id}` : '/impostazioni#condivisioni' });
}

export const mieCondivisioni = (ctx: Contesto, utenteId: string): Promise<object[]> => ctx.db.q(`select c.id, c.tipo, c.ruolo, c.nota, c.creata_il as "creataIl", c.scade_il as "scadeIl", c.revocata_il as "revocataIl", c.usata, coalesce(r.titolo, a.titolo) as titolo
  from condivisioni c left join ricerche r on r.id = c.ricerca_id left join annunci a on a.id = c.annuncio_id where c.utente_id = $1 and c.scade_il > $2 order by c.creata_il desc limit 100`, [utenteId, ctx.ora()]);

export async function revoca(ctx: Contesto, utenteId: string, id: string): Promise<void> {
  if (!(await ctx.db.uno('update condivisioni set revocata_il = $3 where id = $1 and utente_id = $2 and revocata_il is null returning id', [id, utenteId, ctx.ora()]))) throw new ErroreRichiesta('Questo link è già chiuso.', 404);
}

/** Chi segue con te una ricerca in comune: solo i nomi scelti da loro. */
export const conChi = (ctx: Contesto, utenteId: string, ricercaId: string): Promise<object[]> => ctx.db.q(`select u.nome, k.collabora_ruolo as ruolo, k.utente_id = $2 as io from ricerche_vive r join ricerche_vive k on k.collabora_id = r.collabora_id join utenti u on u.id = k.utente_id
  where r.id = $1 and r.utente_id = $2 and r.collabora_id is not null order by (k.collabora_ruolo = 'proprietario') desc, u.nome`, [ricercaId, utenteId]);

/** Esce dalla ricerca in comune e tiene la sua copia. Se esce chi l'ha creata, le altre copie diventano indipendenti. */
export async function esciDaComune(ctx: Contesto, utenteId: string, id: string): Promise<void> {
  await ctx.db.tx(async (t) => {
    const r = await t.uno<{ collabora_id: string | null; collabora_ruolo: string | null }>('select collabora_id, collabora_ruolo from ricerche_vive where id = $1 and utente_id = $2', [id, utenteId]);
    if (!r?.collabora_id) throw new ErroreRichiesta('Questa ricerca non è in comune con nessuno.', 409);
    if (r.collabora_ruolo === 'proprietario') {
      await t.q('update condivisioni set revocata_il = coalesce(revocata_il, $2) where ricerca_id = $1 and tipo = \'collabora\'', [id, ctx.ora()]);
      await t.q('update ricerche set collabora_id = null, collabora_ruolo = null where collabora_id = $1', [r.collabora_id]);
    } else await t.q('update ricerche set collabora_id = null, collabora_ruolo = null where id = $1', [id]);
  });
}
