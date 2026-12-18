# DEUX RIVES : cahier des charges (étape 1)

Version 0.2, 18 décembre 2026. Document soumis à validation.
Outil destiné à une pratique de coaching de couples.

Nom de travail proposé : **Deux Rives**. Deux rives bordent un même fleuve : chacune garde sa terre, l'eau qui passe entre elles leur appartient à toutes les deux. L'image porte la règle centrale du logiciel, la confidentialité de chaque partenaire au service d'un bien commun. Elle donne aussi la ligne graphique aquatique : lagune d'Ébrié, pirogue, crue et décrue, sans bulles ni dégradés génériques. Autres noms possibles : Lagune, Pirogue, Confluence.

---

## 1. Trois décisions à valider avant l'étape 2

| Point | Recommandation | Raison |
|---|---|---|
| Plateformes | Application Android (prioritaire) + version web légère pour ordinateur et pour le tableau de bord chercheur | Les couples visés répondent surtout sur téléphone ; le chercheur travaille sur ordinateur |
| Mode | En ligne, avec saisie hors connexion et envoi différé | Deux partenaires sur deux téléphones, un tableau de bord agrégé : un serveur central s'impose. La saisie hors ligne protège contre les coupures de réseau |
| Utilisateurs | La coach (utilisatrice professionnelle principale), les couples qu'elle accompagne (comptes séparés), un rôle chercheur et un rôle administrateur qu'elle peut tenir elle-même | Voir section 2 |

La pile technique (React Native ou Kotlin, FastAPI, PostgreSQL) sera justifiée à l'étape 3, avec ses alternatives. Ce logiciel sort du cadre habituel « poste unique hors ligne » : un serveur hébergé entraîne un coût mensuel, chiffré et soumis à votre accord avant toute installation.

---

## 2. Utilisateurs finaux

| Utilisateur | Ce qu'il fait dans Deux Rives | Ce qu'il voit |
|---|---|---|
| **Partenaire** (homme ou femme, 18 ans et plus) | Donne son consentement, répond aux questionnaires individuels et conjoints, fait ses check-ins, suit des exercices | Ses propres réponses ; les résultats conjoints ; les dimensions agrégées du couple quand les deux ont répondu. Jamais les réponses individuelles de l'autre |
| **Participant seul** (cohorte C surtout) | Répond seul quand le conjoint refuse ou quand la séparation est engagée | Ses propres résultats et des ressources |
| **Coach** (accompagnatrice des couples) | Invite ses clients, suit leur évolution entre les séances, prépare ses séances à partir de ce que chaque client accepte de partager, propose des exercices, oriente vers un professionnel de santé quand la situation le demande | Les dimensions du couple et ce que chaque partenaire choisit de lui partager ; jamais une réponse individuelle sans accord exprès |
| **Professionnel extérieur** (psychologue, thérapeute conjugal, médecin, conseiller religieux, juriste) | Reçoit une orientation seulement si la personne la demande | Ce que la personne lui partage, rien de plus |
| **Chercheur** | Analyse les données pseudonymisées et agrégées par cohorte, exporte des jeux de données | Des agrégats ; aucune identité ; aucun groupe de moins de 5 couples |
| **Administrateur** | Gère les comptes coachs et chercheurs, les questionnaires, les annuaires de ressources, les langues | Les paramètres ; aucune réponse individuelle |
| **Responsable protection des données** | Traite les demandes d'accès, de rectification et de suppression ; relit le journal des accès | Le journal des accès et les demandes ; aucune réponse en clair |

Hypothèse à confirmer : la coach exerce seule au départ ; le logiciel accepte ensuite d'autres coachs, chacun voyant uniquement ses propres clients. Les couples accompagnés forment le premier vivier de l'étude pilote, avec un consentement recherche distinct du consentement au coaching.

---

## 3. Problème réel

