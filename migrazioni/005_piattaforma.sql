-- Scoutly 0.7.0: ruoli, pannello, circuiti, cestino, centro notifiche, supporto, copie. Solo aggiunte e vincoli più larghi:
-- chi aggiorna non perde niente, e se si torna alla 0.6.0 quella continua a funzionare su questo schema (vedi docs/RELEASE.md).

-- ── Persone ────────────────────────────────────────────────────────────────────────────────────────────────────
alter table utenti drop constraint if exists utenti_ruolo_check;
alter table utenti add constraint utenti_ruolo_check check (ruolo in ('utente', 'moderatore', 'gestore'));
-- Il ruolo dato dal pannello. Vuoto: decide solo l'elenco nelle variabili d'ambiente, come prima.
alter table utenti add column ruolo_scelto text check (ruolo_scelto in ('utente', 'moderatore', 'gestore'));
-- Vuota: la lingua del browser. Una scelta vale su tutti i dispositivi.
alter table utenti add column lingua text check (lingua in ('it', 'en', 'fr', 'de'));
alter table utenti add column tema text not null default 'sistema' check (tema in ('sistema', 'chiaro', 'scuro'));
-- Riquadri della dashboard, elenco compatto: preferenze dell'interfaccia, sincronizzate.
alter table utenti add column aspetto jsonb not null default '{}';
-- Avvio guidato: passi fatti, saltato, da riprendere.
alter table utenti add column avvio jsonb not null default '{}';
-- Chi usa già Scoutly non deve rifare l'avvio guidato: lo può riprendere quando vuole dalle guide.
update utenti u set avvio = jsonb_build_object('visita', null, 'finitoIl', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) where exists (select 1 from ricerche r where r.utente_id = u.id);
alter table utenti add column sospeso_il timestamptz;
alter table utenti add column sospeso_motivo text;
-- Conto nel cestino: da quando. Dopo il periodo di ripensamento sparisce davvero.
alter table utenti add column cestinato_il timestamptz;
alter table utenti add column attivo boolean generated always as (sospeso_il is null and cestinato_il is null) stored;
-- Verifica in due passaggi: il segreto è cifrato, i codici di riserva sono impronte.
alter table utenti add column totp_segreto text;
alter table utenti add column totp_attivo_il timestamptz;
alter table utenti add column totp_ultimo bigint;
alter table utenti add column totp_riserva text[] not null default '{}';
-- Quanti messaggi al massimo: oltre, un riepilogo solo.
alter table utenti add column avvisi_giro smallint not null default 5 check (avvisi_giro between 1 and 20);
alter table utenti add column avvisi_ora smallint not null default 30 check (avvisi_ora between 5 and 120);
alter table utenti add column cadenza text not null default 'subito' check (cadenza in ('subito', 'ora', 'tre_ore', 'giorno'));
alter table utenti add column solo_occasioni boolean not null default false;
-- Piani futuri: oggi sono tutti «free», con i limiti di sempre.
alter table utenti add column piano text not null default 'free' check (piano in ('free', 'pro', 'premium'));
alter table utenti add column piano_fino timestamptz;
create index on utenti (ultimo_accesso);

alter table sessioni add column id uuid not null default gen_random_uuid();
alter table sessioni add column dispositivo text not null default '';
-- Quando questa sessione ha superato la verifica in due passaggi.
alter table sessioni add column verificata_il timestamptz;
create unique index on sessioni (id);

-- ── Marketplace: circuito e interruttore ──────────────────────────────────────────────────────────────────────
alter table fonti add column circuito text not null default 'chiuso' check (circuito in ('chiuso', 'aperto', 'semiaperto'));
-- Quante volte di fila il circuito si è aperto senza una lettura riuscita in mezzo: ogni volta la sospensione raddoppia.
alter table fonti add column aperture int not null default 0;
alter table fonti add column aperto_il timestamptz;
alter table fonti add column ultimo_errore text;
alter table fonti add column ultimo_errore_il timestamptz;
-- L'interruttore di chi gestisce: resta anche dopo un riavvio o un aggiornamento.
alter table fonti add column sospesa_il timestamptz;
alter table fonti add column sospesa_motivo text;
update fonti set circuito = 'aperto', aperto_il = coalesce(ultima_lettura, now()), aperture = 1, ultimo_errore = motivo, ultimo_errore_il = coalesce(ultima_lettura, now()) where stato in ('ferma', 'manuale');
-- Chi era fermo «finché qualcuno non lo riaccende a mano» adesso riprova da solo, con una lettura sola. Le chiavi sbagliate no: aspettano chiavi nuove.
update fonti set stato = 'ferma', aperture = 3, fino_a = now() + interval '12 hours' where stato = 'manuale' and not (dati ? 'autenticazione');

