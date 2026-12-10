import { maskBrand } from '../utils/brand'
import { Button, Dialog } from './ui'
import { useTranslation } from '../localization/useTranslation'

const fill = (variant) => (variant === 'danger' ? 'danger-solid' : 'primary')

export default function ConfirmDialog({
  open,
  title,
  message,
  children,
  confirmLabel,
  cancelLabel,
  variant = 'danger',
  onConfirm,
  onClose,
  secondaryConfirmLabel,
  onSecondaryConfirm,
  secondaryVariant = 'primary',
}) {
  const t = useTranslation()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={maskBrand(title)}
      description={message ? maskBrand(message) : undefined}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {cancelLabel === undefined ? t('common.cancel') : cancelLabel}
          </Button>
          {secondaryConfirmLabel && typeof onSecondaryConfirm === 'function' && (
            <Button variant={fill(secondaryVariant)} onClick={onSecondaryConfirm}>
              {secondaryConfirmLabel}
            </Button>
          )}
          <Button variant={fill(variant)} onClick={onConfirm}>
            {confirmLabel === undefined ? t('common.confirm') : confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  )
}
