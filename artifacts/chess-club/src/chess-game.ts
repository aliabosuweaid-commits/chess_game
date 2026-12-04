import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";

export type { Square };
export type PromotionPiece = "q" | "r" | "b" | "n";
export type BotLevel = "beginner" | "casual" | "club" | "expert";

const BOT_DEPTH: Record<BotLevel, number> = {
  beginner: 1,
  casual: 2,
  club: 3,
  expert: 4,
};

const BOT_VARIANCE: Record<BotLevel, number> = {
  beginner: 260,
  casual: 100,
  club: 30,
  expert: 8,
};

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 335,
  r: 500,
  q: 900,
  k: 0,
};

const MATE_SCORE = 100_000;

export interface CapturedPiece {
  color: Color;
  piece: PieceSymbol;
}

export interface ChessSnapshot {
  fen: string;
  turn: Color;
  moveNumber: number;
  inCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
  isDraw: boolean;
  isGameOver: boolean;
  result: "white" | "black" | "draw" | null;
  status: string;
  history: Move[];
  lastMove: Move | null;
  captured: CapturedPiece[];
  pgn: string;
  canUndo: boolean;
}

/** Keeps chess.js rules separate from the presentation layer. */
export class ChessMatch {
  private game = new Chess();
  private resignedBy: Color | null = null;

  getSnapshot(): ChessSnapshot {
    const history = this.game.history({ verbose: true });
    const isCheckmate = this.game.isCheckmate();
    const isStalemate = this.game.isStalemate();
    const isDraw = this.game.isDraw();
    const isGameOver = this.game.isGameOver() || this.resignedBy !== null;
    const turn = this.game.turn();

    let result: ChessSnapshot["result"] = null;
    let status = turn === "w" ? "White to move" : "Black to move";

    if (this.resignedBy) {
      result = this.resignedBy === "w" ? "black" : "white";
      status = `${this.resignedBy === "w" ? "White" : "Black"} resigned — ${result === "white" ? "White" : "Black"} wins`;
    } else if (isCheckmate) {
      result = turn === "w" ? "black" : "white";
      status = `Checkmate — ${result === "white" ? "White" : "Black"} wins`;
    } else if (isStalemate) {
      result = "draw";
      status = "Draw by stalemate";
    } else if (isDraw) {
      result = "draw";
      if (this.game.isInsufficientMaterial()) {
        status = "Draw by insufficient material";
      } else if (this.game.isThreefoldRepetition()) {
        status = "Draw by repetition";
      } else if (this.game.isDrawByFiftyMoves()) {
        status = "Draw by the 50-move rule";
      } else {
        status = "Draw";
      }
    } else if (this.game.isCheck()) {
      status = `${turn === "w" ? "White" : "Black"} is in check`;
    }

    return {
      fen: this.game.fen(),
      turn,
      moveNumber: this.game.moveNumber(),
      inCheck: this.game.isCheck(),
      isCheckmate,
      isStalemate,
      isDraw,
      isGameOver,
      result,
      status,
      history,
      lastMove: history.at(-1) ?? null,
      captured: history.flatMap((move) =>
        move.captured
          ? [{ color: move.color === "w" ? "b" : "w", piece: move.captured }]
          : [],
      ),
      pgn: this.game.pgn(),
      canUndo: history.length > 0 && this.resignedBy === null,
    };
  }

  legalMovesFrom(square: Square): Move[] {
    if (this.resignedBy) return [];
    return this.game.moves({ square, verbose: true });
  }

  chooseBotMove(level: BotLevel): Move | null {
    if (this.game.isGameOver() || this.resignedBy) return null;

    const botColor = this.game.turn();
    const maximizing = botColor === "w";
    const depth = BOT_DEPTH[level];
    const variance = BOT_VARIANCE[level];
    const moves = this.orderMoves(this.game.moves({ verbose: true }));
    let bestScore = maximizing ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
    let bestMove: Move | null = null;

    for (const move of moves) {
      this.playMove(move);
      const score = this.search(depth - 1, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY);
      this.game.undo();
      const adjustedScore = score + (Math.random() - 0.5) * variance;

      if (
        bestMove === null ||
        (maximizing ? adjustedScore > bestScore : adjustedScore < bestScore)
      ) {
        bestScore = adjustedScore;
        bestMove = move;
      }
    }

    return bestMove;
  }

  move(from: Square, to: Square, promotion?: PromotionPiece): boolean {
    if (this.game.isGameOver() || this.resignedBy) return false;

    try {
      this.game.move({ from, to, ...(promotion ? { promotion } : {}) });
      return true;
    } catch {
      return false;
    }
  }

  undo(): boolean {
    if (this.resignedBy) return false;
    return this.game.undo() !== null;
  }

  resign(color: Color): boolean {
    if (this.getSnapshot().isGameOver) return false;
    this.resignedBy = color;
    return true;
  }

  reset(): void {
    this.game.reset();
    this.resignedBy = null;
  }

  private search(depth: number, alpha: number, beta: number): number {
    const turn = this.game.turn();
    if (this.game.isCheckmate()) {
      return turn === "w" ? -MATE_SCORE - depth : MATE_SCORE + depth;
    }
    if (this.game.isDraw()) return 0;
    if (depth <= 0) return this.evaluatePosition();

    const maximizing = turn === "w";
    let best = maximizing ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;

    for (const move of this.orderMoves(this.game.moves({ verbose: true }))) {
      this.playMove(move);
      const score = this.search(depth - 1, alpha, beta);
      this.game.undo();

      if (maximizing) {
        best = Math.max(best, score);
        alpha = Math.max(alpha, best);
      } else {
        best = Math.min(best, score);
        beta = Math.min(beta, best);
      }
      if (beta <= alpha) break;
    }

    return best;
  }

  private evaluatePosition(): number {
    const board = this.game.board();
    let score = 0;

    board.forEach((row, rowIndex) => {
      row.forEach((piece, fileIndex) => {
        if (!piece) return;
        const sign = piece.color === "w" ? 1 : -1;
        const rank = 7 - rowIndex;
        const centerDistance = Math.abs(fileIndex - 3.5) + Math.abs(rank - 3.5);
        let value = PIECE_VALUE[piece.type];

        if (piece.type === "p") {
          value += (piece.color === "w" ? rank : 7 - rank) * 6;
        } else if (piece.type === "n") {
          value += (7 - centerDistance) * 8;
        } else if (piece.type === "b") {
          value += (7 - centerDistance) * 4;
        } else if (piece.type === "q") {
          value += (7 - centerDistance) * 2;
        }

        score += sign * value;
      });
    });

    if (this.game.isCheck()) {
      score += this.game.turn() === "w" ? -24 : 24;
    }

    return score;
  }

  private orderMoves(moves: Move[]): Move[] {
    return [...moves].sort((left, right) => this.movePriority(right) - this.movePriority(left));
  }

  private movePriority(move: Move): number {
    const capture = move.captured
      ? PIECE_VALUE[move.captured] * 10 - PIECE_VALUE[move.piece]
      : 0;
    const promotion = move.promotion ? PIECE_VALUE[move.promotion] : 0;
    const check = move.san.includes("+") ? 30 : 0;
    return capture + promotion + check;
  }

  private playMove(move: Move): void {
    this.game.move({
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
    });
  }
}
