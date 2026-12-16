-- Ogni quanti minuti guardare, dentro le ore scelte. Chi aggiorna resta a ogni ora, come prima.
alter table utenti add column intervallo smallint not null default 60 check (intervallo between 5 and 240);
-- Vuoto: come le altre ricerche della persona.
alter table ricerche add column intervallo smallint check (intervallo between 5 and 240);
