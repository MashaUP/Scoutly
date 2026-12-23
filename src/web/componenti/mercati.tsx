// I marketplace nell'interfaccia: etichetta col nome (niente loghi: sono marchi altrui), stato in parole e regole proprie di ognuno.

import { AlertTriangle, CheckCircle2, CircleDashed, Clock3, KeyRound, Link2, Loader2, PauseCircle, PlugZap, Power, type LucideIcon } from 'lucide-react';
import { linkMercato } from '../../condiviso/richieste.ts';
import { ambitoPer, mercatoDi, specPer } from '../../condiviso/spec.ts';
import { ACCESSO, NOME_AMBITO, NOME_FONTE, NOME_STATO_MERCATO, type Fonte, type Spec, type StatoMercato } from '../../condiviso/tipi.ts';
import { euro, inFrase, k, tx } from '../lingua.ts';
import type { Marketplace } from '../tipi.ts';

export function MarchioMercato({ fonte, piccolo = false }: { fonte: Fonte; piccolo?: boolean }) {
  return <span className={`mercato mercato-${fonte}${piccolo ? ' mercato-piccolo' : ''}`}>{NOME_FONTE[fonte]}</span>;
}

const ICONA: Record<StatoMercato, LucideIcon> = {
  attivo: CheckCircle2, in_pausa: PauseCircle, in_esecuzione: Loader2, non_disponibile: Clock3, errore: AlertTriangle, autenticazione: KeyRound, non_configurato: PlugZap, solo_link: Link2, spento: Power,
};
const TONO: Record<StatoMercato, 'bene' | 'attesa' | 'male' | 'neutro'> = {
  attivo: 'bene', in_esecuzione: 'bene', in_pausa: 'neutro', solo_link: 'neutro', non_configurato: 'attesa', non_disponibile: 'attesa', errore: 'male', autenticazione: 'male', spento: 'neutro',
};

export function StatoMercatoEtichetta({ stato }: { stato: StatoMercato }) {
  const I = ICONA[stato] ?? CircleDashed;
  return <span className={`stato-mercato stato-mercato-${TONO[stato]}`}><I size={15} aria-hidden="true" className={stato === 'in_esecuzione' ? 'gira' : undefined} />{tx(NOME_STATO_MERCATO[stato])}</span>;
}

/** Il collegamento è a posto? È la verifica che si vede nell'avvio guidato, nelle impostazioni e nelle guide. */
export function verificaMercato(m: Marketplace): { testo: string; tono: 'bene' | 'cosi' | 'male' | 'spento' } {
  if (m.statoMercato === 'spento') return { testo: tx('Sospeso da chi gestisce Scoutly'), tono: 'spento' };
  if (!m.accesa) return { testo: tx('Spento da te'), tono: 'spento' };
  if (m.connessione === 'da_rifare') return { testo: tx('Sessione scaduta: va rifatto l\'accesso'), tono: 'male' };
  if (m.connessione === 'da_collegare') return { testo: tx('Autenticazione necessaria'), tono: 'cosi' };
  if (m.connessione === 'da_configurare' || m.statoMercato === 'non_configurato') return { testo: tx('Manca la configurazione'), tono: 'cosi' };
  if (m.statoMercato === 'autenticazione') return { testo: tx('Errore di configurazione'), tono: 'male' };
  if (m.statoMercato === 'solo_link') return { testo: tx('Solo link: lo apri tu'), tono: 'spento' };
  if (m.email?.ultima && m.stato !== 'attiva') return { testo: tx('Funziona con gli avvisi email'), tono: 'bene' };
  if (m.statoMercato === 'errore' || m.statoMercato === 'non_disponibile') return { testo: tx('Temporaneamente non disponibile'), tono: 'male' };
  return { testo: tx('Collegamento funzionante'), tono: 'bene' };
}
export const ConnessioneMercato = ({ m }: { m: Marketplace }) => { const v = verificaMercato(m); return <span className={`bollo bollo-${v.tono}`}>{v.testo}</span>; };

/** Come Scoutly arriva agli annunci di ogni marketplace, in una riga. */
export const COME: Record<Fonte, string> = {
  vinted: k('Guarda da solo negli orari scelti'),
  ebay: k('Guarda da solo negli orari scelti'),
  subito: k('Guarda da solo negli orari scelti'),
  telegram: k('Legge i gruppi Telegram che hai scelto'),
  wallapop: k('Solo link: prepara la ricerca, la apri tu'),
};

/** Le regole che valgono su un marketplace, in poche parole: per il riepilogo prima di attivare. */
export function regoleMercato(spec: Spec, fonte: Fonte): string[] {
  const e = specPer(spec, fonte);
  const m = mercatoDi(spec, fonte);
  const prezzo = e.prezzoDa !== null && e.prezzoA !== null ? tx('da {0} a {1}', euro(e.prezzoDa), euro(e.prezzoA)) : e.prezzoA !== null ? tx('fino a {0}', euro(e.prezzoA)) : e.prezzoDa !== null ? tx('da {0}', euro(e.prezzoDa)) : tx('qualsiasi prezzo');
  return [
    prezzo,
    ACCESSO[fonte] !== 'link' ? inFrase(tx(NOME_AMBITO[ambitoPer(spec, fonte)])) : '',
    m.vendita === 'asta' ? tx('solo aste') : m.vendita === 'subito' ? tx('solo «Compralo subito»') : '',
    m.stato === 'nuovo' ? tx('solo nuovo') : m.stato === 'usato' ? tx('solo usato') : '',
    m.paese ? (m.paese === 'IT' ? tx('dall\'Italia') : tx('da {0}', m.paese)) : '',
    m.spedizioneGratis ? tx('spedizione gratuita') : '',
    m.intervallo ? tx('ogni {0} minuti', m.intervallo) : '',
    m.notifiche === false ? tx('senza avvisi') : '',
  ].filter(Boolean);
}

export const linkPer = (spec: Spec, fonte: Fonte): string | null => linkMercato(spec, fonte);
