import React, { useState, useEffect, useRef } from 'react';
import { Users, Plus, Trash2, Play, Eye, EyeOff, RotateCcw, LogOut, Shuffle, Lock, Wifi, Copy, Check } from 'lucide-react';
import { io, Socket } from 'socket.io-client';
import { QRCodeSVG } from 'qrcode.react';
import './styles/ImpostorGame.css';

const BACKEND_URL = `http://${window.location.hostname}:3001`;

interface User { password: string; wordPool: string[]; }
interface Player { name: string; revealed: boolean; avatar: string; }
interface CurrentUser { username: string; wordPool: string[]; }
interface VoteCount { [playerName: string]: number; }

function pickRandom<T>(arr: T[]): T { return arr[Math.floor(Math.random() * arr.length)]; }

function speak(texts: string | string[], rate = 0.75, pitch = 0.5) {
  window.speechSynthesis.cancel();
  const text = Array.isArray(texts) ? pickRandom(texts) : texts;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'es-ES'; u.rate = rate; u.pitch = pitch; u.volume = 1;
  window.speechSynthesis.speak(u);
}

const FRASES = {
  inocentesGanan: ['ganamos pipol', '¿sale otra?', 'gaaaaaaaaa'],
  impostorGana: ['SUS', 'fue ps', 'tamare mano'],
  sena: ['Mayonaka es bodrio', 'Seña perdió otra vez, qué sorpresa.', 'el bruto en diamante'],
  senaGana: ['Mayonaka es bodrio aunque Seña haya ganado.', 'Increíble. Seña ganó. El mundo se acaba.'],
  freddy: ['F uno', 'cuidado chicos creara una bomba'],
  bruno: ['no nuno, no pondremos melancoly hill'],
  jhonny: ['esto lo hago por los momos'],
};

