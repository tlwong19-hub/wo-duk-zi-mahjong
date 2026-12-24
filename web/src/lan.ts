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

export interface LanRoomState {
  roomName: string
  variant: GameVariant
  maxPlayers: number
  started: boolean
  seats: LanSeatInfo[]
}

export interface LanSession {
  role: 'host' | 'guest'
  mySeat: number
  roomName: string
  seatNames: string[]
  /** Send an action code to the authoritative engine (Host local or Guest via WS). */
  sendAction: (action: number) => Promise<void>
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
  return {
    variant: 'hk',
    flowers: true,
    min_faan: 3,
    faan_cap: 10,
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
  | { type: 'error'; message: string }
