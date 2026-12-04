import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Move } from 'chess.js';
import { ArrowDownUp, AudioLines, Check, ChevronRight, Flag, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { ChessMatch, type ChessSnapshot, type PromotionPiece, type Square } from './chess-game';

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
  const [soundOn, setSoundOn] = useState(false);
  const [newGamePrompt, setNewGamePrompt] = useState(false);
  const [notice, setNotice] = useState('');
  const boardRef = useRef<HTMLDivElement>(null);
  const pieces = useMemo(() => squaresFromFen(snapshot.fen), [snapshot.fen]);
  const legalTargets = useMemo(() => new Set(legalMoves.map(move => move.to)), [legalMoves]);
  const lastMove = snapshot.lastMove;

  const refresh = useCallback(() => {
    setSnapshot(match.getSnapshot());
    setSelected(null);
    setLegalMoves([]);
  }, [match]);

  const playTone = useCallback(() => {
    if (!soundOn) return;
    try {
      const audio = new AudioContext();
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 520;
      gain.gain.setValueAtTime(.07, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .11);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + .11);
      oscillator.onended = () => void audio.close();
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
    if (snapshot.isGameOver || promotion) return;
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

  const undoMove = () => {
    setPromotion(null);
    if (match.undo()) {
      refresh();
      setNotice('Last move taken back.');
    }
  };

  const startNewGame = () => {
    match.reset();
    setSnapshot(match.getSnapshot());
    setSelected(null);
    setLegalMoves([]);
    setPromotion(null);
    setNewGamePrompt(false);
    setNotice('A fresh game is ready.');
    boardRef.current?.focus();
  };

  useEffect(() => {
    if (!promotion && !newGamePrompt) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPromotion(null);
        setNewGamePrompt(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [promotion, newGamePrompt]);

  const rows = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'] : ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const currentTitle = snapshot.isGameOver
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
    const captures = color === 'w' ? blackCaptured : whiteCaptured;
    const advantageForPlayer = color === 'w' ? advantage : -advantage;
    return (
      <div className={`player-row ${active ? 'player-active' : ''}`} data-testid={`status-player-${color === 'w' ? 'white' : 'black'}`}>
        <div className={`player-mark ${color === 'w' ? 'mark-white' : 'mark-black'}`}>{color === 'w' ? 'W' : 'B'}</div>
        <div className="player-copy">
          <div className="player-name">{color === 'w' ? 'White' : 'Black'} <span className="player-side">{top ? 'North side' : 'South side'}</span></div>
          <div className="player-detail">{active ? 'At the board' : snapshot.isGameOver ? 'Match complete' : 'Waiting their turn'}</div>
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
    <div className="club-shell">
      <header className="masthead">
        <div className="masthead-inner">
          <div className="brand-lockup" aria-label="Chess Club">
            <div className="brand-mark"><span>♞</span></div>
            <div><div className="brand-name">Chess Club</div><div className="brand-caption">A table for two</div></div>
          </div>
          <div className="club-edition"><span className="edition-dot" /> LOCAL MATCH <span className="edition-divider">/</span> NO CLOCK</div>
          <div className="mast-actions">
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
              <div><strong>{currentTitle}</strong><span>{snapshot.isGameOver ? snapshot.status : `Move ${snapshot.moveNumber} · ${snapshot.status}`}</span></div>
            </div>
          </div>

          <div className="board-column">
            {playerPanel('b', true)}
            <div className="board-frame">
              <div className="rank-labels" aria-hidden="true">{rows.map(rank => <span key={rank}>{rank}</span>)}</div>
              <div className="chess-board" role="grid" aria-label="Chessboard" ref={boardRef} tabIndex={-1} data-testid="chess-board">
                {rows.flatMap((rank, rowIndex) => files.map((file, colIndex) => {
                  const square = `${file}${rank}` as Square;
                  const piece = pieces[square];
                  const isLight = (file.charCodeAt(0) - 97 + rank) % 2 === 0;
                  const isSelected = selected === square;
                  const target = legalTargets.has(square);
                  const isLast = lastMove?.from === square || lastMove?.to === square;
                  const isKingInCheck = snapshot.inCheck && piece === `${snapshot.turn}k`;
                  const label = `${file}${rank}${piece ? `, ${piece[0] === 'w' ? 'white' : 'black'} ${pieceNames[piece[1]]}` : ', empty'}${isSelected ? ', selected' : ''}${target ? ', legal move' : ''}`;
                  return <button type="button" role="gridcell" key={square} className={`board-square ${isLight ? 'light' : 'dark'}${isSelected ? ' selected' : ''}${isLast ? ' last-move' : ''}${isKingInCheck ? ' in-check' : ''}`} onClick={() => onSquareClick(square)} aria-label={label} aria-selected={isSelected} data-testid={`square-${square}`}>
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
            <div className="board-footnote"><span><span className="footnote-mark" /> FRIENDLY MATCH</span><span>One board. Two players.</span></div>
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
            <div className="score-stat"><span>Side to move</span><strong className="side-readout"><i className={snapshot.turn === 'w' ? 'white-token' : 'black-token'} />{snapshot.isGameOver ? 'Finished' : snapshot.turn === 'w' ? 'White' : 'Black'}</strong></div>
            <div className="score-stat score-stat-last"><span>Position</span><strong>{snapshot.inCheck ? 'In check' : snapshot.isGameOver ? snapshot.result === 'draw' ? 'Drawn' : 'Decided' : 'In play'}</strong></div>
            <div className="panel-divider" />
            <div className="game-actions">
              <button type="button" className="action-button undo-button" onClick={undoMove} disabled={!snapshot.canUndo} data-testid="button-undo"><RotateCcw size={15} /><span>Take back</span><kbd>↶</kbd></button>
              <button type="button" className="action-button new-game-button" onClick={() => setNewGamePrompt(true)} data-testid="button-new-game"><span>New game</span><ChevronRight size={16} /></button>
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

      {newGamePrompt && <div className="dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setNewGamePrompt(false); }}>
        <section className="choice-dialog new-game-dialog" role="dialog" aria-modal="true" aria-labelledby="new-game-title" data-testid="dialog-new-game">
          <div className="dialog-emblem"><span>♞</span></div><span className="panel-kicker">BACK TO THE BEGINNING</span><h2 id="new-game-title">Start a new game?</h2>
          <p>This will clear the current scorecard and set the pieces back in their places.</p>
          <div className="dialog-actions"><button type="button" className="dialog-cancel" onClick={() => setNewGamePrompt(false)} data-testid="button-cancel-new-game">Keep playing</button><button type="button" className="confirm-new-game" onClick={startNewGame} data-testid="button-confirm-new-game">Start fresh <ChevronRight size={15} /></button></div>
        </section>
      </div>}
    </div>
  );
}

export default App;
