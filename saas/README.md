# DIAM SaaS

Application SaaS distincte de D2F Enterprise Platform pour piloter des audits de
conformité de plateformes agréées.

## Architecture

- Cloudflare Worker : API serveur, jamais de clé Supabase dans le navigateur.
- Cloudflare Assets : interface web DIAM SaaS.
- Supabase Postgres : missions, questionnaire, réponses, preuves, constats,
  non-conformités, actions, rapports et journal d'audit.
- Supabase Storage : `diam-documents` pour les documents qualité/techniques et
  `diam-evidence` pour les preuves d'audit.
- OpenAI Responses API optionnelle côté Worker : analyse structurée des
  documents et propositions d'écarts. L'IA ne décide pas : l'auditeur valide.

Note facturation : l'analyse IA automatisée utilise l'API OpenAI côté SaaS.
La facturation API est séparée d'un abonnement ChatGPT Pro/Plus. Si le compte
API n'a plus de crédits, les dépôts documentaires restent possibles mais
l'analyse IA renvoie un message explicite de quota.

## Référentiel et méthode

Baseline intégrée au 2026-09-02 :

- guide pratique DGFiP de l'audit de conformité v1.3, version stabilisée du
  27/03/2026 ;
- référentiel D2FC002 PDP Integrity v3.2 Label PA ;
- informations impots.gouv.fr relatives aux plateformes agréées, au démarrage
  du 01/09/2026, aux spécifications externes et aux exigences e-invoicing /
  e-reporting transaction / e-reporting paiement ;
- note sécurité/lancement : preuves cybersécurité post-démarrage, transparence,
  chaîne d'alerte, simulations de résilience.

La logique suit une approche d'assurance de type ISO/ISAE 3000 :

1. compréhension du périmètre et de l'objet audité ;
2. référentiel de critères explicite ;
3. collecte d'éléments probants suffisants et appropriés ;
4. analyse des écarts potentiels ;
5. revue humaine et jugement professionnel ;
6. traçabilité des réponses, preuves, constats et traitements ;
7. rapport final avec opinion et evidence book.

## Installation Supabase

1. Créer un projet Supabase dédié à DIAM, distinct de D2F Enterprise Platform.
2. Appliquer tous les fichiers de `supabase/migrations/` dans l’ordre des
   préfixes numériques, puis exécuter `supabase/tests/install_security.sql`
   pour vérifier la RLS, les droits des rôles et la confidentialité des buckets.
3. Configurer le Worker pour utiliser ce projet dédié et sa clé serveur
   `SUPABASE_SERVICE_ROLE_KEY`.

Chaque migration créant une table DIAM dans `public` active la RLS et retire
les droits directs de `anon` et `authenticated` avant son commit. Le Worker
utilise `service_role` après avoir vérifié le locataire et la mission.
`npm test` vérifie que les migrations futures conservent ces protections.

La migration `202609020009_security_baseline.sql` met à jour la ligne
`current` par sa clé primaire `id`, conformément à la table de versions.
Les corrections des migrations historiques s’appliquent aux installations
neuves. Pour une base existante, appliquer uniquement les migrations
manquantes, dans l’ordre. Support Gestion **D2F-20261108-C70A7D**.

### Sécurité des tables normatives — 1.24.2 (2026-12-14)

Appliquer `202612140001_normative_rls.sql` après le modèle normatif
`202611100001_normative_rubric_model.sql`. La migration active la RLS sur
les cinq tables normatives et réserve l’accès au Worker via `service_role`.
Elle fixe également le chemin de recherche SQL de la fonction d’attestation.
Les utilisateurs passent par l’API DIAM, qui vérifie le locataire et la
mission. Chaque nouvelle migration créant une table DIAM dans `public`
doit aussi y activer la RLS. `npm test` contrôle cette règle.

Support Gestion **D2F-20261108-C70A7D**. La migration ne réécrit aucune
donnée métier. Si le Worker doit être restauré vers 1.24.1, conserver la RLS
et les restrictions sur les rôles clients.

## Configuration Cloudflare

### Déploiement depuis le dashboard Cloudflare

Si Cloudflare est connecté au dépôt GitHub `D2FCompliant/DIAM`, utiliser :

- Root directory : `/`
- Build command : vide / `None`
- Deploy command : `npx wrangler deploy`

Le fichier racine `wrangler.toml` pointe vers le Worker
`saas/worker/index.mjs` et sert directement les assets `saas/public`.

### Déploiement local depuis le dossier SaaS

```bash
cd saas
npm install
wrangler secret put SUPABASE_SERVICE_ROLE_KEY
wrangler secret put DIAM_OWNER_EMAIL
wrangler secret put OPENAI_API_KEY
wrangler secret put OPENAI_MODEL
npm run deploy:cloudflare
```

Le projet Supabase configuré dans `wrangler.toml` est :

```text
https://wyvdcuhqewvvcqmdhtqt.supabase.co
```

Pour le développement, utiliser une base DIAM dédiée ou une pile Supabase
locale et sa clé serveur. Les rôles clients sont volontairement dépourvus de
droits directs sur les tables de l’installation standard.

`OPENAI_MODEL` peut être omis ; le Worker utilise alors `gpt-5`.

## Publication marketplace D2F Compliant

