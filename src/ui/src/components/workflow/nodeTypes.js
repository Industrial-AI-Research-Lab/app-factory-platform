import { Layers, Layers3, ListChecks, Network, Play, Rocket, ShieldCheck, Square, Wrench, Zap } from 'lucide-react'
import { palette } from '../../theme/palette'
import { NODE_TYPE_MAP } from '../../utils/workflow_serializer'
import StartNode from './StartNode'
import EndNode from './EndNode'
import PhaseNode from './PhaseNode'
import ApprovalGateNode from './ApprovalGateNode'
import ValidatorNode from './ValidatorNode'
import ToolNode from './ToolNode'
import MapNode from './MapNode'
import ExecutionNode from './ExecutionNode'
import A2aNode from './A2aNode'
import DeployNode from './DeployNode'

// Keyed by backend node type, in sidebar order. Each `classes` string is
// spelled out in full so Tailwind finds it in the source.
const NODE_TYPES = {
  start: {
    component: StartNode,
    label: 'Start',
    icon: Play,
    color: palette['node-start'],
    classes: 'bg-node-start-fill border-node-start-line text-node-start',
  },
  phase: {
    component: PhaseNode,
    label: 'Phase',
    icon: Layers,
    color: palette['node-phase'],
    classes: 'bg-node-phase-fill border-node-phase-line text-node-phase',
  },
  approval_gate: {
    component: ApprovalGateNode,
    label: 'Approval Gate',
    icon: ShieldCheck,
    color: palette['node-approval'],
    classes: 'bg-node-approval-fill border-node-approval-line text-node-approval',
  },
  validator: {
    component: ValidatorNode,
    label: 'Validator',
    icon: ListChecks,
    color: palette['node-validator'],
    classes: 'bg-node-validator-fill border-node-validator-line text-node-validator',
  },
  tool: {
    component: ToolNode,
    label: 'Tool',
    icon: Wrench,
    color: palette['node-tool'],
    classes: 'bg-node-tool-fill border-node-tool-line text-node-tool',
  },
  map: {
    component: MapNode,
    label: 'Map',
    icon: Layers3,
    color: palette['node-map'],
    classes: 'bg-node-map-fill border-node-map-line text-node-map',
  },
  execution: {
    component: ExecutionNode,
    label: 'Execution',
    icon: Zap,
    color: palette['node-execution'],
    classes: 'bg-node-execution-fill border-node-execution-line text-node-execution',
  },
  a2a_agent: {
    component: A2aNode,
    label: 'A2A Agent',
    icon: Network,
    color: palette['node-a2a'],
    classes: 'bg-node-a2a-fill border-node-a2a-line text-node-a2a',
  },
  deploy: {
    component: DeployNode,
    label: 'Deploy',
    icon: Rocket,
    color: palette['node-deploy'],
    classes: 'bg-node-deploy-fill border-node-deploy-line text-node-deploy',
  },
  end: {
    component: EndNode,
    label: 'End',
    icon: Square,
    color: palette['node-end'],
    classes: 'bg-node-end-fill border-node-end-line text-node-end',
  },
}

// `wrap` lets a read-only canvas decorate every renderer.
export function reactFlowNodeTypes(wrap = (component) => component) {
  return Object.fromEntries(
    Object.entries(NODE_TYPES).map(([type, { component }]) => [NODE_TYPE_MAP[type], wrap(component)]),
  )
}

export const NODE_PALETTE = Object.entries(NODE_TYPES).map(([type, { label, icon, classes }]) => ({
  type,
  label,
  icon,
  classes,
}))

export function nodeTypeColor(type) {
  return NODE_TYPES[type]?.color || palette.ash
}
