/**
 * 칭호 표시 — 닉네임 옆 한 줄(TITLES.md §3). ExecutorTag를 일반화한다.
 * 위계: 닉네임·길드명보다 작고 가늘게(0.9em·600 — title-fx.css .ttag).
 * 스타일은 defs(공개)의 style만 사용 — 조건·난이도는 이 컴포넌트에 오지 않는다.
 * ⚠ 항상 shrink-0 — 좁은 곳에서 닉네임이 먼저 말줄임되고 칭호는 잘리지 않게(ExecutorTag 규칙 승계).
 */
import { TITLE_BY_CODE, type TitleStyle } from '@/lib/game/titles/defs';
import { isXmasGlFx } from '@/lib/game/titles/xmas-gl-modes';
import { isPatronGlFx } from '@/lib/game/titles/patron-gl-modes';
import { isMushinGlFx } from '@/lib/game/titles/mushin-gl-modes';
import { titleDef } from '@/lib/game/titles/variants';
import { ExecutorTag } from './ExecutorTag';
import { TitleGl } from './TitleGl';

/** 파티클 — 기본 4점(위상을 넓게 흩어 동시에 1~2개만 보이게, 디자인 확정값). */
function Particles() {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <i key={i} style={{ left: `${12 + i * 24}%`, animationDelay: `${(i * 1.35).toFixed(2)}s` }} />
      ))}
    </>
  );
}

/**
 * 위치·크기·박자가 제각각인 파티클 프리셋(2026-11-14 그림자 거미 여왕) — CSS가 --x·--y·--s·--t·--d 변수를 읽는다(title-fx.css pt-qtwinkle·pt-qglide).
 * qtwinkle: 별 6개가 0.7초 간격으로 차례로 반짝(늘 하나쯤, 겹침 거의 없음) · qglide: 빛 조각 4개가 높이를 바꿔 글자 사이를 지나감.
 */
const PT_PRESETS: Record<string, string[]> = {
  qtwinkle: ['--x:2%;--y:2%;--s:4px;--d:0s', '--x:56%;--y:60%;--s:3px;--d:-.7s', '--x:28%;--y:-6%;--s:3px;--d:-1.4s', '--x:90%;--y:8%;--s:4px;--d:-2.1s', '--x:14%;--y:58%;--s:3px;--d:-2.8s', '--x:72%;--y:-4%;--s:4px;--d:-3.5s'],
  qglide: ['--y:22%;--t:2.8s;--d:0s', '--y:58%;--t:3.4s;--d:-1.2s', '--y:38%;--t:3.1s;--d:-2.1s', '--y:74%;--t:3.8s;--d:-.6s'],
  // 장비 +300 칭호(2026-12-07): 금박 꽃 두 송이(정지) · 불똥 4개(함께 튐) · 칼선 위 눈꽃 결정 3개(칼선 대각선 좌표와 같게)
  p3bloom: ['--x:6%;--y:16%;--r:-12deg', '--x:94%;--y:74%;--r:18deg'],
  p3strike: ['--x:20%;--dx:-.5em;--dy:-.6em', '--x:42%;--dx:-.15em;--dy:-.85em', '--x:60%;--dx:.2em;--dy:-.8em', '--x:80%;--dx:.55em;--dy:-.55em'],
  p3crystal: ['--x:22%;--y:80%;--d:0s', '--x:50%;--y:50%;--d:.12s', '--x:78%;--y:20%;--d:.24s'],
  // 소규모 업데이트 29(2027-01-02): 성좌의 주인 보석 별 3개 · 노을을 벤 검 가로 칼선(첫 점)+검은 깃털 5장 · 여왕 시해자 핏방울 3곳
  p3jewel: ['--x:8%;--y:18%;--d:0s', '--x:55%;--y:80%;--d:-1.2s', '--x:94%;--y:12%;--d:-2.4s'],
  p3feather: ['--x:0', '--x:4%;--d:0s;--t:6.4s;--w:1.7s;--r:10deg', '--x:28%;--d:-2.2s;--t:7.2s;--w:1.5s;--r:-8deg', '--x:50%;--d:-4.4s;--t:6.8s;--w:1.9s;--r:6deg',
    '--x:72%;--d:-1.1s;--t:7.6s;--w:1.6s;--r:-12deg', '--x:94%;--d:-3.3s;--t:6.6s;--w:1.8s;--r:4deg'],
  g9drop: ['--x:14%;--d:0s;--t:4.2s', '--x:50%;--d:-1.4s;--t:4.2s', '--x:84%;--d:-2.8s;--t:4.2s'],
};
const cssVars = (decl: string) => Object.fromEntries(decl.split(';').map((kv) => kv.split(':') as [string, string])) as React.CSSProperties;
function PresetParticles({ preset }: { preset: string[] }) {
  return (
    <>
      {preset.map((v, i) => (
        <i key={i} style={cssVars(v)} />
      ))}
    </>
  );
}

