// Due, tre o quattro annunci fianco a fianco: le stesse righe per tutti, il prezzo più basso in evidenza.

import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { NOME_DISPONIBILITA } from '../../condiviso/tipi.ts';
import { fa } from '../date.ts';
import { euro, tr, tx } from '../lingua.ts';
import type { Trovato } from '../tipi.ts';
import { Affare, Foto, motivoPrincipale } from './annuncio.tsx';
import { Finestra } from './base.tsx';
import { MarchioMercato } from './mercati.tsx';

export function Confronto({ voci, chiudi }: { voci: Trovato[]; chiudi: () => void }) {
  const costo = (t: Trovato): number | null => t.prezzoTotale ?? t.prezzo;
  // Valute diverse non si confrontano: niente «il più basso» tra euro e sterline.
  const unica = new Set(voci.map((t) => t.valuta)).size === 1;
  const minimo = unica ? Math.min(...voci.map((t) => costo(t) ?? Infinity)) : null;
  const righe: { nome: string; di: (t: Trovato) => ReactNode }[] = [
    { nome: tx('Prezzo'), di: (t) => <strong className={minimo !== null && costo(t) === minimo ? 'confronto-meglio' : ''}>{euro(t.prezzo, t.valuta)}{minimo !== null && costo(t) === minimo && <small>{' '}{tx('il più basso')}</small>}</strong> },
    { nome: tx('Con le spese note'), di: (t) => (t.prezzoTotale !== null ? euro(t.prezzoTotale, t.valuta) : '–') },
    { nome: tx('Convenienza'), di: (t) => <><Affare t={t} lungo />{!t.riferimento && '–'}</> },
    { nome: tx('Condizione'), di: (t) => (t.condizione ? tr(t.condizione) : '–') },
    { nome: tx('Marca'), di: (t) => t.marca ?? '–' },
    { nome: tx('Taglia'), di: (t) => t.taglia ?? '–' },
    { nome: tx('Luogo'), di: (t) => t.luogo ?? '–' },
    { nome: tx('Vendita'), di: (t) => (t.vendita === 'asta' ? tx('Asta') : t.vendita === 'subito' ? tx('Prezzo fisso') : '–') },
    { nome: tx('Pubblicato'), di: (t) => (t.pubblicatoIl ? fa(t.pubblicatoIl) : tx('visto {0}', fa(t.trovatoIl))) },
    { nome: tx('Disponibile'), di: (t) => (t.disponibilita ? tx(NOME_DISPONIBILITA[t.disponibilita]) : tx('all\'ultimo sguardo sì')) },
    { nome: tx('Corrispondenza'), di: (t) => { const m = motivoPrincipale(t.motivi); return <>{t.punti}%{m && <small className={`motivo-${m.tipo}`}>{' '}{tr(m.testo)}</small>}</>; } },
    { nome: tx('Nota'), di: (t) => t.nota ?? '–' },
  ];
  return (
    <Finestra titolo={tx('Confronta {0} annunci', voci.length)} chiudi={chiudi} larga>
      <div className="scorri"><table className="confronto">
        <thead><tr><td />{voci.map((t) => <th key={t.id} scope="col"><Foto src={t.foto} titolo={t.titolo} /><MarchioMercato fonte={t.fonte} piccolo /><span>{t.titolo}</span><a href={t.url} target="_blank" rel="noreferrer noopener">{tx('Apri l\'annuncio')}<ExternalLink size={14} aria-hidden="true" /></a></th>)}</tr></thead>
        <tbody>{righe.filter((r) => voci.some((t) => { const v = r.di(t); return v !== '–'; })).map((r) => <tr key={r.nome}><th scope="row">{r.nome}</th>{voci.map((t) => <td key={t.id}>{r.di(t)}</td>)}</tr>)}</tbody>
      </table></div>
      {!unica && <p className="tenue">{tx('I prezzi sono in valute diverse: restano quelli originali, senza conversione.')}</p>}
    </Finestra>
  );
}
