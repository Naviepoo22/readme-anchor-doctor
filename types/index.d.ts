export type Severity = "error" | "warning";

export type DiagnosticCode =
  | "missing-file"
  | "missing-anchor"
  | "case-mismatch"
  | "ignored-target"
  | "self-anchor-missing"
  | "malformed-link";

export interface Diagnostic {
  severity: Severity;
  code: DiagnosticCode;
  file: string;
  line: number;
  column: number;
  target: string;
  message: string;
}

export interface DoctorOptions {
  root?: string;
  paths?: string[];
  include?: string[];
  ignore?: string[];
  gitignore?: boolean;
}

export interface DoctorResult {
  ok: boolean;
  errorCount: number;
  warningCount: number;
  filesScanned: string[];
  diagnostics: Diagnostic[];
}

export function scanMarkdownLinks(options?: DoctorOptions): Promise<DoctorResult>;
export function slugifyGitHubHeading(headingText: string, existing?: Map<string, number>): string;