/**
 * 퍼짐 파티클(후원 칭호, style.pc) — 글자 위 등간격 지점(8~92%)에서 생성돼 바깥으로 퍼진다.
 * 방향은 가장자리일수록 멀리·위아래 교대, 위상차는 주기(4.8s)/개수로 균등 — 개수가 몇이든
 * 항상 1~2개가 살아 있고 0%=100%(원점·투명)라 루프 이음새가 없다(2026-08-26 확정).
 */
function SpreadParticles({ count }: { count: number }) {
  const items = [];
  for (let k = 0; k < count; k++) {
    const x = count > 1 ? 8 + (84 * k) / (count - 1) : 42;
    const side = x < 50 ? -1 : 1;
    const up = k % 2 === 0 ? -1 : 1;
    const dx = side * (0.5 + (1.5 * Math.abs(x - 50)) / 50);
    const dy = up * (1.1 + (0.5 * (k % 3)) / 2);
    const delay = -((4.8 * k) / count);
    items.push(
      <i
        key={k}
        style={
          {
            '--x': `${x.toFixed(0)}%`,
            '--dx': `${dx.toFixed(2)}em`,
            '--dy': `${dy.toFixed(2)}em`,
            animationDelay: `${delay.toFixed(2)}s`,
          } as React.CSSProperties
        }
      />,
    );
  }
  return <>{items}</>;
}

/** 검기 칭호 — 한 단어를 칼선 위·아래 두 조각 + 통글자 + 빛 스침 한 겹으로(각각 같은 글자, CSS가 박자별로 보이고 숨김). */
function BladeWord({ text }: { text: string }) {
  return (
    <span className="w">
      <b className="sd up" aria-hidden>
        {text}
      </b>
      <b className="sd dn" aria-hidden>
        {text}
      </b>
      <b className="all">{text}</b>
      <b className="sh" aria-hidden>
        {text}
      </b>
    </span>
  );
}
function BladeLabel({ fx, ko, hj }: { fx: string; ko: string; hj: string }) {
  return (
    <span className={`fx fx-blade fx-${fx}`}>
      <span className="cut" aria-hidden />
      <span className="txt">
        <span className="ko">
          <BladeWord text={ko} />
        </span>
        <span className="hj2" aria-hidden>
          <BladeWord text={hj} />
        </span>
      </span>
    </span>
  );
}

/**
 * 할로윈 2026 칭호(2026-10-26 확정: 대회 순위 3종 + 사탕 사다리 시월의 마녀·별사탕) — 글자 복제 층(.t data-t)과 핏방울·불꽃·별사탕 조각이 필요한 전용 구조.
 * 위치(%)는 Geist 대문자 획 위치에 맞춘 값(title-fx.css 주석) — 라벨을 바꾸면 다시 재야 한다.
 */
