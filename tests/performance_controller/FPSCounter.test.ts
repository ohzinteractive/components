import { beforeEach, describe, expect, it } from 'vitest';
import { FPSCounter } from '../../src/performance_controller/FPSCounter';
import { SyntheticTime } from './simulate';

const FPS = 30;

describe('FPSCounter', () =>
{
  let time: SyntheticTime;
  let next_frame: number;

  function start_at(elapsed_time: number)
  {
    time = new SyntheticTime();
    next_frame = elapsed_time;
    FPSCounter.init(time.as_time());
  }

  function run_frame()
  {
    time.advance_to(next_frame);
    FPSCounter.update();
    next_frame += 1 / FPS;
  }

  function run_until(elapsed_time: number)
  {
    while (next_frame < elapsed_time)
    {
      run_frame();
    }
  }

  beforeEach(() =>
  {
    start_at(5.51);
  });

  it('starts with five samples of 60', () =>
  {
    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, 60]);
    expect(FPSCounter.avg).toBe(60);
    expect(FPSCounter.fps).toBe(60);
  });

  it('does not record the second in which counting starts', () =>
  {
    run_until(6.5);

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, 60]);
    expect(FPSCounter.fps).toBe(60);
  });

  it('records whole seconds, oldest first', () =>
  {
    run_until(7.5);

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, FPS]);
    expect(FPSCounter.fps).toBe(FPS);

    run_until(8.5);

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, FPS, FPS]);
    expect(FPSCounter.avg).toBe(48);
  });

  it('does not merge the first two seconds of the page', () =>
  {
    start_at(0.51);
    run_until(1.5);

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, 60]);

    run_until(2.5);

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, FPS]);
  });

  it('does not record a second without frames', () =>
  {
    run_until(5.9);
    next_frame = 7.01;
    run_until(7.5);

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, 60]);
  });

  it('does not record the second in which reset() is called', () =>
  {
    run_until(8.5);
    FPSCounter.reset();

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, 60]);

    run_until(9.5);

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, 60]);

    run_until(10.5);

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, FPS]);
  });

  it('records the second in which reset() is called on its first frame', () =>
  {
    run_until(8);
    run_frame();
    FPSCounter.reset();
    run_until(9.5);

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, FPS]);
  });

  it('keeps waiting for a whole second when reset() is called before the first one', () =>
  {
    run_until(5.8);
    FPSCounter.reset();
    run_until(6.5);

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, 60]);

    run_until(7.5);

    expect(FPSCounter.fps_samples).toEqual([60, 60, 60, 60, FPS]);
  });
});
