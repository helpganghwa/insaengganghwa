import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { TITLE_BY_CODE } from '@/lib/game/titles/defs';
import { TITLE_SECRET_BY_CODE } from '@/lib/game/titles/defs.server';
import { RULES, SKIPPABLE_QUERIES } from '@/lib/game/titles/judge';

/**
 * 소규모 업데이트 29 칭호 14종(2027-01-02) — 선택 폼(form/t29-pick)·이펙트 시안(form/t29-fx ~ fx12)으로 확정한 이름·조건·연출.
 * 별빛 군주(별을 두른 망토 +300)는 이번 회차에서 빠지고 그 연출을 성좌의 주인이 쓴다. 끝없는 도전자는 삭제.
 */
const GEAR: [code: string, label: string, item: string, fx: string, pt: string | null][] = [
  ['peak300_kingdom_coronation_gauntlets', '지켜낸 맹세', 'kingdom_coronation_gauntlets', 'p3oath', null],
  ['peak300_angel_radiant_gown', '새벽을 입은 자', 'angel_radiant_gown', 'p3dawn', null],
  ['peak300_marsh_frog_blowgun', '늪의 명사수', 'marsh_frog_blowgun', 'p3dart', null],
  ['peak300_pumpkin_witch_staff', '식지 않는 등불', 'pumpkin_witch_staff', 'p3lamp', null],
  ['peak300_angel_duskwing_sword', '노을을 벤 검', 'angel_duskwing_sword', 'p3dusk', 'p3feather'],
  ['peak300_astrologer_starmap_coat', '성좌의 주인', 'astrologer_starmap_coat', 'p3regal', 'p3jewel'],
  ['peak300_volcano_dragonhorn_circlet', '화룡 강림', 'volcano_dragonhorn_circlet', 'p3horn', null],
  ['peak300_necromancer_skull_staff', '혼을 부르는 자', 'necromancer_skull_staff', 'p3soul', null],
  ['peak300_orc_grumble_tankard', '마지막 한 잔', 'orc_grumble_tankard', 'p3ale', null],
];

const m = (x: Record<string, number>) => x;

describe('장비 +300 칭호 9종', () => {
  it('정의·조건(req)·연출이 확정안과 같다', () => {
    for (const [code, label, item, fx, pt] of GEAR) {
      const def = TITLE_BY_CODE.get(code);
      expect(def, code).toBeDefined();
      expect(def).toMatchObject({ label, cat: '아이템 발동', kind: 'permanent', hidden: false });
      expect(Array.from(label).length).toBeLessThanOrEqual(8);
      expect(def!.style.fx).toBe(fx);
      expect(def!.style.pt ?? null).toBe(pt);
      const s = TITLE_SECRET_BY_CODE.get(code)!;
      expect(s.diff).toBe('어려움');
      expect(s.req).toEqual({ items: [item], min: 300 });
    }
  });

  it('별빛 군주는 이번 회차에 넣지 않는다', () => {
    expect(TITLE_BY_CODE.get('peak300_kingdom_regalia_cloak')).toBeUndefined();
  });
});

describe('일반 칭호 5종', () => {
  it('천리 원정대 — 파견 보상 1,000회', () => {
    expect(TITLE_BY_CODE.get('exp_1000')).toMatchObject({ label: '천리 원정대', kind: 'permanent', style: { fx: 'g9road' } });
    expect(RULES.exp_1000!(m({ exp_claims: 999 }))).toBe(false);
    expect(RULES.exp_1000!(m({ exp_claims: 1000 }))).toBe(true);
    expect(SKIPPABLE_QUERIES.exped?.feeds).toContain('exp_1000');
  });

  it('신출귀몰 — 파견 대성공 100회', () => {
    expect(TITLE_BY_CODE.get('exp_crit_100')).toMatchObject({ label: '신출귀몰', kind: 'permanent', style: { fx: 'g9blink' } });
    expect(RULES.exp_crit_100!(m({ exp_crit: 99 }))).toBe(false);
    expect(RULES.exp_crit_100!(m({ exp_crit: 100 }))).toBe(true);
    expect(SKIPPABLE_QUERIES.exped?.feeds).toContain('exp_crit_100');
  });

  it('주사위 장인 — 탑 요구 장비 다시 뽑기 누적 30회(중간)', () => {
    expect(TITLE_BY_CODE.get('tower_reroll30')).toMatchObject({ label: '주사위 장인', kind: 'permanent', style: { fx: 'g9dice' } });
    expect(TITLE_SECRET_BY_CODE.get('tower_reroll30')?.diff).toBe('중간');
    expect(RULES.tower_reroll30!(m({ tw_rerolls: 29 }))).toBe(false);
    expect(RULES.tower_reroll30!(m({ tw_rerolls: 30 }))).toBe(true);
    expect(SKIPPABLE_QUERIES.tower).toMatchObject({ feeds: expect.arrayContaining(['tower_reroll30']), cols: expect.arrayContaining(['tw_rerolls']) });
  });

  it('여왕 시해자 — 그림자 거미 여왕 최종 1위 3회', () => {
    expect(TITLE_BY_CODE.get('wbq_rank1_3')).toMatchObject({ label: '여왕 시해자', kind: 'permanent', style: { fx: 'g9blood', pt: 'g9drop' } });
    expect(RULES.wbq_rank1_3!(m({ wbq_rank1: 2 }))).toBe(false);
    expect(RULES.wbq_rank1_3!(m({ wbq_rank1: 3 }))).toBe(true);
    expect(SKIPPABLE_QUERIES.wbq?.feeds).toContain('wbq_rank1_3');
  });

  it('분신술사 — 세 보스 출전 아바타가 모두 다를 때, 영구(바꿔도 남는다)', () => {
    expect(TITLE_BY_CODE.get('sortie_three')).toMatchObject({ label: '분신술사', kind: 'permanent', style: { fx: 'g9clone' } });
    expect(RULES.sortie_three!(m({ sortie_kinds: 2 }))).toBe(false);
    expect(RULES.sortie_three!(m({ sortie_kinds: 3 }))).toBe(true);
    expect(SKIPPABLE_QUERIES.sortie).toEqual({ feeds: ['sortie_three'], cols: ['sortie_kinds'] });
  });
});

describe('연출 CSS', () => {
  const css = readFileSync(join(process.cwd(), 'components/title-fx.css'), 'utf8');
  const section = css.slice(css.indexOf('소규모 업데이트 29 칭호 14종'));

  it('14종 fx·pt가 모두 있다', () => {
    for (const c of ['p3oath', 'p3dawn', 'p3dart', 'p3lamp', 'p3dusk', 'p3regal', 'p3horn', 'p3soul', 'p3ale', 'g9dice', 'g9road', 'g9blink', 'g9blood', 'g9clone']) {
      expect(section, c).toContain(`.fx-${c}`);
    }
    for (const p of ['p3feather', 'p3jewel', 'g9drop']) expect(section, p).toContain(`.pt-${p}`);
  });

  it('키프레임은 u29 접두라 다른 칭호와 겹치지 않는다', () => {
    const names = [...section.matchAll(/@keyframes (\S+)\{/g)].map((x) => x[1]!);
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) expect(n.startsWith('u29'), n).toBe(true);
    const before = css.slice(0, css.indexOf('소규모 업데이트 29 칭호 14종'));
    for (const n of names) expect(before.includes(`@keyframes ${n}{`), n).toBe(false);
  });
});