-- Chi sta lavorando adesso: un affitto con scadenza. Durante un deploy due contenitori non leggono insieme.
create table turni (
  nome text primary key,
  processo text not null,
  preso_il timestamptz not null default now(),
  fino_a timestamptz not null
);

-- ── Ricerche ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Nel cestino la ricerca è in pausa: chi torna alla 0.6.0 la ritrova ferma, non persa.
alter table ricerche add column cestinata_il timestamptz;
-- Com'era prima di finire nel cestino: riprendendola torna attiva, se lo era.
alter table ricerche add column cestinata_da text check (cestinata_da in ('attiva', 'pausa'));
alter table ricerche add column archiviata_il timestamptz;
alter table ricerche add column preferita boolean not null default false;
-- 1 alta, 0 normale, -1 bassa: chi guardare prima, e chi avvisare subito.
alter table ricerche add column priorita smallint not null default 0 check (priorita between -1 and 1);
-- Vuoto: come le altre ricerche della persona.
alter table ricerche add column avvisa_se text check (avvisa_se in ('tutti', 'occasioni'));
-- «seguiti»: il contenitore degli annunci seguiti da un link o rimasti da ricerche eliminate. Non si vede tra le ricerche.
alter table ricerche add column speciale text check (speciale in ('seguiti'));
create unique index on ricerche (utente_id) where speciale = 'seguiti';
-- Ricerche in comune: copie collegate, con le stesse regole. Risultati e avvisi restano di ognuno.
alter table ricerche add column collabora_id uuid;
alter table ricerche add column collabora_ruolo text check (collabora_ruolo in ('proprietario', 'editore', 'lettore'));
create index on ricerche (collabora_id) where collabora_id is not null;
create index on ricerche (cestinata_il) where cestinata_il is not null;
alter table ricerche_modifiche add column chi text;

-- ── Annunci ───────────────────────────────────────────────────────────────────────────────────────────────────
-- L'ultima volta che la pagina non ha risposto: non vuol dire venduto.
alter table annunci add column irraggiungibile_il timestamptz;
-- Cosa è cambiato in un annuncio (i prezzi stanno in prezzi_annunci). eBay escluso, come per i prezzi.
create table modifiche_annunci (
  id bigint generated always as identity primary key,
  annuncio_id uuid not null references annunci on delete cascade,
  quando timestamptz not null default now(),
  cosa text not null check (cosa in ('titolo', 'descrizione', 'foto', 'disponibilita')),
  prima text,
  dopo text
);
create index on modifiche_annunci (annuncio_id, quando desc);

alter table riscontri add column nota text;
-- A che punto è la persona con questo annuncio. «Acquistato» e «scartato» restano nelle colonne di prima.
alter table riscontri add column passo text check (passo in ('da_valutare', 'contattato'));
alter table riscontri add column archiviato_il timestamptz;
-- Nascosto insieme alla sua ricerca, finché questa sta nel cestino.
alter table riscontri add column nascosto_il timestamptz;
-- Il prezzo quando è stato salvato: per dire quanto è sceso da allora.
alter table riscontri add column prezzo_salvato int;
create index on riscontri (utente_id, annuncio_id);
create index on riscontri (annuncio_id);
create index on riscontri (utente_id) where visto_il is null and not iniziale and esito = 'avviso';

-- Quello che si vede: senza cestino. Le letture dell'app passano da qui.
create view riscontri_vivi as select * from riscontri where nascosto_il is null;
create view ricerche_vive as select * from ricerche where cestinata_il is null and speciale is null;

-- ── Eventi, consegne, centro notifiche ────────────────────────────────────────────────────────────────────────
-- Un fatto per persona, ricerca, annuncio e tipo: scritto nella stessa transazione dell'annuncio. Solo un fatto nuovo mette in fila avvisi.
create table eventi (
  id bigint generated always as identity primary key,
  utente_id uuid not null references utenti on delete cascade,
  ricerca_id uuid not null references ricerche on delete cascade,
  annuncio_id uuid not null references annunci on delete cascade,
  tipo text not null,
  quando timestamptz not null default now(),
  unique (utente_id, ricerca_id, annuncio_id, tipo)
);
create index on eventi (utente_id, quando desc);
create index on eventi (annuncio_id);
create index on eventi (ricerca_id);

