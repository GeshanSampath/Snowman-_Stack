// Turns MediaPipe hand landmarks into a pointer: where the hand is and whether it is pinching.

const THUMB_TIP = 4;
const INDEX_TIP = 8;

// Pinch size is compared with the size of the hand, so it works near to and far from the camera.
// The gap between the two values stops the grab from flickering on and off.
const PINCH_CLOSE = 0.38;
const PINCH_OPEN = 0.55;
const OPEN_FRAMES = 2; // one bad camera frame must not drop the piece

// A hand near the edge of the picture is often not recognised,
// so the middle part of the picture covers the whole screen
const EDGE = 0.14;
const stretch = (v) => Math.min(1, Math.max(0, (v - EDGE) / (1 - 2 * EDGE)));

export function createHandReader() {
  let isPinching = false;
  let openFrames = 0;

  return {
    reset() {
      isPinching = false;
      openFrames = 0;
    },

    // aspect: width / height of the camera picture. Returns x and y from 0 to 1
    read(landmarks, aspect) {
      const distance = (a, b) =>
        Math.hypot((landmarks[a].x - landmarks[b].x) * aspect, landmarks[a].y - landmarks[b].y);
      // Palm length or width, whichever is less shortened by the angle of the hand
      const handSize = Math.max(distance(0, 9), distance(5, 17) * 1.3, 0.001);
      const pinch = distance(THUMB_TIP, INDEX_TIP) / handSize;

      if (pinch < PINCH_CLOSE) {
        isPinching = true;
        openFrames = 0;
      } else if (pinch > PINCH_OPEN) {
        openFrames += 1;
        if (openFrames >= OPEN_FRAMES) isPinching = false;
      } else {
        openFrames = 0;
      }

      // Between the two fingertips: this point stays still while the fingers open and close
      const x = (landmarks[THUMB_TIP].x + landmarks[INDEX_TIP].x) / 2;
      const y = (landmarks[THUMB_TIP].y + landmarks[INDEX_TIP].y) / 2;
      return { x: 1 - stretch(x), y: stretch(y), isPinching };
    },
  };
}
