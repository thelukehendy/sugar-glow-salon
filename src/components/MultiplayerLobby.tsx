import React, { useState } from 'react';
import { CHARACTERS } from '../data/characters';
import { RacePlayer, RaceRoom } from '../types';
import { RoomSession } from '../multiplayer/roomService';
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
  onUpdateProfile: (name: string, avatar: string) => void;
  onCreateRoom: (charId: string, bots: boolean) => void;
  onJoinRoom: (code: string) => void;
  onPickCharacter: (charId: string) => void;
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
  onUpdateProfile,
  onCreateRoom,
  onJoinRoom,
  onPickCharacter,
  onStartRace,
  onBack,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [pickedCharId, setPickedCharId] = useState(CHARACTERS[0].id);

  const isHost = Boolean(session && room && room.hostId === session.playerId);

  return (
    <div className="screen-panel" style={{ justifyContent: 'center' }}>
      <div className="lobby-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <button
            className="candy-btn btn-soft btn-sm"
            onClick={() => {
              soundEngine.playPop(0.9);
              onBack();
            }}
          >
            ← Back
          </button>
          <h2
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontSize: '1.6rem',
              color: '#b02875',
            }}
          >
            🏁 Candyland Salon Race
          </h2>
          <div style={{ width: 70 }} />
        </div>

        {!session ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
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
                🤖 Race Candy Bots
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                gap: 8,
                paddingTop: 8,
                borderTop: '2px dashed #f3cbe3',
              }}
            >
              <input
                className="candy-input"
                placeholder="Enter friend's code (e.g. CAKE42)"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
              <button
                className="candy-btn btn-mint"
                style={{ whiteSpace: 'nowrap' }}
                onClick={() => {
                  soundEngine.playPop(1.05);
                  onJoinRoom(joinCode);
                }}
              >
                Join →
              </button>
            </div>

            {errorMsg && (
              <div style={{ color: '#be123c', fontWeight: 800, textAlign: 'center' }}>
                {errorMsg}
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, textAlign: 'center' }}>
            <div>
              <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#7c4d84', marginBottom: 6 }}>
                {session.mode === 'firebase'
                  ? '🌐 Live Firebase Room Code — Share with friends!'
                  : session.mode === 'bots'
                    ? '🤖 Practice Race vs. Candy Bots'
                    : '📱 Local Multi-Tab Room Code'}
              </div>
              <div className="room-code-box">{session.code}</div>
              {session.firebaseNotice && (
                <div style={{ fontSize: '0.78rem', color: '#9b5b00', marginTop: 6, fontWeight: 700 }}>
                  ℹ️ {session.firebaseNotice}
                </div>
              )}
            </div>

            {/* Players List */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              {players.map((p) => (
                <div key={p.id} className="hud-pill" style={{ padding: '8px 14px' }}>
                  <span style={{ fontSize: '1.35rem' }}>{p.avatar}</span>
                  <span>{p.name}</span>
                  {p.isHost && <span>👑</span>}
                  {p.isBot && <span>🤖</span>}
                </div>
              ))}
            </div>

            {/* Host Client Picker */}
            <div>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>
                {isHost ? 'Pick the Client Everyone Will Glam!' : 'Waiting for host to start...'}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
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
                        borderRadius: 16,
                        padding: 3,
                        background: selected ? '#ffe6f4' : '#fff',
                        cursor: isHost ? 'pointer' : 'default',
                        width: 68,
                      }}
                    >
                      <img
                        src={c.portraitUrl}
                        alt={c.name}
                        style={{ width: '100%', aspectRatio: '1', borderRadius: 12, objectFit: 'cover' }}
                      />
                      <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#5b2161' }}>
                        {c.name.startsWith('Aunt ') ? c.name.replace('Aunt ', '') : c.name}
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
                {countdown === 0 ? 'GO!! ✨' : countdown}
              </div>
            ) : isHost ? (
              <button className="candy-btn btn-mint btn-lg" onClick={onStartRace}>
                🚀 Start Race!
              </button>
            ) : (
              <div className="hud-pill" style={{ justifyContent: 'center' }}>
                ✨ Ready &amp; waiting for host...
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
