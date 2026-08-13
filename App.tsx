import React, { useRef, useState, useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import { Analytics } from '@vercel/analytics/react';
import { useMediaPipe } from './hooks/useMediaPipe';
import RacingScene from './components/RacingScene';
import WebcamPreview from './components/WebcamPreview';

const GameStatus = {
  LOADING: 'LOADING',
  IDLE: 'IDLE',
  PLAYING: 'PLAYING',
  GAME_OVER: 'GAME_OVER'
};

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { isCameraReady, handPositionsRef, lastResultsRef, error } = useMediaPipe(videoRef);
  
  const [gameStatus, setGameStatus] = useState(GameStatus.LOADING);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [steeringAngle, setSteeringAngle] = useState(0);

  useEffect(() => {
    if (gameStatus === GameStatus.LOADING && isCameraReady) {
      setGameStatus(GameStatus.IDLE);
    }
  }, [isCameraReady, gameStatus]);

  useEffect(() => {
    // UI update loop for steering wheel rotation
    let rAFId: number;
    const updateUI = () => {
      const hands = handPositionsRef.current;
      if (hands.left && hands.right) {
        const dx = hands.right.x - hands.left.x;
        const dy = hands.right.y - hands.left.y;
        const angle = Math.atan2(dy, dx);
        setSteeringAngle(angle);
      } else {
        setSteeringAngle(0);
      }
      rAFId = requestAnimationFrame(updateUI);
    };
    rAFId = requestAnimationFrame(updateUI);
    return () => cancelAnimationFrame(rAFId);
  }, [handPositionsRef]);

  const startGame = () => {
    setScore(0);
    setGameStatus(GameStatus.PLAYING);
  };

  const handleGameOver = () => {
    if (score > highScore) setHighScore(Math.floor(score));
    setGameStatus(GameStatus.GAME_OVER);
  };

  return (
    <div className="relative w-full h-screen bg-slate-900 text-slate-100 overflow-hidden font-sans select-none touch-none">
      <video 
        ref={videoRef} 
        className="absolute opacity-0 pointer-events-none"
        playsInline
        muted
        autoPlay
        style={{ width: '640px', height: '480px' }}
      />

      <div className="absolute inset-0 z-0">
        <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 5, 12], fov: 60, rotation: [-0.3, 0, 0] }}>
          {gameStatus !== GameStatus.LOADING && (
            <RacingScene 
              handPositionsRef={handPositionsRef}
              gameStatus={gameStatus}
              onGameOver={handleGameOver}
              onScoreUpdate={setScore}
            />
          )}
        </Canvas>
      </div>

      <WebcamPreview 
          videoRef={videoRef} 
          resultsRef={lastResultsRef} 
          isCameraReady={isCameraReady} 
          swapHands={true}
          scale={70}
      />

      <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-8 z-10">
        
        {/* HUD */}
        <div className="flex justify-between items-start w-full">
           <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-900/80 backdrop-blur-md">
               <span className="text-xs font-mono text-slate-400 block mb-1">SCORE</span>
               <span className="text-3xl font-bold font-mono text-white">{Math.floor(score).toLocaleString()}</span>
           </div>

           {highScore > 0 && (
             <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-900/80 backdrop-blur-md text-right">
                 <span className="text-xs font-mono text-amber-400 block mb-1">HIGH SCORE</span>
                 <span className="text-xl font-bold font-mono text-white">{highScore.toLocaleString()}</span>
             </div>
           )}
        </div>

        {/* Steering Wheel Indicator */}
        <div className="flex justify-center mb-8 pointer-events-none">
          <div className="relative w-32 h-32 opacity-50 bg-slate-800/50 rounded-full border-4 border-slate-600 flex items-center justify-center transition-transform duration-75"
               style={{ transform: `rotate(${steeringAngle}rad)` }}>
             <div className="absolute w-2 h-24 bg-white rounded-full"></div>
             <div className="absolute w-24 h-2 bg-white rounded-full"></div>
          </div>
        </div>

      </div>

      {/* Menus */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-auto p-4 z-20">
        {gameStatus === GameStatus.LOADING && (
          <div className="bg-slate-950/90 p-8 rounded-2xl flex flex-col items-center border border-slate-900 shadow-2xl backdrop-blur-lg">
            <h2 className="text-xl text-white font-bold font-mono uppercase mb-2">Initializing Tracking</h2>
            <p className="text-slate-400 text-sm">{error || "Please allow camera access..."}</p>
          </div>
        )}

        {gameStatus === GameStatus.IDLE && (
          <div className="bg-slate-950/90 max-w-md w-full p-8 rounded-3xl border border-slate-900 shadow-2xl backdrop-blur-lg text-center">
            <h1 className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-500 mb-4 font-mono uppercase">MediaPipe Racing</h1>
            <p className="text-slate-400 text-sm mb-8">Hold both hands up to the camera like you are holding a steering wheel. Turn your hands to steer!</p>
            <button onClick={startGame} className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-white font-bold text-lg transition-all active:scale-95 shadow-[0_0_20px_rgba(79,70,229,0.4)]">
              START ENGINE
            </button>
          </div>
        )}

        {gameStatus === GameStatus.GAME_OVER && (
          <div className="bg-rose-950/90 max-w-md w-full p-8 rounded-3xl border border-rose-900 shadow-2xl backdrop-blur-lg text-center">
            <h1 className="text-4xl font-black text-rose-500 mb-2 font-mono uppercase">CRASHED!</h1>
            <p className="text-slate-300 mb-6">Final Score: {Math.floor(score).toLocaleString()}</p>
            <button onClick={startGame} className="w-full py-4 bg-rose-600 hover:bg-rose-500 rounded-xl text-white font-bold text-lg transition-all active:scale-95">
              TRY AGAIN
            </button>
          </div>
        )}
      </div>
      <Analytics />
    </div>
  );
}
