import type { BossAiId } from './shop'

/** Distinct Hong Kong mahjong AI opponent personas + 3 unlockable Hidden Boss AIs! */

export interface AiPersona {
  id: string
  name: string
  icon: string
  style: string
  deepMale?: boolean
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
      '師兄你咁串，陣間自摸清你袋鑽石呀！',
      '唔好喺度嘈啦，我聽緊牌㗎喇！',
      '咁多廢話，你估我唔敢食你糊呀？',
    ],
    slamReplies: [
      '哇好驚呀！拍大力啲都唔會摸到好牌㗎！',
      '喂喂喂！拍爛張枱冇得打㗎！',
      '哈哈輸到發脾氣啦？繼續拍啦！',
    ],
    winTaunts: [
      '多謝晒！咁易就食到，拎鑽石嚟啦！',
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
      '多謝各位贊助鑽石，下一局繼續！',
    ],
  },
] as const

export const BOSS_PERSONAS: Record<Exclude<BossAiId, 'default'>, AiPersona> = {
  landlady: {
    id: 'landlady',
    name: '包租婆',
    icon: '👵',
    style: '獅吼功 Boss',
    chatReplies: [
      '收聲啦！唔交租仲喺度講廢話，快啲打牌呀！',
      '你再嘈我加你三成租㗎！快手啲！',
      '邊個喺度大呼小叫？想食我一記獅吼功呀？',
    ],
    slamReplies: [
      '好大膽！敢拍爛我張麻雀枱？即刻賠錢呀！',
      '你拍多下試下！連按金都扣埋你呀！',
    ],
    winTaunts: [
      '哈哈哈！今個月啲租有着落啦，多謝晒！',
      '食糊！快啲找數，唔好諗住走數呀！',
    ],
  },
  assassin: {
    id: 'assassin',
    name: '暗影刺客',
    icon: '🥷',
    style: '冷血 Boss',
    deepMale: true,
    chatReplies: [
      '你嘅破綻，我已經睇穿晒。',
      '講太多嘢，只會暴露你嘅手牌。',
      '靜啲。你下一隻打乜，我已經知道。',
    ],
    slamReplies: [
      '無謂嘅掙扎。你已經輸咗。',
      '憤怒只會令你更快出銃。',
    ],
    winTaunts: [
      '一擊必殺。多謝承讓。',
      '任務完成，收走你嘅鑽石。',
    ],
  },
  god: {
    id: 'god',
    name: '賭神高進',
    icon: '🕶️',
    style: '神話 Boss',
    deepMale: true,
    chatReplies: [
      '俾塊朱古力我，呢舖我已經睇透晒你副牌！',
      '後生仔，你摸隻牌個微表情已經出賣咗你。',
      '喺賭神面前演戲，你仲未夠班！',
    ],
    slamReplies: [
      '冷靜啲，真正嘅高手係唔會拍枱㗎。',
      '你拍枱嗰陣隻手震咗一下，你叫緊單吊呀？',
    ],
    winTaunts: [
      '唔好意思，呢舖係我計好晒嘅。',
      '承讓晒！記得買多排朱古力請我食！',
    ],
  },
}

