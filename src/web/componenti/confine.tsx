// Se un pezzo della pagina si rompe, si rompe da solo: il resto continua, e si dice cosa fare. Il motivo si può copiare per segnalarlo.

import { ClipboardCopy, RotateCcw, TriangleAlert } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { tx } from '../lingua.ts';
import { Bottone } from './base.tsx';
import { VERSIONE } from './piede.tsx';

type P = { children: ReactNode; /** Cambiando, si riprova da capo: di solito l'indirizzo della pagina. */ chiave?: string; dove: string };
export class Confine extends Component<P, { errore: Error | null; chiave: string | undefined; copiato: boolean }> {
  override state = { errore: null as Error | null, chiave: this.props.chiave, copiato: false };
  static getDerivedStateFromError(errore: Error): { errore: Error } { return { errore }; }
  static getDerivedStateFromProps(p: P, s: { chiave: string | undefined }): object | null { return p.chiave !== s.chiave ? { errore: null, chiave: p.chiave, copiato: false } : null; }
  override componentDidCatch(e: Error, i: ErrorInfo): void {
    console.error(`[Scoutly] ${this.props.dove}`, e, i.componentStack);
    // Un pezzo di programma che non si scarica più: è uscita una versione nuova mentre la pagina era aperta.
    if (/dynamically imported module|Importing a module script failed|Failed to fetch/i.test(e.message)) { try { if (!sessionStorage.getItem('scoutly:ricaricata')) { sessionStorage.setItem('scoutly:ricaricata', '1'); location.reload(); } } catch { /* niente memoria: resta l'avviso */ } }
  }
  #copia = (): void => {
    const testo = `Scoutly ${VERSIONE} · ${this.props.dove}\n${this.state.errore?.name}: ${this.state.errore?.message}\n${(this.state.errore?.stack ?? '').split('\n').slice(1, 6).join('\n')}\n${navigator.userAgent}`; // lingue: rapporto tecnico
    void navigator.clipboard?.writeText(testo).then(() => this.setState({ copiato: true }), () => undefined);
  };
  override render(): ReactNode {
    if (!this.state.errore) return this.props.children;
    return (
      <div className="vuoto rotto" role="alert">
        <span className="vuoto-icona"><TriangleAlert size={26} aria-hidden="true" /></span>
        <h2>{tx('Qui qualcosa si è rotto')}</h2>
        <p>{tx('Il resto di Scoutly funziona e i tuoi dati sono al sicuro. Riprova; se succede ancora, copia il dettaglio e segnalalo.')}</p>
        <div className="vuoto-azioni">
          <Bottone tono="primo" icona={RotateCcw} onClick={() => this.setState({ errore: null, copiato: false })}>{tx('Riprova')}</Bottone>
          <Bottone icona={ClipboardCopy} onClick={this.#copia}>{this.state.copiato ? tx('Copiato') : tx('Copia il dettaglio')}</Bottone>
        </div>
      </div>
    );
  }
}
