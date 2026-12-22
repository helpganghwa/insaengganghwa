import type { Metadata } from 'next';
import { Fragment, type ReactNode } from 'react';
import { Noto_Serif_KR } from 'next/font/google';
import { josa } from 'josa';

import { parseHistoryServerId } from '@/lib/game/history/loaders';
import { dayCount, isThroneMetric } from '@/lib/game/history/throne-facts';
import { THRONE_SERVER_IDS } from '@/lib/game/history/throne-store';
import { loadThroneView, type BookPerson, type BookRow, type ThroneView } from '@/lib/game/history/throne-view';

import { ComingSoonBook } from '../ComingSoonBook';
import { ThroneBook, type BookPage } from './ThroneBook';

export const dynamic = 'force-dynamic';

/** 책 본문 세리프 — 이 화면에서만 받는다(루트는 700 한 굵기뿐). */
const serif = Noto_Serif_KR({ variable: '--font-throne-serif', weight: ['400', '700', '900'], subsets: ['latin'], preload: false, display: 'swap' });

const DESC = '여섯 왕좌에 앉았던 사람들과 그 자리가 주인을 바꿔 온 이야기.';
export const metadata: Metadata = {
  title: '왕좌의 계보',
  description: DESC,
  alternates: { canonical: '/history/thrones' },
  openGraph: { title: '왕좌의 계보 — 역사 위키', description: DESC, url: '/history/thrones' },
};

const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const ORDINAL = ['', '첫 번째', '두 번째', '세 번째', '네 번째', '다섯 번째', '여섯 번째', '일곱 번째', '여덟 번째', '아홉 번째', '열 번째'];

function Throne() {
  return (
    <svg viewBox="0 0 40 48" className="h-12 w-10" aria-hidden>
      <path d="M8 46V20l4-8 4 6 4-10 4 10 4-6 4 8v26z" fill="#e2d9c6" />
      <rect x="6" y="30" width="28" height="5" rx="1.5" fill="#d8ceb9" />
    </svg>
  );
}

function Face({ p, w, h, big }: { p: BookPerson; w: number; h: number; big?: boolean }) {
  return (
    <div className={big ? 'rect' : 'frame'}>
      <div style={{ width: w, height: h }}>
        {p.avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.avatar} alt="" />
        ) : (
          <span className="blank">{p.left ? '' : p.name.slice(0, 1)}</span>
        )}
      </div>
    </div>
  );
}

export default async function HistoryThronesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const serverId = parseHistoryServerId(sp.s);
  const view = (THRONE_SERVER_IDS as readonly number[]).includes(serverId)
    ? await loadThroneView(serverId).catch((e) => {
        console.error('[history.thrones]', (e as Error).message);
        return null;
      })
    : null;
  if (!view) {
    return (
      <ComingSoonBook
        title="왕좌의 계보"
        lead="여섯 왕좌의 주인이 바뀌어 온 이야기를 엮고 있습니다."
        gallery={
          <div className="grid grid-cols-3 gap-x-6 gap-y-5">
            {Array.from({ length: 6 }, (_, i) => (
              <Throne key={i} />
            ))}
          </div>
        }
      />
    );
  }
  const m = typeof sp.m === 'string' && isThroneMetric(sp.m) ? sp.m : null;
  const { pages, throneStart } = buildPages(view, new Date());
  const start = m ? (throneStart[m] ?? 0) : 0;
  return (
    <main className={`${serif.variable} overflow-x-hidden px-4 pt-8 pb-10 md:h-full md:overflow-y-auto`}>
      <ThroneBook pages={pages} startPage={start} />
    </main>
  );
}

