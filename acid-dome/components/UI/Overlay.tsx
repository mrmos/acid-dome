import React, { useState, useEffect } from 'react';
import { useAudio } from '../AudioEngine';
import { VisualMode } from '../../types';
import { Play, Pause, Activity, Box, Zap, Radio, Globe, Disc, FileDigit, Mountain, Monitor, Hexagon } from 'lucide-react';

interface OverlayProps {
  currentMode: VisualMode;
  setMode: (mode: VisualMode) => void;
}

export const Overlay: React.FC<OverlayProps> = ({ currentMode, setMode }) => {
  const { isPlaying, togglePlay, initAudio, volume } = useAudio();
  const [isInitialized, setIsInitialized] = useState(false);
  const [time, setTime] = useState(new Date());

  const handleInit = async () => {
    await initAudio();
    setIsInitialized(true);
  };

  useEffect(() => {
    const interval = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  if (!isInitialized) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-black z-50">
        <div className="text-center space-y-6 max-w-md p-8 border border-green-900 bg-black/90 relative overflow-hidden group cursor-pointer" onClick={handleInit}>
          <div className="absolute inset-0 bg-green-500/5 animate-pulse pointer-events-none"></div>
          <h1 className="text-6xl font-black text-white tracking-tighter mb-2">RDDIO</h1>
          <div className="text-green-500 font-mono text-sm tracking-widest border-t border-b border-green-900 py-2">
            ESTABLISH UPLINK
          </div>
          <p className="text-gray-400 font-mono text-xs leading-relaxed">
            WARNING: HIGH BANDWIDTH SIGNAL DETECTED.<br/>
            AUDIO-REACTIVE NEURAL INTERFACE REQUIRED.<br/>
            CLICK TO CONNECT.
          </p>
          <button 
            className="w-full py-4 bg-green-600 hover:bg-green-500 text-black font-bold font-mono tracking-widest transition-all"
          >
            [ INITIALIZE SYSTEM ]
          </button>
        </div>
      </div>
    );
  }

  const volPercent = Math.round(volume * 100);

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-4 md:p-8 z-10 select-none">
      
      {/* Header */}
      <header className="flex justify-between items-start">
        <div className="pointer-events-auto">
          <h1 className="text-4xl md:text-6xl font-black text-white tracking-tighter leading-none">RDDIO</h1>
          <div className="flex items-center gap-2 text-green-500 font-mono text-xs mt-2">
            <span className="animate-pulse">●</span>
            <span>LIVE TRANSMISSION</span>
            <span className="text-gray-600">|</span>
            <span>140 BPM</span>
          </div>
        </div>
        <div className="text-right hidden md:block font-mono text-xs text-gray-500 space-y-1">
           <div>LAT: 52.5200 N</div>
           <div>LON: 13.4050 E</div>
           <div>{time.toLocaleTimeString()}</div>
           <div className="text-green-500">SECURE CONNECTION</div>
        </div>
      </header>

      {/* Center HUD Crosshair - Only show if not in HUD mode to avoid conflict */}
      {currentMode !== VisualMode.CYBER_HUD && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 border border-white/5 rounded-full flex items-center justify-center pointer-events-none">
          <div className="w-full h-[1px] bg-white/5 absolute"></div>
          <div className="h-full w-[1px] bg-white/5 absolute"></div>
        </div>
      )}

      {/* Footer Controls */}
      <footer className="flex flex-col md:flex-row gap-6 items-end md:items-center justify-between pointer-events-auto">
        
        {/* Playback */}
        <div className="flex items-center gap-4 bg-black/50 backdrop-blur-sm border border-white/10 p-2 pl-4 rounded-sm">
          <button 
            onClick={togglePlay}
            className="text-white hover:text-green-400 transition-colors flex items-center gap-2"
          >
            {isPlaying ? <Pause size={24} /> : <Play size={24} />}
            <span className="font-mono text-sm hidden md:inline">{isPlaying ? 'PAUSE STREAM' : 'RESUME STREAM'}</span>
          </button>
          <div className="h-8 w-[1px] bg-white/10 mx-2"></div>
          <div className="flex flex-col gap-1 w-24">
             <div className="flex justify-between text-[10px] text-gray-400 font-mono">
               <span>VOL</span>
               <span>{volPercent}%</span>
             </div>
             <div className="h-1 bg-gray-800 w-full rounded-full overflow-hidden">
               <div className="h-full bg-green-500 transition-all duration-300" style={{ width: `${volPercent}%` }}></div>
             </div>
          </div>
        </div>

        {/* Visual Mode Switcher */}
        <div className="flex gap-2 md:gap-4 bg-black/50 backdrop-blur-sm border border-white/10 p-2 rounded-sm overflow-x-auto max-w-[80vw] md:max-w-none">
          <ModeButton 
            isActive={currentMode === VisualMode.SPECTRAL_TUNNEL} 
            onClick={() => setMode(VisualMode.SPECTRAL_TUNNEL)}
            icon={<Disc size={16} />}
            label="TUNNEL"
          />
          <ModeButton 
            isActive={currentMode === VisualMode.SDF_POLYHEDRA} 
            onClick={() => setMode(VisualMode.SDF_POLYHEDRA)}
            icon={<Box size={16} />}
            label="SDF-GEO"
          />
          <ModeButton 
            isActive={currentMode === VisualMode.PARTICLE_SWARM} 
            onClick={() => setMode(VisualMode.PARTICLE_SWARM)}
            icon={<Zap size={16} />}
            label="SWARM"
          />
          <ModeButton 
            isActive={currentMode === VisualMode.PIXEL_SORT} 
            onClick={() => setMode(VisualMode.PIXEL_SORT)}
            icon={<FileDigit size={16} />}
            label="DATAMOSH"
          />
          <ModeButton 
            isActive={currentMode === VisualMode.WAVEFORM_TERRAIN} 
            onClick={() => setMode(VisualMode.WAVEFORM_TERRAIN)}
            icon={<Mountain size={16} />}
            label="CRYSTAL"
          />
          <ModeButton 
            isActive={currentMode === VisualMode.CYBER_HUD} 
            onClick={() => setMode(VisualMode.CYBER_HUD)}
            icon={<Monitor size={16} />}
            label="HUD"
          />
          <ModeButton 
            isActive={currentMode === VisualMode.MANDELBULB} 
            onClick={() => setMode(VisualMode.MANDELBULB)}
            icon={<Hexagon size={16} />}
            label="FRACTAL"
          />
        </div>

        {/* Track Info */}
        <div className="text-right font-mono text-xs max-w-[200px] hidden md:block">
          <div className="text-gray-500 mb-1">CURRENT TRACK</div>
          <div className="text-white font-bold truncate">SYSTEM_OVERRIDE_V2.flac</div>
          <div className="text-green-500 truncate">UNKNOWN ARTIST</div>
        </div>

      </footer>
    </div>
  );
};

const ModeButton: React.FC<{isActive: boolean, onClick: () => void, icon: React.ReactNode, label: string}> = ({ isActive, onClick, icon, label }) => (
  <button
    onClick={onClick}
    className={`
      flex items-center gap-2 px-4 py-2 font-mono text-xs border transition-all whitespace-nowrap
      ${isActive 
        ? 'bg-green-500/20 border-green-500 text-green-400' 
        : 'bg-transparent border-transparent text-gray-400 hover:bg-white/5 hover:text-white'
      }
    `}
  >
    {icon}
    <span className="hidden lg:inline">{label}</span>
  </button>
)