export const MAX_BATCH: number
export function fold(value: unknown): string
export function parseListingMessage(text: string, locations?: Array<{ district: string; neighborhood: string }>): Record<string, any>
export function splitWhatsAppExport(content: string): Array<{ date: string; sender: string; text: string }>
export function createIngest(db: any, mediaDirectory: string): (workspaceId: string, body: Record<string, any>) => { summary: { total: number; created: number; matched: number; attached: number; skipped: number; duplicates: number }; results: Array<Record<string, any>> }
