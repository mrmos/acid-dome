
import React, { useRef, useMemo, useState, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import { useAudio } from '../AudioEngine';
import * as THREE from 'three';
import { useControls } from 'leva';
import type { OrbitControls } from 'three-stdlib';

// --- SHADERS ---

const radarVertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const radarFragmentShader = `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAudio; // Mids/Highs for blip intensity
  uniform vec3 uColor;

  #define PI 3.14159265359

  float circle(vec2 uv, float r, float w) {
    return smoothstep(w, 0.0, abs(length(uv) - r));
  }

  float line(vec2 uv, vec2 dir, float w) {
    return smoothstep(w, 0.0, abs(dot(uv, vec2(dir.y, -dir.x))));
  }

  float radarSweep(vec2 uv, float angle) {
    vec2 p = vec2(cos(angle), sin(angle));
    float d = dot(normalize(uv), p);
    return smoothstep(0.9, 1.0, d) * step(0.0, d); // Soft wedge
  }

  // Pseudo-random blips
  float blip(vec2 uv, float seed, float t) {
    float a = fract(sin(seed * 12.9898) * 43758.5453);
    float r = 0.2 + 0.6 * fract(sin(seed * 78.233) * 43758.5453);
    float angle = a * 2.0 * PI;
    vec2 pos = vec2(cos(angle), sin(angle)) * r;
    
    float life = fract(t * (0.5 + 0.5 * a) + seed);
    float size = 0.02 * sin(life * PI);
    return smoothstep(size, 0.0, length(uv - pos)) * smoothstep(0.8, 1.0, life) * 2.0;
  }

  void main() {
    vec2 uv = vUv * 2.0 - 1.0;
    float dist = length(uv);
    
    // Rings
    float rings = 0.0;
    rings += circle(uv, 0.25, 0.005);
    rings += circle(uv, 0.5, 0.005);
    rings += circle(uv, 0.75, 0.005);
    rings += circle(uv, 0.98, 0.01); // Outer rim
    
    // Crosshairs
    float cross = 0.0;
    cross += line(uv, vec2(1.0, 0.0), 0.002);
    cross += line(uv, vec2(0.0, 1.0), 0.002);
    
    // Sweep
    float angle = -uTime * 2.0;
    float sweep = radarSweep(uv, angle);
    
    // Trail
    float currentAngle = atan(uv.y, uv.x);
    float diff = mod(angle - currentAngle, 2.0 * PI);
    float trail = smoothstep(0.0, 1.0, 1.0 - diff / (2.0 * PI)) * 0.3;
    if (dist > 0.98) trail = 0.0;
    
    // Blips (triggered by audio)
    float blips = 0.0;
    for(float i=0.0; i<5.0; i++) {
        blips += blip(uv, i + floor(uTime), uTime) * uAudio;
    }
    
    vec3 col = uColor * (rings + cross + blips);
    col += uColor * (sweep + trail) * 0.5 * step(dist, 0.98);
    
    // Scanline texture inside radar
    col *= 0.8 + 0.2 * sin(uv.y * 100.0);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const interferenceVertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const interferenceFragmentShader = `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uBass;
  uniform float uHigh;
  uniform vec2 uResolution;
  uniform float uIntensity;

  float random(vec2 st) {
    return fract(sin(dot(st.xy, vec2(12.9898,78.233))) * 43758.5453123);
  }

  float noise(vec2 st) {
    vec2 i = floor(st);
    vec2 f = fract(st);
    float a = random(i);
    float b = random(i + vec2(1.0, 0.0));
    float c = random(i + vec2(0.0, 1.0));
    float d = random(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(a, b, u.x) + (c - a)* u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
  }

  void main() {
    vec2 uv = vUv;
    
    // Scanlines
    float scanline = sin(uv.y * uResolution.y * 0.5 + uTime * 10.0);
    float scanlineAlpha = 0.1 + 0.1 * scanline;
    
    // Noise Overlay
    float n = random(uv * uTime);
    float noiseVis = n * 0.15 * uHigh; // Highs trigger more snow
    
    // Glitch Strip
    float glitchBlock = step(0.98, random(vec2(floor(uv.y * 10.0), floor(uTime * 15.0))));
    float glitchShift = glitchBlock * (random(vec2(uTime)) - 0.5) * 0.1 * uBass; // Bass shifts big blocks
    
    // Chromatic Aberration at edges
    // We aren't post-processing the scene here, just adding a color fringe overlay
    float dist = length(uv - 0.5);
    vec3 fringe = vec3(0.0);
    fringe.r = smoothstep(0.4, 0.8, dist) * 0.1 * sin(uTime);
    fringe.b = smoothstep(0.4, 0.8, dist) * 0.1 * cos(uTime);
    
    // Vignette
    float vignette = smoothstep(0.8, 0.2, dist);
    
    vec3 col = vec3(0.0, 0.0, 0.0); // Transparent mostly
    
    // Add green tint to scanlines
    col += vec3(0.0, 1.0, 0.2) * scanlineAlpha * uIntensity;
    
    // Add noise
    col += vec3(noiseVis);
    
    // Composite
    float alpha = scanlineAlpha + noiseVis + (glitchBlock * 0.2);
    
    gl_FragColor = vec4(col + fringe, alpha * uIntensity);
  }
`;

// --- COMPONENTS ---

const Radar: React.FC<{ position: [number, number, number], color: string }> = ({ position, color }) => {
  const { analyzer, isPlaying } = useAudio();
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const dataArray = useMemo(() => new Uint8Array(1024), []);
  
  useFrame((state) => {
    if(!materialRef.current) return;
    
    let audioVal = 0;
    if(isPlaying && analyzer) {
        analyzer.getByteFrequencyData(dataArray);
        // Average mids/highs for blips
        let sum = 0;
        for(let i=100; i<300; i++) sum += dataArray[i];
        audioVal = (sum / 200) / 255;
    }
    
    materialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    materialRef.current.uniforms.uAudio.value = THREE.MathUtils.lerp(materialRef.current.uniforms.uAudio.value, audioVal, 0.1);
    materialRef.current.uniforms.uColor.value.set(color);
  });

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uAudio: { value: 0 },
    uColor: { value: new THREE.Color(color) }
  }), [color]);

  return (
    <mesh position={position} rotation={[0, 0, 0]}>
      <planeGeometry args={[4, 4]} />
      <shaderMaterial 
        ref={materialRef}
        vertexShader={radarVertexShader} 
        fragmentShader={radarFragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
};

const LogStream: React.FC<{ position: [number, number, number], align: 'left' | 'right' }> = ({ position, align }) => {
  const { analyzer, isPlaying } = useAudio();
  const [logs, setLogs] = useState<string[]>([]);
  const lastUpdateTime = useRef(0);
  const dataArray = useMemo(() => new Uint8Array(1024), []);
  
  const generateHex = () => {
    const chars = "0123456789ABCDEF";
    let str = "0x";
    for(let i=0; i<8; i++) str += chars[Math.floor(Math.random() * 16)];
    return str;
  };
  
  const messages = [
    "DECODING...",
    "PACKET_LOSS_DETECTED",
    "SIGNAL_STRENGTH: 98%",
    "ENCRYPTION: AES-256",
    "UPLINK_ESTABLISHED",
    "BUFFER_OVERFLOW",
    "SCANNING_FREQUENCIES",
    "HANDSHAKE_INIT",
    "PING: 12ms",
    "ROOT_ACCESS_GRANTED"
  ];

  useFrame((state) => {
    if (!isPlaying || !analyzer) return;
    
    analyzer.getByteFrequencyData(dataArray);
    const midEnergy = dataArray[200]; // Transient detection
    
    // Update on beats or randomly
    if (state.clock.elapsedTime - lastUpdateTime.current > (0.1 + Math.random() * 0.5)) {
        if (midEnergy > 100) {
            const newLog = `${generateHex()} >> ${messages[Math.floor(Math.random() * messages.length)]}`;
            setLogs(prev => [newLog, ...prev].slice(0, 12));
            lastUpdateTime.current = state.clock.elapsedTime;
        }
    }
  });

  return (
    <group position={position}>
      <Text
        color={align === 'left' ? "#00ff00" : "#00ffff"}
        anchorX={align}
        anchorY="middle"
        fontSize={0.15}
        maxWidth={4}
        lineHeight={1.5}
        letterSpacing={0.05}
        // Removed custom font URL to prevent loading issues
      >
        {logs.join('\n')}
      </Text>
    </group>
  );
};

const SpectrumArc: React.FC = () => {
    const { analyzer, isPlaying } = useAudio();
    const meshRef = useRef<THREE.InstancedMesh>(null);
    const dummy = useMemo(() => new THREE.Object3D(), []);
    const count = 60;
    const dataArray = useMemo(() => new Uint8Array(1024), []);
    
    useFrame(() => {
        if(!meshRef.current) return;
        
        if(isPlaying && analyzer) {
            analyzer.getByteFrequencyData(dataArray);
        }
        
        const radius = 3.5;
        const startAngle = Math.PI * 0.8; // Bottom Left
        const endAngle = Math.PI * 2.2;   // Bottom Right via Top
        const totalAngle = endAngle - startAngle;
        
        for(let i=0; i<count; i++) {
            const percent = i / count;
            const angle = startAngle + percent * totalAngle;
            
            const freqIndex = Math.floor(percent * 100); // Low to Mid freqs
            const value = isPlaying ? dataArray[freqIndex] / 255.0 : 0.05;
            
            const x = Math.cos(angle) * radius;
            const y = Math.sin(angle) * radius;
            
            dummy.position.set(x, y, 0);
            dummy.rotation.z = angle;
            
            // Scale bar based on audio
            const h = 0.2 + value * 2.0;
            dummy.scale.set(1, h, 1);
            
            dummy.updateMatrix();
            meshRef.current.setMatrixAt(i, dummy.matrix);
            
            const hue = 0.3 + percent * 0.2; // Green to Cyan
            meshRef.current.setColorAt(i, new THREE.Color().setHSL(hue, 1.0, 0.5 + value * 0.5));
        }
        meshRef.current.instanceMatrix.needsUpdate = true;
        if(meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
    });

    return (
        <instancedMesh ref={meshRef} args={[null, null, count]}>
            <boxGeometry args={[0.08, 1, 0.05]} />
            <meshBasicMaterial toneMapped={false} />
        </instancedMesh>
    )
}

const GridFloor: React.FC = () => {
  const { analyzer, isPlaying } = useAudio();
  const ref = useRef<THREE.LineSegments>(null);
  const dataArray = useMemo(() => new Uint8Array(1024), []);
  
  useFrame((state) => {
    if(!ref.current) return;
    let bass = 0;
    if(isPlaying && analyzer) {
        analyzer.getByteFrequencyData(dataArray);
        bass = dataArray[10] / 255;
    }
    
    // Warp grid
    ref.current.position.z = (state.clock.elapsedTime * 2) % 2;
    ref.current.position.y = -3 - bass * 0.5; // Bounce floor
    
    (ref.current.material as THREE.LineBasicMaterial).opacity = 0.2 + bass * 0.3;
  });

  return (
    <gridHelper ref={ref} args={[40, 40, 0x004400, 0x002200]} rotation={[0, 0, 0]} />
  );
}

export const CyberHud: React.FC = () => {
  const { analyzer, isPlaying } = useAudio();
  const groupRef = useRef<THREE.Group>(null);
  const overlayMatRef = useRef<THREE.ShaderMaterial>(null);
  const { size, camera, controls } = useThree();
  const resetAttempts = useRef(0);
  
  const { shakeIntensity, colorPrimary, colorSecondary } = useControls('Visuals - HUD', {
    shakeIntensity: { value: 0.5, min: 0, max: 2.0 },
    colorPrimary: { value: '#00ff00' },
    colorSecondary: { value: '#00ffff' }
  });

  // --- CAMERA RESET LOGIC ---
  useEffect(() => {
    // Reset camera position for standard HUD view immediately on mount
    camera.position.set(0, 0, 15);
    camera.lookAt(0, 0, 0);
    camera.rotation.set(0, 0, 0);

    if (controls) {
        const orbit = controls as OrbitControls;
        orbit.target.set(0, 0, 0);
        orbit.update();
    }
  }, [camera, controls]);

  const dataArray = useMemo(() => new Uint8Array(1024), []);
  
  // Refs for smooth values
  const bassRef = useRef(0);
  const highRef = useRef(0);

  useFrame((state) => {
    // Enforce camera position for the first few frames to fight any race conditions with OrbitControls
    if (resetAttempts.current < 5) {
        state.camera.position.set(0, 0, 15);
        state.camera.lookAt(0, 0, 0);
        if (controls) {
            (controls as OrbitControls).target.set(0,0,0);
        }
        resetAttempts.current++;
    }

    let bass = 0;
    let high = 0;
    
    if (isPlaying && analyzer) {
        analyzer.getByteFrequencyData(dataArray);
        bass = dataArray[5] / 255.0;
        high = dataArray[400] / 255.0;
    }
    
    // Smooth values
    bassRef.current = THREE.MathUtils.lerp(bassRef.current, bass, 0.2);
    highRef.current = THREE.MathUtils.lerp(highRef.current, high, 0.1);
    
    // Shake Group based on Bass
    if (groupRef.current) {
        const shake = bassRef.current * shakeIntensity * 0.2;
        groupRef.current.position.x = (Math.random() - 0.5) * shake;
        groupRef.current.position.y = (Math.random() - 0.5) * shake;
        groupRef.current.rotation.z = (Math.random() - 0.5) * shake * 0.1;
    }

    // Update Overlay Uniforms
    if (overlayMatRef.current) {
        overlayMatRef.current.uniforms.uTime.value = state.clock.elapsedTime;
        overlayMatRef.current.uniforms.uBass.value = bassRef.current;
        overlayMatRef.current.uniforms.uHigh.value = highRef.current;
        overlayMatRef.current.uniforms.uResolution.value.set(size.width, size.height);
        overlayMatRef.current.uniforms.uIntensity.value = 0.8 + highRef.current * 0.5;
    }
  });

  const overlayUniforms = useMemo(() => ({
    uTime: { value: 0 },
    uBass: { value: 0 },
    uHigh: { value: 0 },
    uResolution: { value: new THREE.Vector2() },
    uIntensity: { value: 1.0 }
  }), []);

  return (
    <>
      {/* Main Scene Content */}
      <group ref={groupRef}>
        <Radar position={[0, 0, -2]} color={colorPrimary} />
        <SpectrumArc />
        
        <group position={[-4.5, 1, 0]}>
            <Text 
                color={colorPrimary} 
                fontSize={0.2} 
                anchorX="left"
            >
                SYS.MONITOR
            </Text>
            <LogStream position={[0, -0.5, 0]} align="left" />
        </group>

        <group position={[4.5, 1, 0]}>
            <Text 
                color={colorSecondary} 
                fontSize={0.2} 
                anchorX="right"
            >
                NET.TRAFFIC
            </Text>
            <LogStream position={[0, -0.5, 0]} align="right" />
        </group>

        <GridFloor />
        
        {/* Decorative Wireframe Globe in background */}
        <mesh position={[0, 0, -10]} rotation={[0.5, 0, 0]}>
             <sphereGeometry args={[8, 24, 24]} />
             <meshBasicMaterial color="#001100" wireframe transparent opacity={0.2} />
        </mesh>
      </group>

      {/* Full Screen Interference Overlay */}
      <mesh position={[0, 0, 10]} renderOrder={999}>
        <planeGeometry args={[100, 100]} />
        <shaderMaterial
            ref={overlayMatRef}
            vertexShader={interferenceVertexShader}
            fragmentShader={interferenceFragmentShader}
            uniforms={overlayUniforms}
            transparent={true}
            depthTest={false}
            depthWrite={false}
        />
      </mesh>
    </>
  );
};
