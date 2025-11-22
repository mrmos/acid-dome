import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { InstancedMesh, Object3D, Color, Vector3, AdditiveBlending, MathUtils } from 'three';
import { useAudio } from '../AudioEngine';
import { createNoise3D } from 'simplex-noise';
import { useControls } from 'leva';

export const ParticleSwarm: React.FC = () => {
  const { analyzer, isPlaying } = useAudio();
  const meshRef = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const noise3D = useMemo(() => createNoise3D(), []);
  const signalRef = useRef(0);
  
  const COUNT = 4000;
  const dataArray = useMemo(() => new Uint8Array(1024), []);
  
  const { chaos, gravity, energy, hueBase } = useControls('Visuals - Swarm', {
    chaos: { value: 0.08, min: 0, max: 0.2, label: 'Turbulence' },
    gravity: { value: 0.008, min: 0, max: 0.05, label: 'Containment' },
    energy: { value: 0.8, min: 0, max: 3, label: 'Audio Reaction' },
    hueBase: { value: 0.6, min: 0, max: 1, label: 'Color Hue' }
  });

  // Store particle state
  const particles = useMemo(() => {
    const temp = [];
    for (let i = 0; i < COUNT; i++) {
      temp.push({
        pos: new Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10),
        velocity: new Vector3(0, 0, 0),
        life: Math.random(),
        seed: Math.random() * 100
      });
    }
    return temp;
  }, []);

  useFrame((state, delta) => {
    if (!meshRef.current) return;
    
    let bass = 0;
    if (isPlaying && analyzer) {
        analyzer.getByteFrequencyData(dataArray);
        for(let i=0; i<10; i++) bass += dataArray[i];
        bass = bass / 10 / 255;
    }

    // Smooth signal transition
    const targetSignal = isPlaying ? 1.0 : 0.0;
    signalRef.current = MathUtils.lerp(signalRef.current, targetSignal, delta * 1.5);
    const signal = signalRef.current;

    const t = state.clock.elapsedTime;

    particles.forEach((particle, i) => {
      // Scale physics forces by signal
      // When idle (signal near 0), chaos drops significantly, gravity softens
      const currentChaos = MathUtils.lerp(chaos * 0.1, chaos, signal); 
      
      // Curl Noise
      const scale = currentChaos;
      const x = particle.pos.x * scale + t * 0.15;
      const y = particle.pos.y * scale + t * 0.15;
      const z = particle.pos.z * scale;

      const n1 = noise3D(x, y, z);
      const n2 = noise3D(x + 100, y + 100, z + 100);
      const n3 = noise3D(x + 200, y + 200, z + 200);

      particle.velocity.x += n1 * 0.03 * (0.2 + 0.8 * signal);
      particle.velocity.y += n2 * 0.03 * (0.2 + 0.8 * signal);
      particle.velocity.z += n3 * 0.03 * (0.2 + 0.8 * signal);

      // Gravity Well
      const dist = particle.pos.length();
      const containmentRadius = 15;
      const gravityStrength = gravity + (Math.max(0, dist - containmentRadius) * 0.005);

      // Apply gravity
      particle.velocity.x -= particle.pos.x * gravityStrength;
      particle.velocity.y -= particle.pos.y * gravityStrength;
      particle.velocity.z -= particle.pos.z * gravityStrength;

      // Audio Reactive Impulse (only when playing)
      if (bass > 0.5 && signal > 0.1) {
          const pushDir = particle.pos.clone().normalize();
          pushDir.x += (Math.random() - 0.5) * 0.5;
          pushDir.y += (Math.random() - 0.5) * 0.5;
          pushDir.z += (Math.random() - 0.5) * 0.5;
          pushDir.normalize();

          const force = bass * energy * signal; 
          particle.velocity.addScaledVector(pushDir, force);
      }

      // Friction
      particle.velocity.multiplyScalar(0.93);
      particle.pos.add(particle.velocity);

      // Respawn
      if (dist > 60) {
        particle.pos.set(
            (Math.random() - 0.5) * 5,
            (Math.random() - 0.5) * 5,
            (Math.random() - 0.5) * 5
        );
        particle.velocity.set(0,0,0);
      }

      dummy.position.copy(particle.pos);
      const lookTarget = particle.pos.clone().add(particle.velocity);
      dummy.lookAt(lookTarget);
      
      const speed = particle.velocity.length();
      const s = 0.1 + bass * 0.2;
      
      // Shrink particles when idle
      const idleScaleFactor = 0.1 + 0.9 * signal;
      const finalScale = s * idleScaleFactor;
      
      const stretch = Math.min(speed * 4, 3) * signal; // No stretch when idle
      dummy.scale.set(finalScale, finalScale, finalScale + stretch);

      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);

      const intensity = Math.min(1, speed * 1.5);
      const col = new Color();
      
      // Desaturate and dim when idle
      const h = hueBase - (intensity * 0.1);
      const sat = 0.9 * signal;
      const light = (0.4 + intensity * 0.6) * (0.2 + 0.8 * signal);
      
      col.setHSL(h, sat, light); 
      meshRef.current!.setColorAt(i, col);
    });

    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[null, null, COUNT]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial 
        color="#ffffff" 
        emissive="#0088ff"
        emissiveIntensity={1}
        blending={AdditiveBlending}
        transparent={true}
        opacity={0.8}
        toneMapped={false}
      />
    </instancedMesh>
  );
};