import { Hands } from "@mediapipe/hands";
import { Camera } from "@mediapipe/camera_utils";
import { createHandReader } from "../game/hand";

export function handTrackInit(videoElement, { onPointer, onReady, onError, isActive }) {
  if (!videoElement) return () => {};

  const hands = new Hands({
    locateFile: (file) =>
      `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
  });

  hands.setOptions({
    maxNumHands: 1,
    // The lite model is a 2 MB download instead of 5.5 MB, and much lighter on phones
    modelComplexity: window.matchMedia("(pointer: coarse)").matches ? 0 : 1,
    minDetectionConfidence: 0.6,
    minTrackingConfidence: 0.5,
  });

  const reader = createHandReader();
  let ready = false;
  hands.onResults((results) => {
    // The first result means the camera and the model are both working
    if (!ready) {
      ready = true;
      onReady();
    }

    const landmarks = results.multiHandLandmarks?.[0];
    if (!landmarks) {
      onPointer(null);
      return;
    }

    const { x, y, isPinching } = reader.read(
      landmarks,
      videoElement.videoWidth / videoElement.videoHeight
    );
    onPointer({ x: x * window.innerWidth, y: y * window.innerHeight, isPinching });
  });

  const camera = new Camera(videoElement, {
    onFrame: async () => {
      // One frame loads the model early. After that, rest until the game is being played,
      // so the start screen stays fast on phones
      if (ready && !isActive()) return reader.reset();
      await hands.send({ image: videoElement });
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