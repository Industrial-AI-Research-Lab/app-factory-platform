import { maskBrand } from '../../utils/brand'
import ConfirmDialog from '../ConfirmDialog'
import { useTranslation } from '../../localization/useTranslation'

export default function DeleteUserDialog({ user, onClose, onConfirm }) {
  const t = useTranslation()
  return (
    <ConfirmDialog
      open={Boolean(user)}
      title={t('adminUi.deleteUser')}
      message={user ? t('adminUi.canNoLongerSignIn', { value1: maskBrand(user.name), value2: maskBrand(user.email) }) : undefined}
      confirmLabel={t('adminUi.deleteUserDialog.deleteUser')}
      variant="danger"
      onConfirm={onConfirm}
      onClose={onClose}
    />
  )
}
