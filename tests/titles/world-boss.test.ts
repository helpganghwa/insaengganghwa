import { describe, expect, it } from 'vitest';

import { TITLE_BY_CODE } from '@/lib/game/titles/defs';
import { TITLE_SECRET_BY_CODE } from '@/lib/game/titles/defs.server';
import { GUILD_COLLECTIVE_CODES } from '@/lib/game/titles/guild-facts';
import { RULES, SKIPPABLE_QUERIES } from '@/lib/game/titles/judge';

/** 월드보스 칭호 31종(2026-10-11 잿불 11종 + 2026-11-14 그림자 거미 여왕 6종 + 2026-12-04 오두룡 카르나스 14종) — 정의(생성물) 스모크. */
const WB: [code: string, label: string, fx: string, pt: string | null, kind: 'permanent' | 'conditional'][] = [
  ['wb_first', '첫 토벌', 'rimlight', null, 'permanent'],
  ['wb_50', '산전수전', 'pyrevert', null, 'permanent'],
  ['wb_lead_10', '재의 재앙', 'pyreglow', 'ember', 'permanent'],
  ['wb_reveal', '약점 꿰뚫기', 'steelshine', null, 'permanent'],
  ['wb_lucky', '급소 연타', 'bloodpulse', null, 'permanent'],
  ['wb_alliance', '연합의 깃발', 'allianceflow', null, 'permanent'],
  ['wb_last', '홀로 남은 검', 'ashdrift', null, 'permanent'],
  ['wb_shield', '앞장선 방패', 'breath', null, 'permanent'],
  ['wb_merc', '떠돌이 용병', 'linenflow', null, 'permanent'],
  ['wb_kind_ember_phoenix', '잿불 원정대', 'ashdrift', 'ashfeather', 'permanent'],
  ['guild_wb_loot_5', '잿빛 금고', 'ashgoldvault', null, 'conditional'],
  // 그림자 거미 여왕(2026-11-14 검토 폼 확정)
  ['wb_kind_shadow_queen', '달빛 안뜰', 'qshade', null, 'permanent'],
  ['wbq_rank1', '흑요석 왕관', 'qcrown', 'qtwinkle', 'permanent'],
  ['wbq_top10', '은빛 거미줄', 'qweb', null, 'permanent'],
  ['wbq_8m', '심연의 일격', 'qabyss', null, 'permanent'],
  ['wbq_dodge3', '허공 베기', 'qmiss', null, 'permanent'],
  ['wbq_crit4', '칼날 폭풍', 'qstorm', 'qglide', 'permanent'],
  // 오두룡 카르나스(2026-12-04 시안 확정)
  ['wb_kind_hydra_karnas', '물안개 너머', 'kmist', null, 'permanent'],
  ['wbh_20', '용소지기', 'kpool', null, 'permanent'],
  ['wbh_extra50', '거센 물살', 'krapid', null, 'permanent'],
  ['wbh_stop7', '멈출 때를 안다', 'kbrake', null, 'permanent'],
  ['wbh_max', '격류일섬', 'kstreak', null, 'permanent'],
  ['wbh_lostbig', '물거품', 'kbubble', 'kbubble', 'permanent'],
  ['wbh_counter10', '물벼락', 'ksplash', null, 'permanent'],
  ['wbh_five', '다섯 물길', 'kfive', null, 'permanent'],
  ['wbh_head_crown', '부러진 왕관', 'kcrown', null, 'permanent'],
  ['wbh_head_ice', '녹아내린 서리', 'kfrost', null, 'permanent'],
  ['wbh_head_bolt', '잠든 번개', 'kbolt', null, 'permanent'],
  ['wbh_head_stone', '갈라진 바위', 'kstone', null, 'permanent'],
  ['wbh_head_wave', '멎은 물결', 'kwave', null, 'permanent'],
  ['wbh_allheads', '오두룡의 군주', 'ksov', null, 'permanent'],
];

describe('월드보스 칭호 31종', () => {
  it('전부 공개, 이름 8자 이내, 카테고리 월드보스, 고른 효과·파티클 그대로', () => {
    for (const [code, label, fx, pt, kind] of WB) {
      const d = TITLE_BY_CODE.get(code)!;
      expect(d, code).toBeTruthy();
      expect(d.label).toBe(label);
      expect([...d.label].length).toBeLessThanOrEqual(8);
      expect(d.hidden).toBe(false);
      expect(d.kind).toBe(kind);
      expect(d.cat).toBe('월드보스');
      expect(d.style.fx).toBe(fx);
      expect(d.style.pt ?? null).toBe(pt);
      const s = TITLE_SECRET_BY_CODE.get(code)!;
      expect(s.cond.length, code).toBeGreaterThan(0);
    }
  });
  it('이름이 다른 칭호와 겹치지 않는다(원정대장은 파견 칭호라 쓰지 않는다)', () => {
    const labels = new Map<string, string[]>();
    for (const d of TITLE_BY_CODE.values()) labels.set(d.label, [...(labels.get(d.label) ?? []), d.code]);
    for (const [code, label] of WB) expect(labels.get(label), label).toEqual([code]);
  });
  it('첫 토벌은 그림자 거미 여왕 도전·오두룡 카르나스 공격으로도 받는다(조건 글)', () => {
    expect(TITLE_SECRET_BY_CODE.get('wb_first')!.cond).toContain('그림자 거미 여왕');
    expect(TITLE_SECRET_BY_CODE.get('wb_first')!.cond).toContain('오두룡 카르나스');
  });
  it('용소지기는 두 조각 효과(용소 청록 흐름 · 지기 금빛 불꽃)', () => {
    const st = TITLE_BY_CODE.get('wbh_20')!.style;
    expect(st.fxOnly).toEqual(['용소', '지기']);
    expect(st.fxOnlyFx).toEqual(['kpool', 'kpoolgold']);
  });
  it('카르나스 14종은 모두 판정 규칙이 있고 판정 쿼리(wbh)를 먹인다', () => {
    const karnas = WB.map(([c]) => c).filter((c) => c === 'wb_kind_hydra_karnas' || c.startsWith('wbh_'));
    expect(karnas).toHaveLength(14);
    for (const c of karnas) {
      expect(RULES[c], c).toBeTypeOf('function');
      expect(SKIPPABLE_QUERIES.wbh!.feeds, c).toContain(c);
    }
    expect(SKIPPABLE_QUERIES.wbh!.feeds).toContain('wb_first');
  });
  it('잿빛 금고는 길드 집합 조건부(guild-facts)에 등록', () => {
    expect(GUILD_COLLECTIVE_CODES.has('guild_wb_loot_5')).toBe(true);
  });
});
