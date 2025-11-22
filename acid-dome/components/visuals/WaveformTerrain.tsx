import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useAudio } from '../AudioEngine';
import * as THREE from 'three';
import { useControls } from 'leva';
import type { OrbitControls } from 'three-stdlib';

const vertexShader = `
  varying vec2 vUv;
  varying float vDisplacement;
  varying float vWave;

  uniform float uTime;
  uniform float uBass;
  uniform float uMid;
  uniform float uHigh;
  uniform sampler2D uWaveform;
  uniform float uNoiseScale;
  uniform float uDisplacementStrength;
  uniform float uSpeed;
  uniform float uWarp; // Controls Z-stretching of noise for speed effect

  // Simplex 3D Noise 
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
  float snoise(vec3 v) { 
    const vec2  C = vec2(1.0/6.0, 1.0/3.0) ;
    const vec4  D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i  = floor(v + dot(v, C.yyy) );
    vec3 x0 = v - i + dot(i, C.xxx) ;
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min( g.xyz, l.zxy );
    vec3 i2 = max( g.xyz, l.zxy );
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i); 
    vec4 p = permute( permute( permute( 
               i.z + vec4(0.0, i1.z, i2.z, 1.0 ))
             + i.y + vec4(0.0, i1.y, i2.y, 1.0 )) 
             + i.x + vec4(0.0, i1.x, i2.x, 1.0 ));
    float n_ = 0.142857142857; 
    vec3  ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z); 
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_ );
    vec4 x = x_ *ns.x + ns.yyyy;
    vec4 y = y_ *ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4( x.xy, y.xy );
    vec4 b1 = vec4( x.zw, y.zw );
    vec4 s0 = floor(b0)*2.0 + 1.0;
    vec4 s1 = floor(b1)*2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy ;
    vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww ;
    vec3 p0 = vec3(a0.xy,h.x);
    vec3 p1 = vec3(a0.zw,h.y);
    vec3 p2 = vec3(a1.xy,h.z);
    vec3 p3 = vec3(a1.zw,h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2, p2), dot(p3,p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
    m = m * m;
    return 42.0 * dot( m*m, vec4( dot(p0,x0), dot(p1,x1), 
                                  dot(p2,x2), dot(p3,x3) ) );
  }

  float fbm(vec3 x) {
    float v = 0.0;
    float a = 0.5;
    vec3 shift = vec3(100.0);
    for (int i = 0; i < 4; ++i) {
      v += a * snoise(x);
      x = x * 2.0 + shift;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vUv = uv;
    
    // Sample waveform texture
    // UV.x wraps around the cylinder. We sample the waveform data along this axis.
    float waveRaw = texture2D(uWaveform, vec2(uv.x, 0.5)).r; 
    
    // Waveform data is 0.0 to 1.0. Center it.
    float wave = (waveRaw - 0.5);
    vWave = wave;

    // Coordinate for Noise
    // Cylinder is unwrapped in UV, but we want continuous 3D noise
    float angle = uv.x * 6.283185;
    float radius = 1.0;
    
    // --- WARP SPEED LOGIC ---
    // Decoupled zCoord calculation:
    // uWarp scales the SPATIAL frequency (stretching the world).
    // uSpeed scales the TEMPORAL traversal (moving through the world).
    // Adding them separately ensures that even when the world is stretched (uWarp -> 0),
    // we still fly through it at high speed.
    
    float density = 8.0; // How "rocky" the tunnel is normally
    float zCoord = (uv.y * density * uWarp) + (uTime * uSpeed);
    
    vec3 noisePos = vec3(cos(angle) * radius, sin(angle) * radius, zCoord);
    
    // 1. Macro Structure (Bass)
    // Low frequency noise for large cave shapes
    float noiseBase = fbm(noisePos * uNoiseScale);
    
    // 2. Crystalline Detail (Mids/Highs)
    // Sharpen the noise to look like rock/crystal
    float crystal = abs(noiseBase);
    crystal = pow(crystal, 1.0 - uHigh * 0.5); // Sharper when highs increase
    
    // 3. Waveform Tunneling
    // Use the waveform to "push" or "pull" the walls
    float waveForce = abs(wave) * 4.0 * (1.0 + uBass);
    
    // Combined Displacement
    float disp = noiseBase * uDisplacementStrength * (1.0 + uBass * 0.5);
    disp += waveForce * uDisplacementStrength * 0.5;
    
    // Add some spikey details from Mids
    disp += snoise(noisePos * 10.0) * uMid * 0.2;

    vDisplacement = disp;

    // Displace vertex along normal
    // For a cylinder, normals point OUT.
    vec3 newPos = position + normal * disp;
    
    gl_Position = projectionMatrix * modelViewMatrix * vec4(newPos, 1.0);
  }
`;

