import React from 'react';
import { CHARACTERS } from '../data/characters';
import { Character, CharacterDraft, PlayerSave } from '../types';
import { soundEngine } from '../audio/soundEngine';

interface ClientSelectProps {
  save: PlayerSave;
  draftsByChar: Record<string, CharacterDraft>;
  savedCount: number;
  onResume: (character: Character, draft: CharacterDraft) => void;
  onStartFresh: (character: Character) => void;
  onOpenLookbook: () => void;
  onBack: () => void;
}

export const ClientSelect: React.FC<ClientSelectProps> = ({
  save,
  draftsByChar,
  savedCount,
  onResume,
  onStartFresh,
  onOpenLookbook,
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
        <h2 className="panel-title">
          <span className="step-label-full">Choose Your Client 💕</span>
          <span className="step-label-short">Clients 💕</span>
        </h2>
        <button
          className="candy-btn btn-mint btn-sm"
          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
          onMouseEnter={() => soundEngine.playHover()}
          onClick={() => {
            soundEngine.playPop(1.04);
            onOpenLookbook();
          }}
        >
          <span className="pill-text-full">🖼️ Lookbook{savedCount > 0 ? ` (${savedCount})` : ''}</span>
          <span className="pill-text-short">🖼️{savedCount > 0 ? ` ${savedCount}` : ''}</span>
        </button>
      </div>

      <div className="client-grid">
        {CHARACTERS.map((char) => {
          const best = save.bestScores[char.id];
          const draft = draftsByChar[char.id];
          return (
            <div
              key={char.id}
              role={draft ? undefined : 'button'}
              tabIndex={draft ? undefined : 0}
              className="client-card"
              style={{ ['--card-accent' as string]: char.accentColor }}
              onMouseEnter={() => soundEngine.playHover()}
              onClick={() => {
                if (draft) return;
                soundEngine.playPop(1.1);
                onStartFresh(char);
              }}
              onKeyDown={(e) => {
                if (!draft && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  soundEngine.playPop(1.1);
                  onStartFresh(char);
                }
              }}
            >
              <div className="client-card-photo">
                <img
                  src={draft?.previewDataUrl || char.portraitUrl}
                  alt={`${char.name}, age ${char.age}`}
                />
                <span className="age-badge">Age {char.age}</span>
                {draft ? (
                  <span className="draft-pill-badge photo-top-right">🎨 Saved</span>
                ) : (
                  best && (
                    <span className="best-stars-badge">
                      {'⭐'.repeat(Math.min(5, best.stars))}
                    </span>
                  )
                )}
              </div>
              <h3>{char.name}</h3>
              <p>{char.tagline}</p>
              {draft ? (
                <div className="card-action-row">
                  <button
                    type="button"
                    className="candy-btn btn-mint btn-sm"
                    style={{ flex: 1, padding: '6px 8px', fontSize: '0.78rem' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      soundEngine.playPop(1.1);
                      onResume(char, draft);
                    }}
                  >
                    ▶ Resume
                  </button>
                  <button
                    type="button"
                    className="candy-btn btn-soft btn-sm"
                    style={{ padding: '6px 8px', fontSize: '0.78rem' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      soundEngine.playPop(1.0);
                      onStartFresh(char);
                    }}
                  >
                    ✨ New
                  </button>
                </div>
              ) : (
                <span className="client-style-chip">
                  Loves: {char.favoriteStyle}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
