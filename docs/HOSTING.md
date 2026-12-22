# Hosting: why the live sites are down, and how to move

Checked 22 December 2026.

## What is wrong

Every site on the Vercel account answers `402` with
`x-vercel-error: DEPLOYMENT_DISABLED`: this tour, the Suite, and unrelated
projects such as `victory-room-check`. Their deployments still say "Ready".

So the account or team is paused, not this project. No commit, redeploy or
setting in this repository can fix it. A pause like this normally means a usage
limit or an unpaid invoice, but only the account owner can see which.

Vercel Blob still works: the 2106 scan loads from it.

## What the account owner does

1. Sign in to Vercel and pick the team that owns `victory-village-suite`.
2. Open **Usage** and **Settings → Billing**. A banner there gives the reason.
3. Resolve it there: wait for the limit to reset, raise it, or pay the invoice.
4. Check both sites:

   ```sh
   curl -sI https://victory-village-3d-tour.vercel.app | head -1
   curl -sI https://victory-village-suite.vercel.app | head -1
   ```

   Both should say `200`. No redeploy is needed for the old version to return.
   This branch still needs a deploy of its own.

## Working locally meanwhile

```sh
npm run dev:pair
```

This starts the Suite on 3476 and the tour on 3477, pointed at each other, and
reuses either one if it is already running. Set `VV_SUITE_ROOT` if the Suite is
in another folder.

The dev server answers "no records" when the live API is down, so progress ticks
are missing but nothing fails. The real status is in the `X-Live-Api-Status`
response header.

## Moving the room files off the Suite

Room models and posters are served by the Suite, so the tour breaks when the
Suite does. They can live on any static host:

1. Copy out the files the tour loads (212 files, 21.5 MB on 22 December 2026):

   ```sh
   npm run collect:assets -- <suite-root> ~/tour-assets
   ```

   It keeps the paths, writes `asset-manifest.json` with checksums, and exits 1
   if a registered file is missing. Keep the folder outside the repository.

2. Upload the folder with the same paths. **Cloudflare R2** is separate from the
   paused account:

   ```sh
   npx wrangler r2 bucket create victory-village-assets
   npx wrangler r2 bucket cors set victory-village-assets --file deploy/r2-cors.json
   rclone copy ~/tour-assets r2:victory-village-assets --header-upload "Cache-Control: public, max-age=3600"
   ```

   Then attach a public address to the bucket. Vercel Blob also works
   (`put(path, file, { access: 'public', addRandomSuffix: false })`), but it
   belongs to the paused account.

   Keep the cache time short. These file names are reused when a model is
   rebuilt, unlike the versioned splat files.

3. Build the tour with `VITE_ASSET_BASE=https://<your-host>`.

Tested locally: a production build with `VITE_ASSET_BASE` set to a separate
static server, and the Suite unreachable, opened Sand 1101 and Sail 2107. The
upload commands have **not** been run; they need the owner's Cloudflare account
and an rclone remote named `r2`.

The tour site itself is a static `dist/` folder, so it can also move to
Cloudflare Pages or any static host. Saving tour progress still needs the
Suite's API.
