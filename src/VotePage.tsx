import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

// IP dinámica — funciona desde cualquier red
const BACKEND_URL = `http://${window.location.hostname}:3001`;

interface PlayerInfo { name: string; isEliminated: boolean; }
type Phase = 'join' | 'waiting_connect' | 'waiting_turn' | 'my_turn' | 'waiting_others' | 'voting' | 'eliminated' | 'ended';

export default function VotePage() {
  const [phase, setPhase] = useState<Phase>('join');
  const [roomCode, setRoomCode] = useState('');
  const [myName, setMyName] = useState('');
  const [players, setPlayers] = useState<PlayerInfo[]>([]);
  const [myVote, setMyVote] = useState('');
  const [error, setError] = useState('');
  const [myWord, setMyWord] = useState('');
  const [isImpostor, setIsImpostor] = useState(false);
  const [wordRevealed, setWordRevealed] = useState(false);
  const [gameOverMessage, setGameOverMessage] = useState('');
  const [eliminatedInfo, setEliminatedInfo] = useState({ name: '', isImpostor: false, word: '' });
  const [totalVotes, setTotalVotes] = useState(0);
  const [currentRevealName, setCurrentRevealName] = useState('');

  const socketRef = useRef<Socket | null>(null);
  const myNameRef = useRef('');
  const roomCodeRef = useRef('');

  useEffect(() => {
    const socket = io(BACKEND_URL, { autoConnect: false });
    socketRef.current = socket;
    socket.connect();

    socket.on('player:joined', (data: {
      playerName: string; phase: string; players: PlayerInfo[];
      isMyTurn: boolean; myWord: string | null; isImpostor: boolean;
      currentRevealPlayerName: string;
    }) => {
      setPlayers(data.players);
      setCurrentRevealName(data.currentRevealPlayerName);

      if (data.phase === 'voting') {
        setPhase('voting');
      } else if (data.phase === 'waiting') {
        setPhase('waiting_others');
      } else if (data.isMyTurn && data.myWord) {
        setMyWord(data.myWord);
        setIsImpostor(data.isImpostor);
        setPhase('my_turn');
      } else {
        setPhase('waiting_turn');
      }
    });

    // Es mi turno de revelar
    socket.on('player:your_turn', (data: { myWord: string; isImpostor: boolean }) => {
      setMyWord(data.myWord);
      setIsImpostor(data.isImpostor);
      setWordRevealed(false);
      setPhase('my_turn');
    });

    // Todos revelaron
    socket.on('game:reveal_done', () => {
      setPhase('waiting_others');
    });

    // Votación abierta
    socket.on('game:voting_started', (data: { players: PlayerInfo[] }) => {
      setPlayers(data.players);
      setMyVote('');
      setPhase('voting');
    });

    // Actualización de votos
    socket.on('game:votes_updated', (data: { votes: { voterName: string }[] }) => {
      setTotalVotes(data.votes.length);
    });

    // Jugador eliminado
    socket.on('game:player_eliminated', (data: {
      eliminatedName: string; isImpostor: boolean; currentWord: string;
      gameOver: boolean; impostorWon: boolean; players: PlayerInfo[];
    }) => {
      setPlayers(data.players);
      setEliminatedInfo({ name: data.eliminatedName, isImpostor: data.isImpostor, word: data.currentWord });

      if (data.eliminatedName === myNameRef.current) {
        setPhase('eliminated');
        return;
      }

      if (data.gameOver) {
        setGameOverMessage(
          data.isImpostor
            ? `🎉 ¡Los inocentes ganaron! El impostor era ${data.eliminatedName}.`
            : `🦆🤙 El impostor ganó. Era ${data.eliminatedName} con la palabra "${data.currentWord}".`
        );
        setPhase('ended');
        return;
      }

      // Continúa el juego — esperar nueva votación
      setMyVote('');
      setPhase('waiting_others');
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
    socketRef.current?.emit('player:join', { code: roomCodeRef.current, playerName: myNameRef.current });
  };

  const handleWordSeen = () => {
    setWordRevealed(true);
  };

  const handleConfirmSeen = () => {
    socketRef.current?.emit('player:word_seen', { code: roomCodeRef.current, playerName: myNameRef.current });
    setPhase('waiting_others');
  };

  const handleVote = (targetName: string) => {
    setMyVote(targetName);
    socketRef.current?.emit('player:vote', { code: roomCodeRef.current, voterName: myNameRef.current, votedFor: targetName });
  };

  const activePlayers = players.filter(p => !p.isEliminated && p.name !== myNameRef.current);

  // ── JOIN ────────────────────────────────────────────────────────────────────
  if (phase === 'join') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
      <div className="bg-white/10 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/20 p-8 w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="text-6xl mb-4">🦆🤙</div>
          <h1 className="text-3xl font-black text-white mb-1">El Impostor</h1>
          <p className="text-white/60 text-sm">Únete desde tu celular</p>
        </div>
        <div className="space-y-4">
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
              placeholder="Exactamente como aparece en la lista" />
          </div>
          {error && <div className="bg-red-500/20 border border-red-400 text-red-300 px-4 py-3 rounded-xl text-sm text-center">{error}</div>}
          <button onClick={handleJoin} className="w-full bg-gradient-to-r from-purple-500 to-pink-500 text-white py-4 rounded-xl font-bold text-lg hover:shadow-lg transition transform hover:scale-[1.02] active:scale-[0.98]">
            Unirme 🎮
          </button>
        </div>
      </div>
    </div>
  );

  // ── ESPERANDO CONEXIÓN ──────────────────────────────────────────────────────
  if (phase === 'waiting_connect') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
      <div className="text-center">
        <div className="text-6xl mb-6 animate-bounce">⏳</div>
        <h2 className="text-3xl font-black text-white mb-3">¡Conectado!</h2>
        <p className="text-white/70 text-lg mb-1">Hola, <strong className="text-purple-400">{myNameRef.current}</strong></p>
        <p className="text-white/50 text-sm">Esperando que el juego comience...</p>
      </div>
    </div>
  );

  // ── ESPERANDO TU TURNO ──────────────────────────────────────────────────────
  if (phase === 'waiting_turn') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
      <div className="text-center">
        <div className="text-6xl mb-6">🦆</div>
        <h2 className="text-2xl font-black text-white mb-3">Espera tu turno</h2>
        <p className="text-white/60 mb-2">Ahora le toca a:</p>
        <p className="text-3xl font-black text-purple-400">{currentRevealName}</p>
        <div className="mt-6 flex justify-center gap-2">
          <div className="w-3 h-3 bg-purple-400 rounded-full animate-bounce"></div>
          <div className="w-3 h-3 bg-pink-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
          <div className="w-3 h-3 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }}></div>
        </div>
      </div>
    </div>
  );

  // ── MI TURNO — VER PALABRA ──────────────────────────────────────────────────
  if (phase === 'my_turn') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="text-5xl mb-3">🦆🤙</div>
          <h2 className="text-2xl font-black text-white">Tu turno, <span className="text-purple-400">{myNameRef.current}</span></h2>
          <p className="text-white/50 text-sm mt-1">Asegúrate de que nadie más vea tu pantalla</p>
        </div>

        {!wordRevealed ? (
          <button onClick={handleWordSeen}
            className="w-full bg-gradient-to-r from-purple-500 to-pink-500 text-white py-6 rounded-2xl font-bold text-xl hover:shadow-2xl transition transform hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-3">
            👁️ Ver mi palabra
          </button>
        ) : (
          <div className="space-y-4">
            <div className={`p-8 rounded-2xl shadow-2xl text-center ${isImpostor ? 'bg-gradient-to-br from-red-500 to-orange-500' : 'bg-gradient-to-br from-green-500 to-emerald-500'}`}>
              <p className="text-white/90 text-sm mb-3 font-medium">{isImpostor ? 'Eres el...' : 'Tu palabra es:'}</p>
              <p className="text-5xl font-black text-white drop-shadow-lg">
                {isImpostor ? '🦆🤙 IMPOSTOR' : myWord}
              </p>
              {isImpostor && <p className="text-white/80 text-sm mt-3">Intenta adivinar la palabra sin que te descubran</p>}
            </div>
            <button onClick={handleConfirmSeen}
              className="w-full bg-slate-800 hover:bg-slate-700 text-white py-5 rounded-2xl font-bold text-lg transition flex items-center justify-center gap-3 shadow-xl transform hover:scale-[1.02] active:scale-[0.98]">
              🤫 SHHHHH (Ya vi mi palabra)
            </button>
          </div>
        )}
      </div>
    </div>
  );

  // ── ESPERANDO A LOS DEMÁS ───────────────────────────────────────────────────
  if (phase === 'waiting_others') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
      <div className="text-center">
        <div className="text-6xl mb-6">⏳</div>
        <h2 className="text-2xl font-black text-white mb-3">Esperando...</h2>
        <p className="text-white/60">El host abrirá la votación cuando estén listos</p>
        <div className="mt-6 flex justify-center gap-2">
          <div className="w-3 h-3 bg-purple-400 rounded-full animate-bounce"></div>
          <div className="w-3 h-3 bg-pink-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
          <div className="w-3 h-3 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }}></div>
        </div>
      </div>
    </div>
  );

  // ── VOTACIÓN ────────────────────────────────────────────────────────────────
  if (phase === 'voting') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 p-4">
      <div className="max-w-sm mx-auto pt-8">
        <div className="text-center mb-6">
          <div className="text-4xl mb-2">🗳️</div>
          <h2 className="text-2xl font-black text-white">¿Quién es el impostor?</h2>
          <p className="text-white/60 text-sm mt-1">Vota por el sospechoso</p>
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
                className={`w-full p-5 rounded-2xl font-bold text-lg transition transform active:scale-[0.97] flex items-center gap-4 ${
                  isSelected ? 'bg-gradient-to-r from-red-500 to-rose-500 text-white shadow-lg shadow-red-500/40 scale-[1.02]'
                  : 'bg-white/10 text-white border border-white/20 hover:bg-white/20'
                }`}>
                <div className={`w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 font-black text-xl ${isSelected ? 'bg-white/30' : 'bg-white/20'}`}>
                  {i + 1}
                </div>
                <span className="flex-1 text-left">{player.name}</span>
                {isSelected && <span className="text-2xl">🎯</span>}
              </button>
            );
          })}
        </div>
        {activePlayers.length === 0 && <div className="text-center text-white/50 py-8">No hay jugadores para votar</div>}
      </div>
    </div>
  );

  // ── ELIMINADO ───────────────────────────────────────────────────────────────
  if (phase === 'eliminated') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-red-900 to-slate-900 flex items-center justify-center p-4">
      <div className="text-center">
        <div className="text-7xl mb-4">💀</div>
        <h2 className="text-3xl font-black text-white mb-3">Fuiste eliminado</h2>
        <p className="text-white/60 text-lg">La partida continúa sin ti.</p>
      </div>
    </div>
  );

  // ── FIN DEL JUEGO ───────────────────────────────────────────────────────────
  if (phase === 'ended') return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
      <div className="text-center max-w-sm">
        <div className="text-7xl mb-4">🏁</div>
        <h2 className="text-3xl font-black text-white mb-3">¡Juego Terminado!</h2>
        <p className="text-xl font-bold text-purple-300 mb-6">{gameOverMessage}</p>
        <button onClick={() => { setPhase('join'); setMyVote(''); setRoomCode(''); setMyName(''); }}
          className="bg-gradient-to-r from-purple-500 to-pink-500 text-white px-8 py-4 rounded-xl font-bold text-lg hover:shadow-lg transition">
          Nueva partida
        </button>
      </div>
    </div>
  );

  return null;
}