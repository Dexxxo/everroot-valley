import '@fontsource/cormorant-garamond/cyrillic-700.css';
import '@fontsource/cormorant-garamond/latin-700.css';
import '@fontsource/alegreya-sans/cyrillic-500.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/cyrillic-700.css';
import '@fontsource/alegreya-sans/latin-700.css';
import './ui/styles.css';
import { Game } from './Game';
import { MainMenuScene } from './scenes/MainMenuScene';
import { applyUiArt } from './ui/uiArt';

const mount = document.getElementById('app')!;
const game = new Game(mount);
// Для отладки из консоли браузера.
(window as unknown as { everroot: Game }).everroot = game;

game
  .boot()
  .then(async () => {
    await applyUiArt(game.assets);
    document.getElementById('boot-loader')?.remove();
    await game.setScene(new MainMenuScene(game), { fade: false });
  })
  .catch((err) => game.fatal(err));
