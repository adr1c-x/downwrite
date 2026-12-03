import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { isTauri } from '@tauri-apps/api/core';
import { TooltipProvider } from './components/ui/tooltip';
import './ui.css';
import './styles.css';
import './platform.css';

// Development previews can show another platform's appearance with ?platform=windows.
const previewPlatform = import.meta.env.DEV ? new URLSearchParams(location.search).get('platform') : null;
document.documentElement.dataset.platform = previewPlatform ?? __DOWNWRITE_PLATFORM__;
document.documentElement.dataset.shell = isTauri() ? 'desktop' : 'browser';

class ErrorBoundary extends React.Component<React.PropsWithChildren, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() { return { error: true }; }
  render() {
    return this.state.error ? <div className="startup"><h1>Unable to load editor</h1><p>Your saved files and recovery drafts are still there.</p><button onClick={() => location.reload()}>Reload</button></div> : this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(<ErrorBoundary><TooltipProvider delay={500}><App /></TooltipProvider></ErrorBoundary>);
