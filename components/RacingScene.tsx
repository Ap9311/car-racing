import React, { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Box, Cylinder, Sky, Text } from '@react-three/drei';
import * as THREE from 'three';

// Procedural basic low-poly car
const Car = ({ position, color, isPolice = false, rotation = [0, 0, 0] }: any) => {
  const ref = useRef<THREE.Group>(null);
  
  useFrame(({ clock }) => {
    if (isPolice && ref.current) {
      // Could animate police lights here if desired
    }
  });

  return (
    <group position={position} rotation={rotation}>
      {/* Body */}
      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[1.8, 0.8, 3.8]} />
        <meshStandardMaterial color={color} />
      </mesh>
      {/* Cabin */}
      <mesh position={[0, 1.1, -0.4]} castShadow>
        <boxGeometry args={[1.6, 0.7, 1.8]} />
        <meshStandardMaterial color={isPolice ? "white" : "#222"} />
      </mesh>
      {/* Wheels */}
      {[-1, 1].map((x) => 
        [-1.2, 1.2].map((z) => (
          <mesh key={`${x}-${z}`} position={[x*0.95, 0.4, z]} rotation={[0, 0, Math.PI/2]} castShadow>
            <cylinderGeometry args={[0.4, 0.4, 0.3, 16]} />
            <meshStandardMaterial color="#111" />
          </mesh>
        ))
      )}
      {/* Police Lights */}
      {isPolice && (
        <group position={[0, 1.5, -0.4]}>
          <mesh position={[-0.4, 0, 0]}>
            <boxGeometry args={[0.4, 0.15, 0.3]} />
            <meshStandardMaterial color="red" emissive="red" emissiveIntensity={2} />
          </mesh>
          <mesh position={[0.4, 0, 0]}>
            <boxGeometry args={[0.4, 0.15, 0.3]} />
            <meshStandardMaterial color="blue" emissive="blue" emissiveIntensity={2} />
          </mesh>
        </group>
      )}
    </group>
  );
};

// Tree
const Tree = ({ position }: any) => (
  <group position={position}>
    <mesh position={[0, 1, 0]} castShadow>
      <cylinderGeometry args={[0.2, 0.2, 2]} />
      <meshStandardMaterial color="#3e2723" />
    </mesh>
    <mesh position={[0, 3, 0]} castShadow>
      <coneGeometry args={[1.5, 3, 8]} />
      <meshStandardMaterial color="#2e7d32" />
    </mesh>
  </group>
);

const ROAD_LENGTH = 1000;
const ROAD_WIDTH = 12;

