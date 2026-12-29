import React, { useEffect, useMemo, useRef, useState } from "react";
import Snowfall from "../components/Snowfall";
import HandDetector from "../components/HandDetector";
import StartScreen from "./StartScreen";
import "./Game.css";
import { login, saveScore, wakeServer } from "../game/api";
import { getLayout, TOTAL_PIECES } from "../game/layout";

const readViewport = () => ({ width: window.innerWidth, height: window.innerHeight });

export default function Game() {
  // --- GAME STATES ---
  const [hasStarted, setHasStarted] = useState(false);
  const [gameFinished, setGameFinished] = useState(false);
  
  // --- USER DATA STATE ---
  const [userDetails, setUserDetails] = useState({ name: "", phone: "" });
  const [player, setPlayer] = useState(null); // { id, token }
  const [startStatus, setStartStatus] = useState("idle"); // idle, starting, waking
  const [loginError, setLoginError] = useState("");

  // --- GAMEPLAY STATES ---
  const [viewport, setViewport] = useState(readViewport);
  const layout = useMemo(() => getLayout(viewport.width, viewport.height), [viewport]);
  const [objects, setObjects] = useState([]);
  const [camera, setCamera] = useState("loading"); // loading, ready, error
  const [stack, setStack] = useState([]);
  const [timeLeft, setTimeLeft] = useState(120);
  const [cursor, setCursor] = useState({ x: 0, y: 0, isPinching: false });
  
  // --- END GAME MODAL STATE ---
  const [modalStats, setModalStats] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState("idle"); // idle, success, error

  // --- REFS ---
  const pointerRef = useRef({ x: 0, y: 0, isPinching: false });
  const heldRef = useRef(null);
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

  useEffect(() => { objectsRef.current = objects; }, [objects]);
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
  const handlePointer = (pointer) => {
    if (!hasStarted || gameFinished) return; 

    if (!pointer) {
      pointerRef.current.isPinching = false;
      heldRef.current = null;
      return;
    }

    const prevPinch = pointerRef.current.isPinching;
    pointerRef.current = pointer;

    // Pick
    if (pointer.isPinching && !prevPinch && !heldRef.current) {
      let nearest = null;
      let minD = Infinity;
      for (const o of objectsRef.current) {
        const d = Math.hypot(pointer.x - o.x, pointer.y - o.y);
        if (d < o.r + 60 && d < minD) {
          minD = d;
          nearest = o;
        }
      }
      if (nearest) heldRef.current = nearest.id;
    }

    // Release
    if (!pointer.isPinching && prevPinch && heldRef.current) {
      tryDrop(heldRef.current);
      heldRef.current = null;
    }
  };

  // Animation Loop
  useEffect(() => {
    let animationId;
    const loop = () => {
      setCursor({ ...pointerRef.current });
      if (heldRef.current) {
        setObjects((prev) => {
          const next = prev.map((o) =>
            o.id === heldRef.current
              ? { ...o, x: pointerRef.current.x, y: pointerRef.current.y }
              : o
          );
          objectsRef.current = next;
          return next;
        });
      }
      animationId = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(animationId);
  }, []);

  const tryDrop = (id) => {
    const heldObj = objectsRef.current.find((o) => o.id === id);
    if (!heldObj) return;

    const { target } = layout.pieces.find((p) => p.type === heldObj.type);
    const dist = Math.hypot(target.x - heldObj.x, target.y - heldObj.y);

    if (dist < layout.dropDistance) {
      setStack((prev) => [...prev, { type: heldObj.type }]);
      setObjects((prev) => prev.filter((o) => o.id !== id));
    }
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
      setPlayer(await login(userDetails));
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
      timeTaken: 120 - timeLeft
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

  return (
    <div className="game">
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
              <h2>The game can't use your camera</h2>
              <p>Allow camera access for this site in your browser, then reload the page.</p>
              <button type="button" onClick={() => window.location.reload()}>Reload</button>
            </>
          )}
        </div>
      )}

      {/* --- THE SNOWMAN: faint until each piece is placed --- */}
      {hasStarted && layout.pieces.map((p) => {
        const placed = stack.some((s) => s.type === p.type);
        return (
          <img key={p.type} src={p.img} alt="" className={`game__piece ${placed ? "" : "is-ghost"}`}
            style={{ left: p.target.x - p.r, top: p.target.y - p.r, width: p.r * 2, height: p.r * 2, zIndex: p.z }}
          />
        );
      })}

      {/* --- PIECES TO PICK UP --- */}
      {hasStarted && objects.map((o) => (
        <img key={o.id} src={o.img} alt={o.type} className="game__piece is-loose"
          style={{ left: o.x - o.r, top: o.y - o.r, width: o.r * 2, height: o.r * 2 }}
        />
      ))}

      {/* Hand Cursor */}
      {hasStarted && camera === "ready" && <img src={cursor.isPinching ? "/hand-close.webp" : "/hand-open.webp"} alt="cursor" 
           style={{ position: "absolute", left: cursor.x - 25, top: cursor.y - 25, width: 50, height: 50, zIndex: 9999, pointerEvents: "none", transition: "transform 0.1s" }} draggable="false" />}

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
        onPointer={handlePointer}
        onReady={() => setCamera("ready")}
        onError={() => setCamera("error")}
      />
    </div>
  );
}