Aujourd'hui, un couple en difficulté arrive chez le coach, le conseiller ou l'avocat quand la confiance est déjà rompue. Les signaux précoces (critique répétée, silence qui s'installe, dettes cachées, ingérence de la belle-famille, deuil d'un enfant, chômage) passent inaperçus faute de repère. Les données africaines sur ces trajectoires restent rares : la plupart des échelles validées viennent d'Amérique du Nord et d'Europe.

Deux Rives remplace :
- l'entretien unique de préparation au mariage, sans suivi après la célébration ;
- les notes de séance de la coach, dispersées entre carnets et téléphone, inexploitables pour suivre un couple dans le temps ;
- le silence entre deux séances, quand rien ne permet de voir si le couple progresse ou se dégrade ;
- l'intuition seule pour décider quand orienter un couple.

Gain attendu : préparer chaque séance en dix minutes, repérer une dégradation des mois avant la crise ouverte, orienter tôt, et produire une connaissance locale sur ce qui fragilise ou protège un couple en Côte d'Ivoire.

Limite affirmée dans tout le logiciel : Deux Rives aide à voir et à agir ; il ne prononce aucun verdict sur l'avenir d'un couple.

---

## 4. Fonctions retenues pour la version 1

Chaque fonction est rattachée à un utilisateur. Le détail se trouve dans les user stories (section 7).

| N° | Fonction | Utilisateur | Problème résolu |
|---|---|---|---|
| F1 | Inscription du couple par invitation, consentement séparé et explicite de chaque partenaire | Partenaire | Aucun partenaire engagé à son insu |
| F2 | Participation individuelle possible sans le conjoint | Participant seul | La cohorte C reste étudiable |
| F3 | Questionnaire initial : tronc commun + module de cohorte (A, B ou C) | Partenaire | Comparer les trois cohortes |
| F4 | Questionnaires individuels confidentiels et questionnaires conjoints | Partenaire | Parler librement sans crainte |
| F5 | Check-in court (5 à 8 questions, moins de 3 minutes), hebdomadaire ou mensuel au choix | Partenaire | Suivre l'évolution dans le temps |
| F6 | Tableau de bord du couple : dimensions, tendances, points forts, points de vigilance | Partenaire | Voir où agir |
| F7 | Score de risque multidimensionnel expliqué, sans note unique | Partenaire, chercheur | Lisibilité et honnêteté du résultat |
| F8 | Moteur d'alertes : baisse durable, hausse des conflits, retrait émotionnel | Partenaire, coach | Agir tôt |
| F9 | Filtre de sécurité : violence, contrôle coercitif, détresse, idées suicidaires | Partenaire | Protéger avant d'accompagner |
| F10 | Module de prévention : exercices guidés, rappels, conseils, séance avec la coach, orientation vers un professionnel de santé | Partenaire | Passer du constat à l'action |
| F11 | Annuaire de ressources (psychologues, thérapeutes, écoute, urgence, aide juridique) modifiable | Coach, administrateur | Orienter localement |
| F11b | Espace coach : liste de ses couples, alertes, résumé de préparation de séance, attribution d'exercices, notes de séance chiffrées | Coach | Suivre chaque couple entre les séances |
| F12 | Tableau de bord chercheur : agrégats par cohorte, statistiques descriptives, export CSV pseudonymisé | Chercheur | Produire la connaissance |
| F13 | Gestion du consentement : retrait, export de ses données, suppression | Partenaire, responsable données | Droits RGPD et loi ivoirienne |
| F14 | Journal des accès inviolable | Responsable données | Traçabilité |
| F15 | Français complet ; structure prête pour l'anglais et des langues locales (baoulé, dioula) | Tous | Accessibilité |
| F16 | Mode faible bande passante : application légère, saisie hors ligne, envoi différé, pas d'image lourde | Partenaire | Réseau 3G instable, forfaits limités |
| F17 | Bouton « sortie rapide » et verrouillage par code | Partenaire | Téléphone partagé ou surveillé |

---

## 5. Hors périmètre de la version 1