const HW_RANK_FX = new Set(['hwphantom', 'hwnosferatu', 'hwpumpkin', 'hwstarcandy', 'hwwitch']);
/** 마녀불 불꽃 — U 양끝·I 두 개 윗끝. --f=일렁임 위상, --g=보랏빛 경계가 그 자리를 지나는 시점에 맞춘 지연. */
const PUMPKIN_FLAMES: [left: number, f: number, g: number][] = [
  // g = 글자의 보라 경계가 그 x를 지나는 시각에 촛불을 맞춘 지연(2026-10-27 정밀 보정). 경계는 마스크(300%·불투명 47%) 구조상
  // 주기 48%(x=0)→56%(x=W)에 글자를 지나므로 촛불 x(비율 f)에는 0.64s × f 만큼 늦게 도착한다 → 음수 지연 -(8 - 0.64f).
  // 키프레임(hwPkGrow)은 x=0 기준 경계 통과 0.12s 뒤부터 반응한다(글자 먼저, 촛불이 따라감). 깜빡임(f)은 서로 어긋나게.
  [10.7, 0, -7.932],
  [16, -0.8, -7.898],
  [50.5, -0.55, -7.677],
  [77.7, -1.1, -7.503],
];
/** 별사탕(사탕 사다리 끝 칭호) — 착지(별·사·탕) 순간 퍼지는 설탕 가루: 위치·지연(착지 직전)·그 글자 색. */
const STAR_CANDY_BURSTS: [left: number, delay: number, color: string][] = [
  [17, 0.86, '#ffb3d4'],
  [50, 1.74, '#ffe08a'],
  [83, 2.62, '#9ff0cf'],
];
/** 시월의 마녀 — '의 '를 경계로 앞(.w1)·가운데(.ui)·뒤(.w2) 세 조각. */
function WitchWords({ label }: { label: string }) {
  const i = label.indexOf('의 ');
  if (i < 0) return <span className="w1">{label}</span>;
  return (
    <>
      <span className="w1">{label.slice(0, i)}</span>
      <span className="ui">{'의\u00a0'}</span>
      <span className="w2">{label.slice(i + 2)}</span>
    </>
  );
}
function HalloweenRankLabel({ fx, label }: { fx: string; label: string }) {
  return (
    <span className={`fx fx-${fx}`} data-t={label}>
      <span className="t" data-t={label}>
        {fx === 'hwstarcandy' ? (
          [...label].map((ch, i) => <b key={i}>{ch}</b>)
        ) : fx === 'hwwitch' ? (
          // 시월의 마녀 — '대륙의 주인'처럼 '의'를 가운데 두고 두 단어만 색(앞=호박 주황, 뒤=보라). 라벨이 바뀌면 통째로 앞 단어 색.
          <WitchWords label={label} />
        ) : (
          label
        )}
      </span>
      {fx === 'hwnosferatu' ? (
        <>
          <i className="drop" aria-hidden />
          <i className="drop f" aria-hidden />
          <i className="drop n" aria-hidden />
        </>
      ) : fx === 'hwstarcandy' ? (
        <>
          <i className="kq" aria-hidden />
          {STAR_CANDY_BURSTS.map(([left, delay, color]) => (
            <i
              key={left}
              className="bu"
              style={{ left: `${left}%`, animationDelay: `${delay}s`, '--tc': color } as React.CSSProperties}
              aria-hidden
            />
          ))}
        </>
      ) : fx === 'hwpumpkin' ? (
        PUMPKIN_FLAMES.map(([left, f, g]) => {
          const st = { left: `${left}%`, '--f': `${f}s`, '--g': `${g}s` } as React.CSSProperties;
          return [<i key={`h${left}`} className="hb" style={st} aria-hidden />, <i key={`f${left}`} className="fl" style={st} aria-hidden />];
        })
      ) : null}
    </span>
  );
}

/**
 * 크리스마스 2026 '첫눈 오는 밤'(성탄 보드 30바퀴, 2026-12-21 확정 시안 WIN2) — 밤하늘 창 안에 눈 덮인 마을·트리,
 * 눈송이가 내린다. CSS만 쓴다(title-fx.css .fx-xmnight). 눈송이 위치·박자는 시안 값에서 14개→9개로 솎았다(12-21 사용자 요청: 조금 적게).
 */
