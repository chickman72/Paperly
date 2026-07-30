# Paperly

Paperly is a minimal Windows desktop app that finds high-resolution images on
Wikimedia Commons or Unsplash and rotates them across your desktop and lock
screen.

## Run locally

```powershell
npm install
npm start
```

## Build an installer

```powershell
npm run build
```

The installer is written to `dist/`. Run `Paperly Setup 1.0.0.exe`, then launch
Paperly from the Start menu; VS Code and Node.js are not needed after
installation.

When rotation is active, closing the window keeps Paperly running in the
notification area (system tray). Use the tray icon to reopen it, refresh
immediately, or quit. Enable **Start with Windows** in the app to launch it
quietly in the tray after you sign in. Changes to **Refresh every** take effect
immediately while rotation is running.

## Notes

- Wikimedia Commons requires no API key.
- Unsplash requires a free developer Access Key, entered directly in the app.
- Optional metadata-based people filtering and safer-content filtering apply to
  both libraries. Unsplash searches also use its strict `content_filter=high`
  mode when safer images are enabled.
- Automatic rotation continues while Paperly is in the system tray.
- Each refresh fetches one new image from the selected library and updates the
  preview; Paperly does not preload or cycle through an image queue.
- Windows can restrict lock-screen changes on managed devices. Paperly reports
  this clearly if the current policy blocks the update.
- Image title, creator, license, and source are shown beneath every preview.
- Unsplash previews use its returned image URLs, photographer attribution, and
  required download tracking when an image is applied.
