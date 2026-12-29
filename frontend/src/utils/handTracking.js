import { Hands } from "@mediapipe/hands";
import { Camera } from "@mediapipe/camera_utils";

export function handTrackInit(videoElement, { onPointer, onReady, onError }) {
  if (!videoElement) return () => {};

  const hands = new Hands({
    locateFile: (file) =>
      `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
  });

  hands.setOptions({
    maxNumHands: 1,
    // The lite model is a 2 MB download instead of 5.5 MB, and much lighter on phones
    modelComplexity: window.matchMedia("(pointer: coarse)").matches ? 0 : 1,
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.7,
  });

  let ready = false;
  hands.onResults((results) => {
    // The first result means the camera and the model are both working
    if (!ready) {
      ready = true;
      onReady();
    }

    if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
      onPointer(null);
      return;
    }

    const lm = results.multiHandLandmarks[0];
    const indexTip = lm[8];
    const thumbTip = lm[4];

    // Convert to screen coordinates (mirror horizontal)
    const x = (1 - indexTip.x) * window.innerWidth;
    const y = indexTip.y * window.innerHeight;

    // Pinch detection
    const dx = indexTip.x - thumbTip.x;
    const dy = indexTip.y - thumbTip.y;
    const pinchDistance = Math.hypot(dx, dy);
    
    // Threshold for pinch (grab)
    const isPinching = pinchDistance < 0.1; 

    onPointer({ x, y, isPinching });
  });

  const camera = new Camera(videoElement, {
    onFrame: async () => {
      if (videoElement) await hands.send({ image: videoElement });
    },
    width: 640,
    height: 480,
  });

  let stopped = false;
  camera.start().catch((error) => {
    console.error(error);
    if (!stopped) onError();
  });

  return () => {
    stopped = true;
    camera.stop();
  };
}