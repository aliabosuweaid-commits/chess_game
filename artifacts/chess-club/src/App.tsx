import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { Move } from 'chess.js';
import { ArrowDownUp, AudioLines, Check, ChevronRight, Flag, RotateCcw, Settings2, Volume2, VolumeX, X } from 'lucide-react';
import { ChessMatch, type BotLevel, type ChessSnapshot, type PromotionPiece, type Square } from './chess-game';
import { boardThemes, GameCustomizer, pieceStyles, roomThemes, type BoardTheme, type MoveStyle, type PieceStyle, type RoomTheme } from './components/game-customizer';

type OpponentMode = 'local' | 'bot';

const botLevels: { value: BotLevel; label: string; note: string }[] = [
  { value: 'beginner', label: 'Beginner', note: 'A gentle first challenge' },
  { value: 'casual', label: 'Casual', note: 'A relaxed club match' },
  { value: 'club', label: 'Club', note: 'Thinks a few moves ahead' },
  { value: 'expert', label: 'Expert', note: 'The toughest opponent' },
];

function readPreference<T extends string>(key: string, values: readonly T[], fallback: T): T {
  try {
    const saved = window.localStorage.getItem(key);
    return values.includes(saved as T) ? (saved as T) : fallback;
  } catch {
    return fallback;
  }
}

const pieceGlyphs: Record<string, string> = {
  wk: '♔', wq: '♕', wr: '♖', wb: '♗', wn: '♘', wp: '♙',
  bk: '♚', bq: '♛', br: '♜', bb: '♝', bn: '♞', bp: '♟',
};
const promotionLabels: Record<PromotionPiece, string> = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };
const promotionPieces: PromotionPiece[] = ['q', 'r', 'b', 'n'];
const pieceNames: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

function squaresFromFen(fen: string) {
  const ranks = fen.split(' ')[0].split('/');
  const pieces: Record<string, string> = {};
  ranks.forEach((rank, row) => {
    let file = 0;
    for (const cell of rank) {
      if (/\d/.test(cell)) file += Number(cell);
      else {
        const square = `${String.fromCharCode(97 + file)}${8 - row}`;
        pieces[square] = `${cell === cell.toUpperCase() ? 'w' : 'b'}${cell.toLowerCase()}`;
        file += 1;
      }
    }
  });
  return pieces;
}

