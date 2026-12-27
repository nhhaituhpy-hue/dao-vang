import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/vietnamese-600.css';
import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/vietnamese-700.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/baloo-2/vietnamese-800.css';
import '@fontsource/be-vietnam-pro/latin-400.css';
import '@fontsource/be-vietnam-pro/vietnamese-400.css';
import '@fontsource/be-vietnam-pro/latin-600.css';
import '@fontsource/be-vietnam-pro/vietnamese-600.css';
import '@fontsource/be-vietnam-pro/latin-700.css';
import '@fontsource/be-vietnam-pro/vietnamese-700.css';
import './style.css';
import { Game } from './core/Game';
import { createRouter } from './scenes/router';

const FONT_FACES = [
  '600 20px "Baloo 2"',
  '700 20px "Baloo 2"',
  '800 20px "Baloo 2"',
  '400 20px "Be Vietnam Pro"',
  '600 20px "Be Vietnam Pro"',
  '700 20px "Be Vietnam Pro"',
];
/** Covers both subsets so the Vietnamese diacritics are fetched, not only basic Latin. */
const GLYPH_SAMPLE = 'Đào Vàng gold 0123';

/** Wait for the fonts (bounded): canvas text needs them before the first frame. */
async function loadFonts(): Promise<void> {
  if (!('fonts' in document)) return;
  const loads = FONT_FACES.map((face) => document.fonts.load(face, GLYPH_SAMPLE).catch(() => []));
  const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, 3000));
  await Promise.race([Promise.all(loads).then(() => document.fonts.ready.then(() => undefined)), timeout]);
}

function showFatal(): void {
  const message = 'Không tải được game. Vui lòng tải lại trang.';
  const splash = document.getElementById('splash');
  if (splash) {
    splash.textContent = message;
    return;
  }
  const notice = document.createElement('div');
  notice.id = 'splash';
  notice.setAttribute('role', 'alert');
  notice.textContent = message;
  document.body.appendChild(notice);
}

async function boot(): Promise<void> {
  try {
    await loadFonts();
    const game = await Game.create();
    game.scenes = createRouter(game);
    // Read-only handle for smoke tests: no cheats, just "is it up, where is it".
    (window as unknown as { __dao?: unknown }).__dao = {
      get ready() {
        return game.scene !== null;
      },
      get scene() {
        return game.scenes.name();
      },
    };
    // The canvas curtain shows the same title plus a real progress bar: hand over to it now,
    // so the loading and the fade into the first scene are actually seen.
    document.getElementById('splash')?.remove();
    await game.scenes.boot();
  } catch (error) {
    console.error(error);
    showFatal();
  }
}

void boot();
