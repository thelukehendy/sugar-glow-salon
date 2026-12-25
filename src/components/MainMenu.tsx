import React from 'react';
import { CHARACTERS } from '../data/characters';
import { soundEngine } from '../audio/soundEngine';

interface MainMenuProps {
  onPlay: () => void;
  onMultiplayer: () => void;
  onOpenShop: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  onPlay,
  onMultiplayer,
  onOpenShop,
}) => {
  return (
    <div className="menu-screen">
      <div className="logo-card">
        <div className="logo-crown">👑</div>
        <h1 className="logo-title">Sugar Glow Salon</h1>
        <div className="logo-subtitle">✨ Magical 3D Candyland Makeover Studio ✨</div>
      </div>

      <div className="menu-actions">
        <button
          className="candy-btn btn-lg"
          onMouseEnter={() => soundEngine.playHover()}
          onClick={() => {
            soundEngine.playPop(1.08);
            onPlay();
          }}
        >
          <span>✨</span>
          <span>Play Salon</span>
        </button>

        <button
          className="candy-btn btn-lavender btn-lg"
          onMouseEnter={() => soundEngine.playHover()}
          onClick={() => {
            soundEngine.playPop(1.0);
            onMultiplayer();
          }}
        >
          <span>🏁</span>
          <span>Salon Race</span>
        </button>

        <button
          className="candy-btn btn-gold btn-lg"
          onMouseEnter={() => soundEngine.playHover()}
          onClick={() => {
            soundEngine.playPop(0.95);
            onOpenShop();
          }}
        >
          <span>🍭</span>
          <span>Candy Shop</span>
        </button>
      </div>

      <div className="menu-preview-row" aria-label="Salon clients">
        {CHARACTERS.map((c) => (
          <div
            key={c.id}
            className="mini-avatar-bubble"
            title={`${c.name} (Age ${c.age})`}
            onMouseEnter={() => soundEngine.playHover()}
          >
            <img src={c.portraitUrl} alt={c.name} />
          </div>
        ))}
      </div>
    </div>
  );
};
