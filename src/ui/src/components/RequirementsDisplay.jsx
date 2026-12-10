import { CheckCircle, AlertCircle, Code, Layers } from 'lucide-react'
import { maskBrand } from '../utils/brand'

export default function RequirementsDisplay({ data, onAnswersChanged, answers }) {
  if (!data || !data.requirements) {
    return (
      <div className="text-ash p-4">
        No requirements data available
      </div>
    )
  }

  const requirements = data.requirements
  // Support both shapes:
  // - Old: { answered_by_ai, needs_human_input, inferred_decisions }
  // - New: fields inside the requirements document itself
  const answeredByAI = data.answered_by_ai || requirements.questions_answered_by_ai || []
  const needsHumanInput = data.needs_human_input || requirements.questions_needing_human || []
  const inferredDecisions = data.inferred_decisions || requirements.inferred_decisions || {}

  return (
    <div className="space-y-6">
      {/* Project Goal */}
      <div className="bg-paper rounded-lg p-4 border border-hairline">
        <h3 className="text-lg font-semibold text-ink mb-2">Project Goal</h3>
        <p className="text-graphite">{maskBrand(requirements.goal)}</p>
        <div className="mt-2 flex items-center gap-4 text-sm">
          <span className="text-ash">
            Type: <span className="text-info">{maskBrand(requirements.project_type)}</span>
          </span>
          <span className="text-ash">
            Clarity: <span className="text-success">{Math.round((requirements.clarity_score || 0) * 100)}%</span>
          </span>
        </div>
      </div>

      {/* AI-Answered Questions */}
      {answeredByAI.length > 0 && (
        <div className="bg-paper rounded-lg p-4 border border-hairline">
          <div className="flex items-center gap-2 mb-3">
            <CheckCircle className="w-5 h-5 text-success" />
            <h3 className="text-lg font-semibold text-ink">
              Questions Answered by AI ({answeredByAI.length})
            </h3>
          </div>
          <div className="space-y-3">
            {answeredByAI.map((qa, idx) => (
              <div key={idx} className="bg-canvas rounded p-3 border border-hairline">
                <div className="text-graphite font-medium mb-1">
                  Q: {maskBrand(qa.question)}
                </div>
                <div className="text-success mb-1">
                  A: {maskBrand(qa.answer)}
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-ash">Confidence: {Math.round((qa.confidence || 0) * 100)}%</span>
                  {qa.reasoning && (
                    <span className="text-ash">• {maskBrand(qa.reasoning)}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Inferred Decisions */}
      {inferredDecisions && Object.keys(inferredDecisions).length > 0 && (
        <div className="bg-paper rounded-lg p-4 border border-hairline">
          <div className="flex items-center gap-2 mb-3">
            <Code className="w-5 h-5 text-info" />
            <h3 className="text-lg font-semibold text-ink">Inferred Technical Decisions</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {inferredDecisions.tech_stack && inferredDecisions.tech_stack.length > 0 && (
              <div className="bg-mist-soft rounded p-3">
                <div className="text-ash text-sm mb-1">Tech Stack</div>
                <div className="flex flex-wrap gap-2">
                  {inferredDecisions.tech_stack.map((tech, idx) => (
                    <span key={idx} className="px-2 py-1 bg-info-soft text-info rounded text-xs">
                      {maskBrand(tech)}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {inferredDecisions.architecture && (
              <div className="bg-mist-soft rounded p-3">
                <div className="text-ash text-sm mb-1">Architecture</div>
                <div className="text-ink">{maskBrand(inferredDecisions.architecture)}</div>
              </div>
            )}
            {inferredDecisions.deployment && (
              <div className="bg-mist-soft rounded p-3">
                <div className="text-ash text-sm mb-1">Deployment</div>
                <div className="text-ink">{maskBrand(inferredDecisions.deployment)}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Technical Stack from Requirements */}
      {requirements.technical_stack && (
        <div className="bg-paper rounded-lg p-4 border border-hairline">
          <div className="flex items-center gap-2 mb-3">
            <Layers className="w-5 h-5 text-violet" />
            <h3 className="text-lg font-semibold text-ink">Technical Stack</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {requirements.technical_stack.languages && requirements.technical_stack.languages.length > 0 && (
              <div className="bg-mist-soft rounded p-3">
                <div className="text-ash text-sm mb-1">Languages</div>
                <div className="text-ink">{maskBrand(requirements.technical_stack.languages.join(', '))}</div>
              </div>
            )}
            {requirements.technical_stack.architecture && (
              <div className="bg-mist-soft rounded p-3">
                <div className="text-ash text-sm mb-1">Architecture</div>
                <div className="text-ink">{maskBrand(requirements.technical_stack.architecture)}</div>
              </div>
            )}
            {requirements.technical_stack.deployment_target && (
              <div className="bg-mist-soft rounded p-3">
                <div className="text-ash text-sm mb-1">Deployment Target</div>
                <div className="text-ink">{maskBrand(requirements.technical_stack.deployment_target)}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Functional Requirements */}
      {requirements.functional_requirements && requirements.functional_requirements.length > 0 && (
        <div className="bg-paper rounded-lg p-4 border border-hairline">
          <h3 className="text-lg font-semibold text-ink mb-3">Functional Requirements</h3>
          <ul className="space-y-2">
            {requirements.functional_requirements.map((req, idx) => (
              <li key={idx} className="flex items-start gap-2 text-graphite">
                <span className="text-success mt-1">•</span>
                <span>{maskBrand(req)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Questions Needing Human Input */}
      {needsHumanInput.length > 0 && (
        <div className="bg-warning-soft rounded-lg p-4 border border-warning-line">
          <div className="flex items-center gap-2 mb-3">
            <AlertCircle className="w-5 h-5 text-warning" />
            <h3 className="text-lg font-semibold text-warning">
              Questions Requiring Your Input ({needsHumanInput.length})
            </h3>
          </div>
          <div className="space-y-3">
            {needsHumanInput.map((q, idx) => (
              <div key={idx} className="bg-canvas rounded p-3 border border-warning-line">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-warning mt-1 flex-shrink-0" />
                  <div className="flex-1">
                    <div className="text-warning font-medium mb-1">
                      {maskBrand(q.question)}
                    </div>
                    {q.why_needs_human && (
                      <div className="text-warning text-sm mb-1">
                        Why: {maskBrand(q.why_needs_human)}
                      </div>
                    )}
                    <div className="flex items-center gap-2 text-xs">
                      <span className={`px-2 py-0.5 rounded ${
                        q.priority === 'critical' ? 'bg-danger-soft text-danger' :
                        q.priority === 'important' ? 'bg-warning-soft text-warning' :
                        'bg-mist text-graphite'
                      }`}>
                        {q.priority}
                      </span>
                    </div>
                    <input
                      type="text"
                      placeholder="Your answer..."
                      className="mt-2 w-full px-3 py-2 bg-paper border border-control-line rounded text-ink text-sm"
                      value={(answers && answers[q.question]) || ''}
                      onChange={(e) => {
                        const next = { ...(answers || {}) }
                        next[q.question] = e.target.value
                        if (onAnswersChanged) onAnswersChanged(next)
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 p-3 bg-canvas rounded border border-warning-line">
            <p className="text-warning text-sm">
              💡 <strong>Tip:</strong> Answer the questions above to help the AI better understand your requirements.
              You can also approve now and the AI will use sensible defaults.
            </p>
          </div>
        </div>
      )}

      {/* Missing Info Warning */}
      {requirements.missing_info && requirements.missing_info.length > 0 && needsHumanInput.length === 0 && (
        <div className="bg-paper rounded-lg p-4 border border-hairline">
          <h3 className="text-sm font-semibold text-ash mb-2">Additional Context (Optional)</h3>
          <ul className="space-y-1">
            {requirements.missing_info.map((info, idx) => (
              <li key={idx} className="text-ash text-sm">• {maskBrand(info)}</li>
            ))}
          </ul>
          <p className="text-ash text-xs mt-2">
            These items were identified but the AI made reasonable assumptions.
          </p>
        </div>
      )}
    </div>
  )
}
