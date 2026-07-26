/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/


import React, { useEffect, useRef, useState } from 'react';
import { HandLandmarkerResult } from '@mediapipe/tasks-vision';
// Removed types
interface WebcamPreviewProps {
    videoRef: React.RefObject<HTMLVideoElement | null>;
    resultsRef: React.MutableRefObject<HandLandmarkerResult | null>;
    isCameraReady: boolean;
    swapHands?: boolean;
    scale?: number; // Size/scale percentage (e.g. 50 to 150)
}

const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4], // Thumb
    [0, 5], [5, 6], [6, 7], [7, 8], // Index
    [0, 9], [9, 10], [10, 11], [11, 12], // Middle
    [0, 13], [13, 14], [14, 15], [15, 16], // Ring
    [0, 17], [17, 18], [18, 19], [19, 20], // Pinky
    [5, 9], [9, 13], [13, 17], [0, 5], [0, 17] // Palm
];

const WebcamPreview: React.FC<WebcamPreviewProps> = ({ 
    videoRef, 
    resultsRef, 
    isCameraReady, 
    swapHands = true,
    scale = 100 
}) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    // Set beautifully proportioned dimensions
    const baseWidth = isMobile ? 130 : 240;
    const baseHeight = isMobile ? 98 : 180;
    const width = (baseWidth * scale) / 100;
    const height = (baseHeight * scale) / 100;

    // Draggable position coordinates state
    const [pos, setPos] = useState(() => {
        const saved = localStorage.getItem('kyro_camera_pos');
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
                    const maxX = typeof window !== 'undefined' ? window.innerWidth - 60 : 500;
                    const maxY = typeof window !== 'undefined' ? window.innerHeight - 60 : 500;
                    return {
                        x: Math.min(maxX, Math.max(8, parsed.x)),
                        y: Math.min(maxY, Math.max(8, parsed.y))
                    };
                }
            } catch (e) {
                // Ignore parsing errors
            }
        }
        
        // Default position: top right or bottom right with clean padding
        if (typeof window !== 'undefined') {
            return {
                x: window.innerWidth - width - 24,
                y: isMobile ? 70 : 80 // Place upper right by default to avoid overlapping main buttons
            };
        }
        return { x: 300, y: 100 };
    });

    // Make sure position stays in-bounds when viewport size changes
    useEffect(() => {
        const handleResize = () => {
            setPos(current => {
                const maxX = window.innerWidth - width - 16;
                const maxY = window.innerHeight - height - 16;
                return {
                    x: Math.min(maxX, Math.max(8, current.x)),
                    y: Math.min(maxY, Math.max(8, current.y))
                };
            });
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, [width, height]);

    const isDraggingRef = useRef(false);
    const dragStartRef = useRef({ x: 0, y: 0 });
    const posStartRef = useRef({ x: 0, y: 0 });

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        isDraggingRef.current = true;
        dragStartRef.current = { x: e.clientX, y: e.clientY };
        posStartRef.current = { x: pos.x, y: pos.y };
        e.currentTarget.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!isDraggingRef.current) return;
        const dx = e.clientX - dragStartRef.current.x;
        const dy = e.clientY - dragStartRef.current.y;
        
        let newX = posStartRef.current.x + dx;
        let newY = posStartRef.current.y + dy;

        // Keep completely within screen viewport bounds
        const maxX = window.innerWidth - width - 4;
        const maxY = window.innerHeight - height - 4;
        newX = Math.max(4, Math.min(maxX, newX));
        newY = Math.max(4, Math.min(maxY, newY));

        setPos({ x: newX, y: newY });
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
        if (isDraggingRef.current) {
            isDraggingRef.current = false;
            e.currentTarget.releasePointerCapture(e.pointerId);
            localStorage.setItem('kyro_camera_pos', JSON.stringify(pos));
        }
    };

    useEffect(() => {
        if (!isCameraReady) return;
        let animationFrameId: number;

        const render = () => {
            const canvas = canvasRef.current;
            const video = videoRef.current;

            if (canvas && video && video.readyState >= 2) { // HAVE_CURRENT_DATA or better
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
                    if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;

                    ctx.clearRect(0, 0, canvas.width, canvas.height);

                    // 1. Draw Video Feed (Mirrored)
                    ctx.save();
                    ctx.scale(-1, 1);
                    ctx.translate(-canvas.width, 0);
                    ctx.globalAlpha = 0.85;
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                    ctx.restore();
                    ctx.globalAlpha = 1.0;

                    // 2. Draw Landmarks (if any)
                    if (resultsRef.current && resultsRef.current.landmarks) {
                        for (let i = 0; i < resultsRef.current.landmarks.length; i++) {
                            const landmarks = resultsRef.current.landmarks[i];
                            
                            const handInfo = resultsRef.current.handedness[i];
                            if (!handInfo || !handInfo[0]) continue;

                            const handedness = handInfo[0];
                            const isRight = swapHands
                                ? handedness.categoryName === 'Right'
                                : handedness.categoryName === 'Left';
                            const color = isRight ? '#4caf50' : '#ff9800';

                            ctx.strokeStyle = color;
                            ctx.fillStyle = color;
                            ctx.lineWidth = 4;

                            // Draw connections
                            ctx.beginPath();
                            for (const [start, end] of HAND_CONNECTIONS) {
                                const p1 = landmarks[start];
                                const p2 = landmarks[end];
                                ctx.moveTo((1 - p1.x) * canvas.width, p1.y * canvas.height);
                                ctx.lineTo((1 - p2.x) * canvas.width, p2.y * canvas.height);
                            }
                            ctx.stroke();

                            // Draw joints
                            for (const lm of landmarks) {
                                ctx.beginPath();
                                ctx.arc((1 - lm.x) * canvas.width, lm.y * canvas.height, 5, 0, 2 * Math.PI);
                                ctx.fill();
                            }

                            // Highlight index finger tip (Saber point)
                            const tip = landmarks[8];
                            ctx.beginPath();
                            ctx.fillStyle = '#ffffff';
                            ctx.arc((1 - tip.x) * canvas.width, tip.y * canvas.height, 8, 0, 2 * Math.PI);
                            ctx.fill();
                        }
                    }
                }
            }
            animationFrameId = requestAnimationFrame(render);
        };
        render();

        return () => {
            if (animationFrameId) cancelAnimationFrame(animationFrameId);
        };
    }, [isCameraReady, videoRef, resultsRef, swapHands]);

    if (!isCameraReady) return null;

    return (
        <div 
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
                left: `${pos.x}px`,
                top: `${pos.y}px`,
                width: `${width}px`,
                height: `${height}px`,
            }}
            className="fixed z-50 bg-[#06060c]/85 border border-[#38bdf8]/40 hover:border-[#a855f7]/60 active:border-[#a855f7]/80 rounded-xl overflow-hidden backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.85)] cursor-grab active:cursor-grabbing select-none touch-none flex flex-col justify-between"
        >
            {/* Draggable HUD Header */}
            <div className="absolute top-0 left-0 right-0 h-6 bg-slate-950/75 border-b border-white/5 text-[9px] text-[#38bdf8]/90 font-mono flex items-center justify-between px-2.5 uppercase tracking-widest pointer-events-none select-none">
                <span className="truncate">Steering HUD Input</span>
                <span className="text-[7px] text-slate-500 font-bold tracking-normal shrink-0">DRAG ME</span>
            </div>
            
            {/* Resized, high-contrast tracking feed canvas */}
            <div className="w-full h-full flex items-center justify-center p-0 pt-6">
                <canvas ref={canvasRef} className="w-full h-full object-cover" />
            </div>
        </div>
    );
};

export default WebcamPreview;