const NIGHT_SNOW: [left: number, delay: number, dur: number, big: boolean][] = [
  [4, 0, 4.6, true], [21, -1.1, 6, false], [29, -3.6, 4.8, true], [38, -0.5, 5.6, false], [56, -1.7, 4.6, true],
  [64, -4.1, 5.2, false], [73, -0.2, 5.8, false], [81, -3.2, 4.9, true], [89, -1.5, 6.1, false],
];
function XmasNightLabel({ label }: { label: string }) {
  return (
    <span className="fx fx-xmnight">
      <span className="vil" aria-hidden>
        <svg viewBox="0 0 100 20" preserveAspectRatio="none">
          <path d="M0 20 L0 13 Q20 9 40 12 Q60 15 80 11 Q92 9 100 12 L100 20Z" fill="#eef4ff" opacity=".95" />
          <g fill="#1a1630">
            <path d="M6 14 L6 9 L10 6 L14 9 L14 14Z" />
            <path d="M20 15 L20 11 L23 8.5 L26 11 L26 15Z" />
            <path d="M84 15 L84 10.5 L88 7.5 L92 10.5 L92 15Z" />
            <rect x="90" y="7.2" width="1.2" height="2.4" />
          </g>
          <g fill="#e8f0ff">
            <path d="M5.4 9.2 L10 5.6 L14.6 9.2 L14 9.6 L10 6.6 L6 9.6Z" />
            <path d="M83.4 10.7 L88 7.1 L92.6 10.7 L92 11.1 L88 8.1 L84 11.1Z" />
          </g>
          <g fill="#ffcf6a">
            <rect x="9" y="10" width="2" height="2" />
            <rect x="22.2" y="11.5" width="1.6" height="1.6" />
            <rect x="87" y="11.2" width="2" height="2" />
          </g>
          <g>
            <path d="M66 15.5 L70 5 L74 15.5Z" fill="#17603a" />
            <path d="M66.8 12.2 L70 7.4 L73.2 12.2Z" fill="#1f7a48" />
            <rect x="69.4" y="15.3" width="1.2" height="1.4" fill="#5a3a1e" />
            <path d="M70 2.6 L70.6 4.1 L72.1 4.2 L70.9 5.1 L71.3 6.6 L70 5.7 L68.7 6.6 L69.1 5.1 L67.9 4.2 L69.4 4.1Z" fill="#ffd76a" />
            <circle className="lbx" cx="68.6" cy="12.6" r=".7" fill="#ff4d5a" />
            <circle className="lbx" style={{ animationDelay: '-.6s' }} cx="71.3" cy="10.2" r=".7" fill="#6ab8ff" />
            <circle className="lbx" style={{ animationDelay: '-1.1s' }} cx="70.5" cy="14" r=".7" fill="#ffd76a" />
            <circle className="lbx" style={{ animationDelay: '-.3s' }} cx="69.3" cy="8.6" r=".6" fill="#5ee08a" />
          </g>
          <g>
            <path d="M40 16 L42.6 8.6 L45.2 16Z" fill="#17603a" />
            <circle className="lbx" style={{ animationDelay: '-.9s' }} cx="42" cy="13.6" r=".6" fill="#ff4d5a" />
            <circle className="lbx" style={{ animationDelay: '-.2s' }} cx="43.4" cy="11.6" r=".6" fill="#ffd76a" />
          </g>
        </svg>
      </span>
      {NIGHT_SNOW.map(([left, delay, dur, big], i) => (
        <i key={i} className={big ? 'sn b' : 'sn'} style={{ left: `${left}%`, animationDelay: `${delay}s`, animationDuration: `${dur}s` }} aria-hidden />
      ))}
      <span className="t">{label}</span>
    </span>
  );
}

/** 글자 단위 분리(style.split) — 문자별 애니메이션(후원 상위 2단계 '호흡'). 공백은 nbsp로 폭 유지. */
function SplitLabel({ label }: { label: string }) {
  return (
    <>
      {[...label].map((ch, i) => (
        <b key={i} style={{ '--i': i } as React.CSSProperties}>
          {ch === ' ' ? '\u00a0' : ch}
        </b>
      ))}
    </>
  );
}

