import type { LobbyMember } from '@/lib/roomContracts';
import type { PlayerState } from '@/types';

const MEMBER_ROLE_ICONS = ['sword', 'magic', 'shield', 'bow'] as const;
const MEMBER_AVATAR_COLORS = ['#fde68a', '#bae6fd', '#bbf7d0', '#fecdd3'] as const;

/** オンラインの参加メンバーを、バトル画面・開始演出のプレイヤー表示に変換する（回答状態は未回答） */
export function toOnlinePlayers(members: LobbyMember[], uid: string, selfAvatarImage?: string): PlayerState[] {
  return members.map((member, index) => {
    const isSelf = member.uid === uid;
    return {
      id: member.uid,
      name: member.nickname,
      avatarEmoji: isSelf ? 'crest' : MEMBER_ROLE_ICONS[index % MEMBER_ROLE_ICONS.length],
      avatarColor: MEMBER_AVATAR_COLORS[index % MEMBER_AVATAR_COLORS.length],
      avatarImage: isSelf ? selfAvatarImage : undefined,
      isSelf,
      answeredIndex: null,
      answerTimeSec: null,
      lastStamp: null,
      combo: 0,
      score: 0,
    };
  });
}

/** 集合画面で開始演出を再生済みのルームを覚えておくキー（バトル画面で同じ演出を二重に出さない） */
export function raidIntroPlayedKey(roomId: string): string {
  return `raid-intro-played:${roomId}`;
}
