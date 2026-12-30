import React, { useEffect, useMemo, useRef, useState } from "react";
import Snowfall from "../components/Snowfall";
import HandDetector from "../components/HandDetector";
import StartScreen from "./StartScreen";
import "./Game.css";
import { login, saveScore, wakeServer } from "../game/api";
import { cameraHelp } from "../game/cameraHelp";
import { getLayout, TOTAL_PIECES } from "../game/layout";

// How long a grab survives when the camera loses the hand for a moment
const LOST_HAND_MS = 600;
// How long the hand can be out of sight before the player gets a hint
const HINT_AFTER_MS = 3000;
// How long after closing the fingers a piece can still be grabbed
const GRAB_WINDOW_MS = 300;
// How far outside a piece the hand can be and still grab it
const GRAB_REACH = 60;

const moveTo = (el, x, y) => {
  if (el) el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
};

// The nearest piece for its size, so a small piece next to a big one is still easy to choose
const pieceNear = (pieces, { x, y }) => {
  let nearest = null;
  let best = Infinity;
  for (const o of pieces) {
    const d = Math.hypot(x - o.x, y - o.y);
    if (d < o.r + GRAB_REACH && d / o.r < best) {
      best = d / o.r;
      nearest = o;
    }
  }
  return nearest;
};

const isOverPlace = (layout, type, { x, y }) => {
  const { target } = layout.pieces.find((p) => p.type === type);
  return Math.hypot(target.x - x, target.y - y) < layout.dropDistance;
};

const readViewport = () => ({ width: window.innerWidth, height: window.innerHeight });

