import React, { Suspense, useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { 
  EffectComposer, 
  Bloom, 
  ChromaticAberration, 
  Noise, 
  Vignette, 
  Scanline, 
  Glitch,
  HueSaturation,
  BrightnessContrast
} from '@react-three/postprocessing';
import { BlendFunction, GlitchMode } from 'postprocessing';
import { useControls, folder } from 'leva';
import * as THREE from 'three';
import { VisualMode } from '../types';
import { Tunnel } from './visuals/Tunnel';
import { ParticleSwarm } from './visuals/ParticleSwarm';
import { SdfShape } from './visuals/SdfShape';
import { PixelSort } from './visuals/PixelSort';
import { WaveformTerrain } from './visuals/WaveformTerrain';
import { CyberHud } from './visuals/CyberHud';
import { Mandelbulb } from './visuals/Mandelbulb';
import { useAudio, AudioContext } from './AudioEngine';

interface VisualizerProps {
  mode: VisualMode;
}

// Use PropsWithChildren for better type safety with React 18+
const ContextBridge = ({ data, children }: React.PropsWithChildren<{ data: any }>) => {
  return (
    <AudioContext.Provider value={data}>
      {children}
    </AudioContext.Provider>
  );
};

const Effects: React.FC = () => {
  const { analyzer, isPlaying } = useAudio();
  
  const { 
    enableBloom, bloomThreshold, bloomIntensity, bloomRadius,
    enableGlitch, glitchRatio,
    enableChroma, chromaOffset,
    enableCRT, noiseOpacity, scanlineDensity,
    enableGrading, saturation, contrast
  } = useControls('Post Processing', {
    Bloom: folder({
      enableBloom: { value: true, label: 'Enable' },
      bloomThreshold: { value: 0.4, min: 0, max: 1 },
      bloomIntensity: { value: 1.5, min: 0, max: 3 },
      bloomRadius: { value: 0.7, min: 0, max: 1.5 }
    }),
    Glitch: folder({
      enableGlitch: { value: true, label: 'Enable' },
      glitchRatio: { value: 0.6, min: 0, max: 1, label: 'Frequency' } 
    }),
    Chromatic: folder({
      enableChroma: { value: true, label: 'Enable' },
      chromaOffset: { value: 0.004, min: 0, max: 0.02 }
    }),
    CRT: folder({
      enableCRT: { value: true, label: 'Enable' },
      noiseOpacity: { value: 0.15, min: 0, max: 0.5 },
      scanlineDensity: { value: 1.5, min: 0.1, max: 4 }
    }),
    Grading: folder({
      enableGrading: { value: true, label: 'Enable' },
      saturation: { value: 0.1, min: -1, max: 1 },
      contrast: { value: 0.2, min: -1, max: 1 }
    })
  });

  // Refs for direct manipulation of effects without re-renders
  const bloomRef = useRef<any>(null);
  const chromaRef = useRef<any>(null);
  const noiseRef = useRef<any>(null);
  const glitchRef = useRef<any>(null);
  
  // Audio analysis state
  const dataArray = useMemo(() => new Uint8Array(1024), []);
  const audioState = useRef({ bass: 0, kick: 0 });

  // Memoize Glitch vectors to prevent re-creation every frame (fixes Circular JSON error and performance)
  // Glitch effect expects Vector2(min, max) for these properties
  const glitchDelay = useMemo(() => new THREE.Vector2(0.5, 2.5), []);
  const glitchDuration = useMemo(() => new THREE.Vector2(0.1, 0.3), []);
  const glitchStrength = useMemo(() => new THREE.Vector2(0.3, 0.6), []);

  useFrame(() => {
    let bass = 0;
    
    if (isPlaying && analyzer) {
        analyzer.getByteFrequencyData(dataArray);
        // Average bass frequencies (approx 0-100Hz)
        let sum = 0;
        for(let i=0; i<10; i++) sum += dataArray[i];
        bass = (sum / 10) / 255;
    }

    // Smooth bass value for effects
    audioState.current.bass = THREE.MathUtils.lerp(audioState.current.bass, bass, 0.15);
    const smoothedBass = audioState.current.bass;

    // --- 1. Bloom Reactivity ---
    if (bloomRef.current && enableBloom) {
        // Pulse intensity with bass
        bloomRef.current.intensity = bloomIntensity + (smoothedBass * 1.5);
    }

    // --- 2. Chromatic Aberration Pulse ---
    if (chromaRef.current && enableChroma) {
        const offset = chromaOffset + (smoothedBass * 0.01);
        // Fix: offset property might not be fully initialized or wrapped, safe assignment
        if (chromaRef.current.offset) {
          chromaRef.current.offset.x = offset;
          chromaRef.current.offset.y = offset;
        }
    }

    // --- 3. Noise Static ---
    if (noiseRef.current && enableCRT) {
        noiseRef.current.opacity = noiseOpacity + (smoothedBass * 0.15);
    }
  });

  return (
    <EffectComposer enableNormalPass={false} disableNormalPass>
      {enableBloom && (
        <Bloom 
            ref={bloomRef}
            luminanceThreshold={bloomThreshold} 
            mipmapBlur 
            intensity={bloomIntensity} 
            radius={bloomRadius}
        />
      )}
      
      {enableGlitch && (
        <Glitch 
            ref={glitchRef}
            delay={glitchDelay}
            duration={glitchDuration}
            strength={glitchStrength}
            mode={GlitchMode.SPORADIC} 
            ratio={glitchRatio} // Probability
        />
      )}

      {enableChroma && (
        <ChromaticAberration 
            ref={chromaRef}
            offset={[chromaOffset, chromaOffset]}
            radialModulation={true}
            modulationOffset={0.7}
        />
      )}

      {enableCRT && (
        <>
            <Scanline density={scanlineDensity} opacity={0.25} scrollSpeed={0.05} />
            <Noise ref={noiseRef} opacity={noiseOpacity} blendFunction={BlendFunction.OVERLAY} />
            <Vignette eskil={false} offset={0.1} darkness={1.1} />
        </>
      )}
      
      {enableGrading && (
        <>
            <HueSaturation saturation={saturation} hue={0} />
            <BrightnessContrast brightness={-0.05} contrast={contrast} />
        </>
      )}
    </EffectComposer>
  );
};

export const Visualizer: React.FC<VisualizerProps> = ({ mode }) => {
  const audioData = useAudio();
  const disableOrbit = mode === VisualMode.CYBER_HUD || mode === VisualMode.MANDELBULB;

  return (
    <div className="absolute inset-0 z-0">
      <Canvas
        camera={{ position: [0, 0, 20], fov: 75 }}
        gl={{ 
            antialias: false, 
            powerPreference: "high-performance",
            stencil: false,
            depth: true
        }}
        dpr={[1, 2]}
      >
        <color attach="background" args={['#000000']} />
        <fog attach="fog" args={['#000000', 10, 50]} />
        
        <ambientLight intensity={0.5} />
        <pointLight position={[10, 10, 10]} intensity={1} />

        <Suspense fallback={null}>
          <ContextBridge data={audioData}>
            {mode === VisualMode.SPECTRAL_TUNNEL && <Tunnel />}
            {mode === VisualMode.PARTICLE_SWARM && <ParticleSwarm />}
            {mode === VisualMode.SDF_POLYHEDRA && <SdfShape />}
            {mode === VisualMode.PIXEL_SORT && <PixelSort />}
            {mode === VisualMode.WAVEFORM_TERRAIN && <WaveformTerrain />}
            {mode === VisualMode.CYBER_HUD && <CyberHud />}
            {mode === VisualMode.MANDELBULB && <Mandelbulb />}
          </ContextBridge>
        </Suspense>

        <OrbitControls 
          makeDefault
          autoRotate={!disableOrbit} 
          autoRotateSpeed={0.5} 
          enableZoom={!disableOrbit} 
          maxPolarAngle={Math.PI / 1.5} 
          minPolarAngle={Math.PI / 3}
          enabled={!disableOrbit} 
        />
        
        <ContextBridge data={audioData}>
            <Effects />
        </ContextBridge>

      </Canvas>
    </div>
  );
};