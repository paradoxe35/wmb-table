# Lecture audio et voix

<p class="lead">Wmb Table peut lire le texte à voix haute quand vous voulez écouter une prédication, un chapitre biblique ou un document personnel. Cette page explique les réglages de façon simple.</p>

## À quoi sert cette fonction

La lecture audio est utile pour :

- écouter une prédication
- écouter un chapitre de la Bible
- écouter un chapitre d’un livre
- écouter un document personnel
- suivre le texte pendant la lecture

Cette fonction est particulièrement importante quand une prédication n’a pas déjà un enregistrement audio. Dans ce cas, l’application peut lire le texte pour vous.

## Où ouvrir ce réglage

1. Ouvrez `Paramètres`
2. Cliquez sur `Lecture audio`

<DocScreenshot src="/screenshots/fr/fr-settings-tts-tab.png" alt="Onglet Lecture audio des paramètres" width="748" height="1649" />

## Le parcours le plus simple

Si vous voulez aller vite :

1. laissez le fournisseur proposé
2. cliquez sur `Tester la voix`
3. ajustez la vitesse si besoin
4. revenez à votre lecture

Pour beaucoup d’utilisateurs, cela suffit.

## Les types de voix proposés

L’application peut utiliser plusieurs familles de voix.

### Voix du système

Ce sont les voix déjà présentes sur votre ordinateur.

Avantages :

- simples à utiliser
- pas de compte
- pas d’internet nécessaire

### Sherpa-ONNX TTS

Voix locales avec téléchargement initial.

Avant la lecture, l'application écrit en toutes lettres les nombres, dates, heures, pourcentages et abréviations courantes : ces voix disent « vingt-cinq juillet » pour « 25 juillet ». Cela fonctionne en français, anglais, allemand, espagnol, italien, portugais et néerlandais, et en partie en swahili, amharique, haoussa, yoruba et tigrigna.

Les voix les plus faibles ne sont plus proposées quand une meilleure voix existe pour la même langue. Une voix déjà installée reste utilisable et peut être supprimée ; elle est marquée `Non recommandée`.

### Edge TTS (Microsoft)

Ce fournisseur est maintenant disponible dans l’application.

Il est utile si vous voulez :

- beaucoup de langues
- une bonne qualité
- un service gratuit
- aucun compte à créer

Il a simplement besoin d’une connexion internet.

### Cartesia TTS

Voix en ligne de très bonne qualité avec clonage vocal. Compte nécessaire.

Pour obtenir une clé API : [play.cartesia.ai/keys](https://play.cartesia.ai/keys)

### ElevenLabs TTS

Voix en ligne de très bonne qualité avec clonage vocal. Compte nécessaire.

Pour obtenir une clé API : [elevenlabs.io/app/developers/api-keys](https://elevenlabs.io/app/developers/api-keys)

### OpenAI TTS

Voix en ligne de très bonne qualité. Compte nécessaire.

Pour obtenir une clé API : [platform.openai.com/api-keys](https://platform.openai.com/api-keys)

### Serveur compatible OpenAI

Pour lire avec votre propre serveur de voix, par exemple auto-hébergé (Pocket TTS, Kokoro, Speaches…). Il suffit qu’il comprenne l’API vocale d’OpenAI.

1. indiquez l’adresse du serveur, par exemple `http://localhost:8000/v1`
2. ajoutez une clé API seulement si votre serveur en demande une
3. choisissez un modèle et une voix dans la liste du serveur, ou saisissez-les

Un serveur sur votre ordinateur ou votre réseau local est marqué `Local`. Votre clé OpenAI n’est jamais envoyée à ce serveur. Si le serveur sait cloner des voix, vous pouvez en ajouter depuis les réglages.

<DocScreenshot src="/screenshots/fr/fr-settings-tts-provider-list.png" alt="Liste des fournisseurs de lecture audio" width="748" height="423" />

## Choisir une voix

Le plus important n’est pas le nom technique du service. Ce qui compte est :

- la clarté de la voix
- la langue de la voix
- votre confort d’écoute

Choisissez simplement une voix qui vous semble agréable.

Si vous utilisez `Edge TTS`, l’application affiche beaucoup de voix classées par langue.

## Tester la voix

Pour essayer rapidement :

1. choisissez le fournisseur
2. choisissez la voix
3. cliquez sur `Tester la voix`
4. écoutez quelques secondes

Si cela vous convient, gardez ce réglage.

## Changer automatiquement de voix

L’application peut choisir automatiquement une voix adaptée à la langue du document.

Cela est très utile si vous travaillez dans plusieurs langues.

Si vous voulez quelque chose de simple, laissez cette option activée.

## Réglages de lecture

Vous pouvez aussi régler :

- la vitesse de lecture
- le mode de surlignage
- la pause entre les phrases ou les paragraphes
- la lecture automatique à l’ouverture d’un document

### Mode de surlignage

Vous pouvez suivre :

- la phrase
- ou le paragraphe

Choisissez `phrase` si vous voulez un suivi plus précis.  
Choisissez `paragraphe` si vous voulez un affichage plus calme.

### Vitesse

Gardez une vitesse normale au début, puis ajustez selon votre confort.

## Dans quels contenus cela fonctionne

La lecture à voix haute peut être utilisée pour :

- les prédications
- les chapitres bibliques
- les documents personnels

Dans les prédications, si un audio réel existe déjà, vous pouvez aussi utiliser cet audio.

## Lecture améliorée

Ces réglages rendent la lecture plus naturelle et plus pratique.

### Lire l'introduction

Avant de commencer, l'application annonce le titre du document. Pour une prédication, elle peut aussi dire la date et le lieu. Pour un chapitre biblique, elle dit le nom du livre et le numéro du chapitre.

Vous pouvez désactiver cette option si vous préférez aller directement au texte.

### Annoncer les numéros

L'application peut dire le numéro du verset ou du paragraphe avant de le lire. Par exemple : « Verset 5 », puis le contenu du verset.

Cela est utile pour suivre la lecture sans regarder l'écran.

### Lire tout le livre (Bible)

Quand vous écoutez un chapitre biblique, l'application peut passer automatiquement au chapitre suivant quand la lecture est terminée. La lecture continue jusqu'au dernier chapitre du livre.

Ce réglage ne s'applique qu'à la Bible.

### Défiler automatiquement

Pendant la lecture, la page défile pour garder le texte en cours de lecture visible à l'écran.

Si vous préférez défiler vous-même, vous pouvez désactiver cette option.

## Commencer depuis un endroit précis

Dans la vue de lecture, faites un clic droit sur un paragraphe puis choisissez `Lire à partir d'ici` pour commencer la lecture à partir de cet endroit précis.

Cela est utile si vous ne voulez pas reprendre depuis le début.

## Mémoire audio

L’application garde certaines lectures en mémoire pour aller plus vite la fois suivante.

Dans ce réglage, vous pouvez :

- voir l’espace utilisé
- voir la limite autorisée
- vider cette mémoire si vous voulez repartir proprement

Si vous ne savez pas quoi faire, laissez ce réglage tel quel.

## Réglage conseillé pour la plupart des utilisateurs

- un fournisseur simple
- une voix claire
- changement automatique de voix activé
- vitesse normale
- surlignage par phrase
- lecture automatique désactivée au début
- introduction activée
- défilement automatique activé

## Voir aussi

- [Utiliser la vue de lecture](/guide/document-view)
- [Utiliser la Bible](/guide/bible)
- [Lire les prédications](/guide/sermons)
