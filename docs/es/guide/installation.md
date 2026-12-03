# Instalación

<p class="lead">Esta página explica cómo instalar Wmb Table en Windows, macOS y Linux, incluida la autorización manual que actualmente hace falta en macOS.</p>

## Antes de comenzar

Descargue Wmb Table desde la sección de descargas de la página principal y elija el archivo adecuado para su equipo:

- Windows: `.exe`
- macOS Apple Silicon: `.dmg`
- macOS Intel: `.dmg`
- Linux: `.AppImage`, `.deb`, `.rpm` o `.pacman`

## Windows

Para la mayoría de los usuarios, el archivo más sencillo es el instalador `.exe`.

<DocScreenshot src="/screenshots/es/es-installation-windows-installer.png" alt="Instalador de Wmb Table para Windows: para quién instalarlo" width="569" height="457" />

1. Descargue el archivo `.exe` para Windows.
2. Abra el archivo.
3. Siga los pasos de instalación que aparecen en pantalla.
4. Abra Wmb Table cuando termine la instalación.

Si Windows muestra una advertencia de seguridad, revise el mensaje y continúe solo si el archivo proviene de la página oficial de descarga de Wmb Table.

## macOS

Wmb Table no está firmado actualmente en macOS.

Por eso, macOS puede bloquear la primera apertura hasta que usted lo autorice manualmente.

### Instalar la aplicación

<DocScreenshot src="/screenshots/es/es-installation-macos-dmg.png" alt="Ventana del DMG con Wmb Table y la carpeta Applications" width="604" height="472" />

1. Descargue el archivo `.dmg` que corresponde a su Mac.
2. Abra el `.dmg`.
3. Arrastre `Wmb Table` a la carpeta `Applications`.

### Autorizar la primera apertura

<DocScreenshot src="/screenshots/es/es-installation-macos-open-anyway.png" alt="Privacidad y seguridad con el botón Abrir de todos modos" width="864" height="564" />

1. Abra `Aplicaciones`.
2. Intente abrir `Wmb Table`.
3. Cuando macOS bloquee la aplicación, cierre el aviso.
4. Abra `Configuración del Sistema`.
5. Vaya a `Privacidad y seguridad`.
6. Baje hasta la sección de seguridad.
7. Busque el mensaje que indica que macOS bloqueó Wmb Table.
8. Haga clic en `Abrir de todos modos`.
9. Cuando la advertencia vuelva a aparecer, haga clic en `Abrir`. Si macOS lo pide, ingrese su contraseña de inicio de sesión y haga clic en `OK`.

El botón `Abrir de todos modos` sigue disponible durante una hora aproximadamente después de intentar abrir la aplicación.

Después de eso, la aplicación debería abrirse normalmente.

### En macOS Sonoma o anterior

En macOS Sonoma (14) y versiones anteriores, esto también funciona:

1. Abra `Aplicaciones`.
2. Haga clic derecho en `Wmb Table`.
3. Haga clic en `Abrir`.
4. Confirme con `Abrir`.

Desde macOS Sequoia (15), el clic derecho ya no basta: use el método `Configuración del Sistema > Privacidad y seguridad > Abrir de todos modos`.

## Linux

Puede elegir el formato que mejor se adapte a su sistema.

### AppImage

Normalmente es la opción más sencilla.

<DocScreenshot src="/screenshots/es/es-installation-linux-appimage.png" alt="Terminal: hacer ejecutable el AppImage y abrirlo" width="784" height="234" />

1. Descargue el archivo `.AppImage`.
2. Déle permiso de ejecución si hace falta.
3. Ábralo.

Si su administrador de archivos no le permite abrirlo directamente, ejecute:

```bash
chmod +x Wmb-Table-*.AppImage
./Wmb-Table-*.AppImage
```

En Ubuntu 22.04 y versiones posteriores, el AppImage necesita `libfuse2` para iniciarse. Instálelo con:

```bash
sudo apt install libfuse2t64   # Ubuntu 24.04 y posteriores
sudo apt install libfuse2      # Ubuntu 22.04
```

### Paquetes del sistema

Si prefiere un paquete del sistema, descargue el de su distribución e instálelo:

- Debian o Ubuntu: `.deb`
- Fedora: `.rpm`
- Arch Linux: `.pacman`

```bash
sudo apt install ./wmb-table_*_amd64.deb    # Debian, Ubuntu
sudo dnf install ./wmb-table-*.x86_64.rpm   # Fedora
sudo pacman -U ./wmb-table-*.pacman         # Arch Linux
```

## Qué archivo elegir

- Windows: use `.exe`
- macOS: use el `.dmg` correspondiente a su Mac
- Linux: use primero `.AppImage`, salvo que quiera un paquete del sistema (`.deb`, `.rpm` o `.pacman`)

## Si la aplicación no se abre

- confirme que descargó el archivo correcto para su sistema
- en macOS, complete la autorización manual en `Privacidad y seguridad`
- en Linux, asegúrese de que el AppImage tenga permiso de ejecución y, en Ubuntu, de que `libfuse2` esté instalado
- vuelva a descargar el archivo si la primera descarga quedó incompleta

## Ver también

- [Primeros pasos](/es/guide/getting-started)
- [Preguntas y solución de problemas](/es/guide/troubleshooting)
