// Un messaggio su Discord dalle GitHub Actions: release nuove, versioni nuove, deployment, workflow falliti.
//   node scripts/discord.mjs release|versione|deployment|errore      (i dati arrivano dalle variabili d'ambiente del workflow)
// L'indirizzo del webhook arriva solo dal segreto DISCORD_WEBHOOK_URL e non si stampa mai, nemmeno negli errori.
// Il repository è privato: nei messaggi niente link a GitHub, chi legge su Discord non potrebbe aprirli.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const COLORI = { viola: 5650149, verde: 1016384, rosso: 12326691 };
const taglia = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
/** Un nome che arriva da fuori (ramo, titolo di un commit) non deve diventare un link, una menzione o altro markdown. */
const pulito = (s, n = 120) => taglia(s, n).replace(/[\r\n]+/g, ' ').replace(/[`*_~|<>[\]()\\@]/g, '');
const elenco = (note) => (note ?? []).slice(0, 8).map((x) => `• ${taglia(x, 300)}`).join('\n');

/** Il messaggio, dai dati del workflow. `null`: non c'è niente da dire. */
export function messaggio(tipo, d) {
  const uno = (title, description, color) => ({ username: 'Scoutly', allowed_mentions: { parse: [] }, embeds: [{ title: taglia(title, 250), ...(description ? { description: taglia(description, 3500) } : {}), color }] });
  if (tipo === 'release') return uno(d.nome || `Scoutly ${d.tag}`, d.testo, COLORI.viola);
  if (tipo === 'versione') return d.versione === d.prima ? null : uno(`Scoutly ${d.versione}: pubblicazione in corso`, elenco(d.note), COLORI.viola);
  if (tipo === 'deployment') {
    if (d.stato === 'success') return uno(d.online ? `Scoutly ${d.online} è online` : 'Deployment riuscito', d.online ? '' : 'Il server non ha ancora detto che versione ha: succede nei primi secondi.', COLORI.verde);
    return ['failure', 'error'].includes(d.stato) ? uno('Il deployment non è riuscito', 'Scoutly resta alla versione di prima. Il motivo è nei registri del servizio su Railway.', COLORI.rosso) : null;
  }
  if (tipo === 'errore') return ['failure', 'timed_out', 'startup_failure'].includes(d.conclusione) ? uno(`GitHub Actions: «${pulito(d.workflow, 60)}» non è riuscito`, `${d.conclusione === 'timed_out' ? 'Tempo scaduto' : 'Un passo è fallito'} su ${pulito(d.ramo, 80) || 'un ramo'}${d.titolo ? `: ${pulito(d.titolo)}` : ''}. Il registro è nella scheda Actions del repository.`, COLORI.rosso) : null;
  throw new Error('Tipo sconosciuto: usa release, versione, deployment o errore.');
}

export const eWebhook = (u) => /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+(?:\?\S*)?$/.test(u);

/** Manda e controlla la risposta. Se Discord dice di aspettare si aspetta una volta sola. */
export async function manda(webhook, corpo, chiama = fetch) {
  const prova = () => chiama(`${webhook.split('?')[0]}?wait=true`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(15_000) }).catch((e) => { throw new Error(`Discord non risponde (${e.name})`); });
  let r = await prova();
  if (r.status === 429) {
    const { retry_after: attesa = 5 } = await r.json().catch(() => ({}));
    await new Promise((f) => setTimeout(f, Math.min(20, Number(attesa) || 5) * 1000));
    r = await prova();
  }
  if (!r.ok) throw new Error(`Discord ha risposto ${r.status}: ${taglia(await r.text().catch(() => ''), 200)}`);
}

async function dati(tipo, env) {
  if (tipo === 'release') {
    const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/releases/tags/${env.TAG}`, { headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`GitHub ha risposto ${r.status} leggendo la release ${env.TAG}`);
    const j = await r.json();
    return { tag: env.TAG, nome: j.name, testo: j.body };
  }
  if (tipo === 'versione') {
    const v = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'version.json'), 'utf8'));
    return { versione: v.version, note: v.notes, prima: env.PRIMA ?? '' };
  }
  if (tipo === 'deployment') {
    // «Riuscito» lo dice Railway; che versione risponde davvero lo dice Scoutly.
    let online = null;
    if (env.STATO === 'success' && /^https:\/\//.test(env.INDIRIZZO ?? '')) {
      for (let i = 0; i < 6 && !online; i++) {
        online = await fetch(new URL('/salute', env.INDIRIZZO), { signal: AbortSignal.timeout(8000) }).then((r) => r.json()).then((j) => (/^\d+\.\d+\.\d+$/.test(j.versione) ? j.versione : null), () => null);
        if (!online) await new Promise((f) => setTimeout(f, 5000));
      }
    }
    return { stato: env.STATO, online };
  }
  return { workflow: env.WORKFLOW, conclusione: env.CONCLUSIONE, ramo: env.RAMO, titolo: env.TITOLO };
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const tipo = process.argv[2] ?? '';
  const webhook = (process.env.DISCORD_WEBHOOK_URL ?? '').trim();
  try {
    if (!webhook) console.log('::warning::Segreto DISCORD_WEBHOOK_URL non impostato: niente messaggio su Discord.');
    else if (!eWebhook(webhook)) throw new Error('DISCORD_WEBHOOK_URL non sembra l\'indirizzo di un webhook di Discord.');
    else {
      const m = messaggio(tipo, await dati(tipo, process.env));
      if (m) { await manda(webhook, m); console.log(`Mandato su Discord: ${m.embeds[0].title}`); } else console.log('Niente da dire.');
    }
  } catch (e) { console.log(`::error::${String(e.message).replaceAll(webhook || '\0', '***')}`); process.exitCode = 1; }
}
