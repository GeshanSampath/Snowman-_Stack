// Makes dark, grainy camera pictures easier for the hand tracker to read.
// Used only in dim light: in good light the untouched picture works better.

const DARK_BELOW = 70; // average brightness, 0 to 255
const BRIGHT_ABOVE = 90; // the gap stops it from switching back and forth
const TARGET = 110;
const MAX_GAIN = 8;
const CHECK_EVERY_MS = 500;
const BLEND_MS = 65; // how long older frames stay visible in the average

const makeCanvas = (options) => {
  const canvas = document.createElement("canvas");
  return { canvas, ctx: canvas.getContext("2d", options) };
};

export function createLowLightFilter(onChange) {
  const sample = makeCanvas({ willReadFrequently: true });
  sample.canvas.width = 32;
  sample.canvas.height = 24;
  const bright = makeCanvas();
  const average = makeCanvas();
  let brightness = TARGET;
  let dark = false;
  let checkedAt = -Infinity;
  let drawnAt = -Infinity;

  const measure = (source) => {
    sample.ctx.drawImage(source, 0, 0, 32, 24);
    const { data } = sample.ctx.getImageData(0, 0, 32, 24);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
    }
    return sum / (data.length / 4);
  };

  // Returns the picture to give to the hand tracker
  return (source, sourceWidth, sourceHeight, now = performance.now()) => {
    if (now - checkedAt >= CHECK_EVERY_MS) {
      checkedAt = now;
      brightness = measure(source);
      const isDark = brightness < (dark ? BRIGHT_ABOVE : DARK_BELOW);
      if (isDark !== dark) {
        dark = isDark;
        drawnAt = -Infinity;
        onChange?.(dark);
      }
    }
    if (!dark) return source;

    // Half size, which already evens out some of the grain
    const width = Math.round(sourceWidth / 2);
    const height = Math.round(sourceHeight / 2);
    if (average.canvas.width !== width || average.canvas.height !== height) {
      for (const { canvas } of [bright, average]) {
        canvas.width = width;
        canvas.height = height;
      }
      drawnAt = -Infinity;
    }

    // Adding the picture to itself makes it brighter
    const { ctx } = bright;
    ctx.globalCompositeOperation = "copy";
    ctx.globalAlpha = 1;
    ctx.drawImage(source, 0, 0, width, height);
    ctx.globalCompositeOperation = "lighter";
    let extra = Math.min(MAX_GAIN, TARGET / Math.max(brightness, 1)) - 1;
    for (; extra > 0.02; extra -= 1) {
      ctx.globalAlpha = Math.min(1, extra);
      ctx.drawImage(source, 0, 0, width, height);
    }

    // Averaging with the frames before it removes most of the remaining grain
    average.ctx.globalAlpha = 1 - Math.exp(-(now - drawnAt) / BLEND_MS);
    average.ctx.drawImage(bright.canvas, 0, 0);
    drawnAt = now;
    return average.canvas;
  };
}
