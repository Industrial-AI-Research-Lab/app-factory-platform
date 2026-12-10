import { useTranslation } from '../localization/useTranslation'
import { CheckCircle, Circle, ChevronRight, ChevronDown, Layers, Clock, Link2, AlertCircle } from 'lucide-react'
import { useState } from 'react'
import { maskBrand, maskBrandJson } from '../utils/brand'

export default function PlanDisplay({ data }) {
  const t = useTranslation()
  // Handle both direct plan data and wrapped {plan: {...}} structure
  const planData = data?.context_snapshot?.plan || data?.plan || data
  
  if (!planData || !planData.tasks) {
    return (
      <div className="text-ash p-4">
        {t('projectsUi.planDisplay.noPlanDataAvailable')}
        {data && (
          <pre className="text-xs mt-2 text-ash">
            {maskBrandJson(data)}
          </pre>
        )}
      </div>
    )
  }

  const mainGoal = planData.main_goal || planData.goal || "Project Goal"
  const tasks = planData.tasks || []

  return (
    <div className="space-y-6">
      {/* Main Goal */}
      <div className="bg-info-soft rounded-lg p-4 border border-info-line">
        <div className="flex items-center gap-2 mb-2">
          <Layers className="w-5 h-5 text-info" />
          <h3 className="text-lg font-semibold text-info">{t('projectsUi.planDisplay.projectGoal')}</h3>
        </div>
        <p className="text-ink text-base">{maskBrand(mainGoal)}</p>
        <div className="mt-3 flex items-center gap-4 text-sm">
          <span className="text-ash">
            {t('projectsUi.planDisplay.totalTasks')}{' '}<span className="text-info font-semibold">{countAllTasks(tasks)}</span>
          </span>
          <span className="text-ash">
            {t('projectsUi.planDisplay.mainTasks')}{' '}<span className="text-info font-semibold">{tasks.length}</span>
          </span>
        </div>
      </div>

      {/* Task List */}
      <div className="space-y-3">
        {tasks.map((task, idx) => (
          <TaskCard key={task.task_id || idx} task={task} index={idx + 1} />
        ))}
      </div>

      {/* Summary Stats */}
      <TaskSummary tasks={tasks} />
    </div>
  )
}