export default function RacingScene({ handPositionsRef, onGameOver, onScoreUpdate, gameStatus }: any) {
  const playerRef = useRef<THREE.Group>(null);
  
  // Game state
  const [speed, setSpeed] = useState(30);
  const [score, setScore] = useState(0);
  
  // Scenery & Traffic
  const trafficCars = useRef<any[]>([]);
  const trees = useRef<any[]>([]);
  const roadMarks = useRef<any[]>([]);

  // Initialize objects once
  useState(() => {
    // Generate traffic
    for (let i = 0; i < 20; i++) {
      trafficCars.current.push({
        id: i,
        x: (Math.random() - 0.5) * (ROAD_WIDTH - 3),
        z: -50 - Math.random() * 400,
        speed: 10 + Math.random() * 10,
        color: ['#e53935', '#1e88e5', '#fdd835', '#8e24aa'][Math.floor(Math.random() * 4)],
        isPolice: Math.random() > 0.8
      });
    }
    // Generate trees
    for (let i = 0; i < 60; i++) {
      trees.current.push({
        id: i,
        x: (Math.random() > 0.5 ? 1 : -1) * (ROAD_WIDTH/2 + 2 + Math.random() * 10),
        z: -Math.random() * ROAD_LENGTH,
      });
    }
    // Generate road marks
    for (let i = 0; i < 40; i++) {
      roadMarks.current.push({
        id: i,
        z: -i * 10
      });
    }
  });

  useFrame((state, delta) => {
    if (gameStatus !== 'PLAYING') return;

    // 1. Calculate steering from hand tracking
    let steering = 0;
    const hands = handPositionsRef.current;
    if (hands.left && hands.right) {
      const dx = hands.right.x - hands.left.x;
      const dy = hands.right.y - hands.left.y;
      const angle = Math.atan2(dy, dx);
      // Angle 0 means hands are perfectly horizontal
      // Angle > 0 means right hand is higher (steer left)
      // Angle < 0 means left hand is higher (steer right)
      // Multiply by a sensitivity factor
      steering = angle * 2.5; 
      // Clamp steering
      steering = Math.max(-1.5, Math.min(1.5, steering));
    } else {
      // Fallback to keyboard if needed
      // (Skipped for brevity, focusing on hands)
    }

    // 2. Move Player
    if (playerRef.current) {
      playerRef.current.position.x -= steering * speed * delta;
      
      // Clamp player to road
      playerRef.current.position.x = Math.max(-ROAD_WIDTH/2 + 1, Math.min(ROAD_WIDTH/2 - 1, playerRef.current.position.x));
      
      // Tilt car based on steering
      playerRef.current.rotation.z = THREE.MathUtils.lerp(playerRef.current.rotation.z, steering * 0.2, 0.1);
      playerRef.current.rotation.y = THREE.MathUtils.lerp(playerRef.current.rotation.y, steering * 0.3, 0.1);
    }

    // Increase score
    const moveDist = speed * delta;
    setScore(s => {
      const newScore = s + moveDist;
      onScoreUpdate(Math.floor(newScore));
      return newScore;
    });

    // 3. Move Scenery and Traffic (Simulate moving forward)
    trafficCars.current.forEach(car => {
      // Car moves forward, but we move faster so it relative z increases
      car.z += (speed - car.speed) * delta;
      
      // Collision check
      if (playerRef.current) {
        const px = playerRef.current.position.x;
        const pz = playerRef.current.position.z; // usually 0
        if (Math.abs(car.z - pz) < 3.5 && Math.abs(car.x - px) < 1.8) {
          // Crash!
          onGameOver();
        }
      }

      // Recycle
      if (car.z > 20) {
        car.z = -150 - Math.random() * 100;
        car.x = (Math.random() - 0.5) * (ROAD_WIDTH - 3);
      }
    });

    trees.current.forEach(tree => {
      tree.z += speed * delta;
      if (tree.z > 20) {
        tree.z = -ROAD_LENGTH + 20;
      }
    });

    roadMarks.current.forEach(mark => {
      mark.z += speed * delta;
      if (mark.z > 10) {
        mark.z = -390;
      }
    });
    
    // Smoothly increase speed over time
    setSpeed(s => Math.min(80, s + delta * 0.5));
  });

  return (
    <>
      <Sky sunPosition={[100, 20, 100]} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[10, 20, 10]} intensity={1.5} castShadow />

      {/* Ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -ROAD_LENGTH/2]}>
        <planeGeometry args={[1000, ROAD_LENGTH*2]} />
        <meshStandardMaterial color="#333" />
      </mesh>
      
      {/* Road Grass/Dirt */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.1, -ROAD_LENGTH/2]}>
        <planeGeometry args={[1000, ROAD_LENGTH*2]} />
        <meshStandardMaterial color="#4caf50" />
      </mesh>

      {/* Road Lines */}
      {roadMarks.current.map(mark => (
        <mesh key={mark.id} position={[0, 0.05, mark.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.5, 4]} />
          <meshBasicMaterial color="white" />
        </mesh>
      ))}

      {/* Trees */}
      {trees.current.map(tree => (
        <Tree key={tree.id} position={[tree.x, 0, tree.z]} />
      ))}

      {/* Traffic */}
      {trafficCars.current.map(car => (
        <Car key={car.id} position={[car.x, 0, car.z]} color={car.color} isPolice={car.isPolice} />
      ))}

      {/* Player Car */}
      <group ref={playerRef} position={[0, 0, 0]}>
        <Car position={[0, 0, 0]} color="#00e676" />
      </group>
      
      {/* Third Person Camera (handled via default camera position in App, but can attach here if needed) */}
    </>
  );
}
