import React, { useState } from 'react';
import { CharacterDraft, SavedCreation, StepId } from '../types';
import { getCharacterById } from '../data/characters';
import { soundEngine } from '../audio/soundEngine';

interface LookbookScreenProps {
  drafts: CharacterDraft[];
  creations: SavedCreation[];
  onResumeDraft: (draft: CharacterDraft) => void;
  onDeleteDraft: (characterId: string) => void;
  onEditCreation: (creation: SavedCreation) => void;
  onDeleteCreation: (id: string) => void;
  onStartNew: () => void;
  onBack: () => void;
}

const STEP_LABELS: Record<StepId, string> = {
  clean: '1. Clean',
  zits: '2. Clear Zits',
  mask: '3. Face Mask',
  makeup: '4. Makeup',
};

function formatFriendlyDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export const LookbookScreen: React.FC<LookbookScreenProps> = ({
  drafts,
  creations,
  onResumeDraft,
  onDeleteDraft,
  onEditCreation,
  onDeleteCreation,
  onStartNew,
  onBack,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleDownload = (creation: SavedCreation) => {
    if (!creation.snapshotDataUrl) return;
    soundEngine.playPop(1.1);
    const a = document.createElement('a');
    a.href = creation.snapshotDataUrl;
    a.download = `sugar-glow-${creation.characterId}.jpg`;
    a.click();
  };

  const isEmpty = drafts.length === 0 && creations.length === 0;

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
        <h2 className="panel-title">🖼️ My Lookbook</h2>
        <div className="panel-header-spacer" />
      </div>

      <div className="lookbook-scroll">
        {isEmpty && (
          <div className="lookbook-empty">
            <div style={{ fontSize: '3.2rem' }}>💖</div>
            <h3>No Saved Looks Yet!</h3>
            <p>
              Start a makeover and your progress saves automatically — finished looks stay right
              here so you can admire, download, or keep editing them anytime!
            </p>
            <button
              className="candy-btn btn-lg"
              onMouseEnter={() => soundEngine.playHover()}
              onClick={() => {
                soundEngine.playPop(1.08);
                onStartNew();
              }}
            >
              ✨ Start a Makeover
            </button>
          </div>
        )}

        {drafts.length > 0 && (
          <section className="lookbook-section">
            <div className="lookbook-section-title">
              <span>🎨 In Progress ({drafts.length})</span>
            </div>
            <div className="lookbook-grid">
              {drafts.map((draft) => {
                const char = getCharacterById(draft.characterId);
                const deleteKey = `draft:${draft.characterId}`;
                const confirming = confirmDeleteId === deleteKey;
                return (
                  <div key={draft.characterId} className="lookbook-card draft-card">
                    <div
                      className="lookbook-photo"
                      style={{ ['--card-accent' as string]: char.accentColor }}
                    >
                      <img
                        src={draft.previewDataUrl || char.portraitUrl}
                        alt={`${char.name} in progress`}
                      />
                      <span className="draft-pill-badge">
                        {STEP_LABELS[draft.state.step]}
                      </span>
                    </div>
                    <h3>{char.name}</h3>
                    <div className="lookbook-meta">
                      Updated {formatFriendlyDate(draft.updatedAt)}
                    </div>
                    {!confirming ? (
                      <div className="card-action-row">
                        <button
                          type="button"
                          className="candy-btn btn-mint btn-sm"
                          style={{ flex: 1, padding: '7px 10px', fontSize: '0.82rem' }}
                          onClick={() => {
                            soundEngine.playPop(1.1);
                            onResumeDraft(draft);
                          }}
                        >
                          ▶ Resume
                        </button>
                        <button
                          type="button"
                          className="candy-btn btn-soft btn-sm card-icon-btn"
                          onClick={() => {
                            soundEngine.playPop(0.9);
                            setConfirmDeleteId(deleteKey);
                          }}
                          aria-label={`Delete ${char.name} draft`}
                        >
                          🗑️
                        </button>
                      </div>
                    ) : (
                      <div className="card-action-row">
                        <button
                          type="button"
                          className="candy-btn btn-sm"
                          style={{ flex: 1, padding: '6px 8px', fontSize: '0.78rem' }}
                          onClick={() => {
                            soundEngine.playPop(0.85);
                            setConfirmDeleteId(null);
                            onDeleteDraft(draft.characterId);
                          }}
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          className="candy-btn btn-soft btn-sm"
                          style={{ flex: 1, padding: '6px 8px', fontSize: '0.78rem' }}
                          onClick={() => {
                            soundEngine.playPop(1.0);
                            setConfirmDeleteId(null);
                          }}
                        >
                          Keep
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {creations.length > 0 && (
          <section className="lookbook-section">
            <div className="lookbook-section-title">
              <span>✨ Saved Creations ({creations.length})</span>
            </div>
            <div className="lookbook-grid">
              {creations.map((item) => {
                const char = getCharacterById(item.characterId);
                const deleteKey = `creation:${item.id}`;
                const confirming = confirmDeleteId === deleteKey;
                return (
                  <div key={item.id} className="lookbook-card">
                    <div
                      className="lookbook-photo"
                      style={{ ['--card-accent' as string]: char.accentColor }}
                    >
                      <img
                        src={item.snapshotDataUrl || char.portraitUrl}
                        alt={`${item.characterName} makeover`}
                      />
                      <span className="best-stars-badge">
                        {'⭐'.repeat(Math.min(5, item.stars))}
                      </span>
                    </div>
                    <h3>{item.characterName}</h3>
                    <span className="client-style-chip">{item.styleName}</span>
                    <div className="lookbook-meta">
                      {formatFriendlyDate(item.updatedAt)}
                    </div>
                    {!confirming ? (
                      <div className="card-action-row">
                        <button
                          type="button"
                          className="candy-btn btn-sm"
                          style={{ flex: 1, padding: '7px 8px', fontSize: '0.8rem' }}
                          onClick={() => {
                            soundEngine.playPop(1.1);
                            onEditCreation(item);
                          }}
                        >
                          🎨 Edit
                        </button>
                        <button
                          type="button"
                          className="candy-btn btn-sky btn-sm card-icon-btn"
                          onClick={() => handleDownload(item)}
                          aria-label={`Download ${item.characterName} photo`}
                        >
                          📸
                        </button>
                        <button
                          type="button"
                          className="candy-btn btn-soft btn-sm card-icon-btn"
                          onClick={() => {
                            soundEngine.playPop(0.9);
                            setConfirmDeleteId(deleteKey);
                          }}
                          aria-label={`Delete ${item.characterName} creation`}
                        >
                          🗑️
                        </button>
                      </div>
                    ) : (
                      <div className="card-action-row">
                        <button
                          type="button"
                          className="candy-btn btn-sm"
                          style={{ flex: 1, padding: '6px 8px', fontSize: '0.78rem' }}
                          onClick={() => {
                            soundEngine.playPop(0.85);
                            setConfirmDeleteId(null);
                            onDeleteCreation(item.id);
                          }}
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          className="candy-btn btn-soft btn-sm"
                          style={{ flex: 1, padding: '6px 8px', fontSize: '0.78rem' }}
                          onClick={() => {
                            soundEngine.playPop(1.0);
                            setConfirmDeleteId(null);
                          }}
                        >
                          Keep
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