-- Ogni messaggio partito o non partito: serve al limite orario, ai numeri del pannello e alla diagnostica. Niente testo.
create table invii (
  id bigint generated always as identity primary key,
  utente_id uuid not null references utenti on delete cascade,
  canale_id uuid references canali on delete set null,
  tipo text not null,
  forma text not null check (forma in ('singolo', 'riepilogo', 'urgente', 'prova', 'sistema')),
  quanti int not null default 1,
  bene boolean not null,
  errore text,
  quando timestamptz not null default now()
);
create index on invii (canale_id, quando desc);
create index on invii (quando);

-- Avvisi che non si possono più recuperare da soli: quando sono falliti, e se qualcuno li ha già messi da parte.
alter table avvisi add column fallito_il timestamptz;
alter table avvisi add column archiviato_il timestamptz;
update avvisi set fallito_il = creato_il where stato = 'fallito';
-- Le email messe in fila su un server che non può spedire non erano avvisi persi: gli annunci sono in Alert.
update avvisi set archiviato_il = now() where stato = 'fallito' and errore like '%invio di email è chiuso%';
create index on avvisi (stato, creato_il) where stato = 'fallito';

alter table canali drop constraint if exists canali_tipo_check;
alter table canali add constraint canali_tipo_check check (tipo in ('email', 'telegram', 'gruppo', 'browser', 'whatsapp'));

create table notifiche (
  id uuid primary key default gen_random_uuid(),
  utente_id uuid not null references utenti on delete cascade,
  tipo text not null check (tipo in ('annunci', 'ribasso', 'non_disponibile', 'modifica', 'errore', 'collegamento', 'aggiornamento', 'comunicazione', 'manutenzione', 'supporto', 'condivisione')),
  -- Una notifica per fatto: la stessa chiave non si scrive due volte, nemmeno dopo un riavvio.
  chiave text not null,
  -- La frase in italiano con i segnaposto; si traduce quando si mostra.
  testo text not null,
  valori jsonb not null default '[]',
  url text,
  creata_il timestamptz not null default now(),
  letta_il timestamptz,
  archiviata_il timestamptz,
  unique (utente_id, chiave)
);
create index on notifiche (utente_id, creata_il desc);
create index on notifiche (utente_id) where letta_il is null and archiviata_il is null;

-- Quello che una persona ha chiuso con la X, e quando: un avviso torna solo per fatti successivi.
create table chiusure (
  utente_id uuid not null references utenti on delete cascade,
  cosa text not null,
  quando timestamptz not null default now(),
  primary key (utente_id, cosa)
);

-- ── Pannello ──────────────────────────────────────────────────────────────────────────────────────────────────
create table bandierine (
  nome text primary key,
  accesa boolean not null,
  cambiata_il timestamptz not null default now(),
  cambiata_da uuid references utenti on delete set null
);

-- Chi ha fatto cosa dal pannello. Non si modifica e non si cancella dal pannello.
create table registro_gestione (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  chi uuid references utenti on delete set null,
  ruolo text not null,
  azione text not null,
  oggetto text,
  dettagli jsonb not null default '{}',
  richiesta text
);
create index on registro_gestione (quando desc);

create table comunicazioni (
  id uuid primary key default gen_random_uuid(),
  tono text not null default 'info' check (tono in ('info', 'attenzione', 'problema')),
  titolo text not null,
  testo text not null default '',
  url text,
  -- {"tipo":"tutti"} | {"tipo":"ruolo","ruolo":…} | {"tipo":"fonte","fonte":…} | {"tipo":"canale","canale":…} | {"tipo":"persone","persone":[…]}
  destinatari jsonb not null default '{"tipo":"tutti"}',
  banner boolean not null default true,
  notifica boolean not null default false,
  dal timestamptz not null default now(),
  al timestamptz,
  creata_il timestamptz not null default now(),
  creata_da uuid references utenti on delete set null,
  notificata_il timestamptz,
  ritirata_il timestamptz
);

