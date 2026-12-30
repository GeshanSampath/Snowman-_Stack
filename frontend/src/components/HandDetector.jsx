import React, { useEffect, useRef } from "react";
import { handTrackInit } from "../utils/handTracking";

export default function HandDetector({ active, onPointer, onReady, onError, onDark }) {
  const videoRef = useRef(null);
  const handlersRef = useRef({ active, onPointer, onReady, onError, onDark });

  // Keep the ref updated with the latest callbacks
  useEffect(() => {
    handlersRef.current = { active, onPointer, onReady, onError, onDark };
  }, [active, onPointer, onReady, onError, onDark]);

  useEffect(() => {
    return handTrackInit(videoRef.current, {
      isActive: () => handlersRef.current.active,
      onPointer: (pointer) => handlersRef.current.onPointer(pointer),
      onReady: () => handlersRef.current.onReady(),
      onError: (problem) => handlersRef.current.onError(problem),
      onDark: (dark) => handlersRef.current.onDark(dark),
    });
  }, []);

  return (
    <video
      ref={videoRef}
      style={{ display: "none" }}
      autoPlay
      muted
      playsInline
    />
  );
}