const fragmentShader = `
  varying vec2 vUv;
  varying float vDisplacement;
  varying float vWave;
  
  uniform vec3 uColorMain;
  uniform vec3 uColorAccent;
  uniform float uBass;
  uniform float uHigh;
  uniform float uIdle; // 1.0 when idle, 0.0 when active
  uniform float uTime;
  
  void main() {
    // Crystal Shading based on displacement height
    float height = vDisplacement;
    
    // Idle Pulse
    float idlePulse = sin(uTime * 2.0) * 0.5 + 0.5;
    
    // Gradient map based on height
    float t = smoothstep(-0.5, 1.5, height);
    
    // Mix idle color shift (more mystical/cyan when idle)
    vec3 baseC = mix(uColorMain, uColorMain * 0.5 + uColorAccent * 0.2 * idlePulse, uIdle * 0.8);
    
    vec3 col = mix(baseC * 0.2, baseC, t);
    
    // Add accent color at peaks or high wave activity
    float activity = smoothstep(0.1, 0.4, abs(vWave)) + smoothstep(0.8, 1.2, height);
    col = mix(col, uColorAccent, clamp(activity, 0.0, 1.0));
    
    // Wireframe / Grid effect for tech feel
    float gridX = step(0.97, fract(vUv.x * 40.0));
    float gridY = step(0.97, fract(vUv.y * 40.0));
    float grid = max(gridX, gridY);
    
    // Grid glows with High freqs
    col += uColorAccent * grid * (0.2 + uHigh + uIdle * 0.2);
    
    // Fresnel-like rim glow (approximated)
    float glow = exp(height * 2.0) * 0.1;
    col += vec3(0.8, 0.9, 1.0) * glow * (1.0 + uBass);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const WaveformTerrain: React.FC = () => {
  const { analyzer, isPlaying } = useAudio();
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const { controls, camera } = useThree();
  
  // Data texture for waveform
  const dataArrayTime = useMemo(() => new Uint8Array(1024), []);
  const waveformTexture = useMemo(() => {
    const texture = new THREE.DataTexture(
      dataArrayTime,
      1024,
      1,
      THREE.RedFormat,
      THREE.UnsignedByteType,
      THREE.UVMapping,
      THREE.ClampToEdgeWrapping,
      THREE.ClampToEdgeWrapping,
      THREE.LinearFilter,
      THREE.LinearFilter
    );
    texture.needsUpdate = true;
    return texture;
  }, [dataArrayTime]);

  const { mode, noiseScale, displacementStr, speed, colorMain, colorAccent } = useControls('Visuals - Crystal', {
    mode: { options: ['Free', 'Hyperspace'], value: 'Free' },
    noiseScale: { value: 1.5, min: 0.5, max: 5.0 },
    displacementStr: { value: 3.5, min: 0, max: 10.0 },
    speed: { value: 0.2, min: 0, max: 1.0 },
    colorMain: { value: '#001133', label: 'Deep Color' },
    colorAccent: { value: '#00ffff', label: 'Glow Color' },
  });

  // Smoothed values for physics/visuals
  const audioRefs = useRef({ bass: 0, mid: 0, high: 0 });
  const stateRefs = useRef({ speed: 0, warp: 1, rotSpeed: 0, idle: 0 });
  const dataArrayFreq = useMemo(() => new Uint8Array(1024), []);

  // Manage Camera Locking
  useEffect(() => {
    const orbitControls = controls as unknown as OrbitControls;
    if (orbitControls) {
        if (mode === 'Hyperspace') {
            // Lock Controls
            orbitControls.enabled = false;
            orbitControls.target.set(0, 0, -100); 
        } else {
            // Free Mode
            orbitControls.enabled = true;
            orbitControls.autoRotate = true;
            orbitControls.target.set(0, 0, 0);
        }
    }
  }, [mode, controls]);

  useFrame((state, delta) => {
    if (!materialRef.current || !meshRef.current) return;

    if (isPlaying && analyzer) {
      // Update Waveform Texture
      analyzer.getByteTimeDomainData(dataArrayTime);
      waveformTexture.needsUpdate = true;

      // Update Frequency Data
      analyzer.getByteFrequencyData(dataArrayFreq);
      const bass = dataArrayFreq.slice(0, 10).reduce((a,b)=>a+b,0) / (10 * 255);
      const mid = dataArrayFreq.slice(100, 150).reduce((a,b)=>a+b,0) / (50 * 255);
      const high = dataArrayFreq.slice(400, 500).reduce((a,b)=>a+b,0) / (100 * 255);
      
      audioRefs.current.bass = THREE.MathUtils.lerp(audioRefs.current.bass, bass, 0.2);
      audioRefs.current.mid = THREE.MathUtils.lerp(audioRefs.current.mid, mid, 0.2);
      audioRefs.current.high = THREE.MathUtils.lerp(audioRefs.current.high, high, 0.2);
      
      // Active: idle factor -> 0
      stateRefs.current.idle = THREE.MathUtils.lerp(stateRefs.current.idle, 0.0, 0.05);

    } else {
       // Idle: Heartbeat
       const heartbeat = (Math.sin(state.clock.elapsedTime * 1.5) * 0.5 + 0.5) * 0.2;
       audioRefs.current.bass = THREE.MathUtils.lerp(audioRefs.current.bass, heartbeat, 0.1);
       audioRefs.current.mid = THREE.MathUtils.lerp(audioRefs.current.mid, 0, 0.1);
       audioRefs.current.high = THREE.MathUtils.lerp(audioRefs.current.high, 0, 0.1);
       
       // Idle: idle factor -> 1
       stateRefs.current.idle = THREE.MathUtils.lerp(stateRefs.current.idle, 1.0, 0.05);
    }

    // --- Mode Logic ---
    const isHyper = mode === 'Hyperspace';
    
    // Target Values
    // Speed: In Hyperspace we move incredibly fast (4.0) to create the stream effect
    // Normal mode is leisurely (speed or speed * 0.1 when idle)
    const targetSpeed = isHyper ? 4.0 : (isPlaying ? speed : speed * 0.1);
    
    // Warp: 0.02 stretches the noise 50x along Z-axis for "warp lines"
    // 1.0 is normal rock terrain
    const targetWarp = isHyper ? 0.02 : 1.0; 
    
    // Rotation: Spin fast in hyperspace
    const targetRotSpeed = isHyper ? 2.0 : 0.05;
    
    // Lerp State for smooth transitions
    stateRefs.current.speed = THREE.MathUtils.lerp(stateRefs.current.speed, targetSpeed, 0.02);
    stateRefs.current.warp = THREE.MathUtils.lerp(stateRefs.current.warp, targetWarp, 0.02);
    stateRefs.current.rotSpeed = THREE.MathUtils.lerp(stateRefs.current.rotSpeed, targetRotSpeed, 0.02);

    // Rotate Mesh
    meshRef.current.rotation.y += delta * stateRefs.current.rotSpeed;

    // Lock Camera in Hyperspace
    if (isHyper) {
        // Smoothly pull camera to center-ish inside the tunnel
        // Tunnel Z-length is 60 (from -30 to 30). Camera at 25 looks down towards -Z.
        state.camera.position.lerp(new THREE.Vector3(0, 0, 25), 0.1);
        state.camera.lookAt(0, 0, -100);
    }

    // Update Uniforms
    const u = materialRef.current.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uBass.value = audioRefs.current.bass;
    u.uMid.value = audioRefs.current.mid;
    u.uHigh.value = audioRefs.current.high;
    u.uIdle.value = stateRefs.current.idle;
    
    u.uNoiseScale.value = noiseScale;
    u.uDisplacementStrength.value = displacementStr;
    u.uSpeed.value = stateRefs.current.speed;
    u.uWarp.value = stateRefs.current.warp;
    
    u.uColorMain.value.set(colorMain);
    u.uColorAccent.value.set(colorAccent);
  });

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uBass: { value: 0 },
    uMid: { value: 0 },
    uHigh: { value: 0 },
    uIdle: { value: 0 },
    uWaveform: { value: waveformTexture },
    uNoiseScale: { value: 1.0 },
    uDisplacementStrength: { value: 2.0 },
    uSpeed: { value: 0.2 },
    uWarp: { value: 1.0 },
    uColorMain: { value: new THREE.Color('#001133') },
    uColorAccent: { value: new THREE.Color('#00ffff') }
  }), [waveformTexture]);

  return (
    <mesh ref={meshRef} rotation={[Math.PI / 2, 0, 0]}>
      {/* Cylinder: DoubleSide allows viewing from outside in Free mode */}
      {/* Increased radial segments for smoother displacement */}
      <cylinderGeometry args={[5, 5, 60, 128, 200, true]} />
      <shaderMaterial
        ref={materialRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        side={THREE.DoubleSide}
        transparent={true}
      />
    </mesh>
  );
};