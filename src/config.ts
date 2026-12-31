import type { EntityStats } from './types';

export const CONFIG = {
  ARENA_SIZE: 60,

  PLAYER: {
    maxHp: 100,
    damage: 12,
    moveSpeed: 8,
    attackRange: 2.2,
    attackCooldown: 0.6,
  } satisfies EntityStats,

  ENEMY: {
    maxHp: 40,
    damage: 6,
    moveSpeed: 3.5,
    attackRange: 1.8,
    attackCooldown: 1.2,
  } satisfies EntityStats,
  ENEMY_AGGRO_RANGE: 10,
  ENEMY_COUNT: 8,

  COLORS: {
    background: 0x0a0a12,
    fog: 0x12121e,
    ground: '#3f4536',
    groundLine: '#2e3327',
    wall: '#5a5348',
    rock: '#6b675f',
    playerBody: '#3d6ecf',
    playerTrim: '#c9a227',
    playerSkin: '#d9b48f',
    enemyBody: '#5c7a3f',
    enemySkin: '#8fae6a',
    torch: '#ff9a3c',
  },

  CAMERA_OFFSET: { x: 0, y: 16, z: 13 },
  CAMERA_FOV: 45,
  CAMERA_LERP: 8,

  DT_CLAMP: 0.1,
  PIXEL_RATIO_CAP: 2,
} as const;