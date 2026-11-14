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

The installer is written to `dist/`. Run the versioned `Paperly Setup` file,
then launch Paperly from the Start menu; VS Code and Node.js are not needed
after installation.

## Publish an update

Paperly checks the public
[chickman72/Paperly releases](https://github.com/chickman72/Paperly/releases)
only when the user selects **Check for updates**. Finding an update does not
download it; downloading and installing each require another explicit action.

To publish a release:

1. Update `version` in `package.json` and `package-lock.json`.
2. Commit and push the change.
3. Create and push a matching tag, such as `v1.2.0`.

   ```powershell
      git add .
      git commit -m "Fix release publishing workflow"
      git push origin main

      git tag -a v1.1.3 -m "Paperly 1.1.3"
      git push origin v1.1.3
   ```

4. The `Release Paperly` GitHub Actions workflow tests the project and publishes
   the NSIS installer, block map, and `latest.yml` together. The release remains
   a draft until every artifact has uploaded successfully.

The tag and package version must match. Never replace files in an existing
release; publish corrections under a higher version. For trusted production
updates, configure the `WINDOWS_CSC_LINK` and `WINDOWS_CSC_KEY_PASSWORD`
repository secrets with a Windows code-signing certificate and keep that
signing identity consistent between releases.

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
- After a wallpaper change, Paperly removes its unused wallpaper downloads,
  including files accumulated by older versions. It keeps the images still used
  by the desktop and lock screen, even when only one target changes. Cleanup is
  deferred if Windows cannot identify the current images or a file is locked.
- Windows can restrict lock-screen changes on managed devices. Paperly reports
  this clearly if the current policy blocks the update.
- Image title, creator, license, and source are shown beneath every preview.
- Unsplash previews use its returned image URLs, photographer attribution, and
  required download tracking when an image is applied.
