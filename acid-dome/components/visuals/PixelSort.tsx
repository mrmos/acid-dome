import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useVideoTexture } from '@react-three/drei';
import { useAudio } from '../AudioEngine';
import * as THREE from 'three';
import { useControls } from 'leva';

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uBass;
  uniform float uMid;
  uniform float uHigh;
  uniform float uSignal;
  uniform vec2 uResolution;
  uniform vec2 uTexResolution;
  uniform sampler2D uTexture;
  uniform float uThreshold;
  uniform float uSortPower;
  uniform float uGlitchAmount;
  uniform int uSourceMode; // 0: Video, 1: Grid, 2: Noise, 3: Plasma, 4: Liquid, 5: Quantum, 6: Bio

  // Helper to replicate background-size: cover
  vec2 coverUV(vec2 uv, vec2 resolution, vec2 texResolution) {
    float screenAspect = resolution.x / resolution.y;
    float texAspect = texResolution.x / texResolution.y;
    vec2 scale = vec2(1.0);
    
    if (screenAspect > texAspect) {
        scale = vec2(1.0, screenAspect / texAspect);
    } else {
        scale = vec2(texAspect / screenAspect, 1.0);
    }
    
    return (uv - 0.5) * scale + 0.5;
  }

  // Pseudo-random noise
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }
  
  vec2 hash2(vec2 p) {
    return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);
  }

  float getLuminance(vec3 c) {
    return dot(c, vec3(0.299, 0.587, 0.114));
  }

  // Pattern 1: Cyber Grid
  vec3 patternGrid(vec2 uv) {
    vec2 gridUV = fract(uv * 10.0 + vec2(uTime * 0.1, uTime * 0.05));
    float line = step(0.95, gridUV.x) + step(0.95, gridUV.y);
    
    // Checkerboard undertone
    float check = mod(floor(uv.x * 5.0 + uTime * 0.2) + floor(uv.y * 5.0), 2.0);
    
    vec3 pattern = vec3(0.02);
    pattern += vec3(0.0, 0.25, 0.15) * check;
    pattern += vec3(0.8, 0.9, 0.9) * line;
    
    // Color gradient overlay
    pattern.r += sin(uv.x + uTime) * 0.2;
    pattern.b += cos(uv.y - uTime) * 0.2;
    
    return pattern;
  }

  // Pattern 2: Analog Noise / Static
  vec3 patternNoise(vec2 uv) {
    float n = hash(uv * vec2(100.0, 500.0) + uTime * 10.0);
    
    // Tracking bars
    float bar = sin(uv.y * 10.0 + uTime * 2.0);
    float interference = step(0.9, sin(uv.y * 100.0 + uTime * 20.0));
    
    vec3 col = vec3(n);
    col += vec3(0.1) * bar;
    col += vec3(0.5) * interference * uHigh;
    
    // Green tint
    col *= vec3(0.8, 1.0, 0.9);
    
    return col;
  }

  // Pattern 3: Color Plasma
  vec3 patternPlasma(vec2 uv) {
    float v = 0.0;
    vec2 c = uv * 4.0 - vec2(2.0);
    
    v += sin((c.x + uTime));
    v += sin((c.y + uTime) / 2.0);
    v += sin((c.x + c.y + uTime) / 2.0);
    
    c += vec2(sin(uTime / 3.0), cos(uTime / 2.0));
    v += sin(sqrt(c.x * c.x + c.y * c.y + 1.0) + uTime);
    
    v = v / 2.0;
    
    vec3 col = vec3(sin(v * 3.1415), sin(v * 3.1415 + 2.0), sin(v * 3.1415 + 4.0));
    return col * 0.5 + 0.5;
  }

  // Pattern 4: Liquid Metal (Iterative Domain Warping)
  vec3 patternLiquidMetal(vec2 uv) {
    vec2 p = uv * 3.0 - 1.5;
    float t = uTime * 0.2;
    
    for(int i = 1; i < 6; i++) {
        float fi = float(i);
        p.x += 0.3 / fi * sin(fi * 3.0 * p.y + t + 0.3 * fi) + 1.0;
        p.y += 0.3 / fi * cos(fi * 3.0 * p.x + t + 0.3 * (fi+10.0)) - 1.0;
    }
    
    float r = cos(p.x + p.y + 1.0) * 0.5 + 0.5;
    float g = sin(p.x + p.y + 1.0) * 0.5 + 0.5;
    float b = (sin(p.x + p.y) + cos(p.x + p.y)) * 0.5 + 0.5;
    
    vec3 col = vec3(r, g, b);
    col = smoothstep(0.1, 0.9, col); // High contrast
    col = pow(col, vec3(1.5));
    
    return col;
  }

  // Pattern 5: Quantum Flux (Interference Fields)
  vec3 patternQuantumFlux(vec2 uv) {
    vec2 p = (uv - 0.5) * 2.0;
    float t = uTime * 0.4;
    float d = length(p);
    
    // Interference of multiple wave fronts
    float v1 = sin(p.x * 10.0 + t);
    float v2 = sin(p.y * 12.0 - t * 1.5);
    float v3 = sin((p.x + p.y) * 8.0 + t * 0.5);
    float v4 = sin(d * 15.0 - t * 2.0);
    
    float interference = v1 + v2 + v3 + v4;
    
    float r = sin(interference + t) * 0.5 + 0.5;
    float g = sin(interference + t + 2.0) * 0.5 + 0.5;
    float b = sin(interference + t + 4.0) * 0.5 + 0.5;
    
    vec3 col = vec3(r, g, b);
    
    // Electric sparks
    float spark = step(0.98, sin(interference * 5.0 + t * 10.0));
    col += vec3(spark) * 0.8;
    
    return col;
  }

  // Pattern 6: Synthetic Bio (Animated Voronoi)
  vec3 patternSyntheticBio(vec2 uv) {
    vec2 st = uv * 6.0; 
    vec2 i_st = floor(st);
    vec2 f_st = fract(st);
    
    float m_dist = 1.0;
    
    for (int y= -1; y <= 1; y++) {
        for (int x= -1; x <= 1; x++) {
            vec2 neighbor = vec2(float(x),float(y));
            vec2 point = hash2(i_st + neighbor);
            point = 0.5 + 0.5*sin(uTime * 0.5 + 6.2831*point);
            vec2 diff = neighbor + point - f_st;
            float dist = length(diff);
            m_dist = min(m_dist, dist);
        }
    }
    
    // Deep organic palette
    vec3 col = vec3(0.05, 0.2, 0.3);
    col = mix(col, vec3(0.1, 0.8, 0.7), 1.0 - smoothstep(0.0, 0.5, m_dist));
    col += vec3(1.0, 0.2, 0.5) * step(0.98, 1.0 - m_dist); // Nuclei
    
    // Cell walls
    col += vec3(0.8) * smoothstep(0.05, 0.0, abs(m_dist - 0.5));

    return col;
  }

  vec3 getSourceColor(vec2 uv) {
    if (uSourceMode == 1) return patternGrid(uv);
    if (uSourceMode == 2) return patternNoise(uv);
    if (uSourceMode == 3) return patternPlasma(uv);
    if (uSourceMode == 4) return patternLiquidMetal(uv);
    if (uSourceMode == 5) return patternQuantumFlux(uv);
    if (uSourceMode == 6) return patternSyntheticBio(uv);
    return texture2D(uTexture, uv).rgb;
  }

  void main() {
    // 0. Correct Aspect Ratio
    vec2 uv = coverUV(vUv, uResolution, uTexResolution);

    // 1. Get Source for Analysis
    vec3 src = getSourceColor(uv);
    float luma = getLuminance(src);
    
    // 2. Sorting Direction based on Bass
    float sortDir = step(0.5, uBass); 
    vec2 direction = mix(vec2(1.0, 0.0), vec2(0.0, 1.0), sortDir);
    
    // Threshold mask
    float sortMask = step(uThreshold, luma) * step(luma, uThreshold + uMid * 2.0);
    
    // Displacement
    float audioFactor = uBass * 0.5 + 0.5; 
    float displacement = sortMask * uSortPower * audioFactor * sin(luma * 15.0 + uTime * 2.0);
    
    vec2 sortedUV = uv + direction * displacement;
    
    // 3. Glitch / RGB Split
    float slice = step(0.95, sin(uv.y * 50.0 + uTime * 20.0)) * uHigh;
    
    float rgbBase = uGlitchAmount * 0.01; 
    float rgbAudio = uGlitchAmount * uHigh * 0.04;
    float rgbSplit = rgbBase + rgbAudio;
    
    vec2 rUV = sortedUV + vec2(rgbSplit, 0.0) + slice * 0.02;
    vec2 gUV = sortedUV;
    vec2 bUV = sortedUV - vec2(rgbSplit, 0.0) - slice * 0.02;
    
    vec3 finalCol;
    
    // Sample source at distorted coordinates
    finalCol.r = getSourceColor(rUV).r;
    finalCol.g = getSourceColor(gUV).g;
    finalCol.b = getSourceColor(bUV).b;
    
    // 4. Idle State Mix
    vec3 clean = getSourceColor(uv);
    float mixFactor = max(0.2, uSignal);
    finalCol = mix(clean, finalCol, mixFactor);
    
    // 5. Digital Noise Overlay
    float n = hash(uv * 100.0 + uTime) * 0.1;
    finalCol += vec3(n) * (uHigh + 0.2);
    
    // Scanlines
    finalCol *= 0.9 + 0.1 * sin(uv.y * 200.0);

    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

export const PixelSort: React.FC = () => {
  const { analyzer, isPlaying } = useAudio();
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const { size } = useThree();
  const dataArray = useMemo(() => new Uint8Array(1024), []);
  const signalRef = useRef(0);

  const { videoUrl, sourceMode, threshold, sortPower, glitchAmount } = useControls('Visuals - Pixel Sort', {
    videoUrl: { 
      value: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
      label: 'Video URL'
    },
    sourceMode: {
      options: ['Video', 'Cyber Grid', 'Analog Noise', 'Color Plasma', 'Liquid Metal', 'Quantum Flux', 'Synthetic Bio'],
      value: 'Color Plasma',
      label: 'Input Source'
    },
    threshold: { value: 0.25, min: 0, max: 1, label: 'Luma Threshold' },
    sortPower: { value: 0.4, min: 0, max: 1.0, label: 'Sort Length' },
    glitchAmount: { value: 1.2, min: 0, max: 3.0, label: 'RGB Split' }
  });

  // Load Video Texture
  const texture = useVideoTexture(videoUrl, {
    unsuspend: 'canplay',
    muted: true,
    loop: true,
    start: true,
    crossOrigin: 'Anonymous',
    playsInline: true
  });

  useEffect(() => {
    if(texture.image) {
        const vid = texture.image as HTMLVideoElement;
        if(vid.paused) vid.play().catch(() => {});
    }
  }, [texture]);

  useFrame((state, delta) => {
    if (!materialRef.current) return;

    let bass = 0, mid = 0, high = 0;

    if (isPlaying && analyzer) {
        analyzer.getByteFrequencyData(dataArray);
        bass = dataArray.slice(0, 10).reduce((a,b)=>a+b,0) / (10 * 255);
        mid = dataArray.slice(100, 150).reduce((a,b)=>a+b,0) / (50 * 255);
        high = dataArray.slice(400, 500).reduce((a,b)=>a+b,0) / (100 * 255);
    }

    const targetSignal = isPlaying ? 1.0 : 0.0;
    signalRef.current = THREE.MathUtils.lerp(signalRef.current, targetSignal, delta * 2.0);
    
    const u = materialRef.current.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uSignal.value = signalRef.current;
    u.uResolution.value.set(size.width, size.height);
    
    if (texture.image) {
      u.uTexResolution.value.set(texture.image.videoWidth || 1, texture.image.videoHeight || 1);
    }
    
    u.uBass.value = THREE.MathUtils.lerp(u.uBass.value, bass, 0.2);
    u.uMid.value = THREE.MathUtils.lerp(u.uMid.value, mid, 0.2);
    u.uHigh.value = THREE.MathUtils.lerp(u.uHigh.value, high, 0.2);
    
    u.uThreshold.value = threshold;
    u.uSortPower.value = sortPower;
    u.uGlitchAmount.value = glitchAmount;
    
    // Map string selection to integer
    const modeMap: {[key: string]: number} = {
        'Video': 0,
        'Cyber Grid': 1,
        'Analog Noise': 2,
        'Color Plasma': 3,
        'Liquid Metal': 4,
        'Quantum Flux': 5,
        'Synthetic Bio': 6
    };
    u.uSourceMode.value = modeMap[sourceMode] || 0;
  });

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uSignal: { value: 0 },
    uResolution: { value: new THREE.Vector2() },
    uTexResolution: { value: new THREE.Vector2(16, 9) },
    uTexture: { value: texture },
    uBass: { value: 0 },
    uMid: { value: 0 },
    uHigh: { value: 0 },
    uThreshold: { value: 0.3 },
    uSortPower: { value: 0.5 },
    uGlitchAmount: { value: 0.5 },
    uSourceMode: { value: 0 }
  }), [texture]);

  useEffect(() => {
    if (materialRef.current) {
      materialRef.current.uniforms.uTexture.value = texture;
    }
  }, [texture]);

  return (
    <mesh>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={materialRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
  );
};