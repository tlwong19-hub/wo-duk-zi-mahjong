import init, { WebEngine } from './wasm/mahjong_web_wasm'

type RpcRequest = {
  id: number
  method:
    | 'meta'
    | 'newGame'
    | 'act'
    | 'step'
    | 'hints'
    | 'review'
    | 'analyzeLive'
    | 'viewForSeat'
    | 'actAsSeat'
    | 'stepAnyBot'
  args: unknown[]
}

let enginePromise: Promise<WebEngine> | null = null

function getEngine(): Promise<WebEngine> {
  if (!enginePromise) {
    enginePromise = init().then(() => new WebEngine())
  }
  return enginePromise
}

self.onmessage = async (event: MessageEvent<RpcRequest>) => {
  const { id, method, args } = event.data
  try {
    const engine = await getEngine()
    let raw: string
    switch (method) {
      case 'meta':
        raw = engine.meta()
        break
      case 'newGame': {
        const [level, seat, rules] = args as [string, number | null, unknown]
        const buf = new Uint32Array(2)
        crypto.getRandomValues(buf)
        const seed = (buf[0] >>> 0) + (buf[1] & 0x1fffff) * 0x100000000
        raw = engine.new_game(JSON.stringify({ level, seat, rules, seed }))
        break
      }
      case 'act': {
        const [gameId, action] = args as [string, number]
        raw = engine.act(gameId, action)
        break
      }
      case 'step': {
        const [gameId] = args as [string]
        raw = engine.step(gameId)
        break
      }
      case 'hints': {
        const [gameId, ms] = args as [string, number]
        raw = engine.hints(gameId, ms)
        break
      }
      case 'review': {
        const [gameId] = args as [string]
        raw = engine.review(gameId)
        break
      }
      case 'analyzeLive': {
        const [req] = args as [unknown]
        raw = engine.analyze_live(JSON.stringify(req))
        break
      }
      case 'viewForSeat': {
        const [gameId, seat] = args as [string, number]
        raw = engine.view_for_seat(gameId, seat)
        break
      }
      case 'actAsSeat': {
        const [gameId, seat, action] = args as [string, number, number]
        raw = engine.act_as_seat(gameId, seat, action)
        break
      }
      case 'stepAnyBot': {
        const [gameId] = args as [string]
        raw = engine.step_any_bot(gameId)
        break
      }
      default:
        throw new Error(`unknown worker method: ${String(method)}`)
    }
    self.postMessage({ id, ok: true, result: JSON.parse(raw) })
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    })
  }
}
