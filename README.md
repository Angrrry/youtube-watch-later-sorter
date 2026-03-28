# YouTube Watch Later Sorter

Firefox extension for triaging YouTube `Watch Later` faster.

## What it does

- Injects a left sidebar on the `Watch Later` playlist page.
- Discovers playlists through YouTube's internal playlist endpoints.
- Shows only non-system playlists.
- Lets you drag a video from `Watch Later` onto a playlist.
- Adds the video to that playlist and then removes it from `Watch Later`.

## Dev install in Firefox

1. Open `about:debugging`.
2. Go to `This Firefox`.
3. Click `Load Temporary Add-on...`.
4. Select `manifest.json` from this repository.

## Local development

1. Install dependencies:
   `npm install`
2. Run Firefox with the extension loaded:
   `npm run run:firefox`

This is still a temporary install, but it is the fastest dev loop.

## Build an installable package

Build the extension package:

`npm run build`

That writes an unsigned `.zip` package to `web-ext-artifacts/`.

If you want a local install file immediately, create an unsigned `.xpi`:

`npm run package:xpi`

That writes:

`dist/youtube-watch-later-sorter-0.1.0-unsigned.xpi`

## GitHub releases

This repository includes a GitHub Actions release workflow in
[`release.yml`](/home/hugivesafak/youtube_playlist_categorizer_codex/.github/workflows/release.yml).

It will:

1. Build the unsigned `.zip`
2. Convert it into an unsigned `.xpi`
3. Upload both files to a GitHub Release

It runs in two modes:

1. On push of a tag like `v0.1.0`
2. Manually through `workflow_dispatch` with a tag input

The workflow expects the git tag to match `manifest.json` version exactly.
Example:

- `manifest.json` version: `0.1.0`
- git tag: `v0.1.0`

## Permanent install in normal Firefox

Normal Firefox requires a signed extension.

1. Create API credentials in AMO:
   https://addons.mozilla.org/developers/addon/api/key/
2. Export them:
   `export WEB_EXT_API_KEY=...`
   `export WEB_EXT_API_SECRET=...`
3. Sign as an unlisted add-on:
   `npm run sign:unlisted`
4. Install the generated signed `.xpi` in Firefox.

`unlisted` means it is not publicly searchable in the add-on store, but it can still be installed as a normal signed extension.

## Unsigned file install

An unsigned `.xpi` can be installed from file without `about:debugging`, but not in standard release Firefox.

Practical options:

1. `Firefox Developer Edition`
2. `Firefox Nightly`
3. `Firefox ESR` with relaxed signing policy, if your environment allows it

For developer-oriented Firefox builds, you can usually set:

`about:config -> xpinstall.signatures.required = false`

Then install the `.xpi` file from disk.

## Git

To initialize a local repository:

`git init`

Then commit:

`git add . && git commit -m "Initial extension version"`

For pushing, you will need to add your own remote:

`git remote add origin <your-repo-url>`
`git push -u origin main`

## Notes

- This MVP relies on YouTube's current internal web endpoints and page config values.
- If YouTube changes those request shapes, auth headers, or page structure, the scripts in `src/` will need updates.
- The extension caches discovered playlists in local extension storage for 15 minutes.
