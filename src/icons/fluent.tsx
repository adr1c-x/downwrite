import { forwardRef, useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { FluentIcon } from '@fluentui/react-icons';
import type { LucideProps } from 'lucide-react';
import {
  PanelLeft16Regular, PanelLeft20Regular, TabDesktop16Regular, TabDesktop20Regular,
  TextNumberListLtr16Regular, TextNumberListLtr20Regular, DocumentAdd16Regular, DocumentAdd20Regular,
  FolderOpen16Regular, FolderOpen20Regular, DocumentText16Regular, DocumentText20Regular,
  Dismiss16Regular, Dismiss20Regular, ArrowUndo16Regular, ArrowUndo20Regular,
  ArrowRedo16Regular, ArrowRedo20Regular, Search16Regular, Search20Regular,
  WeatherSunny16Regular, WeatherSunny20Regular, WeatherMoon16Regular, WeatherMoon20Regular,
  Desktop16Regular, Desktop20Regular, Save16Regular, Save20Regular,
  Dismiss12Regular, Checkmark12Regular, Circle12Regular, ChevronDown12Regular, ChevronRight12Regular,
  MoreHorizontal16Regular, MoreHorizontal20Regular, MoreVertical16Regular, MoreVertical20Regular,
  Checkmark16Regular, Checkmark20Regular, Circle16Regular, Circle20Regular,
  Keyboard16Regular, Keyboard20Regular, Code16Regular, Code20Regular, ArrowSync16Regular, ArrowSync20Regular,
  Edit16Regular, Edit20Regular, SaveEdit20Regular,
  TextBold16Regular, TextBold20Regular, TextItalic16Regular, TextItalic20Regular,
  TextStrikethrough16Regular, TextStrikethrough20Regular, Link16Regular, Link20Regular,
  Table16Regular, Table20Regular, Image16Regular, Image20Regular,
  LineHorizontal120Regular, ChevronDown16Regular, ChevronDown20Regular,
  ChevronRight16Regular, ChevronRight20Regular, Add16Regular, Add20Regular,
  Delete16Regular, Delete20Regular, TableInsertColumn16Regular, TableInsertColumn20Regular,
  TableInsertRow16Regular, TableInsertRow20Regular, ArrowUp16Regular, ArrowUp20Regular,
  ArrowDown16Regular, ArrowDown20Regular, ArrowLeft16Regular, ArrowLeft20Regular,
  ArrowRight16Regular, ArrowRight20Regular, TextAlignLeft16Regular, TextAlignLeft20Regular,
  TextAlignCenter16Regular, TextAlignCenter20Regular, TextAlignRight16Regular, TextAlignRight20Regular,
  Settings16Regular, Settings20Regular, Info16Regular, Info20Regular, ScanText16Regular, ScanText20Regular,
  FullScreenMaximize16Regular, FullScreenMaximize20Regular, Open16Regular, Open20Regular,
} from '@fluentui/react-icons';

type Drawings = Partial<Record<12 | 16 | 20, FluentIcon>>;

function nearest(drawings: Drawings, size: number) {
  const sizes = Object.keys(drawings).map(Number) as (keyof Drawings)[];
  const best = sizes.reduce((a, b) => Math.abs(b - size) < Math.abs(a - size) ? b : a);
  return drawings[best]!;
}

function glyph(small: FluentIcon, regular: FluentIcon = small, tiny?: FluentIcon, lower16 = 0) {
  // Fluent draws each icon separately at 12, 16 and 20px. Use the drawing
  // nearest the rendered size, which the stylesheet often sets rather than
  // the size prop. The prop sets a zero-specificity default (.fluent-icon in
  // styles.css), so stylesheet sizes win, as they do over Lucide's width and
  // height attributes. lower16 moves a 16px drawing down by that many of its
  // units, for drawings that look high beside the other toolbar icons.
  const drawings: Drawings = { 16: small, 20: regular, ...(tiny && { 12: tiny }) };
  const Icon = forwardRef<SVGSVGElement, LucideProps>(function Glyph({
    size = 16, className, style, strokeWidth: _strokeWidth,
    absoluteStrokeWidth: _absoluteStrokeWidth, ...props
  }, ref) {
    const [rendered, setRendered] = useState(Number(size) || 16);
    const element = useRef<SVGSVGElement | null>(null);
    const setRef = useCallback((node: SVGSVGElement | null) => {
      element.current = node;
      if (typeof ref === 'function') ref(node); else if (ref) ref.current = node;
    }, [ref]);
    useLayoutEffect(() => {
      const width = element.current?.getBoundingClientRect().width;
      if (width) setRendered(width);
    });
    const Artwork = nearest(drawings, rendered);
    const nudge = Artwork === small && lower16 ? { translate: `0 ${lower16 / 16 * 100}%` } : undefined;
    return <Artwork {...props} ref={setRef}
      className={`fluent-icon${className ? ` ${className}` : ''}`}
      style={{ ...nudge, ...style, '--glyph-size': typeof size === 'number' ? `${size}px` : size } as CSSProperties} />;
  });
  Icon.displayName = `Glyph(${regular.displayName})`;
  return Icon;
}

export const PanelLeft = glyph(PanelLeft16Regular, PanelLeft20Regular);
export const PanelTop = glyph(TabDesktop16Regular, TabDesktop20Regular);
export const ListOrdered = glyph(TextNumberListLtr16Regular, TextNumberListLtr20Regular);
export const FilePlus2 = glyph(DocumentAdd16Regular, DocumentAdd20Regular);
export const FolderOpen = glyph(FolderOpen16Regular, FolderOpen20Regular);
export const FileText = glyph(DocumentText16Regular, DocumentText20Regular);
export const X = glyph(Dismiss16Regular, Dismiss20Regular, Dismiss12Regular);
export const Undo2 = glyph(ArrowUndo16Regular, ArrowUndo20Regular);
export const Redo2 = glyph(ArrowRedo16Regular, ArrowRedo20Regular);
export const Search = glyph(Search16Regular, Search20Regular);
export const Sun = glyph(WeatherSunny16Regular, WeatherSunny20Regular);
export const Moon = glyph(WeatherMoon16Regular, WeatherMoon20Regular);
export const Monitor = glyph(Desktop16Regular, Desktop20Regular);
export const Save = glyph(Save16Regular, Save20Regular);
export const MoreHorizontal = glyph(MoreHorizontal16Regular, MoreHorizontal20Regular);
export const MoreVertical = glyph(MoreVertical16Regular, MoreVertical20Regular);
export const Check = glyph(Checkmark16Regular, Checkmark20Regular, Checkmark12Regular);
export const Circle = glyph(Circle16Regular, Circle20Regular, Circle12Regular);
export const Keyboard = glyph(Keyboard16Regular, Keyboard20Regular);
export const RefreshCw = glyph(ArrowSync16Regular, ArrowSync20Regular);
export const Code2 = glyph(Code16Regular, Code20Regular);
export const PenLine = glyph(Edit16Regular, Edit20Regular);
export const Download = glyph(SaveEdit20Regular);
export const Bold = glyph(TextBold16Regular, TextBold20Regular);
export const Italic = glyph(TextItalic16Regular, TextItalic20Regular);
export const Strikethrough = glyph(TextStrikethrough16Regular, TextStrikethrough20Regular);
// Centered, the short link shape still reads as high next to taller icons; 1 sets it optically.
export const Link2 = glyph(Link16Regular, Link20Regular, undefined, 1);
export const Table2 = glyph(Table16Regular, Table20Regular);
export const ImageIcon = glyph(Image16Regular, Image20Regular);
export const Minus = glyph(LineHorizontal120Regular);
export const ChevronDown = glyph(ChevronDown16Regular, ChevronDown20Regular, ChevronDown12Regular);
export const ChevronRight = glyph(ChevronRight16Regular, ChevronRight20Regular, ChevronRight12Regular);
export const Plus = glyph(Add16Regular, Add20Regular);
export const Trash2 = glyph(Delete16Regular, Delete20Regular);
export const Columns3 = glyph(TableInsertColumn16Regular, TableInsertColumn20Regular);
export const Rows3 = glyph(TableInsertRow16Regular, TableInsertRow20Regular);
export const ArrowUp = glyph(ArrowUp16Regular, ArrowUp20Regular);
export const ArrowDown = glyph(ArrowDown16Regular, ArrowDown20Regular);
export const ArrowLeft = glyph(ArrowLeft16Regular, ArrowLeft20Regular);
export const ArrowRight = glyph(ArrowRight16Regular, ArrowRight20Regular);
export const AlignLeft = glyph(TextAlignLeft16Regular, TextAlignLeft20Regular);
export const AlignCenter = glyph(TextAlignCenter16Regular, TextAlignCenter20Regular);
export const AlignRight = glyph(TextAlignRight16Regular, TextAlignRight20Regular);
export const Settings = glyph(Settings16Regular, Settings20Regular);
export const Info = glyph(Info16Regular, Info20Regular);
export const Focus = glyph(ScanText16Regular, ScanText20Regular);
export const Maximize = glyph(FullScreenMaximize16Regular, FullScreenMaximize20Regular);
export const ExternalLink = glyph(Open16Regular, Open20Regular);