Rangé dans BACKLOG.md : messagerie entre partenaires, téléconsultation vidéo, prédiction par apprentissage automatique, version iPhone, notifications par SMS, langues locales enregistrées en audio, prise de rendez-vous en ligne avec la coach, facturation des séances, paiement.

Le score de risque de la version 1 repose sur des règles explicites tirées des instruments validés. Aucun modèle prédictif entraîné ne sera utilisé avant l'étude pilote et l'audit des biais (étape 7).

---

## 6. Niveau d'ambition

- **Mode** : serveur central en ligne, application mobile avec cache local chiffré.
- **Volume** : étude pilote de 150 à 300 couples (50 à 100 par cohorte), puis quelques milliers de comptes.
- **Gravité d'une perte ou d'une fuite** : maximale. Les données touchent la vie intime, la sexualité, la santé mentale, la religion et parfois des violences. Une fuite expose des personnes à un danger réel. Ce niveau impose chiffrement, pseudonymisation, autorisation préalable de l'ARTCI et avis d'un comité d'éthique avant toute collecte réelle.
- **Coût** : hébergement à annoncer et approuver à l'étape 3.

---

## 7. User stories

Format : *En tant que…, je veux…, afin de…*, suivi des critères d'acceptation (CA).

### 7.1 Inscription et consentement

**US-01** En tant que partenaire, je veux créer un compte avec un numéro de téléphone ou une adresse électronique et un code personnel, afin d'accéder à l'application sans donner mon nom.
- CA : le nom réel reste facultatif ; un pseudonyme suffit.
- CA : âge déclaré de 18 ans au moins, sinon inscription refusée.
- CA : le code personnel déverrouille l'application à chaque ouverture.

**US-02** En tant que partenaire, je veux lire une notice de consentement claire, en phrases courtes, avant toute question, afin de savoir ce que deviennent mes réponses.
- CA : la notice dit qui voit quoi, combien de temps les données sont gardées, comment se retirer, et que l'outil ne remplace pas un professionnel.
- CA : chaque usage fait l'objet d'une case distincte, décochée par défaut : (a) suivi personnel, (b) usage du couple, (c) recherche anonymisée, (d) partage de résumés avec la coach.
- CA : le consentement est daté, versionné et conservé.
- CA : la notice existe en lecture audio pour les personnes peu alphabétisées.

**US-03** En tant que partenaire inscrit, je veux inviter mon conjoint par un code ou un lien, afin que nous formions un couple dans l'application.
- CA : le couple existe seulement quand le second partenaire a lui-même lu la notice et consenti.
- CA : l'invitation expire après 7 jours.
- CA : l'invité peut refuser sans que l'invitant reçoive la raison.

**US-04** En tant que personne dont le conjoint refuse, je veux participer seul, afin de suivre ma propre situation.
- CA : le parcours individuel donne accès aux questionnaires individuels, au tableau de bord personnel et aux ressources.
- CA : aucune mention du conjoint absent n'apparaît comme reproche.

**US-05** En tant que partenaire, je veux retirer mon consentement à tout moment, afin de rester libre.
- CA : le retrait se fait en deux gestes depuis le menu Mes données.
- CA : je choisis entre « arrêter et garder mes données », « arrêter et supprimer mes données », « retirer seulement l'usage recherche ».
- CA : la suppression efface mes réponses individuelles sous 30 jours, sauvegardes comprises ; les agrégats déjà publiés restent, car ils ne contiennent aucune donnée identifiable.
- CA : si un partenaire se retire, l'autre est informé seulement que le suivi de couple s'arrête, sans motif ni détail.

### 7.2 Questionnaires

**US-06** En tant que partenaire, je veux indiquer ma situation (marié depuis moins de 3 ans, ensemble depuis 10 ans et plus, séparation en cours), afin de recevoir le questionnaire adapté.
- CA : l'appartenance à une cohorte se déduit de la date d'union et de la situation déclarée.
- CA : les couples entre 3 et 10 ans d'union entrent dans un groupe « intermédiaire » avec le tronc commun seul.
- CA : le type d'union est noté (civil, religieux, coutumier, union libre, plusieurs à la fois), car il pèse en contexte ivoirien.

