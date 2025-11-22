import React, { useRef, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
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
  uniform vec2 uResolution;
  uniform float uMorphSpeed;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uSignal; // New uniform for overall intensity

  float sdSphere(vec3 p, float s) {
    return length(p) - s;
  }

  float sdBox(vec3 p, vec3 b) {
    vec3 q = abs(p) - b;
    return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
  }

  float sdOctahedron(vec3 p, float s) {
    p = abs(p);
    return (p.x + p.y + p.z - s) * 0.57735027;
  }
  
  float sdTorus(vec3 p, vec2 t) {
    vec2 q = vec2(length(p.xz) - t.x, p.y);
    return length(q) - t.y;
  }

  float smin(float a, float b, float k) {
    float res = exp2(-k * a) + exp2(-k * b);
    return -log2(res) / k;
  }
  
  mat2 rot(float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, -s, s, c);
  }
  
  vec3 opTwist(vec3 p, float k) {
    float c = cos(k * p.y);
    float s = sin(k * p.y);
    mat2 m = mat2(c, -s, s, c);
    vec3 q = vec3(m * p.xz, p.y);
    return vec3(q.x, q.z, q.y);
  }

  float map(vec3 p) {
    vec3 q = p;
    
    q.xz *= rot(uTime * 0.2);
    q.xy *= rot(uTime * 0.15);
    
    // Reduce twist intensity when idle
    float twistAmt = (sin(uTime) * 0.5 + uMid * 1.5) * uSignal;
    q = opTwist(q, twistAmt);
    
    float t = uTime * uMorphSpeed;
    float cycle = mod(t, 4.0);
    float ease = smoothstep(0.0, 1.0, fract(t));
    
    float scale = 0.9 + uBass * 0.2;
    
    float d1 = sdOctahedron(q, 1.3 * scale);
    float d2 = sdBox(q, vec3(1.0 * scale));
    float d3 = sdSphere(q, 1.2 * scale);
    float d4 = sdTorus(q, vec2(1.0 * scale, 0.4));
    
    float mainShape = d1;
    if (cycle < 1.0) mainShape = mix(d1, d2, ease);
    else if (cycle < 2.0) mainShape = mix(d2, d3, ease);
    else if (cycle < 3.0) mainShape = mix(d3, d4, ease);
    else mainShape = mix(d4, d1, ease);
    
    vec3 sPos = q;
    sPos.x += sin(uTime * 3.0) * 1.5;
    sPos.z += cos(uTime * 2.5) * 1.5;
    float satellite = sdSphere(sPos, 0.4 * (1.0 + uHigh));
    
    float blendFactor = 6.0 - (uBass * 4.0); 
    float final = smin(mainShape, satellite, blendFactor);
    
    float displacement = sin(q.x * 20.0) * sin(q.y * 20.0) * sin(q.z * 20.0) * uHigh * 0.04;
    
    return final + displacement;
  }

  vec3 calcNormal(vec3 p) {
    vec2 e = vec2(0.001, 0.0);
    return normalize(vec3(
      map(p + e.xyy) - map(p - e.xyy),
      map(p + e.yxy) - map(p - e.yxy),
      map(p + e.yyx) - map(p - e.yyx)
    ));
  }

  void main() {
    vec2 uv = (vUv - 0.5) * 2.0;
    uv.x *= uResolution.x / uResolution.y;
    
    vec3 ro = vec3(0.0, 0.0, 3.5);
    vec3 rd = normalize(vec3(uv, -1.5));
    
    float t = 0.0;
    float d = 0.0;
    int i = 0;
    for(i = 0; i < 64; i++) {
      vec3 p = ro + rd * t;
      d = map(p);
      t += d;
      if(d < 0.001 || t > 20.0) break;
    }
    
    vec3 col = vec3(0.0);
    
    if(t < 20.0) {
      vec3 p = ro + rd * t;
      vec3 n = calcNormal(p);
      vec3 ref = reflect(-rd, n);
      
      vec3 lightPos = vec3(2.0, 5.0, 5.0);
      vec3 lightDir = normalize(lightPos - p);
      
      float diff = max(dot(n, lightDir), 0.0);
      float spec = pow(max(dot(ref, lightDir), 0.0), 32.0);
      float fresnel = pow(clamp(1.0 + dot(rd, n), 0.0, 1.0), 4.0);
      
      // Dim colors based on signal
      vec3 dimmedA = mix(vec3(0.02), uColorA, uSignal);
      vec3 dimmedB = mix(vec3(0.0), uColorB, uSignal);
      
      vec3 surfaceColor = mix(dimmedA, dimmedB, uBass);
      
      col = surfaceColor * (diff + 0.2);
      col += vec3(0.0, 1.0, 0.8) * fresnel * 2.0 * uSignal; // Reduce rim light
      col += vec3(1.0) * spec * uSignal; // Reduce specular
      
      col *= 1.0 - float(i)/64.0;
    } else {
        float grid = step(0.98, fract(uv.x * 10.0)) + step(0.98, fract(uv.y * 10.0));
        col = vec3(0.0, 0.05, 0.1) * (1.0 - length(uv)*0.8) * (0.5 + 0.5 * uSignal);
        col += vec3(0.0, 0.3, 0.2) * grid * 0.1 * (0.5 + uHigh * uSignal);
    }
    
    col = pow(col, vec3(0.4545));

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const SdfShape: React.FC = () => {
  const { analyzer, isPlaying } = useAudio();
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const { size } = useThree();
  const dataArray = useMemo(() => new Uint8Array(1024), []);
  
  // Time accumulator to prevent jumps when slowing down
  const timeRef = useRef(0);
  const signalRef = useRef(0);

  const { morphSpeed, colorA, colorB } = useControls('Visuals - SDF', {
    morphSpeed: { value: 0.4, min: 0.1, max: 2.0 },
    colorA: { value: '#003333', label: 'Base Color' },
    colorB: { value: '#cc1a1a', label: 'Bass Color' }
  });

  useFrame((state, delta) => {
    if (!materialRef.current) return;
    
    let bass = 0, mid = 0, high = 0;

    if (isPlaying && analyzer) {
        analyzer.getByteFrequencyData(dataArray);
        bass = dataArray[2] / 255.0; 
        mid = dataArray[100] / 255.0; 
        high = dataArray[400] / 255.0; 
    }

    // Smooth signal transition
    const targetSignal = isPlaying ? 1.0 : 0.0;
    signalRef.current = THREE.MathUtils.lerp(signalRef.current, targetSignal, delta * 2.0);
    const signal = signalRef.current;

    // Accumulate time manually
    // When idle (signal=0), time moves very slowly (0.1x)
    const timeSpeed = 1.0 * (0.1 + 0.9 * signal);
    timeRef.current += delta * timeSpeed;

    const u = materialRef.current.uniforms;
    u.uTime.value = timeRef.current;
    u.uSignal.value = signal;
    u.uResolution.value.set(size.width, size.height);
    
    // Damped audio values
    u.uBass.value = THREE.MathUtils.lerp(u.uBass.value, bass, 0.2);
    u.uMid.value = THREE.MathUtils.lerp(u.uMid.value, mid, 0.1);
    u.uHigh.value = THREE.MathUtils.lerp(u.uHigh.value, high, 0.1);
    
    u.uMorphSpeed.value = morphSpeed;
    u.uColorA.value.set(colorA);
    u.uColorB.value.set(colorB);
  });

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uSignal: { value: 0 },
    uResolution: { value: new THREE.Vector2() },
    uBass: { value: 0 },
    uMid: { value: 0 },
    uHigh: { value: 0 },
    uMorphSpeed: { value: 0.4 },
    uColorA: { value: new THREE.Color('#003333') },
    uColorB: { value: new THREE.Color('#cc1a1a') }
  }), []);

  return (
    <mesh frustumCulled={false}>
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