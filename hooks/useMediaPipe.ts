/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useRef, useState } from 'react';
import { HandLandmarker, FilesetResolver, HandLandmarkerResult } from '@mediapipe/tasks-vision';
import * as THREE from 'three';

// Mapping 2D normalized coordinates to 3D game world.
const mapHandToWorld = (
  x: number, 
  y: number, 
  options: { sensitivityX: number; sensitivityY: number; yOffset: number }
): THREE.Vector3 => {
  const GAME_X_RANGE = 5 * options.sensitivityX; 
  const GAME_Y_RANGE = 3.5 * options.sensitivityY;
  const Y_OFFSET = options.yOffset;

  const worldX = (0.5 - x) * GAME_X_RANGE; 
  const worldY = (1.0 - y) * GAME_Y_RANGE - (GAME_Y_RANGE / 2) + Y_OFFSET;

  const worldZ = -Math.max(0, worldY * 0.2);

  return new THREE.Vector3(worldX, Math.max(0.1, worldY), worldZ);
};

export const useMediaPipe = (videoRef: React.RefObject<HTMLVideoElement | null>) => {
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handPositionsRef = useRef<{
    left: THREE.Vector3 | null;
    right: THREE.Vector3 | null;
    lastLeft: THREE.Vector3 | null;
    lastRight: THREE.Vector3 | null;
    leftVelocity: THREE.Vector3;
    rightVelocity: THREE.Vector3;
    lastTimestamp: number;
    leftFramesSinceSeen: number;
    rightFramesSinceSeen: number;
    leftOpacity: number;
    rightOpacity: number;
    options: {
      swapHands: boolean;
      sensitivityX: number;
      sensitivityY: number;
      yOffset: number;
    };
  }>({
    left: null,
    right: null,
    lastLeft: null,
    lastRight: null,
    leftVelocity: new THREE.Vector3(0,0,0),
    rightVelocity: new THREE.Vector3(0,0,0),
    lastTimestamp: 0,
    leftFramesSinceSeen: 999,
    rightFramesSinceSeen: 999,
    leftOpacity: 0.0,
    rightOpacity: 0.0,
    options: {
      swapHands: true, // Default to swapped so physical Right maps to screen Right/Blue
      sensitivityX: 1.35, // High coverage for wide comfort
      sensitivityY: 1.25,
      yOffset: 0.8,
    }
  });

  // To expose raw results for UI preview
  const lastResultsRef = useRef<HandLandmarkerResult | null>(null);

  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const requestRef = useRef<number>(0);

  useEffect(() => {
    let isActive = true;

    const setupMediaPipe = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.9/wasm"
        );
        
        if (!isActive) return;

        const landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5
        });

        if (!isActive) {
             landmarker.close();
             return;
        }

        landmarkerRef.current = landmarker;
        startCamera();
      } catch (err: any) {
        console.error("Error initializing MediaPipe:", err);
        setError(`Failed to load hand tracking: ${err.message}`);
      }
    };

    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 }
          }
        });

        if (videoRef.current && isActive) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadeddata = () => {
             if (isActive) {
                 setIsCameraReady(true);
                 predictWebcam();
             }
          };
        }
      } catch (err) {
        console.error("Camera Error:", err);
        setError("Could not access camera.");
      }
    };

    let lastInferenceTime = 0;

    const predictWebcam = () => {
        if (!videoRef.current || !landmarkerRef.current || !isActive) return;

        const video = videoRef.current;
        // Only process if video has data
        if (video.videoWidth > 0 && video.videoHeight > 0) {
             const now = performance.now();
             // Throttle to 30 FPS (approx 33.3ms interval) to save CPU/GPU on mobile/tablet devices
             if (now - lastInferenceTime >= 33) {
                 lastInferenceTime = now;
                 let startTimeMs = performance.now();
                 try {
                     const results = landmarkerRef.current.detectForVideo(video, startTimeMs);
                     lastResultsRef.current = results;
                     processResults(results);
                 } catch (e) {
                     // Sometimes detectForVideo fails if timestamps aren't strictly increasing or video is not ready
                     console.warn("Detection failed this frame", e);
                 }
             }
        }

        requestRef.current = requestAnimationFrame(predictWebcam);
    };

    const processResults = (results: HandLandmarkerResult) => {
        const now = performance.now();
        const deltaTime = (now - handPositionsRef.current.lastTimestamp) / 1000;
        handPositionsRef.current.lastTimestamp = now;

        let newLeft: THREE.Vector3 | null = null;
        let newRight: THREE.Vector3 | null = null;

        const opt = handPositionsRef.current.options;

        if (results.landmarks) {
          for (let i = 0; i < results.landmarks.length; i++) {
            const landmarks = results.landmarks[i];
            const classification = results.handedness[i][0];
            
            // Mirroring logic
            const isRightSide = opt.swapHands
                ? classification.categoryName === 'Right'
                : classification.categoryName === 'Left';
            
            // Index finger tip is landmark 8
            const tip = landmarks[8];
            const worldPos = mapHandToWorld(tip.x, tip.y, opt);

            if (isRightSide) {
                 newRight = worldPos; 
            } else {
                 newLeft = worldPos;
            }
          }
        }

        // --- Update State with Smoothing & Velocity ---
        const s = handPositionsRef.current;
        const LERP = 0.8; // Faster response time

        // Left Hand
        if (newLeft) {
            s.leftFramesSinceSeen = 0;
            s.leftOpacity = 1.0;
            if (s.left) {
                newLeft.lerpVectors(s.left, newLeft, LERP);
                if (deltaTime > 0.001) { 
                     s.leftVelocity.subVectors(newLeft, s.left).divideScalar(deltaTime);
                }
            } else {
                s.leftVelocity.set(0, 0, 0);
            }
            s.lastLeft = s.left ? s.left.clone() : newLeft.clone();
            s.left = newLeft;
        } else {
            s.leftFramesSinceSeen++;
            if (s.left && s.leftFramesSinceSeen < 12) {
                 // Keep left active but decay velocity and opacity
                 s.leftVelocity.multiplyScalar(0.8);
                 s.leftOpacity = Math.max(0, 1 - s.leftFramesSinceSeen / 12);
            } else {
                 s.left = null;
                 s.leftOpacity = 0.0;
            }
        }

        // Right Hand
        if (newRight) {
             s.rightFramesSinceSeen = 0;
             s.rightOpacity = 1.0;
             if (s.right) {
                 newRight.lerpVectors(s.right, newRight, LERP);
                 if (deltaTime > 0.001) {
                      s.rightVelocity.subVectors(newRight, s.right).divideScalar(deltaTime);
                 }
             } else {
                 s.rightVelocity.set(0, 0, 0);
             }
             s.lastRight = s.right ? s.right.clone() : newRight.clone();
             s.right = newRight;
        } else {
            s.rightFramesSinceSeen++;
            if (s.right && s.rightFramesSinceSeen < 12) {
                 // Keep right active but decay velocity and opacity
                 s.rightVelocity.multiplyScalar(0.8);
                 s.rightOpacity = Math.max(0, 1 - s.rightFramesSinceSeen / 12);
            } else {
                 s.right = null;
                 s.rightOpacity = 0.0;
            }
        }
    };

    setupMediaPipe();

    return () => {
      isActive = false;
      if (requestRef.current) {
          cancelAnimationFrame(requestRef.current);
      }
      if (landmarkerRef.current) {
          landmarkerRef.current.close();
      }
      if (videoRef.current && videoRef.current.srcObject) {
          const stream = videoRef.current.srcObject as MediaStream;
          stream.getTracks().forEach(t => t.stop());
      }
    };
  }, [videoRef]);

  return { isCameraReady, handPositionsRef, lastResultsRef, error };
};
