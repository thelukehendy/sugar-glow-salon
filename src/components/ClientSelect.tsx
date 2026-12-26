import React from 'react';
import { CHARACTERS } from '../data/characters';
import { Character, PlayerSave } from '../types';
import { soundEngine } from '../audio/soundEngine';

interface ClientSelectProps {
  save: PlayerSave;
  onSelect: (character: Character) => void;
  onBack: () => void;
}

export const ClientSelect: React.FC<ClientSelectProps> = ({
  save,
  onSelect,
  onBack,
}) => {
  return (
    <div className="screen-panel">
      <div className="panel-header">
        <button
          className="candy-btn btn-soft btn-sm"
          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
          onMouseEnter={() => soundEngine.playHover()}
          onClick={() => {
            soundEngine.playPop(0.9);
            onBack();
          }}
        >
          ← Back
        </button>
        <h2 className="panel-title">Choose Your Client 💕</h2>
        <div className="panel-header-spacer" />
      </div>

      <div className="client-grid">
        {CHARACTERS.map((char) => {
          const best = save.bestScores[char.id];
          return (
            <button
              key={char.id}
              type="button"
              className="client-card"
              style={{ ['--card-accent' as string]: char.accentColor }}
              onMouseEnter={() => soundEngine.playHover()}
              onClick={() => {
                soundEngine.playPop(1.1);
                onSelect(char);
              }}
            >
              <div className="client-card-photo">
                <img src={char.portraitUrl} alt={`${char.name}, age ${char.age}`} />
                <span className="age-badge">Age {char.age}</span>
                {best && (
                  <span className="best-stars-badge">
                    {'⭐'.repeat(Math.min(5, best.stars))}
                  </span>
                )}
              </div>
              <h3>{char.name}</h3>
              <p>{char.tagline}</p>
              <span className="client-style-chip">
                Loves: {char.favoriteStyle}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
