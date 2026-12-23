// L'avvio guidato: i passi, quali contano, a che punto si è. Alcuni passi si vedono dai fatti (una ricerca attiva, un canale collegato),
// gli altri si segnano quando la persona li ha fatti. I progressi stanno nel conto: si riprende da qualsiasi dispositivo.

export const PASSI = ['profilo', 'lingua', 'marketplace', 'avvisi', 'prova', 'ricerca', 'attiva'] as const;
export type PassoAvvio = (typeof PASSI)[number];
export const NOME_PASSO: Record<PassoAvvio, { titolo: string; spiega: string }> = {
  profilo: { titolo: 'Dimmi come ti chiami e quando vuoi i controlli', spiega: 'Nome, fuso orario e ore in cui Scoutly guarda per te.' },
  lingua: { titolo: 'Scegli lingua e tema', spiega: 'Italiano, inglese, francese o tedesco; chiaro, scuro o come il tuo dispositivo.' },
  marketplace: { titolo: 'Controlla i marketplace', spiega: 'Vinted, eBay e Subito non chiedono un account. Telegram sì, se vuoi leggere i tuoi gruppi.' },
  avvisi: { titolo: 'Scegli dove ricevere gli avvisi', spiega: 'Telegram, notifiche del browser, email: quelli che vuoi, anche insieme.' },
  prova: { titolo: 'Manda un avviso di prova', spiega: 'Così sai che arrivano davvero, prima che esca qualcosa.' },
  ricerca: { titolo: 'Crea la prima ricerca', spiega: 'Parti da un modello o scrivi cosa cerchi: l\'anteprima ti dice cosa c\'è adesso.' },
  attiva: { titolo: 'Attiva il monitoraggio', spiega: 'Da quel momento Scoutly controlla da solo e ti scrive quando esce qualcosa.' },
};

export type StatoAvvio = {
  /** I passi segnati a mano. */
  fatti: PassoAvvio[];
  /** Chiuso dalla persona: si riprende dalle guide o dalle impostazioni. */
  saltatoIl: string | null;
  finitoIl: string | null;
  /** La visita guidata dell'interfaccia: fino a dove è arrivata, o null se finita o saltata. */
  visita: number | null;
};
export function avvioValido(v: unknown): StatoAvvio {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const data = (d: unknown): string | null => (typeof d === 'string' && !Number.isNaN(Date.parse(d)) ? new Date(d).toISOString() : null);
  return {
    fatti: [...new Set((Array.isArray(x.fatti) ? x.fatti : []).filter((p): p is PassoAvvio => (PASSI as readonly unknown[]).includes(p)))],
    saltatoIl: data(x.saltatoIl), finitoIl: data(x.finitoIl), visita: x.visita === undefined ? 0 : typeof x.visita === 'number' && x.visita >= 0 && x.visita <= 20 ? Math.floor(x.visita) : null,
  };
}

/** Quello che si vede dai fatti. */
export type FattiAvvio = { canali: number; prove: number; ricerche: number; attive: number };
export const passiFatti = (s: StatoAvvio, f: FattiAvvio): PassoAvvio[] => PASSI.filter((p) => s.fatti.includes(p)
  || (p === 'avvisi' && f.canali > 0) || (p === 'prova' && f.prove > 0) || (p === 'ricerca' && f.ricerche > 0) || (p === 'attiva' && f.attive > 0));
