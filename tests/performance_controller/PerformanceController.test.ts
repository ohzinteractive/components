import { describe, expect, it } from 'vitest';
import type { Action, Result } from './simulate';
import { simulate, simulate_from_every_start, START_MOMENTS } from './simulate';

const SECONDS = 90;
const JITTERS = [0, 0.2];
const DPRS = [2, 3];

// [fps, jitter, dpr]
function combine(fps_list: number[], jitters = JITTERS, dprs = DPRS): [number, number, number][]
{
  return fps_list.flatMap(fps => jitters.flatMap(jitter => dprs.map((dpr): [number, number, number] => [fps, jitter, dpr])));
}

function dpr_values(result: Result)
{
  return result.actions.flatMap(action => action.type === 'dpr' ? [action.dpr] : []);
}

function lowers_dpr(result: Result, dpr: number)
{
  return dpr_values(result).some((value, i, values) => value < (i === 0 ? dpr : values[i - 1]));
}

// Counts of runs, so that a failure shows how many start moments are affected
function count_runs(results: Result[], dpr: number)
{
  return {
    locked: results.filter(result => result.threshold).length,
    lowered: results.filter(result => lowers_dpr(result, dpr)).length,
    at_max_dpr: results.filter(result => result.dpr === dpr * 1.25).length
  };
}

const ALL_GOOD = { locked: 0, lowered: 0, at_max_dpr: START_MOMENTS };

function without_time(actions: Action[])
{
  return actions.map(action => action.type === 'dpr' ? `dpr ${action.dpr}` : `feature ${action.index}`);
}

describe('PerformanceController at a steady 60 Hz', () =>
{
  it.each(combine([60, 59.94]))('raises the DPR to the maximum at %d FPS, jitter %d, DPR %d', (fps, jitter, dpr) =>
  {
    const results = simulate_from_every_start({ phases: [{ fps, seconds: SECONDS }], jitter, dpr });

    expect(count_runs(results, dpr)).toEqual(ALL_GOOD);
  });

  it.each(combine([60, 59.94]))('does the same from the first second of the page at %d FPS, jitter %d, DPR %d', (fps, jitter, dpr) =>
  {
    const results = simulate_from_every_start({ phases: [{ fps, seconds: SECONDS }], jitter, dpr }, 0);

    expect(count_runs(results, dpr)).toEqual(ALL_GOOD);
  });
});

describe('PerformanceController after losing and regaining focus', () =>
{
  // Before the first check, and once the DPR is at its maximum
  const blur_moments = [0.7, 20.4];

  describe.each([
    ['a hidden tab', true],
    ['a visible window', false]
  ])('in %s', (_, hidden) =>
  {
    it.each(combine([60, 59.94]))('raises the DPR to the maximum at %d FPS, jitter %d, DPR %d', (fps, jitter, dpr) =>
    {
      for (const seconds of [0.3, 3.35])
      {
        const blurs = blur_moments.map(at => ({ at, seconds, hidden }));
        const results = simulate_from_every_start({ phases: [{ fps, seconds: SECONDS }], jitter, dpr, blurs });

        expect(count_runs(results, dpr)).toEqual(ALL_GOOD);
      }
    });

    it('discards the interrupted second and keeps the other samples', () =>
    {
      const results = simulate_from_every_start({
        phases: [{ fps: 120, seconds: 15 }],
        dpr: 2,
        blurs: [{ at: 10.4, seconds: 2.3, hidden }]
      });

      for (const { fps_samples } of results)
      {
        // Without jitter, rounding can still move one frame to the next second
        expect(Math.min(...fps_samples)).toBeGreaterThanOrEqual(119);
        expect(Math.max(...fps_samples)).toBeLessThanOrEqual(121);
      }
    });
  });
});

describe('PerformanceController at a steady 120 Hz', () =>
{
  it.each(combine([120]))('raises the DPR after each 2-second window at %d FPS, jitter %d, DPR %d', (fps, jitter, dpr) =>
  {
    const results = simulate_from_every_start({ phases: [{ fps, seconds: SECONDS }], jitter, dpr });

    expect(count_runs(results, dpr)).toEqual(ALL_GOOD);

    for (const { actions } of results)
    {
      expect(actions.length).toBe(dpr);
      actions.forEach(({ at }, i) =>
      {
        expect(at).toBeGreaterThan(2 * (i + 1));
        expect(at).toBeLessThan(2 * (i + 1) + 0.1);
      });
    }
  });
});