export default function Game() {
  // --- GAME STATES ---
  const [hasStarted, setHasStarted] = useState(false);
  const [gameFinished, setGameFinished] = useState(false);
  
  // --- USER DATA STATE ---
  const [userDetails, setUserDetails] = useState({ name: "", phone: "" });
  const [player, setPlayer] = useState(null); // { id, token }
  const [gameSeconds, setGameSeconds] = useState(120); // set on the admin page
  const [startStatus, setStartStatus] = useState("idle"); // idle, starting, waking
  const [loginError, setLoginError] = useState("");

  // --- GAMEPLAY STATES ---
  const [viewport, setViewport] = useState(readViewport);
  const layout = useMemo(() => getLayout(viewport.width, viewport.height), [viewport]);
  const [objects, setObjects] = useState([]);
  const [camera, setCamera] = useState("loading"); // loading, ready, error
  const [cameraIssue, setCameraIssue] = useState("");
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [isDark, setIsDark] = useState(false);
  const [handMissing, setHandMissing] = useState(false);
  const [stack, setStack] = useState([]);
  const [timeLeft, setTimeLeft] = useState(gameSeconds);
  
  // --- END GAME MODAL STATE ---
  const [modalStats, setModalStats] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState("idle"); // idle, success, error

  // --- REFS ---
  // Where the camera last saw the hand. The hand and the held piece are moved straight on the
  // page, without redrawing the game, because this happens on every frame
  const pointerRef = useRef(null); // { x, y, isPinching }
  const seenAtRef = useRef(0);
  const grabUntilRef = useRef(0);
  const heldRef = useRef(null); // { id, dx, dy }
  const cursorRef = useRef(null);
  const pieceRefs = useRef({});
  const ghostRefs = useRef({});
  const objectsRef = useRef([]);
  const stackRef = useRef([]); 

  // --- SCORING CONSTANTS ---
  const MARKS_PER_PART = 10; 

  // A free server sleeps when unused, so wake it while the player fills in the form
  useEffect(() => { wakeServer().catch(() => {}); }, []);

  // --- INITIALIZATION ---
  useEffect(() => {
    const onResize = () => setViewport(readViewport());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Put the pieces that are not on the snowman in their starting places,
  // again whenever the screen size changes (rotation, on-screen keyboard)
  useEffect(() => {
    const placed = new Set(stackRef.current.map((s) => s.type));
    const items = layout.pieces
      .filter((p) => !placed.has(p.type))
      .map((p) => ({ id: p.type, type: p.type, img: p.img, r: p.r, ...p.home }));
    heldRef.current = null;
    objectsRef.current = items;
    setObjects(items);
  }, [layout]);

  useEffect(() => { stackRef.current = stack; }, [stack]);

  // --- WIN CONDITION ---
  useEffect(() => {
    if (stack.length === 0) return;
    if (stack.length === TOTAL_PIECES && !gameFinished) {
      handleGameOver(true);
    }
  }, [stack]);

  // --- TIMER ---
  useEffect(() => {
    // The clock waits until hand tracking works, so slow connections lose no time
    if (!hasStarted || gameFinished || camera !== "ready") return; 

    const timer = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(timer);
          handleGameOver(false); 
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [hasStarted, gameFinished, camera]);

  // --- HINT WHEN THE CAMERA CAN'T SEE THE HAND ---
  useEffect(() => {
    if (!hasStarted || gameFinished || camera !== "ready") return;

    const startedAt = performance.now();
    const check = setInterval(() => {
      const lastSeen = Math.max(startedAt, seenAtRef.current);
      setHandMissing(performance.now() - lastSeen > HINT_AFTER_MS);
    }, 250);
    return () => {
      clearInterval(check);
      setHandMissing(false);
    };
  }, [hasStarted, gameFinished, camera]);

  // --- AUTOMATIC REDIRECT LOGIC ---
  useEffect(() => {
    let timeout;
    
    // 1. If Game Finished AND Lost -> Reload after 3s
    if (gameFinished && modalStats && !modalStats.isWin) {
      timeout = setTimeout(() => {
        window.location.reload();
      }, 3000);
    }

    // 2. If Submitted Successfully -> Reload after 3s
    if (submitStatus === "success") {
      timeout = setTimeout(() => {
        window.location.reload();
      }, 3000);
    }

    return () => clearTimeout(timeout);
  }, [gameFinished, modalStats, submitStatus]);


  // --- POINTER LOGIC ---
  // Called for every camera frame, 10 to 30 times a second
  const handlePointer = (pointer) => {
    if (!hasStarted || gameFinished || !pointer) return;

    const now = performance.now();
    const wasPinching = pointerRef.current?.isPinching ?? false;
    pointerRef.current = pointer;
    seenAtRef.current = now;

    if (pointer.isPinching && !wasPinching) grabUntilRef.current = now + GRAB_WINDOW_MS;

    if (!pointer.isPinching && heldRef.current) {
      const { id } = heldRef.current;
      heldRef.current = null;
      tryDrop(id, pointer);
    }
  };

  // Animation loop: glides between camera frames, so movement is smooth even with a slow camera
  useEffect(() => {
    if (!hasStarted || gameFinished) return;

    let animationId;
    let last = performance.now();
    let shown = null; // where the hand is drawn

    const loop = (now) => {
      const dt = Math.max(0, now - last);
      last = now;
      animationId = requestAnimationFrame(loop);

      const pointer = pointerRef.current;
      if (!pointer) return;

      const lost = performance.now() - seenAtRef.current > LOST_HAND_MS;
      if (lost) {
        heldRef.current = null;
        pointer.isPinching = false;
      }

      // Follow big movements quickly and small ones slowly, which hides the shaking
      shown ??= { x: pointer.x, y: pointer.y };
      const gap = Math.hypot(pointer.x - shown.x, pointer.y - shown.y);
      const follow = 1 - Math.exp(-dt / (30 + 70 * Math.exp(-gap / 20)));
      shown.x += (pointer.x - shown.x) * follow;
      shown.y += (pointer.y - shown.y) * follow;

      const near = heldRef.current || lost ? null : pieceNear(objectsRef.current, pointer);
      if (near && pointer.isPinching && performance.now() < grabUntilRef.current) {
        heldRef.current = { id: near.id, dx: near.x - shown.x, dy: near.y - shown.y };
      }

      const held = heldRef.current;
      let overPlace = null;
      for (const o of objectsRef.current) {
        const el = pieceRefs.current[o.id];
        if (!el) continue;
        if (o.id === held?.id) {
          // The piece slides into the hand instead of jumping
          held.dx *= Math.exp(-dt / 60);
          held.dy *= Math.exp(-dt / 60);
          o.x = shown.x + held.dx;
          o.y = shown.y + held.dy;
          moveTo(el, o.x - o.r, o.y - o.r);
          if (isOverPlace(layout, o.type, pointer)) overPlace = o.type;
        }
        el.dataset.state = o.id === held?.id ? "held" : o === near ? "near" : "";
      }
      for (const [type, el] of Object.entries(ghostRefs.current)) {
        if (el) el.dataset.over = type === overPlace;
      }

      const cursor = cursorRef.current;
      if (cursor) {
        moveTo(cursor, shown.x - 25, shown.y - 25);
        cursor.dataset.state = lost ? "lost" : pointer.isPinching ? "closed" : "open";
      }
    };
    animationId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animationId);
  }, [hasStarted, gameFinished, layout]);

  const tryDrop = (id, point) => {
    const piece = objectsRef.current.find((o) => o.id === id);
    if (!piece || !isOverPlace(layout, piece.type, point)) return;

    objectsRef.current = objectsRef.current.filter((o) => o.id !== id);
    setObjects(objectsRef.current);
    setStack((prev) => [...prev, { type: piece.type }]);
  };

  // --- STEP 1: LOGIN (CREATE USER) ---
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError("");

    if (!userDetails.name || !userDetails.phone) return;

    // Only mention the wait when there is one
    setStartStatus("starting");
    const slow = setTimeout(() => setStartStatus("waking"), 2500);
    try {
      const newPlayer = await login(userDetails);
      const seconds = newPlayer.gameSeconds ?? gameSeconds;
      setPlayer(newPlayer);
      setGameSeconds(seconds);
      setTimeLeft(seconds);
      setHasStarted(true); 
    } catch (err) {
      console.error(err);
      setLoginError("The game couldn't start. Check your connection, then try again.");
    } finally {
      clearTimeout(slow);
      setStartStatus("idle");
    }
  };

  // --- GAME OVER HANDLER ---
  const handleGameOver = (isWin) => {
    if (gameFinished) return;
    setGameFinished(true);

    const partsCount = stackRef.current.length;
    const totalParts = TOTAL_PIECES;
    const finalScore = partsCount * MARKS_PER_PART; 
    
    setModalStats({
      title: isWin ? "🎉 You built the snowman!" : "⏰ Time's up!",
      score: finalScore,
      parts: `${partsCount} / ${totalParts}`,
      isWin: isWin,
      timeTaken: gameSeconds - timeLeft
    });
  };

  // --- STEP 2: FINISH (UPDATE SCORE) ---
  const submitScore = async () => {
    if (!player || !modalStats) return;

    setIsSubmitting(true);

    try {
      await saveScore(player, modalStats);
      setSubmitStatus("success");
    } catch (error) {
      console.error(error);
      setSubmitStatus("error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const retryCamera = () => {
    setCamera("loading");
    setIsDark(false);
    setCameraAttempt((n) => n + 1);
  };

  return (
    <div className={`game ${hasStarted ? "is-playing" : ""}`}>
      <Snowfall />

      {/* --- HUD --- */}
      {hasStarted && (
        <div className="game__hud">
          <div>
            <span>Time</span>
            <strong className={timeLeft < 10 ? "is-low" : ""}>{timeLeft}s</strong>
          </div>
          <div>
            <span>Score</span>
            <strong>{stack.length * MARKS_PER_PART}</strong>
          </div>
        </div>
      )}

      {/* --- CAMERA STATUS --- */}
      {hasStarted && !gameFinished && camera !== "ready" && (
        <div className="game__status" role="status">
          {camera === "loading" ? (
            <>
              <h2>Getting your camera ready</h2>
              <p>The clock starts when it is. Hold one hand up where the camera can see it.</p>
              <p>Pinch to pick up a piece, and open your fingers to drop it on the snowman.</p>
            </>
          ) : (
            <>
              <h2>{cameraHelp(cameraIssue).title}</h2>
              {cameraHelp(cameraIssue).steps.map((step) => <p key={step}>{step}</p>)}
              <button type="button" onClick={retryCamera}>Try again</button>
            </>
          )}
        </div>
      )}

      {handMissing && (
        <p className="game__hint" role="status">
          {isDark
            ? "It's too dark to see your hand. Turn on a light in front of you."
            : "Hold your hand up where the camera can see it."}
        </p>
      )}

      {/* --- THE SNOWMAN: faint until each piece is placed --- */}
      {hasStarted && layout.pieces.map((p) => {
        const placed = stack.some((s) => s.type === p.type);
        return (
          <img key={p.type} ref={(el) => { ghostRefs.current[p.type] = el; }} src={p.img} alt="" className={`game__piece ${placed ? "" : "is-ghost"}`}
            style={{ left: p.target.x - p.r, top: p.target.y - p.r, width: p.r * 2, height: p.r * 2, zIndex: p.z }}
          />
        );
      })}

      {/* --- PIECES TO PICK UP --- */}
      {hasStarted && objects.map((o) => (
        <img key={o.id} ref={(el) => { pieceRefs.current[o.id] = el; }} src={o.img} alt={o.type} className="game__piece is-loose"
          style={{ transform: `translate3d(${o.x - o.r}px, ${o.y - o.r}px, 0)`, width: o.r * 2, height: o.r * 2 }}
        />
      ))}

      {/* Hand Cursor */}
      {hasStarted && !gameFinished && camera === "ready" && (
        <div ref={cursorRef} className="game__cursor" data-state="none">
          <img src="/hand-open.webp" alt="" draggable="false" />
          <img src="/hand-close.webp" alt="" draggable="false" />
        </div>
      )}

      {/* --- START SCREEN --- */}
      {!hasStarted && (
        <StartScreen
          userDetails={userDetails}
          onChange={setUserDetails}
          onSubmit={handleLoginSubmit}
          error={loginError}
          status={startStatus}
        />
      )}

      {/* --- MODAL 2: GAME OVER (End of Game) --- */}
      {gameFinished && modalStats && (
        <div className="absolute inset-0 bg-black/70 z-10000 flex items-center justify-center p-4 backdrop-blur-md">
          <div className="bg-white rounded-2xl p-8 shadow-2xl text-center border-4 border-blue-300 max-w-md w-full animate-bounce-in">
            
            <h2 className="text-3xl font-bold mb-2 text-gray-800">{modalStats.title}</h2>
            
            {modalStats.isWin ? (
              <div className="bg-blue-50 rounded-xl p-4 my-6 border border-blue-100">
                <p className="text-gray-500 text-sm uppercase font-bold tracking-wider">Final Score</p>
                <p className="text-6xl font-extrabold text-blue-600 my-2">{modalStats.score}</p>
                <div className="flex justify-between px-8 text-sm text-gray-600 mt-2">
                  <span>Player: <strong>{userDetails.name}</strong></span>
                  <span>Time: <strong>{modalStats.timeTaken}s</strong></span>
                </div>
              </div>
            ) : (
              <div className="bg-red-50 rounded-xl p-4 my-6 border border-red-100">
                <p className="text-gray-600 mb-2">You didn't finish in time!</p>
                <p className="text-red-500 font-bold text-xl">Don't give up!</p>
                <p className="text-sm text-gray-500 mt-4">Restarting in 3s...</p>
              </div>
            )}

            {modalStats.isWin ? (
              <>
                {submitStatus === "success" ? (
                  <div>
                    <div className="text-green-500 text-5xl mb-2">✓</div>
                    <h3 className="text-xl font-bold text-gray-800">Score Saved!</h3>
                    <p className="text-sm text-gray-500 mt-2">Restarting in 3s...</p>
                  </div>
                ) : (
                  <>
                    <button 
                      onClick={submitScore} 
                      disabled={isSubmitting}
                      className={`w-full py-4 rounded-xl font-bold text-white text-lg shadow-lg transition transform active:scale-95 ${isSubmitting ? 'bg-gray-400' : 'bg-linear-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700'}`}
                    >
                      {isSubmitting ? "Saving..." : "Submit Score 🏆"}
                    </button>
                    {submitStatus === "error" && <p className="text-red-500 text-sm mt-2">Failed. Please try again.</p>}
                  </>
                )}
              </>
            ) : (
              // If lost, show loading/waiting message instead of manual button
              <div className="w-full py-4 text-gray-400 font-bold">
                Resetting Game...
              </div>
            )}

          </div>
        </div>
      )}

      <HandDetector
        key={cameraAttempt}
        active={hasStarted && !gameFinished}
        onPointer={handlePointer}
        onDark={setIsDark}
        onReady={() => setCamera("ready")}
        onError={(problem) => {
          setCameraIssue(problem);
          setCamera("error");
        }}
      />
    </div>
  );
}