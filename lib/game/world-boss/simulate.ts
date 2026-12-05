/**
 * 월드보스 결정론 시뮬 — docs/WORLD-BOSS.md §3. 순수 함수(출발 트랜잭션에서 호출, Vitest 검증).
 *
 * 라운드제: 살아 있는 원정대원이 **모두 한 번씩 먼저** 공격 → 보스가 원정대원 한 명을 무작위로 **한 방에** 쓰러뜨린다
 * (1라운드부터). 모두 쓰러지면 끝. 1인 평균 공격 횟수 = (인원+1)÷2. 보스 체력은 끝이 없어 '처치'는 없다.
 *
 * 한 번의 공격 피해 = Σ(장착 장비 전투력 × (1 + 아바타 + 약점)) × U(CONQUEST_DMG_MIN, MAX).
 *  - 아바타 +50%: 대표 아바타를 만들 때 입은 장비와 같은 장비(12-05). 그 전에 소환된 보스(ctx.avatarLegacy)는 커스텀 아바타가 있으면 약점 장비로 갈아입은 부위도 유지.
 *  - 약점 +100%: 보스의 약점 장비(보스 하나에 한 묶음 — 10-11 사용자, 페이즈별 교체 폐지).
 *  - 약점을 2개 이상 맞힌 공격은 공격 보상 꽝이 줄어든다(행운, worldBossRollDrop lucky).
 *  - 처음 맞힌 약점은 공개 목록(reveals)에 담는다 — 호출부가 보스 단위로 처음인 것만 저장한다.
 *
 * 기록(finale)은 점령전과 같은 4칸 튜플 — 보스는 로컬 인덱스 -1:
 *  - 공격: [공격자, -1, 피해, 누적 피해] · 쓰러짐: [-1, 대상, 0, 라운드]
 * drops[k]·weak[k]는 events[k]와 짝(쓰러짐은 [0,0]·0). weak[k] = 그 공격에서 약점을 맞힌 부위 비트(무기 1·방어구 2·장신구 4).
 * 보상 난수는 피해와 따로 노는 줄기(seed + ':drop').
 */
import {
  CONQUEST_DMG_MAX, CONQUEST_DMG_MIN, WORLD_BOSS_AVATAR_BONUS, WORLD_BOSS_LUCKY_MIN_WEAK, type WorldBossTraitCode,
  worldBossMissDelta, worldBossPartyTraitMult, worldBossRewardMult, worldBossRollDrop, worldBossUnitTraitMult, worldBossWeakBonus,
} from '@/lib/game/guild/balance';
import type { WorldBossWeakSet } from '@/lib/db/schema/world-boss';
import { makeRng } from '@/lib/game/melee/rng';

import { SLOT_BIT, type WeakSlot, avatarBonusOn } from './weak';

export const WORLD_BOSS_LOCAL = -1;

export type WorldBossItem = { slot: WeakSlot; code: string; cp: number; /** 대표 아바타를 만들 때 입은 장비와 같은가. */ av: boolean; /** 장비 이름(10-11, 재생 일지 문장용). 옛 기록엔 없다. */ name?: string };

export type WorldBossUnit = {
  userId: string;
  nickname: string;
  /** 장착 장비(출발 시점 스냅샷). 비어 있으면 피해 0 — 공격 보상은 그대로 뽑는다. */
  items: WorldBossItem[];
  /** 커스텀 대표 아바타가 있는가(기본 아바타면 false) — 약점 장비 부위의 아바타 보너스 유지 조건. */
  hasAvatar: boolean;
  guildId: string | null;
  guildName: string | null;
};

export type WorldBossRosterEntry = {
  userId: string;
  nickname: string;
  /** 장착 장비 전투력 합(보너스 전) — 표시용. */
  cp: number;
  guildId: string | null;
  guildName: string | null;
  items?: WorldBossItem[];
  hasAvatar?: boolean;
};

export type WorldBossFinale = {
  roster: WorldBossRosterEntry[];
  events: Array<[number, number, number, number]>;
  drops?: Array<[number, number]>;
  /** events와 같은 길이 — 공격에서 약점을 맞힌 부위 비트. 옛 기록엔 없다. */
  weak?: number[];
  rounds: number;
  totalDamage: number;
  /** 출발 시점의 보스 누적 피해 — 재생 화면의 페이즈 게이지가 start + 진행 피해로 지금 페이즈를 센다. 옛 기록엔 없다. */
  start?: number;
};

export type WorldBossReveal = { slot: WeakSlot; code: string; unit: number };

/** 시뮬 결과의 대원 한 줄 — 화면용 view-types의 WorldBossMemberResult와 이름이 겹쳐 분리(10-11 재검사). */
export type WorldBossSimMember = { userId: string; attacks: number; damage: number; fellRound: number | null; diamond: number; boxes: number; weakHits: number };

export type WorldBossSimResult = {
  totalDamage: number;
  rounds: number;
  members: WorldBossSimMember[];
  reveals: WorldBossReveal[];
  finale: WorldBossFinale;
};

export type WorldBossSimContext = {
  /** 출발 전 보스 누적 피해 — 기록(finale.start)에 남겨 재생 게이지가 페이즈를 센다. */
  startDamage: number;
  /** 약점 묶음(저장 형식은 배열 — 첫 원소만 쓴다, 빈 배열이면 약점 없음). */
  weak: readonly WorldBossWeakSet[];
  /** 보스 특성(0~2개, docs/WORLD-BOSS.md §3.5) — 구성 배율·무소속 배율·약점 보너스·꽝 확률. 없으면 기본 규칙. */
  traits?: readonly WorldBossTraitCode[];
  /** 옛 아바타 규칙으로 소환된 보스(world_bosses.avatar_strict = false) — 약점 장비로 갈아입은 부위도 아바타 보너스 유지. 새 보스는 같은 장비일 때만(12-05). */
  avatarLegacy?: boolean;
};

