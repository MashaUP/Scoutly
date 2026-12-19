// Quello che Scoutly chiede a Telegram per i gruppi (0.6.0), senza la libreria: così chi non usa i gruppi non la carica,
// e nelle prove il client è finto. Il client vero è in telegram-gruppi.ts.

import type { ChatLetta, MessaggioLetto } from './telegram-messaggi.ts';

/** Un gruppo o un canale dell'account. `hash` serve a Telegram per riconoscere supergruppi e canali. */
export type ChatTelegram = ChatLetta & { hash: string | null };
export type Collegato = { sessione: string; nome: string };
/** `dopo` null: solo il numero dell'ultimo messaggio, da cui partire senza guardare indietro. */
export type LetturaChat = { chat: ChatTelegram; dopo: number | null };
export type RisultatoChat = { id: string; ultimo: number; messaggi: MessaggioLetto[] } | { id: string; errore: ErroreTelegramGruppi };
export type TipoErrore = 'app' | 'telefono' | 'codice' | 'password' | 'attesa' | 'sessione' | 'chat' | 'rete' | 'altro';

export class ErroreTelegramGruppi extends Error {
  readonly tipo: TipoErrore;
  /** Per «attesa»: quanti secondi chiede Telegram. */
  readonly secondi: number | null;
  constructor(tipo: TipoErrore, message: string, secondi: number | null = null) {
    super(message);
    this.name = 'ErroreTelegramGruppi';
    this.tipo = tipo;
    this.secondi = secondi;
  }
}

/** Tutto quello che Scoutly chiede a Telegram. Le sessioni sono stringhe: Scoutly le tiene cifrate. */
export interface ClientTelegram {
  /** Manda il codice di accesso all'app Telegram della persona. La sessione va conservata fino al codice. */
  chiediCodice(telefono: string): Promise<{ sessione: string; hash: string }>;
  accedi(sessione: string, telefono: string, hash: string, codice: string): Promise<Collegato | { serve: 'password'; sessione: string; suggerimento: string | null }>;
  password(sessione: string, password: string): Promise<Collegato>;
  chat(sessione: string): Promise<ChatTelegram[]>;
  /**
   * Una sola connessione per giro: per ogni chat i messaggi dopo `dopo`, dal più vecchio, al massimo `quanti`.
   * Un gruppo che non si legge più dà il suo errore e gli altri continuano; sessione chiusa, attese e rete fermano tutto.
   */
  leggi(sessione: string, letture: LetturaChat[], quanti: number): Promise<RisultatoChat[]>;
  esci(sessione: string): Promise<void>;
}
