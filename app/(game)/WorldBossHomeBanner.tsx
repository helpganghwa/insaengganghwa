'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Pagination } from 'swiper/modules';

import 'swiper/css';
import 'swiper/css/pagination';

import { REGION_COLOR } from '@/components/ExecutorTag';
import { GuildBadge } from '@/components/GuildBadge';
import { WorldBossSprite } from '@/components/WorldBossSprite';
import { assetUrl } from '@/lib/asset-versions';
import { worldBossBgUrl, worldBossIsGuild, worldBossIsSolo } from '@/lib/game/world-boss/bosses';
import { guildPool } from '@/lib/game/world-boss/guild';
import { WORLD_BOSS_BANNER_COOKIE, WORLD_BOSS_BANNER_COOKIE_MAX, parseClosedBossIds } from '@/lib/game/world-boss/home-banner';

/**
 * 홈 — 월드보스 출현 배너(무대 배너 B2, 10-11 사용자): 보스가 머무는 동안 캐러셀 위에 72px 무대(구역 배경 + 보스 대기 애니).
 * 글은 구역 · 주인 길드(문양과 함께, 이모지 없음 — 10-11 사용자) / 페이즈 · 종료까지 · 원정대 모집 중 N, 오른쪽 '토벌하기'. 어디를 눌러도 보스 상세로 간다.
 * 왼쪽 위 ✕(강화 슬롯 취소 버튼 모양, 모서리에 걸침)로 닫으면 **그 보스가 떠날 때까지** 안 보인다 — 쿠키 `ig_wb_banner_closed`에 보스 id를
 * 적어 두면 홈 서버 컴포넌트가 렌더 전에 읽고 배너를 아예 그리지 않는다(새로고침 때 보였다 사라지는 깜빡임 없음, 10-11 사용자). 새 보스는 다시 보인다.
 */
export type WorldBossHomeBannerData = {
  id: string;
  /** 출현 구역의 지역 — 구역 이름 색. */
  region: string;
  /** 보스 종류 코드 — 그림·배경. */
  bossCode: string;
  name: string;
  zone: string;
  owner: string | null;
  /** 주인 길드 문양(+대표색) — 길드 이름은 늘 문양과 함께(10-10 규칙). */
  ownerEmblem: string | null;
  ownerColor: string | null;
  stage: number;
  /** 종료까지 남은 시간(시간 단위, 내림). 0이면 '1시간 미만'. */
  hoursLeft: number;
  recruiting: number;
  /** 종료 뒤 24시간(10-11 사용자) — 흑백 '원정 종료' 띠: 최종 페이즈·전리품·N시간 전 종료, 오른쪽 '결과 보기'. owner는 전리품을 받은 길드. */
  ended: boolean;
  hoursAgo: number;
  lootDiamond: number;
  lootBoxes: number;
};

const CLOSED_EVENT = 'ig:wb-banner-closed-change';
const subscribe = (cb: () => void) => {
  window.addEventListener(CLOSED_EVENT, cb);
  return () => window.removeEventListener(CLOSED_EVENT, cb);
};
const closedIds = (): string[] => {
  try {
    const raw = document.cookie.split('; ').find((c) => c.startsWith(`${WORLD_BOSS_BANNER_COOKIE}=`))?.slice(WORLD_BOSS_BANNER_COOKIE.length + 1);
    return parseClosedBossIds(decodeURIComponent(raw ?? ''));
  } catch {
    return [];
  }
};
const isClosed = (id: string) => closedIds().includes(id);

/**
 * 보스가 둘 이상이면 배너를 좌우로 넘긴다(11-14 사용자) — 홈 캐러셀과 같은 Swiper·점 표시, 자동 넘김 없음.
 * 하나를 닫으면 그 슬라이드만 빠지고 나머지는 남는다. ✕가 모서리 밖에 걸치므로 슬라이드 안쪽에 그만큼 여백을 두고 바깥으로 당긴다.
 */
/** 카르나스 누적 보상(12-04: '서버 N페이즈' 대신) — 서버 페이즈 × 페이즈당 보상. */
const poolText = (stage: number) => {
  const p = guildPool(stage);
  return `💎${p.diamond.toLocaleString('ko-KR')} 📦${p.boxes.toLocaleString('ko-KR')}`;
};

