/**
 * 월드보스 종류 레지스트리 — 순수 모듈(서버·클라이언트가 같이 쓴다).
 *
 * 다른 컨셉의 보스가 더해진다는 전제(10-11 사용자)로 이름·그림·이야기 문장을 **종류 코드**(world_bosses.boss_code, 0235)로 찾는다.
 * 출현 구역의 지역(region)은 지역색·구역 꾸밈에만 쓰고 보스 종류와는 무관하다 — 어느 땅에 나타나도 같은 종류면 같은 보스.
 *
 * 종류를 더하는 절차: ① 그림 5종(정지 256px·대기 띠 9프레임·불씨 띠·배경 400×240·배경 빛 — 전부 무손실 webp) ② 아래 표에 항목 추가(이름·경로·문장 풀·사라짐 표현)
 * ③ 어드민 소환 화면의 종류 선택지는 WORLD_BOSS_KIND_OPTIONS가 자동으로 늘린다 ④ 칭호는 공통 칭호 + 종류별 '첫 ○○ 토벌'(docs/WORLD-BOSS.md).
 * 이름·문장 모음은 💎📦 외 이모지·줄표를 쓰지 않는다(10-11 사용자). josa 표기(#{을} 등)는 호출부가 josa()로 풀어 쓴다.
 */

export type WorldBossKindCode = 'ember_phoenix' | 'shadow_queen' | 'hydra_karnas';

export type WorldBossKind = {
  code: WorldBossKindCode;
  name: string;
  /** 개인 보스(0253) — 원정대 대신 누구나 혼자 10타 도전(서버에 한 번에 하나), 최고 기록 순위(docs/WORLD-BOSS-SOLO.md). 소환 때 요구 장비(pool)를 뽑는다. */
  solo?: boolean;
  /** 길드 쟁탈 보스(0257) — 길드원이 하루 한 번 부위 하나에 10타, 부위별 길드 순위로 길드 세금(docs/WORLD-BOSS-GUILD.md). 서버에 한 번에 하나. */
  guild?: boolean;
  /** 머무는 시간 — 없으면 공통 WORLD_BOSS_STAY_MS(48시간). 길드 쟁탈 보스는 24시간. */
  stayMs?: number;
  /** 화면 색 묶음 — 배지·숫자·테두리·바탕(Tailwind 색 이름). 불사조 orange, 거미 여왕 violet, 카르나스 emerald(비취). */
  accent: 'orange' | 'violet' | 'emerald';
  /** 정지 그림(256px 정면). */
  sprite: string;
  /** 대기 애니 띠(9프레임, 0번 = 정지 그림)와 같은 박자의 빛 띠. */
  anim: string;
  /** 대기 띠와 같은 박자의 빛 띠 — 없으면 빛 맥동 층을 그리지 않는다. */
  ember: string | null;
  /** 무대 배경(400×240)과 배경에서 뽑은 빛. */
  bg: string;
  bgEmber: string | null;
  /** 이야기 문장 — 재생 일지·월드 로그·우편·푸시. */
  lines: {
    /** 대원의 공격(무기 이름이 기록된 전투). */
    attack: ((nick: string, weapon: string) => string)[];
    /** 무기 이름이 없는 옛 기록용. */
    bareAttack: ((nick: string) => string)[];
    /** 보스의 반격으로 대원이 쓰러지는 줄. */
    strike: ((boss: string, nick: string) => string)[];
    /** 보스가 사라지는 표현 — 이어지는 말·과거(해요체)·과거(합쇼체). '떠나다'는 쓰지 않는다(§1 용어). */
    leave: { linking: string; pastPolite: string; pastFormal: string };
  };
};

