import { Hand, MousePointer2, RotateCcw, X } from "lucide-react";

export type BoardTheme = "walnut" | "classic" | "midnight" | "slate" | "ocean" | "forest" | "rose";
export type RoomTheme = "wood" | "linen" | "sage" | "mist";
export type MoveStyle = "click" | "drag";
export type PieceStyle = "classic" | "porcelain" | "outline";

export const boardThemes: { value: BoardTheme; label: string }[] = [
  { value: "walnut", label: "Walnut" },
  { value: "classic", label: "Club green" },
  { value: "midnight", label: "Midnight" },
  { value: "slate", label: "Slate" },
  { value: "ocean", label: "Ocean" },
  { value: "forest", label: "Forest" },
  { value: "rose", label: "Rose" },
];

export const pieceStyles: { value: PieceStyle; label: string; white: string; black: string }[] = [
  { value: "classic", label: "Classic", white: "♘", black: "♞" },
  { value: "porcelain", label: "Porcelain", white: "♘", black: "♞" },
  { value: "outline", label: "Outline", white: "♘", black: "♞" },
];

export const roomThemes: { value: RoomTheme; label: string }[] = [
  { value: "wood", label: "Wood room" },
  { value: "linen", label: "Linen" },
  { value: "sage", label: "Sage" },
  { value: "mist", label: "Mist" },
];

interface GameCustomizerProps {
  boardTheme: BoardTheme;
  roomTheme: RoomTheme;
  moveStyle: MoveStyle;
  pieceStyle: PieceStyle;
  onBoardThemeChange: (theme: BoardTheme) => void;
  onRoomThemeChange: (theme: RoomTheme) => void;
  onMoveStyleChange: (style: MoveStyle) => void;
  onPieceStyleChange: (style: PieceStyle) => void;
  onReset: () => void;
  onClose: () => void;
}

export function GameCustomizer({
  boardTheme,
  roomTheme,
  moveStyle,
  pieceStyle,
  onBoardThemeChange,
  onRoomThemeChange,
  onMoveStyleChange,
  onPieceStyleChange,
  onReset,
  onClose,
}: GameCustomizerProps) {
  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="choice-dialog theme-dialog" role="dialog" aria-modal="true" aria-labelledby="theme-title" data-testid="dialog-customize">
        <div className="theme-dialog-heading">
          <div>
            <span className="panel-kicker">MAKE IT YOURS</span>
            <h2 id="theme-title">Personalize your board.</h2>
            <p>Choose your colors and how you move. Your settings stay saved in this browser.</p>
          </div>
          <button type="button" className="theme-close" onClick={onClose} aria-label="Close customization" data-testid="button-close-customize"><X size={17} /></button>
        </div>

        <fieldset className="theme-section">
          <legend>Board</legend>
          <div className="theme-choice-grid">
            {boardThemes.map(theme => (
              <button
                key={theme.value}
                type="button"
                className={`theme-choice ${boardTheme === theme.value ? "theme-choice-active" : ""}`}
                onClick={() => onBoardThemeChange(theme.value)}
                aria-pressed={boardTheme === theme.value}
                data-testid={`button-board-theme-${theme.value}`}
              >
                <span className={`board-preview board-preview-${theme.value}`} aria-hidden="true"><i /><i /><i /><i /></span>
                <span>{theme.label}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="theme-section">
          <legend>Background</legend>
          <div className="theme-choice-grid">
            {roomThemes.map(theme => (
              <button
                key={theme.value}
                type="button"
                className={`theme-choice ${roomTheme === theme.value ? "theme-choice-active" : ""}`}
                onClick={() => onRoomThemeChange(theme.value)}
                aria-pressed={roomTheme === theme.value}
                data-testid={`button-room-theme-${theme.value}`}
              >
                <span className={`room-preview room-preview-${theme.value}`} aria-hidden="true" />
                <span>{theme.label}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="theme-section">
          <legend>Piece style</legend>
          <div className="piece-style-grid">
            {pieceStyles.map(style => (
              <button
                key={style.value}
                type="button"
                className={`piece-style-choice ${pieceStyle === style.value ? "theme-choice-active" : ""}`}
                onClick={() => onPieceStyleChange(style.value)}
                aria-pressed={pieceStyle === style.value}
                data-testid={`button-piece-style-${style.value}`}
              >
                <span className={`piece-style-preview piece-style-preview-${style.value}`} aria-hidden="true">
                  <i>{style.white}</i><i>{style.black}</i>
                </span>
                <span>{style.label}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="theme-section move-style-section">
          <legend>Move pieces</legend>
          <div className="move-style-options">
            <button type="button" className={`move-style-choice ${moveStyle === "click" ? "move-style-active" : ""}`} onClick={() => onMoveStyleChange("click")} aria-pressed={moveStyle === "click"} data-testid="button-move-style-click">
              <MousePointer2 size={17} /><span><strong>Click to move</strong><small>Select a piece, then its square</small></span>
            </button>
            <button type="button" className={`move-style-choice ${moveStyle === "drag" ? "move-style-active" : ""}`} onClick={() => onMoveStyleChange("drag")} aria-pressed={moveStyle === "drag"} data-testid="button-move-style-drag">
              <Hand size={17} /><span><strong>Drag pieces</strong><small>Grab a piece and drop it</small></span>
            </button>
          </div>
        </fieldset>

        <div className="theme-dialog-footer">
          <button type="button" className="theme-reset" onClick={onReset} data-testid="button-reset-theme"><RotateCcw size={14} /> Restore defaults</button>
          <button type="button" className="confirm-new-game" onClick={onClose} data-testid="button-done-customize">Done</button>
        </div>
      </section>
    </div>
  );
}
