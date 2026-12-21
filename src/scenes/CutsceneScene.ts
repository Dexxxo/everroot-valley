import { Container } from 'pixi.js';
import type { Game, Scene } from '../Game';
import { ScriptRunner } from '../systems/CutsceneSystem';
import { VNPresenter } from '../ui/VNPresenter';

/**
 * Полноэкранная сюжетная сцена. Сценарий берётся из данных; после окончания
 * вызывается onDone (например, переход на ферму после вступления).
 */
export class CutsceneScene implements Scene {
  readonly root = new Container();
  private readonly runner: ScriptRunner;

  constructor(
    private readonly game: Game,
    private readonly scriptId: string,
    private readonly onDone: () => Promise<void> | void,
  ) {
    this.runner = new ScriptRunner(game.content.scripts);
  }

  enter(): void {
    // Запускаем после завершения перехода сцены, чтобы не блокировать setScene.
    queueMicrotask(() => void this.play());
  }

  exit(): void {
    this.root.destroy({ children: true });
  }

  private async play(): Promise<void> {
    const session = this.game.session;
    if (!session) throw new Error('Нет активной сессии для сюжетной сцены');
    session.clock.pause('cutscene');
    try {
      const ctx = session.scriptContext();
      await this.runner.run(this.scriptId, new VNPresenter(this.game, 'cutscene', ctx.vars), ctx);
    } catch (err) {
      console.error(`[Cutscene] ошибка в сценарии ${this.scriptId}`, err);
    } finally {
      session.clock.resume('cutscene');
    }
    await this.onDone();
  }
}
