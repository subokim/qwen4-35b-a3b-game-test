import * as THREE from 'three';
import type { IEnemyHandle, PickResult } from '../types';

/**
 * 포인터 클릭을 레이캐스트로 판정해 PickResult로 변환한다.
 * - 적 히트 메시와의 교차 우선 → 미스 시 Y=0 지면 평면 수학 교차
 */
export class InputManager {
  private readonly _dom: HTMLElement;
  private readonly _camera: THREE.Camera;
  private readonly _onPick: (r: PickResult) => void;
  private readonly _raycaster = new THREE.Raycaster();
  private readonly _ndc = new THREE.Vector2();
  private readonly _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly _hitPoint = new THREE.Vector3();
  /** 적 히트 메시 목록 (Game이 주입/갱신) */
  enemyHitMeshes: THREE.Object3D[] = [];
  private _enabled = true;

  constructor(dom: HTMLElement, camera: THREE.Camera, onPick: (r: PickResult) => void) {
    this._dom = dom;
    this._camera = camera;
    this._onPick = onPick;
    dom.addEventListener('pointerdown', this._handlePointerDown);
    dom.addEventListener('contextmenu', this._preventDefault);
  }

  setEnabled(v: boolean): void {
    this._enabled = v;
  }

  private readonly _preventDefault = (e: Event): void => {
    e.preventDefault();
  };

  private readonly _handlePointerDown = (e: PointerEvent): void => {
    if (!this._enabled || e.button !== 0) return; // 좌클릭만

    const rect = this._dom.getBoundingClientRect();
    this._ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this._ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(this._ndc, this._camera);

    // 1) 적 히트 메시 우선 판정 (가장 가까운 hit)
    const hits = this._raycaster.intersectObjects(this.enemyHitMeshes, false);
    if (hits.length > 0) {
      const owner = hits[0].object.userData['owner'] as IEnemyHandle | undefined;
      if (owner && owner.alive) {
        this._onPick({ kind: 'enemy', enemy: owner });
        return;
      }
    }

    // 2) 지면 평면(Y=0) 수학 교차
    const hit = this._raycaster.ray.intersectPlane(this._groundPlane, this._hitPoint);
    if (hit) {
      this._onPick({ kind: 'ground', point: { x: hit.x, z: hit.z } });
    }
  };

  dispose(): void {
    this._dom.removeEventListener('pointerdown', this._handlePointerDown);
    this._dom.removeEventListener('contextmenu', this._preventDefault);
  }
}