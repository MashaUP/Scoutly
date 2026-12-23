// Il pezzo che riceve le notifiche anche a pagina chiusa. Non tiene copie delle pagine: così non può mostrare una versione vecchia.

type Notifica = { titolo: string; testo: string; immagine?: string | null; url: string; etichetta: string; riscontro?: string; urgente?: boolean; /** Già nella lingua di chi riceve: qui non c'è un dizionario. */ pulsanti?: { apri: string; no: string } };
const io = self as unknown as ServiceWorkerGlobalScope;

io.addEventListener('install', () => void io.skipWaiting());
io.addEventListener('activate', (e) => e.waitUntil(io.clients.claim()));

io.addEventListener('push', (e) => {
  let n: Notifica;
  try { n = e.data!.json() as Notifica; } catch { n = { titolo: 'Scoutly', testo: '', url: '/notifiche', etichetta: 'scoutly' }; }
  // `image` e `actions` non sono in tutti i browser: chi non li conosce li ignora.
  // Gli urgenti restano a schermo finché non li tocchi, vibrano e, ripetuti con la stessa etichetta, suonano di nuovo.
  const opzioni: NotificationOptions & { image?: string; actions?: { action: string; title: string }[]; renotify?: boolean; vibrate?: number[] } = {
    body: n.testo, tag: n.etichetta, icon: '/icone/icona-192.png', badge: '/icone/avviso-96.png', data: { url: n.url, riscontro: n.riscontro ?? null },
    ...(n.urgente ? { requireInteraction: true, renotify: true, vibrate: [300, 120, 300, 120, 600] } : {}),
    ...(n.immagine ? { image: n.immagine } : {}), ...(n.riscontro ? { actions: [{ action: 'apri', title: n.pulsanti?.apri ?? 'Guarda' }, { action: 'non-centra', title: n.pulsanti?.no ?? 'Non c\'entra' }] } : {}), // lingue: solo se il server è ancora alla versione vecchia
  };
  e.waitUntil(io.registration.showNotification(n.titolo, opzioni));
});

io.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { url, riscontro } = e.notification.data as { url: string; riscontro: string | null };
  const dove = e.action === 'non-centra' && riscontro ? `/alert/${riscontro}?non-centra=1` : url;
  e.waitUntil((async () => {
    const a = new URL(dove, io.location.origin);
    if (a.origin !== io.location.origin) return;
    const aperte = await io.clients.matchAll({ type: 'window' });
    const una = aperte.find((c) => new URL(c.url).origin === a.origin);
    if (una) { await una.focus(); una.postMessage({ vai: a.pathname + a.search }); } else await io.clients.openWindow(a.href);
  })());
});

// Il browser può cambiare l'iscrizione da solo: si manda quella nuova, senza chiedere niente.
io.addEventListener('pushsubscriptionchange', (e) => {
  const evento = e as ExtendableEvent & { oldSubscription?: PushSubscription | null; newSubscription?: PushSubscription | null };
  evento.waitUntil((async () => {
    const chiave = evento.oldSubscription?.options.applicationServerKey;
    const nuova = evento.newSubscription ?? (chiave ? await io.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiave }) : null);
    if (nuova) await fetch('/api/canali/browser', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ iscrizione: nuova.toJSON(), etichetta: 'Browser' }) });
  })());
});
