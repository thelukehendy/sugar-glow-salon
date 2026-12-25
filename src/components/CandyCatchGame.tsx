import React, { useEffect, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';

interface CandyCatchGameProps {
  onClose: () => void;
  onEarnCoins: (coins: number) => void;
}

interface FallingCandy {
  id: number;
  x: number;
  y: number;
  speed: number;
  emoji: string;
}

const CANDIES = ['🍬', '🍭', '🧁', '🍓', '🍩', '💎'];

export const CandyCatchGame: React.FC<CandyCatchGameProps> = ({
  onClose,
  onEarnCoins,
}) => {
  const [timeLeft, setTimeLeft] = useState(8);
  const [caught, setCaught] = useState(0);
  const [candies, setCandies] = useState<FallingCandy[]>([]);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let seq = 0;
    const spawn = window.setInterval(() => {
      const id = ++seq;
      setCandies((prev) => [
        ...prev.slice(-12),
        {
          id,
          x: 10 + Math.random() * 80,
          y: -8,
          speed: 22 + Math.random() * 18,
          emoji: CANDIES[Math.floor(Math.random() * CANDIES.length)],
        },
      ]);
    }, 480);

    const move = window.setInterval(() => {
      setCandies((prev) =>
        prev
          .map((c) => ({ ...c, y: c.y + c.speed * 0.06 }))
          .filter((c) => c.y < 110)
      );
    }, 60);

    const timer = window.setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          window.clearInterval(spawn);
          window.clearInterval(move);
          window.clearInterval(timer);
          setDone(true);
          return 0;
        }
        return t - 1;
      });
    }, 1000);

    return () => {
      window.clearInterval(spawn);
      window.clearInterval(move);
      window.clearInterval(timer);
    };
  }, []);

  const bonus = Math.max(45, caught * 7);

  return (
    <div className="modal-backdrop">
      <div className="modal-card" style={{ maxWidth: 520 }}>
        <div className="candy-awning">
          <h2>🍭 Catch Falling Candies!</h2>
          <span className="hud-pill" style={{ padding: '4px 12px' }}>
            ⏱️ {timeLeft}s
          </span>
        </div>

        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ textAlign: 'center', fontWeight: 800 }}>
            Tap candies to earn bonus Candy Coins so you can restock your salon!
          </div>

          {!done ? (
            <div className="catch-arena">
              {candies.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="falling-candy"
                  style={{ left: `${c.x}%`, top: `${c.y}%` }}
                  onClick={() => {
                    soundEngine.playPop(1.25);
                    setCaught((n) => n + 1);
                    setCandies((prev) => prev.filter((item) => item.id !== c.id));
                  }}
                >
                  {c.emoji}
                </button>
              ))}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '26px 10px' }}>
              <div style={{ fontSize: '3.2rem' }}>🎉</div>
              <h3 style={{ margin: '6px 0', fontFamily: 'var(--font-display)', fontSize: '1.6rem' }}>
                Sweet Job! You caught {caught}!
              </h3>
              <div className="payout-total" style={{ margin: '14px auto', maxWidth: 260 }}>
                🍬 +{bonus} Coins
              </div>
              <button
                className="candy-btn btn-mint btn-lg"
                onClick={() => {
                  soundEngine.playCoinClink(6);
                  onEarnCoins(bonus);
                  onClose();
                }}
              >
                Yay! Claim Coins
              </button>
            </div>
          )}

          {!done && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
              <span>Caught: {caught}</span>
              <span>Guarantee: at least 🍬 45</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
