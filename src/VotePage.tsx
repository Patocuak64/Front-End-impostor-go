import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

const BACKEND_URL = `http://${window.location.hostname}:3001`;

const getCodeFromUrl = () => {
  const params = new URLSearchParams(window.location.search);
  return params.get('code') || '';
};

const AVATARS = ['🎮','🦆','🐸','🐼','🦊','🐯','🦁','🐻','🐨','🐙','🦄','🐲','👻','🤖','👽','🎃','🦋','🐬','🦅','🌟'];

interface PlayerInfo { name: string; isEliminated: boolean; avatar: string; }
type Phase = 'join' | 'waiting_turn' | 'my_turn' | 'waiting_others' | 'voting' | 'eliminated' | 'round_end' | 'ended';

export default function VotePage() {
  const [phase, setPhase] = useState<Phase>('join');
  const [roomCode, setRoomCode] = useState(getCodeFromUrl());
  const [myName, setMyName] = useState('');
  const [myAvatar, setMyAvatar] = useState('🎮');
  const [players, setPlayers] = useState<PlayerInfo[]>([]);
  const [myVote, setMyVote] = useState('');
  const [error, setError] = useState('');
  const [myWord, setMyWord] = useState('');
  const [isImpostor, setIsImpostor] = useState(false);
  const [wordRevealed, setWordRevealed] = useState(false);
  const [gameOverMessage, setGameOverMessage] = useState('');
  const [totalVotes, setTotalVotes] = useState(0);
  const [currentRevealName, setCurrentRevealName] = useState('');
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [roundResult, setRoundResult] = useState('');
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const myNameRef = useRef('');
  const roomCodeRef = useRef('');
  const myAvatarRef = useRef('🎮');
  const isJoinedRef = useRef(false); // ya está en la sala

  useEffect(() => {
    const socket = io(BACKEND_URL, { autoConnect: false });
    socketRef.current = socket;
    socket.connect();

    socket.on('player:joined', (data: {
      phase: string; players: PlayerInfo[];
      isMyTurn: boolean; myWord: string | null; isImpostor: boolean;
      currentRevealPlayerName: string;
    }) => {
      isJoinedRef.current = true;
      setPlayers(data.players);
      setCurrentRevealName(data.currentRevealPlayerName);

      if (data.phase === 'voting') setPhase('voting');
      else if (data.phase === 'waiting') setPhase('waiting_others');
      else if (data.phase === 'lobby') setPhase('waiting_others');
      else if (data.isMyTurn && data.myWord) {
        setMyWord(data.myWord); setIsImpostor(data.isImpostor); setPhase('my_turn');
      } else setPhase('waiting_turn');
    });

    // Nueva ronda — recibir palabra automáticamente sin volver a hacer login
    socket.on('game:new_round', (data: { players: PlayerInfo[] }) => {
      setPlayers(data.players);
      setMyVote(''); setWordRevealed(false);
      setRoundResult('');
      // Esperar a que el server mande player:your_turn o waiting_turn
      setPhase('waiting_turn');
    });

    socket.on('player:your_turn', (data: { myWord: string; isImpostor: boolean }) => {
      setMyWord(data.myWord); setIsImpostor(data.isImpostor);
      setWordRevealed(false); setPhase('my_turn');
    });

    socket.on('game:reveal_done', () => setPhase('waiting_others'));

    socket.on('game:voting_started', (data: { players: PlayerInfo[] }) => {
      setPlayers(data.players); setMyVote(''); setPhase('voting');
    });

    socket.on('game:votes_updated', (data: { votes: { voterName: string }[] }) => {
      setTotalVotes(data.votes.length);
    });

    socket.on('game:player_eliminated', (data: {
      eliminatedName: string; isImpostor: boolean; currentWord: string;
      gameOver: boolean; impostorWon: boolean; players: PlayerInfo[];
    }) => {
      setPlayers(data.players);

      if (data.eliminatedName === myNameRef.current) {
        setPhase('eliminated');
        return;
      }

      if (data.gameOver) {
        const msg = data.isImpostor
          ? `🎉 ¡Los inocentes ganaron! El impostor era ${data.eliminatedName}.`
          : `🦆🤙 El impostor ganó. Era ${data.eliminatedName} con la palabra "${data.currentWord}".`;
        setRoundResult(msg);
        setPhase('round_end'); // ronda terminada pero seguimos en la sala
        return;
      }

      setMyVote(''); setPhase('waiting_others');
    });

    socket.on('game:room_closed', () => {
      setGameOverMessage('El host cerró la sala.');
      setPhase('ended');
    });

    socket.on('error', (data: { message: string }) => setError(data.message));

    return () => { socket.disconnect(); };
  }, []);

  const handleJoin = () => {
    if (!roomCode.trim() || !myName.trim()) { setError('Ingresa el código y tu nombre'); return; }
    setError('');
    myNameRef.current = myName.trim();
    roomCodeRef.current = roomCode.trim().toUpperCase();
    myAvatarRef.current = myAvatar;
    socketRef.current?.emit('player:join', {
      code: roomCodeRef.current,
      playerName: myNameRef.current,
      avatar: myAvatar
    });
  };

  const handleWordSeen = () => setWordRevealed(true);

  const handleConfirmSeen = () => {
    socketRef.current?.emit('player:word_seen', { code: roomCodeRef.current, playerName: myNameRef.current });
    setPhase('waiting_others');
  };

  const handleVote = (targetName: string) => {
    setMyVote(targetName);
    socketRef.current?.emit('player:vote', { code: roomCodeRef.current, voterName: myNameRef.current, votedFor: targetName });
  };

  const handleLeave = () => {
    socketRef.current?.emit('player:leave', { code: roomCodeRef.current, playerName: myNameRef.current });
    socketRef.current?.disconnect();
    isJoinedRef.current = false;
    setPhase('join');
    setMyName(''); setMyVote(''); setWordRevealed(false);
    setRoundResult(''); setShowLeaveConfirm(false);
    // Reconectar socket para poder unirse de nuevo
    socketRef.current?.connect();
  };

  const activePlayers = players.filter(p => !p.isEliminated && p.name !== myNameRef.current);

  // ── Barra superior fija ───────────────────────────────────────────────────
  const TopBar = () => (
    <div className="fixed top-0 left-0 right-0 z-50 bg-slate-900/95 backdrop-blur-sm border-b border-white/10 px-4 py-2 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <span className="text-xl">{myAvatarRef.current}</span>
        <span className="text-white font-bold text-sm">{myNameRef.current}</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="bg-purple-700/60 px-3 py-1 rounded-lg">
          <span className="text-purple-200 text-xs font-mono font-bold tracking-widest">{roomCodeRef.current}</span>
        </div>
        <button onClick={() => setShowLeaveConfirm(true)}
          className="bg-red-500/30 hover:bg-red-500/50 text-red-300 text-xs px-2 py-1 rounded-lg transition">
          Salir
        </button>
      </div>

      {/* Modal confirmar salida */}
      {showLeaveConfirm && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-slate-800 rounded-2xl p-6 w-full max-w-xs text-center border border-white/20">
            <div className="text-4xl mb-3">🚪</div>
            <h3 className="text-white font-black text-xl mb-2">¿Salir del juego?</h3>
            <p className="text-white/60 text-sm mb-5">Tendrás que volver a ingresar tu nombre para entrar de nuevo.</p>
            <div className="flex gap-3">
              <button onClick={() => setShowLeaveConfirm(false)}
                className="flex-1 bg-white/10 text-white py-3 rounded-xl font-semibold hover:bg-white/20 transition">
                Cancelar
              </button>
              <button onClick={handleLeave}
                className="flex-1 bg-gradient-to-r from-red-500 to-rose-500 text-white py-3 rounded-xl font-semibold hover:shadow-lg transition">
                Salir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // ── JOIN ──────────────────────────────────────────────────────────────────
  if (phase === 'join') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
      <div className="bg-white/10 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/20 p-8 w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="text-5xl mb-3">🦆🤙</div>
          <h1 className="text-3xl font-black text-white mb-1">El Impostor</h1>
          <p className="text-white/60 text-sm">Únete desde tu celular</p>
        </div>
        <div className="space-y-4">
          {/* Avatar */}
          <div>
            <label className="block text-sm font-medium text-white/90 mb-2">Tu avatar</label>
            <button onClick={() => setShowAvatarPicker(!showAvatarPicker)}
              className="w-full bg-white/10 border border-white/20 rounded-xl py-3 text-center hover:bg-white/20 transition">
              <span className="text-4xl">{myAvatar}</span>
              <p className="text-white/60 text-xs mt-1">Toca para cambiar</p>
            </button>
            {showAvatarPicker && (
              <div className="mt-2 bg-white/10 backdrop-blur rounded-2xl p-3 border border-white/20">
                <div className="grid grid-cols-5 gap-2">
                  {AVATARS.map(emoji => (
                    <button key={emoji} onClick={() => { setMyAvatar(emoji); setShowAvatarPicker(false); }}
                      className={`text-2xl p-2 rounded-xl transition hover:bg-white/20 ${myAvatar === emoji ? 'bg-purple-500/50 scale-110' : ''}`}>
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-white/90 mb-2">Código de sala</label>
            <input type="text" value={roomCode} onChange={e => setRoomCode(e.target.value.toUpperCase())}
              onKeyPress={e => e.key === 'Enter' && handleJoin()}
              className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-purple-500 text-center text-2xl font-black tracking-widest uppercase"
              placeholder="XXXXXX" maxLength={6} />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/90 mb-2">Tu nombre</label>
            <input type="text" value={myName} onChange={e => setMyName(e.target.value)}
              onKeyPress={e => e.key === 'Enter' && handleJoin()}
              className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-purple-500"
              placeholder="Exactamente como en la lista" />
          </div>

          {error && <div className="bg-red-500/20 border border-red-400 text-red-300 px-4 py-3 rounded-xl text-sm text-center">{error}</div>}

          <button onClick={handleJoin} className="w-full bg-gradient-to-r from-purple-500 to-pink-500 text-white py-4 rounded-xl font-bold text-lg hover:shadow-lg transition transform hover:scale-[1.02] active:scale-[0.98]">
            Unirme {myAvatar}
          </button>
        </div>
        <p className="text-white/30 text-xs text-center mt-4">El código se llena automáticamente si entraste por QR</p>
      </div>
    </div>
  );

  // ── ESPERAR TURNO ─────────────────────────────────────────────────────────
  if (phase === 'waiting_turn') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4 pt-16">
      <TopBar />
      <div className="text-center">
        <div className="text-6xl mb-6">🦆</div>
        <h2 className="text-2xl font-black text-white mb-3">Espera tu turno</h2>
        <p className="text-white/60 mb-2">Ahora le toca a:</p>
        <p className="text-3xl font-black text-purple-400">{currentRevealName}</p>
        <div className="mt-6 flex justify-center gap-2">
          {[0,1,2].map(i => <div key={i} className="w-3 h-3 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: `${i*0.2}s` }}></div>)}
        </div>
      </div>
    </div>
  );

  // ── MI TURNO ──────────────────────────────────────────────────────────────
  if (phase === 'my_turn') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4 pt-16">
      <TopBar />
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="text-5xl mb-2">{myAvatarRef.current}</div>
          <h2 className="text-2xl font-black text-white">Tu turno, <span className="text-purple-400">{myNameRef.current}</span></h2>
          <p className="text-white/50 text-sm mt-1">Asegúrate de que nadie más vea tu pantalla</p>
        </div>
        {!wordRevealed ? (
          <button onClick={handleWordSeen} className="w-full bg-gradient-to-r from-purple-500 to-pink-500 text-white py-6 rounded-2xl font-bold text-xl hover:shadow-2xl transition transform hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-3">
            👁️ Ver mi palabra
          </button>
        ) : (
          <div className="space-y-4">
            <div className={`p-8 rounded-2xl shadow-2xl text-center ${isImpostor ? 'bg-gradient-to-br from-red-500 to-orange-500' : 'bg-gradient-to-br from-green-500 to-emerald-500'}`}>
              <p className="text-white/90 text-sm mb-3 font-medium">{isImpostor ? 'Eres el...' : 'Tu palabra es:'}</p>
              <p className="text-5xl font-black text-white drop-shadow-lg">{isImpostor ? '🦆🤙 IMPOSTOR' : myWord}</p>
              {isImpostor && <p className="text-white/80 text-sm mt-3">Intenta adivinar la palabra sin que te descubran</p>}
            </div>
            <button onClick={handleConfirmSeen} className="w-full bg-slate-800 hover:bg-slate-700 text-white py-5 rounded-2xl font-bold text-lg transition flex items-center justify-center gap-3 shadow-xl transform hover:scale-[1.02] active:scale-[0.98]">
              🤫 SHHHHH (Ya vi mi palabra)
            </button>
          </div>
        )}
      </div>
    </div>
  );

  // ── ESPERAR VOTACIÓN ──────────────────────────────────────────────────────
  if (phase === 'waiting_others') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4 pt-16">
      <TopBar />
      <div className="text-center">
        <div className="text-6xl mb-6">⏳</div>
        <h2 className="text-2xl font-black text-white mb-3">Esperando...</h2>
        <p className="text-white/60">El host abrirá la votación cuando estén listos</p>
        <div className="mt-6 flex justify-center gap-2">
          {[0,1,2].map(i => <div key={i} className="w-3 h-3 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: `${i*0.2}s` }}></div>)}
        </div>
      </div>
    </div>
  );

  // ── VOTACIÓN ──────────────────────────────────────────────────────────────
  if (phase === 'voting') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 p-4 pt-16">
      <TopBar />
      <div className="max-w-sm mx-auto pt-4">
        <div className="text-center mb-6">
          <div className="text-4xl mb-2">🗳️</div>
          <h2 className="text-2xl font-black text-white">¿Quién es el impostor?</h2>
          {totalVotes > 0 && <p className="text-purple-300 text-sm mt-2">Votos emitidos: {totalVotes}</p>}
        </div>

        {myVote && (
          <div className="mb-4 p-3 bg-green-500/20 border border-green-400 rounded-xl text-center">
            <p className="text-green-300 font-semibold">✅ Votaste por <strong>{myVote}</strong></p>
            <p className="text-green-400/70 text-xs">Puedes cambiar tu voto</p>
          </div>
        )}

        <div className="space-y-3">
          {activePlayers.map((player, i) => {
            const isSelected = myVote === player.name;
            return (
              <button key={i} onClick={() => handleVote(player.name)}
                className={`w-full p-4 rounded-2xl font-bold text-lg transition transform active:scale-[0.97] flex items-center gap-4 ${
                  isSelected ? 'bg-gradient-to-r from-red-500 to-rose-500 text-white shadow-lg shadow-red-500/40 scale-[1.02]'
                  : 'bg-white/10 text-white border border-white/20 hover:bg-white/20'
                }`}>
                <span className="text-3xl">{player.avatar || '🎮'}</span>
                <span className="flex-1 text-left">{player.name}</span>
                {isSelected && <span className="text-2xl">🎯</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  // ── FIN DE RONDA (pero sigo en sala) ─────────────────────────────────────
  if (phase === 'round_end') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4 pt-16">
      <TopBar />
      <div className="text-center max-w-sm w-full">
        <div className="text-6xl mb-4">🏁</div>
        <h2 className="text-2xl font-black text-white mb-4">Ronda terminada</h2>
        <div className="bg-white/10 border border-white/20 rounded-2xl p-5 mb-6">
          <p className="text-white font-semibold">{roundResult}</p>
        </div>
        <p className="text-white/50 text-sm">Esperando que el host inicie la siguiente ronda...</p>
        <div className="mt-4 flex justify-center gap-2">
          {[0,1,2].map(i => <div key={i} className="w-3 h-3 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: `${i*0.2}s` }}></div>)}
        </div>
      </div>
    </div>
  );

  // ── ELIMINADO ─────────────────────────────────────────────────────────────
  if (phase === 'eliminated') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-red-900 to-slate-900 flex items-center justify-center p-4 pt-16">
      <TopBar />
      <div className="text-center">
        <div className="text-7xl mb-4">💀</div>
        <h2 className="text-3xl font-black text-white mb-3">Fuiste eliminado</h2>
        <p className="text-white/60 text-lg mb-6">La partida continúa sin ti.</p>
        <p className="text-white/40 text-sm">Puedes observar el resto de la partida</p>
      </div>
    </div>
  );

  // ── SALA CERRADA ──────────────────────────────────────────────────────────
  if (phase === 'ended') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
      <div className="text-center max-w-sm">
        <div className="text-7xl mb-4">🏁</div>
        <h2 className="text-3xl font-black text-white mb-3">¡Juego Terminado!</h2>
        <p className="text-xl font-bold text-purple-300 mb-6">{gameOverMessage}</p>
        <button onClick={() => { setPhase('join'); setMyName(''); setMyVote(''); }}
          className="bg-gradient-to-r from-purple-500 to-pink-500 text-white px-8 py-4 rounded-xl font-bold text-lg hover:shadow-lg transition">
          Nueva partida
        </button>
      </div>
    </div>
  );

  return null;
}