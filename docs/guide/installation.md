# Installation

<p class="lead">Cette page explique comment installer Wmb Table sur Windows, macOS et Linux, avec l’autorisation manuelle actuellement nécessaire sur macOS.</p>

## Avant de commencer

Téléchargez Wmb Table depuis la section de téléchargement de la page d’accueil et choisissez le fichier adapté à votre ordinateur :

- Windows : `.exe`
- macOS Apple Silicon : `.dmg`
- macOS Intel : `.dmg`
- Linux : `.AppImage`, `.deb`, `.rpm` ou `.pacman`

## Windows

Pour la plupart des utilisateurs, le fichier le plus simple est l’installateur `.exe`.

<DocScreenshot src="/screenshots/fr/fr-installation-windows-installer.png" alt="Installateur Windows de Wmb Table : pour qui l’installer" width="569" height="457" />

1. Téléchargez le fichier `.exe` pour Windows.
2. Ouvrez le fichier.
3. Suivez les étapes d’installation affichées à l’écran.
4. Lancez Wmb Table quand l’installation est terminée.

Si Windows affiche un avertissement de sécurité, vérifiez le message et continuez seulement si le fichier vient bien de la page officielle de téléchargement Wmb Table.

## macOS

Wmb Table n’est actuellement pas signé sur macOS.

À cause de cela, macOS peut bloquer la première ouverture tant que vous ne l’autorisez pas manuellement.

### Installer l’application

<DocScreenshot src="/screenshots/fr/fr-installation-macos-dmg.png" alt="Fenêtre du DMG avec Wmb Table et le dossier Applications" width="604" height="472" />

1. Téléchargez le fichier `.dmg` correspondant à votre Mac.
2. Ouvrez le `.dmg`.
3. Glissez `Wmb Table` dans `Applications`.

### Autoriser la première ouverture

<DocScreenshot src="/screenshots/fr/fr-installation-macos-open-anyway.png" alt="Confidentialité et sécurité avec le bouton Ouvrir quand même" width="864" height="564" />

1. Ouvrez `Applications`.
2. Essayez d’ouvrir `Wmb Table`.
3. Quand macOS bloque l’application, fermez l’avertissement.
4. Ouvrez `Réglages Système`.
5. Allez dans `Confidentialité et sécurité`.
6. Descendez jusqu’à la zone de sécurité en bas de la page.
7. Trouvez le message indiquant que macOS a bloqué Wmb Table.
8. Cliquez sur `Ouvrir quand même`.
9. Quand l’avertissement s’affiche à nouveau, cliquez sur `Ouvrir`. Si macOS le demande, saisissez votre mot de passe d’ouverture de session, puis cliquez sur `OK`.

Le bouton `Ouvrir quand même` reste disponible environ une heure après votre essai d’ouverture.

Après cela, l’application devrait s’ouvrir normalement.

### Sur macOS Sonoma ou plus ancien

Sur macOS Sonoma (14) et les versions plus anciennes, cette méthode fonctionne aussi :

1. Ouvrez `Applications`.
2. Faites un clic droit sur `Wmb Table`.
3. Cliquez sur `Ouvrir`.
4. Confirmez en cliquant sur `Ouvrir`.

Depuis macOS Sequoia (15), le clic droit ne suffit plus : utilisez la méthode `Réglages Système > Confidentialité et sécurité > Ouvrir quand même`.

## Linux

Vous pouvez choisir le format qui convient le mieux à votre système.

### AppImage

C’est généralement l’option la plus simple.

<DocScreenshot src="/screenshots/fr/fr-installation-linux-appimage.png" alt="Terminal : rendre le fichier AppImage exécutable puis le lancer" width="784" height="234" />

1. Téléchargez le fichier `.AppImage`.
2. Rendez-le exécutable si nécessaire.
3. Ouvrez-le.

Si votre gestionnaire de fichiers ne permet pas de le lancer directement, exécutez :

```bash
chmod +x Wmb-Table-*.AppImage
./Wmb-Table-*.AppImage
```

Sur Ubuntu 22.04 et plus récent, l’AppImage a besoin de `libfuse2` pour démarrer. Installez-le avec :

```bash
sudo apt install libfuse2t64   # Ubuntu 24.04 et plus récent
sudo apt install libfuse2      # Ubuntu 22.04
```

### Paquets système

Si vous préférez un paquet système, téléchargez celui de votre distribution et installez-le :

- Debian ou Ubuntu : `.deb`
- Fedora : `.rpm`
- Arch Linux : `.pacman`

```bash
sudo apt install ./wmb-table_*_amd64.deb    # Debian, Ubuntu
sudo dnf install ./wmb-table-*.x86_64.rpm   # Fedora
sudo pacman -U ./wmb-table-*.pacman         # Arch Linux
```

## Quel fichier choisir

- Windows : utilisez `.exe`
- macOS : utilisez le `.dmg` correspondant à votre Mac
- Linux : utilisez d’abord `.AppImage`, sauf si vous voulez un paquet système (`.deb`, `.rpm` ou `.pacman`)

## Si l’application ne s’ouvre pas

- vérifiez que vous avez téléchargé le bon fichier pour votre système
- sur macOS, faites bien l’autorisation manuelle dans `Confidentialité et sécurité`
- sur Linux, vérifiez que l’AppImage est exécutable et, sur Ubuntu, que `libfuse2` est installé
- retéléchargez le fichier si le premier téléchargement était incomplet

## Voir aussi

- [Commencer](/guide/getting-started)
- [Questions et dépannage](/guide/troubleshooting)
