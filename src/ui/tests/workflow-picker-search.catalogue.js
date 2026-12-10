const GRAPH = {
  nodes: [
    { id: 'start', type: 'start' },
    { id: 'plan', type: 'phase', phase_label: 'Plan', task_type: 'planning' },
    { id: 'end', type: 'end' },
  ],
  edges: [
    { from: 'start', to: 'plan' },
    { from: 'plan', to: 'end' },
  ],
}

const BUILD_SHORT = 'Requirements, plan, code and review in one run'
const BUILD_LONG = 'Agents bid in an auction for each task; the winner writes the code and a reviewer checks it before the output gate.'

const URBAN = [
  ['pzz_genplan_smoke', 'PZZ + GenPlan Smoke', 'Zoning and general plan smoke run'],
  ['testcycleworkflow_o2rl', 'TestCycleWorkflow', ''],
  ['testprostordataagents_antb', 'TestProstorDataAgents', ''],
  ['urban_master_planer_903c', 'Urban Master Planer', ''],
  ['urban_school_provisioning', 'Urban School Provisioning', 'Обеспеченность школами по кварталам', 'Считает доступность школ для каждого квартала.'],
  ['build_workflow_copy_r01n', 'urban-iterative-research', 'Iterative research over urban data'],
  ['urban_adaptive_research', 'urban_adaptive_research', 'Adaptive research plan for a district'],
  ['urban_blocksnet_a2a', '', 'BlocksNet scenario through A2A'],
  ['quick_urban_blocksnet_a2a', 'urban_blocksnet_a2a (Copy)', 'BlocksNet scenario through A2A'],
]

const ROWS = [
  ['__root__', 'default_build', 'Build Workflow', BUILD_SHORT, BUILD_LONG],
  ['__root__', 'new_workflow_l1lf', 'New Workflow', 'Scratch workflow for trying nodes'],
  ['__root__', 'build_hello_world_9om5', 'build workflow (simple)', 'Plan and code without the review step'],
  ['__root__', 'chat', '', 'Plain chat with one agent'],
  ['__root__', 'simple_coding_fsen', 'simple coding', 'One coding agent, one approval gate'],
  ['__system__', 'default_build', 'Build Workflow', BUILD_SHORT, BUILD_LONG],
  ['__system__', 'hitltest_uo2a', 'HITLTest', 'Human-in-the-loop gate check'],
  ['__system__', 'test_deploy_coscientist_a2a', 'test_deploy_coscientist_a2a', ''],
  ['__system__', 'urban_master_planer_903c_artifact_guard_v1', '', 'Три квартальных GeoJSON-слоя с fail-safe проверкой артефактов.', 'Fails the run when a layer file is missing.'],
  ['cooilman', 'h04_attachment_mcp_20260919', 'H04 attachment and MCP acceptance', 'Attachment upload and MCP tool acceptance'],
  ['cooilman', 'osdu_graph_plotly', 'OSDU Graph Plotly', 'Plots well data from the OSDU graph'],
  ['cooilman', 'b01_platform_check_20260912', '', 'Platform smoke check'],
  ['cooilman', 'b04_container_check_20260914', '', 'Container smoke check'],
  ['cooilman', 'b05_report_check_20260914', '', 'Report smoke check'],
  ['cooilman', 'ipr4_format_adapters_demo_jtc6', 'ipr4-format-adapters', 'Converts input formats for the IPR4 demo'],
  ['cooilman', 'ipr4_sql_supply_check', 'ipr4_sql_supply_check', 'Checks supply figures with SQL'],
  ['cooilman', 'osdu_graph_demo', '', 'OSDU graph demo'],
  ['cooilman', 'osdu_graph_demo_outer', 'osdu_graph_demo (Copy)', 'Copy of the OSDU graph demo'],
  ['cooilman', 'osdu_proxy_demo_2kn4', 'osdu_proxy_demo', 'Reads OSDU through the proxy'],
  ['coscientist', 'coscientist_demo_tm4f', 'CoScientist_demo', ''],
  ['demo', 'coscientist_demo_tm4f', 'CoScientist_demo', 'Hypothesis generation and ranking'],
  ...URBAN.map(row => ['urban', ...row]),
  ['urban', 'testprostordataagents_copy_swdd', 'TestProstorDataAgents (Copy)', ''],
  ...URBAN.map(row => ['urban_external', ...row]),
]

// trial owns no workflow, so picking only trial lists nothing.
export const TENANTS = ['cooilman', 'coscientist', 'demo', 'trial', 'urban', 'urban_external']

export function makeCatalogue() {
  return ROWS.map(([tenantId, name, displayName, short = '', long = ''], index) => ({
    id: `wf-${String(index + 1).padStart(2, '0')}`,
    tenant_id: tenantId,
    name,
    display_name: displayName || name,
    description: short,
    short_description: short,
    long_description: long,
    is_default: false,
    prompts: [],
    ...structuredClone(GRAPH),
  }))
}
