/// <reference types="vite/client" />

declare module "*characters.json?catalog" {
  type Character = import("./types").CharacterData;
  const rows: [
    id: string,
    char: string,
    level: Character["level"],
    theme: Character["theme"],
    strokes: number,
    parts: [string[], string] | null,
  ][];
  export default rows;
}