/** fxOnly 조각으로 라벨 분해 — 조각은 라벨 안에서 순서대로 나타난다고 가정. 하나도 못 찾으면 통째로 fx. */
function splitByFxOnly(label: string, parts: readonly string[]): { text: string; fx: boolean }[] {
  const out: { text: string; fx: boolean }[] = [];
  let cursor = 0;
  for (const p of parts) {
    const i = label.indexOf(p, cursor);
    if (i < 0) continue;
    if (i > cursor) out.push({ text: label.slice(cursor, i), fx: false });
    out.push({ text: p, fx: true });
    cursor = i + p.length;
  }
  if (cursor < label.length) out.push({ text: label.slice(cursor), fx: false });
  return out.some((s) => s.fx) ? out : [{ text: label, fx: true }];
}

function styleAttr(s: TitleStyle): React.CSSProperties | undefined {
  if (s.fx) return undefined; // 이펙트는 클래스가 전담
  if (s.gradient?.length) {
    if (s.glow) {
      // 어려움 조합(트랙 C) — 정적 글로우 대신 **흐르는** 지역색 그라데이션. 색을 주기
      // 패턴(첫 색 반복)으로 닫고 90deg·300%라 공용 flow 키프레임과 무결점 순환한다.
      return {
        background: `linear-gradient(90deg,${[...s.gradient, s.gradient[0]!].join(',')})`,
        backgroundSize: '300% 100%',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        color: 'transparent',
        animation: 'flow 7s linear infinite',
        filter: `drop-shadow(0 0 2px ${rgba(s.gradient[0]!, 0.45)})`,
      };
    }
    return {
      background: `linear-gradient(100deg,${s.gradient.join(',')})`,
      WebkitBackgroundClip: 'text',
      backgroundClip: 'text',
      color: 'transparent',
    };
  }
  const out: React.CSSProperties = { color: s.color ?? '#a5b4fc' };
  if (s.glow && s.color) out.textShadow = `0 0 3px ${rgba(s.color, 0.4)}`;
  return out;
}

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function TitleTag({
  code,
  executorZone,
  executorZoneRegion,
  className = '',
  still = false,
}: {
  /** 대표 칭호 code — null/미자격이면 호출부가 렌더 생략(활성 검증은 서버 몫). */
  code: string | null | undefined;
  /** 집행관 칭호일 때의 동적 라벨 재료(기존 ExecutorTag 데이터 그대로). */
  executorZone?: string | null;
  executorZoneRegion?: string | null;
  className?: string;
  /** 정적 모드 — 색은 유지하고 무한 애니메이션만 정지(채팅 행 등 대량 목록, title-fx.css .ttag-still). */
  still?: boolean;
}) {
  if (!code) return null;
  const def = titleDef(code);
  if (!def) return null;
  const stillCls = still ? ' ttag-still' : '';

  // 집행관 — 구역을 알면 기존 표시(구역명=지역색+집행관=인디고), 모르면 정적 '집행관'(목록용).
  if (def.style.executor) {
    if (executorZone) return <ExecutorTag zone={executorZone} region={executorZoneRegion} className={className} />;
    return (
      <span className={`ttag shrink-0 whitespace-nowrap ${className}${stillCls}`}>
        <span style={{ color: '#a5b4fc' }}>집행관</span>
      </span>
    );
  }

  const label = def.label;
  const inner = def.style.fx && def.style.fxOnly?.length ? (
    // 부분 적용(2026-09-03 길드 1위 불꽃) — fxOnly 조각만 fx, 나머지('의' 등)는 plainColor 단색.
    // fxOnlyFx — 조각마다 다른 fx(2026-11-04 역사의 주인공: 역사=진홍 불꽃·주인공=금 불꽃). 바깥 fxw-<fx>는 묶음 전체 서체용.
    <span className={`fxw-${def.style.fx}`}>
      {splitByFxOnly(label, def.style.fxOnly).map((seg, i, all) =>
        seg.fx ? (
          <span key={i} className={`fx fx-${def.style.fxOnlyFx?.[all.slice(0, i).filter((x) => x.fx).length] ?? def.style.fx}`}>{seg.text}</span>
        ) : (
          <span key={i} style={{ color: def.style.plainColor ?? '#b8bcc6' }}>{seg.text.replace(/ /g, '\u00a0')}</span>
        ),
      )}
    </span>
  ) : def.style.fx?.startsWith('blade') && def.style.alt ? (
    // 최초 이정표(2026-09-26) — 검기: 칼선이 글자를 가르고 위·아래 두 조각이 흩어지며 한글 ⇄ 한자가 바뀐다(title-fx.css .fx-blade).
    <BladeLabel fx={def.style.fx} ko={label} hj={def.style.alt} />
  ) : def.style.fx && (def.style.alt || def.style.orb) ? (
    // 글자 오른쪽 아이콘(.orb: 달·꽃, 2026-09-22 한가위 칭호). alt가 있으면 두 겹 라벨(.fx-dual) — 한글 위에
    // 한자를 겹쳐 두고 달이 밝아질 때 마스크로 한자가 드러난다(title-fx.css). 정적 모드·reduced-motion은 한글만.
    <span className={`fx fx-${def.style.fx} ${def.style.alt ? 'fx-dual' : 'fx-orb'}`}>
      <span className="ko">{label}</span>
      {def.style.alt ? <span className="hj" aria-hidden>{def.style.alt}</span> : null}
      <i className="orb" aria-hidden />
    </span>
  ) : isXmasGlFx(def.style.fx) || isPatronGlFx(def.style.fx) || isMushinGlFx(def.style.fx) ? (
    // WebGL 칭호(components/TitleGl.tsx) — 크리스마스 2026 5종, 불멸의 화로(글자는 CSS·불길은 뒤 캔버스), 무신(낙뢰마다 무신⇄武神). 정적 모드는 대표 장면 한 장.
    <TitleGl fx={def.style.fx} label={label} still={still} />
  ) : def.style.fx === 'xmnight' ? (
    <XmasNightLabel label={label} />
  ) : def.style.fx && HW_RANK_FX.has(def.style.fx) ? (
    <HalloweenRankLabel fx={def.style.fx} label={label} />
  ) : def.style.fx ? (
    // data-t — 글자 복제 층(::before/::after content:attr)이 필요한 fx(백룡학살자 광택)용. 다른 fx엔 영향 없음.
    <span className={`fx fx-${def.style.fx}`} data-t={label}>
      {def.style.split ? <SplitLabel label={label} /> : label}
      {/* 식지 않는 등불(2027-01-02) — 장비 그림의 검은 고양이 얼굴, 등불이 번질 때 눈이 밝아진다(title-fx.css .fx-p3lamp>.hang). */}
      {def.style.fx === 'p3lamp' ? <i className="hang" aria-hidden /> : null}
    </span>
  ) : def.style.prefix ? (
    // 두 색 라벨(2026-09-01 지역 주인) — 앞부분(지역명)은 지역색, 뒷부분은 style.color.
    <span>
      <span style={{ color: def.style.prefix.color }}>{def.style.prefix.text}</span>
      <span style={styleAttr(def.style)}>{label.slice(def.style.prefix.text.length)}</span>
    </span>
  ) : (
    <span style={styleAttr(def.style)}>{label}</span>
  );

  return (
    <span className={`ttag shrink-0 whitespace-nowrap ${className}${stillCls}`}>
      {def.style.pt ? (
        <span className={`pt pt-${def.style.pt}`}>
          {inner}
          {def.style.pt && Object.hasOwn(PT_PRESETS, def.style.pt) ? <PresetParticles preset={PT_PRESETS[def.style.pt]!} /> : def.style.pc ? <SpreadParticles count={def.style.pc} /> : <Particles />}
        </span>
      ) : (
        inner
      )}
    </span>
  );
}
