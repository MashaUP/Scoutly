import { voci, type Pagine } from './indice.ts';

const pagine: Pagine = {
  privacy: (i) => [
    { titolo: '', testo: ['Scoutly garde seulement ce qu’il faut pour chercher à votre place et vous prévenir. Pas de publicité, pas de statistiques de tiers, pas de vente de données.'] },
    { titolo: 'Qui traite les données', testo: [i.modo === 'casa' ? 'Ce Scoutly tourne sur votre ordinateur : les données y restent et le responsable, c’est vous.' : `Le responsable est la personne qui gère ce Scoutly.${i.contatto ? ` Pour toute demande : ${i.contatto}.` : ' Pour toute demande, utilisez les contacts en bas de la page.'}`] },
    { titolo: 'Ce qui est conservé', testo: [voci(
      i.esterni.google && 'Sur vous : nom et e-mail du compte Google avec lequel vous entrez, dates de connexion et type d’appareil (« Chrome sur Windows »). Le mot de passe Google ne passe jamais par ici.',
      'Vos recherches, horaires, préférences, canaux d’alerte, annonces enregistrées, notes et étiquettes.',
      'Des annonces : titre, description, prix, marque, taille, état, lieu, photo et lien. Rien sur le vendeur.',
      'Le journal des alertes envoyées : quand, sur quel canal, si elles sont parties.',
      i.esterni.posta && 'Si vous transférez les alertes e-mail de Subito : le nombre d’annonces lues dans chaque message. Le texte n’est pas gardé dans la base ; l’e-mail reste au plus une semaine dans la boîte de Scoutly après lecture.',
      i.esterni.gruppi && 'Si vous reliez des groupes Telegram : l’accès à votre compte, chiffré, votre nom Telegram et les noms des groupes choisis. Des messages, il ne reste que ce qui correspond à une de vos recherches, sans l’auteur. Le numéro de téléphone sert à entrer et n’est pas conservé.',
      i.esterni.whatsapp && 'Si vous choisissez WhatsApp : le numéro qui reçoit les alertes.',
      'Si vous ouvrez un signalement : ce que vous écrivez, l’image et le diagnostic que vous joignez.')] },
    { titolo: 'Pourquoi', testo: [voci('Pour rendre le service demandé : chercher, prévenir, retenir vos choix.', 'Avec votre consentement : notifications du navigateur, Telegram, WhatsApp, e-mails aux adresses confirmées. Vous le retirez quand vous voulez, depuis le canal ou les Réglages.', 'Pour garder le service sûr et en état de marche : connexions, erreurs techniques, limites contre les abus.')] },
    { titolo: 'Combien de temps', testo: [voci(
      `Annonces écartées par les règles : ${i.conservazione.scartati} jours. Annonces que le site ne montre plus : ${i.conservazione.annunci} jours, puis seul le numéro reste pour ne pas vous prévenir deux fois. Les annonces enregistrées restent jusqu’à ce que vous les enleviez.`,
      `Recherches à la corbeille : ${i.conservazione.cestino} jours. Notifications : ${i.conservazione.notifiche}. Alertes envoyées : ${i.conservazione.avvisi}. Signalements clos : ${i.conservazione.segnalazioni}. Erreurs techniques : ${i.conservazione.errori}.`,
      i.esterni.ebay && 'Données des annonces eBay : 6 heures au plus, comme le demande eBay.',
      'Le reste tant que vous gardez le compte. « Supprimer mon compte » arrête tout et l’efface après quatorze jours, ou tout de suite si vous le choisissez. Les sauvegardes, chiffrées, se renouvellent avec le temps et les données en disparaissent aussi.')] },
    { titolo: 'Qui d’autre les voit', testo: ['Aucun autre utilisateur, sauf ce que vous partagez par un lien. Ces services ne reçoivent que le nécessaire, et seulement s’ils sont utilisés :', voci(
      i.modo !== 'casa' && 'L’hébergeur du serveur et de la base de données de Scoutly.',
      i.esterni.copie && `Le dépôt des copies de sécurité (${i.esterni.copie}) : conserve des fichiers chiffrés qu’il ne peut pas ouvrir.`,
      i.esterni.google && 'Google : pour vous faire entrer.',
      (i.esterni.posta || i.esterni.email === 'gmail') && 'Google (Gmail) : reçoit les alertes Subito que vous transférez et, si activé, envoie les e-mails.',
      i.esterni.email === 'resend' && 'Resend : envoie les e-mails.', i.esterni.email === 'brevo' && 'Brevo : envoie les e-mails.',
      i.esterni.telegram && 'Telegram : remet les alertes du bot ; pour les groupes, il voit que Scoutly lit avec votre compte, comme un appareil de plus.',
      i.esterni.whatsapp && 'Meta (WhatsApp Business) : remet les alertes au numéro confirmé.',
      'Le service de notifications de votre navigateur (Google, Mozilla, Apple ou Microsoft) : remet les notifications, chiffrées.',
      'Les sites d’annonces : ils reçoivent les mots cherchés, sans savoir qui cherche.',
      i.esterni.ebay && 'eBay : si vous cherchez avec une photo, il reçoit la photo, que Scoutly ne garde pas.',
      i.esterni.assistente && `Assistant (${i.esterni.assistente}) : reçoit la phrase écrite dans « Dites-le avec vos mots », sans votre nom ni votre e-mail.`), 'Certains de ces services peuvent traiter des données hors de l’Union européenne, avec les garanties indiquées dans leurs conditions.'] },
    { titolo: 'Vos droits', testo: ['Dans Réglages › Compte, vous téléchargez, corrigez et effacez vos données. Vous pouvez aussi demander l’accès, la rectification, la limitation, la portabilité, vous opposer, et saisir votre autorité de protection des données (en Italie, le Garante).', 'Scoutly ne prend aucune décision automatique à votre sujet : il juge les annonces, pas les personnes.'] },
    { titolo: 'Comment elles sont protégées', testo: ['Liaisons chiffrées, accès et clés chiffrés dans la base, sauvegardes chiffrées, aucun mot de passe conservé. La personne qui gère voit combien de recherches vous avez, pas ce que vous cherchez ; chacune de ses actions est consignée.'] },
  ],
  cookie: () => [
    { titolo: '', testo: ['Scoutly n’utilise que les cookies et la mémoire du navigateur nécessaires à son fonctionnement. Aucun cookie de profilage, de publicité ou de statistiques de tiers : c’est pourquoi vous ne voyez pas de bandeau à accepter.'] },
    { titolo: 'Cookies', testo: [['__Host-scoutly : vous garde connecté. Il dure 60 jours après la dernière utilisation et disparaît à la déconnexion.', 'scoutly_giro : existe quelques minutes pendant que vous entrez avec Google et reconnaît votre retour.']] },
    { titolo: 'Mémoire du navigateur', testo: [['scoutly:lingua et scoutly:tema : langue et thème sur cet appareil.', 'scoutly:browser : le numéro du canal de notification de ce navigateur, si vous les activez.', 'scoutly:ricaricata : pour une session, évite de recharger la page deux fois après une mise à jour.']] },
    { titolo: 'Contenus d’autres sites', testo: ['Les photos des annonces viennent des serveurs des sites, qui voient l’adresse IP de la personne qui les regarde, comme pour toute image sur le web. La page ne leur dit pas d’où vous venez.'] },
    { titolo: 'Comment les enlever', testo: ['Déconnectez-vous de Scoutly ou effacez les données du site dans les réglages du navigateur. Sans le premier cookie, on ne peut pas rester connecté.'] },
  ],
  termini: () => [
    { titolo: 'Ce qu’il fait', testo: ['Scoutly surveille pour vous des annonces publiques et, si vous les reliez, les groupes Telegram où vous êtes déjà, puis vous prévient. Il n’achète pas, ne vend pas, ne négocie pas et n’écrit à personne. Le lien mène toujours à l’annonce d’origine.', 'Il n’est ni lié à Vinted, eBay, Subito, Wallapop, Telegram ou WhatsApp, ni approuvé ou parrainé par eux. Les noms appartiennent à leurs propriétaires.'] },
    { titolo: 'Ce qu’il ne peut pas garantir', testo: ['Une annonce peut échapper, arriver en retard, être déjà vendue ou mal décrite. Le prix et la disponibilité qui comptent sont ceux du site. Si un site demande de s’arrêter ou de ralentir, Scoutly le fait : une source peut donc manquer, parfois longtemps.', 'La note de prix et les prix moyens sont des estimations sur les annonces lues, pas des expertises. C’est vous qui décidez et concluez l’achat, avec les règles et protections du site.'] },
    { titolo: 'Ce qu’il vous demande', testo: ['De l’utiliser pour chercher des objets, pas pour surveiller des personnes ; de n’ajouter que les adresses, numéros et groupes de personnes d’accord ; de respecter les conditions des sites utilisés ; de ne pas chercher à contourner limites et protections.'] },
    { titolo: 'Prix', testo: ['Il est gratuit pour le moment, avec des limites qui servent à arrêter les abus. Si des offres payantes arrivent un jour, vous le saurez avant et pourrez partir avec vos données.'] },
    { titolo: 'Si vous arrêtez, ou s’il s’arrête', testo: ['Vous supprimez le compte quand vous voulez, dans les Réglages. La personne qui gère Scoutly peut suspendre un compte utilisé contre ces règles, en disant pourquoi, ou fermer le service, en prévenant si possible.'] },
    { titolo: 'Responsabilité', testo: ['Le service est fourni en l’état. Dans les limites permises par la loi, la personne qui le gère ne répond pas des occasions manquées, des achats ratés ou des pannes des sites. Les droits que la loi vous reconnaît et qui ne peuvent être exclus demeurent.'] },
  ],
};
export default pagine;
