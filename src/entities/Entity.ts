import * as THREE from 'three';
import type { EntityStats } from '../types';
import { FloatingText } from '../fx/FloatingText';

/**
 * 플레이어/적이 공유하는 추상 엔티티 베이스.
 * 체력·피해 처리·피격 플래시·사망·dispose 공통화를 담당한다.
 */
export abstract class Entity {
  readonly group = new THREE.Group();
  protected body = new THREE.Group();
  readonly stats: EntityStats;
  hp: number;
  alive = true;

  /** 레이캐스트 대상 히트 메시 (적만 채움) */
  readonly hitMeshes: THREE.Mesh[] = [];

  private _flashTimer = 0;
  private _flashMats: THREE.MeshStandardMaterial[] = [];

  constructor(stats: EntityStats) {
    this.stats = stats;
    this.hp = stats.maxHp;
  }

  /**
   * 메시 조립 진입점. 서브클래스 인스턴스 필드 초기화 이후에
   * Game이 호출한다 (생성자에서 가상메서드 호출 회피).
   */
  finalizeBuild(): void {
    this.buildBody();
    this.group.add(this.body);
    this._collectFlashMaterials();
    this.rememberBaseEmissive();
  }

  /** 하위에서 프리미티브로 메시 조립. this.body에 추가한다. */
  protected abstract buildBody(): void;

  /** this.body의 MeshStandardMaterial 목록 수집 */
  private _collectFlashMaterials(): void {
    this.body.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material;
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.isMeshStandardMaterial) this._flashMats.push(std);
      }
    });
  }

  worldXZ(): { x: number; z: number } {
    return { x: this.group.position.x, z: this.group.position.z };
  }

  /** 피해 부여 → 플래시 → 플로팅숫자 → 사망 판정 */
  takeDamage(amount: number, fromWorldPos?: THREE.Vector3): void {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - amount);
    this._flashTimer = 0.15;
    for (const m of this._flashMats) {
      m.emissive.setHex(0xaa2222);
      m.emissiveIntensity = 0.8;
    }
    const pos = fromWorldPos
      ? this.group.position.clone().add(new THREE.Vector3(0, 0.4, 0))
      : this.group.position.clone();
    FloatingText.spawn(pos, `-${Math.round(amount)}`, '#ffd24a');
    if (this.hp <= 0) this.die();
  }

  protected abstract die(): void;

  /** 매 프레임 갱신. 서브클래스에서 override. */
  update(_dt: number, _elapsed: number): void {
    // no-op 기본
  }

  /** 피격 플래시 감쇠 등 공통 시각 갱신 */
  protected updateFlash(dt: number): void {
    if (this._flashTimer > 0) {
      this._flashTimer -= dt;
      if (this._flashTimer <= 0) {
        for (const m of this._flashMats) {
          m.emissive.setHex(m.userData['baseEmissive'] ?? 0x000000);
          m.emissiveIntensity = m.userData['baseEmissiveIntensity'] ?? 1;
        }
      }
    }
  }

  /** 재질별 원래 emissive 기억 (buildBody 이후 호출용 helper) */
  protected rememberBaseEmissive(): void {
    for (const m of this._flashMats) {
      m.userData['baseEmissive'] = m.emissive.getHex();
      m.userData['baseEmissiveIntensity'] = m.emissiveIntensity;
    }
  }

  dispose(): void {
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) m.dispose();
    });
    this.group.clear();
    this.hitMeshes.length = 0;
    this._flashMats.length = 0;
  }
}