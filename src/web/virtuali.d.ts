// I dizionari delle lingue: li costruisce Vite dalle tabelle di src/condiviso/lingue (vedi vite.config.ts).
declare module 'virtual:lingua-en' { const d: Readonly<Record<string, string>>; export default d; }
declare module 'virtual:lingua-fr' { const d: Readonly<Record<string, string>>; export default d; }
declare module 'virtual:lingua-de' { const d: Readonly<Record<string, string>>; export default d; }
