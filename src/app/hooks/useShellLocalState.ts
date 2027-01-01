import { useState, type Dispatch, type SetStateAction } from 'react';

// AppShell-local UI state atoms. AppShell previously declared the same
// state triple/pair five/three times inline (one per mask painter, one
// per async MediaPipe/depth task); these hooks own that shape once so
// AppShell only wires names to panels.

export type MaskTool = 'brush' | 'eraser';

export interface MaskEditorState {
  editing: boolean;
  setEditing: Dispatch<SetStateAction<boolean>>;
  tool: MaskTool;
  setTool: Dispatch<SetStateAction<MaskTool>>;
  dockEl: HTMLDivElement | null;
  setDockEl: Dispatch<SetStateAction<HTMLDivElement | null>>;
}

/** One mask-painter overlay: open flag + brush/eraser + dock element. */
export function useMaskEditorState(): MaskEditorState {
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<MaskTool>('brush');
  const [dockEl, setDockEl] = useState<HTMLDivElement | null>(null);
  return { editing, setEditing, tool, setTool, dockEl, setDockEl };
}

export interface AsyncTaskState {
  running: boolean;
  setRunning: Dispatch<SetStateAction<boolean>>;
  status: string | null;
  setStatus: Dispatch<SetStateAction<string | null>>;
}

/** One background detection task: running flag + status line. */
export function useAsyncTaskState(): AsyncTaskState {
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  return { running, setRunning, status, setStatus };
}
