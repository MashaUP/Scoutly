export const CATEGORIE_SEGNALAZIONE = ['login', 'marketplace', 'ricerche', 'notifiche', 'telegram', 'whatsapp', 'grafica', 'prestazioni', 'account', 'altro'] as const;
export type CategoriaSegnalazione = (typeof CATEGORIE_SEGNALAZIONE)[number];
export const NOME_CATEGORIA: Record<CategoriaSegnalazione, string> = {
  login: 'Problemi di accesso', marketplace: 'Marketplace', ricerche: 'Ricerche', notifiche: 'Notifiche', telegram: 'Telegram', whatsapp: 'WhatsApp', grafica: 'Errori grafici', prestazioni: 'Lentezza', account: 'Account', altro: 'Altro',
};
export const STATI_SEGNALAZIONE = ['ricevuta', 'in_lavorazione', 'in_attesa', 'risolta', 'chiusa'] as const;
export type StatoSegnalazione = (typeof STATI_SEGNALAZIONE)[number];
export const NOME_STATO_SEGNALAZIONE: Record<StatoSegnalazione, string> = { ricevuta: 'Ricevuta', in_lavorazione: 'In lavorazione', in_attesa: 'In attesa di informazioni', risolta: 'Risolta', chiusa: 'Chiusa' };
export const NOME_PRIORITA_SEGNALAZIONE: Record<string, string> = { bassa: 'Bassa', normale: 'Normale', alta: 'Alta', urgente: 'Urgente' };
