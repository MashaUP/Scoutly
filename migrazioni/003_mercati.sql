-- Scoutly 0.3.0: più marketplace, ricerca avanzata, gestione degli annunci e delle ricerche.
-- Solo aggiunte: nessuna colonna sparisce e nessun dato si perde.

insert into fonti (id) values ('ebay'), ('wallapop') on conflict do nothing;

-- La pagina di un singolo annuncio (descrizione, disponibilità): conta nelle pagine del giorno come le altre.
alter table letture drop constraint if exists letture_motivo_check;
alter table letture add constraint letture_motivo_check check (motivo in ('giro', 'anteprima', 'prova', 'dettaglio'));
alter table letture add column annuncio_id uuid references annunci on delete cascade;
create index on letture (annuncio_id) where annuncio_id is not null;

-- Gruppi di ricerche: li crea chi usa Scoutly, con i nomi che vuole.
create table gruppi (
  id uuid primary key default gen_random_uuid(),
  utente_id uuid not null references utenti on delete cascade,
  nome text not null,
  ordine int not null default 0,
  creato_il timestamptz not null default now(),
  unique (utente_id, nome)
);

alter table ricerche add column gruppo_id uuid references gruppi on delete set null;
alter table ricerche add column notifiche boolean not null default true;
create index on ricerche (gruppo_id) where gruppo_id is not null;

-- Cosa è cambiato in una ricerca, in parole.
create table ricerche_modifiche (
  id bigint generated always as identity primary key,
  ricerca_id uuid not null references ricerche on delete cascade,
  quando timestamptz not null default now(),
  cosa text[] not null
);
create index on ricerche_modifiche (ricerca_id, quando desc);

alter table riscontri add column ignorato_il timestamptz;
alter table riscontri add column acquistato_il timestamptz;
alter table riscontri add column tag text[] not null default '{}';
create index on riscontri (utente_id, ignorato_il) where ignorato_il is not null;

alter table annunci add column pubblicato_il timestamptz;
alter table annunci add column luogo text;
alter table annunci add column vendita text check (vendita in ('asta', 'subito'));
-- Disponibilità verificata sul marketplace, e quando. Senza verifica resta vuota.
alter table annunci add column disponibilita text check (disponibilita in ('disponibile', 'riservato', 'chiuso', 'rimosso'));
alter table annunci add column disponibilita_il timestamptz;
-- La descrizione serve solo per il confronto: si legge quando una ricerca la chiede e sparisce con l'annuncio (quella di eBay dopo 6 ore).
alter table annunci add column descrizione text;
alter table annunci add column descrizione_letta_il timestamptz;

-- Annunci che una ricerca potrà giudicare solo dopo averne letto la descrizione.
create table attese_descrizione (
  annuncio_id uuid not null references annunci on delete cascade,
  ricerca_id uuid not null references ricerche on delete cascade,
  iniziale boolean not null default false,
  chiesta_il timestamptz not null default now(),
  -- L'ultima volta che si è provato a leggerla: dopo un errore si riprova un'ora più tardi.
  tentata_il timestamptz,
  primary key (annuncio_id, ricerca_id)
);
create index on attese_descrizione (chiesta_il);

-- Le pagine dei singoli annunci si contano a parte: hanno un tetto loro, così non tolgono letture alle ricerche.
alter table uso_fonti add column dettagli int not null default 0;

-- I prezzi di ogni annuncio nel tempo (eBay escluso: la sua licenza non lo permette).
create table prezzi_annunci (
  annuncio_id uuid not null references annunci on delete cascade,
  quando timestamptz not null,
  prezzo int not null,
  primary key (annuncio_id, quando)
);

alter table utenti add column notifiche_ferme_fino timestamptz;
alter table utenti add column riepilogo_ora smallint check (riepilogo_ora between 0 and 23);
alter table utenti add column avvisa_ribassi boolean not null default true;

create table riepiloghi (
  utente_id uuid not null references utenti on delete cascade,
  giorno date not null,
  inviato_il timestamptz not null default now(),
  primary key (utente_id, giorno)
);

-- Le ricerche passano allo schema 2: si aggiungono i valori di serie, quello che c'era resta com'era.
update ricerche set spec = jsonb_build_object('alternative', '[]'::jsonb, 'esatta', false, 'tolleranza', true, 'varianti', true, 'ambito', 'titolo', 'mercati', '{}'::jsonb) || spec || '{"schema": 2}'::jsonb where coalesce(spec->>'schema', '1') = '1';
update bozze set spec = jsonb_build_object('alternative', '[]'::jsonb, 'esatta', false, 'tolleranza', true, 'varianti', true, 'ambito', 'titolo', 'mercati', '{}'::jsonb) || spec || '{"schema": 2}'::jsonb where coalesce(spec->>'schema', '1') = '1';
