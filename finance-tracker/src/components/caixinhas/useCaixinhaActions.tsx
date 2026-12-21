import { useState } from 'react';
import { canDeleteDeposit, useCaixinhaStore } from '../../store/caixinhaStore';
import { useFinancialStore } from '../../store/financialStore';
import type { Caixinha, CaixinhaMovement } from '../../types';
import { formatBRL } from '../../utils/formatters';
import { caixinhaTotals } from '../../selectors/caixinhaSelectors';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { CaixinhaMovementModal } from './CaixinhaMovementModal';
import { CaixinhaForm } from './CaixinhaForm';
import { CaixinhaDetailModal } from './CaixinhaDetailModal';
import { useCaixinhaPlan } from '../../hooks/useCaixinhaFlow';
import { t } from '../../i18n';

type Pending =
  | { kind: 'deposit' | 'withdrawal'; caixinha: Caixinha; target?: string }
  | { kind: 'edit-movement'; caixinha: Caixinha; movement: CaixinhaMovement }
  | { kind: 'delete-movement'; caixinha: Caixinha; movement: CaixinhaMovement }
  | { kind: 'edit'; caixinha: Caixinha }
  | { kind: 'new'; initial?: Partial<Pick<Caixinha, 'cardId' | 'color'>> }
  | { kind: 'close'; caixinha: Caixinha; balance: number }
  | { kind: 'delete'; caixinha: Caixinha };

/**
 * Every modal a caixinha opens, in one place, so the Pagamentos tab and the
 * Dashboard strip behave identically. Returns the actions plus `modals` to render.
 */
