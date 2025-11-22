import { MutableRefObject } from 'react';
import React from 'react';

export enum VisualMode {
  SPECTRAL_TUNNEL = 'SPECTRAL_TUNNEL',
  SDF_POLYHEDRA = 'SDF_POLYHEDRA',
  PARTICLE_SWARM = 'PARTICLE_SWARM',
  PIXEL_SORT = 'PIXEL_SORT',
  WAVEFORM_TERRAIN = 'WAVEFORM_TERRAIN',
  CYBER_HUD = 'CYBER_HUD',
  MANDELBULB = 'MANDELBULB',
}

export interface AudioData {
  analyzer: AnalyserNode | null;
  dataArray: Uint8Array;
  frequencyBinCount: number;
  isPlaying: boolean;
  togglePlay: () => void;
  volume: number;
  setVolume: (v: number) => void;
  initAudio: () => Promise<void>;
}

export interface VisualizationProps {
  analyzerRef: MutableRefObject<AnalyserNode | null>;
}

// Augment React's JSX namespace to support R3F elements
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      instancedMesh: any;
      boxGeometry: any;
      meshBasicMaterial: any;
      meshStandardMaterial: any;
      mesh: any;
      planeGeometry: any;
      cylinderGeometry: any;
      shaderMaterial: any;
      color: any;
      fog: any;
      ambientLight: any;
      pointLight: any;
      circleGeometry: any;
      ringGeometry: any;
      [elemName: string]: any;
    }
  }
}

// Also augment global JSX for wider compatibility
declare global {
  namespace JSX {
    interface IntrinsicElements {
      instancedMesh: any;
      boxGeometry: any;
      meshBasicMaterial: any;
      meshStandardMaterial: any;
      mesh: any;
      planeGeometry: any;
      cylinderGeometry: any;
      shaderMaterial: any;
      color: any;
      fog: any;
      ambientLight: any;
      pointLight: any;
      circleGeometry: any;
      ringGeometry: any;
      [elemName: string]: any;
    }
  }
}