// Lo stesso oggetto con nomi diversi: «PlayStation 5», «PS5», «Playstation cinque», «Sony PS5». Un vocabolario scritto a mano, non un modello:
// si legge, si corregge, e la ricerca dice sempre quali nomi sta usando. La prima voce di ogni gruppo è quella che si scrive di più negli annunci.

import { parole } from './testo.ts';

const GRUPPI: readonly (readonly string[])[] = [
  // Console
  ['ps5', 'playstation 5', 'play station 5', 'playstation cinque', 'sony ps5', 'sony playstation 5', 'play 5'], ['ps4', 'playstation 4', 'play station 4', 'playstation quattro', 'sony ps4', 'sony playstation 4', 'play 4'],
  ['ps3', 'playstation 3', 'play station 3', 'playstation tre', 'sony ps3', 'play 3'], ['ps2', 'playstation 2', 'play station 2', 'playstation due', 'sony ps2', 'play 2'], ['ps1', 'playstation 1', 'psx', 'psone', 'ps one', 'playstation uno'],
  ['ps vita', 'playstation vita', 'psvita'], ['psp', 'playstation portable'], ['xbox series x', 'xsx'], ['xbox series s', 'xss'], ['xbox 360', 'x360'],
  ['nintendo switch 2', 'switch 2'], ['nintendo switch oled', 'switch oled', 'nintendo switch modello oled'], ['nintendo switch lite', 'switch lite'], ['nintendo 64', 'n64'], ['super nintendo', 'snes', 'super nes'], ['nintendo 3ds', '3ds'],
  ['game boy advance', 'gameboy advance', 'gba'], ['game boy color', 'gameboy color', 'gbc'], ['game boy', 'gameboy'], ['gamecube', 'game cube', 'nintendo gamecube'], ['mega drive', 'megadrive', 'sega mega drive', 'sega genesis'], ['nintendo wii u', 'wii u'],
  // Informatica e telefoni
  ['macbook pro', 'mac book pro', 'mbp'], ['macbook air', 'mac book air'], ['apple watch', 'iwatch', 'i watch'], ['airpods', 'air pods'], ['hard disk', 'hard drive', 'hdd', 'disco rigido'], ['scheda video', 'scheda grafica', 'gpu'], ['scheda madre', 'motherboard'],
  ['pc portatile', 'computer portatile', 'notebook', 'laptop'], ['cuffie bluetooth', 'cuffie wireless', 'cuffie senza fili'],
  // Scarpe e abbigliamento
  ['nike air force 1', 'air force 1', 'air force one', 'af1'], ['nike dunk low', 'dunk low'], ['nike air max 90', 'air max 90', 'am90'], ['nike air max 97', 'air max 97', 'am97'], ['air jordan 1', 'jordan 1', 'nike jordan 1', 'nike air jordan 1', 'aj1'], ['air jordan 4', 'jordan 4', 'nike jordan 4', 'aj4'],
  ['new balance 550', 'nb 550'], ['new balance 2002r', 'nb 2002r'], ['yeezy 350', 'adidas yeezy 350', 'yeezy boost 350'], ['dr martens', 'doc martens', 'dottor martens'], ['the north face', 'north face', 'tnf'],
  // Giochi, carte, collezioni
  ['d&d', 'dungeons & dragons', 'dungeons and dragons', 'dnd'], ['magic the gathering', 'mtg', 'magic l\'adunanza'], ['warhammer 40k', 'warhammer 40000', 'wh40k', 'w40k'], ['yu-gi-oh', 'yugioh'], ['carte pokemon', 'pokemon cards', 'pokemon tcg', 'cartes pokemon', 'pokemon karten'],
  ['le case della follia', 'mansions of madness', 'villen des wahnsinns'], ['ticket to ride', 'zug um zug', 'les aventuriers du rail'], ['i coloni di catan', 'coloni di catan', 'catan', 'settlers of catan', 'die siedler von catan'], ['sette meraviglie', '7 wonders'], ['terraforming mars', 'terra mystica marte'],
  ['il signore degli anelli', 'the lord of the rings', 'lotr', 'le seigneur des anneaux'], ['guerre stellari', 'star wars'],
  // Foto e casa
  ['canon eos', 'canon'], ['fujifilm', 'fuji'], ['sony alpha 7 iii', 'sony a7 iii', 'a7 iii', 'a7iii'], ['sony alpha 7 iv', 'sony a7 iv', 'a7 iv', 'a7iv'], ['macchina fotografica', 'fotocamera', 'camera digitale'],
  ['bimby tm6', 'thermomix tm6', 'tm6'], ['bimby tm5', 'thermomix tm5', 'tm5'], ['bimby', 'thermomix'], ['bici', 'bicicletta'], ['mountain bike', 'mtb'], ['bici elettrica', 'bicicletta elettrica', 'ebike', 'e-bike'], ['monopattino', 'monopattino elettrico'],
];
/** Gruppi troppo larghi per cercare un nome in più sul marketplace: servono solo a riconoscere un titolo. */
const SOLO_CONFRONTO = new Set(['canon eos', 'fujifilm', 'bici', 'game boy']);

