// 이 스크립트가 쓰는 Scriptable API만 적었다
declare class Color { constructor(hex: string, alpha?: number); static dynamic(light: Color, dark: Color): Color }
declare class Font { static systemFont(n: number): Font; static boldSystemFont(n: number): Font; static mediumSystemFont(n: number): Font }
declare class Size { constructor(w: number, h: number) }
declare interface WText { font: Font; textColor: Color; lineLimit: number; minimumScaleFactor: number }
declare interface WStack {
  addText(s: string): WText; addStack(): WStack; addSpacer(n?: number | null): unknown
  layoutVertically(): void; layoutHorizontally(): void; centerAlignContent(): void
  size: Size; backgroundColor: Color; cornerRadius: number; spacing: number; url: string
  setPadding(t: number, l: number, b: number, r: number): void
}
declare class ListWidget {
  addText(s: string): WText; addStack(): WStack; addSpacer(n?: number | null): unknown
  backgroundColor: Color; url: string; refreshAfterDate: Date
  setPadding(t: number, l: number, b: number, r: number): void
  presentSmall(): Promise<void>; presentMedium(): Promise<void>; presentLarge(): Promise<void>
}
declare class Alert {
  title: string; message: string
  addTextField(placeholder: string, text?: string): unknown; textFieldValue(i: number): string
  addAction(t: string): void; addCancelAction(t: string): void; addDestructiveAction(t: string): void
  presentAlert(): Promise<number>
}
/** 브라우저의 Request와 이름이 같아 따로 적었다 */
interface ScriptableRequest {
  method: string; headers: Record<string, string>; body: string; timeoutInterval: number
  response: { statusCode: number }; loadJSON(): Promise<any>
}
declare const Keychain: { contains(k: string): boolean; get(k: string): string; set(k: string, v: string): void; remove(k: string): void }
declare const FileManager: { local(): { documentsDirectory(): string; joinPath(a: string, b: string): string; fileExists(p: string): boolean; readString(p: string): string; writeString(p: string, s: string): void; remove(p: string): void } }
declare const Calendar: { forEvents(): Promise<{ title: string }[]> }
declare const CalendarEvent: { between(a: Date, b: Date, c?: unknown[]): Promise<{ identifier: string; title: string | null; startDate: Date; endDate: Date; calendar: { title: string } }[]> }
declare const config: { runsInWidget: boolean; widgetFamily?: string }
declare const Script: { setWidget(w: ListWidget): void; complete(): void }
declare const __SUPABASE_URL__: string
declare const __SUPABASE_KEY__: string
declare const __SITE_URL__: string
