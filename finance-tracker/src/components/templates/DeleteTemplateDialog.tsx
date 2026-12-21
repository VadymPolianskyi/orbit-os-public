import { useTemplateStore } from '../../store/templateStore';
import { useFinancialStore } from '../../store/financialStore';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import type { SpendingTemplate } from '../../types';
import { t } from '../../i18n';

interface Props {
  template: SpendingTemplate;
  onClose: () => void;
}

/** Confirms deleting a recurring template; generated entries stay as standalone ones. */
export function DeleteTemplateDialog({ template, onClose }: Props) {
  const deleteTemplate = useTemplateStore((s) => s.deleteTemplate);
  const entries = useFinancialStore((s) => s.entries);
  const generated = entries.filter((e) => e.templateId === template.id).length;
  return (
    <ConfirmDialog
      title={t('btpl.delTitle')}
      message={
        <>
          <p>
            {t('btpl.delBody1')} <strong>{template.name}</strong> {t('btpl.delBody2')}
          </p>
          {generated > 0 && (
            <p className="mt-2">
              {t('btpl.delKept', { count: generated })}
            </p>
          )}
        </>
      }
      onConfirm={() => { deleteTemplate(template.id); onClose(); }}
      onCancel={onClose}
    />
  );
}
