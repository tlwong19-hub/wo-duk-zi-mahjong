/* tslint:disable */
/* eslint-disable */

export class WebEngine {
    free(): void;
    [Symbol.dispose](): void;
    act(id: string, action: number): string;
    act_as_seat(id: string, seat: number, action: number): string;
    analyze_live(req_json: string): string;
    hints(id: string, ms: number): string;
    meta(): string;
    constructor();
    new_game(req_json: string): string;
    review(id: string): string;
    step(id: string): string;
    step_any_bot(id: string): string;
    view_for_seat(id: string, seat: number): string;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_webengine_free: (a: number, b: number) => void;
    readonly webengine_act: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly webengine_act_as_seat: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly webengine_analyze_live: (a: number, b: number, c: number) => [number, number, number, number];
    readonly webengine_hints: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly webengine_meta: (a: number) => [number, number];
    readonly webengine_new: () => number;
    readonly webengine_new_game: (a: number, b: number, c: number) => [number, number, number, number];
    readonly webengine_review: (a: number, b: number, c: number) => [number, number, number, number];
    readonly webengine_step: (a: number, b: number, c: number) => [number, number, number, number];
    readonly webengine_step_any_bot: (a: number, b: number, c: number) => [number, number, number, number];
    readonly webengine_view_for_seat: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
