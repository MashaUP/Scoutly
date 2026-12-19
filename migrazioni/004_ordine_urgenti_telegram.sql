-- Scoutly 0.6.0: ordine delle ricerche, avvisi urgenti, gruppi Telegram. Solo aggiunte: chi aggiorna non perde niente.

-- L'ordine scelto nella pagina Ricerche. Si parte da quello di prima: le attive, poi le più recenti.
alter table ricerche add column ordine int not null default 0;
update ricerche r set ordine = x.n
  from (select id, row_number() over (partition by utente_id order by (stato = 'attiva') desc, creata_il desc, id) as n from ricerche) x
  where x.id = r.id;

-- Un annuncio è urgente per una ricerca quando valgono le condizioni d'urgenza di quella ricerca.
alter table riscontri add column urgente boolean not null default false;

-- Gli avvisi urgenti si ripetono finché la persona non li vede: quale invio è (volta), quanti in tutto, ogni quanti minuti.
alter table avvisi add column urgente boolean not null default false;
alter table avvisi add column volta int not null default 1;
alter table avvisi add column volte int not null default 1;
alter table avvisi add column ogni_min int not null default 0;
-- Il messaggio fissato su Telegram, da staccare quando l'annuncio è visto.
alter table avvisi add column fissato text;
create index on avvisi (canale_id) where fissato is not null;

-- I gruppi Telegram, letti con l'account di chi usa Scoutly.
insert into fonti (id) values ('telegram') on conflict do nothing;

create table telegram_account (
  utente_id uuid primary key references utenti on delete cascade,
  -- La sessione di Telegram, cifrata: chi la ha può leggere come la persona.
  sessione text not null,
  nome text,
  stato text not null default 'attivo' check (stato in ('attivo', 'da_rifare')),
  -- Perché l'ultimo giro non è riuscito, in parole: Telegram chiede di aspettare, non risponde, ha chiuso l'accesso.
  motivo text,
  letto_il timestamptz,
  prossimo_il timestamptz not null default now(),
  collegato_il timestamptz not null default now()
);

create table telegram_chat (
  utente_id uuid not null references telegram_account on delete cascade,
  chat_id text not null,
  -- gruppo: piccolo, di base; supergruppo: grande; canale: scrive solo chi lo gestisce.
  tipo text not null check (tipo in ('gruppo', 'supergruppo', 'canale')),
  -- Serve a Telegram per riconoscere i supergruppi e i canali di questo account.
  hash text,
  titolo text not null,
  username text,
  -- L'ultimo messaggio letto; vuoto: si parte dal più recente, senza guardare indietro.
  ultimo bigint,
  -- Perché l'ultima lettura di questo gruppo non è riuscita (per esempio: ne sei uscito).
  errore text,
  aggiunta_il timestamptz not null default now(),
  primary key (utente_id, chat_id)
);
