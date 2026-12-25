import type { GameVariant, GameView, Rules } from './api'

export interface AndroidLanApi {
  getLocalIp(): string
  startHost(roomName: string, hostName: string, variant: string, maxPlayers: number): string
  updateBeacon(roomName: string, hostName: string, variant: string, players: number, maxPlayers: number): void
  stopHost(): void
  sendToClient(clientId: string, json: string): void
  broadcast(json: string): void
  startScan(): void
  stopScan(): void
}

export interface DiscoveredLanRoom {
  roomName: string
  hostName: string
  variant: GameVariant
  players: number
  maxPlayers: number
  ip: string
  port: number
}

export interface LanSeatInfo {
  seat: number
  name: string
  clientId: string | null // null = Host (seat 0) or AI bot
  isHost: boolean
  isBot: boolean
}

export interface LanStakeOption {
  id: string
  label: string
  desc: string
}

export const LAN_STAKE_PRESETS: Record<GameVariant, LanStakeOption[]> = {
  paomazai: [
    { id: 'pmz_1_2', label: '1蚊 / 2蚊', desc: '出銃$2・自摸每家$2・加槓$1' },
    { id: 'pmz_5_10', label: '5蚊 / 10蚊', desc: '出銃$10・自摸每家$10・加槓$5' },
    { id: 'pmz_10_20', label: '10蚊 / 20蚊', desc: '出銃$20・自摸每家$20・加槓$10' },
    { id: 'pmz_20_40', label: '20蚊 / 40蚊', desc: '出銃$40・自摸每家$40・加槓$20' },
  ],
  hk: [
    { id: 'hk_25', label: '二五雞 (8番$32)', desc: '3番$4 → 8番封頂$32' },
    { id: 'hk_8_64', label: '8番 64', desc: '3番$8 → 8番封頂$64' },
    { id: 'hk_10_128', label: '10番 128', desc: '3番$8 → 10番封頂$128' },
    { id: 'hk_10_256', label: '10番 256', desc: '3番$16 → 10番封頂$256' },
  ],
  two_player: [
    { id: 'tp_25', label: '二五雞 (8番$32)', desc: '3番$4 → 8番封頂$32' },
    { id: 'tp_8_64', label: '8番 64', desc: '3番$8 → 8番封頂$64' },
    { id: 'tp_10_128', label: '10番 128', desc: '3番$8 → 10番封頂$128' },
    { id: 'tp_10_256', label: '10番 256', desc: '3番$16 → 10番封頂$256' },
  ],
  taiwan: [
    { id: 'tw_30_10', label: '30 / 10', desc: '底$30・每台$10' },
    { id: 'tw_50_20', label: '50 / 20', desc: '底$50・每台$20' },
    { id: 'tw_100_20', label: '100 / 20', desc: '底$100・每台$20' },
    { id: 'tw_200_50', label: '200 / 50', desc: '底$200・每台$50' },
  ],
  riichi: [
    { id: 'jp_1', label: '點1 (千點$1)', desc: '滿貫$8・役滿$32' },
    { id: 'jp_2', label: '點2 (千點$2)', desc: '滿貫$16・役滿$64' },
    { id: 'jp_5', label: '點5 (千點$5)', desc: '滿貫$40・役滿$160' },
    { id: 'jp_10', label: '點10 (千點$10)', desc: '滿貫$80・役滿$320' },
  ],
}

export interface LanRoomState {
  roomName: string
  variant: GameVariant
  stakeLabel: string
  maxPlayers: number
  started: boolean
  seats: LanSeatInfo[]
}

export type ThrowablePropId = 'tomato' | 'rose' | 'cash' | 'lemon_tea'

export type LanTableEvent =
  | { kind: 'chat'; seat: number; senderName: string; text: string; id: number }
  | { kind: 'slam'; seat: number; senderName: string; slamFx?: import('./shop').SlamFxSkin; id: number }
  | {
      kind: 'prop'
      prop: ThrowablePropId
      fromSeat: number
      toSeat: number
      senderName: string
      targetName: string
      id: number
    }

