// Player-only entry: renders the avatar without any editor code.
// Usage: /player.html?preset=human-studio
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AVATAR_PRESETS } from './core/presets';
import { PlayerStage } from './player/components/PlayerStage';
import './index.css';

const id = new URLSearchParams(location.search).get('preset');
const preset = AVATAR_PRESETS.find((p) => p.id === id) ?? AVATAR_PRESETS[1] ?? AVATAR_PRESETS[0];

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary title="播放器渲染遇到问题">
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <PlayerStage preset={preset} />
    </div>
  </ErrorBoundary>,
);
