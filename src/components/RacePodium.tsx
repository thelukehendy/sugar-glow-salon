import React, { useState } from 'react';
import { RacePlayer, RaceStep } from '../types';
import { parseAvatarCheer } from '../multiplayer/roomService';
import { soundEngine } from '../audio/soundEngine';

interface RacePodiumProps {
  players: RacePlayer[];
  myPlayerId: string;
  rewardCoins: number;
  isHost: boolean;
  roomCode: string;
  onRematch: () => void;
  onSendCheer: (cheer: string) => void;
  onOpenLookbook: () => void;
  onRaceAgain: () => void;
  onMenu: () => void;
}

const STEP_LABELS: Record<RaceStep, string> = {
  clean: '🫧 Cleaning',
  zits: '🩹 Blemishes',
  mask: '🍓 Face Mask',
  makeup: '💄 Makeup',
  done: '🏆 Done!',
};

export const RacePodium: React.FC<RacePodiumProps> = ({
  players,
  myPlayerId,
  rewardCoins,
  isHost,
  roomCode,
  onRematch,
  onSendCheer,
  onOpenLookbook,
  onRaceAgain,
  onMenu,
}) => {
  const [zoomedPlayer, setZoomedPlayer] = useState<RacePlayer | null>(null);

  const sorted = [...players].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) {
      const sa = a.totalScore ?? -1;
      const sb = b.totalScore ?? -1;
      if (sb !== sa) return sb - sa;
      return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
    }
    return b.progress - a.progress;
  });

  const medal = (idx: number) => (idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '🎀');

  return (
    <div className="screen-panel" style={{ justifyContent: 'center' }}>
      <div className="lobby-card" style={{ width: 'min(860px, 96vw)', textAlign: 'center' }}>
        <h2
          style={{
            margin: '0 0 6px',
            fontFamily: 'var(--font-display)',
            fontSize: '1.9rem',
            color: '#b02875',
          }}
        >
          🏆 Race Podium!
        </h2>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginBottom: 10,
          }}
        >
          <span
            className="payout-total"
            style={{ padding: '6px 16px', fontSize: '1.15rem', margin: 0 }}
          >
            🍬 +{rewardCoins} Bonus Coins!
          </span>
          <span className="saved-lookbook-banner">💖 Saved to My Lookbook!</span>
        </div>

        {/* Celebration Cheer Bar */}
        <div className="cheer-bar" style={{ marginBottom: 10 }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#7c4d84' }}>Cheer:</span>
          {['👏', '💖', '🔥', '👑'].map((em) => (
            <button
              key={em}
              type="button"
              className="cheer-btn"
              onClick={() => {
                soundEngine.playPop(1.16);
                onSendCheer(em);
              }}
            >
              {em}
            </button>
          ))}
        </div>

        <div className="podium-grid">
          {sorted.map((p, idx) => {
            const { baseAvatar, cheer } = parseAvatarCheer(p.avatar);
            return (
              <div
                key={p.id}
                className={`podium-card ${idx === 0 ? 'rank-1' : ''}`}
                style={{ position: 'relative' }}
              >
                {cheer && <span className="cheer-pop-bubble podium-cheer">{cheer}</span>}
                <div style={{ fontSize: '2rem' }}>{medal(idx)}</div>
                <div
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: '1.08rem',
                  }}
                >
                  {baseAvatar} {p.name} {p.id === myPlayerId ? '(You!)' : ''}
                </div>
                {p.snapshot ? (
                  <button
                    type="button"
                    className="podium-snap-btn"
                    title="Tap to enlarge makeover"
                    onClick={() => {
                      soundEngine.playPop(1.08);
                      setZoomedPlayer(p);
                    }}
                  >
                    <img
                      src={p.snapshot}
                      alt={`${p.name}'s makeover`}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />
                  </button>
                ) : (
                  <div
                    style={{
                      width: 106,
                      height: 106,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '3.2rem',
                      background: 'linear-gradient(135deg, #ffe5f4, #e5f6ff)',
                      border: '4px solid #fff',
                      boxShadow: '0 6px 14px rgba(173,55,132,0.16)',
                    }}
                  >
                    {baseAvatar}
                  </div>
                )}
                {p.finished ? (
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#6b3800' }}>
                    Score: {p.totalScore}/150
                    <br />
                    Quality {p.qualityScore} + Speed {p.speedBonus}
                    <br />
                    ⏱️ {Math.round((p.finishTimeMs || 0) / 1000)}s
                  </div>
                ) : (
                  <div
                    style={{
                      width: '86%',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                      alignItems: 'center',
                    }}
                  >
                    <div className="progress-track" style={{ height: 12 }}>
                      <div
                        className="progress-fill"
                        style={{ width: `${Math.max(8, p.progress)}%` }}
                      />
                    </div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#7c4d84' }}>
                      {STEP_LABELS[p.step] || 'Glamming...'} ({p.progress}%)
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!isHost && (
          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#7c4d84', marginBottom: 6 }}>
            ✨ Room {roomCode} — Waiting for host to start Rematch...
          </div>
        )}

        <div className="podium-actions-row">
          {isHost ? (
            <button
              className="candy-btn btn-mint btn-sm"
              onClick={() => {
                soundEngine.playPop(1.1);
                onRematch();
              }}
            >
              🔄 Rematch (Same Room)
            </button>
          ) : (
            <button
              className="candy-btn btn-mint btn-sm"
              onClick={() => {
                soundEngine.playPop(1.05);
                onRaceAgain();
              }}
            >
              🚪 New Room
            </button>
          )}
          <button
            className="candy-btn btn-lavender btn-sm"
            onClick={() => {
              soundEngine.playPop(1.05);
              onOpenLookbook();
            }}
          >
            🖼️ Lookbook
          </button>
          <button
            className="candy-btn btn-soft btn-sm"
            onClick={() => {
              soundEngine.playPop(0.9);
              onMenu();
            }}
          >
            🏠 Menu
          </button>
        </div>
      </div>

      {/* Makeover Enlarged Lightbox */}
      {zoomedPlayer && zoomedPlayer.snapshot && (
        <div
          className="modal-backdrop"
          onClick={() => {
            soundEngine.playPop(0.9);
            setZoomedPlayer(null);
          }}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 420, padding: 16, textAlign: 'center', gap: 10 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.35rem' }}>
              {parseAvatarCheer(zoomedPlayer.avatar).baseAvatar} {zoomedPlayer.name}&apos;s Look
            </h3>
            <img
              src={zoomedPlayer.snapshot}
              alt={`${zoomedPlayer.name} enlarged makeover`}
              style={{
                width: '100%',
                borderRadius: 20,
                border: '3px solid #fff',
                boxShadow: '0 8px 20px rgba(173,55,132,0.2)',
              }}
            />
            <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#6b3800' }}>
              Score {zoomedPlayer.totalScore}/150 • Quality {zoomedPlayer.qualityScore} + Speed{' '}
              {zoomedPlayer.speedBonus} • ⏱️ {Math.round((zoomedPlayer.finishTimeMs || 0) / 1000)}s
            </div>
            <button
              className="candy-btn btn-soft btn-sm"
              onClick={() => {
                soundEngine.playPop(1.0);
                setZoomedPlayer(null);
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
