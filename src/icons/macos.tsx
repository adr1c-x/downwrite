import { forwardRef } from 'react';
import SFIcon from '@bradleyhodges/sfsymbols-react/unstyled';
import type { IconDefinition } from '@bradleyhodges/sfsymbols-react/unstyled';
import type { LucideProps } from 'lucide-react';
import {
  sfSidebarLeft, sfRectangleSplit1x2, sfDocumentBadgePlus, sfFolder,
  sfTextDocument, sfXmark, sfArrowUturnBackward, sfArrowUturnForward,
  sfMagnifyingglass, sfSunMax, sfMoon, sfDisplay, sfSquareAndArrowDown,
  sfEllipsis, sfCheckmark, sfCircle, sfKeyboard,
  sfChevronLeftForwardslashChevronRight, sfPencilLine, sfArrowDownDocument, sfArrowClockwise,
  sfBold, sfItalic, sfStrikethrough, sfLink, sfTablecells, sfPhoto, sfMinus,
  sfChevronDown, sfChevronRight, sfPlus, sfTrash, sfRectangleSplit3x1,
  sfArrowUp, sfArrowDown, sfArrowLeft, sfArrowRight,
  sfTextAlignleft, sfTextAligncenter, sfTextAlignright, sfListNumber,
  sfGearshape, sfInfoCircle, sfDocumentViewfinder, sfArrowUpLeftAndArrowDownRight, sfArrowUpRightSquare,
} from '@bradleyhodges/sfsymbols';

function symbol(icon: IconDefinition, vertical = false) {
  // Exported paths are cropped to each symbol's bounds but share Apple's point
  // units. Center every symbol in the same-sized frame, as AppKit does, so
  // wide symbols (ellipsis) and tall ones (bold) keep their relative scale.
  // Taller symbols may overflow the slot slightly, which the stylesheet allows.
  const [x, y, width, height] = icon.viewBox.split(/\s+/).map(Number);
  const frame = 22;
  const artwork = { ...icon, viewBox: `${x + width / 2 - frame / 2} ${y + height / 2 - frame / 2} ${frame} ${frame}` };
  const Icon = forwardRef<SVGSVGElement, LucideProps>(function Symbol({
    size = 16, className, style, strokeWidth: _strokeWidth,
    absoluteStrokeWidth: _absoluteStrokeWidth, ...props
  }, ref) {
    return <SFIcon {...props} ref={ref} icon={artwork} size={size} color="currentColor"
      className={`sf-symbol${className ? ` ${className}` : ''}`}
      style={vertical ? { ...style, transform: 'rotate(90deg)' } : style}
      data-symbol={icon.sourceName} />;
  });
  Icon.displayName = `Symbol(${icon.sourceName})`;
  return Icon;
}

export const PanelLeft = symbol(sfSidebarLeft);
export const PanelTop = symbol(sfRectangleSplit1x2);
export const FilePlus2 = symbol(sfDocumentBadgePlus);
export const FolderOpen = symbol(sfFolder);
export const FileText = symbol(sfTextDocument);
export const X = symbol(sfXmark);
export const Undo2 = symbol(sfArrowUturnBackward);
export const Redo2 = symbol(sfArrowUturnForward);
export const Search = symbol(sfMagnifyingglass);
export const Sun = symbol(sfSunMax);
export const Moon = symbol(sfMoon);
export const Monitor = symbol(sfDisplay);
export const Save = symbol(sfSquareAndArrowDown);
export const MoreHorizontal = symbol(sfEllipsis);
export const MoreVertical = symbol(sfEllipsis, true);
export const Check = symbol(sfCheckmark);
export const Circle = symbol(sfCircle);
export const Keyboard = symbol(sfKeyboard);
export const RefreshCw = symbol(sfArrowClockwise);
export const Code2 = symbol(sfChevronLeftForwardslashChevronRight);
export const PenLine = symbol(sfPencilLine);
export const Download = symbol(sfArrowDownDocument);
export const Bold = symbol(sfBold);
export const Italic = symbol(sfItalic);
export const Strikethrough = symbol(sfStrikethrough);
export const Link2 = symbol(sfLink);
export const Table2 = symbol(sfTablecells);
export const ImageIcon = symbol(sfPhoto);
export const Minus = symbol(sfMinus);
export const ChevronDown = symbol(sfChevronDown);
export const ChevronRight = symbol(sfChevronRight);
export const Plus = symbol(sfPlus);
export const Trash2 = symbol(sfTrash);
export const Columns3 = symbol(sfRectangleSplit3x1);
export const Rows3 = symbol(sfRectangleSplit1x2);
export const ArrowUp = symbol(sfArrowUp);
export const ArrowDown = symbol(sfArrowDown);
export const ArrowLeft = symbol(sfArrowLeft);
export const ArrowRight = symbol(sfArrowRight);
export const AlignLeft = symbol(sfTextAlignleft);
export const AlignCenter = symbol(sfTextAligncenter);
export const AlignRight = symbol(sfTextAlignright);
export const ListOrdered = symbol(sfListNumber);
export const Settings = symbol(sfGearshape);
export const Info = symbol(sfInfoCircle);
export const Focus = symbol(sfDocumentViewfinder);
export const Maximize = symbol(sfArrowUpLeftAndArrowDownRight);
export const ExternalLink = symbol(sfArrowUpRightSquare);
