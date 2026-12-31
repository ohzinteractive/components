import type { Time } from "../lib/Time";

class FPSCounter
{
  count: number;
  fps: number;
  fps_samples: number[];
  last_loop: number | undefined;
  time: Time;
  total: number;

  constructor()
  {
  }

  init(time: Time)
  {
    this.time = time;

    this.last_loop = undefined;
    this.count = 1;
    this.total = 1;
    this.fps = 60;

    this.fps_samples = [60, 60, 60, 60, 60];
  }

  update()
  {
    this.count_fps();
  }

  count_fps()
  {
    const current_loop = Math.floor(this.time.elapsed_time);

    if (this.last_loop === undefined)
    {
      // Counting can start in the middle of a second, so it waits for the next whole one
      this.last_loop = current_loop + 1;
      this.count = 0;
    }

    if (this.last_loop < current_loop)
    {
      // The count is 0 if the app stalled during the whole second it was waiting for
      if (this.count > 0)
      {
        this.fps = this.count;

        this.fps_samples.shift();
        this.fps_samples.push(this.fps);
      }

      this.count = 1;
      this.last_loop = current_loop;
    }
    else
    {
      if (this.last_loop === current_loop)
      {
        this.count += 1;
      }

      this.total += 1;
    }
  }

  get avg()
  {
    let fpss = 0;

    for (let i = 0; i < this.fps_samples.length; i++)
    {
      fpss += this.fps_samples[i];
    }

    return fpss / this.fps_samples.length;
  }

  reset()
  {
    // On its first frame, the current second can still be counted whole
    if (this.count > 1)
    {
      this.last_loop = undefined;
    }

    this.fps = 60;

    this.fps_samples = [60, 60, 60, 60, 60];
  }
}

const fps_counter = new FPSCounter();
export { fps_counter as FPSCounter };