function buildPages(v: ThroneView, now: Date): { pages: BookPage[]; throneStart: Record<string, number> } {
  const nth = (iso: string) => dayCount(new Date(iso), now);
  /** {N|왕좌} 표식을 오늘의 'N일째'로, 날짜는 붉은 굵은 글씨로. */
  const rich = (t: string): ReactNode[] => {
    const s = t.replace(/\{N\|(\w+)\}/g, (_, k: string) => (v.markers[k] ? `${nth(v.markers[k])}일째` : ''));
    return s.split(/(\d{1,2}월 \d{1,2}일)/).map((part, i) => (i % 2 ? <b key={i} className="dt">{part}</b> : part));
  };
  const Story = ({ paras }: { paras: string[] }) => (
    <div className="story">
      {paras.map((p, i) => (
        <p key={i}>{rich(p)}</p>
      ))}
    </div>
  );
  const Table = ({ rows, withName }: { rows: BookRow[]; withName?: boolean }) => (
    <table className="lt">
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td className={withName ? 'w-9 rust' : 'font-bold'}>{r.label}</td>
            {withName && <td className="font-bold">{r.name}</td>}
            <td className="muted">{r.to ? `${r.from} ~ ${r.to}` : withName ? `${r.from} ~ 지금` : `${r.from}부터`}</td>
            <td className="text-right">{r.startIso ? <b>{nth(r.startIso)}일째</b> : r.days < 2 ? '하루' : `${r.days}일`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  const pages: BookPage[] = [];
  const toc: { title: string; page: number }[] = [];
  const throneStart: Record<string, number> = {};
  /** 초상 쪽과 이야기 쪽이 한 펼침에 마주 보도록 — 초상이 오른쪽(짝수 쪽)에 걸리면 앞에 장식 쪽을 끼운다(넓은 화면 기준). */
  const toLeft = () => {
    if (pages.length % 2 === 1) pages.push({ run: '', body: <div className="flex h-full items-center justify-center orn">◆</div> });
  };
  const chapter = (title: string) => {
    toc.push({ title, page: pages.length + 1 });
  };

  pages.push({
    run: '',
    body: (
      <div className="flex h-full flex-col justify-center text-center">
        <div className="muted text-[12px] tracking-[.4em]">대륙 연대기</div>
        <h1 className="mt-5 text-[44px] leading-tight font-black">왕좌의 계보</h1>
        <div className="orn mt-7">◆ ◆ ◆</div>
        <p className="muted mt-7 text-[14.5px] leading-[2.1]">
          {v.firstDay}부터 오늘까지
          <br />
          여섯 왕좌에 앉았던 사람들
        </p>
      </div>
    ),
  });
  const tocIndex = pages.length;
  pages.push({ run: '차례', body: null }); // 쪽 번호가 정해진 뒤 채운다

  // 제1장 시대
  const eraRun = `제1장. ${COUNT[v.eras.length] ?? v.eras.length} 시대`;
  chapter(eraRun);
  v.eras.forEach((e, i) => {
    pages.push({
      run: eraRun,
      body: (
        <>
          <div className="rust text-[12px] font-bold">{ORDINAL[i + 1] ?? `${i + 1}번째`} 시대</div>
          <h2 className="mt-1 text-[26px] leading-tight font-black">{e.title}</h2>
          <div className="muted mt-1 text-[12.5px]">{e.period}</div>
          <div className="mt-4">
            <Story paras={e.paras} />
          </div>
          {e.holders.length > 0 && (
            <>
              <div className="cap mt-5">이 시대의 주인</div>
              <div className="space-y-2">
                {e.holders.map((h, k) => (
                  <div key={k} className="flex items-center gap-3">
                    <Face p={h.p} w={30} h={38} />
                    <div>
                      <div className="text-[14px] font-bold">{h.p.name}</div>
                      <div className="muted text-[11.5px]">{h.label}</div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {e.longest && (
            <aside className="more mt-5">
              <b className="rust">가장 오래 지켜진 왕좌</b>
              <br />
              {e.longest.label}. {e.longest.since}부터 {nth(e.longest.startIso)}일째 {josa(`${e.longest.name}#{이}`)} 앉아 있다.
            </aside>
          )}
        </>
      ),
    });
  });

  // 제2장 지금의 왕
  if (v.king) {
    const k = v.king;
    const run = '제2장. 지금의 왕';
    toLeft();
    chapter(run);
    pages.push({
      run,
      body: (
        <div className="flex h-full flex-col justify-center text-center">
          <div>
            <Face p={k.p} w={170} h={212} big />
          </div>
          <div className="mt-5 text-[30px] font-black">{k.p.name}</div>
          <div className="muted mt-1 text-[13px]">{k.count === 6 ? '여섯 왕좌의 주인' : `${COUNT[k.count]} 왕좌의 주인`}</div>
        </div>
      ),
    });
    pages.push({
      run,
      body: (
        <>
          <Story paras={k.paras} />
          <div className="cap mt-5">{josa(`${k.p.name}#{이}`)} 앉아 있는 왕좌</div>
          <Table rows={k.rows} />
        </>
      ),
    });
  }

  // 제3장 왕좌의 계보 — 한 쪽에 세 왕좌씩
  const lineRun = `제${v.king ? 3 : 2}장. 왕좌의 계보`;
  chapter(lineRun);
  for (let i = 0; i < v.lineage.length; i += 3) {
    pages.push({
      run: lineRun,
      body: (
        <>
          {i === 0 ? (
            <>
              <h2 className="text-[22px] font-black">왕좌의 계보</h2>
              <p className="muted mt-1 text-[13.5px]">여섯 왕좌를 거쳐 간 사람들을 차례대로 적는다.</p>
            </>
          ) : (
            <div className="h-[58px]" />
          )}
          <div className="mt-3 space-y-3">
            {v.lineage.slice(i, i + 3).map((l) => (
              <div key={l.metric} className="trow">
                <div className="tlab">{l.label}</div>
                <div className="chain">
                  {l.nodes.map((n, j) => (
                    <Fragment key={j}>
                      {j > 0 && <span className="arr">›</span>}
                      <div className={`node${n.to ? '' : ' cur'}`}>
                        <div className="frame mx-auto">
                          <div style={{ width: 24, height: 30, position: 'relative' }}>
                            {n.p.avatar ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={n.p.avatar} alt="" />
                            ) : null}
                          </div>
                        </div>
                        <div className="mt-0.5 text-[12px] leading-tight font-bold break-all">{n.p.name}</div>
                        <div className="muted text-[9.5px]">
                          {short(n.from)}~{n.to ? short(n.to) : '지금'}
                        </div>
                      </div>
                    </Fragment>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      ),
    });
  }

  // 제4장 왕좌마다의 이야기
  const throneRun = `제${v.king ? 4 : 3}장. 왕좌마다의 이야기`;
  chapter(throneRun);
  for (const t of v.thrones) {
    throneStart[t.metric] = pages.length;
    pages.push({
      run: throneRun,
      body: (
        <>
          <h2 className="text-[22px] font-black">{t.label}의 왕좌</h2>
          {t.current && <div className="sub">지금의 주인 · {t.current}</div>}
          <div className="mt-3">
            <Story paras={t.paras} />
          </div>
          <div className="mt-4">
            <div className="cap">왕좌를 거쳐 간 사람</div>
            <Table rows={t.rows} withName />
          </div>
        </>
      ),
    });
  }

  // 제5장 먼저 왕좌에 앉았던 사람
  if (v.formers.length > 0) {
    const run = `제${v.king ? 5 : 4}장. 먼저 왕좌에 앉았던 사람`;
    toLeft();
    chapter(run);
    for (const f of v.formers) {
      pages.push({
        run,
        body: (
          <div className="flex h-full flex-col justify-center text-center">
            <div>
              <Face p={f.p} w={140} h={174} big />
            </div>
            <div className="mt-5 text-[26px] font-black">{f.p.name}</div>
            <div className="muted mt-1 text-[13px]">
              {f.metrics === 1 ? `${f.rows[0]?.label ?? ''}의 왕좌에 앉았던 사람` : `${COUNT[f.metrics]} 왕좌에 앉았던 사람`}
            </div>
          </div>
        ),
      });
      pages.push({
        run,
        body: (
          <>
            <Story paras={f.paras} />
            <div className="cap mt-5">{josa(`${f.p.name}#{이}`)} 지킨 왕좌</div>
            <Table rows={f.rows} />
          </>
        ),
      });
    }
  }

  // 맺으며 + 판권(한 펼침)
  toLeft();
  chapter('맺으며');
  pages.push({
    run: '맺으며',
    body: (
      <>
        <h2 className="text-[22px] font-black">맺으며</h2>
        <div className="mt-5">
          <Story paras={v.ending} />
        </div>
      </>
    ),
  });
  pages.push({
    run: '',
    body: (
      <div className="flex h-full flex-col">
        <div className="flex flex-1 items-center justify-center">
          <p className="muted text-[14px] tracking-[.15em]">이 뒤로는 아직 아무것도 적혀 있지 않다.</p>
        </div>
        <div className="colo">
          <div className="text-[13px] font-bold text-[#2a251e]">왕좌의 계보</div>
          <div>
            {v.firstDay}부터 {v.today}까지의 기록
          </div>
          <div>대륙 연대기 소장</div>
        </div>
      </div>
    ),
  });

  pages[tocIndex] = {
    run: '차례',
    body: (
      <>
        <ol className="mt-2 space-y-1">
          {toc.map((c) => (
            <li key={c.title}>
              <button type="button" className="toc" data-go={c.page}>
                <span>{c.title}</span>
                <span className="dots" />
                <span className="muted text-[12.5px]">{c.page}</span>
              </button>
            </li>
          ))}
        </ol>
        <p className="epi">
          전투력, 최고 강화, 합산 강화, 레이드 처치, 대난투, 무한의 탑.
          <br />
          대륙에는 여섯 개의 왕좌가 있다.
          <br />이 책은 그 자리에 앉았던 사람들의 이야기다.
        </p>
      </>
    ),
  };
  return { pages, throneStart };
}

/** '9월 24일' → '9.24'(계보 칸이 좁다). */
function short(md: string): string {
  return md.replace('월 ', '.').replace('일', '');
}
