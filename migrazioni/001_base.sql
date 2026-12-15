-- Scoutly, schema 1. Cosa si chiede a una fonte (piani, letture, annunci) è comune;
-- cosa cerca e trova ognuno (ricerche, riscontri, canali, avvisi) è privato e porta sempre utente_id.

create table utenti (
  id uuid primary key default gen_random_uuid(),
  google_sub text unique,
  email text not null,
  nome text not null default '',
  ruolo text not null default 'utente' check (ruolo in ('utente', 'gestore')),
  fuso text not null default 'Europe/Rome',
  orari smallint[] not null default '{8,13,18,22}',
  silenzio_da smallint check (silenzio_da between 0 and 23),
  silenzio_a smallint check (silenzio_a between 0 and 23),
  fonti_spente text[] not null default '{}',
  indirizzo_subito text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  creato_il timestamptz not null default now(),
  ultimo_accesso timestamptz
);

create table sessioni (
  impronta text primary key,
  utente_id uuid not null references utenti on delete cascade,
  creata_il timestamptz not null default now(),
  usata_il timestamptz not null default now(),
  scade_il timestamptz not null
);
create index on sessioni (utente_id);

create table fonti (
  id text primary key,
  stato text not null default 'attiva' check (stato in ('attiva', 'pausa', 'ferma', 'manuale', 'spenta')),
  motivo text,
  fino_a timestamptz,
  errori_di_fila int not null default 0,
  ultima_lettura timestamptz,
  ultimo_successo timestamptz,
  dati jsonb not null default '{}'
);
insert into fonti (id) values ('vinted'), ('subito');

create table stop_fonti (
  id bigint generated always as identity primary key,
  fonte text not null references fonti,
  quando timestamptz not null default now(),
  motivo text not null,
  azzerato boolean not null default false
);
create index on stop_fonti (fonte, quando);

create table uso_fonti (
  fonte text not null references fonti,
  giorno date not null,
  pagine int not null default 0,
  primary key (fonte, giorno)
);

-- Cosa chiedere a una fonte. Due persone con la stessa richiesta usano lo stesso piano.
create table piani (
  id uuid primary key default gen_random_uuid(),
  fonte text not null references fonti,
  chiave text not null,
  indirizzo text not null,
  prossimo_il timestamptz,
  ultimo_il timestamptz,
  in_corso_da timestamptz,
  tentativi int not null default 0,
  totale int,
  visti text[] not null default '{}',
  forse_persi boolean not null default false,
  filtri jsonb not null default '[]',
  creato_il timestamptz not null default now(),
  unique (fonte, chiave)
);
create index on piani (prossimo_il);

create table ricerche (
  id uuid primary key default gen_random_uuid(),
  utente_id uuid not null references utenti on delete cascade,
  titolo text not null,
  spec jsonb not null,
  stato text not null default 'attiva' check (stato in ('attiva', 'pausa')),
  orari smallint[],
  problema text,
  scade_il timestamptz,
  creata_il timestamptz not null default now(),
  modificata_il timestamptz not null default now()
);
create index on ricerche (utente_id, stato);

create table ricerche_piani (
  ricerca_id uuid not null references ricerche on delete cascade,
  piano_id uuid not null references piani on delete cascade,
  avviata_il timestamptz,
  primary key (ricerca_id, piano_id)
);
create index on ricerche_piani (piano_id);

create table letture (
  id uuid primary key default gen_random_uuid(),
  fonte text not null references fonti,
  piano_id uuid references piani on delete set null,
  utente_id uuid references utenti on delete set null,
  motivo text not null check (motivo in ('giro', 'anteprima', 'prova')),
  indirizzo text not null,
  chiave text not null,
  stato text not null default 'in_coda' check (stato in ('in_coda', 'in_corso', 'riuscita', 'fallita', 'annullata')),
  creata_il timestamptz not null default now(),
  iniziata_il timestamptz,
  finita_il timestamptz,
  durata_ms int,
  quanti int,
  totale int,
  nuovi int,
  avvisi int,
  classe text,
  errore text,
  filtri jsonb,
  note text[] not null default '{}',
  risultati jsonb
);
create index on letture (stato, creata_il);
create index on letture (fonte, finita_il);
create index on letture (chiave, finita_il);

create table annunci (
  id uuid primary key default gen_random_uuid(),
  fonte text not null references fonti,
  id_esterno text not null,
  url text not null,
  titolo text not null,
  marca text,
  taglia text,
  condizione text,
  prezzo int,
  prezzo_totale int,
  prezzo_prima int,
  valuta text not null default 'EUR',
  foto text,
  visto_il timestamptz not null default now(),
  ricontrollato_il timestamptz not null default now(),
  svuotato boolean not null default false,
  unique (fonte, id_esterno)
);
create index on annunci (ricontrollato_il);

