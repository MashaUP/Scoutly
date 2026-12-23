// Le traduzioni: raccoglie dal codice ogni frase mostrata a chi usa Scoutly e controlla che le tabelle le abbiano tutte, in tutte le lingue.
//   node scripts/lingue.mjs            controllo (si ferma se manca qualcosa)
//   node scripts/lingue.mjs mancano    solo l'elenco delle frasi senza traduzione, una per riga
//   node scripts/lingue.mjs sospetti   frasi nell'interfaccia che non passano dalle funzioni di traduzione
//   node scripts/lingue.mjs inutili    righe delle tabelle che nessuno usa più

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { DEL_SERVER, TUTTE } from '../src/condiviso/lingue/indice.ts';

const RADICE = join(import.meta.dirname, '..');
const file = [];
(function giro(c) {
  for (const n of readdirSync(c)) {
    const p = join(c, n);
    if (statSync(p).isDirectory()) { if (!['lingue', 'guide', 'legali'].includes(n)) giro(p); } else if (/\.tsx?$/.test(n) && !n.endsWith('.d.ts')) file.push(p);
  }
})(join(RADICE, 'src'));

/** Somiglia a una frase per persone? */
const umano = (s) => /\p{L}{2,}/u.test(s) && (/\p{L}[\p{L}'’«»,.:;!?%()]*\s+\S*[\p{L}\d«{]/u.test(s) || /^[\p{Lu}«][\p{L}\p{M}'’ ]{2,}[….:!?]?$/u.test(s) || /[àèéìòù]/.test(s));
const SQL = /^\s*(?:select|insert|update|delete|with|alter|create|coalesce|case|exists|count|and|or|from|where|on conflict|order by)\b/i;
/** Pezzi di interrogazioni («r.salvato_il is not null»), metodi e intestazioni HTTP, nomi delle azioni nel registro del pannello («copie: fatta»). */
const NON_FRASE = /\b(?:is (?:not )?null|ilike|percentile_cont|nulls last|desc|asc)\b|::\w|^[^\p{L}]*[a-z]\.[a-z_"]+[ ,]|<> '|^(?:GET|POST|PUT|PATCH|DELETE) \/|^[a-z ]+: [a-zàèéìòù ]+$|^Errore[A-Z]\w+$|max-age=|^openid |coalesce\(|no-store|^Basic |\(\?:|^User-agent|^servizi: |^offset |^not a\.|<code>|<a href=|'(?:self|none)'|^NOT \{|\}\/alert$/u;
const TECNICO = /^(?:https?:|\/|[\w.-]+@|[A-Z_]+$|[\w-]+=|<|#|\.)|(?:;\s*$|;(?=[^\s])|\}\s*$)|'(?:self|none)'|charset=|filename=|^[a-z-]+\/[a-z0-9.+-]+/;
/** Classi di stile («chip chip-attesa») e condizioni CSS. */
const CLASSI = /^[a-z]+(?:-[a-z]+)*(?: [a-z]+(?:-[a-z{}0-9]+)*)+$|^\(prefers-/;
const TRADUCE = new Set(['tx', 'ric', 'k', 't']);
const CONTA = new Set(['nx', 'quanti']);
/** Chiamate il cui testo resta tecnico: registro, database, interfacce del browser. */
const NON_MOSTRA = new Set(['scrivi', 'annota', 'annotaGestione', 'q', 'uno', 'log', 'error', 'querySelector', 'querySelectorAll', 'test', 'exec', 'replace', 'split', 'join', 'includes', 'startsWith', 'header', 'set', 'get', 'fetch', 'api', 'useDati', 'RegExp', 'createHmac', 'update', 'hkdfSync', 'aggiorna', 'matches', 'closest']);

const chiaveDi = (n) => {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
  if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join('');
  return null;
};
/** Le frasi dentro un argomento, anche se è una scelta (`a ? 'uno' : 'due'`). */
const frasiDi = (n) => {
  const c = chiaveDi(n);
  if (c !== null) return [c];
  if (ts.isConditionalExpression(n)) return [...frasiDi(n.whenTrue), ...frasiDi(n.whenFalse)];
  if (ts.isBinaryExpression(n) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(n.operatorToken.kind)) return [...frasiDi(n.left), ...frasiDi(n.right)];
  if (ts.isParenthesizedExpression(n)) return frasiDi(n.expression);
  return [];
};

const esclusi = new Set(readFileSync(join(RADICE, 'scripts/lingue-tecniche.txt'), 'utf8').split('\n').map((r) => r.trim()).filter((r) => r && !r.startsWith('#')));
const usate = new Map();
/** Un testo per persone scritto dentro un'interrogazione: «set motivo = 'Raggiunto il numero di letture di oggi'». */
const dentroSql = (sql, dove) => { for (const [, t] of sql.matchAll(/'([A-ZÀÈÉ«][^']*? [^']*)'/g)) segna(t, dove); };
const sospetti = [];
const segna = (chiave, dove) => { const c = chiave.trim(); if (c && /\p{L}{2,}/u.test(c)) usate.set(c, [...(usate.get(c) ?? []), dove]); };

for (const f of file) {
  const nome = relative(RADICE, f).replace(/\\/g, '/');
  const src = readFileSync(f, 'utf8');
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const web = nome.startsWith('src/web/');
  const riga = (n) => `${nome}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
  // «lingue: …» in un commento sulla riga, o su quella prima di una costante, dice perché quel testo non si traduce (esempi, istruzioni per un programma).
  const inizi = sf.getLineStarts();
  const esente = (n) => { const l = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line; return /\/\/ lingue: /.test(src.slice(inizi[l], inizi[l + 1])) || (l > 0 && /^\s*\/\/ lingue: /.test(src.slice(inizi[l - 1], inizi[l]))); };
  // Gli elenchi di parole (sinonimi, lessico, province) servono a confrontare titoli e non si mostrano: lì contano solo le frasi passate a `t`.
  const parole = !web && /\/(?:lingua|registro|config|cifra|sinonimi|lessico|luoghi)\.ts$/.test(nome);
  const guarda = (n, mostra) => {
    if (ts.isVariableStatement(n) && esente(n)) return;
    if (ts.isImportDeclaration(n) || ts.isTypeNode(n) || ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n)) return;
    if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
      const chi = n.expression.getText(sf).split('.').pop();
      const a = n.arguments ?? [];
      if (TRADUCE.has(chi) && a[0]) { for (const c of frasiDi(a[0])) segna(c, riga(n)); a.slice(1).forEach((x) => guarda(x, mostra)); if (!frasiDi(a[0]).length) guarda(a[0], mostra); return; }
      if (CONTA.has(chi)) { for (const x of a.slice(1, 3)) for (const c of frasiDi(x)) segna(c.includes('{0}') ? c : `{0} ${c}`, riga(n)); a.forEach((x, i) => { if (i === 0 || i > 2) guarda(x, mostra); }); return; }
      if (NON_MOSTRA.has(chi)) { guarda(n.expression, mostra); a.forEach((x) => { const c = chiaveDi(x); if (c === null) guarda(x, mostra); else if (SQL.test(c)) dentroSql(c, riga(n)); }); return; }
    }
    if (ts.isJsxText(n)) { const t = n.text.replace(/\s+/g, ' ').trim(); if (/\p{L}{2,}/u.test(t) && !esclusi.has(t) && !esente(n)) sospetti.push(`${riga(n)}  ${t.slice(0, 120)}`); return; }
    if (ts.isJsxAttribute(n)) {
      const a = n.name.getText(sf);
      if (['className', 'd', 'viewBox', 'style', 'href', 'id', 'key', 'inputMode', 'autoComplete', 'rel', 'pattern', 'transform', 'points'].includes(a)) return;
    }
    if (ts.isBinaryExpression(n) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(n.operatorToken.kind)) { for (const x of [n.left, n.right]) if (chiaveDi(x) === null) guarda(x, mostra); return; }
    if (ts.isCaseClause(n)) { n.statements.forEach((x) => guarda(x, mostra)); return; }
    const c = chiaveDi(n);
    if (c !== null) {
      const t = c.trim();
      if (!parole && umano(t.replace(/\{\d+\}/g, 'x')) && /\p{L}{3,}/u.test(t.replace(/\{\d+\}/g, '')) && !SQL.test(t) && !NON_FRASE.test(t) && !TECNICO.test(t.replace(/\{\d+\}/g, 'x'))) {
        if (esente(n)) return;
        if (web) { if (!esclusi.has(t) && !CLASSI.test(t)) sospetti.push(`${riga(n)}  ${t.slice(0, 140)}`); } else segna(t, riga(n));
      }
      if (ts.isTemplateExpression(n)) n.templateSpans.forEach((s) => guarda(s.expression, mostra));
      return;
    }
    n.forEachChild((x) => guarda(x, mostra));
  };
  // Dal server e dal codice comune arrivano frasi già composte: si raccolgono tutte quelle che somigliano a un testo per persone.
  guarda(sf, true);
}

const tabella = new Map(TUTTE.map((r) => [r[0], r]));
const mancano = [...usate].filter(([c]) => !tabella.has(c) && !esclusi.has(c));
const vuote = TUTTE.filter((r) => r.length !== 4 || r.some((x) => typeof x !== 'string' || !x.trim()));
const segni = (s) => (s.match(/\{\d+\}|<\/?\d+\/?>/g) ?? []).sort().join();
const storte = TUTTE.filter((r) => r.slice(1).some((x) => segni(x) !== segni(r[0])));
const doppie = TUTTE.map((r) => r[0]).filter((c, i, a) => a.indexOf(c) !== i);

/** Gli elenchi, senza controllo. */
const ELENCHI = {
  mancano: () => mancano.map(([c, d]) => (process.argv[3] ? `${d[0]}\t${c}` : c)).join('\n'),
  sospetti: () => sospetti.join('\n'),
  inutili: () => [...tabella.keys()].filter((c) => !usate.has(c)).join('\n'),
  dove: () => JSON.stringify(Object.fromEntries([...usate].map(([c, d]) => [c, [...new Set(d.map((x) => x.replace(/:\d+$/, '')))]]))),
};
const comando = process.argv[2];
if (comando && ELENCHI[comando]) console.log(ELENCHI[comando]());
else {
  // Una frase usata anche dall'interfaccia non può stare tra quelle solo del server: il browser non l'avrebbe.
  const delServer = new Set(DEL_SERVER.map((r) => r[0]));
  const fuoriPosto = [...usate].filter(([c, d]) => delServer.has(c) && d.some((x) => x.startsWith('src/web/') || x.startsWith('src/condiviso/')));
  const guai = [
    ...mancano.map(([c, d]) => `${d[0]}: manca la traduzione di «${c.slice(0, 100)}»`), ...vuote.map((r) => `riga incompleta: «${r[0]}»`),
    ...storte.map((r) => `segnaposto diversi: «${r[0].slice(0, 100)}»`), ...doppie.map((c) => `frase doppia: «${c.slice(0, 100)}»`),
    ...fuoriPosto.map(([c, d]) => `${d.find((x) => !x.startsWith('src/server/'))}: «${c.slice(0, 100)}» è solo nella tabella del server`),
    ...sospetti.map((s) => `testo fuori dalle traduzioni: ${s}`),
  ];
  if (guai.length) { console.error(`✖ ${guai.length} problemi nelle traduzioni:\n${guai.slice(0, 40).map((g) => `  - ${g}`).join('\n')}${guai.length > 40 ? `\n  …e altri ${guai.length - 40}` : ''}`); process.exitCode = 1; }
  else console.log(`✔ Traduzioni: ${TUTTE.length} frasi in inglese, francese e tedesco, nessuna mancante`);
}
