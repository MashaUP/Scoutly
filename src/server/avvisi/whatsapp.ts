// WhatsApp con la Cloud API ufficiale di Meta. Fuori dalle 24 ore dall'ultimo messaggio della persona si possono mandare solo modelli
// approvati, e ogni messaggio consegnato si paga: per questo è spento finché chi gestisce non lo accende e non mette le chiavi.
// Niente librerie che si fingono WhatsApp Web: Meta blocca i numeri che le usano. Provato solo con un servizio finto.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { accesa } from '../gestione/bandiere.ts';
import type { Contesto } from '../contesto.ts';

/** I modelli da creare in WhatsApp Manager, con questi nomi e questi segnaposto (docs/RELEASE.md). Lingue: it, en, fr, de. */
export const MODELLI = {
  /** {{1}} codice. Categoria «Authentication» con il pulsante «Copia codice»: Meta non accetta codici negli altri modelli. */
  conferma: 'scoutly_conferma',
  /** {{1}} titolo, {{2}} prezzo, {{3}} ricerca, {{4}} link. Categoria: utilità. */
  annuncio: 'scoutly_annuncio',
  /** {{1}} quanti, {{2}} ricerche, {{3}} link. Categoria: utilità. */
  riepilogo: 'scoutly_riepilogo',
} as const;

export class ErroreWhatsApp extends Error {
  readonly codice: number;
  readonly stato: number;
  constructor(messaggio: string, codice: number, stato: number) { super(messaggio); this.name = 'ErroreWhatsApp'; this.codice = codice; this.stato = stato; }
  /** Il numero non è su WhatsApp, o la persona ha bloccato Scoutly: riprovare non serve. */
  get definitivo(): boolean { return [131026, 131047, 131050, 131051, 470].includes(this.codice); }
  /** Chiavi, modelli o pagamento: tocca a chi gestisce. */
  get diChiGestisce(): boolean { return [190, 10, 200, 131042, 131031, 132000, 132001, 132015, 132016].includes(this.codice) || this.stato === 401; }
}

/** Un numero in formato internazionale: «+39 333 1234567» → «393331234567». `null` se non lo è. */
export function numeroValido(v: string): string | null {
  const n = v.replace(/[\s().-]/g, '');
  const m = /^(?:\+|00)([1-9]\d{7,14})$/.exec(n);
  return m ? m[1]! : null;
}

export const whatsappPronto = async (ctx: Contesto): Promise<boolean> => (await accesa(ctx, 'WHATSAPP_ENABLED')) && (await ctx.servizi()).whatsapp !== null;

export async function mandaModello(ctx: Contesto, numero: string, modello: string, valori: string[], lingua: string): Promise<string> {
  const w = (await ctx.servizi()).whatsapp;
  if (!w) throw new ErroreWhatsApp('WhatsApp non è configurato.', 0, 0);
  // Meta rifiuta parametri vuoti, con a capo o con molti spazi. Il codice di conferma va scritto due volte: nel testo e nel pulsante che lo copia.
  const parametri = valori.map((v) => ({ type: 'text', text: v.replace(/\s+/g, ' ').trim().slice(0, 900) || '-' }));
  let r: Response;
  try {
    r = await fetch(`${ctx.cfg.whatsapp.base}/${ctx.cfg.whatsapp.versione}/${w.numeroId}/messages`, {
      method: 'POST', signal: AbortSignal.timeout(20_000), redirect: 'error', headers: { 'content-type': 'application/json', authorization: `Bearer ${w.token}` },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: numero, type: 'template', template: { name: modello, language: { code: lingua }, components: [{ type: 'body', parameters: parametri }, ...(modello === MODELLI.conferma ? [{ type: 'button', sub_type: 'url', index: '0', parameters: parametri }] : [])] } }),
    });
  } catch { throw new ErroreWhatsApp('WhatsApp non risponde.', 0, 0); }
  const j = (await r.json().catch(() => ({}))) as { messages?: { id?: string }[]; error?: { message?: string; code?: number } };
  if (!r.ok || !j.messages?.[0]?.id) throw new ErroreWhatsApp(`WhatsApp ha rifiutato il messaggio (${j.error?.code ?? r.status}).`, j.error?.code ?? 0, r.status);
  return j.messages[0].id;
}

/** Le notifiche di Meta sono firmate con il segreto dell'app: senza firma giusta non si guardano nemmeno. */
export function firmaValida(segreto: string, corpo: string, firma: string | undefined): boolean {
  const attesa = Buffer.from(`sha256=${createHmac('sha256', segreto).update(corpo).digest('hex')}`);
  const data = Buffer.from(firma ?? '');
  return attesa.length === data.length && timingSafeEqual(attesa, data);
}

type Notifica = { entry?: { changes?: { value?: { statuses?: { id?: string; status?: string; errors?: { code?: number }[] }[]; messages?: { from?: string; text?: { body?: string } }[] } }[] }[] };
/** Esiti di consegna e risposte: «STOP» spegne il canale per tutti quelli che avevano quel numero. */
export async function riceviWhatsApp(ctx: Contesto, n: Notifica): Promise<{ falliti: number; fermati: number }> {
  let falliti = 0; let fermati = 0;
  for (const v of (n.entry ?? []).flatMap((e) => e.changes ?? []).map((c) => c.value ?? {})) {
    for (const s of v.statuses ?? []) {
      if (s.status !== 'failed' || !s.id) continue;
      const r = await ctx.db.q(`update avvisi set stato = 'fallito', fallito_il = $2, errore = $3 where riferimento = $1 and stato = 'inviato' returning id`, [s.id, ctx.ora(), `WhatsApp non l'ha consegnato (${s.errors?.[0]?.code ?? 0}).`]);
      falliti += r.length;
    }
    for (const m of v.messages ?? []) {
      if (!m.from || !/^\s*(?:stop|basta|ferma|arr[eê]t|stopp)\b/i.test(m.text?.body ?? '')) continue;
      fermati += (await ctx.db.q(`update canali set stato = 'rifiutato', motivo = 'Hai scritto STOP su WhatsApp: gli avvisi lì sono spenti.', di_serie = false where tipo = 'whatsapp' and indirizzo = $1 and stato <> 'rifiutato' returning id`, [m.from.replace(/\D/g, '')])).length;
    }
  }
  return { falliti, fermati };
}
