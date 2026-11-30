// Guide d'utilisation intégré (touche F1).
export const GUIDE = `
<h3>Présentation</h3>
<p><b>Greffier</b> consigne une réunion du début à la fin : il enregistre la séance ou reçoit son audio, transcrit les paroles sur l'ordinateur, aide à attribuer chaque intervention et rédige le <b>compte rendu</b>, le <b>procès-verbal</b> ou le <b>rapport</b>. Le document se modifie sur une page A4 puis s'exporte en Word ou en PDF.</p>
<p>Le travail suit quatre étapes, visibles en haut de chaque séance : <b>I. Séance</b>, <b>II. Captation</b>, <b>III. Transcription</b>, <b>IV. Rédaction</b>.</p>

<h3>Installation</h3>
<p>Lancez <b>Greffier-Installation-1.0.0.exe</b>. Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur <b>Informations complémentaires</b> puis <b>Exécuter quand même</b>. Pour un fichier reçu par Internet : clic droit, <b>Propriétés</b>, cochez <b>Débloquer</b>. Sur ordinateur, Greffier s'installe pour votre compte, sans droits d'administrateur, et crée un raccourci dans le menu Démarrer.</p>
<p>La version portable se lance directement, sans installation : le fichier <b>Greffier.exe</b> suffit.</p>

<h3>Sur le téléphone Android</h3>
<p>Envoyez <b>Greffier-1.0.0.apk</b> sur le téléphone (WhatsApp, câble ou carte mémoire), ouvrez-le et autorisez « Installer des applications inconnues » pour cette seule source. Au premier enregistrement, Android demande l'accès au micro : acceptez.</p>
<p>Pendant l'enregistrement, l'écran reste allumé : un écran éteint couperait le micro. Branchez le téléphone pour une longue réunion. Le bouton Retour ferme d'abord la fenêtre ouverte.</p>
<p>Sur téléphone, choisissez le modèle <b>Léger</b> (réglage par défaut) : la transcription en direct suit mieux la parole. Pour une précision supérieure, retranscrivez après la séance avec le modèle Équilibré.</p>
<p>Pour passer une séance du téléphone à l'ordinateur : <b>Paramètres › Sauvegarde › Sauvegarder</b> sur le téléphone, envoyez le fichier <b>.greffier</b> à l'ordinateur, puis <b>Fichier › Restaurer</b>. Pour un simple audio, utilisez <b>Transcription › Exporter › Audio</b> puis importez-le sur l'ordinateur.</p>

<h3>Ouverture et confidentialité</h3>
<p>Greffier s'ouvre directement, sans code ni mot de passe. La base reste chiffrée sur l'appareil (AES-256) avec une clé propre à cet appareil ; la protection de l'ordinateur ou du téléphone (session Windows, verrouillage de l'écran) protège l'accès.</p>

<h3>Paramètres de l'organisation</h3>
<p>Dans <b>Paramètres › Organisation</b>, indiquez le nom (paroisse, service, institution), la ligne secondaire (diocèse, direction), l'adresse, le contact, la ville de la formule « Fait à » et le logo. Ces éléments composent l'en-tête de chaque document.</p>
<p>Dans <b>Paramètres › Documents</b>, choisissez la police des fichiers Word et la qualité des signataires, par exemple « Le Curé, Président du Conseil ».</p>

<h3>I. La fiche de la séance</h3>
<p>Renseignez l'instance avec son article (« le Conseil pastoral paroissial »), la nature, la date, les heures, le lieu, le président et le secrétaire de séance. Ces informations alimentent la formule d'ouverture du procès-verbal : « L'an deux mille vingt-six, le trente novembre, à dix heures… ».</p>
<p><b>Participants</b> : nom, qualité, statut (présent, excusé, absent, invité). « Coller une liste » ajoute une liste entière, un nom par ligne. « Reprendre d'une séance » recopie les membres d'une réunion précédente. Une nouvelle séance reprend d'office l'instance et les participants de la dernière.</p>
<p><b>Ordre du jour</b> : un point par ligne ; la touche Entrée crée le point suivant.</p>

<h3>II. Enregistrer une réunion</h3>
<p>Posez l'ordinateur au centre de la table, ou branchez un micro de conférence. Cliquez sur le grand bouton rouge. Le sismographe montre la voix captée ; le chronomètre donne la durée. L'audio s'écrit sur le disque au fur et à mesure : une coupure de courant n'emporte que les dernières secondes.</p>
<p>Pendant la séance, la colonne de droite sert de pupitre au secrétaire :</p>
<ul>
<li><b>Qui parle ?</b> Touchez le nom de la personne qui prend la parole, ou tapez son numéro (1 à 9). Chaque passage est attribué à cette personne.</li>
<li><b>Ordre du jour</b> : « Point suivant » (flèche droite) quand la réunion aborde le point suivant. La transcription se range par point.</li>
<li><b>Marquer l'instant</b> : Décision (D), Action (A), Vote (V), À retenir (N). Le passage concerné reçoit l'étiquette et figure dans le récapitulatif du document.</li>
</ul>
<p>La barre d'espace met en pause ; « Terminer » arrête et conserve l'enregistrement. Pour une réunion en plusieurs temps, relancez l'enregistrement : Greffier propose de poursuivre à la suite.</p>

<h3>Transcription hors ligne</h3>
<p>Greffier transcrit avec le modèle <b>Whisper</b>, exécuté sur l'ordinateur. L'audio ne quitte jamais la machine. Au premier usage, le modèle se télécharge une seule fois (Internet nécessaire), puis tout fonctionne sans connexion.</p>
<p>Trois modèles, dans <b>Paramètres › Transcription</b> : <b>Léger</b> (rapide, ordinateurs modestes), <b>Équilibré</b> (recommandé), <b>Haute précision</b> (ordinateur récent avec carte graphique). Sur un ordinateur lent, la transcription en direct prend du retard : l'indicateur « retard » l'affiche, et la transcription se termine après la séance.</p>

<h3>Importer un audio</h3>
<p>« Importer » accepte MP3, M4A, AAC, WAV, OGG, OPUS, FLAC, WEBM et les notes vocales WhatsApp. Greffier convertit le fichier, puis transcrit la totalité avec une barre de progression et une estimation du temps restant. « Arrêter » suspend la transcription ; « Reprendre » la poursuit plus tard à l'endroit exact.</p>

<h3>III. Relire la transcription</h3>
<p>Chaque passage montre son horodatage, son orateur, son texte et ses étiquettes.</p>
<ul>
<li>Cliquez sur l'horodatage pour <b>écouter</b> le passage ; le texte lu se surligne.</li>
<li>Cliquez dans le texte pour <b>corriger</b> : noms propres, chiffres, termes techniques.</li>
<li>Choisissez l'<b>orateur</b> dans la liste ; « Autre… » ajoute un intervenant.</li>
<li>Les étiquettes <b>DÉC</b>, <b>ACT</b>, <b>VOTE</b>, <b>NOTE</b> marquent ou retirent une décision, une action, un vote, un point à retenir.</li>
<li>Le bouton <b>¶</b> fait commencer un point de l'ordre du jour à ce passage : utile pour un audio importé.</li>
<li>« Passage » ajoute un texte écrit à la main ; « × » supprime un passage.</li>
</ul>
<p>« Exporter » donne la transcription intégrale en Word, en texte pour Claude ou ChatGPT, et l'audio en WAV.</p>

<h3>IV. Rédiger le document</h3>
<p>Choisissez le type de document :</p>
<ul>
<li><b>Compte rendu</b> : informations, participants, synthèse, échanges par point, décisions, tableau des actions.</li>
<li><b>Procès-verbal</b> : formule d'ouverture en toutes lettres, présences, quorum, délibérations par point, décisions numérotées, votes, clôture, signatures.</li>
<li><b>Rapport</b> : introduction, déroulement, analyse, constats, difficultés, recommandations, conclusion.</li>
</ul>
<p>Trois modes de rédaction :</p>
<ul>
<li><b>Avec Claude</b> ou <b>avec ChatGPT</b> : Greffier prépare une demande complète (fiche, ordre du jour, transcription horodatée, consignes de fidélité et de style) et la copie. Ouvrez le site, collez, envoyez ; copiez la réponse et collez-la dans Greffier. L'en-tête, le titre, la formule « Fait à » et les signatures s'ajoutent d'eux-mêmes. Aucune clé ni abonnement payant dans le logiciel : votre compte Claude ou ChatGPT suffit.</li>
<li><b>Rédaction locale</b> : sans Internet. Greffier pose toute la structure du document et cite fidèlement les interventions, point par point. Vous reformulez ensuite à votre convenance.</li>
</ul>
<p>Les zones <span style="background:#F5E3A1;padding:0 3px">[à compléter]</span> signalent une information manquante. Elles restent surlignées dans Word pour être repérées avant signature.</p>

<h3>Modifier la page</h3>
<p>La page A4 se modifie directement : styles de paragraphe, gras, italique, souligné, listes, alignements, tableaux. Le bouton en forme de sceau actualise l'en-tête et les signatures après un changement des paramètres ou de la fiche. Le collage depuis Word, Claude ou ChatGPT garde la structure (titres, listes, tableaux) et retire les mises en forme parasites.</p>
<p><b>Relecture par Claude</b> ou par ChatGPT envoie le document rédigé pour une correction de la langue et du style, sans ajout d'information.</p>

<h3>Exporter en Word et en PDF</h3>
<p><b>Word (.docx)</b> : document A4 avec en-tête, logo, titres, listes numérotées, tableaux, signatures et numéros de page « Page 1 sur 3 ». Il s'ouvre dans Word, LibreOffice ou Google Docs.</p>
<p><b>PDF ou impression</b> (Ctrl+P) : choisissez l'imprimante « Enregistrer au format PDF » ou « Microsoft Print to PDF » pour obtenir le fichier.</p>
<p><b>Copier le texte</b> : le document se colle dans un courriel, WhatsApp ou un autre logiciel.</p>

<h3>Sauvegarde et restauration</h3>
<p>Une copie de la base se fait chaque jour à l'ouverture ; les soixante dernières sont gardées (<b>Fichier › Dossier des sauvegardes</b>). <b>Fichier › Sauvegarder la base sur une clé USB</b> produit une copie à emporter. <b>Fichier › Restaurer</b> remplace la base par une sauvegarde, faite sur cet appareil ou sur un autre ; une copie de la base actuelle est faite avant. Gardez les sauvegardes en lieu sûr : elles s'ouvrent sur n'importe quel appareil où Greffier est installé.</p>
<p>Les fichiers audio restent dans le dossier de données de Greffier. Pour garder l'audio d'une séance ailleurs : <b>Transcription › Exporter › Audio</b>.</p>

<h3>Raccourcis</h3>
<ul>
<li><b>Ctrl+N</b> nouvelle séance et enregistrement ; <b>Ctrl+O</b> importer un audio</li>
<li><b>Ctrl+P</b> imprimer ou PDF ; <b>F1</b> ce guide ; <b>F11</b> plein écran</li>
<li>Pendant l'enregistrement : <b>1 à 9</b> orateur, <b>→</b> point suivant, <b>←</b> point précédent, <b>D</b> décision, <b>A</b> action, <b>V</b> vote, <b>N</b> à retenir, <b>Espace</b> pause</li>
<li><b>Ctrl+= / Ctrl+- / Ctrl+0</b> agrandir, réduire, taille normale</li>
</ul>

<h3>Questions fréquentes</h3>
<p><b>Le micro ne capte rien.</b> Windows › Paramètres › Confidentialité › Microphone : autorisez les applications de bureau. Choisissez le bon micro dans la liste de la captation.</p>
<p><b>La transcription ne démarre pas.</b> Au premier usage, le modèle se télécharge : vérifiez la connexion. Ensuite, aucune connexion n'est nécessaire.</p>
<p><b>La transcription est lente.</b> Choisissez le modèle Léger, ou laissez la transcription se terminer après la séance. Le calcul par carte graphique accélère nettement.</p>
<p><b>Les noms propres sont mal écrits.</b> Corrigez-les dans la transcription, ou laissez Claude et ChatGPT les harmoniser : la liste des participants leur est transmise.</p>
<p><b>Changer d'ordinateur ou de téléphone.</b> Sauvegardez la base, installez Greffier sur le nouvel appareil, puis restaurez la sauvegarde.</p>
<p><b>Le micro du téléphone s'arrête.</b> Gardez Greffier au premier plan, écran allumé ; un appel téléphonique interrompt aussi la captation. Relancez l'enregistrement : Greffier poursuit à la suite.</p>
`;
