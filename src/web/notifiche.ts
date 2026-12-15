// Notifiche di questo browser: permesso, service worker, iscrizione.

import { useCallback, useEffect, useState } from 'react';
import { aggiorna, api } from './rete.ts';

const CHIAVE = 'scoutly:browser';
const ricorda = (id: string | null): void => { try { if (id) localStorage.setItem(CHIAVE, id); else localStorage.removeItem(CHIAVE); } catch { /* navigazione privata */ } };
const ricordato = (): string | null => { try { return localStorage.getItem(CHIAVE); } catch { return null; } };

export function nomeBrowser(ua = navigator.userAgent): string {
  const b = 'brave' in navigator ? 'Brave' : /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /(?:Chrome|CriOS)\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const s = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return s ? `${b} su ${s}` : b;
}

const daApple = (): boolean => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const supportate = (): boolean => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Perché qui non si possono attivare, detto in modo da poterci fare qualcosa. */
export function impedimento(): string | null {
  if (!supportate()) {
    if (daApple()) return 'Su iPhone e iPad prima aggiungi Scoutly alla schermata Home: tasto Condividi, poi «Aggiungi alla schermata Home». Aprilo da lì e riprova.';
    if (!window.isSecureContext) return 'Le notifiche funzionano solo da un indirizzo https o dal computer su cui gira Scoutly.';
    return 'Questo browser non ha le notifiche. Prova con Chrome, Edge, Brave o Firefox.';
  }
  if (Notification.permission === 'denied') return 'Hai bloccato le notifiche di Scoutly. Riattivale dall\'icona accanto all\'indirizzo, poi ricarica la pagina.';
  return null;
}

const byte = (b64: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const stessaChiave = (i: PushSubscription, pubblica: string): boolean => {
  const k = i.options.applicationServerKey;
  if (!k) return true;
  const a = new Uint8Array(k);
  const b = byte(pubblica);
  return a.length === b.length && a.every((x, n) => x === b[n]);
};

export async function attivaBrowser(pubblica: string): Promise<void> {
  const no = impedimento();
  if (no) throw new Error(no);
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Senza permesso il browser non può mostrare gli avvisi.');
  await navigator.serviceWorker.register('/sw.js');
  const r = await navigator.serviceWorker.ready;
  let i = await r.pushManager.getSubscription();
  if (i && !stessaChiave(i, pubblica)) { await i.unsubscribe(); i = null; }
  try {
    i ??= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: byte(pubblica) });
  } catch {
    throw new Error('brave' in navigator
      ? 'Brave tiene spente le notifiche dei siti: nelle sue Impostazioni, in Privacy e sicurezza, accendi l\'uso dei servizi Google per i messaggi push e riprova.'
      : 'Il browser non è riuscito a iscriversi alle notifiche. Riprova tra poco.');
  }
  const { id } = await api<{ id: string }>('/canali/browser', 'POST', { iscrizione: i.toJSON(), etichetta: nomeBrowser() });
  ricorda(id);
  aggiorna('/canali', '/dashboard');
}

/** Da chiamare quando il canale di questo browser viene tolto: il browser non deve restare iscritto. */
export async function scordaBrowser(id: string): Promise<void> {
  if (ricordato() !== id) return;
  ricorda(null);
  if (!('serviceWorker' in navigator)) return;
  const r = await navigator.serviceWorker.getRegistration();
  await (await r?.pushManager.getSubscription())?.unsubscribe();
}

/** Il canale di questo browser, se è acceso. */
export function useQuestoBrowser(ids: string[]): { acceso: boolean; rileggi: () => void } {
  const [iscritto, imposta] = useState(false);
  const rileggi = useCallback(() => {
    if (!supportate()) return;
    navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()).then((i) => imposta(Boolean(i) && Notification.permission === 'granted'), () => imposta(false));
  }, []);
  const chiave = ids.join();
  useEffect(rileggi, [rileggi, chiave]);
  const mio = ricordato();
  return { acceso: iscritto && mio !== null && ids.includes(mio), rileggi };
}
