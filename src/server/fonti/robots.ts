// robots.txt: Scoutly legge solo quello che il sito lascia aprire ai programmi. Regole di RFC 9309.

type Regola = { permesso: boolean; percorso: string };

const aRegola = (percorso: string): RegExp => new RegExp(`^${percorso.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$$/, '$')}`);

/** Il percorso (con i parametri) è permesso al programma `agente`? */
export function robotsPermette(testo: string, agente: string, percorso: string): boolean {
  const gruppi: { agenti: string[]; regole: Regola[] }[] = [];
  let corrente: { agenti: string[]; regole: Regola[] } | null = null;
  let inTesta = false;
  for (const riga of testo.split(/\r?\n/)) {
    const m = riga.replace(/#.*$/, '').match(/^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    const campo = m[1]!.toLowerCase();
    const valore = m[2]!;
    if (campo === 'user-agent') {
      if (!corrente || !inTesta) { corrente = { agenti: [], regole: [] }; gruppi.push(corrente); }
      corrente.agenti.push(valore.toLowerCase());
      inTesta = true;
    } else if (campo === 'allow' || campo === 'disallow') {
      inTesta = false;
      if (corrente && valore) corrente.regole.push({ permesso: campo === 'allow', percorso: valore });
    } else inTesta = false;
  }
  const mio = agente.toLowerCase();
  const miei = gruppi.filter((g) => g.agenti.some((a) => a !== '*' && mio.startsWith(a)));
  const regole = (miei.length ? miei : gruppi.filter((g) => g.agenti.includes('*'))).flatMap((g) => g.regole);
  // Vince la regola più lunga; a parità vince il permesso.
  const valide = regole.filter((r) => aRegola(r.percorso).test(percorso)).sort((a, b) => b.percorso.length - a.percorso.length || Number(b.permesso) - Number(a.permesso));
  return valide[0]?.permesso ?? true;
}
