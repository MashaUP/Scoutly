import '@fontsource-variable/figtree';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { ConMessaggi } from './componenti/base.tsx';
import { Confine } from './componenti/confine.tsx';
import { linguaIniziale, mettiLingua } from './lingua.ts';
import { mettiTema, temaRicordato } from './tema.ts';
import './stile.css';

mettiTema(temaRicordato());
const radice = createRoot(document.getElementById('radice')!);
const mostra = (): void => radice.render(<StrictMode><Confine dove="pagina"><ConMessaggi><App /></ConMessaggi></Confine></StrictMode>);
// La lingua si carica prima di disegnare, così non si vede l'italiano per un attimo. Se il file non arriva, si va avanti in italiano.
mettiLingua(linguaIniziale()).then(mostra, mostra);
