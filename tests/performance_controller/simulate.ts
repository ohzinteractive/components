import { FPSCounter } from '../../src/performance_controller/FPSCounter';
import { PerformanceController } from '../../src/performance_controller/PerformanceController';
import type { Graphics } from '../../src/lib/Graphics';
import type { OMath } from '../../src/lib/OMath';
import type { OScreen } from '../../src/lib/OScreen';
import type { Time } from '../../src/lib/Time';

export type Phase = { fps: number; seconds: number };

export type Blur = {
  at: number;       // Seconds from the start
  seconds: number;
  hidden: boolean;  // A hidden tab gets no frames. A visible window without focus still gets them.
};

export type Action = { type: 'dpr'; dpr: number; at: number } | { type: 'feature'; index: number; at: number };

export type Options = {
  phases: Phase[];
  dpr: number;
  start: number;    // Value of Time.elapsed_time on the first frame
  jitter?: number;  // Largest shift of a frame from its ideal moment, as a fraction of the frame
  seed?: number;
  features?: number;
  blurs?: Blur[];
};

export type Result = {
  dpr: number;
  threshold: boolean;
  threshold_changes: boolean[];
  actions: Action[];
  fps_samples: number[];
};

// Same arithmetic as Time in ohzi-core
export class SyntheticTime
{
  elapsed_time = 0;
  delta_time = 0;
  previous_elapsed_time = -1;

  advance_to(elapsed_time: number)
  {
    this.delta_time = this.previous_elapsed_time < 0 ? 0 : elapsed_time - this.previous_elapsed_time;
    this.elapsed_time = elapsed_time;
    this.previous_elapsed_time = elapsed_time;
  }

  as_time()
  {
    return this as unknown as Time;
  }
}

function create_random(seed: number)
{
  let state = seed;

  return () =>
  {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function frame_times({ phases, start, jitter = 0, seed = 1 }: Options)
{
  const random = create_random(seed);
  const times: number[] = [];
  let phase_start = start;

  for (const { fps, seconds } of phases)
  {
    for (let i = 0; i < Math.round(fps * seconds); i++)
    {
      times.push(phase_start + (i + (random() * 2 - 1) * jitter) / fps);
    }
    phase_start += seconds;
  }

  return times;
}

// Runs the real classes on a synthetic clock
export function simulate(options: Options): Result
{
  const { dpr, start, features = 0, blurs = [] } = options;
  const browser_window = Object.assign(new EventTarget(), { devicePixelRatio: dpr });
  globalThis.window = browser_window as unknown as Window & typeof globalThis;

  const time = new SyntheticTime();
  const settings = { dpr };
  const actions: Action[] = [];
  const threshold_changes: boolean[] = [];
  const seconds_running = () => time.elapsed_time - start;

  const omath = { clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) };
  const oscreen = { position: { x: 0, y: 0 }, width: 1920, height: 1080 };
  const graphics = {
    // The controller also calls on_resize when the DPR stays the same
    on_resize: (_entries: ResizeObserverEntry[], new_dpr: number) =>
    {
      const last_dpr = actions.reduce((last, action) => action.type === 'dpr' ? action.dpr : last, dpr);
      if (new_dpr !== last_dpr)
      {
        actions.push({ type: 'dpr', dpr: new_dpr, at: seconds_running() });
      }
    }
  };

  FPSCounter.init(time.as_time());

  const controller = new PerformanceController();
  controller.init(
    omath as unknown as OMath,
    settings,
    graphics as unknown as Graphics,
    time.as_time(),
    oscreen as unknown as OScreen,
    FPSCounter
  );
  controller.add_optional_features(Array.from({ length: features }, (_, index) => ({
    disable_optional_feature: () => actions.push({ type: 'feature', index, at: seconds_running() })
  })));

  const pending_blurs = [...blurs];
  let blur: Blur | undefined = undefined;

  for (const frame_time of frame_times(options))
  {
    const now = frame_time - start;

    if (!blur && pending_blurs.length > 0 && now >= pending_blurs[0].at)
    {
      blur = pending_blurs.shift();
      browser_window.dispatchEvent(new Event('blur'));
    }
    if (blur && now >= blur.at + blur.seconds)
    {
      blur = undefined;
      browser_window.dispatchEvent(new Event('focus'));
    }
    if (blur?.hidden)
    {
      continue;
    }

    const threshold = controller.threshold;
    time.advance_to(frame_time);
    controller.update();

    if (controller.threshold !== threshold)
    {
      threshold_changes.push(controller.threshold);
    }
  }

  return {
    dpr: settings.dpr,
    threshold: controller.threshold,
    threshold_changes,
    actions,
    fps_samples: [...FPSCounter.fps_samples]
  };
}

// The bug depends on where in a second the app starts, so every case runs from many moments
export const START_MOMENTS = 200;

export function simulate_from_every_start(options: Omit<Options, 'start' | 'seed'>, page_second = 5): Result[]
{
  return Array.from({ length: START_MOMENTS }, (_, i) =>
    simulate({ ...options, start: page_second + i / START_MOMENTS, seed: i + 1 }));
}
