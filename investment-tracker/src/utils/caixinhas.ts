import type { Caixinha, StakingPosition, Transaction, Wallet } from '../types';

/**
 * "NuBank (Carro)" → "Carro", "Mercado Pago (Caixinha)" → "Caixinha". Inside its
 * own bank the prefix is noise; a name that is nothing but the bank's becomes a
 * plain "Caixinha" rather than an empty label.
 */
export function shortCaixinhaName(name: string, walletName: string): string {
  const trimmed = name.trim();
  const prefix = walletName.trim().toLowerCase();
  let rest = trimmed;
  if (prefix && trimmed.toLowerCase().startsWith(prefix)) rest = trimmed.slice(prefix.length);
  rest = rest.replace(/^[\s\-–—·:()]+|[\s\-–—·:()]+$/g, '');
  return rest || 'Caixinha';
}

/** Where a transaction's money sits: "NuBank" or "NuBank · Carro". */
export function walletLabel(t: Pick<Transaction, 'walletId' | 'caixinhaId'>, wallets: Wallet[]): string {
  const wallet = wallets.find((w) => w.id === t.walletId);
  if (!wallet) return '—';
  const caixinha = t.caixinhaId ? wallet.caixinhas?.find((c) => c.id === t.caixinhaId) : undefined;
  return caixinha ? `${wallet.name} · ${caixinha.name}` : wallet.name;
}

export interface FoldInput {
  wallets: Wallet[];
  transactions: Transaction[];
  staking?: StakingPosition[];
}

export interface FoldResult extends Required<FoldInput> {
  /** How many sub-wallets were turned into caixinhas. */
  folded: number;
}

function withoutParentId(w: Wallet): Wallet {
  const copy = { ...w };
  delete copy.parentId;
  return copy;
}

/**
 * Turns the old "caixinha = wallet with a parentId" shape into the current one:
 * the child wallet disappears, its transactions move to the parent wallet tagged
 * with a caixinha, and the parent lists it in `caixinhas`.
 *
 * The caixinha **keeps the child wallet's id**. Anything outside this app that was
 * pointed at that id — the finance app's savings goals link to wallet ids — keeps
 * resolving (see `savingsSelectors`).
 *
 * Idempotent: with no `parentId` wallets left it returns its input untouched.
 * A `parentId` that points at a wallet that doesn't exist is dropped and the
 * wallet stays a wallet — folding it somewhere would lose its transactions.
 */
export function foldCaixinhaWallets({ wallets, transactions, staking = [] }: FoldInput): FoldResult {
  const byId = new Map(wallets.map((w) => [w.id, w]));
  const rootOf = (w: Wallet): Wallet | null => {
    let current = w;
    for (let hops = 0; hops < 8 && current.parentId; hops++) {
      const parent = byId.get(current.parentId);
      if (!parent) return null;
      current = parent;
    }
    return current.parentId ? null : current;
  };

  const rootOfChild = new Map<string, Wallet>();
  for (const w of wallets) {
    if (!w.parentId) continue;
    const root = rootOf(w);
    if (root && root.id !== w.id) rootOfChild.set(w.id, root);
  }
  if (rootOfChild.size === 0) {
    // Dangling parentId only: clear the stale field, nothing else to do.
    const needsClean = wallets.some((w) => w.parentId);
    return {
      wallets: needsClean ? wallets.map(withoutParentId) : wallets,
      transactions,
      staking,
      folded: 0,
    };
  }

  const added = new Map<string, Caixinha[]>();
  for (const w of wallets) {
    const root = rootOfChild.get(w.id);
    if (!root) continue;
    const list = added.get(root.id) ?? [];
    list.push({ id: w.id, name: shortCaixinhaName(w.name, root.name) });
    added.set(root.id, list);
  }

  const nextWallets = wallets
    .filter((w) => !rootOfChild.has(w.id))
    .map((w) => {
      const rest = withoutParentId(w);
      const extra = added.get(w.id);
      if (!extra) return rest;
      const existing = rest.caixinhas ?? [];
      return { ...rest, caixinhas: [...existing, ...extra.filter((c) => !existing.some((e) => e.id === c.id))] };
    });

  const nextTransactions = transactions.map((t) => {
    const root = rootOfChild.get(t.walletId);
    return root ? { ...t, walletId: root.id, caixinhaId: t.walletId } : t;
  });
  const nextStaking = staking.map((p) => {
    const root = p.walletId ? rootOfChild.get(p.walletId) : undefined;
    return root ? { ...p, walletId: root.id } : p;
  });

  return { wallets: nextWallets, transactions: nextTransactions, staking: nextStaking, folded: rootOfChild.size };
}

/** Key of the pot a transaction sits in: the caixinha's id, or '' for the wallet's main balance (also for an id the wallet no longer lists). */
export function caixinhaKeyOf(t: Pick<Transaction, 'caixinhaId'>, wallet: Pick<Wallet, 'caixinhas'>): string {
  return t.caixinhaId && wallet.caixinhas?.some((c) => c.id === t.caixinhaId) ? t.caixinhaId : '';
}
