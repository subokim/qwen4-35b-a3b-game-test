import * as THREE from 'three';
import { CONFIG } from '../config';

/**
 * 고정 아이소메트릭 카메라. 각도는 항상 유지하고 대상 위치만 지수 스무딩으로 추적한다.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private readonly _target = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(
      CONFIG.CAMERA_FOV,
      aspect,
      0.1,
      200,
    );
    const o = CONFIG.CAMERA_OFFSET;
    // 시작은 즉시 목표에 붙이고 이후 프레임부터 스무딩
    this.camera.position.set(o.x, o.y, o.z);
    this.camera.lookAt(this._target);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** 대상 위치(플레이어)를 따라가며 아래를 내려다보는 시점 유지 */
  follow(targetPos: THREE.Vector3, dt: number): void {
    // smooth-damp to target
    const t = 1 - Math.exp(-CONFIG.CAMERA_LERP * dt);
    this._target.lerp(targetPos, t);

    const o = CONFIG.CAMERA_OFFSET;
    this.camera.position.set(
      this._target.x + o.x,
      this._target.y + o.y,
      this._target.z + o.z,
    );
    // 살짝 앞으로 내려다보는 프레이밍
    this.camera.lookAt(this._target.x, this._target.y + 1.2, this._target.z);
  }

  dispose(): void {
    // 별도 GPU 리소스를 소유하지 않으므로 no-op (호환용)
  }
}