/** Map a non-human seat index to an AI persona (replacing seat across with equipped Boss AI!). */
export function personaForSeat(
  seat: number,
  humanSeat: number,
  isTwoPlayer: boolean,
  equippedBoss: BossAiId = 'default',
): AiPersona {
  const acrossPersona = equippedBoss !== 'default' ? BOSS_PERSONAS[equippedBoss] : AI_PERSONAS[2]
  if (isTwoPlayer) return acrossPersona
  const rel = (seat - humanSeat + 4) % 4
  if (rel === 1) return AI_PERSONAS[0]
  if (rel === 2) return acrossPersona
  return AI_PERSONAS[1]
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

/** Pick a contextual AI persona comeback when the human sends a quick chat phrase. */
export function pickAiChatReply(
  _humanSeat: number,
  isTwoPlayer: boolean,
  userPhrase: string,
  equippedBoss: BossAiId = 'default',
): { persona: AiPersona; text: string; deepMale?: boolean } {
  const acrossPersona = equippedBoss !== 'default' ? BOSS_PERSONAS[equippedBoss] : AI_PERSONAS[2]
  const pool = isTwoPlayer ? [acrossPersona] : [AI_PERSONAS[0], AI_PERSONAS[1], acrossPersona]
  const persona = pick(pool)

  if (userPhrase.includes('幾十萬上落') || userPhrase.includes('講耶穌') || userPhrase.includes('公關')) {
    return {
      persona,
      text: '哇睇港產片睇上腦呀？陣間贏埋你條底褲呀！',
      deepMale: persona.deepMale,
    }
  }
  if (userPhrase.includes('冇錢') || userPhrase.includes('你哋找數') || userPhrase.includes('數錢')) {
    return {
      persona,
      text: '咁豪爽呀？好呀，陣間我食爆棚你找數呀！',
      deepMale: persona.deepMale,
    }
  }
  if (userPhrase.includes('嬲豬')) {
    return {
      persona,
      text:
        persona.id === 'aggressive'
          ? '唔好嬲豬？你再咁唔小心我拍爛張枱㗎！'
          : persona.id === 'defensive'
            ? '哎呀小妹妹真係運氣好，下次姨姨唔會再放生你！'
            : '哼，運氣贏一鋪啫，下一鋪本座用大牌教你做人！',
      deepMale: persona.deepMale,
    }
  }
  if (userPhrase.includes('面膜')) {
    return {
      persona,
      text:
        persona.id === 'aggressive'
          ? '敷面膜咁貪靚呀？打完呢隻就送你食出銃補一補！'
          : persona.id === 'defensive'
            ? '慢慢諗先唔會輸錢㗎妹妹仔，敷多塊眼膜等下啦！'
            : '優雅嘅高手出牌前都要深思熟慮，你敷多陣啦！',
      deepMale: persona.deepMale,
    }
  }
  if (userPhrase.includes('唔捨得打')) {
    return {
      persona,
      text:
        persona.id === 'aggressive'
          ? '咪留住攬過世啦！打落嚟俾我碰咗佢仲實際！'
          : persona.id === 'defensive'
            ? '好牌梗係要自己留住啦，千祈唔好隨便送人呀！'
            : '唔捨得打？正合我意，我就鍾意自摸唔使靠你！',
      deepMale: persona.deepMale,
    }
  }
  if (userPhrase.includes('聖誕快樂')) {
    return {
      persona,
      text:
        persona.id === 'aggressive'
          ? '聖誕快樂？今日唔派禮物，派隻紅中俾你碰算唔算？'
          : persona.id === 'defensive'
            ? '聖誕快樂呀！大家開開心心打牌，千祈唔好派大牌！'
            : '聖誕快樂！今晚贏咗水晶請大家飲熱朱古力！',
      deepMale: persona.deepMale,
    }
  }
  if (userPhrase.includes('火雞脾')) {
    return {
      persona,
      text:
        persona.id === 'aggressive'
          ? '火雞脾留返畀你食啦，我今日想食大三元！'
          : persona.id === 'defensive'
            ? '哇講到我都肚餓啦，不過打牌唔好放生我呀！'
            : '食火雞脾都要加多啲 gravy，食糊都要加多幾番！',
      deepMale: persona.deepMale,
    }
  }
  if (userPhrase.includes('聖誕老人')) {
    return {
      persona,
      text:
        persona.id === 'aggressive'
          ? '聖誕老人？佢騎鹿嚟都唔夠我摸牌咁快！'
          : persona.id === 'defensive'
            ? '許個願啦，希望聖誕老人派隻絕章俾我自摸！'
            : '叮叮噹！聖誕老人話今局個冠軍係本座嘅！',
      deepMale: persona.deepMale,
    }
  }
  if (userPhrase.includes('領域') || userPhrase.includes('凡人') || userPhrase.includes('寫咗你個名')) {
    return {
      persona,
      text: '收皮啦中二病！陣間一隻絕章卡死你呀！',
      deepMale: persona.deepMale,
    }
  }
  if (userPhrase.includes('雀館就打烊') || userPhrase.includes('摸到甩色') || userPhrase.includes('三姑六婆')) {
    return {
      persona,
      text:
        persona.id === 'aggressive'
          ? '打烊？我仲要贏多十鋪先返屋企呀！'
          : persona.id === 'defensive'
            ? '哎呀你把口咁臭，陣間摸唔到牌唔好喊呀！'
            : '雀館老鬼都係靠實力講嘢，咪淨係喺度吹水！',
      deepMale: persona.deepMale,
    }
  }
  if (userPhrase.includes('凍檸茶') || userPhrase.includes('菠蘿油') || userPhrase.includes('茶都涼晒')) {
    return {
      persona,
      text:
        persona.id === 'aggressive'
          ? '伙記！幫呢位師兄加底出銃套餐，唔該！'
          : persona.id === 'defensive'
            ? '飲啖凍檸茶降下火先啦，陣間輸到面青呀！'
            : '菠蘿油我就照食，不過呢局個糊都係我食！',
      deepMale: persona.deepMale,
    }
  }
  if (userPhrase.includes('慢吞吞') || userPhrase.includes('一二一二')) {
    return {
      persona,
      text:
        persona.id === 'aggressive'
          ? '催催催，一陣我食你糊就唔好話我快呀！'
          : persona.id === 'defensive'
            ? '慢工出細貨呀後生仔，唔好急到出銃！'
            : '高手諗牌需要時間，急乜鬼呀！',
      deepMale: persona.deepMale,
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
      deepMale: persona.deepMale,
    }
  }
  return { persona, text: pick(persona.chatReplies), deepMale: persona.deepMale }
}

/** Pick a reactive AI persona line when the human slams the table. */
export function pickAiSlamReply(
  isTwoPlayer: boolean,
  equippedBoss: BossAiId = 'default',
): { persona: AiPersona; text: string; deepMale?: boolean } {
  const acrossPersona = equippedBoss !== 'default' ? BOSS_PERSONAS[equippedBoss] : AI_PERSONAS[2]
  const persona = isTwoPlayer ? acrossPersona : pick([AI_PERSONAS[0], AI_PERSONAS[1], acrossPersona])
  return { persona, text: pick(persona.slamReplies), deepMale: persona.deepMale }
}

/** Pick a victory taunt when an AI persona wins a hand. */
export function pickAiWinTaunt(
  seat: number,
  humanSeat: number,
  isTwoPlayer: boolean,
  equippedBoss: BossAiId = 'default',
): { persona: AiPersona; text: string; deepMale?: boolean } {
  const persona = personaForSeat(seat, humanSeat, isTwoPlayer, equippedBoss)
  return { persona, text: pick(persona.winTaunts), deepMale: persona.deepMale }
}
