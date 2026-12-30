/**
 * 성탄 보드 화면용 순수 헬퍼 — 칸 그림·태그·설명, 굴림 이벤트 → 기록 한 줄. 서버가 정한 이벤트를 글로 옮기기만 한다.
 */
import {
  BOARD_CARDS,
  BOARD_SOCK_STEP,
  BOARD_TAX,
  type BoardCard,
  type BoardTile,
} from '@/lib/game/christmas/board-config';
import type { BoardEvent } from '@/lib/game/christmas/board-engine';

export const n = (v: number) => v.toLocaleString('ko-KR');

export const BOARD_IMG = (k: string) => `/sprites/christmas/board/${k}.png`;

/** 칸 그림 키(없으면 이모지). */
export function tileIcon(t: BoardTile): { img?: string; emoji?: string } {
  switch (t.kind) {
    case 'gem':
      return { emoji: '💎' };
    case 'box':
      return { emoji: '📦' };
    case 'chim':
      return { img: 'chimney' };
    case 'taxBox':
      return { img: 'tax' };
    default:
      return { img: t.kind };
  }
}

export function tileTag(t: BoardTile, sock: number): string {
  switch (t.kind) {
    case 'start':
      return '출발';
    case 'gem':
    case 'box':
      return n(t.value!);
    case 'tax':
      return `💎${n(t.value!)}`;
    case 'taxBox':
      return `📦${n(t.value!)}`;
    case 'dice':
      return '+1';
    case 'letter':
      return '편지';
    case 'chim':
      return '굴뚝';
    case 'hill':
      return '+3칸';
    case 'nose':
      return '×2';
    case 'gift':
      return '선물';
    case 'sock':
      return n(sock);
  }
}

export function tileInfo(t: BoardTile): { title: string; detail: string } {
  switch (t.kind) {
    case 'start':
      return { title: '출발', detail: '지날 때마다 완주 보상을 받아요' };
    case 'gem':
      return { title: `💎 ${n(t.value!)}`, detail: '멈추면 다이아를 받아요' };
    case 'box':
      return { title: `📦 ${n(t.value!)}`, detail: '멈추면 칸에 적힌 만큼 보급 상자를 받아요' };
    case 'dice':
      return { title: '주사위 +1', detail: '주사위를 하나 받아요' };
    case 'tax':
      return { title: `길드 세금 💎 ${n(BOARD_TAX.gem)}`, detail: '다이아가 길드 세금으로 모여요' };
    case 'taxBox':
      return { title: `길드 세금 📦 ${n(BOARD_TAX.box)}`, detail: '보급 상자가 길드 세금으로 모여요' };
    case 'letter':
      return { title: '산타의 편지', detail: '카드를 한 장 뽑아요' };
    case 'chim':
      return { title: '굴뚝', detail: '앞 굴뚝에 멈추면 뒤 굴뚝으로, 뒤 굴뚝에 멈추면 앞 굴뚝으로 건너가요. 뒤 굴뚝에서 건너가면 출발을 지나 한 바퀴로 쳐요' };
    case 'hill':
      return { title: '눈썰매', detail: '앞으로 3칸 미끄러져요' };
    case 'nose':
      return { title: '순록 질주', detail: '다음 주사위는 두 배로 이동해요' };
    case 'gift':
      return { title: '선물 고르기', detail: '상자 셋 중 하나를 골라요' };
    case 'sock':
      return { title: '양말', detail: `지나갈 때마다 💎 ${BOARD_SOCK_STEP}씩 쌓이고, 딱 멈추면 다 받아요` };
  }
}

export const cardLabel = (c: BoardCard) => BOARD_CARDS.find((x) => x.card === c)?.label ?? '';

/** 산타의 편지 본문 한 줄(12-21 확정 문구) — 카드 이름 아래 손글씨로 쓴다. */
export const LETTER_LINE: Record<BoardCard, string> = {
  double: '다음에 받는 선물은 두 배로 챙겨 줄게요.',
  fwd3: '썰매를 세 칸 더 몰아 줄게요.',
  back2: '앗, 썰매가 두 칸 뒤로 미끄러졌어요.',
  start: '출발 칸까지 단숨에 데려다줄게요.',
  dice: '주사위 하나를 더 넣어 두었어요.',
  sock: '양말 칸에 뭐가 쌓였는지 보러 가요.',
  gift: '선물 칸에서 상자를 골라 보세요.',
  none: '이번 편지엔 안부만 담았어요. 메리 크리스마스!',
};

export type LogPart = { t: string; k: 'lap' | 'tax' | 'card' | 'move' | 'reward' | 'none' };

/** 굴림 한 번 → 기록 한 줄의 조각들. */
export function describeRoll(events: BoardEvent[]): LogPart[] {
  const parts: LogPart[] = [];
  for (const e of events) {
    switch (e.e) {
      case 'die':
        if (e.x2) parts.push({ t: `이동 2배 ${e.n * 2}칸`, k: 'move' });
        break;
      case 'lap':
        // 12-18 전 기록은 완주 보상이 오너먼트(gem 없음)라 금액 없이 적는다(스테이징 옛 기록 호환).
        parts.push({ t: typeof e.gem === 'number' ? `${e.lap}바퀴 완주 💎 +${n(e.gem)}` : `${e.lap}바퀴 완주`, k: 'lap' });
        break;
      case 'mile': {
        const r = [e.diamond ? `💎 +${n(e.diamond)}` : '', e.boxes ? `📦 +${n(e.boxes)}` : '', e.title ? '칭호' : ''].filter(Boolean).join(' ');
        parts.push({ t: `${e.lap}바퀴 보상 ${r}`, k: 'lap' });
        break;
      }
      case 'gain': {
        const x2 = e.x2 ? ' (2배)' : '';
        if (e.kind === 'tax') parts.push({ t: `길드 세금 💎 +${n(e.amount)}${x2}`, k: 'tax' });
        else if (e.kind === 'taxBox') parts.push({ t: `길드 세금 📦 +${n(e.amount)}${x2}`, k: 'tax' });
        else if (e.kind === 'dice') parts.push({ t: `${e.src === 'gift' ? '선물 ' : ''}주사위 +${n(e.amount)}${x2}`, k: 'reward' });
        else {
          const what = e.kind === 'gem' ? '💎' : e.kind === 'box' ? '📦' : '오너먼트';
          const pre = e.src === 'sock' ? '양말 ' : e.src === 'gift' ? '선물 ' : '';
          parts.push({ t: `${pre}${what} +${n(e.amount)}${x2}`, k: 'reward' });
        }
        break;
      }
      case 'card':
        parts.push({ t: `편지: ${cardLabel(e.card)}`, k: e.card === 'none' ? 'none' : 'card' });
        break;
      case 'tile':
        if (e.kind === 'chim') parts.push({ t: '굴뚝', k: 'move' });
        else if (e.kind === 'hill') parts.push({ t: '눈썰매 앞으로 3칸', k: 'move' });
        else if (e.kind === 'nose') parts.push({ t: '다음 이동 2배', k: 'move' });
        break;
      case 'noGuild':
        parts.push({ t: '길드가 없어 세금 못 받음', k: 'none' });
        break;
      default:
        break;
    }
  }
  if (parts.length === 0) parts.push({ t: '아무 일 없음', k: 'none' });
  return parts;
}