**US-07** En tant que partenaire, je veux répondre au questionnaire individuel en plusieurs fois, afin de l'adapter à mon temps.
- CA : sauvegarde automatique à chaque réponse, même hors connexion.
- CA : barre de progression par section ; durée estimée affichée (environ 20 minutes au total).
- CA : chaque question sensible porte l'option « je préfère ne pas répondre ».

**US-08** En tant que partenaire, je veux être sûr que mon conjoint ne verra jamais mes réponses individuelles, afin de répondre avec sincérité.
- CA : rappel visible en tête de chaque questionnaire individuel.
- CA : aucune réponse individuelle, aucun score individuel n'apparaît dans l'écran du conjoint, ni dans une notification, ni dans un résumé destiné à la coach sans mon accord exprès.
- CA : les dimensions du couple affichées sont calculées sur les deux réponses ensemble ; une dimension où l'écart entre partenaires permettrait de deviner une réponse individuelle s'affiche en termes généraux.

**US-09** En tant que couple, je veux remplir ensemble un questionnaire conjoint (projets, rituels, répartition des tâches, budget), afin de dialoguer sur nos réponses.
- CA : le questionnaire conjoint se remplit sur un seul téléphone, les deux présents, avec confirmation des deux codes.
- CA : le questionnaire conjoint contient zéro question sur la violence ou la détresse.

**US-10** En tant que partenaire, je veux faire un check-in de moins de 3 minutes, afin de suivre notre évolution sans lassitude.
- CA : 5 à 8 questions, échelle visuelle simple.
- CA : fréquence hebdomadaire ou mensuelle, choisie par chaque partenaire.
- CA : rappel discret, dont le texte ne révèle rien (« Deux Rives : un moment pour vous »).

### 7.3 Tableau de bord et score

**US-11** En tant que partenaire, je veux voir les dimensions de notre relation sous forme de jauges expliquées, afin de comprendre nos forces et nos fragilités.
- CA : 7 à 9 dimensions distinctes (définies à l'étape 2), chacune avec trois niveaux : solide, à surveiller, fragile.
- CA : chaque dimension ouvre une explication en deux ou trois phrases et un exercice associé.
- CA : aucun pourcentage de « risque de divorce » n'est affiché.
- CA : la mention « Deux Rives aide à réfléchir ; il ne prédit pas l'avenir de votre couple » figure sur l'écran.

**US-12** En tant que partenaire, je veux voir l'évolution de chaque dimension sur plusieurs mois, afin de mesurer nos progrès.
- CA : courbe simple par dimension, sur 3, 6 ou 12 mois.
- CA : une période sans réponse apparaît comme une interruption, sans interpolation.

**US-13** En tant que partenaire, je veux que les points forts apparaissent avant les points de vigilance, afin de partir de ce qui tient.

### 7.4 Alertes et sécurité

**US-14** En tant que partenaire, je veux être prévenu quand une dimension baisse durablement, afin d'agir avant la crise.
- CA : une alerte naît d'une tendance sur au moins trois check-ins ou de deux mesures confirmées, jamais d'une seule réponse.
- CA : l'alerte propose une action précise (exercice, conversation guidée, séance avec la coach).
- CA : chaque partenaire reçoit l'alerte issue de ses propres réponses ; l'alerte de couple naît des données communes.

**US-15** En tant que personne exposée à la violence ou au contrôle coercitif, je veux recevoir une orientation vers une aide sûre, afin de me protéger.
- CA : des questions de dépistage validées repèrent la violence physique, sexuelle, psychologique, économique et le contrôle (surveillance du téléphone, privation d'argent, isolement).
- CA : dès qu'un signal apparaît, l'application suspend pour cette personne et pour le couple tout exercice de réconciliation, de dialogue ou de questionnaire conjoint, sans en expliquer la raison au conjoint.
- CA : la personne voit les ressources d'aide et de sécurité (écoute, centre d'accueil, plateforme de lutte contre les violences basées sur le genre, police, aide juridique).
- CA : aucune notification ni aucun changement visible chez le conjoint ne trahit ce signalement.

**US-16** En tant que personne en détresse, je veux voir immédiatement les numéros d'urgence, afin d'obtenir du secours.
- CA : une réponse indiquant des idées suicidaires ou un danger immédiat déclenche un écran plein avec les numéros d'urgence de Côte d'Ivoire et une ressource d'écoute.
- CA : la coach reçoit une alerte de sécurité seulement si la personne y a consenti à l'inscription ; elle reçoit alors le niveau d'alerte, sans le contenu des réponses.
- CA : l'écran reste accessible en permanence depuis le menu (« Besoin d'aide maintenant »).
- CA : l'écran fonctionne hors connexion.

