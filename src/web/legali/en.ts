import { voci, type Pagine } from './indice.ts';

const pagine: Pagine = {
  privacy: (i) => [
    { titolo: '', testo: ['Scoutly keeps only what it needs to search for you and alert you. No advertising, no third-party analytics, no sale of data.'] },
    { titolo: 'Who handles the data', testo: [i.modo === 'casa' ? 'This Scoutly runs on your computer: the data stay there and you are the controller.' : `The controller is whoever runs this Scoutly.${i.contatto ? ` For any request: ${i.contatto}.` : ' For any request use the contacts at the bottom of the page.'}`] },
    { titolo: 'What is kept', testo: [voci(
      i.esterni.google && 'About you: name and email of the Google account you sign in with, dates of access and type of device (“Chrome on Windows”). Your Google password never passes through here.',
      'Your searches, hours, preferences, alert channels, saved listings, notes and labels.',
      'About listings: title, description, price, brand, size, condition, place, photo and link. Nothing about the seller.',
      'The log of alerts sent: when, on which channel, whether it left.',
      i.esterni.posta && 'If you forward Subito’s email alerts: the number of listings read in each email. The text is not stored in the database; the email stays in Scoutly’s mailbox for at most a week after being read.',
      i.esterni.gruppi && 'If you connect Telegram groups: access to your account, encrypted, your Telegram name and the names of the chosen groups. Of the messages only what matches a search of yours is kept, without the author. The phone number is used to sign in and is not stored.',
      i.esterni.whatsapp && 'If you choose WhatsApp: the phone number that receives the alerts.',
      'If you open a report: what you write, the image and the diagnostics you choose to attach.')] },
    { titolo: 'Why', testo: [voci('To give you the service you asked for: searching, alerting, remembering your choices.', 'With your consent: browser notifications, Telegram, WhatsApp, email to confirmed addresses. You withdraw it whenever you like, from the channel itself or in Settings.', 'To keep the service safe and working: accesses, technical errors, limits against abuse.')] },
    { titolo: 'For how long', testo: [voci(
      `Listings discarded by the rules: ${i.conservazione.scartati} days. Listings no longer shown by the marketplace: ${i.conservazione.annunci} days, then only the number remains so you are not alerted twice. Saved ones stay until you remove them.`,
      `Searches in the bin: ${i.conservazione.cestino} days. Notifications: ${i.conservazione.notifiche}. Alerts sent: ${i.conservazione.avvisi}. Closed reports: ${i.conservazione.segnalazioni}. Technical errors: ${i.conservazione.errori}.`,
      i.esterni.ebay && 'Data of eBay listings: at most 6 hours, as eBay requires.',
      'Everything else as long as you keep the account. “Delete my account” stops everything and removes it after fourteen days, or at once if you choose. Encrypted backups are renewed over time and the data disappear from there too.')] },
    { titolo: 'Who else sees them', testo: ['No other user, except what you share with a link. These services receive only what is needed, and only if used:', voci(
      i.modo !== 'casa' && 'The provider of the server and database Scoutly runs on.',
      i.esterni.copie && `The backup storage (${i.esterni.copie}): keeps encrypted files it cannot open.`,
      i.esterni.google && 'Google: to let you sign in.',
      (i.esterni.posta || i.esterni.email === 'gmail') && 'Google (Gmail): receives the Subito alerts you forward and, if active, sends the emails.',
      i.esterni.email === 'resend' && 'Resend: sends the emails.', i.esterni.email === 'brevo' && 'Brevo: sends the emails.',
      i.esterni.telegram && 'Telegram: delivers the bot’s alerts; for groups it sees that Scoutly reads with your account, like an extra device.',
      i.esterni.whatsapp && 'Meta (WhatsApp Business): delivers alerts to the number you confirmed.',
      'Your browser’s notification service (Google, Mozilla, Apple or Microsoft): delivers encrypted notifications.',
      'Marketplaces: they receive the words searched, without knowing who is searching.',
      i.esterni.ebay && 'eBay: if you search with a photo it receives the photo, which Scoutly does not keep.',
      i.esterni.assistente && `Assistant (${i.esterni.assistente}): receives the sentence you write in “Say it in words”, without your name or email.`), 'Some of these services may process data outside the European Union, with the safeguards stated in their terms.'] },
    { titolo: 'Your rights', testo: ['In Settings › Account you download, correct and delete your data. You can also ask for access, correction, restriction, portability and object, and contact your data protection authority (in Italy, the Garante).', 'Scoutly makes no automated decisions about you: it judges listings, not people.'] },
    { titolo: 'How they are protected', testo: ['Encrypted connections, accesses and keys encrypted in the database, encrypted backups, no passwords stored. Whoever runs it sees how many searches you have, not what you search for; each of their actions is logged.'] },
  ],
  cookie: () => [
    { titolo: '', testo: ['Scoutly uses only the cookies and browser storage it needs to work. There are no profiling, advertising or third-party analytics cookies: that is why you see no banner to accept.'] },
    { titolo: 'Cookies', testo: [['__Host-scoutly: keeps you signed in. It lasts 60 days from the last use and disappears when you sign out.', 'scoutly_giro: exists for a few minutes while you sign in with Google and recognises your return.']] },
    { titolo: 'Browser storage', testo: [['scoutly:lingua and scoutly:tema: language and theme on this device.', 'scoutly:browser: the number of this browser’s notification channel, if you turn it on.', 'scoutly:ricaricata: for one session, avoids reloading the page twice after an update.']] },
    { titolo: 'Content from other sites', testo: ['Photos of listings come from the marketplaces’ servers, which see the viewer’s IP address as with any image on the web. The page does not tell them where you come from.'] },
    { titolo: 'How to remove them', testo: ['Sign out of Scoutly or clear the site’s data in your browser settings. Without the first cookie you cannot stay signed in.'] },
  ],
  termini: () => [
    { titolo: 'What it does', testo: ['Scoutly checks public listings for you and, if you connect them, the Telegram groups you already belong to, and alerts you. It does not buy, sell, negotiate or write to anyone. The link always leads to the original listing.', 'It is not affiliated with, approved or sponsored by Vinted, eBay, Subito, Wallapop, Telegram or WhatsApp. The names belong to their owners.'] },
    { titolo: 'What it cannot guarantee', testo: ['A listing may be missed, arrive late, be already sold or badly described. The price and availability that count are those on the marketplace. If a marketplace asks to stop or slow down, Scoutly does so: that is why a source may be missing, even for long.', 'Deal scores and average prices are estimates on the listings read, not appraisals. You decide and complete the purchase, under the marketplace’s rules and protections.'] },
    { titolo: 'What it asks of you', testo: ['To use it to look for objects, not to watch people; to add only addresses, numbers and groups of people who agree; to respect the terms of the marketplaces you use; not to try to get around limits and protections.'] },
    { titolo: 'Cost', testo: ['It is free now, with limits that serve to stop abuse. If one day there are paid plans you will know beforehand, and you can leave with your data.'] },
    { titolo: 'If you stop, or it stops', testo: ['You delete the account whenever you want, in Settings. Whoever runs Scoutly can suspend an account used against these rules, telling you why, or close the service, warning you if possible.'] },
    { titolo: 'Liability', testo: ['The service is offered as is. Within the limits of the law, whoever runs it is not liable for missed bargains, purchases gone wrong or marketplace outages. The rights the law grants you and that cannot be excluded remain.'] },
  ],
};
export default pagine;
