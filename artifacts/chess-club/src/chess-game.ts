import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";

export type { Square };
export type PromotionPiece = "q" | "r" | "b" | "n";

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

  getSnapshot(): ChessSnapshot {
    const history = this.game.history({ verbose: true });
    const isCheckmate = this.game.isCheckmate();
    const isStalemate = this.game.isStalemate();
    const isDraw = this.game.isDraw();
    const isGameOver = this.game.isGameOver();
    const turn = this.game.turn();

    let result: ChessSnapshot["result"] = null;
    let status = turn === "w" ? "White to move" : "Black to move";

    if (isCheckmate) {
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
      canUndo: history.length > 0,
    };
  }

  legalMovesFrom(square: Square): Move[] {
    return this.game.moves({ square, verbose: true });
  }

  move(from: Square, to: Square, promotion?: PromotionPiece): boolean {
    if (this.game.isGameOver()) return false;

    try {
      this.game.move({ from, to, ...(promotion ? { promotion } : {}) });
      return true;
    } catch {
      return false;
    }
  }

  undo(): boolean {
    return this.game.undo() !== null;
  }

  reset(): void {
    this.game.reset();
  }
}