**US-17** En tant que personne dont le téléphone peut être regardé par un autre, je veux une sortie rapide, afin de fermer l'application en un geste.
- CA : un bouton visible sur chaque écran ferme l'application et affiche un écran neutre.
- CA : l'icône et le nom affichés sur le téléphone peuvent être rendus discrets (option).

### 7.5 Prévention

**US-18** En tant que couple, je veux des exercices guidés courts liés à nos points de vigilance, afin de progresser concrètement.
- CA : exercices de 5 à 15 minutes : conversation sur la journée, expression d'un reproche sans critique de la personne, tentative de réparation après une dispute, budget partagé, frontières avec la famille élargie, temps à deux.
- CA : chaque exercice indique sa source scientifique.
- CA : exercices bloqués par le filtre de sécurité (US-15).

**US-19** En tant que partenaire, je veux être orienté vers un psychologue, un thérapeute ou un médecin quand la situation dépasse le coaching, afin d'être accompagné par une personne compétente.
- CA : annuaire filtrable par ville, langue, type (psychologue, thérapeute conjugal, médecin, conseiller religieux, juriste) et coût.
- CA : la personne choisit ce qu'elle partage ; rien n'est transmis par défaut.

### 7.6 Espace coach

**US-26** En tant que coach, je veux inviter un couple que j'accompagne, afin qu'il commence son suivi dans l'application.
- CA : invitation par code ; chaque partenaire consent séparément, y compris au partage avec moi.
- CA : je vois uniquement les couples qui m'ont rattachée à leur compte.

**US-27** En tant que coach, je veux un résumé de préparation avant chaque séance, afin de commencer là où le couple en est.
- CA : évolution des dimensions depuis la dernière séance, alertes actives, exercices faits ou laissés.
- CA : le résumé contient uniquement ce que chaque partenaire a accepté de partager.

**US-28** En tant que coach, je veux attribuer un exercice à un couple et voir s'il a été fait, afin de prolonger la séance.
- CA : l'attribution est bloquée quand le filtre de sécurité est actif (US-15).

**US-29** En tant que coach, je veux tenir des notes de séance privées, afin de garder la mémoire de l'accompagnement.
- CA : notes chiffrées, visibles par moi seule, jamais exportées vers la recherche.

**US-30** En tant que coach, je veux que l'application me signale quand un couple a besoin d'un professionnel de santé ou d'une aide de sécurité, afin d'orienter sans dépasser mon rôle.
- CA : l'application rappelle que le coaching ne traite ni la violence ni la détresse psychique, et propose l'annuaire.

**US-31** En tant que couple, je veux pouvoir quitter l'accompagnement de la coach sans perdre mon suivi personnel, afin de rester libre.
- CA : le détachement coupe immédiatement l'accès de la coach ; ses notes restent chez elle.

### 7.7 Recherche et administration

**US-20** En tant que chercheur, je veux comparer les trois cohortes sur le tronc commun, afin d'identifier les facteurs de vulnérabilité.
- CA : agrégats par cohorte, sexe, tranche d'âge, durée d'union, type d'union, religion déclarée, niveau d'études, milieu urbain ou rural.
- CA : toute case de moins de 5 couples est masquée.
- CA : statistiques descriptives (moyenne, écart-type, distribution) et fiabilité interne (alpha de Cronbach) par échelle.