function App() {
  const matchRef = useRef<ChessMatch | null>(null);
  if (!matchRef.current) matchRef.current = new ChessMatch();
  const match = matchRef.current;
  const [snapshot, setSnapshot] = useState<ChessSnapshot>(() => match.getSnapshot());
  const [selected, setSelected] = useState<Square | null>(null);
  const [legalMoves, setLegalMoves] = useState<Move[]>([]);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square; color: 'w' | 'b' } | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [opponentMode, setOpponentMode] = useState<OpponentMode>('local');
  const [botLevel, setBotLevel] = useState<BotLevel>('casual');
  const [botThinking, setBotThinking] = useState(false);
  const [newGamePrompt, setNewGamePrompt] = useState(false);
  const [resignPrompt, setResignPrompt] = useState(false);
  const [pendingOpponent, setPendingOpponent] = useState<OpponentMode | null>(null);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [boardTheme, setBoardTheme] = useState<BoardTheme>(() => readPreference('chess-club-board', boardThemes.map(theme => theme.value), 'walnut'));
  const [roomTheme, setRoomTheme] = useState<RoomTheme>(() => readPreference('chess-club-room', roomThemes.map(theme => theme.value), 'wood'));
  const [moveStyle, setMoveStyle] = useState<MoveStyle>(() => readPreference('chess-club-move-style', ['click', 'drag'], 'click'));
  const [pieceStyle, setPieceStyle] = useState<PieceStyle>(() => readPreference('chess-club-piece-style', pieceStyles.map(style => style.value), 'classic'));
  const [notice, setNotice] = useState('');
  const boardRef = useRef<HTMLDivElement>(null);
  const moveAudioRef = useRef<HTMLAudioElement | null>(null);
  const dragFromRef = useRef<Square | null>(null);
  const dragMovesRef = useRef<Move[]>([]);
  const pieces = useMemo(() => squaresFromFen(snapshot.fen), [snapshot.fen]);
  const legalTargets = useMemo(() => new Set(legalMoves.map(move => move.to)), [legalMoves]);
  const lastMove = snapshot.lastMove;

  const refresh = useCallback(() => {
    setSnapshot(match.getSnapshot());
    setSelected(null);
    setLegalMoves([]);
  }, [match]);

  useEffect(() => {
    try {
      window.localStorage.setItem('chess-club-board', boardTheme);
      window.localStorage.setItem('chess-club-room', roomTheme);
      window.localStorage.setItem('chess-club-move-style', moveStyle);
      window.localStorage.setItem('chess-club-piece-style', pieceStyle);
    } catch {
      // The choices still work for this session if browser storage is unavailable.
    }
  }, [boardTheme, moveStyle, pieceStyle, roomTheme]);

  const playTone = useCallback(() => {
    if (!soundOn) return;
    try {
      const audio = moveAudioRef.current ?? new Audio(`${import.meta.env.BASE_URL}audio/chess-move.wav`);
      moveAudioRef.current = audio;
      audio.volume = 0.9;
      audio.currentTime = 0;
      void audio.play().catch(() => setNotice('Sound could not play. Check your browser sound settings.'));
    } catch {
      setNotice('Sound is unavailable in this browser.');
    }
  }, [soundOn]);

  const commitMove = useCallback((from: Square, to: Square, promoted?: PromotionPiece) => {
    const success = match.move(from, to, promoted);
    if (success) {
      setSnapshot(match.getSnapshot());
      setSelected(null);
      setLegalMoves([]);
      setPromotion(null);
      playTone();
      setNotice('');
    } else {
      setNotice('That move is no longer available. Choose another square.');
      setSelected(null);
      setLegalMoves([]);
    }
  }, [match, playTone]);

  const onSquareClick = (square: Square) => {
    if (moveStyle !== 'click') return;
    if (snapshot.isGameOver || promotion || (opponentMode === 'bot' && snapshot.turn === 'b')) return;
    if (selected && legalTargets.has(square)) {
      const options = legalMoves.filter(move => move.to === square);
      const promotionMove = options.find(move => move.promotion);
      if (promotionMove) setPromotion({ from: selected, to: square, color: promotionMove.color });
      else commitMove(selected, square);
      return;
    }
    const piece = pieces[square];
    if (selected === square) {
      setSelected(null);
      setLegalMoves([]);
      return;
    }
    if (piece && piece[0] === snapshot.turn) {
      setSelected(square);
      setLegalMoves(match.legalMovesFrom(square));
    } else {
      setSelected(null);
      setLegalMoves([]);
    }
  };

  const beginDrag = (square: Square, event?: ReactDragEvent<HTMLButtonElement>) => {
    const piece = pieces[square];
    if (
      moveStyle !== 'drag' ||
      snapshot.isGameOver ||
      promotion ||
      (opponentMode === 'bot' && snapshot.turn === 'b') ||
      !piece ||
      piece[0] !== snapshot.turn
    ) {
      event?.preventDefault();
      return;
    }

    const moves = match.legalMovesFrom(square);
    if (moves.length === 0) {
      event?.preventDefault();
      return;
    }

    dragFromRef.current = square;
    dragMovesRef.current = moves;
    setSelected(square);
    setLegalMoves(moves);
    if (event) {
      event.dataTransfer.setData('text/plain', square);
      event.dataTransfer.effectAllowed = 'move';
    }
  };

  const clearDrag = () => {
    dragFromRef.current = null;
    dragMovesRef.current = [];
  };

  const finishDrag = (to: Square) => {
    const from = dragFromRef.current;
    const moves = dragMovesRef.current.filter(move => move.to === to);
    clearDrag();
    if (!from || moves.length === 0) {
      setSelected(null);
      setLegalMoves([]);
      return;
    }

    const promotionMove = moves.find(move => move.promotion);
    if (promotionMove) {
      setPromotion({ from, to, color: promotionMove.color });
    } else {
      commitMove(from, to);
    }
  };

  const finishPointerDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (moveStyle !== 'drag' || !dragFromRef.current) return;
    const squareElement = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLButtonElement>('[data-square]');
    const target = squareElement?.dataset.square as Square | undefined;
    if (target) finishDrag(target);
    else clearDrag();
  };

  const undoMove = () => {
    setPromotion(null);
    const undoCount = opponentMode === 'bot' && snapshot.history.at(-1)?.color === 'b' ? 2 : 1;
    let didUndo = false;
    for (let index = 0; index < undoCount; index += 1) {
      if (!match.undo()) break;
      didUndo = true;
    }
    if (didUndo) {
      refresh();
      setNotice(opponentMode === 'bot' ? 'Your last turn has been taken back.' : 'Last move taken back.');
    }
  };

  const requestOpponentMode = (nextMode: OpponentMode) => {
    if (nextMode === opponentMode) return;
    if (snapshot.history.length === 0) {
      setOpponentMode(nextMode);
      setNotice(nextMode === 'bot' ? 'Computer opponent selected.' : 'Two-player mode selected.');
      return;
    }
    setPendingOpponent(nextMode);
    setNewGamePrompt(true);
  };

  const startNewGame = () => {
    const nextOpponent = pendingOpponent ?? opponentMode;
    setOpponentMode(nextOpponent);
    match.reset();
    setSnapshot(match.getSnapshot());
    setSelected(null);
    setLegalMoves([]);
    setPromotion(null);
    setNewGamePrompt(false);
    setPendingOpponent(null);
    setBotThinking(false);
    setNotice(nextOpponent === 'bot' ? 'A fresh game against the computer is ready.' : 'A fresh game is ready.');
    boardRef.current?.focus();
  };

  const cancelNewGame = () => {
    setNewGamePrompt(false);
    setPendingOpponent(null);
  };

  const confirmResignation = () => {
    if (!match.resign('w')) return;
    setSnapshot(match.getSnapshot());
    setSelected(null);
    setLegalMoves([]);
    setPromotion(null);
    setBotThinking(false);
    setResignPrompt(false);
    setNotice('You resigned. The computer wins.');
  };

  useEffect(() => {
    if (!promotion && !newGamePrompt && !resignPrompt && !customizerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPromotion(null);
        setNewGamePrompt(false);
        setResignPrompt(false);
        setPendingOpponent(null);
        setCustomizerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [customizerOpen, promotion, newGamePrompt, resignPrompt]);

  useEffect(() => {
    if (opponentMode !== 'bot' || snapshot.turn !== 'b' || snapshot.isGameOver || newGamePrompt || resignPrompt) {
      setBotThinking(false);
      return;
    }

    let cancelled = false;
    setBotThinking(true);
    const timeout = window.setTimeout(() => {
      if (cancelled) return;
      const move = match.chooseBotMove(botLevel);
      if (move && match.move(move.from, move.to, move.promotion as PromotionPiece | undefined)) {
        setSnapshot(match.getSnapshot());
        setSelected(null);
        setLegalMoves([]);
        playTone();
        setNotice('');
      }
      setBotThinking(false);
    }, 420);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [botLevel, match, newGamePrompt, opponentMode, playTone, resignPrompt, snapshot.history.length, snapshot.isGameOver, snapshot.turn]);

  const rows = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'] : ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const currentTitle = botThinking
    ? 'Computer is thinking'
    : snapshot.isGameOver
    ? snapshot.result === 'draw' ? 'Game drawn' : `${snapshot.result === 'white' ? 'White' : 'Black'} wins`
    : snapshot.inCheck ? `${snapshot.turn === 'w' ? 'White' : 'Black'} is in check` : `${snapshot.turn === 'w' ? 'White' : 'Black'} to move`;
  const moveRows = [];
  for (let index = 0; index < snapshot.history.length; index += 2) {
    moveRows.push({ number: Math.floor(index / 2) + 1, white: snapshot.history[index], black: snapshot.history[index + 1] });
  }
  const whiteCaptured = snapshot.captured.filter(piece => piece.color === 'w');
  const blackCaptured = snapshot.captured.filter(piece => piece.color === 'b');
  const capturedValue = (list: typeof snapshot.captured) => list.reduce((sum, item) => sum + (({ q: 9, r: 5, b: 3, n: 3, p: 1 } as Record<string, number>)[item.piece] || 0), 0);
  const advantage = capturedValue(blackCaptured) - capturedValue(whiteCaptured);

  const playerPanel = (color: 'w' | 'b', top = false) => {
    const active = !snapshot.isGameOver && snapshot.turn === color;
    const isComputer = color === 'b' && opponentMode === 'bot';
    const captures = color === 'w' ? blackCaptured : whiteCaptured;
    const advantageForPlayer = color === 'w' ? advantage : -advantage;
    return (
      <div className={`player-row ${active ? 'player-active' : ''}`} data-testid={`status-player-${color === 'w' ? 'white' : 'black'}`}>
        <div className={`player-mark ${color === 'w' ? 'mark-white' : 'mark-black'}`}>{isComputer ? 'C' : color === 'w' ? 'W' : 'B'}</div>
        <div className="player-copy">
          <div className="player-name">{isComputer ? `Computer · ${botLevels.find(level => level.value === botLevel)?.label}` : opponentMode === 'bot' && color === 'w' ? 'You · White' : color === 'w' ? 'White' : 'Black'} <span className="player-side">{top ? 'North side' : 'South side'}</span></div>
          <div className="player-detail">{active ? isComputer && botThinking ? 'Choosing a move…' : opponentMode === 'bot' && color === 'w' ? 'Your turn' : 'At the board' : snapshot.isGameOver ? 'Match complete' : 'Waiting their turn'}</div>
        </div>
        {captures.length > 0 && <div className="captured-line" aria-label={`Captured ${captures.map(piece => pieceNames[piece.piece]).join(', ')}`}>
          {captures.map((piece, index) => <span key={`${piece.piece}-${index}`} className={`captured-piece ${piece.color === 'w' ? 'white-piece' : 'black-piece'}`}>{pieceGlyphs[`${piece.color}${piece.piece}`]}</span>)}
          {advantageForPlayer > 0 && <span className="material-edge">+{advantageForPlayer}</span>}
        </div>}
        {active && <span className="turn-pip" aria-label="Their turn" />}
      </div>
    );
  };

  return (
    <div className="club-shell" data-board-theme={boardTheme} data-room-theme={roomTheme} data-move-style={moveStyle} data-piece-style={pieceStyle}>
      <header className="masthead">
        <div className="masthead-inner">
          <div className="brand-lockup" aria-label="Chess Club">
            <div className="brand-mark"><span>♞</span></div>
            <div><div className="brand-name">Chess Club</div><div className="brand-caption">A table for two</div></div>
          </div>
          <div className="club-edition"><span className="edition-dot" /> {opponentMode === 'bot' ? 'COMPUTER MATCH' : 'LOCAL MATCH'} <span className="edition-divider">/</span> NO CLOCK</div>
          <div className="mast-actions">
            <button type="button" className="icon-control" onClick={() => setCustomizerOpen(true)} aria-label="Open settings for board appearance and move controls" data-testid="button-customize">
              <Settings2 size={17} /><span className="desktop-action-label">Settings</span>
            </button>
            <button type="button" className={`icon-control ${soundOn ? 'control-on' : ''}`} onClick={() => setSoundOn(value => !value)} aria-label={soundOn ? 'Mute move sound' : 'Enable move sound'} aria-pressed={soundOn} data-testid="toggle-sound">
              {soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}<span className="desktop-action-label">Sound</span>
            </button>
            <button type="button" className="icon-control" onClick={() => setFlipped(value => !value)} aria-label="Flip board orientation" aria-pressed={flipped} data-testid="button-flip-board">
              <ArrowDownUp size={17} /><span className="desktop-action-label">Flip board</span>
            </button>
          </div>
        </div>
      </header>

      <main className="game-layout">
        <section className="play-area enter" aria-label="Chess match">
          <div className="game-heading">
            <div>
              <div className="eyebrow">THE CLUB ROOM <span>·</span> GAME 01</div>
              <h1>Take your time.</h1>
              <p className="heading-note">Good games are better shared across a table.</p>
            </div>
            <div className={`match-status ${snapshot.inCheck ? 'status-check' : ''} ${snapshot.isGameOver ? 'status-finished' : ''}`} role="status" data-testid="status-game">
              <span className="status-dot" />
                <div><strong>{currentTitle}</strong><span>{botThinking ? `${botLevels.find(level => level.value === botLevel)?.label} level · thinking` : snapshot.isGameOver ? snapshot.status : `Move ${snapshot.moveNumber} · ${snapshot.status}`}</span></div>
            </div>
          </div>

          <div className="board-column">
            {playerPanel('b', true)}
            <div className="board-frame">
              <div className="rank-labels" aria-hidden="true">{rows.map(rank => <span key={rank}>{rank}</span>)}</div>
              <div className="chess-board" role="grid" aria-label="Chessboard" ref={boardRef} tabIndex={-1} data-testid="chess-board" onPointerUp={finishPointerDrag} onPointerCancel={clearDrag}>
                {rows.flatMap((rank, rowIndex) => files.map((file, colIndex) => {
                  const square = `${file}${rank}` as Square;
                  const piece = pieces[square];
                  const isLight = (file.charCodeAt(0) - 97 + rank) % 2 === 0;
                  const isSelected = selected === square;
                  const target = legalTargets.has(square);
                  const isLast = lastMove?.from === square || lastMove?.to === square;
                  const isKingInCheck = snapshot.inCheck && piece === `${snapshot.turn}k`;
                  const label = `${file}${rank}${piece ? `, ${piece[0] === 'w' ? 'white' : 'black'} ${pieceNames[piece[1]]}` : ', empty'}${isSelected ? ', selected' : ''}${target ? ', legal move' : ''}`;
                  return <button type="button" role="gridcell" key={square} className={`board-square ${isLight ? 'light' : 'dark'}${isSelected ? ' selected' : ''}${isLast ? ' last-move' : ''}${isKingInCheck ? ' in-check' : ''}`} onClick={() => onSquareClick(square)} onPointerDown={event => { if (event.button === 0) beginDrag(square); }} onDragStart={event => beginDrag(square, event)} onDragOver={event => { if (dragFromRef.current) event.preventDefault(); }} onDrop={event => { event.preventDefault(); finishDrag(square); }} onDragEnd={clearDrag} aria-label={label} aria-selected={isSelected} draggable={Boolean(piece && piece[0] === snapshot.turn && moveStyle === 'drag' && !(opponentMode === 'bot' && snapshot.turn === 'b'))} disabled={opponentMode === 'bot' && snapshot.turn === 'b'} data-square={square} data-testid={`square-${square}`}>
                    {piece && <span className={`piece-glyph ${piece[0] === 'w' ? 'white-piece' : 'black-piece'}`} aria-hidden="true">{pieceGlyphs[piece]}</span>}
                    {target && !piece && <span className="legal-dot" aria-hidden="true" />}
                    {target && piece && <span className="legal-capture" aria-hidden="true" />}
                    {rowIndex === 7 && <span className="square-coordinate">{file}</span>}
                    {colIndex === 0 && <span className="square-coordinate rank">{rank}</span>}
                  </button>;
                }))}
              </div>
              <div className="file-labels" aria-hidden="true">{files.map(file => <span key={file}>{file}</span>)}</div>
            </div>
            {playerPanel('w')}
            <div className="board-footnote"><span><span className="footnote-mark" /> FRIENDLY MATCH</span><span>{opponentMode === 'bot' ? 'You against the computer.' : 'One board. Two players.'}</span></div>
          </div>
          {notice && <div className="notice-line" role="status" data-testid="status-notice"><Check size={14} />{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss notice" data-testid="button-dismiss-notice"><X size={14} /></button></div>}
        </section>

        <aside className="match-aside enter enter-delay" aria-label="Match details">
          <section className="panel match-panel">
            <div className="panel-heading">
              <div><span className="panel-kicker">THIS MATCH</span><h2>Scorecard</h2></div>
              <div className="scorecard-emblem"><span>♜</span></div>
            </div>
            <div className="score-stat"><span>Move count</span><strong data-testid="text-move-number">{snapshot.history.length}</strong></div>
            <div className="score-stat"><span>Side to move</span><strong className="side-readout"><i className={snapshot.turn === 'w' ? 'white-token' : 'black-token'} />{snapshot.isGameOver ? 'Finished' : snapshot.turn === 'w' ? opponentMode === 'bot' ? 'You' : 'White' : opponentMode === 'bot' ? 'Computer' : 'Black'}</strong></div>
            <div className="score-stat score-stat-last"><span>Position</span><strong>{snapshot.inCheck ? 'In check' : snapshot.isGameOver ? snapshot.result === 'draw' ? 'Drawn' : 'Decided' : 'In play'}</strong></div>
            <div className="opponent-controls">
              <span className="opponent-label">PLAY AGAINST</span>
              <div className="opponent-switch" role="group" aria-label="Choose an opponent">
                <button type="button" className={opponentMode === 'local' ? 'opponent-selected' : ''} onClick={() => requestOpponentMode('local')} aria-pressed={opponentMode === 'local'} data-testid="button-opponent-local">A friend</button>
                <button type="button" className={opponentMode === 'bot' ? 'opponent-selected' : ''} onClick={() => requestOpponentMode('bot')} aria-pressed={opponentMode === 'bot'} data-testid="button-opponent-bot">Computer</button>
              </div>
              <label className="bot-level-label" htmlFor="bot-level">Computer level</label>
              <select id="bot-level" value={botLevel} onChange={event => setBotLevel(event.target.value as BotLevel)} data-testid="select-bot-level">
                {botLevels.map(level => <option key={level.value} value={level.value}>{level.label}</option>)}
              </select>
              <span className="bot-level-note">{botLevels.find(level => level.value === botLevel)?.note}</span>
            </div>
            <div className="panel-divider" />
            <div className="game-actions">
              <button type="button" className="action-button undo-button" onClick={undoMove} disabled={!snapshot.canUndo} data-testid="button-undo"><RotateCcw size={15} /><span>Take back</span><kbd>↶</kbd></button>
              <button type="button" className="action-button new-game-button" onClick={() => { setPendingOpponent(null); setNewGamePrompt(true); }} data-testid="button-new-game"><span>New game</span><ChevronRight size={16} /></button>
              <button type="button" className="action-button settings-button" onClick={() => setCustomizerOpen(true)} data-testid="button-game-settings"><Settings2 size={15} /><span>Settings</span></button>
              {opponentMode === 'bot' && !snapshot.isGameOver && <button type="button" className="action-button resign-button" onClick={() => setResignPrompt(true)} data-testid="button-resign"><Flag size={14} /><span>Resign</span></button>}
            </div>
          </section>

          <section className="panel notation-panel">
            <div className="panel-heading notation-heading">
              <div><span className="panel-kicker">THE RECORD</span><h2>Moves</h2></div>
              <span className="move-count-badge" data-testid="text-move-count">{snapshot.history.length} {snapshot.history.length === 1 ? 'ply' : 'plies'}</span>
            </div>
            <div className="notation-columns"><span>NO.</span><span>WHITE</span><span>BLACK</span></div>
            <div className="move-scroll" data-testid="list-moves" aria-label="Move list" aria-live="polite">
              {moveRows.length === 0 ? <div className="empty-moves"><div className="empty-cross">+</div><strong>First move is yours.</strong><span>Select a piece to see its possibilities.</span></div> :
                <div className="notation-list">{moveRows.map((row, index) => <div className={`notation-row ${index === moveRows.length - 1 ? 'latest-row' : ''}`} key={row.number} data-testid={`row-move-${row.number}`}>
                  <span className="notation-number">{row.number}.</span><span className={snapshot.lastMove === row.white ? 'latest-move' : ''}>{row.white.san}</span><span className={row.black && snapshot.lastMove === row.black ? 'latest-move' : ''}>{row.black?.san || (snapshot.turn === 'b' && !snapshot.isGameOver ? <i className="thinking-mark" /> : '')}</span>
                </div>)}</div>}
            </div>
            <div className="notation-footer"><span><AudioLines size={13} /> ALGEBRAIC NOTATION</span><span>{snapshot.isGameOver ? <Flag size={13} /> : <span className="live-dot" />}{snapshot.isGameOver ? 'FINAL' : 'LIVE'}</span></div>
          </section>
          <div className="aside-caption"><span>CLUB RULE NO. 01</span><p>Win or lose, leave the board ready for another game.</p></div>
        </aside>
      </main>
      <footer className="page-footer"><span>Chess Club <span className="footer-separator">/</span> A little room for good games</span><span>LOCAL PLAY · EST. TODAY</span></footer>

      {promotion && <div className="dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setPromotion(null); }}>
        <section className="choice-dialog" role="dialog" aria-modal="true" aria-labelledby="promotion-title" data-testid="dialog-promotion">
          <span className="panel-kicker">A PAWN'S LAST ACT</span><h2 id="promotion-title">Choose your piece.</h2>
          <p>Your pawn reached the far rank. What shall it become?</p>
          <div className="promotion-options">{promotionPieces.map(piece => <button key={piece} type="button" className="promotion-choice" onClick={() => commitMove(promotion.from, promotion.to, piece)} data-testid={`button-promote-${piece}`} aria-label={`Promote to ${promotionLabels[piece]}`}>
            <span className={`piece-glyph ${promotion.color === 'w' ? 'white-piece' : 'black-piece'}`}>{pieceGlyphs[`${promotion.color}${piece}`]}</span><span>{promotionLabels[piece]}</span>
          </button>)}</div>
          <button type="button" className="dialog-cancel" onClick={() => setPromotion(null)} data-testid="button-cancel-promotion">Not yet</button>
        </section>
      </div>}

      {newGamePrompt && <div className="dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) cancelNewGame(); }}>
        <section className="choice-dialog new-game-dialog" role="dialog" aria-modal="true" aria-labelledby="new-game-title" data-testid="dialog-new-game">
          <div className="dialog-emblem"><span>♞</span></div><span className="panel-kicker">{pendingOpponent ? 'A NEW KIND OF MATCH' : 'BACK TO THE BEGINNING'}</span><h2 id="new-game-title">{pendingOpponent ? pendingOpponent === 'bot' ? 'Play the computer?' : 'Play a friend?' : 'Start a new game?'}</h2>
          <p>{pendingOpponent ? 'This starts a fresh game with the selected opponent and clears the current scorecard.' : 'This will clear the current scorecard and set the pieces back in their places.'}</p>
          <div className="dialog-actions"><button type="button" className="dialog-cancel" onClick={cancelNewGame} data-testid="button-cancel-new-game">Keep playing</button><button type="button" className="confirm-new-game" onClick={startNewGame} data-testid="button-confirm-new-game">{pendingOpponent ? 'Start match' : 'Start fresh'} <ChevronRight size={15} /></button></div>
        </section>
      </div>}
      {resignPrompt && <div className="dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setResignPrompt(false); }}>
        <section className="choice-dialog new-game-dialog" role="dialog" aria-modal="true" aria-labelledby="resign-title" data-testid="dialog-resign">
          <div className="dialog-emblem"><Flag size={20} /></div><span className="panel-kicker">END THIS MATCH</span><h2 id="resign-title">Resign the game?</h2>
          <p>The computer will be declared the winner. You can start a new game afterward.</p>
          <div className="dialog-actions"><button type="button" className="dialog-cancel" onClick={() => setResignPrompt(false)} data-testid="button-cancel-resign">Keep playing</button><button type="button" className="confirm-resign" onClick={confirmResignation} data-testid="button-confirm-resign">Resign <Flag size={14} /></button></div>
        </section>
      </div>}
      {customizerOpen && <GameCustomizer
        boardTheme={boardTheme}
        roomTheme={roomTheme}
        moveStyle={moveStyle}
        pieceStyle={pieceStyle}
        onBoardThemeChange={setBoardTheme}
        onRoomThemeChange={setRoomTheme}
        onMoveStyleChange={setMoveStyle}
        onPieceStyleChange={setPieceStyle}
        onReset={() => {
          setBoardTheme('walnut');
          setRoomTheme('wood');
          setMoveStyle('click');
          setPieceStyle('classic');
          setNotice('Display settings restored.');
        }}
        onClose={() => setCustomizerOpen(false)}
      />}
    </div>
  );
}

export default App;