-- L'esito del confronto tra una ricerca e un annuncio.
create table riscontri (
  id uuid primary key default gen_random_uuid(),
  utente_id uuid not null references utenti on delete cascade,
  ricerca_id uuid not null references ricerche on delete cascade,
  annuncio_id uuid not null references annunci on delete cascade,
  esito text not null check (esito in ('avviso', 'controllare', 'scartato')),
  corrispondenza text not null check (corrispondenza in ('precisa', 'parziale', 'esclusa')),
  punti smallint not null,
  motivi jsonb not null default '[]',
  etichette text[] not null default '{}',
  iniziale boolean not null default false,
  ribasso boolean not null default false,
  trovato_il timestamptz not null default now(),
  visto_il timestamptz,
  salvato_il timestamptz,
  non_centra_il timestamptz,
  parola_esclusa text,
  unique (ricerca_id, annuncio_id)
);
create index on riscontri (utente_id, trovato_il desc);
create index on riscontri (utente_id, salvato_il) where salvato_il is not null;

create table canali (
  id uuid primary key default gen_random_uuid(),
  utente_id uuid not null references utenti on delete cascade,
  tipo text not null check (tipo in ('email', 'telegram', 'gruppo', 'browser')),
  etichetta text not null default '',
  indirizzo text not null,
  segreti text,
  stato text not null default 'attivo' check (stato in ('da_confermare', 'attivo', 'rifiutato', 'guasto')),
  motivo text,
  di_serie boolean not null default true,
  conferma_impronta text unique,
  conferma_inviata_il timestamptz,
  confermato_il timestamptz,
  creato_il timestamptz not null default now(),
  unique (utente_id, tipo, indirizzo)
);
create index on canali (tipo, indirizzo);

-- Se una ricerca non ha righe qui, usa tutti i canali «di serie».
create table ricerche_canali (
  ricerca_id uuid not null references ricerche on delete cascade,
  canale_id uuid not null references canali on delete cascade,
  primary key (ricerca_id, canale_id)
);

create table avvisi (
  id uuid primary key default gen_random_uuid(),
  -- L'ordine in cui il marketplace li mostra: gli annunci di una stessa lettura hanno la stessa ora.
  ordine bigint generated always as identity,
  utente_id uuid not null references utenti on delete cascade,
  canale_id uuid not null references canali on delete cascade,
  annuncio_id uuid not null references annunci on delete cascade,
  ricerche uuid[] not null,
  tipo text not null check (tipo in ('nuovo', 'ribasso')),
  stato text not null default 'in_attesa' check (stato in ('in_attesa', 'in_invio', 'inviato', 'fallito', 'annullato')),
  tentativi int not null default 0,
  prossimo_il timestamptz not null default now(),
  creato_il timestamptz not null default now(),
  inviato_il timestamptz,
  errore text,
  riferimento text,
  unique (canale_id, annuncio_id, tipo)
);
create index on avvisi (stato, prossimo_il);
create index on avvisi (utente_id, creato_il);

create table codici (
  impronta text primary key,
  tipo text not null check (tipo in ('telegram', 'gruppo')),
  utente_id uuid not null references utenti on delete cascade,
  scade_il timestamptz not null
);

-- Ricerche in preparazione nel bot di Telegram.
create table bozze (
  id uuid primary key default gen_random_uuid(),
  utente_id uuid not null references utenti on delete cascade,
  canale_id uuid not null references canali on delete cascade,
  chat text not null,
  messaggio text,
  spec jsonb not null,
  letture uuid[] not null default '{}',
  stato text not null default 'lettura' check (stato in ('lettura', 'pronta', 'chiusa')),
  creata_il timestamptz not null default now()
);

create table posta (
  id bigint generated always as identity primary key,
  utente_id uuid references utenti on delete cascade,
  id_messaggio text not null unique,
  ricevuta_il timestamptz not null default now(),
  tipo text not null check (tipo in ('annunci', 'conferma', 'non_riconosciuta', 'estranea')),
  quanti int not null default 0,
  codice text,
  collegamento text,
  diagnosi text
);
create index on posta (utente_id, ricevuta_il desc);

create table categorie (
  fonte text not null references fonti,
  id int not null,
  titolo text not null,
  percorso text not null,
  livello smallint not null,
  ordine int not null,
  primary key (fonte, id)
);

-- Indirizzi email che hanno detto no: solo l'impronta, per non scrivergli mai più.
create table rifiuti (
  impronta text primary key,
  quando timestamptz not null default now()
);

create table impostazioni (
  chiave text primary key,
  valore text not null,
  cifrato boolean not null default false,
  quando timestamptz not null default now()
);

create table errori (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  dove text not null,
  messaggio text not null
);