La fiche [DIAM sur D2F Technology](https://gestion.d2fcompliant.org/marketplace/diam-saas?lang=fr)
présente l'offre sur devis. L'adresse commerciale prévue est
`https://diam.d2fcompliant.org`.

### Domaine commercial DIAM — passerelle 1.0.0

Le dossier `gateway/` contient le projet Cloudflare Pages
`d2f-diam-gateway`. Il transmet la requête originale au Worker `diam`
via une liaison de service. Le domaine d'origine est donc conservé pour les
cookies, les contrôles d'origine et les nouveaux liens du portail client.

1. Créer le projet Pages avec `main` comme branche de production, puis lancer
   `../node_modules/.bin/wrangler pages deploy` depuis `saas/gateway` sous Node 22.
2. Enregistrer `diam.d2fcompliant.org` comme domaine personnalisé du projet Pages
   avant d'ajouter le CNAME `diam` vers `d2f-diam-gateway.pages.dev.` chez Gandi.
3. Une fois le certificat actif, vérifier la page d'accueil, la version sur
   `/api/health`, le manifeste et le refus d'accès à l'API privée sans session.
   Publier l'adresse commerciale dans le Marketplace après ces vérifications.

Les anciens liens et les invitations continuent d'ouvrir DIAM sur leur domaine
d'origine. Une session ouverte sur un domaine demande une nouvelle connexion
sur l'autre. Aucune migration de données. Suivi DIAM **D2F-20261108-C70A7D**.

DIAM expose une fiche marketplace publique, versionnée et sans secret :

```text
https://diam.d2fcompliant.workers.dev/.well-known/d2f-marketplace-app.json
https://diam.d2fcompliant.workers.dev/api/marketplace/app
```

D2F Business Suite peut indexer ce manifeste pour afficher DIAM dans le
marketplace D2F Compliant. Le manifeste contient l'identité applicative, la
version DIAM, les programmes d'audit disponibles, les capacités, les endpoints
publics et l'état de configuration des intégrations, sans exposer de clé API,
service role Supabase, OpenAI ou SAE.

## Raccordement SAE / LAE Stratow

DIAM conserve Supabase comme base opérationnelle, mais les éléments probants
doivent être figés dans un SAE/LAE lorsque l'archivage probatoire est requis :

- preuves versées par l'auditeur ;
- documents de candidature, qualité, sécurité et techniques ;
- rapports DGFiP générés par DIAM.

Le Worker prépare un dépôt SAE avec :

- fichier ou rapport JSON ;
- SHA-256 ;
- identifiant tenant et mission ;
- type d'objet : `EVIDENCE`, `DOCUMENT` ou `REPORT` ;
- nom d'origine, taille, MIME type ;
- reçu SAE conservé en base.

Variables Cloudflare :

```bash
SAE_PROVIDER=STRATOW_SYLOW
SAE_ENABLED=true
wrangler secret put SAE_ENDPOINT
wrangler secret put SAE_API_KEY
```

Tant que `SAE_ENABLED=false`, DIAM continue à fonctionner et marque les objets
en `archive_status = DISABLED`. Dès que le SAE est activé, DIAM tente le dépôt
automatique et conserve `archive_id`, `archive_receipt` et `archived_at`.

À demander à Stratow/SYLOW avant passage production :

1. endpoint de dépôt API ;
2. méthode d'authentification ;
3. format exact des métadonnées attendues ;
4. champ retourné pour l'identifiant d'archive ;
5. format de l'accusé de dépôt / preuve d'horodatage ;
6. règles de classement : plan de classement, durées, sort final ;
7. taille maximale par dépôt et stratégie de reprise.

## Chaîne probatoire d'audit

DIAM matérialise la chaîne :

`Contrôle DGFiP → Critère → Preuve attendue → Preuve collectée + SHA-256 → Analyse assistée → Écart potentiel / preuve insuffisante / information requise → Décision humaine → Constat → Réponse client → Preuve de correction → Clôture → Rapport DGFiP`.

L'écran `Espace client` permet à l'audité de répondre aux constats ouverts et de
verser une preuve de correction. La réponse est horodatée, liée au constat, et
la preuve suit le même circuit de hashage et d'archivage SAE.

## Test local

```bash
cd saas
npm run build
npm test
```

Sans Supabase configuré, le frontend se charge mais les appels API renvoient un
message explicite de configuration manquante.

## Version 1.22.1 — Intégrité des rapports et du plan d’actions

- Les rapports présentent les métadonnées de la mission et les preuves à partir du registre de la version. Le dossier technique signale les discordances d’identifiants et d’empreintes.
- Le plan d’actions met en avant les résultats attendus par scénario. Les priorités sans fondement enregistré restent à arbitrer par l’auditeur. L’édition anglaise est générée en local en tant que projet.
- Les références légales et les citations délimitées sont préservées pendant la traduction.

Support D2F-20261108-C70A7D. Aucune migration.

## Version 1.22.0 — Couverture des preuves et contrôles de restitution

- Documenter les dates, le périmètre d’activité, les volumes et la méthode d’échantillonnage dans la préparation du rapport PA.
- La signature et le dépôt de sa validation sont bloqués pour une nouvelle version lorsque le minimum applicable ou la suffisance des preuves reste à établir. Le rapport intermédiaire reste disponible.
- La restitution réglementaire reprend l’analyse consolidée, en distinguant la décision enregistrée et la gravité de l’écart. Les dossiers antérieurs restent lisibles.

Support D2F-20261108-C70A7D. Aucune migration.

## Version 1.21.0 — Restitution et consolidation des audits PA

- Depuis une version enregistrée, ouvrir le rapport réglementaire, l’édition intermédiaire ou le dossier technique. Exporter le plan d’actions XLSX de cette version.
- Sur un contrôle, ouvrir **Consolider l’analyse de plusieurs lots**, qualifier les preuves rattachées, enregistrer la proposition puis valider la rédaction. DIAM conserve les étapes de revue et reproduit la décision de conformité enregistrée.
- Pour une édition en langue étrangère, relire le PDF généré, vérifier les références et confirmer cette revue au moment de l’invitation client.

Support D2F-20261108-C70A7D. Aucune migration.

## Version 1.20.0 — Ajout de pièces en cours d’audit (2026-12-10)

Dans l’en-tête de la mission, **Ajouter des pièces à cet audit** ouvre le dépôt
avec le type « Autre document complémentaire ». Sélectionner les fichiers ou le
ZIP, puis **Ajouter les pièces**. Le dépôt conserve les documents et leur
classement s’ils sont déjà présents, et ajoute les contenus différents comme
pièces distinctes. Les propositions de revue peuvent être conservées parmi les
documents de mission. Le rattachement s’effectue depuis le contrôle concerné.

Support D2F-20261108-C70A7D. Aucune migration.

## Version 1.19.1 — Formats opérationnels du portail (2026-12-09)

- Une preuve déjà présente dans la mission est rattachée à la réponse et au constat par son empreinte, sans nouvelle copie.

Le portail accepte les preuves XML, JSON, CSV, TXT et LOG en UTF-8, en plus
des PDF et images. Le fichier d’origine est conservé en stockage privé sans
exécution ni transformation, avec l’empreinte SHA-256.

Support D2F-20261108-C70A7D.

## Version 1.19.0 — Portail client sécurisé (2026-12-09)

Depuis le rapport, l’administrateur publie un PDF déjà versé et validé pour
l’adresse du client. Il prépare le courriel avec le lien et transmet le code
par un canal séparé. L’invitation expire après 14 jours. Une révocation ou
une nouvelle publication invalide immédiatement l’ancienne invitation.
Les anciens liens par jeton ne donnent plus accès aux données client.

Le portail affiche le PDF précis, les priorités de cette version et tous ses
écarts, y compris les écarts clos. Les réponses et preuves PDF, PNG et JPEG
jusqu’à 10 Mo sont rattachées au constat dans le dossier de la mission.
Les réponses en langue client restent marquées à traduire et à valider pour
le dossier DGFiP. Le parcours ne fait appel à aucun service d’IA.

Support D2F-20261108-C70A7D. Aucune migration, les événements et le stockage
privé DIAM sont réutilisés.

## Version 1.18.6 — Fermeture des menus flottants (2026-12-09)

Les fenêtres « Dans cette étape » et « À propos » se ferment au clic à
l’extérieur de la fenêtre. Les sections dépliables intégrées restent ouvertes
pendant le travail sur un formulaire.

Support D2F-20261108-C70A7D.

## Version 1.18.5 — Retour au début du rapport (2026-12-09)

Le bouton « Retour au début » reste accessible dans la barre de navigation pendant
la lecture du rapport ou du dossier technique. Il ramène au début de la version
consultée.

Support D2F-20261108-C70A7D.

## Version 1.18.4 — Rapport PA intermédiaire et plan d’actions (2026-12-09)

La version intermédiaire distingue le calendrier de mission de la période
effectivement auditée. Le plan d’actions est enregistré dans la nouvelle
version du rapport. La traduction locale conserve les références et identités
protégées et applique des intitulés d’audit anglais validés pour le modèle.
L’export utilise les feuilles A4 et les annexes A4 paysage.

Support D2F-20261108-C70A7D.

## Version 1.18.3 — Livraison Cloudflare des modèles de traduction (2026-12-09)

Le déploiement principal inclut les fichiers du moteur local. Le Worker sert les
modèles référencés depuis DIAM et refuse les réponses de redirection.

Support D2F-20261108-C70A7D.

## Version 1.18.2 — Traduction dans Safari et date de revue Cyber (2026-12-09)

Safari peut préparer l’édition client depuis DIAM avec Bergamot WebAssembly.
DIAM sert le moteur libre et relaie uniquement le téléchargement des modèles
publics dont les empreintes sont fixées dans le catalogue. Le texte reste dans
le navigateur. Le moteur et ses sources sont disponibles auprès de
[Bergamot](https://github.com/browsermt/bergamot-translator).
La matrice Cyber distingue la date absente, la date invalide et l’auteur de
revue absent. Les conclusions de contrôle demeurent soumises aux mêmes preuves.
Suivi D2F-20261108-C70A7D. Aucune migration.

## Version 1.18.1 — Campagne des 53 cas et traduction sans API payante (2026-12-09)

Le bilan de la matrice distingue préparation, démonstration et statuts à confirmer.
La liste donne accès à chacun des 53 cas. La fiche regroupe les champs d’exécution
autour du scénario, des traces et de la conclusion. La traduction intégrale
utilise la fonction de traduction sur l’appareil d’un navigateur compatible
(Chrome ou Edge sur ordinateur). Le dépôt d’une traduction relue reste disponible
avec les autres navigateurs. Aucun appel de traduction au service OpenAI.
Suivi D2F-20261108-C70A7D. Aucune migration.

## Version 1.18.0 — Dépôt du rapport signé et édition client PA (2026-12-09)

Déposer le PDF signé ou le compte rendu de validation depuis la version du rapport.
Les fichiers suivent le circuit de preuves du contrôle de signature et leur
rattachement au rapport est consigné dans le journal d’audit. Le dépôt ne valide
pas cryptographiquement la signature.

L’édition client reprend le rapport PA et ses annexes dans la langue enregistrée
avec la version. La traduction utilise le service OpenAI configuré dans DIAM.
L’édition est à relire avant diffusion. Le PDF relu peut être déposé sur la même
version avec un type de document distinct. La source DGFiP reste en français.
Suivi D2F-20261108-C70A7D. Aucune migration.

## Version 1.17.6 — Revue, historique et rapport PA (2026-12-09)

Le modèle PA 1.6.0 distingue le travail de préparation, les résultats
opérationnels et les vérifications restantes. Les diagnostics détaillés
restent dans le dossier technique. Le rapport PA identifie sa version de
travail et l’attente de validation et de signature électronique. L’écran
donne accès au plan, aux contrôles, aux documents de la version consultée et à
l’historique des rapports de la mission. Le PDF signé et la preuve de validation
peuvent être rattachés au contrôle de signature existant après signature externe.
Cette interface guide le parcours de revue. Elle ne met pas en œuvre la
décision de certification ni la validation cryptographique.
Suivi D2F-20261108-C70A7D. Aucune migration.

## Version 1.17.5 — Éditions officielles et synthèse du rapport PA (2026-12-09)

Le catalogue PA affiche les éditions AFNOR et DGFiP avec leurs sources.
Le rapport PA 1.5.0 conserve dans son instantané le catalogue utilisé pour
son cadrage. La version confirmée pour une mission demeure un champ séparé.
Pour actualiser les éditions, vérifier les publications officielles puis
mettre à jour `public/pa-reference-editions.mjs`. La synthèse présente les
constats prioritaires, avec le détail complet en annexes et dans le dossier
technique. Suivi D2F-20261108-C70A7D. Aucune migration.

## Version 1.17.4 — Audit initial et annexes probatoires (2026-12-09)

Un administrateur peut corriger le type d’une mission en cours en audit initial.
La correction retire les liens et dates de label hérités de l’ancien cycle.
Le dossier technique 1.2.0 reprend les observations et vérifications des
contrôles liés si les champs normatifs sont vides. Les annexes du rapport
PA 1.4.0 passent en paysage, avec une ligne par scénario dans l’annexe D.
La préparation identifie séparément le responsable et l’auditeur par défaut.
Le nom peut être précisé dans un constat ou une nouvelle revue, sans
réattribuer les constats et contre-audits déjà enregistrés.
Suivi D2F-20261108-C70A7D. Aucune migration.

## Version 1.17.3 — Avancement des travaux dans le rapport PA (2026-12-09)

Le modèle PA 1.3.0 distingue l’analyse documentée, les éléments justificatifs
à compléter et les contrôles non évalués, dans la synthèse et dans les tableaux.
Les résultats retenus et les rapports existants sont conservés. Suivi
D2F-20261108-C70A7D. Aucune migration.

## Version 1.17.2 — Accès à la fiche et au rapport (2026-12-09)

L’ouverture d’une mission existante réactive les actions de la fiche et du
rapport après la création d’un brouillon. La mission active donne accès à sa
fiche et à la lettre de mission. L’onglet Rapport charge le dernier rapport
enregistré. Le modèle PA 1.2.0 ajoute un sommaire, le responsable de l’audit
et l’annexe des constats, réponses et contre-audits. Suivi D2F-20261108-C70A7D. Aucune migration.

## Version 1.17.1 — Enregistrement des travaux Cyber (2026-12-09)

La fiche du domaine s’ouvre avant le tableau récapitulatif. **Enregistrer les
travaux** est disponible dans la fiche, y compris avec la conclusion
« Non évalué ». Une confirmation avec le numéro de version apparaît après
l’enregistrement. La validation de la revue reste une action distincte.

Un brouillon est conservé dans la fenêtre de travail par compte et mission.
Après actualisation, il est repris si la version serveur est toujours la même.
Les brouillons d’une autre version restent exportables. Les matrices peuvent
revenir au contenu d’une version antérieure par une nouvelle version traçable.

Suivi DIAM **D2F-20261108-C70A7D**. Aucune migration. Retour arrière applicatif
vers 1.17.0 / `7ad14d7a797056c07b43ee3987b83251849bbc00`.

## Version 1.17.0 — Contre-audits et traçabilité des revues (2026-12-09)

Depuis un contrôle avec constat enregistré, ouvrir **Contre-audit et historique
du constat**, saisir les observations, retenir la conclusion et sélectionner
les pièces examinées. Une revue horodatée s’ajoute au dossier avec l’auteur,
les pièces et un instantané du constat avant la revue. Le constat lui-même
conserve sa synthèse, sa qualification et son traitement. Le dossier technique
restitue les revues et les preuves associées.

Cyber et Cycles de vie proposent une validation explicite de la revue du
domaine ou du cas sélectionné. Les validations identifient l’auditeur, le
résultat et la version exacte de la matrice. Les versions précédentes restent
consultables. Le bouton vers le contrôle permet de reprendre le constat lié.

Le sélecteur de pièces couvre le dossier documentaire et les preuves de la
mission, y compris les pièces encore sans contrôle. Les fichiers déjà déposés
sont traités côté serveur avec vérification d’empreinte. Le choix d’une pièce
ne déduit aucune décision de conformité.

Suivi DIAM **D2F-20261108-C70A7D**. Aucune migration. Retour arrière
applicatif vers 1.16.4 / `84f615abc1d826c54219ec85ff470366c56c2896`.
Les événements et versions enregistrés restent conservés en base.

## Version 1.16.4 — Réutilisation des preuves d’audit (2026-12-09)

Depuis la fiche d’un contrôle, sélectionner une preuve déjà utilisée dans un
autre contrôle de la mission puis cliquer sur **Rattacher cette preuve**. Les
deux contrôles référencent la même preuve, avec son numéro, son fichier et
son empreinte SHA-256. Le rattachement s’ajoute à l’historique d’audit et laisse
la décision de conformité et l’état de couverture à l’auditeur.

Suivi DIAM **D2F-20261108-C70A7D**. Aucune migration. Retour arrière applicatif
vers 1.16.3 / `b503dc032d96e03a02d3c664f15f980f70bea2e6`. Les liens restent compatibles.

## Version 1.16.3 — Avancement des contrôles d’audit (2026-12-09)

Le compteur inclut les contrôles dont la réponse, l’analyse, une preuve, un
constat ou une décision ont été enregistrés. Parmi ces contrôles, il indique
combien attendent encore une décision de l’auditeur. Les contrôles entamés
qui restent « À examiner » figurent dans les points à traiter.

Suivi DIAM **D2F-20261108-C70A7D**. Aucune migration. Retour arrière applicatif
vers 1.16.2 / `9f56b76c1c4c548d0a7490bb0a4621698a9fff03`.

## Version 1.16.2 — Qualification et décisions d’audit (2026-12-09)

La fiche de contrôle conserve la décision enregistrée et affiche séparément les
réserves qui affectent le rapport. Elle indique quand une qualification doit
être enregistrée. Un changement de traitement seul ne réécrit pas la
qualification. Une proposition IA ne peut plus remplacer un constat existant.

La préparation IA reçoit, par contrôle, le statut et la qualification
enregistrés pour signaler les divergences factuelles. Le texte de l’analyse
manuelle reste dans DIAM et peut être relu dans le résultat de préparation,
à côté de la proposition et des pièces citées. Les préparations historiques
sont conservées et peuvent être relancées avec les décisions actuelles.

Suivi DIAM **D2F-20261108-C70A7D**. Aucune migration. Retour arrière applicatif
vers 1.16.1 / `15b22f1a49cdb9bad1b9e7a7e645af763db08fe6`.

## Version 1.16.1 — Citations précises des preuves (2026-12-04)

Le projet de constat conserve la dernière phrase d’un fichier même lorsque
celui-ci se termine par un saut de ligne. Pour chaque preuve liée, il cherche
les passages qui répondent à l’écart saisi. Les formulations explicitement
concordantes et opposées sont citées séparément. Les rapprochements ambigus
restent à examiner. Si aucun passage probant n’est repéré, DIAM le signale.

Les citations reproduisent le texte extrait, avec les lignes et les caractères
du fichier texte, la page physique du PDF ou le numéro de paragraphe extrait
du DOCX. L’auditeur vérifie les citations et conserve la décision de conformité.
Les scans sans texte restent à examiner dans l’original.

Support Gestion **D2F-20261108-C70A7D**. Aucune migration. Retour arrière
applicatif vers 1.16.0 / `3a96358eea9068430b87756c653af10129ee8be9`.

## Version 1.16.0 — Conduite de mission par contrôle (2026-12-04)

La navigation se répartit en trois étapes : **Créer un audit**, **Conduire
l’audit** et **Éditer le rapport**. Les écrans complémentaires sont
accessibles dans **Dans cette étape**. Ouvrir une mission amène au premier
contrôle à examiner, à compléter ou à suivre. On peut aussi ouvrir un autre
contrôle depuis la liste.

La même fiche montre le test, la question ou demande à l’audité, les pièces
attendues, le résultat du test et le constat pour les programmes PA, SC et
personnalisés. Une preuve peut être déposée avant la création du constat, ou
rattachée depuis le dossier. Une pièce déjà conservée dans la mission est
réutilisée via le lien normatif lorsqu’une autre exigence la mobilise. Le lien
ne modifie aucun état de couverture.

L’analyse à la demande rapproche le texte de l’écart et du critère des
passages repérés dans les preuves liées, en indiquant les pièces ou passages
qui restent à examiner. La recherche textuelle s’exécute dans le navigateur
après contrôle des empreintes. Les scans sans texte et les formats non
lisibles nécessitent une lecture humaine. Le projet de constat est
modifiable. Seul l’auditeur enregistre la qualification et la décision. Les
matrices PA, le rapport et le dossier technique conservent leur place dans
les sous-menus correspondants.

Support Gestion : **D2F-20261108-C70A7D** (référence de suivi DIAM).
Aucune migration supplémentaire. Schéma requis :
`202611100001_normative_rubric_model`. Retour arrière applicatif :
1.15.1 / `39fe3cf6144c6fa7df86fb295518645bdd221ec3`.

## Version 1.15.1 — Rapport principal synthétique (2026-11-10)

Le rapport principal ne reproduit plus les rubriques sans décision, attestation
ou contradiction. Il en présente les compteurs et réserve le détail exhaustif
des rubriques et obligations au dossier technique. Cette correction de mise en
page ne change aucune donnée, qualification ou conclusion de l'auditeur.

## Version 1.15.0 — Modèle normatif par rubrique (2026-11-10)

La migration `202611100001_normative_rubric_model.sql` ajoute, sans supprimer ni
réécrire les contrôles historiques, les rubriques d’évaluation, obligations
élémentaires, attestations d’examen, relations normatives et liens explicites
preuve–obligation. Applicabilité, état de l’examen et résultat de conformité
sont indépendants. Toute consolidation demeure une décision humaine historisée ;
DIAM signale les contradictions sans modifier silencieusement cette décision.

Les contrôles NF525 de niveau 4 sont regroupés par défaut sous leur rubrique de
niveau 3. Une exigence autonome de niveau 2 ou 3 reste directement évaluable.
La nature impérative, conditionnelle, facultative ou explicative est proposée à
partir du texte et reste à confirmer : elle n’est jamais déduite de la profondeur.
Le rapport principal restitue la consolidation ; le dossier technique conserve
la matrice complète, les preuves mutualisées, attestations et états historiques.

## Version 1.5.0 — Rapport PA structuré et cycles de vie (2026-10-03)

Le modèle PA reprend la présentation du rapport D2F Compliant fourni pour cette
évolution : couverture, synthèse, périmètre, méthode, résultats par domaine,
contradictoire, chapitre 6 consacré aux cycles de vie, intégrité, conclusion,
annexes A (contrôles), B (bordereau SHA-256), C (tests détaillés).
Les chiffres et constats proviennent de la mission ; aucune conclusion de
l'exemple fourni n'est utilisée comme résultat réel. La typographie Aptos,
le bleu #18324A et l'or #C7A15B reprennent sa présentation.

### Conduire un nouvel audit PA

1. Créer / ouvrir la mission et documenter le périmètre et les références.
2. Déposer les pièces sources via le contrôle sélectionné : messages, payloads,
   journaux, résultats de validation et rapprochements.
3. Ouvrir **Cycles de vie**. Déclarer la version du référentiel, son localisateur,
   le périmètre, les 14 statuts et les exclusions. Documenter les cas applicables
   de la campagne de 53 tests : 14 statuts, 6 parcours, 13 tests négatifs,
   13 axes transverses, 1 rapprochement d'encaissement et 6 motifs de rejet.
4. Renseigner les observations réelles et sélectionner les pièces de la mission.
   L'empreinte du payload est reprise de la pièce déposée, jamais saisie librement.
5. Enregistrer la matrice. Chaque version est une preuve JSON immuable au sens
   applicatif (aucun écrasement), liée à DGFiP-3.9 ; l'archivage probant dépend
   toujours du connecteur SAE réellement configuré. L'export/import JSON permet
   de préparer la campagne hors ligne ; l'import reste un brouillon à enregistrer.
6. Générer le rapport. Les résultats, la matrice et le bordereau sont figés dans
   `diam_reports.payload`. Relire le dernier rapport permet de retrouver ce
   snapshot. Télécharger le HTML autonome ou imprimer/exporter en PDF.
7. Effectuer la revue professionnelle et signer la version finale avant envoi.

Un résultat PASS n'est retenu que si ses champs probatoires et ses rattachements
sont complets. DIAM ne réalise pas les tests de la PA : il structure les travaux
et vérifie la complétude du dossier. La pertinence et l'authenticité des pièces
restent à apprécier par l'auditeur. Les statuts facultatifs déclarés implémentés
ne peuvent pas être exclus par une simple mention « non applicable ». Les quatre
capacités obligatoires doivent faire l'objet de scénarios adaptés, sans supposer
que les quatre événements se produisent sur chaque facture.

Un dossier incomplet, absent ou dont l'empreinte ne correspond plus au dépôt
empêche de restituer DGFiP-3.9 comme conforme. La réponse précédemment enregistrée
n'est pas effacée : `recorded_reponse_statut` la conserve dans la restitution.
Les missions SC et libres sans DGFiP-3.9 gardent leur modèle antérieur.
Les statuts et scénarios sont une grille de travail ; l'auditeur doit préciser
l'édition applicable de XP Z12-012 et les règles de transition de son périmètre.
Source de cadrage : https://www.impots.gouv.fr/specifications-externes-b2b

### Stockage et traçabilité

Aucune nouvelle table, migration ou système de tickets. Les routes
`GET/POST /api/lifecycle` utilisent les autorisations tenant/mission existantes,
`diam_evidences`, le bucket privé `diam-evidence`, `diam_audit_events` et le
connecteur SAE existant. Les événements `LIFECYCLE_DOSSIER_SAVED` et
`STRUCTURED_REPORT_GENERATED` conservent les références de version, empreinte,
objet et acteur. La dernière matrice est relue et son SHA-256 vérifié ; le rapport
ne prétend pas avoir relu tous les autres fichiers. Un contrôle optimiste sur la
version chargée empêche l'enregistrement d'une version déjà périmée ; des dépôts
strictement simultanés restent deux pièces distinctes, à réconcilier par l'auditeur.

Le dépôt DIAM ne contient pas de module Support/ticket, ni d'API d'écriture dans
le Support de Gestion : son intégration Gestion est la lecture des clients.
Aucun ticket parallèle n'est créé. La demande est tracée par le commit, cette
note de version et les événements d'audit DIAM ; le rattachement à un dossier
Support Gestion demeure à faire via son mécanisme autorisé lorsqu'il est accessible.

### Validation et exploitation

Utiliser Node 22. Commandes : `npm ci`, `npm test`, `npm run build`, puis
`npx wrangler deploy --dry-run --config wrangler.toml` depuis `saas/`.
Le déploiement DIAM vise le Worker `diam` et
https://diam.d2fcompliant.workers.dev ; ce service est distinct de D2F Gestion.
Déployer le commit testé avec `--var DIAM_BUILD_COMMIT:<SHA complet>` pour exposer
sa référence dans `/api/health`. Les variables existantes sont conservées par
`keep_vars = true`. Aucune migration de base n'est requise.

Avant cette évolution, DIAM servait la version 1.4.4, commit source
`6c873e22e8897cb8dd36152842f2c5bc0d3fb7b7`, version Cloudflare active
`daa7e915-095f-459b-b6f1-521069f4c193`. Le retour arrière Cloudflare vers cette
version conserve les nouvelles pièces et les snapshots JSON ; l'ancienne UI
ne les présente pas sous la nouvelle forme. Vérifier `/api/health` après rollback.

Limite préexistante : `npm audit` signale quatre entrées high dans l'outillage de
build (wrangler, miniflare, sharp, undici). Cette évolution ne change pas ces
dépendances ; leur mise à niveau nécessite une validation distincte.

### Correctif 1.5.1 — période auditée et rédaction (2026-10-03)

La fiche mission expose désormais les dates de début et de fin inclusive de la
période auditée, dans le champ `audit_period` existant. Le rapport restitue les
dates en clair, en tenant compte de la borne supérieure exclusive PostgreSQL.
Les anciens clients qui omettent ces champs conservent la période existante.
Les nouvelles matrices demandent une déclaration explicite de prise en charge
pour les 14 statuts ; les messages de complétude emploient des libellés français.
Validation de production 1.5.0 : matrice de démonstration EVD-2026-AA581E7D et
rapport RAP-2026-739DEB46 ; aucun audit réel ni test de PA réalisé par ces essais.


## 1.6.0 — 2026-10-03 : couverture Cyber et rapport PA

Demande : aligner DIAM sur le dossier DIAM-DEMO-2026-001, rapport v1.4,
avec neuf chapitres et la terminologie des matrices jointes.

- Onglet Cybersécurité : 17 domaines repris littéralement de la matrice,
  applicabilité justifiée, source vérifiée, périmètre, procédure, observation,
  pièces, revue, action, responsable, échéance et contre-test.
- Versions JSON conservées dans le stockage de preuves existant, SHA-256 relu,
  accès par mission et protection contre les enregistrements obsolètes.
- Les contrôles liés à un domaine insuffisamment démontré sont non évalués
  dans la chaîne et le rapport sans écraser la réponse historique.
- Bouton d’ouverture des écarts des deux matrices : regroupement par contrôle
  dans les constats existants. Numéros et anciennes décisions conservés ;
  état précédent journalisé avant modification. Les écarts ne sont jamais
  clôturés automatiquement. Une relance sur les mêmes versions est sans doublon.
- Rapport : cycles de vie chapitre 5, Cyber chapitre 6, contradictoire chapitre 7,
  intégrité chapitre 8, conclusion chapitre 9. Annexe C Cyber et annexe D tests.
- Le certificat ISO/IEC 27001 ne remplace pas les preuves opérationnelles.
  Références du modèle à vérifier pour chaque mission ; aucune obligation nouvelle
  n’est réputée vérifiée par la simple reprise de la matrice.

Validation : tests métier et API (autorisation, snapshots, idempotence,
constats historiques, exclusions et preuves), build Node 22 et Worker dry-run.
Aucune migration de base. Tables diam_evidences, diam_findings et
 diam_audit_events réutilisées. L’intégration Gestion disponible est en lecture
(audit-clients:read), pas une API Support : aucun ticket Support Gestion créé.
La trace des modifications de mission figure dans diam_audit_events.

Limites : la revue professionnelle et les tests opérationnels restent nécessaires.
Le stockage de fichiers et leur hash ne constituent pas une qualification SAE.
La protection de version est optimiste ; deux écritures strictement simultanées
peuvent encore créer deux versions, toutes deux conservées. Une réconciliation
interrompue conserve ses événements et les constats déjà traités ; relancer pour
les autres. Aucune donnée client ni ancien rapport n’est supprimé.

Déploiement : Node 22, npm test, npm run build, Wrangler depuis saas ; vérifier
le commit servi sur https://diam.d2fcompliant.workers.dev/api/health.
Le déploiement Git automatique peut entrer en concurrence avec Wrangler :
attendre sa fin puis publier le même commit testé avec DIAM_BUILD_COMMIT.
Rollback connu : version 1.5.1, commit 431b301661adf583662d630e86bf73959c8c15bc,
Cloudflare 5587de4b-efc7-4d30-894a-87219b9487f9 ; aucune migration à inverser.

## 1.7.0 — 2026-11-08 : préparation croisée du dossier

Le nouvel onglet **Préparation d’audit** exploite les documents de la mission
existante et les références transverses. Il croise les pièces en un programme
opérationnel : déclarations localisées, clarifications, demandes de pièces,
tests à conduire, propositions d’écarts et périmètre à valider. Chaque ligne
renvoie aux pages des documents et au contrôle existant. Les termes des
catalogues Cycles de vie et Cybersécurité sont conservés, ainsi que le rapport
PA en neuf chapitres. Aucun résultat IA ne modifie automatiquement une réponse,
un constat, une matrice, une preuve ou une opinion d’audit.

### Utilisation sur une mission existante

1. Ouvrir la mission du client ; ne pas dupliquer la mission exemple DGFiP.
2. Déposer les pièces client dans **Documents & IA** avec un type de mission,
   et les référentiels contrôlés comme documents transverses.
3. Dans **Préparation d’audit**, sélectionner les documents et confirmer leur
   rôle « Document client » ou « Référentiel / critère ».
4. Préparer successivement le socle, les cycles de vie et la cybersécurité.
   Les résultats s’actualisent toutes les 15 secondes tant que la mission reste active.
   Après fermeture, reprendre le traitement depuis l’historique.
5. Filtrer les actions, vérifier les extraits utiles, puis ouvrir le contrôle
   concerné pour la revue contradictoire et l’enregistrement de l’auditeur.
   Les exigences hors catalogue restent visibles dans une rubrique séparée.
6. Exporter le programme JSON avec les identités et empreintes des documents.
   Réaliser les tests et lier les preuves dans les écrans existants avant de
   produire le rapport DGFiP. Le dossier exemple reste un modèle documentaire.

### Exploitation et limites

- Node **22** ; commandes : `npm ci`, `npm test`, `npm run build` dans `saas`.
- API authentifiée : `POST /api/dossier-reviews`, `GET /api/dossier-reviews?mission_id=…`,
  `GET /api/dossier-reviews/:id?mission_id=…`. `phase` = CORE / CYBER / LIFECYCLE ;
  `documents` = liste `{id,role}`. Une analyse FAILED se relance explicitement
  avec `retry_of` ; les clics répétés sur le même dossier réutilisent le résultat.
- Maximum 20 fichiers / 45 Mio par lot, à traiter par domaines pour les gros
  fonds. Ce n’est pas un moteur d’indexation exhaustive de 20 000 pages.
  Une limite de contexte, de crédit, de lecture ou de couverture doit rester
  explicite. Les références et pages proposées nécessitent une revue humaine.
- Empreintes vérifiées avant transmission ; fichiers des autres missions exclus.
  Lecteur documentaire authentifié, cloisonné, avec vérification SHA-256.
- Traitement Responses en arrière-plan avec le modèle déjà configuré (gpt-5).
  Résultats et manifeste conservés dans **diam_audit_events**, sans nouvelle table.
  Les données suivent la politique API du compte configuré ; le mode background
  nécessite le stockage de la réponse fournisseur et n’est pas compatible ZDR.
  Copies de fichiers supprimées après sauvegarde du résultat ; expiration de
  secours après 24 h. Les échecs de suppression sont journalisés séparément.
  Une interruption pendant l’envoi initial peut laisser REQUESTED : investiguer
  l’événement avant toute relance manuelle, sans déclarer l’analyse terminée.
- Absence de clé API = erreur réelle ; aucune suggestion fictive de configuration.
  Les erreurs de crédits restent lisibles. L’analyse unitaire vérifie désormais
  que le fichier appartient à la mission et correspond à l’empreinte enregistrée.
- Pas de migration. Traçabilité opérationnelle : événements DOSSIER_REVIEW_*.
  Aucun module Support modifiable n’existe dans ce dépôt ; ne pas créer un système
  parallèle. Référence de livraison : branche feature/diam-dossier-review et commit.
- Production DIAM : https://diam.d2fcompliant.workers.dev ; ne pas confondre avec
  D2F Gestion. Le déploiement conserve les variables d’environnement existantes.
  Retour arrière applicatif : v1.6.0, commit ee0e3dc8d06aae47bd41590da9329fd997aae155 ;
  les événements ajoutés restent compatibles et ne doivent pas être effacés.

Contrats fournisseur vérifiés :
[traitement en arrière-plan](https://developers.openai.com/api/docs/guides/background),
[fichiers en entrée](https://developers.openai.com/api/docs/guides/file-inputs),
[expiration des fichiers](https://developers.openai.com/api/reference/resources/files/methods/create).

### Parcours guidé et administration des référentiels

- Présentation alignée sur https://d2fcompliant.org/fr/ : fond clair, accents
  bleu/vert, cartes numérotées et navigation guidée. « Tous les écrans » conserve
  l’accès aux écrans métier existants. Les libellés du rapport ne changent pas.
- « Conduire mon audit » ouvre une mission existante et présente les étapes de
  cadrage, documents, préparation, contrôles, cycles de vie, Cyber, constats et
  rapport. Les deux matrices PA ne sont affichées que pour le programme PA.
  Les compteurs reflètent les enregistrements, jamais une certification déduite.
- Administration : chargement direct des référentiels, titre exact, édition,
  origine, périmètre, programme PA/SC/personnalisé (ISO notamment), état de revue.
  Une nouvelle édition reste un nouveau document ; aucun historique n’est réécrit.
- Les sources transverses ne sont pas automatiquement applicables à tous les
  audits. La sélection reste explicite. Les référentiels doivent être VALIDATED
  par un administrateur avant préparation croisée, avec empreinte identique.
  L’IA propose des tests et ne peut ni valider une source ni modifier son libellé.
- Les audits ISO utilisent le programme personnalisé existant : l’administrateur
  renseigne les contrôles validés. Aucun catalogue ISO n’est inventé ou déclaré
  exhaustif à partir du seul nom d’une norme.
- API `/api/reference-library` : lecture authentifiée, écriture administrateur.
  Revue conservée dans `diam_audit_events` (REFERENCE_LIBRARY_REVIEWED), sans
  migration. La bibliothèque et l’historique affichent au plus les 1 000 derniers
  événements de référence : une ancienne revue non chargée reste « À vérifier ».
- Protection : cookies HttpOnly/Secure/SameSite=Strict existants, authentification
  obligatoire hors localhost même si le drapeau de développement est activé,
  HSTS, CSP same-origin, interdiction d’iframe et absence d’envoi de référent.
  Les tests ne remplacent pas un audit de sécurité indépendant complet.

Validation de cette livraison : Node 22.23.3, tests Node et compilation Worker ;
contrôle navigateur isolé de la navigation, des sélections, des citations,
des filtres, du changement de mission, de l’administration et du démarrage avec
CSP. Les jeux de contrôle navigateur sont fictifs, distincts des pièces INTESA.
Le contexte de mission et le périmètre client sont figés dans chaque préparation.
Une préparation terminée peut être réactualisée explicitement ; l’ancienne version
reste dans le journal. L’ouverture répétée ne relance pas automatiquement l’IA.

## 1.7.1 — 2026-11-08 : protections des pages servies par Cloudflare

La vérification en ligne de 1.7.0 a confirmé les API privées protégées (401),
mais identifié que le routage statique par défaut contournait le Worker pour
HTML/CSS/JavaScript. Les en-têtes CSP, HSTS et anti-iframe n’atteignaient donc
pas l’interface. `assets.run_worker_first = true` dans les deux configurations
applique maintenant le même traitement aux pages et aux API. Aucun changement
métier ni migration. Régression vérifiée via le serveur local Wrangler et sur
l’URL DIAM, en plus des tests Node. Origine : 842c1a799b2352657ece96b8ef128fb53ef899e5.

Routage conforme à la [documentation Cloudflare](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/).

## 1.7.2 — 2026-11-08 : changement de mission et fiche affichée

Symptôme utilisateur reproduit dans un navigateur : ouvrir la seconde mission
changeait l’identifiant actif mais conservait le client et le titre de la première
fiche. `openMission` ne rappelait pas `fillMissionForm`. L’ouverture synchronise
maintenant tous les champs (y compris le programme personnalisé), vide les
sélections précédentes et ignore les réponses asynchrones d’une ancienne mission.
Le sélecteur de pilotage utilise le même chemin d’ouverture. Aucun audit ni client
n’est modifié par cette correction d’affichage. Pas de migration.
Validation : scénario navigateur à deux missions reproduit en échec avant la
correction, puis passant ; tests de non-régression versionnés dans
`tests/mission-selection.test.mjs`.

## 1.7.3 — 2026-11-08 : identité DIAM et bandeau utile

Le bandeau utilise l’icône DIAM fournie par D2F, inchangée, et l’identité
**D2F COMPLIANT DOO**. Il affiche la mission active et permet d’en changer.
Les informations techniques sont déplacées dans « À propos » ; la déconnexion
reste accessible. L’icône est également utilisée comme favicon. Pas de migration.
Validation navigateur du démarrage complet, de l’image et d’un bandeau inférieur
à 120 pixels sur ordinateur. Les termes et la structure du rapport sont inchangés.


## 1.8.0 — 2026-11-08 — préparation sans OpenAI et lettre / plan

Support Gestion : **D2F-20261108-C70A7D** (suivi global restant ouvert).

- Le parcours documentaire standard extrait les PDF dans le navigateur (PDF.js
  6.3.289, Apache-2.0, fichiers distribués avec leur licence dans `public/vendor`).
  Il vérifie le SHA-256, repère les passages client et référence, et enregistre
  un résultat déterministe dans le journal existant `diam_audit_events`.
  Aucun appel OpenAI n’a lieu en mode DOCUMENTARY. Le mode AI est facultatif.
- Le repérage textuel n’est pas une interprétation normative : citations à
  vérifier, pages sans texte signalées, aucune conformité ou NC automatique.
  Limites : 20 fichiers / 45 Mio par lot, 3 000 pages par document, 10 millions
  de caractères extraits. DOCX : fournir un PDF ou texte. Pas d’OCR automatique.
- Lettre de mission, profils de pratiques validés, participants, fonctions,
  disponibilités et séances utilisent des révisions immuables et un contrôle
  des écritures concurrentes. Le portail confirme l’organisation ; cette
  confirmation ne constitue pas une signature. Une pièce signée de la mission
  peut être liée. Une revue indépendante peut être requise par le profil.
- La fiche client est accessible directement depuis Pilotage. Les PATCH
  partiels conservent les champs omis. Le portail interne vérifie l’affectation.
  Une erreur de démarrage ne crée plus de faux audit de démonstration.
- Une liaison saisie manuellement avec Gestion n’est plus déclarée synchronisée.
  Le connecteur reste en lecture seule dans cette version. Le commanditaire
  Gestion et l’entité auditée doivent rester distincts lorsqu’ils diffèrent.

Validation : tests Node 22, recette Chromium du parcours guidé et de la saisie
planning ; extraction réelle des quatre PDF INTESA (76 pages) et des deux
référentiels fournis (222 pages). Les tests ne qualifient pas une certification
ou le produit multi-organismes. Aucun profil AFNOR/SGS/APAVE n’est présumé validé.
Aucune migration de base : les événements de préparation et de résultats
réutilisent le journal existant. Retour arrière : v1.7.3 / 1444f62.

Limites encore ouvertes du cahier des charges : synchronisation bidirectionnelle
Gestion avec conflits, identité distincte du commanditaire, isolation autonome
multi-organismes/SSO, OCR et indexation de très grands corpus, signature et SAE
opérationnels, recette complète du rapport INTESA. Ne pas annoncer ces fonctions
comme livrées ou le ticket global comme résolu.


## 1.8.1 — 2026-11-08 — noms des documents préservés

Support : D2F-20261108-C70A7D. La recette réelle du guide DGFiP a révélé un
rejet Supabase Storage `InvalidKey` pour son nom avec caractères accentués.
Les clés de documents et preuves utilisent désormais uniquement un UUID et
une extension ASCII. Le nom original demeure inchangé dans les métadonnées,
l’interface et les exports. Les anciens chemins restent lisibles.

Régression testée sur la route de dépôt réelle avec base simulée : nom accentué
préservé, clé opaque, empreinte conservée. L’historique IA est distingué de la
préparation documentaire sans IA. La version Gestion n’est plus inventée depuis
une ancienne constante. Aucun changement de schéma.

## 1.8.2 — 2026-11-08 — identité client et programme de mission

Le programme propre à la mission prime sur celui du client partagé. Une mission existante ne peut pas être requalifiée avec un autre programme sans créer une mission distincte. L’import Gestion empêche le remplacement de l’entité auditée par un commanditaire distinct. Ce contrôle ne constitue pas encore un lien de commanditaire ni une synchronisation bidirectionnelle.

Les préparations documentaires apparaissent immédiatement dans l’historique, avec leur identifiant stable et le mode Sans IA / IA facultative.

Support : D2F-20261108-C70A7D.

## 1.9.0 — 2026-11-09 — création depuis les référentiels

Support : D2F-20261108-C70A7D.

Administration : afficher les référentiels validés, sélectionner les sources, extraire les passages sans IA, sélectionner les exigences puis préparer le nouvel audit. La fiche demande ensuite le client avant création du questionnaire. La saisie manuelle reste disponible. Les textes retenus sont conservés avec le titre, la version et le repère source ; les sources incluent leur identifiant et empreinte.

Word DOCX : lecture bornée de word/document.xml sans exécution de contenu ; repères par paragraphe et non pages. Les tableaux sont linéarisés, leurs relations et la numérotation automatique ne sont pas reconstituées. Les images, en-têtes, pieds de page et notes ne sont pas extraits. La sélection est une revue explicite, pas une détection exhaustive des exigences. PDF et texte restent pris en charge.

Les programmes personnalisés sont distingués par une empreinte de leur définition ; une autre définition ne rouvre plus un audit personnalisé sans rapport. Les reprises complètent les contrôles manquants. La création désactive le bouton pendant la requête. Pas de migration. La protection contre créations concurrentes dans plusieurs onglets reste limitée par l’architecture existante ; aucun verrou distribué ajouté.

## 1.9.1 — 2026-11-09 — sélection des passages

Recherche textuelle et compteur des passages sélectionnés ; la recherche ne modifie pas la sélection. Le rechargement des contrôles personnalisés conserve leur exigence complète et leurs repères au lieu du seul titre abrégé. Support : D2F-20261108-C70A7D.

## 1.10.0 — 2026-11-09 — structure des référentiels

Support : D2F-20261108-C70A7D. Lecture des styles Word hérités, définitions de numérotation, départs et reprises, listes, notes de bas de page et de fin. Regroupement par clauses avec contexte parent et texte intégral, choix de niveau par source, sélection groupée par chapitre, recherche par numéro ou texte. Le niveau proposé utilise la fréquence des niveaux numériques, sans qualification normative automatique. Aucun filtre NF525 codé en dur.

Les numéros de clauses sont conservés dans la chaîne de contrôle ; les points-virgules ne divisent plus une exigence en plusieurs contrôles. Les programmes existants ne sont pas réécrits. Pas de migration.

Validation structurelle : `node scripts/qa-document-structure.mjs` avec PLAYWRIGHT_MODULE et CHROMIUM_EXECUTABLE pointant vers les outils QA installés (Node22). Tests sur styles hérités, départs/reprises, notes, limites de clauses, numérotation explicite et définitions manquantes. Vérification séparée sur les deux annexes NF525 fournies.

Limites : pas de promesse d’extraction universelle ou d’exhaustivité normative. Les relations de tableaux, illustrations, champs calculés, numérotations non décimales et structures absentes/ambiguës nécessitent une revue explicitement signalée. Le PDF et le texte utilisent la numérotation littérale ; les scans demandent OCR. Les niveaux non retenus restent accessibles. La sélection n’est ni une validation d’applicabilité ni une décision de conformité.

## 1.10.1 — 2026-11-09 — préparation depuis la sélection

Le bouton de préparation fonctionne lorsque le nom du type d’audit n’a pas été saisi : un nom modifiable est proposé à partir des titres exacts des sources retenues. Un nom déjà saisi est conservé. Les erreurs de sélection sont affichées directement sous le bouton. Aucun audit n’est créé automatiquement : la fiche mission reste à compléter avant création. Support : D2F-20261108-C70A7D. Régression vérifiée avec les236 clauses des deux annexes NF525, nom vide et sélection vide.

## 1.11.0 — 2026-11-09 — conduite des contrôles et questions d’audit

Support : D2F-20261108-C70A7D.

- Le détail d’un contrôle propose précédent, suivant, accès direct, retour à la liste et enregistrer/passer au suivant. Une erreur d’enregistrement conserve le contrôle et les saisies ; les modifications non enregistrées demandent confirmation avant abandon. L’enregistrement recharge aussi l’identité du constat pour permettre sa mise en revue immédiatement.
- La fin du chargement initial ne ramène plus au guide après une navigation explicite. La progression compte les réponses renseignées, pas les conformités.
- À l’import d’un référentiel, les questions proposées sont modifiables avant la préparation de l’audit. Elles sont stockées dans le titre du contrôle, séparément du texte intégral de l’exigence. Leur génération déterministe n’utilise ni OpenAI ni un autre service d’IA. Elle propose une question de conduite fondée sur le titre repéré ; elle ne décompose pas automatiquement chaque obligation et ne constitue pas une interprétation normative. Relire les conditions, exceptions, listes et dépendances dans le texte source avant validation.
- Les anciens contrôles personnalisés présentent une formulation interrogative sans réécrire leurs titres historiques, réponses ou preuves. Le champ API `question_originale` conserve le titre enregistré. Les nouveaux titres interrogatifs sont conservés tels que revus par l’auditeur.
- Les audits personnalisés présentent une applicabilité à confirmer et un rapport selon leur programme ; les mentions DGFiP restent réservées au programme PA. Les statuts du parcours sont libellés en français, sans changer les valeurs API.
- Aucune migration de base. Retour arrière compatible : 1.10.1 / a26710f5caa13e9011899de1b3255a6ced194124. Les questions interrogatives déjà créées restent du texte ordinaire compatible avec la version précédente.

## 1.11.1 — 2026-11-09 — précision des formulations proposées

Support : D2F-20261108-C70A7D. Après vérification de 1.11.0 en production, correction des questions trop générales pour les clauses sans titre court : les formulations françaises explicites « doit », « doivent », « peut », « peuvent » sont utilisées pour proposer la question principale. Les négations, conditions internes et possibilités sont conservées ; les préconditions repérées renvoient explicitement aux conditions de la clause. Les options d’évaluation font l’objet d’une question de choix/applicabilité. Une clause comportant plusieurs obligations n’est pas automatiquement décomposée : sa question principale doit être revue avec le texte source intégral. En l’absence de formulation reconnue, retour à une question de conduite par titre/référence, sans inventer d’exigence. Les questions déjà rédigées par l’auditeur restent inchangées. Sans migration ; retour arrière compatible vers 1.11.0 / 5951c3ec603480179fe1856e440eddc1dc081b80.

## 1.12.0 — 2026-11-09 — dossier client vers contrôles et rapport structuré

Support : D2F-20261108-C70A7D. Cause : le rapport structuré était réservé au contrôle PA DGFiP-3.9 ; les audits personnalisés utilisaient un ancien rendu comportant des rubriques PA. Le dépôt ZIP ne donnait pas accès à ses pièces et la préparation documentaire ne disposait pas d’un transfert explicite vers le travail auditeur.

Parcours disponible dans l’application :
1. Ouvrir la mission et confirmer le périmètre dans la fiche et la lettre/plan.
2. Dans Dossier documentaire, sélectionner fichiers ou ZIP puis Déposer puis analyser. Les originaux ZIP et leurs pièces sont conservés avec chemins et empreintes. Les ZIP imbriqués sont limités à trois niveaux, 200 fichiers, 20 Mo par fichier et 100 Mo au total ; les chemins non sûrs, ZIP chiffrés et CRC incorrects sont refusés avant dépôt. Un dépôt interrompu indique le fichier et le nombre déjà reçu ; la reprise utilise la déduplication SHA-256 existante.
3. Dans Préparation d’audit, sélectionner le dossier et les référentiels rattachés à la mission. Le mode documentaire accepte jusqu’à 100 pièces (45 Mo, 10 millions de caractères extraits). Les CSV.GZ sont lus ; images et formats non textuels sont explicitement signalés à examiner visuellement. Les containers ne sont pas présentés comme du texte analysé. L’IA garde son mode facultatif distinct et sa limite de 20 documents.
4. Ouvrir un contrôle depuis la préparation. Les extraits et repères sont consultables, un bouton insère un brouillon dans l’analyse sans remplacer la saisie existante. La décision reste explicite. Une pièce déjà déposée peut être rattachée au contrôle avec vérification du tenant, mission, empreinte, déduplication et événement de provenance. L’action ne crée ni constat ni conformité automatique.
5. Enregistrer les travaux, traiter les constats/contradictoires, puis générer les deux livrables depuis la même version immuable de la mission. Le rapport d’audit D2F-AUDIT-STRUCTURED présente le jugement, la synthèse par domaine, les constats significatifs et les travaux restants. Le dossier D2F-AUDIT-TECHNICAL conserve la matrice exhaustive, les exigences complètes, observations, tests, pièces, empreintes, contradictoires et événements. Les limites de preuve s’appliquent sans modifier les réponses enregistrées.

La mission ouverte est mémorisée par utilisateur dans le navigateur, uniquement si elle reste autorisée. Un audit technique n’est plus choisi par défaut lorsque des missions réelles sont disponibles. Aucune migration. Retour arrière compatible : 1.11.1 / 75da3f8c12f0c41688a31b1ac785ef213a8f177c. Les rapports enregistrés restent immuables ; une nouvelle génération crée une nouvelle version.

Limites : le moteur sans IA effectue un repérage textuel ; il ne comprend pas automatiquement toutes les contradictions, ne traduit pas les pièces, ne vérifie pas cryptographiquement les signatures métier et n’effectue pas d’OCR. Les images, captures et documents sans texte exigent un examen visuel. L’auditeur confirme produit/version/environnement, réalise les tests et rédige sa conclusion. Une empreinte de conservation ne prouve pas l’authenticité métier d’une signature.

## 1.12.1 — 2026-11-10 — sélection des archives

Support : D2F-20261108-C70A7D. Le sélecteur de dépôt propose explicitement ZIP, GZ et LOG, formats pris en charge par le parcours documentaire. Aucune migration. Retour arrière : 1.12.0 / b9055590f47407c7bf7c5c17733adc6ba8ee5cb3.

## 1.12.2 — 2026-11-10 — préparation des pièces extraites

Support : D2F-20261108-C70A7D. Après import ZIP, la sélection automatique de préparation exclut les conteneurs ZIP conservés : leurs pièces extraites sont déjà sélectionnées. Cela évite de compter deux fois le volume du dossier. Les originaux restent disponibles et sélectionnables manuellement. Aucune migration. Retour arrière : 1.12.1 / cddafb90b641a9b1c514db0efb733b0d899445f9.

## 1.13.0 — 2026-11-10 — propositions de constats sourcées

Support : D2F-20261108-C70A7D. Le moteur précédent renvoyait une phrase identique et des passages coupés à 900 caractères. Le modèle D2F-CONSTAT v1 reprend les rubriques du rapport exemple fourni (Détail des constats et contradictoires, pages 39–44) : observation/analyse, risque/action, contradictoire, preuves/contre-test. Ses faits et décisions PA ne sont jamais copiés dans une autre mission.

Les propositions contiennent le critère exact, les déclarations et limites documentaires localisées, les actions et un contre-test proposé. Chaque citation conserve document, empreinte, repère et offsets dans le texte extrait. Les champs provisoires explicitement présents sont signalés ; une date ancienne seule ne prouve pas l’inapplicabilité. Les critères Word non numérotés sont rapprochés du texte intégral du contrôle, dans le fichier source identifié. La pertinence documentaire reste une sélection textuelle, pas une interprétation universelle du référentiel ; la conclusion et l’exécution du test restent à l’auditeur.

Dans Préparation d’audit, lancer une nouvelle préparation pour produire le nouveau modèle ; les préparations et rapports historiques restent inchangés. Ouvrir le contrôle, examiner la proposition et ses sources, puis utiliser Insérer la proposition dans mon analyse ou Préparer le constat à valider. Ce dernier remplit les champs sans les enregistrer et refuse de remplacer un constat déjà saisi. Qualifier et enregistrer explicitement. L’intitulé Sans IA est retiré des écrans et du mode dans les nouveaux rapports ; le moteur utilisé reste tracé dans les données de préparation. Aucun fournisseur d’IA n’est appelé par le mode documentaire.

Aucune migration. Retour arrière : 1.12.2 / 62b123cbd216d40cca4dee5b2934836b725af8bd. Les propositions enrichies sont des données additionnelles compatibles ; aucune réponse ni décision historique réécrite.

## 1.13.1 — 2026-11-10 — actions pendant l’enregistrement

Support : D2F-20261108-C70A7D. Le test connecté PEEK a montré qu’un clic sur le rattachement pendant la sauvegarde précédente pouvait être ignoré par le verrou existant. Les actions de proposition et de rattachement sont désormais visiblement désactivées pendant la sauvegarde et réactivées ensuite. Test de régression ajouté. Aucune migration ; retour arrière 1.13.0 / 56cb04463bb204842f87c3019bca1e211d66ac91.

## 1.14.0 — 2026-11-10 — rapport d’audit et dossier technique séparés

Support : D2F-20261108-C70A7D. Le générateur unique reproduisait les 236 exigences, contrôles et travaux dans le rapport principal, ce qui produisait un PDF PEEK de 140 pages peu exploitable. La génération crée désormais deux exports indépendants à partir du même instantané immuable : un rapport d’audit D2F-AUDIT-STRUCTURED v2.0.0 et un dossier technique D2F-AUDIT-TECHNICAL v1.0.0.

Le rapport principal conserve la référence exacte du référentiel et du paragraphe, synthétise les résultats par domaine, détaille uniquement les non-conformités, conformités partielles et constats significatifs, et regroupe les contrôles non évalués. Les propositions documentaires non validées et les libellés provisoires ne sont pas promus en constats significatifs. Une observation absente reste explicitement non enregistrée ; une clôture sans justification n’est pas présentée comme résolue. Le dossier technique conserve les 236 contrôles, exigences intégrales, réponses, analyses, tests, décisions, pièces, SHA-256, contradictoires et historique.

Régression PEEK TRAVEL LLC : rapport principal A4 de 15 pages et dossier technique de 344 pages, 236/236 contrôles conservés, sans modification des statuts ni qualifications. Aucune migration de base de données. Retour arrière : 1.13.0 / 56cb04463bb204842f87c3019bca1e211d66ac91 ; la correction 1.13.1 non publiée est incluse dans cette version mineure.

## 1.15.1 — 2026-11-10 — rapport principal synthétique

Support : D2F-20261108-C70A7D. Les rubriques sans décision, attestation ou contradiction sont regroupées par compteur dans le rapport principal et restent exhaustivement restituées dans le dossier technique. Aucun résultat d'audit n'est modifié. Retour arrière applicatif : 1.15.0 / 932231a18ecbe42025ad521190c713d890a23745.

## 1.15.0 — 2026-11-10 — moteur normatif par rubrique

Support : D2F-20261108-C70A7D. Ajout d’un modèle générique domaine–rubrique–obligation, de trois axes indépendants (applicabilité, examen, conformité), de l’attestation d’examen par rubrique et d’une matrice many-to-many preuve–obligation. Les contradictions sont signalées sans modifier la décision humaine. La migration `202611100001_normative_rubric_model` rattache les contrôles existants à leurs rubriques sans supprimer ni réécrire réponses, constats, preuves ou historique ; toutes les conclusions nouvelles commencent à « Indéterminé ». Le rapport principal consolide les rubriques et le dossier technique conserve la matrice exhaustive. Retour arrière applicatif : 1.14.0 / fd382ed013933618f40ef8e96630471b8203336c ; les nouvelles tables peuvent rester en place sans affecter les données historiques.

### 1.22.2 — Édition anglaise

Contrôle en production du rapport ADEMICO : correction de la numérotation du chapitre
de méthodologie et des termes liés aux accusés de réception et à la représentativité des preuves.
Support D2F-20261108-C70A7D. Aucune migration.

### 1.22.3 — Identification des versions de rapport

Les nouveaux rapports enregistrent leur référence, leur date d’émission, le statut de travail
et la référence précédente. Le numéro d’immatriculation PA est enregistré avec la version. Les rapports réglementaires, intermédiaires et dossiers techniques
indiquent comment retrouver la dernière version enregistrée dans DIAM. Aucune migration.
Support D2F-20261108-C70A7D.

### 1.23.0 — Espace de revue et de rapports

Le cadrage, les actions prioritaires, les rapports et la diffusion disposent chacun d’un onglet.
Les dates inconnues sont laissées vides. Les propositions issues du dossier sont appliquées sur demande.
L’enregistrement du brouillon garde la saisie sur le navigateur pour la mission et le compte actifs.
La génération crée une version dans DIAM. L’export utilise la version sélectionnée, et les opérations
de signature et de diffusion restent dans leur onglet dédié. Aucune migration. Support D2F-20261108-C70A7D.

### 1.24.0 — Registre des actions d’audit

L’onglet Plan d’actions réunit les constats, les actions enregistrées et les suites de tests dans un registre filtrable. Le sélecteur permet de consulter le registre actuel ou de relire celui d’un rapport enregistré. Les nouvelles versions de rapport figent le registre utilisé pour les exports XLSX dans les deux langues. Le pilotage confirmé par les auditeurs est journalisé dans les événements d’audit existants. Le traitement et les décisions de clôture restent accessibles depuis les contrôles d’origine.

### 1.24.1 — Reprise des priorités de groupe

Les anciennes lignes globales par famille sont rattachées aux actions concernées. La priorité d’origine reste identifiée comme priorité du groupe et sa formulation reste consultable dans chaque fiche. Les versions enregistrées et les lignes qui ont déjà reçu un pilotage confirmé restent consultables.
