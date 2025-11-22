import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useControls, folder } from 'leva';
import { AudioData } from '../types';

export const AudioContext = createContext<AudioData | null>(null);

export const useAudio = () => {
  const context = useContext(AudioContext);
  if (!context) {
    throw new Error('useAudio must be used within an AudioProvider');
  }
  return context;
};

interface AudioProviderProps {
  children: React.ReactNode;
}

export const AudioProvider: React.FC<AudioProviderProps> = ({ children }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyzerRef = useRef<AnalyserNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const filterNodeRef = useRef<BiquadFilterNode | null>(null);
  const nextNoteTimeRef = useRef<number>(0);
  const timerIDRef = useRef<number | undefined>(undefined);
  const dataArrayRef = useRef<Uint8Array>(new Uint8Array(1024));

  // Leva Controls
  const { masterVol, masterFilterFreq, tempo, overdrive, bassFreq, filterRes } = useControls('Audio Engine', {
    Mix: folder({
      masterVol: { value: 0.6, min: 0, max: 1, step: 0.01, label: 'Master Vol' },
      masterFilterFreq: { value: 22000, min: 20, max: 22000, step: 10, label: 'LPF Cutoff' },
      tempo: { value: 140, min: 80, max: 180, step: 1, label: 'BPM' },
    }),
    Synth: folder({
      overdrive: { value: 0.5, min: 0, max: 1, label: 'Distortion' },
      bassFreq: { value: 55, min: 30, max: 100, label: 'Bass Note' },
      filterRes: { value: 1000, min: 200, max: 5000, label: 'HiHat Filter' }
    })
  });

  // Ref to hold current params for the scheduler (avoids closure staleness)
  const paramsRef = useRef({ tempo, overdrive, bassFreq, filterRes });
  
  useEffect(() => {
    paramsRef.current = { tempo, overdrive, bassFreq, filterRes };
    setVolume(masterVol);
  }, [masterVol, tempo, overdrive, bassFreq, filterRes]);

  // Update Master Filter Frequency
  useEffect(() => {
    if (filterNodeRef.current && audioCtxRef.current) {
      // Use exponential ramp for smoother frequency transitions
      filterNodeRef.current.frequency.setTargetAtTime(Math.max(20, masterFilterFreq), audioCtxRef.current.currentTime, 0.1);
    }
  }, [masterFilterFreq]);

  const LOOKAHEAD = 25.0; // ms
  const SCHEDULE_AHEAD_TIME = 0.1; // s

  const initAudio = async () => {
    if (audioCtxRef.current) return;

    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx();
    audioCtxRef.current = ctx;

    const analyzer = ctx.createAnalyser();
    analyzer.fftSize = 2048;
    analyzer.smoothingTimeConstant = 0.85;
    analyzerRef.current = analyzer;

    const masterGain = ctx.createGain();
    masterGain.gain.value = volume;

    // Master Low Pass Filter
    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.value = masterFilterFreq;
    masterFilter.Q.value = 1; // Slight resonance
    filterNodeRef.current = masterFilter;

    // Graph: Sources -> MasterGain -> MasterFilter -> Analyzer -> Speaker
    masterGain.connect(masterFilter);
    masterFilter.connect(analyzer);
    analyzer.connect(ctx.destination);
    
    gainNodeRef.current = masterGain;

    dataArrayRef.current = new Uint8Array(analyzer.frequencyBinCount);
    
    // Initialize sequencer
    nextNoteTimeRef.current = ctx.currentTime;
    setIsPlaying(true);
    scheduler();
  };

  const playKick = (time: number) => {
    if (!audioCtxRef.current || !gainNodeRef.current) return;
    const { overdrive } = paramsRef.current;
    
    const osc = audioCtxRef.current.createOscillator();
    const gain = audioCtxRef.current.createGain();
    
    // Overdrive affects the punch/drop speed
    osc.frequency.setValueAtTime(150 + (overdrive * 50), time);
    osc.frequency.exponentialRampToValueAtTime(0.01, time + 0.5);
    
    const gainAmt = 1 + (overdrive * 0.5);
    gain.gain.setValueAtTime(gainAmt, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + 0.5);
    
    // Optional distortion node
    if (overdrive > 0.5) {
        const shaper = audioCtxRef.current.createWaveShaper();
        shaper.curve = makeDistortionCurve(overdrive * 100);
        osc.connect(shaper);
        shaper.connect(gain);
    } else {
        osc.connect(gain);
    }

    gain.connect(gainNodeRef.current);
    
    osc.start(time);
    osc.stop(time + 0.5);
  };

  const makeDistortionCurve = (amount: number) => {
    const k = typeof amount === 'number' ? amount : 50;
    const n_samples = 44100;
    const curve = new Float32Array(n_samples);
    const deg = Math.PI / 180;
    for (let i = 0; i < n_samples; ++i) {
      const x = (i * 2) / n_samples - 1;
      curve[i] = (3 + k) * x * 20 * deg / (Math.PI + k * Math.abs(x));
    }
    return curve;
  };

  const playHiHat = (time: number) => {
    if (!audioCtxRef.current || !gainNodeRef.current) return;
    const { filterRes } = paramsRef.current;
    
    const bufferSize = audioCtxRef.current.sampleRate * 0.1;
    const buffer = audioCtxRef.current.createBuffer(1, bufferSize, audioCtxRef.current.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
    }

    const noise = audioCtxRef.current.createBufferSource();
    noise.buffer = buffer;
    
    const bandpass = audioCtxRef.current.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = filterRes;
    bandpass.Q.value = 1 + (Math.random() * 2);

    const gain = audioCtxRef.current.createGain();
    gain.gain.setValueAtTime(0.3, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + 0.05);
    
    noise.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(gainNodeRef.current);
    
    noise.start(time);
  };

  const playBassDrone = (time: number) => {
    if (!audioCtxRef.current || !gainNodeRef.current) return;
    const { bassFreq, overdrive } = paramsRef.current;

    const osc = audioCtxRef.current.createOscillator();
    const gain = audioCtxRef.current.createGain();
    
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(bassFreq, time); 
    
    const filter = audioCtxRef.current.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700 + (overdrive * 500);
    filter.Q.value = overdrive * 10;

    gain.gain.setValueAtTime(0.15, time);
    gain.gain.linearRampToValueAtTime(0, time + 0.4);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(gainNodeRef.current);
    
    osc.start(time);
    osc.stop(time + 0.4);
  }

  // 16 step pattern
  let current16thNote = 0;
  const scheduleNote = (beatNumber: number, time: number) => {
    if (beatNumber % 4 === 0) {
      playKick(time);
    }
    if (beatNumber % 4 === 2) {
      playHiHat(time);
    }
    if (beatNumber % 8 === 6 || beatNumber % 16 === 14) {
        playBassDrone(time);
    }
  };

  const nextNote = () => {
    const { tempo } = paramsRef.current;
    const secondsPerBeat = 60.0 / tempo;
    nextNoteTimeRef.current += 0.25 * secondsPerBeat;
    current16thNote++;
    if (current16thNote === 16) {
      current16thNote = 0;
    }
  };

  const scheduler = () => {
    if (!audioCtxRef.current) return;
    
    while (nextNoteTimeRef.current < audioCtxRef.current.currentTime + SCHEDULE_AHEAD_TIME) {
      scheduleNote(current16thNote, nextNoteTimeRef.current);
      nextNote();
    }
    timerIDRef.current = window.setTimeout(scheduler, LOOKAHEAD);
  };

  const togglePlay = () => {
    if (!audioCtxRef.current) {
      initAudio();
      return;
    }
    
    if (isPlaying) {
      if (audioCtxRef.current.state === 'running') {
        audioCtxRef.current.suspend();
        window.clearTimeout(timerIDRef.current);
      }
    } else {
        if (audioCtxRef.current.state === 'suspended') {
            audioCtxRef.current.resume();
            nextNoteTimeRef.current = audioCtxRef.current.currentTime;
            scheduler();
        }
    }
    setIsPlaying(!isPlaying);
  };

  useEffect(() => {
    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(volume, audioCtxRef.current.currentTime, 0.1);
    }
  }, [volume]);

  return (
    <AudioContext.Provider
      value={{
        analyzer: analyzerRef.current,
        dataArray: dataArrayRef.current,
        frequencyBinCount: 1024,
        isPlaying,
        togglePlay,
        volume,
        setVolume,
        initAudio
      }}
    >
      {children}
    </AudioContext.Provider>
  );
};