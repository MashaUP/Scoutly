import type { Guide } from './indice.ts';

const guide: Guide = {
  introduzione: {
    titolo: 'Comment fonctionne Scoutly', sunto: 'Vous dites une fois ce que vous cherchez ; Scoutly surveille les sites à votre place et n’écrit que pour les bonnes annonces.',
    passi: ['Écrivez ce que vous cherchez dans la barre du haut, ou touchez « Nouvelle recherche ».', 'Choisissez les sites, le prix maximum et les mots à exclure.', 'Regardez l’aperçu : ce sont de vraies annonces, lues à l’instant.', 'Activez la recherche. Elle tourne alors sur le serveur, même page fermée et téléphone éteint.', 'Reliez Telegram, les notifications du navigateur ou un e-mail dans Réglages › Alertes, puis envoyez un essai.', 'Les annonces trouvées restent dans « Alertes » ; gardez celles qui vous plaisent dans la liste de suivi avec « Enregistrer ».'],
    errori: [['J’ai activé une recherche et rien n’arrive', 'Je ne vous préviens que pour les annonces parues après l’activation. Celles qui existaient déjà sont sur la page de la recherche.'], ['Je veux revoir la visite du début', 'Réglages › Compte › « Recommencer le démarrage guidé ».']],
  },
  creare: {
    titolo: 'Créer une recherche', sunto: 'Le nom qu’écrivent les vendeurs compte plus que tout. Le reste sert à enlever ce qui n’a rien à voir.',
    passi: ['Dans « Que cherchez-vous », écrivez marque et modèle comme le ferait un vendeur : « Nintendo Switch OLED ».', 'Dans « Autres noms », ajoutez le titre dans une autre langue ou le sigle. Je connais déjà les équivalents courants.', 'Dans les mots à exclure, mettez ce qui arrive par erreur : « recherche », « pour pièces », « coque ».', '« Mots alternatifs » et les autres groupes veulent dire « au moins un parmi ». En une ligne : Nintendo Switch AND (OLED OR blanche) NOT cassée.', 'Mettez un prix maximum. « Si c’est un peu plus cher » laisse passer un léger dépassement, en le signalant.', 'S’il faut que ce soit proche, choisissez une commune et une distance.', 'Touchez « Aperçu des résultats », lisez l’indicateur et activez.'],
    errori: [['L’indicateur dit « Trop générale »', 'Ajoutez le modèle au nom, un prix maximum ou un mot obligatoire.'], ['L’indicateur dit « Trop stricte »', 'Dessous se trouve la règle qui écarte le plus, à assouplir d’un geste.'], ['AND et OR ne marchent pas', 'Les opérateurs s’écrivent en majuscules, et un NOT ne peut pas être dans un OR.']],
  },
  multi: {
    titolo: 'Chercher sur plusieurs sites', sunto: 'Une même recherche peut tourner sur Vinted, eBay, Subito et vos groupes Telegram, avec des règles propres à chacun.',
    passi: ['Dans la recherche, section « Sites », allumez ceux que vous voulez.', 'Ouvrez « Règles pour… » pour donner à l’un un prix, un intervalle ou des alertes à lui.', 'Réglages › Sites montre pour chacun l’état, le dernier et le prochain contrôle, les lectures réussies et ratées.', 'Le même objet trouvé à deux endroits apparaît dans le détail : « Peut-être le même objet ailleurs ».'],
    errori: [['Un site est arrêté', 'Les autres continuent. Sa ligne dit pourquoi et quand il réessaie tout seul.'], ['Je vois des prix en livres ou en dollars', 'L’annonce garde sa monnaie d’origine : Scoutly ne convertit pas.']],
  },
  vinted: {
    titolo: 'Vinted', sunto: 'Tout seul, sans votre compte : Scoutly ouvre la page publique des résultats, sans se presser.',
    passi: ['Choisissez Vinted dans la recherche : il n’y a rien à relier.', 'Pour la marque, la taille et la couleur, réglez les filtres sur Vinted, copiez l’adresse de la page et collez-la dans « Lien Vinted ».', 'Pour un mot de la description, choisissez « Titre et description » : j’ouvre l’annonce seulement si le titre ne suffit pas.', 'Les états (« Neuf avec étiquette », « Très bon état »…) sont ceux de Vinted.'],
    errori: [['Vinted est « En pause »', 'Il a demandé de ralentir. Il reprend à l’heure indiquée : insister allongerait la pause.'], ['Le lieu manque', 'Vinted ne le montre en général pas dans les résultats : la distance compte peu ici.']],
  },
  subito: {
    titolo: 'Subito', sunto: 'Depuis un ordinateur à la maison, il se lit comme Vinted. Subito refuse beaucoup de serveurs : on utilise alors ses alertes e-mail.',
    passi: ['Regardez dans Réglages › Sites : si Subito indique « Refusé », c’est le serveur de Scoutly qui est bloqué, pas votre compte.', 'Sur subito.it, enregistrez votre recherche et laissez l’avis par e-mail activé.', 'Dans Réglages › Sites, encadré « Alertes e-mail de Subito », copiez votre adresse personnelle.', 'Dans Gmail, ajoutez cette adresse au transfert et confirmez : le code ou le lien apparaît dans l’encadré.', 'Créez dans Gmail un filtre pour les messages de noreply@email.subito.it et choisissez « Transférer à » cette adresse.', 'Ces annonces passent alors par les règles de vos recherches comme les autres.'],
    errori: [['Je ne trouve pas l’adresse à copier', 'Il faut la boîte de Scoutly : c’est la personne qui le gère qui la relie.'], ['Tout mon courrier est transféré', 'Laissez « Désactiver le transfert » et n’utilisez que le filtre.'], ['Pourquoi ne pas contourner le blocage ?', 'Subito a dit non à ce serveur. Scoutly n’utilise pas d’astuce pour se faire passer pour quelqu’un d’autre.']],
  },
  ebay: {
    titolo: 'eBay', sunto: 'Il marche sans votre compte. Si la personne qui gère Scoutly a mis les clés officielles, il passe par l’interface d’eBay.',
    passi: ['Choisissez eBay dans la recherche.', 'Dans « Règles pour eBay », choisissez enchères ou achat immédiat, neuf ou occasion, seulement depuis l’Italie, livraison gratuite.', 'Le prix d’une enchère est l’offre du moment : il peut monter.', 'Avec les clés officielles, on peut aussi chercher à partir d’une photo.'],
    errori: [['Titre et prix ont disparu d’une annonce suivie', 'eBay demande de ne pas garder ses données plus de 6 heures : le lien reste, et les données reviennent au prochain contrôle.'], ['eBay n’est pas dans les statistiques', 'Sa licence ne permet ni prix moyens ni export.']],
  },
  wallapop: {
    titolo: 'Wallapop', sunto: 'Ce n’est pas une liaison automatique : les conditions de Wallapop interdisent les programmes qui lisent le site.',
    passi: ['Choisissez Wallapop dans la recherche : Scoutly prépare le lien avec les mots et le prix.', 'Ouvrez-le depuis la page de la recherche quand vous voulez regarder.', 'Avec le résumé du jour activé, le lien arrive avec les autres annonces.', 'Pour des alertes automatiques, utilisez l’application Wallapop : enregistrez-y la recherche et activez les notifications.'],
    errori: [['Aucune annonce n’arrive de Wallapop', 'C’est normal : Scoutly ne le lit pas. Si Wallapop propose un moyen officiel, on pourra l’ajouter.']],
  },
  telegram: {
    titolo: 'Telegram', sunto: 'Deux choses différentes : le bot qui vous envoie les alertes, et les groupes où chercher des annonces.',
    passi: ['Pour les alertes : Réglages › Alertes › « Telegram », puis « Préparer le lien ».', 'Le bot s’ouvre : touchez « Démarrer ». Cette page s’en aperçoit toute seule.', 'Touchez « Essai » et vérifiez que le message arrive.', 'Vous pouvez écrire au bot ce que vous cherchez : il crée la recherche avec un aperçu.', 'Pour chercher dans les groupes : Réglages › Sites › « Groupes Telegram », entrez avec votre numéro et choisissez les groupes.'],
    errori: [['Le code ne marche pas', 'Il vaut dix minutes et une seule fois : préparez-en un autre.'], ['Le message n’arrive pas', 'Si vous avez bloqué le bot, débloquez-le et écrivez /start. Vérifiez aussi que la discussion n’est pas en sourdine.'], ['Quelqu’un d’autre s’est relié', 'Enlevez le canal avec la corbeille : le code utilisé ne vaut plus.'], ['« Accès à refaire » sur les groupes', 'Vous avez fermé la session depuis Telegram : reconnectez-vous, les groupes choisis restent.']],
  },
  whatsapp: {
    titolo: 'WhatsApp', sunto: 'Présent seulement si la personne qui gère Scoutly a activé le service officiel de Meta, payant au message.',
    passi: ['Dans Réglages › Alertes, choisissez « WhatsApp ».', 'Écrivez votre numéro avec l’indicatif et acceptez de recevoir les alertes.', 'Un code arrive : écrivez-le dans Scoutly.', 'Touchez « Essai ».'],
    errori: [['WhatsApp n’apparaît pas', 'Il n’est pas activé sur ce Scoutly : utilisez Telegram, le navigateur ou l’e-mail.'], ['Le code n’arrive pas', 'Vérifiez l’indicatif et que le numéro a bien WhatsApp.'], ['Je veux arrêter', 'Écrivez STOP dans la discussion, ou enlevez le canal de Scoutly.']],
  },
  notifiche: {
    titolo: 'Choisir comment être prévenu', sunto: 'Tout de suite, en résumés, seulement pour les prix bas, jamais la nuit : pour tout ou pour une seule recherche.',
    passi: ['Dans Réglages › Alertes, choisissez quand : tout de suite, chaque heure, toutes les trois heures ou une fois par jour.', 'Réglez les heures de silence : les alertes attendent et arrivent à la fin.', '« Seulement les bonnes affaires » prévient si le prix est bas par rapport aux autres annonces de la recherche.', 'Si beaucoup d’annonces sortent ensemble, vous recevez les premières puis un seul résumé.', 'Pour une recherche importante, activez les « Alertes urgentes » : elles passent le silence et se répètent jusqu’à ce que vous les voyiez.', 'Dans chaque recherche, vous choisissez sur quels canaux être prévenu.'],
    errori: [['« Alertes non parties » apparaît', 'On y lit le canal et la raison. Une fois réglé, touchez « Réessayer » ; avec la croix, l’encadré ne revient que si une nouvelle échoue.'], ['J’ai manqué un message', 'Il est sous la cloche, « Notifications », et l’annonce est dans « Alertes ».'], ['Sur iPhone je ne peux pas activer le navigateur', 'Ajoutez d’abord Scoutly à l’écran d’accueil et ouvrez-le de là.']],
  },
  gestire: {
    titolo: 'Gérer les recherches', sunto: 'Les trier, mettre en pause, partager, archiver ou jeter sans rien perdre.',
    passi: ['L’étoile met une recherche parmi les favorites, sur l’accueil.', '« Réordonner » déplace les recherches avec les flèches ; les groupes les rangent par sujet.', 'Sélectionnez-en plusieurs pour les mettre en pause, déplacer ou archiver ensemble.', '« Archiver » range une recherche terminée : règles et annonces restent.', '« Supprimer » l’envoie à la corbeille : elle se reprend telle quelle jusqu’à la date indiquée.', '« Partager » crée un lien : une copie, ou une recherche commune avec les mêmes règles.', '« Depuis une liste » crée plusieurs recherches d’un coup, une par ligne.'],
    errori: [['J’ai supprimé une recherche par erreur', 'Recherches › Corbeille › « Reprendre ».'], ['Je ne peux pas modifier une recherche', 'Elle est commune et vous la suivez seulement. Vous pouvez en sortir en gardant votre copie.'], ['J’ai atteint la limite', 'Archivez ou supprimez celles qui ne servent plus.']],
  },
  annunci: {
    titolo: 'Lire les annonces trouvées', sunto: 'Chaque annonce dit pourquoi je la montre, et chacun de vos choix améliore les suivantes.',
    passi: ['« Priorité haute » : le titre nomme exactement ce que vous cherchez ; « à vérifier » : j’ai un doute.', 'Si ça n’a rien à voir, touchez « Hors sujet » et choisissez le mot de trop : je l’évite désormais.', '« Ignorer » l’enlève sans rien apprendre à la recherche.', 'Dans le menu à trois points : à évaluer, contacté, acheté, note, étiquettes, archive, partage.', 'La note de prix compare à au moins huit annonces semblables de la même recherche. Ce sont des prix demandés, pas des prix de vente.', 'Avec « Choisir plusieurs annonces », vous en comparez jusqu’à quatre côte à côte.'],
    errori: [['Il n’y a pas de note', 'Pas assez d’annonces à comparer, ou c’est eBay : sa licence ne le permet pas.'], ['Un prix semble trop beau', 'S’il est très en dessous des autres, je le dis : vérifiez photos et description, et ne payez que par le site.'], ['L’annonce est déjà vendue', 'Avant une alerte en retard je revérifie, mais tout peut changer entre ma lecture et votre clic.']],
  },
  accesso: {
    titolo: 'Problèmes de connexion', sunto: 'On entre avec Google. Se déconnecter ne délie rien : recherches et canaux continuent.',
    passi: ['Touchez « Entrer avec Google » et choisissez le compte de votre inscription.', 'Réglages › Compte montre les appareils reliés : fermez-en un, ou tous les autres.', 'Si vous n’entrez plus dans Google, récupérez ce compte chez Google : Scoutly n’a pas de mot de passe à lui.', 'Vous pouvez activer la vérification en deux étapes avec une application de codes.'],
    errori: [['« Les inscriptions sont fermées »', 'La personne qui gère Scoutly n’accepte pas de nouveaux comptes en ce moment.'], ['Je suis entré mais mes recherches manquent', 'Vous avez pris un autre compte Google : sortez et entrez avec le bon.'], ['« Votre compte est suspendu »', 'La page dit pourquoi. Écrivez à la personne qui gère Scoutly par les contacts en bas.'], ['J’ai perdu le téléphone des codes', 'La personne qui gère Scoutly peut enlever la vérification après avoir contrôlé que c’est vous.']],
  },
  letture: {
    titolo: 'Quand une lecture échoue', sunto: 'Un site peut ralentir, refuser ou changer de page. Scoutly s’arrête, attend et réessaie calmement.',
    passi: ['Ouvrez Diagnostic du compte : il dit quel site ne répond pas et pourquoi.', '« En pause » ou « Temporairement indisponible » : ne faites rien, il reprend à l’heure indiquée.', '« Arrêté » : après plusieurs refus de suite, il ne repart qu’à la main, par la personne qui gère Scoutly.', 'Sur une recherche, « Les recherches actives demandent plus de lectures que le maximum » veut dire qu’elle est contrôlée moins souvent : allongez l’intervalle ou archivez les anciennes.'],
    errori: [['L’annonce est sur le site, pas ici', 'Elle a pu paraître entre deux contrôles et passer après la première page : raccourcissez l’intervalle ou précisez la recherche.'], ['« La page a changé »', 'Le site a changé de forme : il faut une mise à jour de Scoutly. Signalez-le.']],
  },
  privacy: {
    titolo: 'Compte et vie privée', sunto: 'Les données sont à vous : vous les téléchargez, les remettez, les effacez.',
    passi: ['« Télécharger mes données » crée un fichier avec recherches, canaux, annonces suivies et notes.', '« Importer » le relit, même dans un autre compte : je vous dis d’abord ce qui change.', '« Supprimer mon compte » arrête tout de suite ; vous avez quatorze jours pour changer d’avis, ou vous effacez immédiatement.', 'Si vous avez relié des groupes Telegram, « Délier » ferme aussi l’accès sur Telegram.', 'La page Vie privée dit ce qui est gardé, combien de temps et par qui.'],
    errori: [['L’importation saute quelque chose', 'Les canaux ne s’importent pas : il faut les relier, car c’est à vous de les confirmer.'], ['Qui voit mes recherches ?', 'Aucun autre utilisateur. Les sites reçoivent les mots cherchés, sans savoir de qui ils viennent.']],
  },
  diagnostica: {
    titolo: 'Diagnostic du compte', sunto: 'De vrais essais, faits à l’instant : base de données, travail en arrière-plan, canaux, sites, recherches.',
    passi: ['Ouvrez « Diagnostic du compte » depuis les guides ou « Signaler un problème ».', 'Touchez « Lancer les essais » : quelques secondes suffisent.', 'Pour tout ce qui est en rouge, lisez le remède et suivez le lien.', 'Téléchargez le résultat en TXT ou JSON, ou joignez-le à un signalement.'],
    errori: [['Tout est vert mais les alertes n’arrivent pas', 'Le message part du serveur mais le téléphone ne le montre pas : vérifiez la sourdine et « Ne pas déranger ».'], ['Contient-il mes données ?', 'Non : ni mots de passe, ni clés, ni adresses, ni mots cherchés.']],
  },
  watchlist: {
    titolo: 'Liste de suivi', sunto: 'Les annonces que vous suivez, avec ou sans recherche.',
    passi: ['Touchez « Enregistrer » sur une annonce, ou collez son lien dans la page Liste de suivi.', 'Une fois par jour, je contrôle prix et disponibilité.', 'Si le prix baisse, je vous préviens ; si elle est vendue ou retirée, vous le voyez dans les notifications.', 'Le détail montre la courbe du prix et l’histoire des changements.', 'Ajoutez notes et étiquettes, marquez qui vous avez contacté, comparez jusqu’à quatre annonces.'],
    errori: [['Le lien n’est pas reconnu', 'Il faut l’adresse d’une annonce Vinted, eBay ou Subito, pas celle d’une recherche ou d’un profil.'], ['« À vérifier »', 'La page n’a pas répondu : cela ne veut pas dire vendue. Je réessaie.'], ['J’ai supprimé la recherche', 'Les annonces enregistrées restent dans la liste de suivi.']],
  },
  anteprima: {
    titolo: 'Aperçu des résultats', sunto: 'Un essai à blanc : ce que la recherche trouverait maintenant, sans l’enregistrer et sans alertes.',
    passi: ['Dans le formulaire, touchez « Aperçu des résultats ».', 'Lisez les nombres : repérées, exactes, partielles, exclues. Touchez-les pour filtrer la liste.', 'Chaque annonce exclue dit pourquoi.', '« Ce que j’ai regardé » montre sites, pages, durées et erreurs éventuelles.', 'Changez une règle : les nombres se mettent à jour aussitôt sur les mêmes annonces.', 'Quand cela vous va, activez la recherche.'],
    errori: [['« Vous avez déjà fait beaucoup d’aperçus »', 'Il y a une limite par heure, à part des contrôles : vous pouvez activer la recherche sans aperçu.'], ['Aucun résultat', 'L’objet est peut-être rare : activez, je vous préviens dès qu’il sort. Ou raccourcissez le nom.']],
  },
};
export default guide;