**US-21** En tant que chercheur, je veux exporter un jeu de données pseudonymisé, afin de l'analyser dans R, SPSS ou Stata.
- CA : export CSV avec dictionnaire des variables.
- CA : identifiants remplacés par des codes propres à chaque export.
- CA : chaque export est journalisé (qui, quand, quel filtre) et exige une raison écrite.
- CA : aucun texte libre n'est exporté sans relecture et anonymisation.

**US-22** En tant qu'administrateur, je veux modifier l'annuaire des ressources et les textes d'aide, afin de les tenir à jour.

**US-23** En tant qu'administrateur, je veux versionner les questionnaires, afin que les réponses restent comparables dans le temps.
- CA : une question modifiée crée une nouvelle version ; les anciennes réponses gardent leur version.

**US-24** En tant que responsable de la protection des données, je veux consulter le journal des accès et traiter les demandes des personnes, afin de répondre dans les délais légaux.

**US-25** En tant qu'administrateur, je veux un rapport d'audit des biais avant toute activation des scores pour un nouveau public, afin d'éviter qu'un score défavorise un groupe (culture, religion, sexe, niveau d'études).

---

## 8. Exigences transversales

### Confidentialité entre partenaires
Règle absolue : aucune réponse individuelle d'un partenaire ne parvient à l'autre, par aucun canal (écran, notification, export, résumé de la coach, journal). Le contrôle se fait sur le serveur, jamais dans la seule interface.

### Éthique et cadre légal
- Loi n° 2013-450 du 19 juin 2013 relative à la protection des données à caractère personnel (Côte d'Ivoire) ; déclaration et demande d'autorisation préalable auprès de l'ARTCI pour des données sensibles (vie sexuelle, santé, opinions religieuses).
- Règlement (UE) 2016/679 (RGPD) dès qu'une personne réside dans l'Union européenne ou qu'un prestataire y héberge les données.
- Avis d'un comité d'éthique de la recherche (Comité National d'Éthique des Sciences de la Vie et de la Santé) avant l'étude pilote.
- Annuaire des ressources d'urgence et des lignes d'écoute : numéros à vérifier un par un auprès des institutions avant mise en service.

### Sécurité
Chiffrement en transit (TLS 1.3) et au repos ; cache mobile chiffré ; pseudonymisation dès la collecte, table d'identité séparée et chiffrée par une clé distincte ; minimisation des données ; journal des accès ; sauvegardes chiffrées. Le plan complet fait l'objet de l'étape 8.

### Faible bande passante
Application Android de moins de 15 Mo ; écrans sans image lourde ; décor aquatique dessiné en SVG et CSS ; envoi groupé des réponses dès que le réseau revient ; fonctionnement sur Android 7 et plus.

### Accessibilité
Phrases courtes ; échelles illustrées ; lecture audio des consignes ; contraste suffisant ; texte agrandissable.

### Identité visuelle (préfigure l'étape 4)
Inspirée de la lagune et du fleuve plutôt que de l'océan générique : bleu-vert profond de la lagune Ébrié au crépuscule, sable ocre des berges, blanc du pagne, une touche orange de pirogue pour les actions. Lignes d'eau dessinées à la main, motifs de filet de pêche, courbes de crue pour les graphiques d'évolution. Typographie à caractère, sans police système par défaut. Ce choix distingue Deux Rives des interfaces bleu-dégradé à bulles reconnaissables comme production automatique.

---

## 9. Critères de réussite de la version 1

- Un couple s'inscrit et termine le questionnaire initial en moins de 30 minutes cumulées.
- 60 % des participants font au moins 6 check-ins sur 3 mois.
- Zéro réponse individuelle visible par le conjoint lors des tests d'intrusion.
- Le filtre de sécurité réagit dans 100 % des cas de test de violence et de détresse.
- L'application s'ouvre et enregistre sans réseau sur un téléphone Android d'entrée de gamme.
