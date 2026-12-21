// Deterministic per-wallet color, shared by anywhere a wallet needs a
// consistent visual identity (chart series, table badges) without storing a
// color on the Wallet record itself — the same wallet always hashes to the
// same color everywhere in the app.
export const WALLET_PALETTE = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ef4444', '#ec4899', '#14b8a6', '#f97316', '#06b6d4', '#84cc16', '#6366f1', '#e11d48'];

export function walletColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) & 0xffff;
  return WALLET_PALETTE[h % WALLET_PALETTE.length];
}
