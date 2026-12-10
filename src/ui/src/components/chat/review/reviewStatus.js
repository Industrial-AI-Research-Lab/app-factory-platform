import {AlertTriangle, CheckCircle, XCircle} from 'lucide-react'

export const STATUS_CONFIG = {
  pending: {
    bgClass: 'bg-warning-soft border-warning-line',
    headerClass: 'text-warning',
    icon: AlertTriangle,
    iconClass: 'text-warning',
    borderClass: 'border-warning-line',
  },
  approved: {
    bgClass: 'bg-success-soft border-success-line',
    headerClass: 'text-success',
    icon: CheckCircle,
    iconClass: 'text-success',
    borderClass: 'border-success-line',
  },
  rejected: {
    bgClass: 'bg-danger-soft border-danger-line',
    headerClass: 'text-danger',
    icon: XCircle,
    iconClass: 'text-danger',
    borderClass: 'border-danger-line',
  },
  superseded: {
    bgClass: 'bg-paper border-hairline',
    headerClass: 'text-ash',
    icon: XCircle,
    iconClass: 'text-ash',
    borderClass: 'border-hairline',
  },
  cancelled: {
    bgClass: 'bg-paper border-hairline',
    headerClass: 'text-ash',
    icon: XCircle,
    iconClass: 'text-ash',
    borderClass: 'border-hairline',
  },
}

export const REVIEW_STATUS = {
  pending: 'Требует решения',
  approved: 'Утверждено',
  rejected: 'Отклонено',
  superseded: 'Заменено новой версией',
  cancelled: 'Отменено',
}

export const statusOf = message => message?.status || 'pending'
export const isPending = message => statusOf(message) === 'pending'
export const reviewStatusText = message => REVIEW_STATUS[statusOf(message)] || statusOf(message)
