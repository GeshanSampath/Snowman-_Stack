import { Hands } from "@mediapipe/hands";
import { cameraProblem } from "../game/cameraHelp";
import { createHandReader } from "../game/hand";
import { createLowLightFilter } from "../game/lowLight";

async function openCamera() {
  const size = { width: 640, height: 480 };
  try {
    return await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", ...size } });
  } catch (error) {
    // Some cameras refuse a certain size, so let the camera choose before giving up
    if (cameraProblem(error) !== "busy") throw error;
    return navigator.mediaDevices.getUserMedia({ video: true });
  }
}

// onError gets the name of the problem, see cameraHelp.js
export function handTrackInit(videoElement, { onPointer, onReady, onError, onDark, isActive }) {
  if (!videoElement) return () => {};

  const hands = new Hands({
    locateFile: (file) =>
      `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
  });

  hands.setOptions({
    maxNumHands: 1,
    // The lite model is a 2 MB download instead of 5.5 MB, and much lighter on phones
    modelComplexity: window.matchMedia("(pointer: coarse)").matches ? 0 : 1,
    // Low enough to find hands in dim light and with simple cameras
    minDetectionConfidence: 0.4,
    minTrackingConfidence: 0.5,
  });

  const reader = createHandReader();
  const prepare = createLowLightFilter(onDark);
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

  let stopped = false;
  let stream = null;
  let frameId = 0;

  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frameId);
    stream?.getTracks().forEach((track) => track.stop());
  };
  const fail = (problem, error) => {
    if (stopped) return;
    console.error(error);
    stop();
    onError(problem);
  };

  let lastTime = -1;
  const onFrame = async () => {
    // One frame loads the model early. After that, rest until the game is being played,
    // so the start screen stays fast on phones
    if (ready && !isActive()) {
      reader.reset();
    } else if (videoElement.readyState >= 2 && videoElement.currentTime !== lastTime) {
      lastTime = videoElement.currentTime;
      try {
        const { videoWidth, videoHeight } = videoElement;
        await hands.send({ image: prepare(videoElement, videoWidth, videoHeight) });
      } catch (error) {
        fail("tracking", error);
      }
    }
    if (!stopped) frameId = requestAnimationFrame(onFrame);
  };

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      fail("unsupported", new Error("This browser has no camera support"));
      return;
    }
    try {
      stream = await openCamera();
      if (stopped) return stop();
      // The camera was unplugged, or access was taken away
      stream.getVideoTracks()[0].addEventListener("ended", () => fail("busy", new Error("The camera stopped")));
      videoElement.srcObject = stream;
      await videoElement.play();
    } catch (error) {
      fail(cameraProblem(error), error);
      return;
    }
    if (!stopped) onFrame();
  };
  start();

  return stop;
}
