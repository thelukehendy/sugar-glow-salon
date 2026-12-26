import React, { useEffect, useState } from 'react';
import { CHARACTERS } from '../data/characters';
import { RacePlayer, RaceRoom } from '../types';
import {
  CHEER_EMOJIS,
  normalizeRoomCode,
  parseAvatarCheer,
  RoomSession,
} from '../multiplayer/roomService';
import { soundEngine } from '../audio/soundEngine';

const AVATARS = ['🧁', '🍭', '🧚', '🦄', '👑', '🍓', '🌈', '🐱'];

interface MultiplayerLobbyProps {
  playerName: string;
  playerAvatar: string;
  session: RoomSession | null;
  room: RaceRoom | null;
  players: RacePlayer[];
  errorMsg: string;
  countdown: number | null;
  initialInviteCode?: string;
  isStartingRace?: boolean;
  onUpdateProfile: (name: string, avatar: string) => void;
  onCreateRoom: (charId: string, bots: boolean) => void;
  onJoinRoom: (code: string) => void;
  onPickCharacter: (charId: string) => void;
  onToggleReady: (ready: boolean) => void;
  onAddBots: () => void;
  onSendCheer: (cheer: string) => void;
  onStartRace: () => void;
  onBack: () => void;
}

export const MultiplayerLobby: React.FC<MultiplayerLobbyProps> = ({
  playerName,
  playerAvatar,
  session,
  room,
  players,
  errorMsg,
  countdown,
  initialInviteCode = '',
  isStartingRace = false,
  onUpdateProfile,
  onCreateRoom,
  onJoinRoom,
  onPickCharacter,
  onToggleReady,
  onAddBots,
  onSendCheer,
  onStartRace,
  onBack,
}) => {
  const [joinCode, setJoinCode] = useState(initialInviteCode);
  const [pickedCharId, setPickedCharId] = useState(CHARACTERS[0].id);
  const [copiedState, setCopiedState] = useState<'none' | 'code' | 'link'>('none');

  useEffect(() => {
    if (initialInviteCode) {
      setJoinCode(normalizeRoomCode(initialInviteCode));
    }
  }, [initialInviteCode]);

  const isHost = Boolean(session && room && room.hostId === session.playerId);
  const me = session ? players.find((p) => p.id === session.playerId) : undefined;
  const myReady = Boolean(me && me.progress >= 100);
  const hasBots = players.some((p) => p.isBot);
  const readyCount = players.filter((p) => p.isBot || p.progress >= 100).length;

  const flashCopied = (kind: 'code' | 'link') => {
    setCopiedState(kind);
    window.setTimeout(() => setCopiedState((cur) => (cur === kind ? 'none' : cur)), 2000);
  };

  const handleCopyCode = async () => {
    if (!session) return;
    soundEngine.playPop(1.08);
    try {
      await navigator.clipboard.writeText(session.code);
      flashCopied('code');
    } catch {
      flashCopied('code');
    }
  };

  const handleShareLink = async () => {
    if (!session) return;
    soundEngine.playPop(1.1);
    const url = `${window.location.origin}${window.location.pathname}?race=${session.code}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Sugar Glow Salon Race!',
          text: `Join my Candyland Salon Race! Room code: ${session.code}`,
          url,
        });
        return;
      } catch {
        // user cancelled or unsupported -> fall back to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      flashCopied('link');
    } catch {
      flashCopied('link');
    }
  };

  return (
    <div className="screen-panel" style={{ justifyContent: 'center' }}>
      <div className="lobby-card">
        <div className="lobby-header">
          <button
            className="candy-btn btn-soft btn-sm"
            style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            onClick={() => {
              soundEngine.playPop(0.9);
              onBack();
            }}
          >
            ← Back
          </button>
          <h2 className="lobby-title">🏁 Salon Race</h2>
          <div className="lobby-header-spacer" />
        </div>

        {!session ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {initialInviteCode && (
              <div className="invite-banner">
                🎉 Invited to Room <strong>{normalizeRoomCode(initialInviteCode)}</strong>! Pick
                your name &amp; tap Join!
              </div>
            )}

            <div>
              <label style={{ fontWeight: 800, display: 'block', marginBottom: 6 }}>
                Your Stylist Name
              </label>
              <input
                className="candy-input"
                maxLength={20}
                placeholder="Princess Lily..."
                value={playerName}
                onChange={(e) => onUpdateProfile(e.target.value, playerAvatar)}
              />
            </div>

            <div>
              <div style={{ fontWeight: 800, marginBottom: 6 }}>Pick Your Avatar</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {AVATARS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    className={`icon-btn ${playerAvatar === av ? 'active' : ''}`}
                    style={{
                      fontSize: '1.45rem',
                      borderColor: playerAvatar === av ? '#ff4fa3' : '#fff',
                      background: playerAvatar === av ? '#ffe5f4' : '#fff',
                      transform: playerAvatar === av ? 'scale(1.12)' : undefined,
                    }}
                    onClick={() => {
                      soundEngine.playPop(1.15);
                      onUpdateProfile(playerName, av);
                    }}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>

            <div className="lobby-actions-grid">
              <button
                className="candy-btn"
                onClick={() => {
                  soundEngine.playPop(1.1);
                  onCreateRoom(pickedCharId, false);
                }}
              >
                ✨ Create Room
              </button>
              <button
                className="candy-btn btn-lavender"
                onClick={() => {
                  soundEngine.playPop(1.05);
                  onCreateRoom(pickedCharId, true);
                }}
              >
                🤖 Race Bots
              </button>
            </div>

            <div className="lobby-join-row">
              <input
                className="candy-input"
                placeholder="Room code (e.g. CAKE42)"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    soundEngine.playPop(1.05);
                    onJoinRoom(joinCode);
                  }
                }}
              />
              <button
                className="candy-btn btn-mint"
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={() => {
                  soundEngine.playPop(1.05);
                  onJoinRoom(joinCode);
                }}
              >
                Join →
              </button>
            </div>

            {errorMsg && (
              <div className="lobby-error-box" role="alert">
                ⚠️ {errorMsg}
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'center' }}>
            <div>
              <div
                style={{
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  color: '#7c4d84',
                  marginBottom: 6,
                }}
              >
                {session.mode === 'firebase'
                  ? '🌐 Live Cloud Room — Share with friends!'
                  : session.mode === 'bots'
                    ? '🤖 Practice Race vs. Candy Bots'
                    : '📱 Local Multi-Tab Room Code'}
              </div>
              <div className="room-code-box">{session.code}</div>

              {session.mode !== 'bots' && (
                <div className="share-btn-row">
                  <button
                    type="button"
                    className="candy-btn btn-soft btn-sm"
                    onClick={() => void handleCopyCode()}
                  >
                    {copiedState === 'code' ? '✅ Copied!' : '📋 Copy Code'}
                  </button>
                  <button
                    type="button"
                    className="candy-btn btn-sky btn-sm"
                    onClick={() => void handleShareLink()}
                  >
                    {copiedState === 'link' ? '✅ Link Copied!' : '🔗 Share Link'}
                  </button>
                </div>
              )}

              {session.firebaseNotice && (
                <div
                  style={{
                    fontSize: '0.76rem',
                    color: '#9b5b00',
                    marginTop: 6,
                    fontWeight: 700,
                  }}
                >
                  ℹ️ {session.firebaseNotice}
                </div>
              )}
            </div>

            {/* Players List with Ready Badges & Animated Emoji Cheers */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              {players.map((p) => {
                const { baseAvatar, cheer } = parseAvatarCheer(p.avatar);
                const ready = p.isBot || p.progress >= 100;
                return (
                  <div
                    key={p.id}
                    className={`hud-pill lobby-player-chip ${ready ? 'is-ready' : ''}`}
                  >
                    {cheer && <span className="cheer-pop-bubble">{cheer}</span>}
                    <span style={{ fontSize: '1.3rem' }}>{baseAvatar}</span>
                    <span>{p.name}</span>
                    {p.isHost && <span>👑</span>}
                    {p.isBot && <span>🤖</span>}
                    {ready && <span className="ready-dot">✅</span>}
                  </div>
                );
              })}
            </div>

            {/* Quick Kid-Safe Emoji Cheers + Ready Toggle */}
            <div className="cheer-bar">
              {CHEER_EMOJIS.slice(0, 4).map((em) => (
                <button
                  key={em}
                  type="button"
                  className="cheer-btn"
                  title={`Send ${em}`}
                  onClick={() => {
                    soundEngine.playPop(1.16);
                    onSendCheer(em);
                  }}
                >
                  {em}
                </button>
              ))}
              <button
                type="button"
                className={`candy-btn btn-sm ${myReady ? 'btn-mint' : 'btn-soft'}`}
                onClick={() => {
                  soundEngine.playPop(myReady ? 0.95 : 1.12);
                  onToggleReady(!myReady);
                }}
              >
                {myReady ? '✅ Ready!' : 'Tap Ready'}
              </button>
            </div>

            {isHost && players.length === 1 && (
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#8f478d' }}>
                Share the code/link with friends or add Candy Bots below to race!
              </div>
            )}

            {/* Host Client Picker */}
            <div>
              <div style={{ fontWeight: 800, marginBottom: 8, fontSize: '0.92rem' }}>
                {isHost
                  ? 'Pick the Client Everyone Will Glam!'
                  : 'Waiting for host to start...'}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 6, flexWrap: 'wrap' }}>
                {CHARACTERS.map((c) => {
                  const selected = (room?.characterId || pickedCharId) === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => {
                        soundEngine.playPop(1.08);
                        setPickedCharId(c.id);
                        onPickCharacter(c.id);
                      }}
                      style={{
                        border: selected ? '3px solid #ff4fa3' : '3px solid #fff',
                        borderRadius: 14,
                        padding: 2,
                        background: selected ? '#ffe6f4' : '#fff',
                        cursor: isHost ? 'pointer' : 'default',
                        width: 58,
                      }}
                    >
                      <img
                        src={c.portraitUrl}
                        alt={c.name}
                        style={{
                          width: '100%',
                          aspectRatio: '1',
                          borderRadius: 11,
                          objectFit: 'cover',
                        }}
                      />
                      <div style={{ fontSize: '0.64rem', fontWeight: 800, color: '#5b2161' }}>
                        {c.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {countdown !== null ? (
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '3.2rem',
                  fontWeight: 700,
                  color: '#ff4fa3',
                  animation: 'bubblePop 0.35s ease',
                }}
              >
                {countdown <= 0 ? 'GO!! ✨' : countdown}
              </div>
            ) : isHost ? (
              <div className="lobby-actions-grid">
                <button
                  className="candy-btn btn-mint btn-lg"
                  disabled={isStartingRace}
                  onClick={onStartRace}
                >
                  🚀 Start Race!{players.length > 1 ? ` (${readyCount}/${players.length})` : ''}
                </button>
                {!hasBots && players.length < 6 && (
                  <button
                    className="candy-btn btn-lavender btn-sm"
                    onClick={() => {
                      soundEngine.playPop(1.08);
                      onAddBots();
                    }}
                  >
                    🤖 + Add Bots
                  </button>
                )}
              </div>
            ) : (
              <div className="hud-pill" style={{ justifyContent: 'center' }}>
                ✨ Ready &amp; waiting for host... ({readyCount}/{players.length} ready)
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
