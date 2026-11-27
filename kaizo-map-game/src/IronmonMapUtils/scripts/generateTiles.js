/* eslint-disable */
/**
 * Reusable tile generator for Ironmon map apps.
 *
 * Slices one or more full-resolution region images into a grid of fixed-size
 * tiles plus a single downscaled "overview" image used as a cheap base layer.
 * This module is game-agnostic: the consuming app supplies its own regions,
 * source images, and paths (see the thin runner in each app's
 * scripts/generateTiles.js).
 *
 * Output lands in <outputDir>/<region>/:
 *   - tile_<col>_<row>.webp   full-resolution slices (native pixels)
 *   - overview.webp           downscaled whole-map image
 *   - manifest.json           dimensions + tile metadata
 *
 * `sharp` is resolved from the consuming app's node_modules (this submodule
 * has no package.json of its own), so the app must list sharp as a dependency.
 */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

// Keep TILE_SIZE in sync with the TILE_SIZE constant in
// ../components/TiledMap.tsx (same repo). The consuming component computes the
// tile grid from these same dimensions.
const DEFAULT_TILE_SIZE = 1024;
const DEFAULT_OVERVIEW_MAX_DIM = 2048;
const DEFAULT_TILE_QUALITY = 90;

async function generateRegion(region, options) {
  const {
    assetsDir,
    outputDir,
    tileSize,
    overviewMaxDim,
    tileWebp,
    overviewWebp,
    force,
  } = options;

  const sourcePath = path.join(assetsDir, region.source);
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Source image not found: ${sourcePath}`);
  }

  const outDir = path.join(outputDir, region.name);

  // Encoder settings are recorded in the manifest so that changing them (e.g.
  // switching tiles to lossless) invalidates the cache below. Without this the
  // mtime check alone would happily keep serving tiles encoded the old way.
  const settings = { tileSize, overviewMaxDim, tileWebp, overviewWebp };

  // Skip regeneration when the output already exists, was produced with the
  // same settings, and is newer than the source image, so `prebuild`/`prestart`
  // don't re-slice on every run. Pass `force` (or set FORCE_TILES=1) to always
  // regenerate.
  const manifestPath = path.join(outDir, "manifest.json");
  if (!force && fs.existsSync(manifestPath)) {
    const sourceMtime = fs.statSync(sourcePath).mtimeMs;
    const manifestMtime = fs.statSync(manifestPath).mtimeMs;
    if (manifestMtime >= sourceMtime) {
      const existing = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      if (JSON.stringify(existing.settings) === JSON.stringify(settings)) {
        console.log(`[${region.name}] up to date, skipping (force to rebuild)`);
        return existing;
      }
      console.log(`[${region.name}] encoder settings changed, regenerating`);
    }
  }

  fs.mkdirSync(outDir, { recursive: true });

  const metadata = await sharp(sourcePath).metadata();
  const { width, height } = metadata;
  const cols = Math.ceil(width / tileSize);
  const rows = Math.ceil(height / tileSize);

  console.log(
    `[${region.name}] ${width}x${height} -> ${cols}x${rows} = ${cols * rows} tiles`
  );

  let count = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const left = col * tileSize;
      const top = row * tileSize;
      const tileWidth = Math.min(tileSize, width - left);
      const tileHeight = Math.min(tileSize, height - top);

      await sharp(sourcePath)
        .extract({ left, top, width: tileWidth, height: tileHeight })
        .webp(tileWebp)
        .toFile(path.join(outDir, `tile_${col}_${row}.webp`));
      count++;
    }
  }

  // Downscaled overview used as a base layer when zoomed out / while tiles load.
  await sharp(sourcePath)
    .resize({
      width: overviewMaxDim,
      height: overviewMaxDim,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp(overviewWebp)
    .toFile(path.join(outDir, "overview.webp"));

  const manifest = {
    width,
    height,
    tileSize,
    cols,
    rows,
    settings,
  };
  fs.writeFileSync(
    path.join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2)
  );

  console.log(`[${region.name}] wrote ${count} tiles + overview`);
  return manifest;
}

/**
 * Slice every configured region into tiles.
 *
 * @param {Object} options
 * @param {{name: string, source: string}[]} options.regions Regions to slice;
 *   `name` becomes the output subdirectory + URL segment, `source` is the
 *   image filename within `assetsDir`.
 * @param {string} options.assetsDir Directory containing the source images.
 * @param {string} options.outputDir Directory to write <region>/ tiles into.
 * @param {number} [options.tileSize] Tile edge length in px.
 * @param {number} [options.overviewMaxDim] Max edge of the overview image.
 * @param {number} [options.quality] webp quality (1-100). Baseline for both the
 *   tiles and the overview; `tileWebp`/`overviewWebp` override it.
 * @param {Object} [options.tileWebp] Extra sharp webp options for the tiles,
 *   merged over `{ quality }`. Maps whose source art is lossless pixel art
 *   should pass `{ lossless: true }`: re-encoding flat-colour pixel art lossily
 *   both blurs it and, counter-intuitively, produces much larger files than
 *   lossless does.
 * @param {Object} [options.overviewWebp] Same, for the overview image. The
 *   overview is downscaled (so no longer pixel-exact anyway) and usually wants
 *   to stay lossy.
 * @param {boolean} [options.force] Regenerate even if output is up to date.
 */
async function generateTiles(options) {
  const {
    regions,
    assetsDir,
    outputDir,
    tileSize = DEFAULT_TILE_SIZE,
    overviewMaxDim = DEFAULT_OVERVIEW_MAX_DIM,
    quality = DEFAULT_TILE_QUALITY,
    tileWebp,
    overviewWebp,
    force = !!process.env.FORCE_TILES,
  } = options;

  if (!regions || regions.length === 0) {
    throw new Error("generateTiles: `regions` is required and must be non-empty");
  }

  for (const region of regions) {
    await generateRegion(region, {
      assetsDir,
      outputDir,
      tileSize,
      overviewMaxDim,
      tileWebp: { quality, ...tileWebp },
      overviewWebp: { quality, ...overviewWebp },
      force,
    });
  }
}

module.exports = {
  generateTiles,
  DEFAULT_TILE_SIZE,
  DEFAULT_OVERVIEW_MAX_DIM,
  DEFAULT_TILE_QUALITY,
};