export function useCaixinhaActions() {
  const [pending, setPending] = useState<Pending | null>(null);
  // The detail view stays open underneath: hidden while one of its actions is up, back when it closes.
  const [detailId, setDetailId] = useState<string | null>(null);
  const { plan } = useCaixinhaPlan();
  const store = useCaixinhaStore();
  const entries = useFinancialStore((s) => s.entries);
  const close = () => setPending(null);

  function requestClose(c: Caixinha) {
    const { balance } = caixinhaTotals(c);
    if (balance > 0) setPending({ kind: 'close', caixinha: c, balance });
    else store.closeCaixinha(c.id);
  }

  const modals = (() => {
    if (!pending) return null;
    switch (pending.kind) {
      case 'deposit':
      case 'withdrawal':
        return <CaixinhaMovementModal caixinha={pending.caixinha} mode={pending.kind} target={pending.target} onClose={close} />;
      case 'edit':
        return <CaixinhaForm caixinha={pending.caixinha} onClose={close} />;
      case 'new':
        return <CaixinhaForm initial={pending.initial} onClose={close} />;
      case 'edit-movement':
        return <CaixinhaMovementModal caixinha={pending.caixinha} mode={pending.movement.type === 'withdrawal' ? 'withdrawal' : 'deposit'} movement={pending.movement} onClose={close} />;
      case 'delete-movement': {
        const m = pending.movement;
        const paidEntry = m.entryId ? entries.find((e) => e.id === m.entryId) : undefined;
        const reserved = m.type === 'deposit' && !!(m.purchaseEntryId || m.installmentPlanId || m.faturaYm || m.forEntryIds?.length);
        const unlink = reserved ? () => { store.unlinkDeposit(pending.caixinha.id, m.id); close(); } : undefined;
        if (m.type === 'deposit' && !canDeleteDeposit(pending.caixinha, m)) {
          // Its money already left (resgatado or paid): deleting it would take it out twice.
          return (
            <ConfirmDialog
              title={t('caixinha.cantDeleteTitle')}
              message={<>{t('caixinha.cantDeleteMsg', { amount: formatBRL(m.amount), balance: formatBRL(caixinhaTotals(pending.caixinha).balance) })}{unlink && t('caixinha.cantDeleteUnlink')}</>}
              hideConfirm
              secondaryLabel={unlink && t('caixinha.unlinkBtn')}
              onSecondary={unlink}
              onConfirm={close}
              onCancel={close}
            />
          );
        }
        return (
          <ConfirmDialog
            title={m.type === 'deposit' ? t('caixinha.delDepositTitle') : m.type === 'withdrawal' ? t('caixinha.delWithdrawalTitle') : t('caixinha.delPaymentTitle')}
            message={
              m.type === 'payment'
                ? <>{t('caixinha.delPaymentMsg', { amount: formatBRL(m.amount), what: paidEntry ? `«${paidEntry.name}»` : t('caixinha.theEntry') })}</>
                : m.transferId
                  ? <>{t('caixinha.delTransferMsg')}</>
                  : <>{t('caixinha.delMovementMsg', { amount: formatBRL(m.amount), reservation: reserved ? t('caixinha.withReservation') : '', where: m.type === 'deposit' ? t('caixinha.asAccount') : t('caixinha.asPot') })}{unlink && t('caixinha.orUnlink')}</>
            }
            confirmLabel={t('caixinha.deleteBtn')}
            secondaryLabel={unlink && t('caixinha.unlinkBtn')}
            onSecondary={unlink}
            onConfirm={() => { store.deleteMovement(pending.caixinha.id, m.id); close(); }}
            onCancel={close}
          />
        );
      }
      case 'close': {
        const c = pending.caixinha;
        return (
          <ConfirmDialog
            title={t('caixinha.closeTitle', { name: c.name })}
            message={<>{t('caixinha.closeMsgPre')}<strong>{formatBRL(pending.balance)}</strong>{t('caixinha.closeMsgPost')}</>}
            confirmLabel={t('caixinha.closeConfirm')}
            onConfirm={() => { store.closeCaixinha(c.id); close(); }}
            onCancel={close}
          />
        );
      }
      case 'delete': {
        const c = pending.caixinha;
        const paid = caixinhaTotals(c).paid;
        return (
          <ConfirmDialog
            title={t('caixinha.removeTitle', { name: c.name })}
            message={<>{t('caixinha.removeMsg')}{paid > 0 && t('caixinha.removePaid', { amount: formatBRL(paid) })}{t('caixinha.removeHint')}</>}
            confirmLabel={t('common.delete')}
            onConfirm={() => { store.deleteCaixinha(c.id); close(); }}
            onCancel={close}
          />
        );
      }
    }
  })();

  const api = {
    open: (c: Caixinha) => setDetailId(c.id),
    deposit: (c: Caixinha, target?: string) => setPending({ kind: 'deposit', caixinha: c, target }),
    withdraw: (c: Caixinha) => setPending({ kind: 'withdrawal', caixinha: c }),
    editMovement: (c: Caixinha, movement: CaixinhaMovement) => setPending({ kind: 'edit-movement', caixinha: c, movement }),
    deleteMovement: (c: Caixinha, movement: CaixinhaMovement) => setPending({ kind: 'delete-movement', caixinha: c, movement }),
    edit: (c: Caixinha) => setPending({ kind: 'edit', caixinha: c }),
    create: (initial?: Partial<Pick<Caixinha, 'cardId' | 'color'>>) => setPending({ kind: 'new', initial }),
    requestClose,
    reopen: (c: Caixinha) => store.reopenCaixinha(c.id),
    remove: (c: Caixinha) => setPending({ kind: 'delete', caixinha: c }),
  };
  const detail = detailId ? store.caixinhas.find((c) => c.id === detailId) : undefined;

  return {
    ...api,
    modals: (
      <>
        {detail && !pending && (
          <CaixinhaDetailModal caixinha={detail} plan={plan} actions={api} onClose={() => setDetailId(null)} />
        )}
        {modals}
      </>
    ),
  };
}

export type CaixinhaActions = ReturnType<typeof useCaixinhaActions>;
