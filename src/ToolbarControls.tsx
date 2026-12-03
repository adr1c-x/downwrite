import type { ComponentProps } from 'react';
import { Button } from './components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from './components/ui/tooltip';
import { shortcut, shortcutLabel } from './shortcuts';
import type { AppAction } from './shortcuts';

/** A toolbar icon button. `action` adds its keyboard shortcut to the tooltip. */
export function ToolButton({ label, active, action, children, className = '', ...props }: ComponentProps<typeof Button> & { label: string; active?: boolean; action?: AppAction }) {
  const keys = action && shortcut(action);
  return <Tooltip>
    <TooltipTrigger render={<Button variant={active ? 'secondary' : 'ghost'} size="icon" className={`toolbar-button ${className}`} aria-label={label} aria-pressed={active} onMouseDown={event => event.preventDefault()} {...props} />}>{children}</TooltipTrigger>
    <TooltipContent side="bottom">{label}{keys && <kbd className="tooltip-shortcut">{shortcutLabel(keys)}</kbd>}</TooltipContent>
  </Tooltip>;
}
