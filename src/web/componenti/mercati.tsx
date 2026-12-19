// I marketplace nell'interfaccia: etichetta col nome (niente loghi: sono marchi altrui), stato in parole e regole proprie di ognuno.

import { AlertTriangle, CheckCircle2, CircleDashed, Clock3, KeyRound, Link2, Loader2, PauseCircle, PlugZap, type LucideIcon } from 'lucide-react';
import { euro } from '../../condiviso/prezzi.ts';
import { linkMercato } from '../../condiviso/richieste.ts';
import { ambitoPer, mercatoDi, specPer } from '../../condiviso/spec.ts';
import { ACCESSO, NOME_AMBITO, NOME_FONTE, NOME_STATO_MERCATO, type Fonte, type Spec, type StatoMercato } from '../../condiviso/tipi.ts';

export function MarchioMercato({ fonte, piccolo = false }: { fonte: Fonte; piccolo?: boolean }) {
  return <span className={`mercato mercato-${fonte}${piccolo ? ' mercato-piccolo' : ''}`}>{NOME_FONTE[fonte]}</span>;
}

const ICONA: Record<StatoMercato, LucideIcon> = {
  attivo: CheckCircle2, in_pausa: PauseCircle, in_esecuzione: Loader2, non_disponibile: Clock3, errore: AlertTriangle, autenticazione: KeyRound, non_configurato: PlugZap, solo_link: Link2,
};
const TONO: Record<StatoMercato, 'bene' | 'attesa' | 'male' | 'neutro'> = {
  attivo: 'bene', in_esecuzione: 'bene', in_pausa: 'neutro', solo_link: 'neutro', non_configurato: 'attesa', non_disponibile: 'attesa', errore: 'male', autenticazione: 'male',
};

export function StatoMercatoEtichetta({ stato }: { stato: StatoMercato }) {
  const I = ICONA[stato] ?? CircleDashed;
  return <span className={`stato-mercato stato-mercato-${TONO[stato]}`}><I size={15} aria-hidden="true" className={stato === 'in_esecuzione' ? 'gira' : undefined} />{NOME_STATO_MERCATO[stato]}</span>;
}

/** Come Scoutly arriva agli annunci di ogni marketplace, in una riga. */
export const COME: Record<Fonte, string> = {
  vinted: 'Guarda da solo negli orari scelti',
  ebay: 'Guarda da solo negli orari scelti',
  subito: 'Guarda da solo negli orari scelti',
  telegram: 'Legge i gruppi Telegram che hai scelto',
  wallapop: 'Solo link: prepara la ricerca, la apri tu',
};

/** Le regole che valgono su un marketplace, in poche parole: per il riepilogo prima di attivare. */
export function regoleMercato(spec: Spec, fonte: Fonte): string[] {
  const e = specPer(spec, fonte);
  const m = mercatoDi(spec, fonte);
  const prezzo = e.prezzoDa !== null && e.prezzoA !== null ? `da ${euro(e.prezzoDa)} a ${euro(e.prezzoA)}` : e.prezzoA !== null ? `fino a ${euro(e.prezzoA)}` : e.prezzoDa !== null ? `da ${euro(e.prezzoDa)}` : 'qualsiasi prezzo';
  return [
    prezzo,
    ACCESSO[fonte] !== 'link' ? NOME_AMBITO[ambitoPer(spec, fonte)].toLowerCase() : '',
    m.vendita === 'asta' ? 'solo aste' : m.vendita === 'subito' ? 'solo «Compralo subito»' : '',
    m.stato === 'nuovo' ? 'solo nuovo' : m.stato === 'usato' ? 'solo usato' : '',
    m.paese ? (m.paese === 'IT' ? 'dall\'Italia' : `da ${m.paese}`) : '',
    m.spedizioneGratis ? 'spedizione gratuita' : '',
    m.intervallo ? `ogni ${m.intervallo} minuti` : '',
    m.notifiche === false ? 'senza avvisi' : '',
  ].filter(Boolean);
}

export const linkPer = (spec: Spec, fonte: Fonte): string | null => linkMercato(spec, fonte);
