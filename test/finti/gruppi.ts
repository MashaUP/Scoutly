// Un Telegram finto per i gruppi: l'account, i suoi gruppi e i messaggi. Le forme dei messaggi sono DEDOTTE, non viste.
// Ogni chiamata resta scritta in `chiamate`, per controllare cosa Scoutly chiede e cosa no.

import { ErroreTelegramGruppi, type ChatTelegram, type ClientTelegram, type Collegato, type LetturaChat, type RisultatoChat } from '../../src/server/fonti/telegram-client.ts';
import type { MessaggioLetto } from '../../src/server/fonti/telegram-messaggi.ts';

export class GruppiFinti implements ClientTelegram {
  /** Le chat dell'account, come le dà Telegram. */
  conto: ChatTelegram[] = [
    { id: '1001', tipo: 'supergruppo', hash: '9001', titolo: 'Mercatino giochi da tavolo', username: null },
    { id: '1002', tipo: 'canale', hash: '9002', titolo: 'Offerte giochi usati', username: 'offertegiochi' },
    { id: '1003', tipo: 'gruppo', hash: null, titolo: 'Amici del giovedì', username: null },
  ];
  messaggi = new Map<string, MessaggioLetto[]>();
  chiamate: { metodo: string; dati: unknown }[] = [];
  codice = '12345';
  /** Con una password l'account ha la verifica in due passaggi. */
  passwordConto: string | null = null;
  suggerimento: string | null = 'il solito';
  nome = 'Andrea M.';
  /** Sessioni chiuse da Telegram (o con «Esci»): da lì in poi rispondono AUTH_KEY_UNREGISTERED. */
  chiuse = new Set<string>();
  /** Il prossimo errore per un metodo, una volta sola. */
  prossimoErrore = new Map<string, ErroreTelegramGruppi>();
  /** Un gruppo che non si legge più. */
  erroriChat = new Map<string, ErroreTelegramGruppi>();
  #n = 0;
  #ultimo = 500;

  /** Un messaggio nuovo in una chat: il numero cresce come su Telegram. */
  scrivi(chatId: string, testo: string, data = new Date('2026-12-19T10:00:00Z')): number {
    const id = ++this.#ultimo;
    this.messaggi.set(chatId, [...(this.messaggi.get(chatId) ?? []), { id, testo, data }]);
    return id;
  }

  di(metodo: string): unknown[] { return this.chiamate.filter((c) => c.metodo === metodo).map((c) => c.dati); }

  #errore(metodo: string): void {
    const e = this.prossimoErrore.get(metodo);
    if (e) { this.prossimoErrore.delete(metodo); throw e; }
  }

  #valida(sessione: string): void {
    if (!sessione.endsWith(':dentro') || this.chiuse.has(sessione)) throw new ErroreTelegramGruppi('sessione', 'Telegram ha chiuso l\'accesso di Scoutly: collegalo di nuovo.');
  }

  async chiediCodice(telefono: string): Promise<{ sessione: string; hash: string }> {
    this.chiamate.push({ metodo: 'chiediCodice', dati: telefono });
    this.#errore('chiediCodice');
    return { sessione: `sessione-finta-${++this.#n}`, hash: `hash-${this.#n}` };
  }

  async accedi(sessione: string, telefono: string, hash: string, codice: string): Promise<Collegato | { serve: 'password'; sessione: string; suggerimento: string | null }> {
    this.chiamate.push({ metodo: 'accedi', dati: { sessione, telefono, hash, codice } });
    this.#errore('accedi');
    if (codice !== this.codice) throw new ErroreTelegramGruppi('codice', 'Il codice non è giusto: controllalo nell\'app Telegram.');
    if (this.passwordConto !== null) return { serve: 'password', sessione: `${sessione}:password`, suggerimento: this.suggerimento };
    return { sessione: `${sessione}:dentro`, nome: this.nome };
  }

  async password(sessione: string, password: string): Promise<Collegato> {
    this.chiamate.push({ metodo: 'password', dati: { sessione } });
    if (!sessione.endsWith(':password')) throw new ErroreTelegramGruppi('altro', 'Telegram: sessione senza password in sospeso');
    if (password !== this.passwordConto) throw new ErroreTelegramGruppi('password', 'La password della verifica in due passaggi non è giusta.');
    return { sessione: `${sessione.replace(/:password$/, '')}:dentro`, nome: this.nome };
  }

  async chat(sessione: string): Promise<ChatTelegram[]> {
    this.chiamate.push({ metodo: 'chat', dati: sessione });
    this.#valida(sessione);
    this.#errore('chat');
    return this.conto.map((c) => ({ ...c }));
  }

  async leggi(sessione: string, letture: LetturaChat[], quanti: number): Promise<RisultatoChat[]> {
    this.chiamate.push({ metodo: 'leggi', dati: letture.map((l) => ({ id: l.chat.id, dopo: l.dopo, hash: l.chat.hash, tipo: l.chat.tipo })) });
    this.#valida(sessione);
    this.#errore('leggi');
    return letture.map(({ chat, dopo }) => {
      const e = this.erroriChat.get(chat.id);
      if (e) return { id: chat.id, errore: e };
      const tutti = this.messaggi.get(chat.id) ?? [];
      const ultimo = tutti.at(-1)?.id ?? 0;
      if (dopo === null) return { id: chat.id, ultimo, messaggi: [] };
      const nuovi = tutti.filter((m) => m.id > dopo).slice(0, quanti);
      return { id: chat.id, ultimo: nuovi.at(-1)?.id ?? dopo, messaggi: nuovi };
    });
  }

  async esci(sessione: string): Promise<void> {
    this.chiamate.push({ metodo: 'esci', dati: sessione });
    this.chiuse.add(sessione);
  }
}
