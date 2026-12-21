import { describe, expect, it } from 'vitest';

import { TITLE_BY_CODE, TITLE_DEFS } from '@/lib/game/titles/defs';
import { TITLE_SECRET_BY_CODE } from '@/lib/game/titles/defs.server';

/** 크리스마스 장비 칭호 10종(2026-12-21) — 사용자가 선택 폼·이펙트 예시 페이지로 확정한 이름·조건·연출. */
const EXPECT: [code: string, label: string, items: string[], min: number, diff: string, fx: string | null][] = [
  ['set_xm_santa', '선물 배달부', ['christmas_s1_weapon', 'christmas_s1_armor', 'christmas_s1_acc'], 30, '중간', 'redsweep'],
  ['set_xm_nut', '호두까기 인형', ['christmas_s2_weapon', 'christmas_s2_armor', 'christmas_s2_acc'], 30, '중간', 'royalflow'],
  ['set_xm_guard', '칼 든 산타', ['christmas_s2_weapon', 'christmas_s1_armor', 'christmas_s1_acc'], 50, '중간', 'blazecrimson'],
  ['set_xm_snowpost', '설산 배달부', ['christmas_s1_weapon', 'temple_breathwoven_vestment', 'temple_fur_stole'], 50, '중간', 'iceflow'],
  ['set_xm_snowlady', '겨울 공주', ['temple_frost_odachi', 'christmas_s1_armor', 'temple_snowflake_crown'], 50, '중간', 'frostedge'],
  ['set_xm_honor', '성탄 의장대', ['kingdom_banner_spear', 'christmas_s2_armor', 'commander_feather_epaulets'], 50, '중간', 'xgparade'],
  ['set_xm_ball', '무도회 기사', ['kingdom_masque_saber', 'kingdom_masque_gown', 'christmas_s2_acc'], 50, '중간', 'silk'],
  ['solo_xm_hat', '산타 견습생', ['christmas_s1_acc'], 70, '중간', null],
  ['peak300_xm_sack', '신속배달', ['christmas_s1_weapon'], 300, '어려움', 'xggust'],
  ['peak300_xm_hat', '산타 할아버지', ['christmas_s1_acc'], 300, '어려움', 'xgsnow'],
];

describe('크리스마스 장비 칭호 10종(2026-12-21)', () => {
  it('정의·조건(req)·연출이 확정안과 같다', () => {
    for (const [code, label, items, min, diff, fx] of EXPECT) {
      const def = TITLE_BY_CODE.get(code);
      expect(def, code).toBeDefined();
      expect(def!.label).toBe(label);
      expect(Array.from(label).length).toBeLessThanOrEqual(8);
      expect(def!.cat).toBe('아이템 발동');
      expect(def!.kind).toBe('permanent');
      expect(def!.hidden).toBe(false);
      expect(def!.style.fx ?? null).toBe(fx);
      const s = TITLE_SECRET_BY_CODE.get(code)!;
      expect(s.diff).toBe(diff);
      expect(s.req).toEqual({ items, min });
    }
  });

  it('산타 견습생은 빛 없이 산타=빨강·견습생=초록 두 색', () => {
    const st = TITLE_BY_CODE.get('solo_xm_hat')!.style;
    expect(st.prefix).toEqual({ text: '산타', color: '#ff3b4b' });
    expect(st.color).toBe('#3fcf63');
  });

  it('새 이름 10개는 다른 칭호와 겹치지 않는다', () => {
    const count = new Map<string, number>();
    for (const d of TITLE_DEFS) count.set(d.label, (count.get(d.label) ?? 0) + 1);
    for (const [, label] of EXPECT) expect(count.get(label), label).toBe(1);
  });
});