export interface LanSession {
  role: 'host' | 'guest'
  mySeat: number
  roomName: string
  stakeLabel: string
  seatNames: string[]
  /** Send an action code to the authoritative engine (Host local or Guest via WS). */
  sendAction: (action: number) => Promise<void>
  /** Broadcast a quick chat phrase (with voice) to everyone in the room. */
  sendChat: (text: string) => void
  /** Broadcast a table slam shake + SFX (with equipped SlamFxSkin) to everyone in the room. */
  sendSlam: (slamFx?: import('./shop').SlamFxSkin) => void
  /** Online-only: throw an interactive prop (50 Online crystals) at a target seat. */
  sendThrowProp?: (prop: ThrowablePropId, targetSeat: number) => void
  /** Host can deal the next hand for everyone. */
  nextHand?: () => Promise<void>
  /** Leave / close the LAN room. */
  leave: () => void
}

declare global {
  interface Window {
    AndroidLan?: AndroidLanApi
    __onLanServerMsg?: (clientId: string, message: string) => void
    __onLanClientLeft?: (clientId: string) => void
    __onLanRooms?: (roomsJson: string) => void
  }
}

export function hasAndroidLan(): boolean {
  return typeof window !== 'undefined' && typeof window.AndroidLan !== 'undefined'
}

export function buildLanRules(variant: GameVariant): Rules {
  if (variant === 'paomazai') {
    return {
      variant: 'paomazai',
      flowers: false,
      min_faan: 0,
      faan_cap: 10,
      payout: 'half_spicy',
      multiple_winners: 'all',
      twelve_tile_liability: false,
      prevailing_wind: 0,
      allow_chow: false,
      horse_mode: 'per_kong',
    }
  }
  if (variant === 'taiwan') {
    return {
      variant: 'taiwan',
      flowers: true,
      min_faan: 0,
      faan_cap: 16,
      payout: 'half_spicy',
      multiple_winners: 'all',
      twelve_tile_liability: false,
      prevailing_wind: 0,
      allow_chow: true,
    }
  }
  if (variant === 'two_player') {
    return {
      variant: 'two_player',
      flowers: false,
      min_faan: 3,
      faan_cap: 13,
      payout: 'half_spicy',
      multiple_winners: 'all',
      twelve_tile_liability: false,
      prevailing_wind: 0,
      allow_chow: true,
    }
  }
  if (variant === 'riichi') {
    return {
      variant: 'riichi',
      flowers: false,
      min_faan: 1,
      faan_cap: 13,
      payout: 'half_spicy',
      multiple_winners: 'all',
      twelve_tile_liability: false,
      prevailing_wind: 0,
      allow_chow: true,
    }
  }
  return {
    variant: 'hk',
    flowers: true,
    min_faan: 3,
    faan_cap: 13,
    payout: 'half_spicy',
    multiple_winners: 'all',
    twelve_tile_liability: true,
    prevailing_wind: 0,
    allow_chow: true,
  }
}

export function variantChineseName(v: GameVariant): string {
  switch (v) {
    case 'paomazai':
      return '跑馬仔（碰槓）'
    case 'taiwan':
      return '台灣 16 張'
    case 'two_player':
      return '二人麻雀（1v1）'
    case 'riichi':
      return '日本麻雀（立直）'
    default:
      return '香港 13 張'
  }
}

export type LanWireMsg =
  | { type: 'join'; name: string }
  | { type: 'welcome'; seat: number; room: LanRoomState }
  | { type: 'room'; room: LanRoomState }
  | { type: 'view'; view: GameView; seatNames: string[] }
  | { type: 'action'; action: number }
  | { type: 'chat'; seat?: number; senderName?: string; text: string }
  | { type: 'slam'; seat?: number; senderName?: string; slamFx?: import('./shop').SlamFxSkin }
  | { type: 'error'; message: string }