export function WorldBossHomeBanners({ list }: { list: WorldBossHomeBannerData[] }) {
  const closedKey = useSyncExternalStore(subscribe, () => closedIds().join(','), () => '');
  const closed = new Set(closedKey ? closedKey.split(',') : []);
  const shown = list.filter((b) => !closed.has(b.id));
  if (shown.length === 0) return null;
  if (shown.length === 1) return <WorldBossHomeBanner b={shown[0]!} />;
  return (
    <div className="-mt-[13px] -ml-[13px] w-[calc(100%+13px)] min-w-0">
      <Swiper modules={[Pagination]} pagination={{ clickable: true }} spaceBetween={13} slidesPerView={1} className="wb-banner-swiper">
        {shown.map((b) => (
          <SwiperSlide key={b.id} className="pt-[13px] pl-[13px]">
            <WorldBossHomeBanner b={b} />
          </SwiperSlide>
        ))}
      </Swiper>
    </div>
  );
}

export function WorldBossHomeBanner({ b }: { b: WorldBossHomeBannerData }) {
  // 개인 보스(0253) — 보라·은빛, 원정대·전리품·주인 길드 줄은 없다(문구는 불사조와 같게, 11-13 사용자).
  const solo = worldBossIsSolo(b.bossCode);
  // 길드 토벌 보스(0257) — 비취·금, 구역 주인 줄 없음(점령과 무관). 종료 배너의 길드 = 가장 많은 보상을 받은 길드.
  const guild = worldBossIsGuild(b.bossCode);
  // 서버가 쿠키로 걸러 주므로 여기 오면 '보임'이 기본. 닫는 순간만 쿠키를 다시 읽어 즉시 사라진다(효과 안 setState 없이 외부 스토어).
  const closed = useSyncExternalStore(subscribe, () => isClosed(b.id), () => false);
  if (closed) return null;
  const close = () => {
    try {
      // 보스가 머무는 48시간을 넉넉히 덮는 4일. 쿠키가 막힌 환경이면 이번 화면에서만 사라진다.
      // 보스가 둘이면 닫은 id를 목록에 더한다(하나를 닫아도 다른 보스 배너는 남게, 10-11 재검사). 최근 5개만.
      const raw = document.cookie.split('; ').find((c) => c.startsWith(`${WORLD_BOSS_BANNER_COOKIE}=`))?.slice(WORLD_BOSS_BANNER_COOKIE.length + 1);
      const ids = [...parseClosedBossIds(decodeURIComponent(raw ?? '')).filter((x) => x !== b.id), b.id].slice(-WORLD_BOSS_BANNER_COOKIE_MAX);
      document.cookie = `${WORLD_BOSS_BANNER_COOKIE}=${ids.join(',')}; path=/; max-age=${60 * 60 * 24 * 4}; samesite=lax`;
    } catch {
      // 무시
    }
    window.dispatchEvent(new Event(CLOSED_EVENT));
  };
  return (
    <div className="relative h-[72px] w-full">
      {/* 안쪽 상자가 둥근 모서리·배경 클립을 맡고, ✕는 바깥 상자에 붙어 모서리에 걸친다(10-11 사용자). */}
      <Link
        prefetch={false}
        href={`/world-boss/${b.id}`}
        className={`relative isolate flex h-full w-full items-center gap-2 overflow-hidden rounded-xl border bg-black pl-[78px] pr-2.5 active:opacity-90 ${b.ended ? 'border-zinc-700' : guild ? 'border-emerald-500/60' : solo ? 'border-violet-500/60' : 'border-orange-700/60'}`}
        aria-label={b.ended ? `${b.zone} 월드보스 원정 종료, 결과 보기` : `${b.zone}에 월드보스 출현, 토벌하기`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={assetUrl(worldBossBgUrl(b.bossCode))} alt="" aria-hidden draggable={false} className={`absolute inset-0 h-full w-full object-cover ${b.ended ? 'opacity-60 grayscale' : ''}`} style={{ imageRendering: 'pixelated' }} />
        <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(12,10,9,0.2)_0%,rgba(12,10,9,0.78)_30%,rgba(12,10,9,0.7)_100%)]" />
        {/* 종료 띠는 구역 카드처럼 흑백·정지(wbs-paused). */}
        <WorldBossSprite kind={b.bossCode} alt={b.name} className={`absolute left-1 top-1/2 z-[1] h-[68px] w-[68px] -translate-y-1/2 ${b.ended ? 'opacity-80 grayscale wbs-paused' : ''}`} />
        <span className="relative z-10 min-w-0 flex-1 leading-tight">
          <i className={`mb-0.5 inline-block rounded-[3px] px-1.5 text-[8.5px] font-black not-italic text-white ${b.ended ? 'bg-zinc-700 text-zinc-200' : guild ? 'bg-emerald-700' : solo ? 'bg-violet-700' : 'bg-orange-700'}`}>{b.ended ? (guild ? '토벌 종료' : '원정 종료') : guild ? '길드 토벌' : '월드보스 출현'}</i>
          <b className="flex min-w-0 items-center gap-1 text-[12.5px] text-white [text-shadow:0_1px_2px_#000]">
            {/* 구역 이름은 지역색(세계지도·집행관 태그와 같은 REGION_COLOR, 10-11 사용자). 주인 길드는 문양과 함께(🛡 이모지였던 자리, 10-11 사용자). */}
            <span className="shrink-0" style={{ color: REGION_COLOR[b.region] ?? '#fcd34d' }}>{b.zone}</span>
            {b.owner && !solo && (!guild || b.ended) && (
              <>
                <span className="shrink-0 text-stone-400">·</span>
                <GuildBadge emblemUrl={b.ownerEmblem} emblemColor={b.ownerColor} name={b.owner} size={12} className="min-w-0" />
              </>
            )}
          </b>
          <small className="block truncate text-[10px] text-stone-300 [text-shadow:0_1px_2px_#000]">
            {guild
              ? b.ended
                ? `최다 보상 · 총 ${poolText(b.stage)} · ${b.hoursAgo >= 1 ? `${b.hoursAgo}시간 전` : '방금'}`
                : `누적 보상 ${poolText(b.stage)} · 마감까지 ${b.hoursLeft >= 1 ? `${b.hoursLeft}시간` : '1시간 미만'}`
              : solo
              ? b.ended
                ? `최종 ${b.stage}페이즈 · ${b.hoursAgo >= 1 ? `${b.hoursAgo}시간 전` : '방금'}`
                : `${b.stage}페이즈 · 종료까지 ${b.hoursLeft >= 1 ? `${b.hoursLeft}시간` : '1시간 미만'}`
              : b.ended
              ? `최종 ${b.stage}페이즈 · ${b.owner ? `💎${b.lootDiamond.toLocaleString('ko-KR')} 📦${b.lootBoxes.toLocaleString('ko-KR')}` : '전리품 없음'} · ${b.hoursAgo >= 1 ? `${b.hoursAgo}시간 전` : '방금'}` // 태그가 '원정 종료'라 '종료'를 되풀이하지 않는다(한 줄에 맞춤)
              : `${b.stage}페이즈 · 종료까지 ${b.hoursLeft >= 1 ? `${b.hoursLeft}시간` : '1시간 미만'} · 원정대 모집 중 ${b.recruiting}`}
          </small>
        </span>
        {b.ended ? (
          <span className="relative z-10 shrink-0 rounded-lg bg-zinc-700 px-3 py-1.5 text-[11.5px] font-black text-zinc-100">결과 보기</span>
        ) : (
          guild ? (
            <span className="relative z-10 shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11.5px] font-black text-white shadow-[0_0_10px_rgba(16,185,129,0.5)] ring-1 ring-amber-200/50">공격하기</span>
          ) : solo ? (
            <span className="relative z-10 shrink-0 rounded-lg bg-violet-600 px-3 py-1.5 text-[11.5px] font-black text-white shadow-[0_0_10px_rgba(139,92,246,0.5)] ring-1 ring-slate-300/50">토벌하기</span>
          ) : (
            <span className="relative z-10 shrink-0 rounded-lg bg-orange-600 px-3 py-1.5 text-[11.5px] font-black text-white shadow-[0_0_10px_rgba(234,88,12,0.5)]">토벌하기</span>
          )
        )}
      </Link>
      {/* 닫기 — 강화 슬롯 취소 X 모양을 왼쪽 위 모서리에 반쯤 걸친다. 히트 영역은 p-1.5로 32px. */}
      <button type="button" onClick={close} className="absolute -left-[13px] -top-[13px] z-20 p-1.5" aria-label="월드보스 배너 닫기">
        <span className="flex h-5 w-5 items-center justify-center rounded-md border border-zinc-600 bg-zinc-950 text-[11px] leading-none text-zinc-300 shadow-[0_1px_3px_rgba(0,0,0,0.8)] active:scale-95">✕</span>
      </button>
    </div>
  );
}