create table manutenzioni (
  id uuid primary key default gen_random_uuid(),
  titolo text not null,
  testo text not null default '',
  inizio timestamptz not null,
  durata_min int not null check (durata_min between 5 and 2880),
  -- avviso: Scoutly resta aperto; sola_lettura: si guarda ma non si modifica; chiuso: pagina di manutenzione.
  modo text not null default 'chiuso' check (modo in ('avviso', 'sola_lettura', 'chiuso')),
  preavviso_ore int not null default 24 check (preavviso_ore between 0 and 336),
  stato text not null default 'bozza' check (stato in ('bozza', 'pubblicata', 'annullata')),
  avvisata_il timestamptz,
  conclusa_il timestamptz,
  creata_il timestamptz not null default now(),
  modificata_il timestamptz not null default now(),
  creata_da uuid references utenti on delete set null
);

create table versioni (
  versione text primary key,
  installata_il timestamptz not null default now(),
  avviata_il timestamptz not null default now(),
  avvii int not null default 1
);

-- ── Supporto ──────────────────────────────────────────────────────────────────────────────────────────────────
create table segnalazioni (
  id uuid primary key default gen_random_uuid(),
  codice text not null unique,
  utente_id uuid not null references utenti on delete cascade,
  categoria text not null,
  titolo text not null,
  testo text not null,
  stato text not null default 'ricevuta' check (stato in ('ricevuta', 'in_lavorazione', 'in_attesa', 'risolta', 'chiusa')),
  priorita text not null default 'normale' check (priorita in ('bassa', 'normale', 'alta', 'urgente')),
  versione text not null,
  diagnostica jsonb,
  immagine bytea,
  immagine_tipo text,
  creata_il timestamptz not null default now(),
  aggiornata_il timestamptz not null default now(),
  chiusa_il timestamptz
);
create index on segnalazioni (utente_id, creata_il desc);
create index on segnalazioni (stato, aggiornata_il desc);

create table segnalazioni_messaggi (
  id bigint generated always as identity primary key,
  segnalazione_id uuid not null references segnalazioni on delete cascade,
  quando timestamptz not null default now(),
  da text not null check (da in ('persona', 'gestione', 'sistema')),
  autore uuid references utenti on delete set null,
  testo text not null default '',
  stato text
);
create index on segnalazioni_messaggi (segnalazione_id, quando);

-- ── Condivisioni ──────────────────────────────────────────────────────────────────────────────────────────────
create table condivisioni (
  id uuid primary key default gen_random_uuid(),
  impronta text not null unique,
  utente_id uuid not null references utenti on delete cascade,
  -- ricerca: chi apre il link ne fa una copia sua; collabora: le regole restano in comune; annuncio: un solo annuncio.
  tipo text not null check (tipo in ('ricerca', 'collabora', 'annuncio')),
  ricerca_id uuid references ricerche on delete cascade,
  annuncio_id uuid references annunci on delete cascade,
  ruolo text check (ruolo in ('editore', 'lettore')),
  nota text,
  creata_il timestamptz not null default now(),
  scade_il timestamptz not null,
  revocata_il timestamptz,
  usata int not null default 0
);
create index on condivisioni (utente_id, creata_il desc);

-- ── Copie di sicurezza ────────────────────────────────────────────────────────────────────────────────────────
create table copie (
  id uuid primary key default gen_random_uuid(),
  creata_il timestamptz not null default now(),
  motivo text not null check (motivo in ('automatica', 'a_mano', 'aggiornamento')),
  dove text not null check (dove in ('cartella', 's3', 'scarico')),
  nome text not null,
  byte bigint,
  impronta text,
  righe jsonb,
  durata_ms int,
  errore text,
  -- Una copia vale solo dopo essere stata riaperta e ripristinata altrove, con gli stessi conteggi.
  verificata_il timestamptz,
  verifica_errore text,
  eliminata_il timestamptz
);
create index on copie (creata_il desc);

-- ── Indici che mancavano ────────────────────────────────────────────────────────────────────────────────────
-- Misurati con `npm run carico` e diecimila persone: senza, ogni apertura della dashboard e ogni pulizia rileggono la tabella intera.
create index on letture (piano_id, finita_il) where piano_id is not null;
create index on letture (utente_id) where utente_id is not null;
create index on avvisi (annuncio_id);
create index on invii (utente_id);
create index on attese_descrizione (ricerca_id);
create index on condivisioni (annuncio_id) where annuncio_id is not null;
create index on condivisioni (ricerca_id) where ricerca_id is not null;
