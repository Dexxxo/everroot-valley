import '@fontsource/cormorant-garamond/cyrillic-700.css';
import '@fontsource/cormorant-garamond/latin-700.css';
import '@fontsource/alegreya-sans/cyrillic-500.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/cyrillic-700.css';
import '@fontsource/alegreya-sans/latin-700.css';
import './ui/styles.css';
import { Game } from './Game';
import { MainMenuScene } from './scenes/MainMenuScene';
import { ArenaScene } from './scenes/ArenaScene';
import { applyUiArt } from './ui/uiArt';
import { installKitTooltip } from './ui/KitTooltip';

const mount = document.getElementById('app')!;
installKitTooltip();
const game = new Game(mount);
// Для отладки из консоли браузера.
(window as unknown as { everroot: Game }).everroot = game;

game
  .boot()
  .then(async () => {
    await applyUiArt(game.assets);
    document.getElementById('boot-loader')?.remove();
    // ?arena — тестовая комната боя для автора (не часть игры).
    const arena = new URLSearchParams(location.search).has('arena');
    await game.setScene(arena ? new ArenaScene(game) : new MainMenuScene(game), { fade: false });
  })
  .catch((err) => game.fatal(err));
