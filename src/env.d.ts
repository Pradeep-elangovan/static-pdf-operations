/// <reference types="vite/client" />

declare module '@neslinesli93/qpdf-wasm' {
  interface QpdfModule {
    FS: {
      writeFile(path: string, data: Uint8Array): void;
      readFile(path: string): Uint8Array;
    };
    callMain(args: string[]): number;
  }
  export default function createModule(options?: Record<string, unknown>): Promise<QpdfModule>;
}
