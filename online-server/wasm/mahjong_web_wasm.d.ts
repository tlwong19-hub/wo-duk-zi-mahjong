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
