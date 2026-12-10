import { useMemo } from 'react'
import { useTranslation } from './useTranslation'

export function useFlowLabels() {
  const t = useTranslation()
  return useMemo(() => {
    const directions = {
      left: t('workflowUi.flow.left'),
      right: t('workflowUi.flow.right'),
      up: t('workflowUi.flow.up'),
      down: t('workflowUi.flow.down'),
    }
    return {
      'node.a11yDescription.default': t('workflowUi.flow.nodeKeyboardDisabled'),
      'node.a11yDescription.keyboardDisabled': t('workflowUi.flow.nodeDefault'),
      'node.a11yDescription.ariaLiveMessage': ({ direction, x, y }) => {
        const label = directions[direction]
        return label
          ? t('workflowUi.flow.moved', { direction: label, x, y })
          : t('workflowUi.flow.position', { x, y })
      },
      'edge.a11yDescription.default': t('workflowUi.flow.edgeDefault'),
      'controls.ariaLabel': t('workflowUi.flow.controls'),
      'controls.zoomIn.ariaLabel': t('workflowUi.flow.zoomIn'),
      'controls.zoomOut.ariaLabel': t('workflowUi.flow.zoomOut'),
      'controls.fitView.ariaLabel': t('workflowUi.flow.fitView'),
      'controls.interactive.ariaLabel': t('workflowUi.flow.interactive'),
      'minimap.ariaLabel': t('workflowUi.flow.minimap'),
      'handle.ariaLabel': t('workflowUi.flow.handle'),
    }
  }, [t])
}
