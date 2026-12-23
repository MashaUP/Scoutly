// Esportazione degli annunci trovati: CSV (separatore «;», come lo apre Excel in italiano), JSON ed Excel (.xlsx) scritto a mano,
// senza dipendenze: un foglio, stringhe in linea, numeri e date veri. Intestazioni e stati nella lingua di chi esporta. eBay non c'è: la sua licenza vieta di esportarne i dati.

import { crc32, deflateRawSync } from 'node:zlib';
import type { Traduttore } from '../../condiviso/lingua.ts';
import { oraLocale } from '../../condiviso/orari.ts';
import { NOME_FONTE, NOME_PRIORITA, type Fonte, type Priorita } from '../../condiviso/tipi.ts';
import { parla } from '../lingua.ts';
import type { Trovato } from './dati.ts';

const NOME_STATO = { nuovo: 'Nuovo', visto: 'Già visto', preferito: 'Nella watchlist', ignorato: 'Scartato', acquistato: 'Acquistato' } as const;
const NOME_PASSO = { da_valutare: 'Da valutare', contattato: 'Contattato' } as const;

type Cella = string | number | Date | null;
export const INTESTAZIONI = ['Titolo', 'Prezzo', 'Valuta', 'Marketplace', 'Ricerca', 'Stato', 'Priorità', 'Trovato il', 'Pubblicato il', 'Condizione', 'Luogo', 'Etichette', 'Nota', 'Link'] as const;
const ITALIANO = parla('it');

export function righeDa(voci: Trovato[], T: Traduttore = ITALIANO): Cella[][] {
  return voci.map((t) => [
    t.titolo, t.prezzo === null ? null : t.prezzo / 100, t.valuta, NOME_FONTE[t.fonte as Fonte] ?? t.fonte, t.ricerche.map((r) => r.titolo).join(', '),
    T.tr(t.disponibilita === 'chiuso' || t.disponibilita === 'rimosso' ? 'Non più disponibile' : t.passo ? NOME_PASSO[t.passo] : NOME_STATO[t.stato]),
    t.priorita ? T.tr(NOME_PRIORITA[t.priorita as Priorita]) : '', new Date(t.trovatoIl), t.pubblicatoIl ? new Date(t.pubblicatoIl) : null,
    T.tr(t.condizione), t.luogo ?? '', t.tag.join(', '), t.nota ?? '', t.url,
  ]);
}

const due = (n: number): string => String(n).padStart(2, '0');
const quando = (d: Date, fuso: string): string => {
  const l = oraLocale(d, fuso);
  return `${l.anno}-${due(l.mese)}-${due(l.giorno)} ${due(l.ora)}:${due(l.minuto)}`;
};

/** Contro le formule nascoste: una cella di testo non deve iniziare con = + - @ (CSV injection). */
const innocuo = (s: string): string => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

export function csv(righe: Cella[][], fuso: string, T: Traduttore = ITALIANO): string {
  const cella = (v: Cella): string => {
    if (v === null) return '';
    if (typeof v === 'number') return v.toFixed(2).replace('.', ',');
    const s = v instanceof Date ? quando(v, fuso) : innocuo(v);
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // Il BOM fa capire a Excel che il file è UTF-8.
  return `\uFEFF${[INTESTAZIONI.map((i) => T.tr(i)), ...righe].map((r) => r.map(cella).join(';')).join('\r\n')}\r\n`;
}

// ── .xlsx ──────────────────────────────────────────────────────────────────────────────────────────────────

const xml = (s: string): string => s.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colonna = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : colonna(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

/** Le date di Excel: giorni dal 30/12/1899, nell'ora locale della persona. */
const seriale = (d: Date, fuso: string): number => {
  const l = oraLocale(d, fuso);
  return (Date.UTC(l.anno, l.mese - 1, l.giorno, l.ora, l.minuto) - Date.UTC(1899, 11, 30)) / 86_400_000;
};

function foglio(righe: Cella[][], fuso: string, T: Traduttore): string {
  const riga = (r: Cella[], n: number, testa: boolean): string => `<row r="${n}">${r.map((v, i) => {
    const ref = `${colonna(i)}${n}`;
    if (v === null) return '';
    if (typeof v === 'number') return `<c r="${ref}" s="1"><v>${v}</v></c>`;
    if (v instanceof Date) return `<c r="${ref}" s="2"><v>${seriale(v, fuso)}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${testa ? ' s="3"' : ''}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  }).join('')}</row>`;
  const larghezze = [60, 10, 8, 12, 28, 18, 22, 17, 17, 20, 20, 24, 40, 60];
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${larghezze.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${[riga(INTESTAZIONI.map((i) => T.tr(i)), 1, true), ...righe.map((r, i) => riga(r, i + 2, false))].join('')}</sheetData>
<autoFilter ref="A1:${colonna(INTESTAZIONI.length - 1)}${righe.length + 1}"/></worksheet>`;
}