const EMBER_PHOENIX: WorldBossKind = {
  code: 'ember_phoenix',
  name: '잿불의 불사조',
  accent: 'orange',
  sprite: '/sprites/world-boss/boss.webp', // 무손실 webp(10-11: png 58KB → 19KB)
  anim: '/sprites/world-boss/boss__anim.webp',
  ember: '/sprites/world-boss/boss__ember.webp',
  bg: '/sprites/world-boss/bg.webp', // 무손실 webp(72KB → 26KB)
  bgEmber: '/sprites/world-boss/bg__ember.webp',
  lines: {
    attack: [
      (n, w) => `${n}, ${w}#{을} 휘두른다`,
      (n, w) => `${n}#{이} ${w}#{을} 번뜩이며 파고든다`,
      (n, w) => `${n}, 틈을 노려 ${w}#{을} 찔러 넣는다`,
      (n, w) => `${n}의 ${w}#{이} 깃털을 가르며 꽂힌다`,
      (n, w) => `${n}, 잿불을 뚫고 ${w}#{을} 내리꽂는다`,
      (n, w) => `${n}#{이} ${w}#{을} 크게 휘둘러 후려친다`,
      (n, w) => `${n}, ${w}#{을} 움켜쥐고 몸통을 노린다`,
      (n, w) => `${n}#{이} 날개 사이로 ${w}#{을} 꽂아 넣는다`,
    ],
    bareAttack: [(n) => `${n}#{이} 일격을 날린다`, (n) => `${n}#{이} 몸통을 노려 내리친다`, (n) => `${n}, 틈을 노려 파고든다`, (n) => `${n}#{이} 잿불을 뚫고 달려든다`],
    strike: [
      (_, n) => `날갯짓에 잿불이 ${n}#{을} 덮쳤다. 쓰러짐`, // 보스 이름을 매 줄 반복하지 않는다(10-11 재검사)
      (b, n) => `${b}#{이} 울부짖으며 불덩이를 토해 냈다. ${n} 쓰러짐`,
      (_, n) => `${n}#{이} 잿불 폭풍에 휩쓸려 쓰러졌다`,
      (b, n) => `${b}의 발톱이 ${n}#{을} 낚아챘다. 쓰러짐`,
      (_, n) => `잿더미가 솟구쳐 ${n}#{을} 삼켰다. 쓰러짐`,
      (_, n) => `꼬리 깃이 불꽃을 흩뿌려 ${n}#{이} 쓰러졌다`,
      (b, n) => `${n}, ${b}의 눈빛에 묶인 채 잿불에 휘감겨 쓰러졌다`,
      (_, n) => `불타는 깃털 소나기에 ${n}#{이} 버티지 못하고 쓰러졌다`,
    ],
    leave: { linking: '재로 흩어지며', pastPolite: '재로 흩어졌어요', pastFormal: '재로 흩어졌습니다' },
  },
};

/** 그림자 거미 여왕(11-13) — 개인 보스. 패턴 애니 띠(웅크리기·거미줄 타기·옭아매기·약점 노출)와 거미줄 그림은 SHADOW_QUEEN_FX. */
const SHADOW_QUEEN: WorldBossKind = {
  code: 'shadow_queen',
  name: '그림자 거미 여왕',
  solo: true,
  accent: 'violet',
  sprite: '/sprites/world-boss/shadow-queen/boss.webp',
  anim: '/sprites/world-boss/shadow-queen/idle.webp',
  ember: null,
  bg: '/sprites/world-boss/shadow-queen/bg.webp',
  bgEmber: null,
  lines: {
    // 원정대 재생용 문장 — 개인 보스는 원정대가 없어 쓰이지 않지만 표의 모양을 맞춘다.
    attack: [(n, w) => `${n}, ${w}#{을} 휘두른다`],
    bareAttack: [(n) => `${n}#{이} 일격을 날린다`],
    strike: [(_, n) => `거미줄이 ${n}#{을} 휘감았다. 쓰러짐`],
    leave: { linking: '그림자 속으로 사라지며', pastPolite: '그림자 속으로 사라졌어요', pastFormal: '그림자 속으로 사라졌습니다' },
  },
};
export const SHADOW_QUEEN_FX = {
  crouch: '/sprites/world-boss/shadow-queen/crouch.webp',
  climb: '/sprites/world-boss/shadow-queen/climb.webp',
  bind: '/sprites/world-boss/shadow-queen/bind.webp',
  expose: '/sprites/world-boss/shadow-queen/expose.webp',
  webshot: '/sprites/world-boss/shadow-queen/webshot.webp',
  webnet: '/sprites/world-boss/shadow-queen/webnet.webp',
} as const;


