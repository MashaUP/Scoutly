import type { Guide } from './indice.ts';

const guide: Guide = {
  introduzione: {
    titolo: 'How Scoutly works', sunto: 'You say once what you are looking for; Scoutly checks the marketplaces for you and writes only when the right listing appears.',
    passi: ['Type what you want in the bar at the top, or press “New search”.', 'Choose the marketplaces, the maximum price and the words to exclude.', 'Look at the preview: these are real listings, read right now.', 'Turn the search on. From then on it runs on the server, even with the page closed and your phone off.', 'Connect Telegram, browser notifications or an email in Settings › Alerts, and send a test.', 'Listings found stay in “Alerts”; keep the ones you like in the watchlist with “Save”.'],
    errori: [['I turned a search on and nothing arrives', 'I only alert you about listings published after you turned it on. The ones already there are on the search page.'], ['I want to see the first tour again', 'Settings › Account › “Restart the guided setup”.']],
  },
  creare: {
    titolo: 'Creating a search', sunto: 'The name sellers use matters most. Everything else removes what does not belong.',
    passi: ['In “What are you looking for” write brand and model the way a seller would: “Nintendo Switch OLED”.', 'In “Other names” add the title in another language or the abbreviation. I already know the most common equivalents.', 'In the excluded words put what turns up by mistake: “wanted”, “for parts”, “case”.', '“Alternative words” and the extra groups mean “at least one of”. On one line: Nintendo Switch AND (OLED OR white) NOT broken.', 'Set the maximum price. “If it costs a little more” lets through listings a few percent above it, and says so.', 'If it has to be nearby, choose a town and a distance.', 'Press “Preview results”, read the indicator and turn it on.'],
    errori: [['The indicator says “Too generic”', 'Add the model to the name, a maximum price or a required word.'], ['The indicator says “Too strict”', 'Below it you find the rule that discards the most, with one tap to relax it.'], ['AND and OR do not work', 'Operators must be in capitals, and a NOT cannot sit inside an OR.']],
  },
  multi: {
    titolo: 'Searching several marketplaces', sunto: 'One search can run on Vinted, eBay, Subito and your Telegram groups, with different rules for each.',
    passi: ['In the search, under “Marketplaces”, switch on the ones you want.', 'Open “Rules for…” to give one its own price, interval or alerts.', 'Settings › Marketplaces shows status, last and next check, successful and failed reads for each.', 'The same item found in two places appears in the details as “Possibly the same item elsewhere”.'],
    errori: [['One marketplace has stopped', 'The others carry on. Its row says why and when it will retry on its own.'], ['I see prices in pounds or dollars', 'The listing keeps its original currency: Scoutly does not convert.']],
  },
  vinted: {
    titolo: 'Vinted', sunto: 'It works by itself, without your account: Scoutly opens the public results page, unhurriedly.',
    passi: ['Choose Vinted in the search: there is nothing to connect.', 'For brand, size and colour, set the filters on Vinted, copy the page address and paste it in “Vinted link”.', 'If you need a word in the description, choose “Title and description”: I open the listing only when the title is not enough.', 'Conditions (“New with tags”, “Very good”…) are Vinted’s own.'],
    errori: [['Vinted is “Paused”', 'It asked us to slow down. It resumes at the time shown: insisting would make the pause longer.'], ['The place is missing', 'Vinted usually does not show it in the results, so distance matters little here.']],
  },
  subito: {
    titolo: 'Subito', sunto: 'From a home computer it reads like Vinted. Many servers are refused by Subito: then its email alerts are used instead.',
    passi: ['Look in Settings › Marketplaces: if Subito says “Refused”, it is the server running Scoutly that is blocked, not your account.', 'On subito.it save your search and keep “Notify me by email” on.', 'In Settings › Marketplaces, box “Subito email alerts”, copy your personal address.', 'In Gmail add that address for forwarding and confirm: the code or link appears in the box.', 'In Gmail create a filter for mail from noreply@email.subito.it and choose “Forward to” that address.', 'From then on those listings go through the rules of your searches like all the others.'],
    errori: [['I cannot find the address to copy', 'Scoutly’s own mailbox is needed: whoever runs it connects it.'], ['All my mail is being forwarded', 'Leave “Disable forwarding” selected and use only the filter.'], ['Why not get around the block?', 'Subito said no to that server. Scoutly does not use tricks to pretend to be someone else.']],
  },
  ebay: {
    titolo: 'eBay', sunto: 'It works without your account. If whoever runs Scoutly added the official keys, it uses eBay’s interface.',
    passi: ['Choose eBay in the search.', 'In “Rules for eBay” choose auctions or “Buy it now”, new or used, only from Italy, free postage.', 'The price of an auction is the current bid: it can go up.', 'With the official keys you can also search from a photo.'],
    errori: [['Title and price vanished from a saved listing', 'eBay asks us not to keep its data for more than 6 hours: the link stays, and the data return at the next check.'], ['eBay is not in the statistics', 'Its licence does not allow average prices or exports.']],
  },
  wallapop: {
    titolo: 'Wallapop', sunto: 'It is not an automatic connection: Wallapop’s terms forbid programs that read the site.',
    passi: ['Choose Wallapop in the search: Scoutly prepares the link with words and price.', 'Open it from the search page whenever you want to look.', 'With the daily summary on, the link arrives together with the other listings.', 'For automatic alerts use the Wallapop app: save the search there and turn notifications on.'],
    errori: [['No listings arrive from Wallapop', 'That is expected: Scoutly does not read it. If Wallapop offers an official way, it can be added.']],
  },
  telegram: {
    titolo: 'Telegram', sunto: 'Two different things: the bot that sends you alerts, and the groups where listings are searched.',
    passi: ['For alerts: Settings › Alerts › “Telegram”, then “Prepare the link”.', 'The bot opens: press “Start”. This page notices by itself.', 'Press “Test” and check that the message arrives.', 'You can write to the bot what you are looking for: it creates the search with a preview.', 'To search in groups: Settings › Marketplaces › “Telegram groups”, sign in with your number and pick the groups.'],
    errori: [['The code does not work', 'It lasts ten minutes and works once: prepare another.'], ['The message does not arrive', 'If you blocked the bot, unblock it and write /start. Also check that the chat is not muted.'], ['Someone else got connected', 'Remove the channel with the bin: the used code is no longer valid.'], ['“Sign in again” on the groups', 'You closed the session from Telegram: sign in again, the chosen groups are kept.']],
  },
  whatsapp: {
    titolo: 'WhatsApp', sunto: 'Available only if whoever runs Scoutly has set up Meta’s official service, which is paid per message.',
    passi: ['In Settings › Alerts choose “WhatsApp”.', 'Enter your number with the country code and agree to receive the alerts.', 'You get a code: type it in Scoutly.', 'Press “Test”.'],
    errori: [['WhatsApp is not there', 'It is not active on this Scoutly: use Telegram, the browser or email.'], ['The code does not arrive', 'Check the country code and that the number has WhatsApp.'], ['I want to stop', 'Write STOP in the chat, or remove the channel from Scoutly.']],
  },
  notifiche: {
    titolo: 'Deciding how to be alerted', sunto: 'Right away, in summaries, only for low prices, never at night: for everything or for one search.',
    passi: ['In Settings › Alerts choose when: right away, every hour, every three hours or once a day.', 'Set quiet hours: alerts wait and arrive at the end.', '“Only bargains” alerts you if the price is low compared with the other listings of the search.', 'If many listings appear together you get the first ones and then a single summary.', 'For an important search turn on “Urgent alerts”: they ignore quiet hours and repeat until you see them.', 'In every search you can choose which channels to use.'],
    errori: [['“Alerts not sent” appears', 'It says which channel and why. Once fixed press “Retry”; with the X the box returns only if a new one fails.'], ['I missed a message', 'It is under the bell, “Notifications”, and the listing is in “Alerts”.'], ['On iPhone I cannot turn the browser on', 'First add Scoutly to the Home Screen and open it from there.']],
  },
  gestire: {
    titolo: 'Managing searches', sunto: 'Sort, pause, share, archive or bin them without losing anything.',
    passi: ['The star puts a search among the favourites, on the dashboard.', '“Reorder” moves searches with the arrows; groups split them by topic.', 'Select several to pause, move or archive them together.', '“Archive” puts away a finished search: rules and listings stay.', '“Delete” sends it to the bin: until the date shown you can bring it back as it was.', '“Share” creates a link: a copy, or a shared search with the same rules.', '“From a list” creates many searches at once, one per line.'],
    errori: [['I deleted a search by mistake', 'Searches › Bin › “Restore”.'], ['I cannot edit a search', 'It is shared and you only follow it. You can leave and keep your own copy.'], ['I reached the limit', 'Archive or delete the ones you no longer need.']],
  },
  annunci: {
    titolo: 'Reading the listings found', sunto: 'Every listing says why I show it, and every choice you make improves the next ones.',
    passi: ['“High priority” means the title names exactly what you want; “to check” means I have a doubt.', 'If it is wrong, press “Not relevant” and choose the word to blame: I will avoid it from now on.', '“Ignore” removes it without teaching the search anything.', 'In the three-dot menu: to evaluate, contacted, bought, note, labels, archive, share.', 'The deal score compares the price with at least eight similar listings of the same search. They are asking prices, not sale prices.', 'With “Select listings” you can compare up to four side by side.'],
    errori: [['There is no score', 'Not enough listings to compare, or it is eBay: its licence does not allow it.'], ['A price looks too good', 'If it is far below the others I say so: check photos and description, and pay only through the marketplace.'], ['The listing is already sold', 'Before sending a delayed alert I check it again, but it can change between my check and your click.']],
  },
  accesso: {
    titolo: 'Sign-in problems', sunto: 'You sign in with Google. Signing out disconnects nothing: searches and channels carry on.',
    passi: ['Press “Sign in with Google” and choose the account you registered with.', 'Settings › Account lists the connected devices: close one, or all the others.', 'If you can no longer get into Google, recover that account with Google: Scoutly has no password of its own.', 'You can turn on two-step verification with a code app.'],
    errori: [['“Registrations are closed”', 'Whoever runs Scoutly is not accepting new people right now.'], ['I am in but my searches are missing', 'You used a different Google account: sign out and use the right one.'], ['“Your account is suspended”', 'The page says why. Write to whoever runs Scoutly using the contacts at the bottom.'], ['I lost the phone with the codes', 'Whoever runs Scoutly can remove the verification after checking it is you.']],
  },
  letture: {
    titolo: 'When a read fails', sunto: 'A marketplace may slow down, refuse or change its page. Scoutly stops, waits and tries again calmly.',
    passi: ['Open Account diagnostics: it says which marketplace is not answering and why.', '“Paused” or “Temporarily unavailable”: do nothing, it resumes at the time shown.', '“Stopped”: after several refusals in a row it restarts only by hand, by whoever runs Scoutly.', 'On a search page, “Active searches ask for more reads than the maximum” means it is checked less often: lengthen the interval or archive old ones.'],
    errori: [['A listing is on the site but not here', 'It may have appeared between two checks and slipped past the first page: shorten the interval or make the search more precise.'], ['“The page has changed”', 'The site changed its layout: Scoutly needs an update. Report it.']],
  },
  privacy: {
    titolo: 'Account and privacy', sunto: 'The data are yours: download them, bring them back, delete them.',
    passi: ['“Download my data” creates a file with searches, channels, saved listings and notes.', '“Import” reads it again, even into another account: first I tell you what will change.', '“Delete my account” stops everything at once; you have fourteen days to change your mind, or you can delete right away.', 'If you connected Telegram groups, “Disconnect” closes the access on Telegram too.', 'The Privacy page says what is kept, for how long and who handles it.'],
    errori: [['The import skips something', 'Channels are not imported: they must be reconnected, because you have to confirm them.'], ['Who sees my searches?', 'No other user. Marketplaces receive the words searched, without knowing whose they are.']],
  },
  diagnostica: {
    titolo: 'Account diagnostics', sunto: 'Real tests, run at that moment: database, background work, channels, marketplaces, searches.',
    passi: ['Open “Account diagnostics” from the guides or from “Report a problem”.', 'Press “Run the tests”: it takes a few seconds.', 'For everything in red read the remedy and follow the link.', 'Download the result as TXT or JSON, or attach it to a report.'],
    errori: [['All green but alerts do not arrive', 'The message leaves the server but the phone does not show it: check muting and “Do not disturb”.'], ['Does it contain my data?', 'No: no passwords, keys, addresses or words searched.']],
  },
  watchlist: {
    titolo: 'Watchlist', sunto: 'The listings you follow, with or without a search.',
    passi: ['Tap “Save” on a listing, or paste its link on the Watchlist page.', 'Once a day I check price and availability.', 'If the price drops I alert you; if it is sold or removed you find it among the notifications.', 'The details show the price chart and the history of changes.', 'Add notes and labels, mark who you contacted, compare up to four listings.'],
    errori: [['The link is not recognised', 'It must be the address of a listing on Vinted, eBay or Subito, not of a search or a profile.'], ['“To verify”', 'The page did not answer: it does not mean it was sold. I will retry.'], ['I deleted the search', 'Saved listings stay in the watchlist.']],
  },
  anteprima: {
    titolo: 'Preview results', sunto: 'A dry run: see what the search would find now, without saving it and without alerts.',
    passi: ['In the form press “Preview results”.', 'Read the numbers: found, exact, partial, excluded. Tap them to filter the list.', 'Every excluded listing says why.', '“What I looked at” shows marketplaces, pages, times and any errors.', 'Change a rule: the numbers update at once on the same listings.', 'When you are happy, turn the search on.'],
    errori: [['“You have already run many previews”', 'There is an hourly limit, separate from the checks: you can turn the search on without one.'], ['No results', 'It may be a rare item: turn it on and I will tell you when one appears. Or shorten the name.']],
  },
};
export default guide;