export default function ImpostorGame() {
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [users, setUsers] = useState<Record<string, User>>({});
  const [showLogin, setShowLogin] = useState(true);
  const [gameState, setGameState] = useState<'setup' | 'revealing' | 'playing' | 'ended'>('setup');
  const [players, setPlayers] = useState<Player[]>([]);
  const [selectedWord, setSelectedWord] = useState('');
  const [impostorIndex, setImpostorIndex] = useState(-1);
  const [eliminatedPlayers, setEliminatedPlayers] = useState<number[]>([]);
  const [showWords, setShowWords] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const [roomCode, setRoomCode] = useState('');
  const [voteCounts, setVoteCounts] = useState<VoteCount>({});
  const [allVoted, setAllVoted] = useState(false);
  const [connectedPlayers, setConnectedPlayers] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [revealStatus, setRevealStatus] = useState({ name: '', index: 0, total: 0 });
  const [revealDone, setRevealDone] = useState(false);

  const recentImpostorsRef = useRef<string[]>([]);
  const recentWordsRef = useRef<string[]>([]);

  const mobileUrl = `http://${window.location.hostname}:5173/vote`;

  useEffect(() => {
    const saved = localStorage.getItem('impostorUsers');
    if (saved) setUsers(JSON.parse(saved));
  }, []);

  // ─── Socket ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const socket = io(BACKEND_URL, { autoConnect: false });
    socketRef.current = socket;
    socket.connect();

    socket.on('host:room_created', (data: { code: string }) => setRoomCode(data.code));

    socket.on('host:player_connected', (data: { connectedCount: number }) => {
      setConnectedPlayers(data.connectedCount);
    });

    socket.on('host:next_reveal', (data: { playerName: string; index: number; total: number }) => {
      setRevealStatus({ name: data.playerName, index: data.index, total: data.total });
    });

    socket.on('host:reveal_done', () => setRevealDone(true));

    socket.on('game:votes_updated', (data: { voteCounts: VoteCount }) => {
      setVoteCounts(data.voteCounts); setAllVoted(false);
    });

    socket.on('game:all_voted', (data: { voteCounts: VoteCount }) => {
      setVoteCounts(data.voteCounts); setAllVoted(true);
    });

    // Jugador actualiza su avatar
    socket.on('host:avatar_updated', (data: { playerName: string; avatar: string }) => {
      setPlayers(prev => prev.map(p => p.name === data.playerName ? { ...p, avatar: data.avatar } : p));
    });

    return () => { socket.disconnect(); };
  }, []);

  const saveUsers = (newUsers: Record<string, User>) => {
    localStorage.setItem('impostorUsers', JSON.stringify(newUsers));
    setUsers(newUsers);
  };

  // ─── Crear sala persistente al hacer login ────────────────────────────────
  const createPersistentRoom = (playerList: Player[]) => {
    if (socketRef.current) {
      socketRef.current.emit('host:create_persistent_room', {
        players: playerList.map(p => ({ name: p.name, avatar: p.avatar || '🎮' })),
      });
    }
  };

  const handleLogout = () => {
    if (roomCode && socketRef.current) socketRef.current.emit('host:close_room', { code: roomCode });
    setRoomCode(''); setCurrentUser(null); setShowLogin(true);
    setGameState('setup'); setPlayers([]); setSelectedWord('');
    setImpostorIndex(-1); setEliminatedPlayers([]);
    setVoteCounts({}); setAllVoted(false); setConnectedPlayers(0); setRevealDone(false);
    recentImpostorsRef.current = []; recentWordsRef.current = [];
  };

  const copyCode = () => {
    navigator.clipboard.writeText(roomCode);
    setCopiedCode(true); setTimeout(() => setCopiedCode(false), 2000);
  };

  // ─── INICIAR JUEGO ─────────────────────────────────────────────────────────
  const startGame = () => {
    if (players.length < 3) { alert('Se necesitan al menos 3 jugadores'); return; }
    if (!currentUser || currentUser.wordPool.length === 0) { alert('Debes tener palabras en tu pool'); return; }

    let availableWords = currentUser.wordPool.filter(w => !recentWordsRef.current.includes(w));
    if (availableWords.length === 0) availableWords = currentUser.wordPool.filter(w => w !== recentWordsRef.current[0]);
    if (availableWords.length === 0) availableWords = [...currentUser.wordPool];
    const randomWord = availableWords[Math.floor(Math.random() * availableWords.length)];

    let availablePlayers = players.filter(p => !recentImpostorsRef.current.includes(p.name));
    if (availablePlayers.length === 0) availablePlayers = players.filter(p => p.name !== recentImpostorsRef.current[0]);
    if (availablePlayers.length === 0) availablePlayers = [...players];
    const impostorName = availablePlayers[Math.floor(Math.random() * availablePlayers.length)].name;

    recentWordsRef.current = [randomWord, ...recentWordsRef.current].slice(0, 2);
    recentImpostorsRef.current = [impostorName, ...recentImpostorsRef.current].slice(0, 2);

    const shuffled = [...players].sort(() => Math.random() - 0.5);
    const impostorIdx = shuffled.findIndex(p => p.name === impostorName);

    setSelectedWord(randomWord); setImpostorIndex(impostorIdx);
    setPlayers(shuffled); setGameState('revealing');
    setEliminatedPlayers([]); setVoteCounts({}); setAllVoted(false);
    setConnectedPlayers(0); setRevealDone(false);
    setRevealStatus({ name: shuffled[0].name, index: 0, total: shuffled.length });

    // Iniciar nueva ronda en sala persistente (mismo código)
    if (socketRef.current) {
      socketRef.current.emit('host:start_round', {
        code: roomCode,
        players: shuffled.map(p => ({ name: p.name, avatar: p.avatar || '🎮' })),
        impostorName,
        currentWord: randomWord
      });
    }
  };

  const startVoting = () => {
    if (roomCode && socketRef.current) socketRef.current.emit('host:start_voting', { code: roomCode });
    setVoteCounts({}); setAllVoted(false);
  };

  const eliminatePlayer = (index: number) => {
    const playerName = players[index].name;
    const newEliminated = [...eliminatedPlayers, index];
    setEliminatedPlayers(newEliminated);

    if (roomCode && socketRef.current) socketRef.current.emit('host:eliminate_player', { code: roomCode, playerName });

    const isImpostor = index === impostorIndex;
    const activePlayers = players.filter((_, i) => !newEliminated.includes(i));
    const gameOver = isImpostor || activePlayers.length <= 2;
    const lowerName = playerName.toLowerCase();

    if (lowerName === 'seña' || lowerName === 'zeña') {
      speak(isImpostor ? FRASES.senaGana : FRASES.sena, 0.7, 0.3);
    } else if (lowerName === 'freddy' && !isImpostor) {
      speak(FRASES.freddy, 0.75, 0.5);
    } else if (lowerName === 'bruno' && !isImpostor) {
      speak(FRASES.bruno, 0.75, 0.5);
    } else if (lowerName === 'jhonny' && !isImpostor) {
      speak(FRASES.jhonny, 0.75, 0.5);
    } else if (isImpostor) {
      speak(FRASES.inocentesGanan, 0.75, 0.5);
    } else if (gameOver) {
      speak(FRASES.impostorGana, 0.75, 0.3);
    }

    setVoteCounts({}); setAllVoted(false);
    if (gameOver) setGameState('ended');
  };

  const eliminateMostVoted = () => {
    if (Object.keys(voteCounts).length === 0) return;
    const maxVotes = Math.max(...Object.values(voteCounts));
    const candidates = Object.entries(voteCounts).filter(([, v]) => v === maxVotes).map(([k]) => k);
    if (candidates.length > 1) { alert(`Empate entre: ${candidates.join(' y ')}. Elimina manualmente.`); return; }
    const idx = players.findIndex(p => p.name === candidates[0]);
    if (idx !== -1) eliminatePlayer(idx);
  };

  // ══════════════════════════════════════════════════════════════════════════
  // PANTALLAS
  // ══════════════════════════════════════════════════════════════════════════

  const LoginScreen = () => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [isRegister, setIsRegister] = useState(false);

    const handleSubmit = () => {
      if (!username.trim() || !password.trim()) { alert('Completa todos los campos'); return; }
      if (isRegister) {
        if (users[username]) { alert('Usuario ya existe'); return; }
        const newUsers = { ...users, [username]: { password, wordPool: ['Perro', 'Gato', 'Casa', 'Árbol', 'Coche'] } };
        saveUsers(newUsers);
        setCurrentUser({ username, wordPool: newUsers[username].wordPool });
        setShowLogin(false);
      } else {
        if (!users[username] || users[username].password !== password) { alert('Credenciales incorrectas'); return; }
        setCurrentUser({ username, wordPool: users[username].wordPool });
        setShowLogin(false);
      }
    };

    return (
      <div className="min-h-screen relative overflow-hidden bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-purple-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 animate-blob"></div>
          <div className="absolute top-1/3 right-1/4 w-96 h-96 bg-blue-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 animate-blob animation-delay-2000"></div>
        </div>
        <div className="relative bg-white/10 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/20 p-8 w-full max-w-md">
          <div className="text-center mb-8">
            <div className="text-6xl mb-4">🦆🤙</div>
            <h1 className="text-4xl font-bold bg-gradient-to-r from-purple-400 via-pink-400 to-purple-400 bg-clip-text text-transparent mb-2">El Impostor</h1>
            <p className="text-white/70 text-sm">{isRegister ? 'Crea tu cuenta' : 'Ingresa para jugar'}</p>
          </div>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-white/90 mb-2">Usuario</label>
              <input type="text" value={username} onChange={e => setUsername(e.target.value)} onKeyPress={e => e.key === 'Enter' && handleSubmit()}
                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-purple-500 transition" placeholder="Tu usuario" />
            </div>
            <div>
              <label className="block text-sm font-medium text-white/90 mb-2">Contraseña</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-white/40" size={20} />
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} onKeyPress={e => e.key === 'Enter' && handleSubmit()}
                  className="w-full pl-11 pr-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-purple-500 transition" placeholder="••••••••" />
              </div>
            </div>
            <button onClick={handleSubmit} className="w-full bg-gradient-to-r from-purple-500 to-pink-500 text-white py-3 rounded-xl font-semibold hover:shadow-lg transition transform hover:scale-[1.02] active:scale-[0.98]">
              {isRegister ? 'Registrarse' : 'Iniciar Sesión'}
            </button>
          </div>
          <button onClick={() => setIsRegister(!isRegister)} className="w-full mt-6 text-white/70 hover:text-white transition text-sm">
            {isRegister ? '¿Ya tienes cuenta? Inicia sesión' : '¿No tienes cuenta? Regístrate'}
          </button>
        </div>
      </div>
    );
  };

  const WordPoolManager = () => {
    const [newWord, setNewWord] = useState('');
    const addWord = () => {
      if (!newWord.trim() || !currentUser) return;
      if (currentUser.wordPool.map(w => w.toLowerCase()).includes(newWord.trim().toLowerCase())) { alert('Ya existe'); return; }
      const updatedPool = [...currentUser.wordPool, newWord.trim()];
      const newUsers = { ...users, [currentUser.username]: { ...users[currentUser.username], wordPool: updatedPool } };
      saveUsers(newUsers); setCurrentUser({ ...currentUser, wordPool: updatedPool }); setNewWord('');
    };
    const removeWord = (i: number) => {
      if (!currentUser) return;
      const updatedPool = currentUser.wordPool.filter((_, idx) => idx !== i);
      const newUsers = { ...users, [currentUser.username]: { ...users[currentUser.username], wordPool: updatedPool } };
      saveUsers(newUsers); setCurrentUser({ ...currentUser, wordPool: updatedPool });
    };
    const clearAll = () => {
      if (!currentUser || !window.confirm(`¿Borrar todas las ${currentUser.wordPool.length} palabras?`)) return;
      const newUsers = { ...users, [currentUser.username]: { ...users[currentUser.username], wordPool: [] } };
      saveUsers(newUsers); setCurrentUser({ ...currentUser, wordPool: [] }); recentWordsRef.current = [];
    };
    if (!currentUser) return null;
    return (
      <div className="bg-white/95 rounded-2xl shadow-xl p-6 border border-purple-100 h-full flex flex-col">
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-2xl font-bold text-gray-800 flex items-center gap-2"><span className="text-3xl">📝</span> Pool de Palabras</h3>
          <div className="flex gap-2">
            <button onClick={() => setShowWords(!showWords)} className="text-sm bg-purple-100 text-purple-700 px-4 py-2 rounded-xl hover:bg-purple-200 transition flex items-center gap-2 font-medium">
              {showWords ? <EyeOff size={16} /> : <Eye size={16} />}{showWords ? 'Ocultar' : 'Mostrar'}
            </button>
            {currentUser.wordPool.length > 0 && (
              <button onClick={clearAll} className="text-sm bg-red-100 text-red-600 px-3 py-2 rounded-xl hover:bg-red-200 transition flex items-center gap-1 font-medium">
                <Trash2 size={15} /> Borrar todo
              </button>
            )}
          </div>
        </div>
        <div className="flex gap-2 mb-5">
          <input type="text" value={newWord} onChange={e => setNewWord(e.target.value)} onKeyPress={e => e.key === 'Enter' && addWord()}
            placeholder="Agrega una palabra..." className="flex-1 px-4 py-3 border-2 border-purple-200 rounded-xl focus:outline-none focus:border-purple-500 transition" />
          <button onClick={addWord} className="bg-gradient-to-r from-green-500 to-emerald-500 text-white px-5 py-3 rounded-xl hover:shadow-lg transition transform hover:scale-105 active:scale-95"><Plus size={22} /></button>
        </div>
        <div className="flex-1 grid grid-cols-1 gap-3 overflow-y-auto pr-2 custom-scrollbar">
          {currentUser.wordPool.map((word, i) => (
            <div key={i} className="group flex items-center justify-between bg-gradient-to-r from-purple-50 to-pink-50 px-4 py-3 rounded-xl border border-purple-100 hover:border-purple-300 transition hover:shadow-md">
              <span className="font-medium text-gray-700">{showWords ? word : '••••••'}</span>
              <button onClick={() => removeWord(i)} className="text-red-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition"><Trash2 size={18} /></button>
            </div>
          ))}
          {currentUser.wordPool.length === 0 && <div className="text-center py-8 text-gray-400"><p>No tienes palabras aún.</p></div>}
        </div>
      </div>
    );
  };

  const SetupScreen = () => {
    const [playerName, setPlayerName] = useState('');
    const addPlayer = () => {
      if (!playerName.trim()) return;
      if (players.some(p => p.name.toLowerCase() === playerName.trim().toLowerCase())) { alert('Jugador ya existe'); return; }
      const newPlayers = [...players, { name: playerName.trim(), revealed: false, avatar: '🎮' }];
      setPlayers(newPlayers);
      setPlayerName('');
      // Actualizar sala persistente con nuevo jugador
      if (roomCode && socketRef.current) {
        socketRef.current.emit('host:update_players', {
          code: roomCode,
          players: newPlayers.map(p => ({ name: p.name, avatar: p.avatar }))
        });
      }
    };
    const removePlayer = (i: number) => {
      const newPlayers = players.filter((_, idx) => idx !== i);
      setPlayers(newPlayers);
      if (roomCode && socketRef.current) {
        socketRef.current.emit('host:update_players', {
          code: roomCode,
          players: newPlayers.map(p => ({ name: p.name, avatar: p.avatar }))
        });
      }
    };
    const clearAll = () => {
      if (!window.confirm(`¿Borrar los ${players.length} jugadores?`)) return;
      setPlayers([]); recentImpostorsRef.current = [];
    };

    return (
      <div className="space-y-6 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <WordPoolManager />

          {/* Panel jugadores */}
          <div className="bg-white/95 rounded-2xl shadow-xl p-6 border border-blue-100">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                <Users size={28} className="text-blue-600" /> Jugadores <span className="text-lg font-normal text-gray-500">({players.length})</span>
              </h3>
              <div className="flex gap-2">
                {players.length > 0 && (
                  <>
                    <button onClick={() => setPlayers([...players].sort(() => Math.random() - 0.5))}
                      className="bg-gradient-to-r from-orange-500 to-amber-500 text-white px-3 py-2 rounded-xl hover:shadow-lg transition flex items-center gap-1 transform hover:scale-105 active:scale-95">
                      <Shuffle size={16} /><span className="font-medium text-sm">Mezclar</span>
                    </button>
                    <button onClick={clearAll} className="bg-red-100 text-red-600 px-2 py-2 rounded-xl hover:bg-red-200 transition flex items-center gap-1 font-medium text-sm">
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="flex gap-2 mb-5">
              <input type="text" value={playerName} onChange={e => setPlayerName(e.target.value)} onKeyPress={e => e.key === 'Enter' && addPlayer()}
                placeholder="Nombre del jugador..." className="flex-1 px-4 py-3 border-2 border-blue-200 rounded-xl focus:outline-none focus:border-blue-500 transition text-sm" />
              <button onClick={addPlayer} className="bg-gradient-to-r from-blue-500 to-cyan-500 text-white px-4 py-3 rounded-xl hover:shadow-lg transition transform hover:scale-105 active:scale-95"><Plus size={20} /></button>
            </div>
            <div className="space-y-2 max-h-[350px] overflow-y-auto pr-1 custom-scrollbar">
              {players.map((player, i) => (
                <div key={i} className="group flex items-center justify-between bg-gradient-to-r from-blue-50 to-cyan-50 px-4 py-3 rounded-xl border border-blue-100 hover:border-blue-300 transition hover:shadow-md">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{player.avatar || '🎮'}</span>
                    <span className="font-semibold text-gray-800">{player.name}</span>
                  </div>
                  <button onClick={() => removePlayer(i)} className="text-red-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition"><Trash2 size={16} /></button>
                </div>
              ))}
              {players.length === 0 && <div className="text-center py-8 text-gray-400"><Users size={40} className="mx-auto mb-2 opacity-30" /><p className="text-sm">Agrega jugadores</p></div>}
            </div>
          </div>

          {/* Panel QR */}
          <div className="bg-white/95 rounded-2xl shadow-xl p-6 border border-green-100 flex flex-col items-center justify-center">
            <h3 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
              <Wifi size={22} className="text-green-600" /> Unirse al juego
            </h3>
            {roomCode ? (
              <>
                <div className="bg-white p-3 rounded-2xl shadow-md border-2 border-purple-200 mb-4">
                  <QRCodeSVG value={`${mobileUrl}?code=${roomCode}`} size={160} fgColor="#7c3aed" />
                </div>
                <p className="text-xs text-gray-500 mb-2 text-center">Escanea el QR o entra a:</p>
                <p className="text-xs font-mono text-blue-600 text-center mb-3 break-all">{mobileUrl}</p>
                <div className="flex items-center gap-2">
                  <div className="bg-purple-100 px-4 py-2 rounded-xl">
                    <span className="text-2xl font-black text-purple-700 tracking-widest">{roomCode}</span>
                  </div>
                  <button onClick={copyCode} className="bg-gray-100 hover:bg-gray-200 p-2 rounded-xl transition">
                    {copiedCode ? <Check size={18} className="text-green-600" /> : <Copy size={18} className="text-gray-600" />}
                  </button>
                </div>
                <p className="text-xs text-gray-400 mt-3 text-center">📱 {connectedPlayers}/{players.length} conectados</p>
                <p className="text-xs text-green-600 mt-1 font-medium text-center">✅ Este código se mantiene en todas las rondas</p>
              </>
            ) : (
              <div className="text-center text-gray-400">
                <div className="text-4xl mb-2">⏳</div>
                <p className="text-sm">Conectando al servidor...</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // ─── REVEALING SCREEN ──────────────────────────────────────────────────────
  const RevealScreen = () => (
    <div className="max-w-2xl mx-auto">
      <div className="bg-white/95 rounded-2xl shadow-xl p-8 border border-purple-100 text-center">
        <div className="text-7xl mb-4">🦆🤙</div>
        <h2 className="text-3xl font-bold mb-2 bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent">Fase de Revelación</h2>
        <p className="text-gray-600 mb-6">Los jugadores están viendo su palabra en sus celulares</p>

        <div className="bg-purple-50 border-2 border-purple-200 rounded-2xl p-5 mb-6">
          <p className="text-sm text-purple-600 mb-2 font-medium">Escanea el QR o entra a:</p>
          <p className="text-blue-600 font-mono text-xs mb-3">{mobileUrl}</p>
          <div className="flex items-center justify-center gap-3 mb-3">
            <div className="bg-white p-2 rounded-xl shadow border border-purple-200">
              <QRCodeSVG value={`${mobileUrl}?code=${roomCode}`} size={100} fgColor="#7c3aed" />
            </div>
            <div>
              <div className="bg-white border-2 border-purple-300 px-5 py-2 rounded-xl mb-2">
                <span className="text-2xl font-black text-purple-700 tracking-widest">{roomCode}</span>
              </div>
              <button onClick={copyCode} className="bg-purple-100 hover:bg-purple-200 px-3 py-1 rounded-lg transition text-sm flex items-center gap-1 text-purple-700 mx-auto">
                {copiedCode ? <Check size={14} /> : <Copy size={14} />} Copiar
              </button>
            </div>
          </div>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-4">
          {revealDone ? (
            <p className="text-green-700 font-bold text-lg">✅ ¡Todos revelaron su palabra!</p>
          ) : (
            <>
              <p className="text-blue-800 font-bold mb-1">Revelando: <span className="text-purple-700">{revealStatus.name}</span></p>
              <p className="text-blue-600 text-sm">Jugador {revealStatus.index + 1} de {revealStatus.total}</p>
              <div className="mt-3 bg-blue-200 rounded-full h-3">
                <div className="bg-gradient-to-r from-purple-500 to-pink-500 h-3 rounded-full transition-all"
                  style={{ width: `${revealStatus.total > 0 ? (revealStatus.index / revealStatus.total) * 100 : 0}%` }}></div>
              </div>
            </>
          )}
        </div>

        <div className="text-sm text-gray-500 mb-4">📱 {connectedPlayers}/{players.length} jugadores conectados</div>

        {revealDone && (
          <button onClick={() => { startVoting(); setGameState('playing'); }}
            className="w-full bg-gradient-to-r from-purple-600 to-pink-600 text-white py-4 rounded-xl font-bold text-lg hover:shadow-lg transition transform hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2">
            🗳️ Abrir Votación
          </button>
        )}
      </div>
    </div>
  );

  // ─── PLAYING SCREEN ────────────────────────────────────────────────────────
  const PlayingScreen = () => {
    const activePlayers = players.filter((_, i) => !eliminatedPlayers.includes(i));
    const totalActive = activePlayers.length;
    const totalVotes = Object.values(voteCounts).reduce((a, b) => a + b, 0);
    const maxVotes = Math.max(0, ...Object.values(voteCounts));
    const mostVoted = maxVotes > 0 ? Object.entries(voteCounts).filter(([, v]) => v === maxVotes).map(([k]) => k) : [];
    const hasTie = mostVoted.length > 1;

    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="bg-white/95 rounded-2xl shadow-xl p-4 border border-green-100">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <Wifi size={18} className="text-green-600" />
              <span className="text-xs text-gray-500 font-mono">{mobileUrl}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="bg-white p-1 rounded-lg border border-purple-200">
                <QRCodeSVG value={`${mobileUrl}?code=${roomCode}`} size={48} fgColor="#7c3aed" />
              </div>
              <div className="bg-purple-100 px-3 py-1 rounded-xl">
                <span className="text-lg font-black text-purple-700 tracking-widest">{roomCode}</span>
              </div>
              <button onClick={copyCode} className="bg-gray-100 hover:bg-gray-200 p-2 rounded-xl transition">
                {copiedCode ? <Check size={16} className="text-green-600" /> : <Copy size={16} className="text-gray-600" />}
              </button>
              <span className="text-sm text-gray-500">📱 {connectedPlayers}/{totalActive}</span>
            </div>
          </div>
        </div>

        <div className="bg-white/95 rounded-2xl shadow-xl p-8 border border-orange-100">
          <h3 className="text-3xl font-bold mb-4 text-center bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent">🗳️ Votación</h3>

          <div className="flex gap-3 mb-6 flex-wrap">
            <button onClick={startVoting} className="flex-1 bg-gradient-to-r from-indigo-500 to-purple-500 text-white px-6 py-3 rounded-xl font-bold hover:shadow-lg transition transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2">
              🔄 Nueva votación
            </button>
            {allVoted && !hasTie && mostVoted.length === 1 && (
              <button onClick={eliminateMostVoted} className="flex-1 bg-gradient-to-r from-red-500 to-rose-500 text-white px-6 py-3 rounded-xl font-bold hover:shadow-lg transition transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2">
                ⚡ Eliminar a {mostVoted[0]}
              </button>
            )}
          </div>

          {totalVotes > 0 && (
            <div className={`mb-4 p-4 rounded-xl border ${allVoted ? 'bg-green-50 border-green-300' : 'bg-blue-50 border-blue-200'}`}>
              <p className={`font-bold text-center mb-1 ${allVoted ? 'text-green-800' : 'text-blue-800'}`}>
                {allVoted ? '✅ ¡Todos votaron!' : `Votos: ${totalVotes} / ${totalActive}`}
              </p>
              {hasTie && allVoted && <p className="text-orange-700 text-sm text-center font-semibold">⚠️ Empate — elimina manualmente</p>}
            </div>
          )}

          <div className="space-y-4">
            {players.map((player, index) => {
              const isEliminated = eliminatedPlayers.includes(index);
              const votes = voteCounts[player.name] || 0;
              const isLeader = mostVoted.includes(player.name) && votes > 0;
              const votePercent = Object.values(voteCounts).reduce((a, b) => a + b, 0) > 0
                ? Math.round((votes / Object.values(voteCounts).reduce((a, b) => a + b, 0)) * 100) : 0;

              return (
                <div key={index} className={`flex items-center justify-between p-5 rounded-xl transition-all ${
                  isEliminated ? 'bg-gray-100 opacity-40 border border-gray-200'
                  : isLeader ? 'bg-gradient-to-r from-red-50 to-orange-50 border-2 border-red-300 shadow-md'
                  : 'bg-gradient-to-r from-blue-50 to-purple-50 border-2 border-blue-200 hover:border-blue-400 hover:shadow-lg'
                }`}>
                  <div className="flex items-center gap-4 flex-1">
                    <div className="text-3xl">{player.avatar || '🎮'}</div>
                    <div className="flex-1 min-w-0">
                      <span className="font-bold text-gray-800 text-lg block">{player.name}</span>
                      {isEliminated && <span className="text-sm text-gray-500">Eliminado ❌</span>}
                      {!isEliminated && votes > 0 && (
                        <div className="mt-1 flex items-center gap-2">
                          <div className="flex-1 bg-gray-200 rounded-full h-2">
                            <div className="bg-gradient-to-r from-red-400 to-orange-400 h-2 rounded-full transition-all" style={{ width: `${votePercent}%` }}></div>
                          </div>
                          <span className="text-xs font-bold text-red-600 whitespace-nowrap">{votes} voto{votes !== 1 ? 's' : ''}</span>
                        </div>
                      )}
                    </div>
                  </div>
                  {!isEliminated && (
                    <button onClick={() => eliminatePlayer(index)} className="bg-gradient-to-r from-red-500 to-rose-500 text-white px-5 py-3 rounded-xl hover:shadow-lg transition font-semibold transform hover:scale-105 active:scale-95 ml-3 flex-shrink-0">
                      Eliminar
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // ─── END SCREEN ────────────────────────────────────────────────────────────
  const EndScreen = () => {
    const impostorWon = !eliminatedPlayers.includes(impostorIndex);
    const impostorName = players[impostorIndex]?.name || '?';
    const impostorAvatar = players[impostorIndex]?.avatar || '🎮';

    const resetGame = () => {
  setPlayers(players.map(p => ({ ...p, revealed: false })));
  setGameState('setup'); setSelectedWord(''); setImpostorIndex(-1);
  setEliminatedPlayers([]); setVoteCounts({}); setAllVoted(false);
  setConnectedPlayers(0); setRevealDone(false);
};

    return (
      <div className="max-w-2xl mx-auto">
        <div className="flex justify-end mb-6">
          <button onClick={handleLogout} className="bg-gradient-to-r from-red-500 to-rose-500 text-white px-5 py-3 rounded-xl hover:shadow-lg transition flex items-center gap-2 font-semibold transform hover:scale-105 active:scale-95">
            <LogOut size={20} /> Salir
          </button>
        </div>
        <div className="bg-white/95 rounded-2xl shadow-2xl p-10 text-center border border-purple-100">
          <div className="text-8xl mb-6 animate-bounce">{impostorWon ? '🦆🤙' : '🎉'}</div>
          <h2 className="text-4xl font-black mb-6 bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent">¡Juego Terminado!</h2>
          <div className={`mb-6 p-6 rounded-2xl ${impostorWon ? 'bg-gradient-to-r from-red-100 to-orange-100 border-2 border-red-300' : 'bg-gradient-to-r from-green-100 to-emerald-100 border-2 border-green-300'}`}>
            <p className="text-2xl font-bold mb-2">{impostorWon ? '¡El Impostor Ganó!' : '¡Los Inocentes Ganaron!'}</p>
            <p className="text-lg">El impostor era: <span className="text-3xl">{impostorAvatar}</span> <span className="font-black text-purple-600 text-xl">{impostorName}</span></p>
          </div>
          <div className="mb-8 p-5 bg-gradient-to-r from-purple-50 to-pink-50 rounded-xl border border-purple-200">
            <p className="text-gray-600 mb-2">La palabra secreta era:</p>
            <p className="text-3xl font-black text-purple-700">{selectedWord}</p>
          </div>
          <button onClick={resetGame} className="bg-gradient-to-r from-purple-600 to-pink-600 text-white px-10 py-4 rounded-xl font-bold text-lg hover:shadow-2xl transition flex items-center justify-center gap-3 mx-auto transform hover:scale-105 active:scale-95">
            <RotateCcw size={24} /> Nueva Ronda
          </button>
        </div>
      </div>
    );
  };

  // ─── RENDER ────────────────────────────────────────────────────────────────
  if (showLogin) return <LoginScreen />;

  // Crear sala persistente al entrar al setup por primera vez
  if (!roomCode && socketRef.current?.connected) {
    socketRef.current.emit('host:create_persistent_room', {
      players: players.map(p => ({ name: p.name, avatar: p.avatar || '🎮' }))
    });
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-600 via-blue-600 to-purple-700 p-4">
      <div className="max-w-7xl mx-auto py-6">
        {gameState === 'setup' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
            <div className="bg-white/95 rounded-2xl shadow-xl p-5 border border-purple-100">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-4">
                  <div className="text-4xl">🦆🤙</div>
                  <div>
                    <h1 className="text-3xl font-black bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent">El Impostor</h1>
                    <p className="text-sm text-gray-500">Usuario: <strong>{currentUser?.username}</strong></p>
                  </div>
                </div>
                <button onClick={handleLogout} className="bg-gradient-to-r from-red-500 to-rose-500 text-white px-5 py-3 rounded-xl hover:shadow-lg transition flex items-center gap-2 font-semibold transform hover:scale-105 active:scale-95">
                  <LogOut size={20} /> Salir
                </button>
              </div>
            </div>
            <div className="bg-white/95 rounded-2xl shadow-xl p-5 border border-purple-100 flex items-center justify-center">
              <button onClick={startGame} disabled={players.length < 3 || !currentUser || currentUser.wordPool.length === 0}
                className="w-full bg-gradient-to-r from-purple-600 to-pink-600 text-white py-4 px-8 rounded-xl font-bold text-xl hover:shadow-lg transition disabled:from-gray-400 disabled:to-gray-500 disabled:cursor-not-allowed flex items-center justify-center gap-3 transform hover:scale-[1.02] active:scale-[0.98] disabled:transform-none">
                <Play size={28} /> Iniciar Juego
              </button>
            </div>
          </div>
        )}
        {gameState === 'setup' && <SetupScreen />}
        {gameState === 'revealing' && <RevealScreen />}
        {gameState === 'playing' && <PlayingScreen />}
        {gameState === 'ended' && <EndScreen />}
      </div>
    </div>
  );
}