/** 오두룡 카르나스(12-01) — 길드 쟁탈 보스. 물에서 솟은 다섯 머리 히드라, 폭포 협곡. 대표 색 비취 + 앤티크 금. */
const HYDRA_KARNAS: WorldBossKind = {
  code: 'hydra_karnas',
  name: '오두룡 카르나스',
  guild: true,
  stayMs: 24 * 60 * 60 * 1000,
  accent: 'emerald',
  sprite: '/sprites/world-boss/hydra/boss.webp',
  anim: '/sprites/world-boss/hydra/idle.webp',
  ember: null,
  bg: '/sprites/world-boss/hydra/bg.webp',
  bgEmber: null,
  lines: {
    // 원정대 재생용 문장 — 길드 쟁탈 보스는 원정대가 없어 쓰이지 않지만 표의 모양을 맞춘다.
    attack: [(n, w) => `${n}, ${w}#{을} 휘두른다`],
    bareAttack: [(n) => `${n}#{이} 일격을 날린다`],
    strike: [(_, n) => `물결이 ${n}#{을} 덮쳤다. 쓰러짐`],
    leave: { linking: '협곡 물속으로 가라앉으며', pastPolite: '협곡 물속으로 가라앉았어요', pastFormal: '협곡 물속으로 가라앉았습니다' },
  },
};
/** 카르나스 머리별 선택 마스크(9프레임, 대기 애니와 같은 박자) — 고른 머리 테두리를 그림 윤곽 그대로 그린다(12-01 시안 v3). */
export const HYDRA_MASKS = {
  crown: '/sprites/world-boss/hydra/mask-crown.webp',
  ice: '/sprites/world-boss/hydra/mask-ice.webp',
  bolt: '/sprites/world-boss/hydra/mask-bolt.webp',
  stone: '/sprites/world-boss/hydra/mask-stone.webp',
  wave: '/sprites/world-boss/hydra/mask-wave.webp',
} as const;
/** 카르나스 고른 머리의 금빛 윤곽선(9프레임) — 그림이 투명한 배경과 맞닿는 곳만 1px(목처럼 몸과 이어진 곳엔 선이 없다, 12-01 사용자 '테두리를 정확히'). */
export const HYDRA_OUTLINES = {
  crown: '/sprites/world-boss/hydra/outline-crown.webp',
  ice: '/sprites/world-boss/hydra/outline-ice.webp',
  bolt: '/sprites/world-boss/hydra/outline-bolt.webp',
  stone: '/sprites/world-boss/hydra/outline-stone.webp',
  wave: '/sprites/world-boss/hydra/outline-wave.webp',
} as const;

export const WORLD_BOSS_KINDS: Record<WorldBossKindCode, WorldBossKind> = { ember_phoenix: EMBER_PHOENIX, shadow_queen: SHADOW_QUEEN, hydra_karnas: HYDRA_KARNAS };
export const DEFAULT_WORLD_BOSS_KIND: WorldBossKindCode = 'ember_phoenix';
/** 어드민 소환 선택지. */
export const WORLD_BOSS_KIND_OPTIONS: { code: WorldBossKindCode; name: string }[] = Object.values(WORLD_BOSS_KINDS).map((k) => ({ code: k.code, name: k.name }));

export function isWorldBossKindCode(v: unknown): v is WorldBossKindCode {
  return typeof v === 'string' && v in WORLD_BOSS_KINDS;
}

/** 종류 코드 → 정의. 모르는 코드(옛 데이터·오타)는 기본 종류로 — 화면이 비는 것보다 낫다. */
export function worldBossKind(code?: string | null): WorldBossKind {
  return isWorldBossKindCode(code) ? WORLD_BOSS_KINDS[code] : WORLD_BOSS_KINDS[DEFAULT_WORLD_BOSS_KIND];
}

export function worldBossName(code?: string | null): string {
  return worldBossKind(code).name;
}
export function worldBossSpriteUrl(code?: string | null): string {
  return worldBossKind(code).sprite;
}
export function worldBossBgUrl(code?: string | null): string {
  return worldBossKind(code).bg;
}
export function worldBossAnimUrl(code?: string | null): string {
  return worldBossKind(code).anim;
}
export function worldBossIsSolo(code?: string | null): boolean {
  return !!worldBossKind(code).solo;
}
export function worldBossIsGuild(code?: string | null): boolean {
  return !!worldBossKind(code).guild;
}
export function worldBossEmberUrl(code?: string | null): string | null {
  return worldBossKind(code).ember;
}
export function worldBossBgEmberUrl(code?: string | null): string | null {
  return worldBossKind(code).bgEmber;
}

/** 보스 그림 후광 색(세계지도 카드 등) — 보스마다 고유 색(12-04 사용자: 불사조 주황이 모든 보스에 붙던 것). */
const GLOW: Record<WorldBossKind['accent'], string> = { orange: 'rgba(249,115,22,0.9)', violet: 'rgba(167,139,250,0.95)', emerald: 'rgba(52,211,153,0.9)' };
export function worldBossGlow(code?: string | null): string {
  return GLOW[worldBossKind(code).accent];
}