type Voce = { p: string[]; gruppo: readonly string[] };
const voci: Voce[] = GRUPPI.flatMap((g) => g.map((v) => ({ p: parole(v), gruppo: g }))).sort((a, b) => b.p.length - a.p.length || b.p.join('').length - a.p.join('').length);

/** «rtx 3080» e «geforce rtx 3080»: la regola vale per tutte le schede, senza scriverle una per una. */
function schedaVideo(p: string[]): string[] | null {
  const i = p.findIndex((x) => x === 'rtx' || x === 'gtx');
  if (i < 0 || !/^\d{3,4}$/.test(p[i + 1] ?? '')) return null;
  const nucleo = p.slice(i);
  return [nucleo.join(' '), `geforce ${nucleo.join(' ')}`, `nvidia ${nucleo.join(' ')}`, `nvidia geforce ${nucleo.join(' ')}`];
}

/** Dove sta la voce dentro il nome, confrontando anche le parole unite («play station5»). */
function dove(p: string[], voce: string[]): { da: number; a: number } | null {
  const unita = voce.join('');
  for (let i = 0; i < p.length; i++) {
    let insieme = '';
    for (let j = i; j < p.length && insieme.length < unita.length; j++) { insieme += p[j]; if (insieme === unita) return { da: i, a: j }; }
  }
  return null;
}

/** Gli altri modi di chiamare lo stesso oggetto, il più usato per primo. Vuoto se il nome non è nel vocabolario. */
export function equivalenti(nome: string, massimo = 6): string[] {
  const p = parole(nome);
  if (!p.length) return [];
  const mio = p.join('');
  const fuori: string[] = [];
  const aggiungi = (x: string): void => { const k = parole(x).join(''); if (k && k !== mio && !fuori.some((f) => parole(f).join('') === k)) fuori.push(x); };
  const scheda = schedaVideo(p);
  if (scheda) scheda.forEach(aggiungi);
  for (const v of voci) {
    const d = dove(p, v.p);
    if (!d) continue;
    // «PS5» dentro «PS5 Slim» resta: cambia solo il pezzo riconosciuto. Il gruppo più lungo vince, gli altri non si mescolano.
    for (const altra of v.gruppo) aggiungi([...p.slice(0, d.da), altra, ...p.slice(d.a + 1)].join(' '));
    break;
  }
  return fuori.slice(0, massimo);
}

/** Il nome in più con cui conviene cercare anche sul marketplace: uno solo, perché ogni nome è una pagina da leggere a ogni giro. */
export function daCercareAnche(nome: string): string | null {
  const p = parole(nome);
  const v = voci.find((x) => dove(p, x.p));
  if (v && SOLO_CONFRONTO.has(v.gruppo[0]!)) return null;
  const altri = equivalenti(nome);
  // Vinted, eBay e Subito cercano tutte le parole: un nome che contiene già tutte quelle dell'altro non trova niente di nuovo.
  return altri.find((a) => { const q = new Set(parole(a)); return !p.every((x) => q.has(x)) && !parole(a).every((x) => p.includes(x)); }) ?? altri.find((a) => parole(a).length < p.length && !p.every((x) => parole(a).includes(x))) ?? null;
}
