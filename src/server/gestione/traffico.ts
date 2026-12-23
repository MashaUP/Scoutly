// Quanto lavora questo processo da quando è acceso: richieste servite, byte usciti, processore. Numeri misurati qui, non la bolletta del servizio.

import type { Server } from 'node:http';
import type { Socket } from 'node:net';

let richieste = 0;
let usciti = 0;
const aperte = new Set<Socket>();

/** Si aggancia al server: i byte li conta la connessione, quindi comprendono le intestazioni e la compressione. */
export function contaTraffico(server: Server): void {
  server.on('request', () => { richieste++; });
  server.on('connection', (s: Socket) => { aperte.add(s); s.once('close', () => { aperte.delete(s); usciti += s.bytesWritten; }); });
}

export type Lavorato = { richieste: number; uscitiByte: number; /** Media da quando è acceso: 100 vuol dire un processore intero. */ processore: number };
export function lavorato(): Lavorato {
  const { user, system } = process.cpuUsage();
  return { richieste, uscitiByte: [...aperte].reduce((n, s) => n + s.bytesWritten, usciti), processore: Math.round(((user + system) / 1e6 / Math.max(1, process.uptime())) * 1000) / 10 };
}
