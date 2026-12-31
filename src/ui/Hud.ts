/**
 * DOM HUD 갱신 전담. 마크업은 index.html에 정적으로 정의되어 있고
 * 이 클래스는 요소 조회와 값 갱신만 담당한다.
 */
export class Hud {
  private readonly _hpBar: HTMLElement;
  private readonly _hpText: HTMLElement;
  private readonly _kills: HTMLElement;
  private readonly _overlay: HTMLElement;
  private readonly _overlayTitle: HTMLElement;
  private readonly _overlaySubtitle: HTMLElement;
  private readonly _restartBtn: HTMLButtonElement;

  constructor() {
    this._hpBar = mustGet<HTMLElement>('hp-bar');
    this._hpText = mustGet<HTMLElement>('hp-text');
    this._kills = mustGet<HTMLElement>('kills');
    this._overlay = mustGet<HTMLElement>('overlay');
    this._overlayTitle = mustGet<HTMLElement>('overlay-title');
    this._overlaySubtitle = mustGet<HTMLElement>('overlay-subtitle');
    this._restartBtn = mustGet<HTMLButtonElement>('restart-btn');
  }

  bindRestart(fn: () => void): void {
    this._restartBtn.addEventListener('click', fn);
  }

  setPlayerHp(current: number, max: number): void {
    const pct = Math.max(0, Math.min(1, current / max)) * 100;
    this._hpBar.style.width = `${pct}%`;
    this._hpText.textContent = `${Math.ceil(current)} / ${max}`;
  }

  setKills(killed: number, total: number): void {
    this._kills.textContent = `처치 ${killed} / ${total}`;
  }

  showOverlay(title: string, subtitle: string): void {
    this._overlayTitle.textContent = title;
    this._overlaySubtitle.textContent = subtitle;
    this._overlay.classList.add('visible');
  }

  hideOverlay(): void {
    this._overlay.classList.remove('visible');
  }
}

function mustGet<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`HUD 요소를 찾을 수 없습니다: #${id}`);
  return el as T;
}