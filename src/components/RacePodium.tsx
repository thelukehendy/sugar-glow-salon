import React from 'react';
import { RacePlayer } from '../types';
import { soundEngine } from '../audio/soundEngine';

interface RacePodiumProps {
  players: RacePlayer[];
  myPlayerId: string;
  rewardCoins: number;
  onRaceAgain: () => void;
  onMenu: () => void;
}

export const RacePodium: React.FC<RacePodiumProps> = ({
  players,
  myPlayerId,
  rewardCoins,
  onRaceAgain,
  onMenu,
}) => {
  const sorted = [...players].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    const sa = a.totalScore ?? -1;
    const sb = b.totalScore ?? -1;
    if (sb !== sa) return sb - sa;
    return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
  });

  const medal = (idx: number) => (idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '🎀');

  return (
    <div className="screen-panel" style={{ justifyContent: 'center' }}>
      <div className="lobby-card" style={{ width: 'min(820px, 96vw)', textAlign: 'center' }}>
        <h2
          style={{
            margin: '0 0 6px',
            fontFamily: 'var(--font-display)',
            fontSize: '2rem',
            color: '#b02875',
          }}
        >
          🏆 Race Podium!
        </h2>
        <div className="payout-total" style={{ margin: '8px auto 14px', maxWidth: 320, fontSize: '1.3rem' }}>
          🍬 You Won +{rewardCoins} Coins!
        </div>

        <div className="podium-grid">
          {sorted.map((p, idx) => (
            <div key={p.id} className={`podium-card ${idx === 0 ? 'rank-1' : ''}`}>
              <div style={{ fontSize: '2.1rem' }}>{medal(idx)}</div>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.15rem' }}>
                {p.avatar} {p.name} {p.id === myPlayerId ? '(You!)' : ''}
              </div>
              {p.snapshot ? (
                <div
                  style={{
                    width: 136,
                    height: 136,
                    borderRadius: 20,
                    overflow: 'hidden',
                    border: '3px solid #fff',
                    boxShadow: '0 6px 14px rgba(173,55,132,0.16)',
                    background: '#fff0f8',
                  }}
                >
                  <img
                    src={p.snapshot}
                    alt={`${p.name}'s makeover`}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>
              ) : (
                <div
                  style={{
                    width: 112,
                    height: 112,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '3.6rem',
                    background: 'linear-gradient(135deg, #ffe5f4, #e5f6ff)',
                    border: '4px solid #fff',
                    boxShadow: '0 6px 14px rgba(173,55,132,0.16)',
                  }}
                >
                  {p.avatar}
                </div>
              )}
              {p.finished ? (
                <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#6b3800' }}>
                  Score: {p.totalScore}/150
                  <br />
                  Quality {p.qualityScore} + Speed {p.speedBonus}
                  <br />
                  ⏱️ {Math.round((p.finishTimeMs || 0) / 1000)}s
                </div>
              ) : (
                <div style={{ width: '82%', display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
                  <div className="progress-track" style={{ height: 12 }}>
                    <div className="progress-fill" style={{ width: `${Math.max(8, p.progress)}%` }} />
                  </div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#7c4d84' }}>
                    Still glamming... ({p.progress}%)
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 12 }}>
          <button
            className="candy-btn btn-mint btn-lg"
            onClick={() => {
              soundEngine.playPop(1.1);
              onRaceAgain();
            }}
          >
            🏁 Race Again
          </button>
          <button
            className="candy-btn btn-soft btn-lg"
            onClick={() => {
              soundEngine.playPop(0.9);
              onMenu();
            }}
          >
            🏠 Menu
          </button>
        </div>
      </div>
    </div>
  );
};
