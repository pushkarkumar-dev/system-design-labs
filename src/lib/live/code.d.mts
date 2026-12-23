export interface CodeLine { n: number; text: string; tab: number; html: string; gap: boolean }
export interface CodePiece { id: string; file: string; from: number; to: number; lines: CodeLine[] }
export function paint(text: string, kind: string): string;
export function readCode(slug: string, code: Record<string, { file: string; after: string; lines: string[] }>, root?: string): Record<string, CodePiece>;
export function bare(text: string, kind: string): string;
