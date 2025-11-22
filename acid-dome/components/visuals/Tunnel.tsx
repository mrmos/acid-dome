import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { InstancedMesh, Object3D, Color, AdditiveBlending, MathUtils } from 'three';
import { useAudio } from '../AudioEngine';
import { useControls } from 'leva';

export const Tunnel: React.FC = () => {
  const { analyzer, isPlaying } = useAudio();
  const meshRef = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const count = 100; // Number of rings
  const segments = 64; // Segments per ring (audio bins)
  const dataArray = useMemo(() => new Uint8Array(1024), []);
  
  // Refs for smooth state transitions
  const offsetRef = useRef(0);
  const signalRef = useRef(0);
  
  const { speed, radius, reactivity } = useControls('Visuals - Tunnel', {
    speed: { value: 20, min: 0, max: 100 },
    radius: { value: 12, min: 5, max: 20 },
    reactivity: { value: 8, min: 0, max: 20 }
  });

  useFrame((state, delta) => {
    if (!meshRef.current) return;

    // Calculate Audio Energy
    let energy = 0;
    if (isPlaying && analyzer) {
        analyzer.getByteFrequencyData(dataArray);
        let sum = 0;
        // Sample the bass/mid frequencies relevant to the tunnel
        for (let i = 0; i < segments; i++) {
            sum += dataArray[i];
        }
        energy = sum / (segments * 255);
    }

    // Smoothly interpolate signal strength
    // Target: If playing, baseline 1.0 + energy boost. If idle, baseline 0.0.
    const targetSignal = isPlaying ? 1.0 : 0.0;
    signalRef.current = MathUtils.lerp(signalRef.current, targetSignal, delta * 2.0);
    const signal = signalRef.current;

    // Accumulate offset based on current speed and signal (integration) prevents jumping
    // Idle state: constant slow drift (speed * 0.05)
    const currentSpeed = isPlaying ? speed : speed * 0.05;
    offsetRef.current += delta * currentSpeed;
    
    let instanceId = 0;
    
    // Base opacity for the whole tunnel
    const baseOpacity = MathUtils.lerp(0.05, 0.6, signal);

    for (let i = 0; i < count; i++) {
      let zPos = (i * 2 + offsetRef.current) % (count * 2);
      zPos -= count * 2;

      // Breathing effect when idle, energetic pulse when active
      const pulse = Math.sin(i * 0.1 + state.clock.elapsedTime) * 0.2;
      const ringScale = 1 + pulse * (isPlaying ? 1 : 0.2);

      for (let s = 0; s < segments; s++) {
        const angle = (s / segments) * Math.PI * 2;
        
        const freqIndex = Math.floor((s / segments) * 64);
        // Only use audio data if playing, otherwise 0
        const audioValue = isPlaying ? dataArray[freqIndex] / 255.0 : 0;
        
        const scale = 1 + audioValue * reactivity * Math.max(0, (zPos + 100)/100);

        dummy.position.set(
            Math.cos(angle) * radius * ringScale,
            Math.sin(angle) * radius * ringScale,
            zPos
        );
        
        dummy.rotation.set(0, 0, angle);
        // Flatten rings if signal is low
        dummy.scale.set(
            0.2 * (0.5 + 0.5 * signal), 
            scale, 
            0.2 * (0.5 + 0.5 * signal)
        );
        
        dummy.updateMatrix();
        meshRef.current.setMatrixAt(instanceId, dummy.matrix);
        
        // Fade colors when idle
        const hue = (0.4 + audioValue * 0.2 + (zPos * 0.01)) % 1;
        const saturation = 1 * signal;
        const lightness = (0.5 + audioValue * 0.5) * signal;
        
        const color = new Color().setHSL(hue, saturation, lightness);
        meshRef.current.setColorAt(instanceId, color);

        instanceId++;
      }
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
    
    // Update material opacity
    // We need to cast to any because basic material usually doesn't update opacity per frame cleanly in types
    if (meshRef.current.material) {
        (meshRef.current.material as any).opacity = baseOpacity;
    }
  });

  return (
    <instancedMesh ref={meshRef} args={[null, null, count * segments]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial 
        blending={AdditiveBlending} 
        transparent 
        opacity={0.6}
        wireframe={false} 
        toneMapped={false}
      />
    </instancedMesh>
  );
};