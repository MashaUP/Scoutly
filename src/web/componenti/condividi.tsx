// Dare una ricerca o un annuncio a qualcun altro: il link vale trenta giorni, si revoca, e chi lo apre entra con il suo conto.

import { Copy, ExternalLink, Link2, Users } from 'lucide-react';
import { useState } from 'react';
import { dataIntera } from '../date.ts';
import { ric, tx } from '../lingua.ts';
import { aggiorna, api } from '../rete.ts';
import { Bottone, Campo, Finestra, useAzione, useMessaggi } from './base.tsx';

export async function copia(testo: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(testo); return true; } catch { return false; }
}

export function Condividi({ tipo, id, titolo, url, chiudi }: { tipo: 'ricerca' | 'annuncio'; id: string; titolo: string; url?: string; chiudi: () => void }) {
  const { occupato, fai } = useAzione();
  const di = useMessaggi();
  const [nota, scrivi] = useState('');
  const [insieme, mettiInsieme] = useState(false);
  const [ruolo, mettiRuolo] = useState<'lettore' | 'editore'>('lettore');
  const [fatto, imposta] = useState<{ link: string; scadeIl: string } | null>(null);
  const prendi = (testo: string): void => void copia(testo).then((si) => di(si ? tx('Link copiato') : tx('Copialo a mano: il browser non me lo lascia fare'), { male: !si }));
  const manda = 'share' in navigator;
  return (
    <Finestra titolo={tipo === 'ricerca' ? tx('Condividi la ricerca') : tx('Condividi l\'annuncio')} chiudi={chiudi} piede={fatto ? <Bottone onClick={chiudi}>{tx('Fatto')}</Bottone>
      : <><Bottone onClick={chiudi}>{tx('Annulla')}</Bottone><Bottone tono="primo" icona={Link2} carica={occupato === 'crea'} onClick={() => void fai('crea', async () => { imposta(await api('/condivisioni', 'POST', { tipo: tipo === 'ricerca' && insieme ? 'collabora' : tipo, id, ruolo, nota: nota.trim() || null })); aggiorna('/condivisioni', '/ricerche'); })}>{tx('Crea il link')}</Bottone></>}>
      {fatto ? (
        <div className="pila-stretta">
          <p>{ric('Chi apre questo link, con il suo conto di Scoutly, {0}. Vale fino al {1}.', tipo === 'annuncio' ? tx('trova l\'annuncio nella sua watchlist') : insieme ? tx('segue la ricerca insieme a te') : tx('ne fa una copia sua'), dataIntera(fatto.scadeIl))}</p>
          <p className="copia"><code>{fatto.link}</code></p>
          <span className="in-riga-stretta"><Bottone tono="primo" icona={Copy} onClick={() => prendi(fatto.link)}>{tx('Copia il link')}</Bottone>{manda && <Bottone onClick={() => void navigator.share({ title: titolo, url: fatto.link }).catch(() => undefined)}>{tx('Invia…')}</Bottone>}</span>
          <p className="tenue">{tx('Lo puoi revocare quando vuoi da Ricerche, «Condivisioni».')}</p>
        </div>
      ) : (
        <div className="pila-stretta">
          <p><strong>{titolo}</strong></p>
          {tipo === 'ricerca' && (
            <fieldset className="gruppo modi">
              <legend>{tx('Come condividerla')}</legend>
              <label className="modo"><input type="radio" name="come" checked={!insieme} onChange={() => mettiInsieme(false)} /><span><strong>{tx('Una copia')}</strong><small>{tx('Chi riceve il link ne fa una ricerca sua: le tue modifiche non lo toccano.')}</small></span></label>
              <label className="modo"><input type="radio" name="come" checked={insieme} onChange={() => mettiInsieme(true)} /><span><strong>{tx('In comune')}</strong><small>{tx('Le regole sono le stesse per tutti. Risultati, preferiti e avvisi restano di ognuno.')}</small></span></label>
              {insieme && <label className="campo-in-riga"><Users size={16} aria-hidden="true" />{tx('Gli altri possono')}<select value={ruolo} onChange={(e) => mettiRuolo(e.target.value === 'editore' ? 'editore' : 'lettore')}><option value="lettore">{tx('solo seguirla')}</option><option value="editore">{tx('anche modificare le regole')}</option></select></label>}
            </fieldset>
          )}
          <Campo nome={tx('Un messaggio')} aiuto={tx('Facoltativo. Chi apre il link vede questo e il tuo nome, non la tua email.')}>{(i, d) => <input id={i} aria-describedby={d} className="testo" maxLength={300} value={nota} onChange={(e) => scrivi(e.target.value)} />}</Campo>
          {url && <p className="tenue">{ric('Se chi lo riceve non usa Scoutly, mandagli l\'indirizzo dell\'annuncio: <0>copialo</0> o <1>aprilo<2/></1>.', <button type="button" className="collegamento" onClick={() => prendi(url)} />, <a href={url} target="_blank" rel="noreferrer noopener" />, <ExternalLink size={14} aria-hidden="true" />)}</p>}
        </div>
      )}
    </Finestra>
  );
}