function TaskCard({ task, index, isSubtask = false, depth = 0 }) {
  const t = useTranslation()
  const [isExpanded, setIsExpanded] = useState(!isSubtask)
  
  // Handle both string subtasks and object subtasks
  const taskObj = typeof task === 'string' ? { description: task } : task
  const hasSubtasks = taskObj.subtasks && taskObj.subtasks.length > 0
  
  const complexityColor = {
    1: 'bg-success-soft text-success',
    2: 'bg-info-soft text-info',
    3: 'bg-warning-soft text-warning',
    4: 'bg-warning-soft text-warning',
    5: 'bg-danger-soft text-danger'
  }[taskObj.complexity || 3] || 'bg-mist text-graphite'

  const typeColor = {
    'setup': 'bg-violet-soft text-violet',
    'coding': 'bg-info-soft text-info',
    'testing': 'bg-success-soft text-success',
    'integration': 'bg-warning-soft text-warning',
    'deployment': 'bg-warning-soft text-warning',
    'documentation': 'bg-mist text-graphite'
  }[taskObj.type?.toLowerCase()] || 'bg-mist text-graphite'

  const indentClass = depth > 0 ? `ml-${Math.min(depth * 6, 12)}` : ''

  return (
    <div className={`${indentClass}`}>
      <div className={`bg-paper rounded-lg border ${
        isSubtask ? 'border-hairline' : 'border-hairline'
      } overflow-hidden`}>
        {/* Task Header */}
        <div 
          className={`p-4 ${hasSubtasks ? 'cursor-pointer hover:bg-mist-soft' : ''}`}
          onClick={() => hasSubtasks && setIsExpanded(!isExpanded)}
        >
          <div className="flex items-start gap-3">
            {/* Expand/Collapse Icon */}
            {hasSubtasks ? (
              isExpanded ? (
                <ChevronDown className="w-5 h-5 text-ash mt-0.5 flex-shrink-0" />
              ) : (
                <ChevronRight className="w-5 h-5 text-ash mt-0.5 flex-shrink-0" />
              )
            ) : (
              <Circle className="w-5 h-5 text-ash mt-0.5 flex-shrink-0" />
            )}

            {/* Task Content */}
            <div className="flex-1 min-w-0">
              {/* Task Number & Description */}
              <div className="flex items-start gap-2 mb-2">
                <span className={`px-2 py-0.5 rounded text-xs font-semibold ${
                  isSubtask ? 'bg-mist text-graphite' : 'bg-info-soft text-info'
                }`}>
                  {isSubtask ? '↳' : `#${index}`}
                </span>
                <h4 className="text-ink font-medium flex-1">
                  {maskBrand(taskObj.description || taskObj.name || 'Unnamed task')}
                </h4>
              </div>

              {/* Task Metadata */}
              <div className="flex flex-wrap gap-2 mb-2">
                {/* Type */}
                {taskObj.type && (
                  <span className={`px-2 py-0.5 rounded text-xs ${typeColor}`}>
                    {maskBrand(taskObj.type)}
                  </span>
                )}

                {/* Complexity */}
                {taskObj.complexity && (
                  <span className={`px-2 py-0.5 rounded text-xs ${complexityColor}`}>
                    {t('projectsUi.planDisplay.complexity')}{' '}{taskObj.complexity}/5
                  </span>
                )}

                {/* Subtask Count */}
                {hasSubtasks && (
                  <span className="px-2 py-0.5 rounded text-xs bg-mist text-graphite">
                    {t('projectsUi.planDisplay.subtasks', { count: taskObj.subtasks.length })}
                  </span>
                )}
              </div>

              {/* Dependencies */}
              {taskObj.dependencies && taskObj.dependencies.length > 0 && (
                <div className="flex items-center gap-2 text-xs text-ash mb-2">
                  <Link2 className="w-3 h-3" />
                  <span>{t('projectsUi.planDisplay.dependsOn')}{' '}{taskObj.dependencies.join(', ')}</span>
                </div>
              )}

              {/* Input/Output Specs */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                {taskObj.input_spec && Object.keys(taskObj.input_spec).length > 0 && (
                  <div className="bg-canvas rounded p-2 border border-hairline">
                    <div className="text-ash mb-1">{t('projectsUi.planDisplay.input')}</div>
                    <div className="text-graphite">
                      {maskBrand(typeof taskObj.input_spec === 'string'
                        ? taskObj.input_spec
                        : Object.entries(taskObj.input_spec).map(([k, v]) => `${k}: ${v}`).join(', ')
                      )}
                    </div>
                  </div>
                )}

                {taskObj.output_spec && Object.keys(taskObj.output_spec).length > 0 && (
                  <div className="bg-canvas rounded p-2 border border-hairline">
                    <div className="text-ash mb-1">{t('projectsUi.planDisplay.output')}</div>
                    <div className="text-graphite">
                      {maskBrand(typeof taskObj.output_spec === 'string'
                        ? taskObj.output_spec
                        : Object.entries(taskObj.output_spec).map(([k, v]) => `${k}: ${v}`).join(', ')
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Subtasks */}
        {hasSubtasks && isExpanded && (
          <div className="border-t border-hairline bg-canvas p-3 space-y-2">
            {taskObj.subtasks.map((subtask, subIdx) => (
              <TaskCard 
                key={subtask.task_id || subIdx} 
                task={subtask} 
                index={`${index}.${subIdx + 1}`}
                isSubtask={true}
                depth={depth + 1}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function TaskSummary({ tasks }) {
  const t = useTranslation()
  const stats = calculateStats(tasks)

  return (
    <div className="bg-paper rounded-lg p-4 border border-hairline">
      <h3 className="text-sm font-semibold text-graphite mb-3">{t('projectsUi.planDisplay.planSummary')}</h3>
      
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total Tasks */}
        <div className="text-center">
          <div className="text-2xl font-bold text-info">{stats.totalTasks}</div>
          <div className="text-xs text-ash">{t('projectsUi.planDisplay.totalTasks2')}</div>
        </div>

        {/* By Type */}
        <div className="text-center">
          <div className="text-2xl font-bold text-violet">{stats.byType.coding || 0}</div>
          <div className="text-xs text-ash">{t('projectsUi.planDisplay.codingTasks')}</div>
        </div>

        {/* By Complexity */}
        <div className="text-center">
          <div className="text-2xl font-bold text-warning">
            {stats.avgComplexity.toFixed(1)}
          </div>
          <div className="text-xs text-ash">{t('projectsUi.planDisplay.avgComplexity')}</div>
        </div>

        {/* Dependencies */}
        <div className="text-center">
          <div className="text-2xl font-bold text-success">{stats.withDependencies}</div>
          <div className="text-xs text-ash">{t('projectsUi.planDisplay.withDependencies')}</div>
        </div>
      </div>

      {/* Breakdown by Type */}
      {Object.keys(stats.byType).length > 0 && (
        <div className="mt-4 pt-4 border-t border-hairline">
          <div className="text-xs text-ash mb-2">{t('projectsUi.planDisplay.taskTypes')}</div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(stats.byType).map(([type, count]) => (
              <span key={type} className="px-2 py-1 bg-mist text-graphite rounded text-xs">
                {maskBrand(type)}: {count}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// Helper functions
function countAllTasks(tasks) {
  let count = tasks.length
  tasks.forEach(task => {
    if (task.subtasks && task.subtasks.length > 0) {
      count += countAllTasks(task.subtasks)
    }
  })
  return count
}

function calculateStats(tasks) {
  let totalTasks = 0
  let totalComplexity = 0
  let withDependencies = 0
  const byType = {}

  function traverse(taskList) {
    taskList.forEach(task => {
      totalTasks++
      
      if (task.complexity) {
        totalComplexity += task.complexity
      }
      
      if (task.dependencies && task.dependencies.length > 0) {
        withDependencies++
      }
      
      if (task.type) {
        const type = task.type.toLowerCase()
        byType[type] = (byType[type] || 0) + 1
      }
      
      if (task.subtasks && task.subtasks.length > 0) {
        traverse(task.subtasks)
      }
    })
  }

  traverse(tasks)

  return {
    totalTasks,
    avgComplexity: totalTasks > 0 ? totalComplexity / totalTasks : 0,
    withDependencies,
    byType
  }
}
