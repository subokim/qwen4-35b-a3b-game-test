import * as THREE from 'three';
import { CONFIG } from '../config';
import type { ObstacleCollider } from '../types';

/** 엔티티가 점유하는 반경 (발밑 원) */
export const ENTITY_RADIUS = 0.45;

/**
 * dir 방향으로 dist만큼 이동하되, 장애물 원 충돌원 밀려남과
 * 아레나 경계 clamp을 적용한다. group.position을 직접 변형한다.
 * @returns 실제 이동 거리
 */
export function moveWithCollisions(
  group: THREE.Object3D,
  dirX: number,
  dirZ: number,
  dist: number,
  colliders: readonly ObstacleCollider[],
): number {
  const len = Math.hypot(dirX, dirZ);
  if (len < 1e-6 || dist <= 0) return 0;
  const nx = dirX / len;
  const nz = dirZ / len;

  const half = CONFIG.ARENA_SIZE / 2 - 0.9;
  let x = group.position.x + nx * dist;
  let z = group.position.z + nz * dist;

  // 장애물 원 밀려남 (관통 방지: 침투 벡터만큼 밖으로push)
  for (const c of colliders) {
    const dx = x - c.x;
    const dz = z - c.z;
    const rr = c.r + ENTITY_RADIUS;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr) {
      if (d2 < 1e-8) {
        // 정확히 중심이면 수직 방향 임의 push
        x = c.x + rr;
        z = c.z;
      } else {
        const d = Math.sqrt(d2);
        x = c.x + (dx / d) * rr;
        z = c.z + (dz / d) * rr;
      }
    }
  }

  const cx = THREE.MathUtils.clamp(x, -half, half);
  const cz = THREE.MathUtils.clamp(z, -half, half);
  const moved = Math.hypot(cx - group.position.x, cz - group.position.z);
  group.position.x = cx;
  group.position.z = cz;
  return moved;
}

/** 각도 보간 (최단 회전 방향) */
export function angleLerp(current: number, target: number, t: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

/** XZ 평면 거리 */
export function distXZ(a: THREE.Object3D, b: THREE.Object3D): number {
  return Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
}