import * as THREE from 'three';

interface ActiveFx {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  texture: THREE.Texture;
  elapsed: number;
  duration: number;
  riseHeight: number;
}

const POOL_SIZE = 24;

/**
 * 플로팅데미지 숫자 스프라이트 풀.
 * spawn으로 액티브화 → update로 상승+fade → 완료 시 풀 반환(재사용).
 */
export class FloatingText {
  private static readonly _scene: { current: THREE.Scene | null } = { current: null };
  private static readonly _pool: THREE.Sprite[] = [];
  private static readonly _active: ActiveFx[] = [];

  /** 게임 시작/리스타트 시 호출. scene과 풀을 초기화한다. */
  static init(scene: THREE.Scene): void {
    FloatingText._scene.current = scene;
    for (let i = 0; i < POOL_SIZE; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 96;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      sprite.scale.set(1.6, 0.6, 1);
      sprite.renderOrder = 999;
      scene.add(sprite);
      FloatingText._pool.push(sprite);
    }
  }

  static spawn(worldPos: THREE.Vector3, text: string, color: string): void {
    const sprite = FloatingText._pool.pop();
    if (!sprite) return; // 풀 고갈 시 폐기 (치명적이지 않음)

    const canvas = sprite.material.map!.image as HTMLCanvasElement;
    drawText(canvas, text, color);
    sprite.material.map!.needsUpdate = true;
    sprite.material.opacity = 1;
    sprite.position.copy(worldPos);
    sprite.position.y += 2.2 + Math.random() * 0.3;
    sprite.position.x += (Math.random() - 0.5) * 0.5;
    sprite.visible = true;

    FloatingText._active.push({
      sprite,
      canvas,
      texture: sprite.material.map!,
      elapsed: 0,
      duration: 0.8,
      riseHeight: 1.1 + Math.random() * 0.3,
    });
  }

  static update(dt: number): void {
    for (let i = FloatingText._active.length - 1; i >= 0; i--) {
      const fx = FloatingText._active[i];
      fx.elapsed += dt;
      const t = Math.min(fx.elapsed / fx.duration, 1);
      fx.sprite.position.y += (fx.riseHeight / fx.duration) * dt;
      fx.sprite.material.opacity = 1 - t * t; // ease-out fade
      if (t >= 1) {
        fx.sprite.visible = false;
        // 텍스처는 재사용 (캔버드를 다시 그려 needsUpdate만)
        FloatingText._pool.push(fx.sprite);
        FloatingText._active.splice(i, 1);
      }
    }
  }

  /** 종료/리스타트 시 정리 */
  static dispose(): void {
    const scene = FloatingText._scene.current;
    for (const fx of FloatingText._active) {
      fx.texture.dispose();
      if (scene) scene.remove(fx.sprite);
      fx.sprite.material.dispose();
    }
    for (const s of FloatingText._pool) {
      (s.material.map as THREE.Texture).dispose();
      s.material.dispose();
      if (scene) scene.remove(s);
    }
    FloatingText._active.length = 0;
    FloatingText._pool.length = 0;
    FloatingText._scene.current = null;
  }
}

function drawText(canvas: HTMLCanvasElement, text: string, color: string): void {
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.font = 'bold 52px "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 8;
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.strokeText(text, canvas.width / 2, canvas.height / 2);
  g.fillStyle = color;
  g.fillText(text, canvas.width / 2, canvas.height / 2);
}