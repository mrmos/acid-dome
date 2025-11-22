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
  uniform vec2 uResolution;
  uniform vec3 uCameraPos;
  uniform vec3 uCameraTarget;
  
  // Audio Uniforms
  uniform float uBass;
  uniform float uMid;
  uniform float uHigh;
  uniform float uSignal;
  
  // Fractal Config
  uniform float uPower;
  uniform float uDetail;
  uniform vec3 uColorMain;
  uniform vec3 uColorGlow;
  
  #define MAX_STEPS 100
  #define MIN_DIST 0.001
  #define MAX_DIST 10.0
  
  // Distance Estimator for Mandelbulb
  // z = z^8 + c
  // Converting to polar coordinates for 3D rotation
  float DE(vec3 pos, out float trap) {
    vec3 z = pos;
    float dr = 1.0;
    float r = 0.0;
    trap = 1e10; // Initialize orbit trap
    
    // Morph power based on Bass
    float power = uPower + (uBass * 2.0); 
    
    // Iteration count varies with detail setting
    int iterations = 8 + int(uDetail * 4.0);
    
    for (int i = 0; i < 12; i++) {
        if (i > iterations) break;
        
        r = length(z);
        
        // Orbit Trap: capturing minimum distance to origin for coloring
        trap = min(trap, r);
        
        if (r > 2.0) break;
        
        // Convert to polar
        float theta = acos(z.z / r);
        float phi = atan(z.y, z.x);
        
        // Mandelbulb Power Formula scale derivative
        dr = pow(r, power - 1.0) * power * dr + 1.0;
        
        // Scale and rotate
        float zr = pow(r, power);
        theta = theta * power;
        phi = phi * power;
        
        // Add rotation to whole structure based on time
        float rot = uTime * 0.1;
        // phi += rot; 
        
        // Back to cartesian
        z = zr * vec3(sin(theta) * cos(phi), sin(theta) * sin(phi), cos(theta));
        z += pos;
    }
    
    // Distance estimator formula
    return 0.5 * log(r) * r / dr;
  }

  // Normal calculation using finite difference
  vec3 calcNormal(vec3 p) {
    float trap; // dummy
    vec2 e = vec2(0.001, 0.0);
    return normalize(vec3(
      DE(p + e.xyy, trap) - DE(p - e.xyy, trap),
      DE(p + e.yxy, trap) - DE(p - e.yxy, trap),
      DE(p + e.yyx, trap) - DE(p - e.yyx, trap)
    ));
  }

  // Soft shadows
  float softShadow(vec3 ro, vec3 rd, float k) {
    float res = 1.0;
    float t = 0.01;
    float trap;
    for(int i=0; i<32; i++) {
        float h = DE(ro + rd*t, trap);
        res = min(res, k*h/t);
        t += h;
        if(res < 0.001 || t > 2.0) break;
    }
    return clamp(res, 0.0, 1.0);
  }

  void main() {
    // Normalize UV
    vec2 uv = (vUv - 0.5) * 2.0;
    uv.x *= uResolution.x / uResolution.y;
    
    // Camera System
    vec3 ro = uCameraPos;
    vec3 ta = uCameraTarget;
    
    vec3 ww = normalize(ta - ro);
    vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
    vec3 vv = normalize(cross(uu, ww));
    
    // Field of View zoom logic
    float fov = 1.5 - (uBass * 0.2); // Bass hits kick the camera back slightly
    vec3 rd = normalize(uv.x * uu + uv.y * vv + fov * ww);
    
    // Raymarching Loop
    float t = 0.0;
    float d = 0.0;
    float trap = 0.0; // Orbit trap value for coloring
    float minTrap = 1e10;
    
    int steps = 0;
    for(int i = 0; i < MAX_STEPS; i++) {
        vec3 p = ro + rd * t;
        d = DE(p, trap);
        minTrap = min(minTrap, trap); // Accumulate trap
        if(d < MIN_DIST || t > MAX_DIST) break;
        t += d;
        steps = i;
    }
    
    vec3 col = vec3(0.0);
    
    if (t < MAX_DIST) {
        vec3 p = ro + rd * t;
        vec3 n = calcNormal(p);
        
        // Lighting
        vec3 lightPos = vec3(2.0, 5.0, -3.0);
        vec3 lightDir = normalize(lightPos - p);
        
        float diff = max(dot(n, lightDir), 0.0);
        float spec = pow(max(dot(reflect(-lightDir, n), -rd), 0.0), 16.0);
        float shadow = softShadow(p, lightDir, 8.0);
        
        // Ambient Occlusion approximation based on steps
        float ao = 1.0 - float(steps) / float(MAX_STEPS);
        
        // Coloring based on orbit trap (min distance to origin during iteration)
        // This reveals the mathematical structure
        float tNorm = minTrap;
        
        vec3 baseColor = mix(uColorMain, uColorGlow, sin(tNorm * 10.0 + uTime) * 0.5 + 0.5);
        
        // Audio Reactive Surface
        // Highs make the surface shimmer/metallic
        baseColor += vec3(spec) * uHigh * 2.0;
        
        // Mids shift the hue
        baseColor = mix(baseColor, vec3(1.0) - baseColor, uMid * 0.3);
        
        col = baseColor * diff * shadow * ao;
        col += uColorGlow * spec * 0.5 * uSignal;
        
        // Rim light
        float rim = pow(clamp(1.0 + dot(n, rd), 0.0, 1.0), 3.0);
        col += vec3(0.5, 0.8, 1.0) * rim * uSignal;

    } else {
        // Background / Glow
        float glow = 1.0 / (length(uv) * 2.0);
        col = uColorMain * 0.1 * glow;
    }
    
    // Distance fog
    col = mix(col, vec3(0.0), 1.0 - exp(-0.2 * t));
    
    // Gamma
    col = pow(col, vec3(0.4545));
    
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const Mandelbulb: React.FC = () => {
  const { analyzer, isPlaying } = useAudio();
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const { size } = useThree();
  const dataArray = useMemo(() => new Uint8Array(1024), []);
  
  // Smoothing refs
  const audioRefs = useRef({ bass: 0, mid: 0, high: 0, signal: 0 });
  const cameraState = useRef({ angle: 0, radius: 2.5, height: 0 });

  const { power, detail, colorMain, colorGlow, autoRotate, zoom } = useControls('Visuals - Fractal', {
    power: { value: 8.0, min: 4.0, max: 16.0, step: 0.1 },
    detail: { value: 1.0, min: 0.1, max: 2.0 },
    zoom: { value: 1.0, min: 0.5, max: 3.0 },
    autoRotate: { value: true },
    colorMain: { value: '#000510', label: 'Deep Color' },
    colorGlow: { value: '#00ff88', label: 'Highlight' },
  });

  useFrame((state, delta) => {
    if (!materialRef.current) return;
    
    // Audio Analysis
    let bass = 0, mid = 0, high = 0;
    if (isPlaying && analyzer) {
      analyzer.getByteFrequencyData(dataArray);
      bass = dataArray.slice(0, 10).reduce((a,b)=>a+b,0) / (10 * 255);
      mid = dataArray.slice(100, 200).reduce((a,b)=>a+b,0) / (100 * 255);
      high = dataArray.slice(300, 500).reduce((a,b)=>a+b,0) / (200 * 255);
    }
    
    const targetSignal = isPlaying ? 1.0 : 0.0;
    
    // Smooth values
    audioRefs.current.bass = THREE.MathUtils.lerp(audioRefs.current.bass, bass, 0.1);
    audioRefs.current.mid = THREE.MathUtils.lerp(audioRefs.current.mid, mid, 0.1);
    audioRefs.current.high = THREE.MathUtils.lerp(audioRefs.current.high, high, 0.1);
    audioRefs.current.signal = THREE.MathUtils.lerp(audioRefs.current.signal, targetSignal, 0.05);

    // Camera Movement
    // Mids drive rotation speed slightly
    const rotSpeed = autoRotate ? 0.1 + (audioRefs.current.mid * 0.3) : 0;
    cameraState.current.angle += delta * rotSpeed;
    
    // Bass affects zoom pulse slightly
    const currentZoom = zoom - (audioRefs.current.bass * 0.1);
    const r = cameraState.current.radius / currentZoom;
    
    // Circular path with vertical drift
    const camX = Math.cos(cameraState.current.angle) * r;
    const camZ = Math.sin(cameraState.current.angle) * r;
    const camY = Math.sin(state.clock.elapsedTime * 0.2) * 1.0;

    // Update Uniforms
    const u = materialRef.current.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uResolution.value.set(size.width, size.height);
    
    u.uBass.value = audioRefs.current.bass;
    u.uMid.value = audioRefs.current.mid;
    u.uHigh.value = audioRefs.current.high;
    u.uSignal.value = audioRefs.current.signal;
    
    u.uPower.value = power;
    u.uDetail.value = detail;
    u.uColorMain.value.set(colorMain);
    u.uColorGlow.value.set(colorGlow);
    
    u.uCameraPos.value.set(camX, camY, camZ);
    u.uCameraTarget.value.set(0, 0, 0); // Always look at center
  });

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2() },
    uCameraPos: { value: new THREE.Vector3(0, 0, 3) },
    uCameraTarget: { value: new THREE.Vector3(0, 0, 0) },
    uBass: { value: 0 },
    uMid: { value: 0 },
    uHigh: { value: 0 },
    uSignal: { value: 0 },
    uPower: { value: 8.0 },
    uDetail: { value: 1.0 },
    uColorMain: { value: new THREE.Color('#000510') },
    uColorGlow: { value: new THREE.Color('#00ff88') }
  }), []);

  return (
    <mesh>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={materialRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
};