describe('PerformanceController between 30 and 60 FPS', () =>
{
  it.each(combine([45, 49, 50, 52.5, 55, 57, 57.9]))('lowers the DPR once and sets the threshold at %d FPS, jitter %d, DPR %d', (fps, jitter, dpr) =>
  {
    const results = simulate_from_every_start({ phases: [{ fps, seconds: SECONDS }], jitter, dpr });

    for (const result of results)
    {
      expect(without_time(result.actions)).toEqual([`dpr ${dpr - 0.25}`]);
      expect(result.threshold_changes).toEqual([true]);
    }
  });

  it.each([45, 57])('leaves a DPR of 1 alone at %d FPS', (fps) =>
  {
    const results = simulate_from_every_start({ phases: [{ fps, seconds: SECONDS }], dpr: 1 });

    for (const result of results)
    {
      expect(result.actions).toEqual([]);
      expect(result.threshold).toBe(false);
    }
  });

  it.each([31, 45])('does not disable features at %d FPS', (fps) =>
  {
    const results = simulate_from_every_start({ phases: [{ fps, seconds: SECONDS }], dpr: 2, features: 2 });

    for (const result of results)
    {
      expect(without_time(result.actions)).toEqual(['dpr 1.75']);
    }
  });

  it.each([[58.1, 0], [58.1, 0.2], [59, 0]])('neither raises nor lowers the DPR at %d FPS, jitter %d', (fps, jitter) =>
  {
    const results = simulate_from_every_start({ phases: [{ fps, seconds: SECONDS }], jitter, dpr: 2 });

    for (const result of results)
    {
      expect(result.actions).toEqual([]);
      expect(result.threshold).toBe(false);
    }
  });
});

describe('PerformanceController below 30 FPS', () =>
{
  it.each(combine([10, 20, 29], JITTERS, [1]))('disables the features first, then lowers the DPR to 0.75 at %d FPS, jitter %d, DPR %d', (fps, jitter, dpr) =>
  {
    const results = simulate_from_every_start({ phases: [{ fps, seconds: SECONDS }], jitter, dpr, features: 2 });

    for (const result of results)
    {
      expect(without_time(result.actions)).toEqual(['feature 0', 'feature 1', 'dpr 0.75']);
      expect(result.threshold).toBe(false);
    }
  });

  // The average goes through the 30-60 range on its way down, which causes the first reduction
  it.each([20, 29])('goes down to 0.75 in steps of 0.25 from a DPR of 2 at %d FPS', (fps) =>
  {
    const results = simulate_from_every_start({ phases: [{ fps, seconds: SECONDS }], dpr: 2, features: 2 });

    for (const result of results)
    {
      expect(without_time(result.actions)).toEqual([
        'dpr 1.75', 'feature 0', 'feature 1', 'dpr 1.5', 'dpr 1.25', 'dpr 1', 'dpr 0.75'
      ]);
      expect(result.threshold_changes).toEqual([true]);
    }
  });
});

describe('PerformanceController threshold', () =>
{
  it('is never cleared, and the DPR never goes up again', () =>
  {
    const results = simulate_from_every_start({
      phases: [{ fps: 50, seconds: 10 }, { fps: 120, seconds: 60 }],
      dpr: 2,
      blurs: [{ at: 30.4, seconds: 1.3, hidden: true }]
    });

    for (const result of results)
    {
      expect(without_time(result.actions)).toEqual(['dpr 1.75']);
      expect(result.threshold_changes).toEqual([true]);
    }
  });

  it('stays set while the DPR goes down below 30 FPS', () =>
  {
    const result = simulate({
      phases: [{ fps: 50, seconds: 10 }, { fps: 20, seconds: 12 }, { fps: 60, seconds: 60 }],
      dpr: 2,
      start: 5.37
    });

    expect(result.dpr).toBeLessThan(1.75);
    expect(dpr_values(result)).toEqual([...dpr_values(result)].sort((a, b) => b - a));
    expect(result.threshold_changes).toEqual([true]);
  });
});