function baseCp(items: readonly WorldBossItem[]): number {
  return items.reduce((s, it) => s + it.cp, 0);
}

export function simulateWorldBoss(units: readonly WorldBossUnit[], seed: string, ctx: WorldBossSimContext = { startDamage: 0, weak: [] }): WorldBossSimResult {
  const n = units.length;
  const roster: WorldBossRosterEntry[] = units.map((u) => ({
    userId: u.userId, nickname: u.nickname, cp: Math.round(baseCp(u.items)), guildId: u.guildId, guildName: u.guildName, items: u.items, hasAvatar: u.hasAvatar,
  }));
  if (n === 0) return { totalDamage: 0, rounds: 0, members: [], reveals: [], finale: { roster, events: [], drops: [], weak: [], rounds: 0, totalDamage: 0, start: ctx.startDamage } };

  const w0 = ctx.weak[0];
  const ws = w0 ? { weapon: new Set(w0.weapon), armor: new Set(w0.armor), accessory: new Set(w0.accessory) } : null;
  // 특성 — 원정대 전체 배율은 출발 순간의 구성으로 한 번, 무소속 배율은 대원마다, 약점 보너스·꽝 확률은 보스 값.
  const traits = ctx.traits ?? [];
  const weakBonus = worldBossWeakBonus(traits);
  const missDelta = worldBossMissDelta(traits);
  const partyMult = worldBossPartyTraitMult(traits, units.map((u) => ({ guild: u.guildId })));
  const rewardMult = worldBossRewardMult(traits, units.map((u) => ({ guild: u.guildId }))); // 소수 정예 ×2(10-11 사용자)
  const unitMult = units.map((u) => worldBossUnitTraitMult(traits, u.guildId));
  const rng = makeRng(seed);
  const dropRng = makeRng(`${seed}:drop`);
  const dia = new Float64Array(n);
  const box = new Float64Array(n);
  const hits = new Int32Array(n);
  const drops: NonNullable<WorldBossFinale['drops']> = [];
  const weakBits: number[] = [];
  const attacks = new Int32Array(n);
  const damage = new Float64Array(n);
  const fell = new Int32Array(n).fill(0);
  const events: WorldBossFinale['events'] = [];
  const reveals: WorldBossReveal[] = [];
  const seen = new Set<string>();
  let alive: number[] = [];
  for (let i = 0; i < n; i++) alive.push(i);
  let total = 0;
  let round = 0;

  while (alive.length > 0) {
    round++;
    for (const i of alive) {
      const u = units[i]!;
      let eff = 0;
      let bits = 0;
      let nWeak = 0;
      for (const it of u.items) {
        const weak = !!ws && ws[it.slot].has(it.code);
        if (weak) {
          nWeak++;
          bits |= SLOT_BIT[it.slot];
          if (!seen.has(it.code)) {
            seen.add(it.code);
            reveals.push({ slot: it.slot, code: it.code, unit: i });
          }
        }
        const av = avatarBonusOn(it.av, u.hasAvatar, weak, !!ctx.avatarLegacy);
        eff += it.cp * (1 + (av ? WORLD_BOSS_AVATAR_BONUS : 0) + (weak ? weakBonus : 0));
      }
      // 난수는 피해가 0이어도 하나 소비한다 — 장착 여부로 뒤 공격들의 흐름이 바뀌지 않게.
      const u01 = rng();
      const dmg = eff > 0 ? Math.max(1, Math.round(eff * partyMult * unitMult[i]! * (CONQUEST_DMG_MIN + u01 * (CONQUEST_DMG_MAX - CONQUEST_DMG_MIN)))) : 0;
      attacks[i]!++;
      damage[i]! += dmg;
      hits[i]! += nWeak;
      total += dmg;
      events.push([i, WORLD_BOSS_LOCAL, dmg, total]);
      weakBits.push(bits);
      const r0 = worldBossRollDrop(dropRng(), nWeak >= WORLD_BOSS_LUCKY_MIN_WEAK, missDelta);
      const dr = { diamond: r0.diamond * rewardMult, boxes: r0.boxes * rewardMult };
      dia[i]! += dr.diamond;
      box[i]! += dr.boxes;
      drops.push([dr.diamond, dr.boxes]);
    }
    const k = Math.floor(rng() * alive.length);
    const victim = alive[k]!;
    fell[victim] = round;
    events.push([WORLD_BOSS_LOCAL, victim, 0, round]);
    drops.push([0, 0]);
    weakBits.push(0);
    alive = alive.filter((i) => i !== victim);
  }

  const members: WorldBossSimMember[] = units.map((u, i) => ({
    userId: u.userId,
    attacks: attacks[i]!,
    damage: Math.round(damage[i]!),
    fellRound: fell[i]! > 0 ? fell[i]! : null,
    diamond: dia[i]!,
    boxes: box[i]!,
    weakHits: hits[i]!,
  }));
  return { totalDamage: Math.round(total), rounds: round, members, reveals, finale: { roster, events, drops, weak: weakBits, rounds: round, totalDamage: Math.round(total), start: ctx.startDamage } };
}
