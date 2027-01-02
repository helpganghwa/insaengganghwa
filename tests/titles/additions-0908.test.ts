import { afterEach, describe, expect, it } from 'vitest';

import { TITLE_BY_CODE, TITLE_DEFS } from '@/lib/game/titles/defs';
import { TITLE_SECRET_BY_CODE } from '@/lib/game/titles/defs.server';
import { discoverTitles } from '@/lib/game/titles/judge';

import { endTestDb } from '../db';

/** 2026-09-08 칭호 추가 14종(검토 폼 결과) — 정의(생성물)·판정 스모크. */
const SETS = ['set_thunder_knight', 'set_star_navigator', 'set_ash_scythe', 'set_marsh_bugler', 'set_dusk_pilgrim', 'set_academy_fencer', 'set_ball_guest', 'set_dragon_warden', 'set_desert_patrol'];
const RULES = ['star_sea', 'binge_500', 'fatalist', 'lunchbox', 'drifter_100'];

describe('칭호 추가 0908 — 정의', () => {
  it('총 701종(10-11 월드보스 11종 · 10-16 환영술사 · 10-18 장비 40종 · 10-25 할로윈 5종(10-26 6→5) · 10-29 할로윈 장비 10종 · 11-04 숨김 8종 · 11-06 명불허전 · 11-14 그림자 거미 여왕 6종 · 11-25 장비 7종·일반 4종 · 12-04 오두룡 카르나스 14종 · 12-05 장비 +300 15종 · 12-15 크리스마스 5종(임시) · 12-17 성탄 보드 1종 · 12-21 크리스마스 장비 10종 · 12-31 무신·불멸의 화로 · 01-02 장비 +300 9종·일반 5종 포함), 라벨 중복 없음(최초 이정표 금·은·동은 같은 이름)', () => {
    expect(TITLE_DEFS).toHaveLength(701);
    const labels = TITLE_DEFS.filter((t) => !/^first_[a-z0-9]+_[23]$/.test(t.code)).map((t) => t.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('장비 조합 9종은 숨김·영구형(2026-09-21 아이템 발동 칭호 영구 전환)이며 카탈로그 키 3개 req로 파싱된다', () => {
    for (const code of SETS) {
      const d = TITLE_BY_CODE.get(code)!;
      expect(d.hidden).toBe(true);
      expect(d.kind).toBe('permanent');
      const s = TITLE_SECRET_BY_CODE.get(code)!;
      expect(s.req?.items).toHaveLength(3);
      expect(s.req!.min).toBeGreaterThanOrEqual(30);
    }
    expect(TITLE_SECRET_BY_CODE.get('set_dragon_warden')!.req!.min).toBe(100);
  });

  it('개인 1위 5종은 불꽃(V3) — 의만 회백, 맹주·군사는 금빛 숨결(7차 확정)', () => {
    expect(TITLE_BY_CODE.get('rank_combat')!.style).toMatchObject({ fx: 'blazegold' });
    expect(TITLE_BY_CODE.get('rank_max')!.style).toMatchObject({ fx: 'blaze', fxOnly: ['불', '정점'], plainColor: '#b8bcc6' });
    expect(TITLE_BY_CODE.get('rank_sum')!.style).toMatchObject({ fx: 'blazesteel', fxOnly: ['강철', '군주'] });
    expect(TITLE_BY_CODE.get('rank_raid')!.style).toMatchObject({ fx: 'blazecrimson' });
    expect(TITLE_BY_CODE.get('rank_melee')!.style).toMatchObject({ fx: 'blazeviolet', fxOnly: ['투기장', '왕'] });
    for (const code of ['guild_top_leader', 'guild_top_vice']) {
      const d = TITLE_BY_CODE.get(code)!;
      expect(d.kind).toBe('conditional');
      expect(d.hidden).toBe(false);
      expect(d.style).toMatchObject({ fx: 'breathgold' });
    }
    expect(TITLE_BY_CODE.get('guild_top_leader')!.label).toBe('맹주');
    expect(TITLE_BY_CODE.get('guild_top_vice')!.label).toBe('군사');
    expect(TITLE_SECRET_BY_CODE.get('guild_top_vice')!.cond).toBe('길드 랭킹 1위 길드의 부길드장인 동안');
  });

  it('지표형 5종은 영구이며 "운명"은 5연속 개봉 조건', () => {
    for (const code of RULES) expect(TITLE_BY_CODE.get(code)!.kind).toBe('permanent');
    expect(TITLE_BY_CODE.get('fatalist')!.label).toBe('운명');
    expect(TITLE_SECRET_BY_CODE.get('fatalist')!.cond).toBe('같은 아이템을 5연속 개봉');
  });
});

const TEST_USER_ID = process.env.TEST_USER_ID ?? '';
const skip = !TEST_USER_ID;

describe.skipIf(skip)('칭호 추가 0908 — 판정 스모크(DB)', () => {
  it('지표 수집(점심·5연속 SQL 추가)이 에러 없이 돈다', async () => {
    const r = await discoverTitles(TEST_USER_ID, 1);
    expect(r.active).toBeInstanceOf(Set);
  });
});

if (!skip) {
  afterEach(() => undefined);
  process.on('beforeExit', () => void endTestDb());
}
