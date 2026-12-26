import React, { useEffect, useState } from 'react';
import { Character, MakeoverScore } from '../types';
import { soundEngine } from '../audio/soundEngine';

interface RevealScreenProps {
  character: Character;
  score: MakeoverScore;
  snapshotDataUrl: string;
  isUpdatedLook?: boolean;
  onKeepEditing: () => void;
  onOpenLookbook: () => void;
  onNextClient: () => void;
  onOpenShop: () => void;
  onMenu: () => void;
}

const CONFETTI_COLORS = ['#ff6eb8', '#ffd166', '#5de8c1', '#c4b5fd', '#7dd3fc', '#ff9f43'];

export const RevealScreen: React.FC<RevealScreenProps> = ({
  character,
  score,
  snapshotDataUrl,
  isUpdatedLook = false,
  onKeepEditing,
  onOpenLookbook,
  onNextClient,
  onOpenShop,
  onMenu,
}) => {
  const [displayedCoins, setDisplayedCoins] = useState(0);

  useEffect(() => {
    soundEngine.playCoinClink(6);
    const step = Math.max(2, Math.ceil(score.totalCoins / 24));
    const timer = window.setInterval(() => {
      setDisplayedCoins((c) => {
        if (c + step >= score.totalCoins) {
          window.clearInterval(timer);
          return score.totalCoins;
        }
        return c + step;
      });
    }, 35);
    return () => window.clearInterval(timer);
  }, [score.totalCoins]);

  const handleSavePhoto = () => {
    if (!snapshotDataUrl) return;
    soundEngine.playPop(1.1);
    const a = document.createElement('a');
    a.href = snapshotDataUrl;
    a.download = `sugar-glow-${character.id}.jpg`;
    a.click();
  };

  return (
    <>
      <div className="confetti-layer" aria-hidden="true">
        {Array.from({ length: 34 }).map((_, i) => (
          <div
            key={i}
            className="confetti-piece"
            style={{
              left: `${(i * 3.1) % 100}%`,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i % 10) * 0.14}s`,
              animationDuration: `${2.2 + (i % 5) * 0.35}s`,
            }}
          />
        ))}
      </div>

      <div className="modal-backdrop">
        <div className="modal-card">
          <div className="candy-awning">
            <h2>✨ {character.name}&apos;s Grand Reveal!</h2>
            <span style={{ fontSize: '1.35rem' }}>{'⭐'.repeat(score.overallStars)}</span>
          </div>

          <div className="reveal-grid">
            <div className="reveal-stage-box" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {snapshotDataUrl ? (
                <img
                  src={snapshotDataUrl}
                  alt={`${character.name} makeover`}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <img
                  src={character.portraitUrl}
                  alt={character.name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.22rem',
                  fontWeight: 700,
                  textAlign: 'center',
                  color: '#b02875',
                }}
              >
                {score.compliment}
              </div>

              <div className="saved-lookbook-banner">
                💖 {isUpdatedLook ? 'Updated in My Lookbook!' : 'Saved to My Lookbook!'}
              </div>

              <div className="score-row">
                <span>🫧 Clean Face ({score.cleanPct}%)</span>
                <span>{'⭐'.repeat(score.cleanStars)}</span>
              </div>
              <div className="score-row">
                <span>
                  🩹 Blemish Care{' '}
                  {score.zitBonusNoBlemish ? '(Clear Skin!)' : `(${score.zitsCleared}/${score.zitsTotal})`}
                </span>
                <span>{'⭐'.repeat(score.zitStars)}</span>
              </div>
              <div className="score-row">
                <span>🍓 Spa Mask ({score.maskPct}%)</span>
                <span>{'⭐'.repeat(score.maskStars)}</span>
              </div>
              <div className="score-row">
                <span>💄 Creative Glam ({score.makeupVariety} tools)</span>
                <span>{'⭐'.repeat(score.makeupStars)}</span>
              </div>

              <div style={{ fontSize: '0.82rem', color: '#7c4d84', textAlign: 'center', fontWeight: 700 }}>
                Base +{score.basePayout} • Quality +{score.qualityBonus} • Tip +{score.clientTip}
                {score.supplyBonus > 0 && ` • Fancy Tools +${score.supplyBonus}`}
                {score.styleMatchBonus > 0 && ` • Favorite Style +${score.styleMatchBonus}`}
              </div>

              <div className="payout-total">
                <span>🍬</span>
                <span>+{displayedCoins} Candy Coins!</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 4 }}>
                <button className="candy-btn btn-sm" onClick={onKeepEditing}>
                  🎨 Keep Editing
                </button>
                <button className="candy-btn btn-lavender btn-sm" onClick={onOpenLookbook}>
                  🖼️ Lookbook
                </button>
                <button className="candy-btn btn-sky btn-sm" onClick={handleSavePhoto}>
                  📸 Save Photo
                </button>
                <button className="candy-btn btn-gold btn-sm" onClick={onOpenShop}>
                  🍭 Visit Shop
                </button>
                <button className="candy-btn btn-mint btn-sm" onClick={onNextClient}>
                  ✨ Next Client
                </button>
                <button className="candy-btn btn-soft btn-sm" onClick={onMenu}>
                  🏠 Menu
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
