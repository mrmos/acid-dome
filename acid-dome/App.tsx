import React, { useState } from 'react';
import { AudioProvider } from './components/AudioEngine';
import { Visualizer } from './components/Visualizer';
import { Overlay } from './components/UI/Overlay';
import { VisualMode } from './types';

const App: React.FC = () => {
  const [visualMode, setVisualMode] = useState<VisualMode>(VisualMode.SPECTRAL_TUNNEL);

  return (
    <div className="relative w-screen h-screen overflow-hidden">
      {/* Global Scanlines Effect */}
      <div className="scanline"></div>
      
      <AudioProvider>
        <Visualizer mode={visualMode} />
        <Overlay currentMode={visualMode} setMode={setVisualMode} />
      </AudioProvider>
    </div>
  );
};

export default App;