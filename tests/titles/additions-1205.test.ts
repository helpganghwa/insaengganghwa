import { describe, expect, it } from 'vitest';

import { TITLE_BY_CODE, TITLE_DEFS } from '@/lib/game/titles/defs';
import { TITLE_SECRET_BY_CODE } from '@/lib/game/titles/defs.server';
import { equipmentTitleCodes } from '@/lib/game/titles/equipment-titles';

// 업데이트 23 장비 +300 칭호 15종(2026-12-05) — 실서버에서 누군가 +300을 넘겼지만 +300 칭호가 없던 장비(예수·IIIIIIII 문의).
const ITEMS: [item: string, label: string][] = [
  ['halloween_smith_scarf', '대장간의 멋쟁이'],
  ['kingdom_falcon_cane_sword', '지팡이 속 칼날'],
  ['halloween_vamp_parasol', '달밤의 산책자'],
  ['halloween_vamp_tophat', '비스듬한 백작'],
  ['chuseok_jade_hanbok', '만개한 금박꽃'],
  ['commander_feather_epaulets', '하늘 군단 원수'],
  ['swamp_antler_bow', '열두 갈래 뿔'],
  ['chuseok_bok_pouch', '보이지 않는 복'],
  ['marsh_bogwarden_chest', '늪을 건넌 자'],
  ['halloween_smith_apron', '불 앞의 세월'],
  ['oni_slayer_odachi', '웃는 도깨비'],
  ['kingdom_goldknight_plate', '물러섬 없는 자'],
  ['marsh_frog_jar', '잠들지 않는 빛'],
  ['marsh_frog_hood', '개구리 대행진'],
  ['temple_frost_odachi', '눈꽃 검객'],
];

describe('장비 +300 칭호 15종(12-05)', () => {
  it('장비 하나를 +300 이상 장착하면 받고, +299면 못 받는다', () => {
    for (const [item] of ITEMS) {
      const code = `peak300_${item}`;
      expect(TITLE_SECRET_BY_CODE.get(code)?.req).toEqual({ items: [item], min: 300 });
      expect(equipmentTitleCodes(new Map([[item, 300]]))).toContain(code);
      expect(equipmentTitleCodes(new Map([[item, 299]]))).not.toContain(code);
    }
  });

  it('영구·공개·어려움, 이름 8자 이하·다른 칭호와 겹치지 않음', () => {
    for (const [item, label] of ITEMS) {
      const d = TITLE_BY_CODE.get(`peak300_${item}`)!;
      expect(d.label).toBe(label);
      expect(d.kind).toBe('permanent');
      expect(d.hidden).toBe(false);
      expect(d.style.fx).toBeTruthy();
      expect([...label].length).toBeLessThanOrEqual(8);
      expect(TITLE_DEFS.filter((t) => t.label === label)).toHaveLength(1);
      expect(TITLE_SECRET_BY_CODE.get(`peak300_${item}`)?.diff).toBe('어려움');
    }
  });

  it('이펙트는 시안 4차 확정값(12-07) — 13종 전용 fx, 2종 기존 fx, 파티클 3종', () => {
    const style = (item: string) => TITLE_BY_CODE.get(`peak300_${item}`)!.style;
    expect(style('halloween_smith_scarf').fx).toBe('emberflow');
    expect(style('kingdom_goldknight_plate').fx).toBe('royalflow');
    expect(ITEMS.filter(([item]) => style(item).fx?.startsWith('p3'))).toHaveLength(13);
    expect(ITEMS.filter(([item]) => style(item).pt).map(([item]) => [item, style(item).pt])).toEqual([
      ['chuseok_jade_hanbok', 'p3bloom'],
      ['halloween_smith_apron', 'p3strike'],
      ['temple_frost_odachi', 'p3crystal'],
    ]);
  });
});
