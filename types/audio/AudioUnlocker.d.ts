import type { OS } from '../lib/OS';
interface AudioContextProvider {
    getContext(): globalThis.AudioContext;
}
export declare class AudioUnlocker {
    AudioContext: AudioContextProvider;
    is_unlocked: boolean;
    max_retries: number;
    os: OS;
    retry_count: number;
    unlock_bind: () => Promise<void>;
    constructor(os: OS, audio_context: AudioContextProvider);
    unlock(): Promise<void>;
    setup_visibility_listeners(): void;
    unlock_context(): Promise<void>;
    handle_resume_failure(): void;
    setup_audio_context_listeners(): void;
    remove_listeners(): void;
}
export {};
