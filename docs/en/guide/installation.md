# Installation

<p class="lead">This page explains how to install Wmb Table on Windows, macOS, and Linux, including the extra authorization step currently required on macOS.</p>

## Before you start

Download Wmb Table from the download section on the home page and choose the file that matches your computer:

- Windows: `.exe`
- macOS Apple Silicon: `.dmg`
- macOS Intel: `.dmg`
- Linux: `.AppImage`, `.deb`, `.rpm`, or `.pacman`

## Windows

For most users, the easiest file is the `.exe` installer.

<DocScreenshot src="/screenshots/en/en-installation-windows-installer.png" alt="Wmb Table Windows installer: who to install it for" width="569" height="457" />

1. Download the Windows `.exe` file.
2. Open the file.
3. Follow the installer steps shown on screen.
4. Launch Wmb Table after installation finishes.

If Windows shows a protection warning, review the message and continue only if the file came from the official Wmb Table download page.

## macOS

Wmb Table is currently not signed on macOS.

Because of that, macOS may block the first launch until you authorize it manually.

### Install the app

<DocScreenshot src="/screenshots/en/en-installation-macos-dmg.png" alt="DMG window with Wmb Table and the Applications folder" width="604" height="472" />

1. Download the `.dmg` file that matches your Mac.
2. Open the `.dmg`.
3. Drag `Wmb Table` into `Applications`.

### Authorize the first launch

<DocScreenshot src="/screenshots/en/en-installation-macos-open-anyway.png" alt="Privacy & Security with the Open Anyway button" width="864" height="564" />

1. Open `Applications`.
2. Try to open `Wmb Table`.
3. When macOS blocks it, close the warning.
4. Open `System Settings`.
5. Go to `Privacy & Security`.
6. Scroll to the security section near the bottom.
7. Find the message saying macOS blocked Wmb Table.
8. Click `Open Anyway`.
9. When the warning appears again, click `Open`. If macOS asks, enter your login password, then click `OK`.

The `Open Anyway` button stays available for about an hour after you try to open the app.

After that, the app should open normally.

### On macOS Sonoma or older

On macOS Sonoma (14) and older versions, this also works:

1. Open `Applications`.
2. Right-click `Wmb Table`.
3. Click `Open`.
4. Confirm by clicking `Open`.

Since macOS Sequoia (15), right-clicking is no longer enough: use the `System Settings > Privacy & Security > Open Anyway` method above.

## Linux

You can choose the package format that fits your system best.

### AppImage

This is usually the simplest option.

<DocScreenshot src="/screenshots/en/en-installation-linux-appimage.png" alt="Terminal: make the AppImage executable, then launch it" width="784" height="234" />

1. Download the `.AppImage` file.
2. Make it executable if needed.
3. Open it.

If your file manager does not let you launch it directly, run:

```bash
chmod +x Wmb-Table-*.AppImage
./Wmb-Table-*.AppImage
```

On Ubuntu 22.04 and newer, the AppImage needs `libfuse2` to start. Install it with:

```bash
sudo apt install libfuse2t64   # Ubuntu 24.04 and newer
sudo apt install libfuse2      # Ubuntu 22.04
```

### System packages

If you prefer a system package, download the one for your distribution and install it:

- Debian or Ubuntu: `.deb`
- Fedora: `.rpm`
- Arch Linux: `.pacman`

```bash
sudo apt install ./wmb-table_*_amd64.deb    # Debian, Ubuntu
sudo dnf install ./wmb-table-*.x86_64.rpm   # Fedora
sudo pacman -U ./wmb-table-*.pacman         # Arch Linux
```

## Which file should you choose

- Windows: use `.exe`
- macOS: use the `.dmg` that matches your Mac
- Linux: use `.AppImage` first unless you want a system package (`.deb`, `.rpm`, or `.pacman`)

## If the app does not open

- confirm that you downloaded the correct file for your system
- on macOS, complete the manual authorization in `Privacy & Security`
- on Linux, make sure the AppImage is executable and, on Ubuntu, that `libfuse2` is installed
- download the file again if the first download was incomplete

## See also

- [Getting Started](/en/guide/getting-started)
- [Questions and Troubleshooting](/en/guide/troubleshooting)
