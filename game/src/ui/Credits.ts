import { t } from '@/content/text';
import { credits } from '@/config/gameConfig';

/** 制作名单（v0.1-008）：ui.credits.body 慢速向上滚动，{producer} 等署名占位由 gameConfig.credits 填（制作人提供） */
export class Credits {
  readonly el: HTMLDivElement;
  onBack: (() => void) | null = null;
  private readonly back: HTMLButtonElement;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'credits';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="ui-panel credits-panel" data-ui>
        <h2 class="ui-heading"></h2>
        <div class="credits-window"><div class="credits-roll"></div></div>
        <button type="button" class="menu-btn" data-act="back"></button>
      </div>
    `;
    parent.appendChild(this.el);
    this.el.querySelector('h2')!.textContent = t('ui.menu.credits');
    this.back = this.el.querySelector<HTMLButtonElement>('[data-act="back"]')!;
    this.back.addEventListener('click', () => this.goBack());
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  show(backLabel: 'ui.common.back' | 'ui.end.to_menu' = 'ui.common.back'): void {
    const roll = this.el.querySelector<HTMLDivElement>('.credits-roll')!;
    roll.textContent = t('ui.credits.body', { ...credits });
    this.back.textContent = t(backLabel);
    this.el.hidden = false;
    // 重新开始滚动动画
    roll.classList.remove('rolling');
    void roll.offsetWidth;
    roll.classList.add('rolling');
  }

  goBack(): void {
    if (!this.isOpen) return;
    const onBack = this.onBack;
    this.onBack = null;
    onBack?.();
  }

  hide(): void {
    this.onBack = null;
    this.el.hidden = true;
  }

  dispose(): void {
    this.el.remove();
  }
}