const FILE_FISSI: Record<string, string> = {
  '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
  '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Annunci" sheetId="1" r:id="rId1"/></sheets>
<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Annunci!$A$1:$N$1</definedName></definedNames></workbook>`,
  'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  'xl/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
};

/** Un archivio ZIP con i file compressi (deflate): quello che serve a un .xlsx. */
export function zip(file: [string, Buffer][], data = new Date()): Buffer {
  const ora = ((data.getHours() << 11) | (data.getMinutes() << 5) | Math.floor(data.getSeconds() / 2)) & 0xffff;
  const giorno = (((data.getFullYear() - 1980) << 9) | ((data.getMonth() + 1) << 5) | data.getDate()) & 0xffff;
  const locali: Buffer[] = [];
  const centrali: Buffer[] = [];
  let posto = 0;
  for (const [nome, dati] of file) {
    const n = Buffer.from(nome, 'utf8');
    const compresso = deflateRawSync(dati);
    const crc = crc32(dati);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(0x0800, 6); l.writeUInt16LE(8, 8); l.writeUInt16LE(ora, 10); l.writeUInt16LE(giorno, 12);
    l.writeUInt32LE(crc, 14); l.writeUInt32LE(compresso.length, 18); l.writeUInt32LE(dati.length, 22); l.writeUInt16LE(n.length, 26); l.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(ora, 12); c.writeUInt16LE(giorno, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(compresso.length, 20); c.writeUInt32LE(dati.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(posto, 42);
    locali.push(l, n, compresso);
    centrali.push(c, n);
    posto += l.length + n.length + compresso.length;
  }
  const dimensione = centrali.reduce((s, b) => s + b.length, 0);
  const fine = Buffer.alloc(22);
  fine.writeUInt32LE(0x06054b50, 0); fine.writeUInt16LE(file.length, 8); fine.writeUInt16LE(file.length, 10); fine.writeUInt32LE(dimensione, 12); fine.writeUInt32LE(posto, 16);
  return Buffer.concat([...locali, ...centrali, fine]);
}

export function xlsx(righe: Cella[][], fuso: string, data = new Date(), T: Traduttore = ITALIANO): Buffer {
  return zip([...Object.entries(FILE_FISSI).map(([n, t]): [string, Buffer] => [n, Buffer.from(t, 'utf8')]), ['xl/worksheets/sheet1.xml', Buffer.from(foglio(righe, fuso, T), 'utf8')]], data);
}

/** Per chi li vuole usare in un altro programma: importi in centesimi, date in UTC. */
export const json = (voci: Trovato[], quando: Date): string => JSON.stringify({
  formato: 'scoutly-annunci', schema: 1, quando: quando.toISOString(),
  voci: voci.map((t) => ({
    titolo: t.titolo, url: t.url, marketplace: t.fonte, prezzoCentesimi: t.prezzo, valuta: t.valuta, ricerche: t.ricerche.map((r) => r.titolo), stato: t.passo ?? t.stato, disponibilita: t.disponibilita, priorita: t.priorita,
    trovatoIl: new Date(t.trovatoIl).toISOString(), pubblicatoIl: t.pubblicatoIl ? new Date(t.pubblicatoIl).toISOString() : null, condizione: t.condizione, luogo: t.luogo, etichette: t.tag, nota: t.nota,
  })),
}, null, 2);
