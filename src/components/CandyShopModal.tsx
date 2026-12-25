import React, { useState } from 'react';
import { SHOP_CATEGORY_META, SHOP_ITEMS } from '../data/shopItems';
import { PlayerSave, ShopCategory, ShopItem } from '../types';
import { soundEngine } from '../audio/soundEngine';

interface CandyShopModalProps {
  save: PlayerSave;
  initialCategory?: ShopCategory;
  onBuy: (item: ShopItem) => void;
  onOpenCatchGame: () => void;
  onClose: () => void;
}

const CATEGORIES = Object.keys(SHOP_CATEGORY_META) as ShopCategory[];

export const CandyShopModal: React.FC<CandyShopModalProps> = ({
  save,
  initialCategory = 'cleanser',
  onBuy,
  onOpenCatchGame,
  onClose,
}) => {
  const [activeCat, setActiveCat] = useState<ShopCategory>(initialCategory);

  const items = SHOP_ITEMS.filter((i) => i.category === activeCat);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="candy-awning">
          <h2>🍭 Candy Supply Shop</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="hud-pill coin-pill">🍬 {save.coins}</span>
            <button
              className="icon-btn"
              onMouseEnter={() => soundEngine.playHover()}
              onClick={() => {
                soundEngine.playPop(0.85);
                onClose();
              }}
              aria-label="Close shop"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="shop-tabs">
          {CATEGORIES.map((cat) => {
            const meta = SHOP_CATEGORY_META[cat];
            return (
              <button
                key={cat}
                type="button"
                className={`style-chip-btn ${activeCat === cat ? 'active' : ''}`}
                style={{ padding: '7px 14px', fontSize: '0.86rem' }}
                onMouseEnter={() => soundEngine.playHover()}
                onClick={() => {
                  soundEngine.playPop(1.05);
                  setActiveCat(cat);
                }}
              >
                {meta.icon} {meta.label}
              </button>
            );
          })}
        </div>

        <div className="shop-grid">
          {items.map((item) => {
            const isOwnedPermanent = Boolean(item.permanent && save.unlockedPermanent[item.id]);
            const remaining = save.inventory[item.id] ?? 0;
            const canAfford = save.coins >= item.cost;

            return (
              <div key={item.id} className="shop-item-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    className="supply-icon"
                    style={{ background: `${item.accentColor}44` }}
                  >
                    {item.icon}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div className="supply-name">{item.name}</div>
                    <div className="supply-sub">
                      {item.permanent
                        ? isOwnedPermanent
                          ? '✨ Unlocked Forever!'
                          : 'Permanent Unlock'
                        : `Owned: ${remaining} uses`}
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: '0.8rem', color: '#7c4d84', lineHeight: 1.35, flex: 1 }}>
                  {item.description}
                </div>

                {item.swatches && (
                  <div style={{ display: 'flex', gap: 5 }}>
                    {item.swatches.map((hex) => (
                      <span
                        key={hex}
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          background: hex,
                          border: '2px solid #fff',
                          boxShadow: '0 2px 4px rgba(0,0,0,0.15)',
                        }}
                      />
                    ))}
                  </div>
                )}

                {isOwnedPermanent ? (
                  <button className="candy-btn btn-mint btn-sm" disabled>
                    ✓ Owned
                  </button>
                ) : (
                  <button
                    className={`candy-btn btn-sm ${canAfford ? 'btn-gold' : 'btn-soft'}`}
                    disabled={!canAfford}
                    onMouseEnter={() => soundEngine.playHover()}
                    onClick={() => {
                      soundEngine.playCoinClink(4);
                      onBuy(item);
                    }}
                  >
                    {item.permanent
                      ? `Buy • 🍬 ${item.cost}`
                      : `Pack (+${item.usesPerPack}) • 🍬 ${item.cost}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 18px',
            background: '#fff0f8',
            borderTop: '2px solid #f6d4eb',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: '0.84rem', fontWeight: 800, color: '#7c4d84' }}>
            Running low on coins? Play a quick candy shift!
          </span>
          <button
            className="candy-btn btn-sky btn-sm"
            onMouseEnter={() => soundEngine.playHover()}
            onClick={() => {
              soundEngine.playPop(1.1);
              onOpenCatchGame();
            }}
          >
            🍬 Earn +45 Coins
          </button>
        </div>
      </div>
    </div>
  );
};
