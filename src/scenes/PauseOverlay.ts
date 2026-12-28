import { Overlay } from '../core/Overlay';
import type { Game } from '../core/Game';
import type { ActionKind } from '../core/input';
import type { GameScene } from '../presentation/GameScene';
import { Button } from '../ui/Button';
import { sized, sprite } from '../ui/sprites';
import { COLORS, makeLabel } from '../ui/text';
import { SettingsOverlay } from './SettingsOverlay';

export const PAUSE_TARGETS: (string | readonly [string, number])[] = [
  sized('ui/panel', 900),
  sized('ui/button-honey', 380),
  sized('ui/button-mint', 380),
  sized('ui/button-violet', 380),
  sized('ui/button-slate', 380),
  sized('ui/icon-play', 44),
  sized('ui/icon-restart', 44),
  sized('ui/icon-settings', 44),
  sized('ui/icon-home', 44),
];

/** Pause dialog: resume, restart, settings or back to the menu. */
export class PauseOverlay extends Overlay {
  readonly id = 'pause';

  constructor(
    game: Game,
    private readonly scene: GameScene,
  ) {
    super(game, 0.66);
  }

  build(): void {
    const game = this.game;
    const panel = sprite(game, 'ui/panel', 900);
    panel.anchor.set(0.5);
    panel.position.set(960, 540);
    const title = makeLabel(game, 'pause.title', { size: 66, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 11 });
    title.anchor.set(0.5);
    title.position.set(960, 345);

    const resume = new Button(game, { skin: 'honey', width: 380, labelKey: 'pause.resume', icon: 'ui/icon-play', iconSize: 44, onPress: () => this.close() });
    resume.position.set(760, 470);
    const restart = new Button(game, { skin: 'mint', width: 380, labelKey: 'pause.restart', icon: 'ui/icon-restart', iconSize: 44, onPress: () => this.restart() });
    restart.position.set(1160, 470);
    const settings = new Button(game, { skin: 'violet', width: 380, labelKey: 'settings.title', icon: 'ui/icon-settings', iconSize: 44, onPress: () => this.game.setOverlay(new SettingsOverlay(this.game, () => this.game.setOverlay(new PauseOverlay(this.game, this.scene)))) });
    settings.position.set(760, 630);
    const solo = this.scene.solo;
    const home = new Button(game, { skin: 'slate', width: 380, labelKey: solo ? 'modes.back' : 'pause.home', icon: 'ui/icon-home', iconSize: 44, onPress: () => void (solo ? game.scenes.modes() : game.scenes.menu()) });
    home.position.set(1160, 630);

    this.content.addChild(panel, title, resume, restart, settings, home);
    const daily = solo?.config.mode === 'daily';
    if (daily || (!solo && this.scene.launched && !this.scene.level.hidden)) {
      const note = makeLabel(game, daily ? 'modes.retryDaily' : 'pause.quitNote', { size: 25, color: COLORS.cream, stroke: COLORS.ink, strokeWidth: 4 });
      note.anchor.set(0.5);
      note.position.set(960, 740);
      this.content.addChild(note);
    }
    this.game.audio.sfx('ui.pause');
  }

  close(): void {
    this.game.setOverlay(null);
    this.game.audio.sfx('ui.resume');
  }

  private restart(): void {
    if (this.scene.solo) void this.game.scenes.solo(this.scene.solo.config);
    else void this.game.scenes.game(this.scene.level.id);
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'pause' || kind === 'confirm' || kind === 'back') {
      this.close();
      return true;
    }
    return true;
  }
}
