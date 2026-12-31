/** 엔티티 공용 통계 */
export interface EntityStats {
  maxHp: number;
  damage: number;
  moveSpeed: number;      // units/sec
  attackRange: number;    // 공격 발동 거리
  attackCooldown: number; // sec
}

/** 원형 충돌체 (x, z 중심, 반경 r) */
export interface ObstacleCollider { x: number; z: number; r: number; }

export type GameState = 'running' | 'victory' | 'defeat';
export type EnemyAIState = 'idle' | 'chase' | 'attack' | 'dead';
export type PlayerActionState = 'idle' | 'moving' | 'attacking';

/** InputManager 클릭 판정 결과 */
export type PickResult =
  | { kind: 'enemy'; enemy: IEnemyHandle }
  | { kind: 'ground'; point: { x: number; z: number } };

/**
 * 적 최소 인터페이스 — InputManager가 Enemy 구현체에 직접 의존하지 않도록 하는 계약.
 * 레이캐스트 히트 메시의 userData['owner']로 전달된다.
 */
export interface IEnemyHandle {
  readonly alive: boolean;
}