/** Distinct Hong Kong mahjong AI opponent personas with reactive Cantonese voice comebacks! */

export interface AiPersona {
  id: string
  name: string
  icon: string
  style: string
  chatReplies: string[]
  slamReplies: string[]
  winTaunts: string[]
}

export const AI_PERSONAS: readonly AiPersona[] = [
  {
    id: 'aggressive',
    name: '喪打阿強',
    icon: '🔥',
    style: '進攻狂魔',
    chatReplies: [
      '急咩啫！一陣出銃俾我唔好喊呀！',
      '講咁多嘢做咩，快啲打隻靚牌過嚟碰啦！',
      '師兄你咁串，陣間自摸清你袋水晶呀！',
      '唔好喺度嘈啦，我聽緊牌㗎喇！',
      '咁多廢話，你估我唔敢食你糊呀？',
    ],
    slamReplies: [
      '哇好驚呀！拍大力啲都唔會摸到好牌㗎！',
      '喂喂喂！拍爛張枱冇得打㗎！',
      '哈哈輸到發脾氣啦？繼續拍啦！',
    ],
    winTaunts: [
      '多謝晒！咁易就食到，拎水晶嚟啦！',
      '哈哈哈！同我鬥快？你未夠班呀！',
      '食糊啦！呢舖真係爽到震！',
    ],
  },
  {
    id: 'defensive',
    name: '鐵壁三姑',
    icon: '🛡️',
    style: '穩陣防守',
    chatReplies: [
      '後生仔唔好咁心急，打牌要講運氣㗎！',
      '哎呀你打啲牌咁險，陣間實出銃㗎！',
      '三姑我行船咁多年，未驚過你呢啲後生仔！',
      '慢慢諗啦，唔好咁快送錢俾我洗呀！',
      '哈哈，你講得愈大聲即係手牌愈爛啦！',
    ],
    slamReplies: [
      '拍爛張枱你要賠㗎！冷靜啲打牌啦後生仔！',
      '嘩嚇死三姑咩！你手牌好唔掂呀？',
      '慢慢嚟啦，拍枱都唔會變番子出嚟㗎！',
    ],
    winTaunts: [
      '承讓承讓，記住過數俾三姑買餸呀！',
      '穩穩陣陣又食一舖，多謝晒！',
      '叫咗你小心啲㗎啦，唔聽老人言！',
    ],
  },
  {
    id: 'big_hand',
    name: '大牌雀聖',
    icon: '👑',
    style: '做大牌專家',
    chatReplies: [
      '哼，燕雀安知鴻鵠之志，我做緊大牌呀！',
      '細糊我唔會食，一食就清你半副身家！',
      '你盡管笑啦，陣間紫金天雷劈落你度就知驚！',
      '睇路呀你，我手上呢副牌連我自己都驚！',
      '唔使催，高手過招爭在呢一隻牌！',
    ],
    slamReplies: [
      '氣急敗壞？證明你感受到我副大牌嘅威壓啦！',
      '拍枱係弱者嘅表現，真正的雀聖只會笑到最後！',
      '震完未呀？輪到我出絕招㗎喇！',
    ],
    winTaunts: [
      '見識下咩叫雀聖級數嘅大牌啦！',
      '完勝！呢啲就係實力嘅差距！',
      '多謝各位贊助水晶，下一局繼續！',
    ],
  },
] as const

/** Map a non-human seat index to one of the 3 distinct AI personas. */
export function personaForSeat(seat: number, humanSeat: number, isTwoPlayer: boolean): AiPersona {
  if (isTwoPlayer) return AI_PERSONAS[2] // 1v1 against 大牌雀聖!
  const rel = (seat - humanSeat + 4) % 4
  if (rel === 1) return AI_PERSONAS[0] // 下家: 喪打阿強
  if (rel === 2) return AI_PERSONAS[2] // 對家: 大牌雀聖
  return AI_PERSONAS[1] // 上家: 鐵壁三姑
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

/** Pick a contextual AI persona comeback when the human sends a quick chat phrase. */
export function pickAiChatReply(
  _humanSeat: number,
  isTwoPlayer: boolean,
  userPhrase: string,
): { persona: AiPersona; text: string; deepMale?: boolean } {
  if (userPhrase.includes('唔好意思又賺一筆')) {
    return {
      persona: AI_PERSONAS[2],
      text: '叻啦叻啦，微臣董超先行告退！',
      deepMale: true,
    }
  }
  const persona = isTwoPlayer ? AI_PERSONAS[2] : pick(AI_PERSONAS)
  if (userPhrase.includes('慢吞吞') || userPhrase.includes('一二一二')) {
    return {
      persona,
      text:
        persona.id === 'aggressive'
          ? '催催催，一陣我食你糊就唔好話我快呀！'
          : persona.id === 'defensive'
            ? '慢工出細貨呀後生仔，唔好急到出銃！'
            : '高手諗牌需要時間，急乜鬼呀！',
    }
  }
  if (userPhrase.includes('奶奶') || userPhrase.includes('低B')) {
    return {
      persona,
      text:
        persona.id === 'aggressive'
          ? '哇你夠膽咁講？呢舖我專登釘死你！'
          : persona.id === 'defensive'
            ? '哎呀把口咁毒，陣間食白果就知味道！'
            : '哼，口水多過茶，牌枱上見真章！',
    }
  }
  return { persona, text: pick(persona.chatReplies) }
}

/** Pick a reactive AI persona line when the human slams the table. */
export function pickAiSlamReply(isTwoPlayer: boolean): { persona: AiPersona; text: string } {
  const persona = isTwoPlayer ? AI_PERSONAS[2] : pick(AI_PERSONAS)
  return { persona, text: pick(persona.slamReplies) }
}

/** Pick a victory taunt when an AI persona wins a hand. */
export function pickAiWinTaunt(seat: number, humanSeat: number, isTwoPlayer: boolean): { persona: AiPersona; text: string } {
  const persona = personaForSeat(seat, humanSeat, isTwoPlayer)
  return { persona, text: pick(persona.winTaunts) }
}
