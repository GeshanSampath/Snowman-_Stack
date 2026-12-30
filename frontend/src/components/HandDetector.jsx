import React, { useEffect, useRef } from "react";
import { handTrackInit } from "../utils/handTracking";

export default function HandDetector({ active, onPointer, onReady, onError }) {
  const videoRef = useRef(null);
  const handlersRef = useRef({ active, onPointer, onReady, onError });

  // Keep the ref updated with the latest callbacks
  useEffect(() => {
    handlersRef.current = { active, onPointer, onReady, onError };
  }, [active, onPointer, onReady, onError]);

  useEffect(() => {
    return handTrackInit(videoRef.current, {
      isActive: () => handlersRef.current.active,
      onPointer: (pointer) => handlersRef.current.onPointer(pointer),
      onReady: () => handlersRef.current.onReady(),
      onError: (problem) => handlersRef.current.onError(problem),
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
