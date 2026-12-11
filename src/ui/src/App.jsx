import {useState, useEffect, useMemo, useRef} from 'react'
import {BrowserRouter as Router, Routes, Route, Link, Navigate, useNavigate, useLocation} from 'react-router-dom'
import WorkflowEditor from './pages/WorkflowEditor'
import ExecutionMonitor from './pages/ExecutionMonitor'
import Projects from './pages/Projects'
import Settings from './pages/Settings'
import Login from './pages/Login'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import AgentConfigurations from './pages/AgentConfigurations'
import ToolConfigurations from './pages/ToolConfigurations'
import McpToolConfigurations from './pages/McpToolConfigurations'
import UserManagement from './pages/UserManagement'
import TenantManagement from './pages/TenantManagement'
import TenantSettings from './pages/TenantSettings'
import TenantArtifacts from './pages/TenantArtifacts'
import RunConfigurations from './pages/RunConfigurations'
import ConfigBundle from './pages/ConfigBundle'
import NotFound from './pages/NotFound'
import AppShell from './components/AppShell'
import ProtectedRoute from './components/ProtectedRoute'
import {AuthProvider} from './hooks/useAuth.jsx'
import { PreferencesProvider } from './preferences/PreferencesProvider'
import { useTranslation } from './localization/useTranslation'
import { useErrorMessage } from './localization/useErrorMessage'
import { useLocaleFormat } from './localization/useLocaleFormat'
import {Workflow, ChevronDown, Brain, SlidersHorizontal} from 'lucide-react'
import BackendStatusBadge from './components/BackendStatusBadge'
import NotificationCenter from './components/NotificationCenter'
import { entityShortDescription } from './utils/entity_descriptions'
import { sanitizeWorkflowPrompts } from './utils/workflow_serializer'
import { pickLaunchWorkflowId } from './utils/workflowTenantScope'
import { maskBrand } from './utils/brand'
import {apiFetch, createApiError, projectIdFromApiDetail, readApiError} from './utils_api'
import {notify} from './utils_notify'
import {useModels} from './hooks/useModels'
import { formatModelPrice } from './utils/modelPrice'
import AttachmentComposer from './components/chat/AttachmentComposer'
import { buildProjectCreateFormData } from './utils/attachmentFiles'
import A2AConfigurations from './pages/A2AConfigurations';
import {
    getReasoningControlMode,
    getReasoningEffortOptions,
    getTemperatureControlState,
} from './pages/agentConfigurationState'

// Empty value = "Use default": no override is sent, so each agent uses the
// effort wired into its run-config / static default. Other values explicitly
// override that default for the whole project. "None" is a real override —
// distinct from "Use default" — that tells the backend to ask the model for
// minimal-to-no reasoning regardless of what the agent's config says.
const modelConfigPath = (model) => String(model)
    .split('/')
    .map(encodeURIComponent)
    .join('/')

const STORAGE = {
    selection: 'AppFactory:home:selection',
    reasoningEffort: 'AppFactory:home:reasoning_effort',
    temperature: 'AppFactory:home:temperature',
    workflow: 'AppFactory:home:workflow',
    approvalMode: 'AppFactory:home:approval_mode_v2',
}

const APPROVAL_MODES = ['auto', 'human', 'inherit']

function readStored(key) {
    try {
        const raw = localStorage.getItem(key)
        return raw == null ? null : JSON.parse(raw)
    } catch {
        return null
    }
}

function writeStored(key, value) {
    try {
        if (value === null || value === undefined) {
            localStorage.removeItem(key)
        } else {
            localStorage.setItem(key, JSON.stringify(value))
        }
    } catch {
        // Quota exceeded or storage disabled — silently skip.
    }
}

/** Restore home run-config pick after CoW changes the visible list `_id`. */
function resolveHomeRunConfigSelection(stored, rcList) {
    if (
        !stored
        || stored.kind !== 'run_config'
        || typeof stored.id !== 'string'
        || !Array.isArray(rcList)
    ) {
        return null
    }
    const byId = rcList.find(rc => rc._id === stored.id)
    if (byId?._id) {
        return {
            kind: 'run_config',
            id: byId._id,
            ...(byId.name ? {name: byId.name} : {}),
        }
    }
    const storedName = typeof stored.name === 'string' ? stored.name.trim() : ''
    if (storedName) {
        const byName = rcList.find(
            rc => (typeof rc.name === 'string' ? rc.name.trim() : '') === storedName
        )
        if (byName?._id) {
            return {kind: 'run_config', id: byName._id, name: byName.name}
        }
    }
    return null
}

async function resolveHomeRunConfigSelectionAsync(stored, rcList) {
    const local = resolveHomeRunConfigSelection(stored, rcList)
    if (local) {
        return local
    }
    if (
        !stored
        || stored.kind !== 'run_config'
        || typeof stored.id !== 'string'
        || !Array.isArray(rcList)
    ) {
        return null
    }
    // Legacy picks may store only the system id; GET rematches the tenant override by Name.
    try {
        const res = await apiFetch(
            `/configurations/run-configurations/${encodeURIComponent(stored.id)}`
        )
        if (!res.ok) {
            return null
        }
        const doc = await res.json()
        const resolvedId = doc?._id || doc?.id
        const resolvedName = typeof doc?.name === 'string' ? doc.name.trim() : ''
        if (resolvedId) {
            const byResolvedId = rcList.find(rc => rc._id === resolvedId)
            if (byResolvedId?._id) {
                return {
                    kind: 'run_config',
                    id: byResolvedId._id,
                    ...(byResolvedId.name ? {name: byResolvedId.name} : {}),
                }
            }
        }
        if (resolvedName) {
            const byResolvedName = rcList.find(
                rc => (typeof rc.name === 'string' ? rc.name.trim() : '') === resolvedName
            )
            if (byResolvedName?._id) {
                return {
                    kind: 'run_config',
                    id: byResolvedName._id,
                    name: byResolvedName.name,
                }
            }
        }
    } catch {
        return null
    }
    return null
}

function HomePage() {
    const t = useTranslation()
    const errorMessage = useErrorMessage()
    const { formatNumber, locale } = useLocaleFormat()
    const [prompt, setPrompt] = useState('')
    // True right after an Example Prompt fills `prompt` with raw p.text: the
    // composer shows maskBrand(prompt) instead, matching the button's masked
    // label/tooltip, until the user focuses the field to edit it. `prompt`
    // itself is never masked — it goes straight into POST /projects as
    // user_prompt — this only swaps what the textarea *displays* pre-edit.
    const [promptDisplayMasked, setPromptDisplayMasked] = useState(false)
    const [loading, setLoading] = useState(false)
    const [selectedFiles, setSelectedFiles] = useState([])

    // Unified selection: either a run config or a single model.
    // Initialize from localStorage so the persist effect's first write is
    // a no-op (same value back). Previously we initialized to null, which
    // caused the persist effect to immediately wipe storage before
    // fetchData could read it — losing the user's saved choice on every
    // page load.
    const [selection, setSelection] = useState(() => {
        const stored = readStored(STORAGE.selection)
        if (stored && (stored.kind === 'run_config' || stored.kind === 'model') && typeof stored.id === 'string') {
            return stored
        }
        return null
    })
    const homeSelectionFetchGen = useRef(0)
    const userTouchedHomeSelection = useRef(false)
    const [homeRunConfigsReady, setHomeRunConfigsReady] = useState(false)
    const [pickerOpen, setPickerOpen] = useState(false)
    const [pickerSearch, setPickerSearch] = useState('')

    // '' means "Use default" (don't send a reasoning override). Any other
    // value in ALLOWED_REASONING_EFFORTS becomes a project-wide override.
    const [reasoningEffort, setReasoningEffort] = useState(() => {
        const stored = readStored(STORAGE.reasoningEffort)
        return typeof stored === 'string' ? stored : ''
    })
    const [temperatureOverride, setTemperatureOverride] = useState(() => {
        const stored = readStored(STORAGE.temperature)
        return typeof stored === 'number' && Number.isFinite(stored) ? stored : null
    })
    const [workflows, setWorkflows] = useState([])
    const [workflowsLoad, setWorkflowsLoad] = useState('loading')
    // Same lazy-init pattern as `selection` — preserves the user's last
    // workflow choice across reloads instead of always resetting to default.
    const [selectedWorkflow, setSelectedWorkflow] = useState(() => {
        const stored = readStored(STORAGE.workflow)
        return typeof stored === 'string' && stored ? stored : null
    })
    // Default 'human' (safe: pause at each gate) per AppFactory-322 review; 'auto'
    // only on explicit pick, 'inherit' defers to the run config. Storage key is
    // versioned (_v2) so a value saved under the old auto-default is not read
    // back as an explicit user choice. Backend hard-defaults to 'human' too.
    const [approvalMode, setApprovalMode] = useState(() => {
        const stored = readStored(STORAGE.approvalMode)
        return APPROVAL_MODES.includes(stored) ? stored : 'human'
    })
    // Expanded on load when a restored value is non-default (approval other than 'human',
    // or a reasoning/temperature override) so a returning user sees it — auto-approve skips
    // every human gate — instead of it applying invisibly; otherwise collapsed so the form
    // leads with prompt → workflow → model.
    const [advancedOpen, setAdvancedOpen] = useState(
        () => approvalMode !== 'human' || reasoningEffort !== '' || temperatureOverride != null,
    )
    const [runConfigs, setRunConfigs] = useState([])
    const navigate = useNavigate()

    // ── Backend-driven model search ───────────────────────────────────────
    // Поиск по тексту идёт на бэкенд через q; debounce 300мс внутри хука.
    // pickerOpen=false → enabled=false, чтобы не делать запросы пока
    // дропдаун закрыт. При открытии сразу грузим первый батч.
    // App.jsx — добавь перед useModels:
    const [debouncedSearch, setDebouncedSearch] = useState('')

    useEffect(() => {
        if (!pickerSearch) {
            setDebouncedSearch('')
            return
        }
        const timer = setTimeout(() => {
            setDebouncedSearch(pickerSearch)
        }, 300)
        return () => clearTimeout(timer)
    }, [pickerSearch])

    // И передавай debouncedSearch вместо pickerSearch:
    const {
        models,
        loading: modelsLoading,
        loadingMore,
        hasMore,
        fetchMore,
    } = useModels({
        q: debouncedSearch,   // ← дебаунсированная строка
        limit: 50,
        enabled: pickerOpen,
    })

    // Sentinel-элемент для инфинити-лоада внутри дропдауна
    const sentinelRef = useRef(null)
    useEffect(() => {
        if (!sentinelRef.current) return
        const observer = new IntersectionObserver(
            (entries) => { if (entries[0].isIntersecting) fetchMore() },
            {threshold: 0.1}
        )
        observer.observe(sentinelRef.current)
        return () => observer.disconnect()
    }, [fetchMore])

    // Для определения is_reasoning текущей выбранной модели ищем её в
    // загруженном списке. Если модель выбрана но ещё не в списке (другой
    // батч) — делаем точечный запрос чтобы знать поддерживает ли reasoning.
    const [selectedModelMeta, setSelectedModelMeta] = useState(null)

    // 1. Ищем модель локально прямо во время рендера с помощью useMemo
    const localFoundModel = useMemo(() => {
        if (selection?.kind !== 'model') return null
        return models.find(m => m.id === selection.id) || null
    }, [selection, models])

    // 2. Эффект отвечает ТОЛЬКО за сетевой запрос, если локально модель еще не загружена
    useEffect(() => {
        if (selection?.kind !== 'model') {
            setSelectedModelMeta(null)
            return
        }

        // Если нашли локально — синхронизируем стейт и выходим, запрос делать не нужно
        if (localFoundModel) {
            setSelectedModelMeta(localFoundModel)
            return
        }

        // Делаем точечный запрос, только если модели нет в текущем батче models
        let isMounted = true
        apiFetch(`/settings/models?q=${encodeURIComponent(selection.id)}&limit=5`)
            .then(r => r.json())
            .then(data => {
                if (!isMounted) return
                const exact = (data.models || []).find(m => m.id === selection.id)
                if (exact) setSelectedModelMeta(exact)
            })
            .catch(() => {})

        return () => { isMounted = false }
    }, [selection?.id, selection?.kind, localFoundModel])

    const selectedModelObj = selectedModelMeta

    const [modelConfig, setModelConfig] = useState(null)
    const [modelConfigError, setModelConfigError] = useState('')

    const selectedRunConfig = useMemo(() => (
        selection?.kind === 'run_config' ? runConfigs.find(rc => rc._id === selection.id) : null
    ), [runConfigs, selection])

    // localStorage may still hold a deleted override UUID until rematch finishes.
    const liveRunConfigSelection = useMemo(
        () => (
            selection?.kind === 'run_config'
                ? resolveHomeRunConfigSelection(selection, runConfigs)
                : null
        ),
        [runConfigs, selection],
    )
    const runConfigPickPending =
        selection?.kind === 'run_config'
        && (!homeRunConfigsReady || !liveRunConfigSelection)

    useEffect(() => {
        // Fetch workflows, default model, and run configs
        // (models теперь через useModels — не нужно грузить здесь)
        const fetchData = async () => {
            try {
                const [defaultRes, wfRes, rcRes] = await Promise.all([
                    apiFetch('/settings/default-model?effective=true'),
                    apiFetch('/configurations/workflows/').catch(() => null),
                    apiFetch('/configurations/run-configurations/').catch(() => null),
                ])
                const defaultData = await defaultRes.json()
                const defaultModelId = defaultData.model_id

                if (wfRes && wfRes.ok) {
                    const wfData = await wfRes.json()
                    setWorkflows(wfData)
                    setSelectedWorkflow(pickLaunchWorkflowId(wfData, readStored(STORAGE.workflow)))
                    setWorkflowsLoad('loaded')
                } else {
                    setWorkflowsLoad('failed')
                }

                let rcList = []
                if (rcRes && rcRes.ok) {
                    rcList = (await rcRes.json()) || []
                    setRunConfigs(rcList)
                }

                const selectionGen = ++homeSelectionFetchGen.current
                userTouchedHomeSelection.current = false
                const stored = readStored(STORAGE.selection)
                let initialSelection = await resolveHomeRunConfigSelectionAsync(stored, rcList)
                if (selectionGen !== homeSelectionFetchGen.current) {
                    return
                }
                if (userTouchedHomeSelection.current) {
                    return
                }
                if (!initialSelection && stored?.kind === 'model' && typeof stored.id === 'string') {
                    initialSelection = {kind: 'model', id: stored.id}
                }
                if (!initialSelection && rcList.length > 0) {
                    const def = rcList.find(rc => rc.is_default) || null
                    if (def?._id) {
                        initialSelection = {
                            kind: 'run_config',
                            id: def._id,
                            ...(def.name ? {name: def.name} : {}),
                        }
                    }
                }
                if (!initialSelection && defaultModelId) {
                    initialSelection = {kind: 'model', id: defaultModelId}
                }
                if (
                    selectionGen === homeSelectionFetchGen.current
                    && !userTouchedHomeSelection.current
                ) {
                    setSelection(initialSelection)
                }
            } catch (err) {
                console.error('Failed to fetch data:', err)
                setWorkflowsLoad(load => (load === 'loading' ? 'failed' : load))
            } finally {
                setHomeRunConfigsReady(true)
            }
        }
        fetchData()
    }, [])

    useEffect(() => {
        const controller = new AbortController()
        setModelConfig(null)
        setModelConfigError('')
        if (selection?.kind !== 'model' || !selection.id) return () => controller.abort()

        apiFetch('/settings/model-config/' + modelConfigPath(selection.id), {
            signal: controller.signal,
        })
            .then(async (response) => {
                if (!response.ok) throw await readApiError(response)
                return response.json()
            })
            .then((nextConfig) => {
                if (!controller.signal.aborted) setModelConfig(nextConfig)
            })
            .catch((error) => {
                if (error.name !== 'AbortError') setModelConfigError(error)
            })

        return () => controller.abort()
    }, [selection?.kind, selection?.id])

    const reasoning = modelConfig?.reasoning
    const controlMode = getReasoningControlMode(reasoning)
    const reasoningEfforts = getReasoningEffortOptions(reasoning)
    const selectedEffortIsUnsupported = Boolean(
        reasoningEffort && !reasoningEfforts.includes(reasoningEffort),
    )
    const showReasoning = selection?.kind === 'model'
        && (controlMode !== 'hidden' || Boolean(reasoningEffort))
    const useEffortSelect = controlMode === 'effort-select' || controlMode === 'hidden'

    const temperature = modelConfig?.temperature
    const temperatureControl = getTemperatureControlState(temperature, temperatureOverride)
    const showTemperature = selection?.kind === 'model' && Boolean(temperature)

    // Persist selection across reloads. We write null/empty as a removal so
    // a fresh tenant install doesn't read garbage from a previous session.
    useEffect(() => {
        writeStored(STORAGE.selection, selection)
    }, [selection])

    useEffect(() => {
        // Only persist real overrides; empty string = "Use default" maps to
        // localStorage removal so the user's preference doesn't shadow a
        // future change to the agent's static defaults.
        writeStored(STORAGE.reasoningEffort, reasoningEffort || null)
    }, [reasoningEffort])

    useEffect(() => {
        writeStored(STORAGE.temperature, typeof temperatureOverride === 'number' ? temperatureOverride : null)
    }, [temperatureOverride])

    useEffect(() => {
        writeStored(STORAGE.workflow, selectedWorkflow || null)
    }, [selectedWorkflow])

    useEffect(() => {
        writeStored(STORAGE.approvalMode, approvalMode)
    }, [approvalMode])

    // Run configs фильтруем клиентски (список обычно маленький)
    const filteredRunConfigs = runConfigs.filter(rc => {
        if (!pickerSearch.trim()) return true
        const q = pickerSearch.toLowerCase()
        // rc.name/entityShortDescription(rc) render through maskBrand below (the
        // picker list item) — compare the masked value so typing the label on
        // screen still hits. rc._id is a wire id, never masked, stays raw.
        return maskBrand(rc.name)?.toLowerCase().includes(q)
            || rc._id?.toLowerCase().includes(q)
            || maskBrand(entityShortDescription(rc)).toLowerCase().includes(q)
    })

    const selectedWorkflowObj = (Array.isArray(workflows) ? workflows : []).find(wf => (wf._id || wf.id) === selectedWorkflow)
    const examplePrompts = sanitizeWorkflowPrompts(selectedWorkflowObj?.prompts)

    const selectionLabel = (() => {
        if (selectedRunConfig) {
            const name = maskBrand(selectedRunConfig.name)
            return selectedRunConfig.is_default ? t('projectsUi.app.defaultName', { name }) : name
        }
        if (selectedModelObj) return maskBrand(selectedModelObj.name) || selectedModelObj.id
        if (selection?.kind === 'model') return selection.id
        return t('projectsUi.app.selectRunConfigOrModel')
    })()

    const createProject = async () => {
        if (!prompt.trim() && selectedFiles.length === 0) return
        let runConfigIdForCreate = null
        if (selection?.kind === 'run_config') {
            // After Delete override, storage still holds the dead UUID until
            // rematch; never POST that id (backend 422).
            if (!homeRunConfigsReady) {
                notify({
                    title: t('projectsUi.app.stillLoading'),
                    message: t('projectsUi.app.configsLoading'),
                    variant: 'error',
                })
                return
            }
            const live = resolveHomeRunConfigSelection(selection, runConfigs)
            if (!live?.id) {
                notify({
                    title: t('projectsUi.app.runConfigUnavailable'),
                    message: t('projectsUi.app.pickAnotherConfig'),
                    variant: 'error',
                })
                return
            }
            runConfigIdForCreate = live.id
            if (live.id !== selection.id) {
                setSelection(live)
            }
        }

        setLoading(true)

        // Immediately navigate to a loading project screen
        const tempProjectId = 'creating-' + Date.now()
        navigate(`/monitor/${tempProjectId}?creating=true`, {state: {userPrompt: prompt}})

        let orphanProjectId = null
        try {
            // Build request body. Selection is either a run config OR a single
            // model — never both. When a model is picked we set force_model=true
            // so it overrides every subsystem regardless of seeded run configs.
            const requestBody = {
                user_prompt: prompt,
                ...(selection?.kind === 'model'
                    ? {model_id: selection.id, force_model: true}
                    : runConfigIdForCreate
                        ? {run_config_id: runConfigIdForCreate}
                        : {}),
                ...(selectedWorkflowObj ? {workflow_id: selectedWorkflow} : {}),
                // 'inherit' → omit so the run config (or backend 'human') decides.
                ...(approvalMode === 'inherit' ? {} : {approval_mode: approvalMode}),
            }
            // Only send a reasoning override when the user explicitly picked
            // an effort. The empty value ("Use default") leaves it to each
            // agent's own config, which the backend treats as no-override.
            if (selection?.kind === 'model' && controlMode !== 'hidden' && reasoningEffort) {
                requestBody.reasoning = {
                    enabled: true,
                    effort: reasoningEffort,
                }
            }
            if (showTemperature && temperatureOverride != null) {
                requestBody.temperature = temperatureOverride
            }

            const response = selectedFiles.length > 0
                ? await apiFetch('/projects', {
                    method: 'POST',
                    body: buildProjectCreateFormData(requestBody, selectedFiles),
                })
                : await apiFetch('/projects', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify(requestBody),
                })

            if (!response.ok) {
                const payload = await response.json().catch(() => ({}))
                orphanProjectId = projectIdFromApiDetail(payload?.detail)
                throw createApiError(response.status, payload)
            }

            const data = await response.json()
            // Navigate to the real project ID
            setSelectedFiles([])
            navigate(`/monitor/${data.project_id}`, {replace: true})
        } catch (error) {
            console.error('Error creating project:', error)
            const message = errorMessage(error, orphanProjectId ? 'projectsUi.app.attachmentUploadFailed' : 'projectsUi.app.createFailed')
            notify({title: t('projectsUi.app.createFailed'), message, variant: 'error', ttl: 7000})
            // R2: backend keeps the project and returns project_id; open it instead of home.
            if (orphanProjectId) {
                navigate(`/monitor/${orphanProjectId}`, {replace: true})
            } else {
                navigate('/', {replace: true})
            }
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="min-h-screen bg-canvas">
            {/* Header Bar */}
            <div className="px-8 py-6 border-b border-hairline">
                <div className="flex items-center justify-between gap-4">
                    <h1 className="text-3xl font-bold text-ink">{t('common.newProject')}</h1>
                </div>
            </div>

            {/* Content Area */}
            <div className="flex items-center justify-center min-h-[calc(100vh-100px)]">
                <div className="max-w-2xl w-full p-8">
                    <div className="text-center mb-8">
                        <p className="text-ash text-lg">{t('auth.tagline')}</p>
                    </div>

                    <div className="bg-paper rounded-lg p-6 shadow-xl">
                        <label className="block text-sm font-medium text-graphite mb-2">
                            {t('projectsUi.app.whatWouldYouLikeToBuild')}
                        </label>
                        <AttachmentComposer
                            variant="home"
                            value={promptDisplayMasked ? maskBrand(prompt) : prompt}
                            onChange={(v) => { setPromptDisplayMasked(false); setPrompt(v) }}
                            onFocus={() => setPromptDisplayMasked(false)}
                            files={selectedFiles}
                            onFilesChange={setSelectedFiles}
                            placeholder={t('projectsUi.app.describeYourProjectEGCreateATelegramBotThat')}
                            disabled={loading}
                            submitOnEnter={false}
                            minRows={5}
                        />

                        {/* Workflow Selector */}
                        {workflows.length > 0 && (
                            <div className="mt-4">
                                <label className="block text-sm font-medium text-ash mb-1">{t('projects.workflow')}</label>
                                <select
                                    value={selectedWorkflow || ''}
                                    onChange={(e) => setSelectedWorkflow(e.target.value)}
                                    className="w-full px-4 py-2.5 bg-paper border border-control-line rounded-lg text-ink"
                                >
                                    {workflows.map(wf => (
                                        <option key={wf._id || wf.id} value={wf._id || wf.id}>
                                            {wf.is_default ? t('projectsUi.app.defaultName', { name: maskBrand(wf.name) }) : maskBrand(wf.name)}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        {workflowsLoad === 'loaded' && workflows.length === 0 && (
                            <p className="mt-4 text-sm text-ash">
                                {t('projectsUi.app.noWorkflowsYet')}{' '}
                                <Link to="/workflow-builder" className="text-info hover:text-info/80">
                                    {t('projectsUi.app.createWorkflow')}
                                </Link>
                            </p>
                        )}
                        {workflowsLoad === 'failed' && (
                            <p className="mt-4 text-sm text-danger">
                                {t('projectsUi.app.workflowsCouldNotBeLoadedReloadThePageToTry')}
                            </p>
                        )}

                        {examplePrompts.length > 0 && (
                            <div className="mt-4">
                                <label className="block text-sm font-medium text-ash mb-1">{t('projectsUi.app.examplePrompts')}</label>
                                <div className="flex flex-wrap gap-2">
                                    {examplePrompts.map((p, i) => (
                                        <button
                                            key={i}
                                            type="button"
                                            onClick={() => { setPrompt(p.text); setPromptDisplayMasked(true) }}
                                            title={maskBrand(p.text)}
                                            className="px-3 py-1.5 text-sm bg-paper border border-control-line rounded-lg text-ink hover:bg-mist-soft"
                                        >
                                            {maskBrand(p.name)}
                                        </button>
                                    ))}
                                </div>
                                <p className="mt-1.5 text-xs text-ash">{t('projectsUi.app.pickOneToFillTheRequestAboveThenEditIt')}</p>
                            </div>
                        )}

                        <div className="mt-4 relative">
                            <label className="block text-sm font-medium text-ash mb-1">
                                {t('projectsUi.app.runConfigurationOrModel')}
                            </label>
                            <button
                                type="button"
                                onClick={() => {
                                    setPickerOpen(!pickerOpen);
                                    setPickerSearch('');
                                }}
                                className="w-full flex items-center justify-between px-4 py-2.5 bg-paper border border-control-line rounded-lg text-ink hover:bg-mist-soft"
                            >
                                <span className="truncate flex items-center gap-2">
                                    {selection && (
                                        <span className={`text-xs uppercase tracking-wide px-1.5 py-0.5 rounded ${selection.kind === 'run_config' ? 'bg-success-soft text-success' : 'bg-info-soft text-info'}`}>
                                            {selection.kind === 'run_config' ? t('projectsUi.app.runConfig') : t('projects.model')}
                                        </span>
                                    )}
                                    {selectionLabel}
                                    {selectedModelObj?.is_reasoning &&
                                        <Brain className="w-4 h-4 text-violet" title={t('projectsUi.app.supportsReasoning')}/>}
                                </span>
                                <ChevronDown
                                    className={`w-4 h-4 ml-2 transition-transform ${pickerOpen ? 'rotate-180' : ''}`}/>
                            </button>

                            {pickerOpen && (
                                <div
                                    className="absolute z-50 mt-1 w-full bg-mist border border-hairline rounded-lg shadow-xl">
                                    <input
                                        type="text"
                                        value={pickerSearch}
                                        onChange={(e) => setPickerSearch(e.target.value)}
                                        placeholder={t('projectsUi.app.searchRunConfigsOrModels')}
                                        className="w-full px-3 py-2 bg-paper border-b border-control-line text-ink text-sm focus-visible:outline-offset-[-2px]"
                                        autoFocus
                                    />
                                    <div className="max-h-72 overflow-y-auto">
                                        {/* Run Configurations — клиентская фильтрация (список маленький) */}
                                        {filteredRunConfigs.length > 0 && (
                                            <>
                                                <div className="px-3 py-1.5 text-xs uppercase tracking-wide text-success bg-paper border-b border-hairline">
                                                    {t('shell.runConfigurations')}
                                                </div>
                                                {filteredRunConfigs.map(rc => {
                                                    const isSelected = selection?.kind === 'run_config' && selection.id === rc._id
                                                    return (
                                                        <button
                                                            key={rc._id}
                                                            onClick={() => {
                                                                userTouchedHomeSelection.current = true
                                                                setSelection({
                                                                    kind: 'run_config',
                                                                    id: rc._id,
                                                                    ...(rc.name ? {name: rc.name} : {}),
                                                                });
                                                                setPickerOpen(false);
                                                                setPickerSearch('');
                                                            }}
                                                            className={`w-full text-left px-3 py-2 hover:bg-mist-soft ${isSelected ? 'bg-success-soft text-success' : 'text-ink'}`}
                                                        >
                                                            <div className="flex items-center justify-between">
                                                                <span className="font-medium truncate text-sm">
                                                                    {rc.is_default ? t('projectsUi.app.defaultName', { name: maskBrand(rc.name) }) : maskBrand(rc.name)}
                                                                </span>
                                                                {rc.tenant_id === '__system__' && (
                                                                    <span className="text-xs text-ash ml-2">{t('projectsUi.app.system')}</span>
                                                                )}
                                                            </div>
                                                            {entityShortDescription(rc) && (
                                                                <div className="text-xs text-ash truncate">{maskBrand(entityShortDescription(rc))}</div>
                                                            )}
                                                        </button>
                                                    )
                                                })}
                                            </>
                                        )}

                                        {/* Models — бэкендовый поиск + инфинити-лоад */}
                                        {(modelsLoading && models.length === 0) ? (
                                            <div className="px-3 py-4 text-ash text-sm text-center">
                                                {t('projectsUi.app.loadingModels')}
                                            </div>
                                        ) : models.length > 0 ? (
                                            <>
                                                <div className="px-3 py-1.5 text-xs uppercase tracking-wide text-info bg-paper border-b border-t border-hairline">
                                                    {t('projectsUi.app.models')}
                                                </div>
                                                {models.map(model => {
                                                    const isSelected = selection?.kind === 'model' && selection.id === model.id
                                                    return (
                                                        <button
                                                            key={model.id}
                                                            onClick={() => {
                                                                userTouchedHomeSelection.current = true
                                                                setSelection({kind: 'model', id: model.id});
                                                                setPickerOpen(false);
                                                                setPickerSearch('');
                                                            }}
                                                            className={`w-full text-left px-3 py-2 hover:bg-mist-soft ${isSelected ? 'bg-mist text-ink' : 'text-ink'}`}
                                                        >
                                                            <div className="flex items-center justify-between">
                                                                <span className="font-medium truncate text-sm flex items-center gap-1.5">
                                                                    {maskBrand(model.name)}
                                                                    {model.is_reasoning && <Brain className="w-3 h-3 text-violet"/>}
                                                                </span>
                                                                <span
                                                                    className={`text-xs flex-shrink-0 ml-2 ${model.is_free ? 'text-success' : 'text-ash'}`}>
                                                                    {model.is_free ? t('projectsUi.app.free') : [model.input_price, model.output_price].map((price) => formatModelPrice(price, { locale, unknown: t('models.priceUnknown'), minimumFractionDigits: 2 })).join('/')}
                                                                </span>
                                                            </div>
                                                            <div className="text-xs text-ash truncate">{model.id}</div>
                                                        </button>
                                                    )
                                                })}
                                                {/* Sentinel для инфинити-лоада */}
                                                {hasMore && (
                                                    <div ref={sentinelRef} className="px-3 py-2 text-center">
                                                        {loadingMore
                                                            ? <span className="text-xs text-ash">{t('projectsUi.app.loadingMore')}</span>
                                                            : <span className="text-xs text-ash">{t('projectsUi.app.scrollForMore')}</span>
                                                        }
                                                    </div>
                                                )}
                                            </>
                                        ) : null}

                                        {filteredRunConfigs.length === 0 && models.length === 0 && !modelsLoading && (
                                            <div className="px-3 py-4 text-ash text-sm text-center">
                                                {t('projectsUi.app.nothingMatches', { query: pickerSearch })}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                            <p className="mt-1.5 text-xs text-ash">
                                {selection?.kind === 'model'
                                    ? t('projectsUi.app.thisModelWillBeUsedForEverySubsystem')
                                    : selection?.kind === 'run_config'
                                        ? t('projectsUi.app.eachSubsystemUsesTheModelAssignedByThisRunConfiguration')
                                        : null}
                            </p>
                        </div>

                        <div className="mt-4 border-t border-hairline pt-4">
                            <button
                                type="button"
                                onClick={() => setAdvancedOpen((open) => !open)}
                                className="flex items-center gap-2 rounded-sm text-sm font-medium text-ash hover:text-ink"
                            >
                                <SlidersHorizontal className="w-4 h-4"/>
                                {t('projectsUi.app.advancedParams')}
                                <ChevronDown className={`w-4 h-4 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}/>
                            </button>
                        </div>

                        {advancedOpen && (
                        <>
                        {/* Approval mode (AppFactory-322) */}
                        <div className="mt-4">
                            <label className="block text-sm font-medium text-ash mb-1">{t('projects.confirm.restart.approval')}</label>
                            <select
                                value={approvalMode}
                                onChange={(e) => setApprovalMode(e.target.value)}
                                className="w-full px-4 py-2.5 bg-paper border border-control-line rounded-lg text-ink"
                            >
                                <option value="auto">{t('projectsUi.app.autoApproveSkipAllGates')}</option>
                                <option value="human">{t('projectsUi.app.requireApprovalAtEachGateDefault')}</option>
                                <option value="inherit">{t('projectsUi.app.useRunConfigurationsSetting')}</option>
                            </select>
                            <p className="mt-1.5 text-xs text-ash">
                                {approvalMode === 'auto'
                                    ? t('projectsUi.app.runsEndToEndWithoutPausingNoHumanReviewOf')
                                    : approvalMode === 'human'
                                        ? t('projectsUi.app.pausesAtEachGateRequirementsPlanOutputToWaitFor')
                                        : t('projectsUi.app.usesTheSelectedRunConfigurationsApprovalSettingOrHumanReview')}
                            </p>
                        </div>

                        {/* Reasoning effort (only for reasoning-capable models). The
                            previous "Enable Reasoning" checkbox was removed because
                            unchecking it didn't actually disable reasoning — agents
                            just fell back to their static "medium" default. The
                            dropdown alone now reflects the real semantic. */}
                        {showReasoning && (
                            <div className="mt-3 p-3 bg-mist-soft border border-violet-line rounded-lg">
                                {useEffortSelect ? (
                                    <>
                                        <div className="flex items-center justify-between gap-3">
                                            <label className="flex items-center gap-2 text-sm text-graphite">
                                                <Brain className="w-4 h-4 text-violet"/>
                                                {t('projectsUi.app.reasoningEffort')}
                                            </label>
                                            <select
                                                value={reasoningEffort}
                                                onChange={(e) => setReasoningEffort(e.target.value)}
                                                className="bg-paper border border-control-line rounded px-2 py-1 text-sm text-ink"
                                            >
                                                <option value="">{t('projectsUi.app.useDefault')}</option>
                                                {selectedEffortIsUnsupported && (
                                                    <option value={reasoningEffort} disabled>
                                                        {t('models.effortUnavailable', { effort: t(`models.effortValue.${reasoningEffort}`, { defaultValue: reasoningEffort }) })}
                                                    </option>
                                                )}
                                                {reasoningEfforts.map(effort => (
                                                    <option key={effort} value={effort}>{t(`models.effortValue.${effort}`, { defaultValue: effort })}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <p className="text-xs text-ash mt-2">
                                            {reasoningEffort
                                                ? t('projectsUi.app.overridesEveryAgentsConfiguredEffortForThisRunHigherMore')
                                                : t('projectsUi.app.eachAgentUsesTheEffortWiredIntoItsOwnConfig')}
                                        </p>
                                    </>
                                ) : (
                                    <>
                                        <label className="flex items-center gap-2 text-sm text-graphite">
                                            <input
                                                type="checkbox"
                                                checked={Boolean(reasoningEffort)}
                                                onChange={(e) => setReasoningEffort(
                                                    e.target.checked ? (reasoning?.default_effort || 'medium') : '',
                                                )}
                                                className="accent-ink"
                                            />
                                            <Brain className="w-4 h-4 text-violet"/>
                                            {t('projectsUi.app.enableReasoning')}
                                        </label>
                                        <p className="text-xs text-ash mt-2">{t('projectsUi.app.thisModelExposesNoEffortSelectorUsingABestEffort')}</p>
                                    </>
                                )}
                            </div>
                        )}

                        {showTemperature && (
                            <div className="mt-3 p-3 bg-mist-soft border border-info-line rounded-lg">
                                <label className="flex items-center gap-2 text-sm text-graphite">
                                    <input
                                        type="checkbox"
                                        checked={temperatureOverride != null}
                                        disabled={temperatureControl.disabled}
                                        onChange={(e) => setTemperatureOverride(
                                            e.target.checked
                                                ? (temperature?.forced ?? Math.min(temperature?.max ?? 2, Math.max(temperature?.min ?? 0, 1)))
                                                : null,
                                        )}
                                        className="accent-ink"
                                    />
                                    {t('projectsUi.app.temperature')}{temperatureOverride != null ? `: ${formatNumber(temperatureOverride)}` : ''}
                                </label>
                                {temperatureOverride != null && (
                                    <input
                                        type="range"
                                        min={temperature?.forced ?? temperature?.min ?? 0}
                                        max={temperature?.forced ?? temperature?.max ?? 2}
                                        step="0.1"
                                        value={temperatureControl.displayValue}
                                        disabled={temperatureControl.disabled}
                                        onChange={(e) => setTemperatureOverride(parseFloat(e.target.value))}
                                        className="w-full mt-2 accent-ink disabled:opacity-50"
                                    />
                                )}
                                {temperature?.supported === false && (
                                    <p className="text-xs text-ash mt-2">{t('projectsUi.app.catalogMarksThisUnsupportedMayBeDroppedByTheProvider')}</p>
                                )}
                                {temperature?.forced != null && (
                                    <p className="text-xs text-ash mt-2">{t('projectsUi.app.fixedTemperature', { temperature: formatNumber(temperature.forced) })}</p>
                                )}
                            </div>
                        )}
                        </>
                        )}

                        {selection?.kind === 'model' && modelConfigError && (
                            <p className="mt-3 text-xs text-danger">{errorMessage(modelConfigError, 'projectsUi.app.modelConfigFailed')}</p>
                        )}

                        <button
                            onClick={createProject}
                            disabled={
                                loading
                                || runConfigPickPending
                                || (!prompt.trim() && selectedFiles.length === 0)
                                || !selectedWorkflowObj
                            }
                            className="mt-4 w-full bg-action hover:bg-action-hover disabled:bg-mist disabled:text-ash text-action-fg font-medium py-3 px-4 rounded-lg transition-colors"
                        >
                            {loading ? t('projectsUi.app.starting') : t('projectsUi.app.startProject')}
                        </button>
                    </div>

                    <div className="mt-8 flex flex-wrap items-center justify-center gap-6">
                        <Link
                            to="/workflow-builder"
                            className="text-info hover:underline inline-flex items-center gap-2"
                        >
                            <Workflow className="w-4 h-4"/>
                            {t('projectsUi.app.openWorkflowBuilder')}
                        </Link>
                        <Link
                            to="/run-configurations"
                            className="text-info hover:underline inline-flex items-center gap-2"
                        >
                            <SlidersHorizontal className="w-4 h-4"/>
                            {t('projectsUi.app.openRunConfigurations')}
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    )
}

function RedirectPreservingSearch({ to }) {
    const { search } = useLocation()
    return <Navigate to={`${to}${search}`} replace />
}

function AppContent() {
    const t = useTranslation()
    const buildId = import.meta.env.VITE_BUILD_ID || 'dev'
    const location = useLocation()

    // Show health badge only on home page (/)
    const showHealthBadge = location.pathname === '/'

    return (
        <div className="min-h-screen bg-canvas">
            <NotificationCenter/>

            <Routes>
                <Route path="/login" element={<Login/>}/>
                <Route path="/forgot-password" element={<ForgotPassword/>}/>
                <Route path="/reset-password" element={<ResetPassword/>}/>
                <Route path="/configurations/workflows"
                    element={<RedirectPreservingSearch to="/workflow-builder" />}/>
                <Route element={<ProtectedRoute><AppShell/></ProtectedRoute>}>
                    <Route path="/" element={<HomePage/>}/>
                    <Route path="/workflow-builder" element={<WorkflowEditor/>}/>
                    <Route path="/projects" element={<Projects/>}/>
                    <Route path="/settings"
                           element={<ProtectedRoute requiredRole="root"><Settings/></ProtectedRoute>}/>
                    <Route path="/configurations/agents"
                           element={<ProtectedRoute requiredRole="tenant_admin"><AgentConfigurations/></ProtectedRoute>}/>
                    <Route path="/configurations/tools"
                           element={<ProtectedRoute requiredRole="tenant_admin"><ToolConfigurations/></ProtectedRoute>}/>
                    <Route path="/configurations/mcp-tools"
                           element={<ProtectedRoute requiredRole="tenant_admin"><McpToolConfigurations/></ProtectedRoute>}/>
                    <Route path="/configurations/users"
                           element={<ProtectedRoute requiredRole="tenant_admin"><UserManagement/></ProtectedRoute>}/>
                    <Route path="/configurations/tenants"
                           element={<ProtectedRoute requiredRole="root"><TenantManagement/></ProtectedRoute>}/>
                    <Route path="/configurations/tenant-settings"
                           element={<ProtectedRoute requiredRole="tenant_admin"><TenantSettings/></ProtectedRoute>}/>
                    <Route path="/configurations/tenant-artifacts"
                           element={<ProtectedRoute requiredRole="tenant_admin"><TenantArtifacts/></ProtectedRoute>}/>
                    <Route path="/configurations/bundle"
                           element={<ProtectedRoute requiredRole="tenant_admin"><ConfigBundle/></ProtectedRoute>}/>
                    <Route path="/run-configurations" element={<RunConfigurations/>}/>
                    <Route path="/configurations/run-configurations"
                           element={<Navigate to="/run-configurations" replace />}/>
                    <Route path="/monitor/:projectId" element={<ExecutionMonitor/>}/>
                    <Route path="/configurations/a2a" element={<A2AConfigurations />} />
                </Route>
                <Route path="*" element={<NotFound/>}/>
            </Routes>

            {showHealthBadge && (
                <div className="fixed bottom-2 left-3 lg:left-72">
                    <BackendStatusBadge/>
                </div>
            )}

            <div className="fixed bottom-2 right-3 text-xs text-ash select-none">
                {t('shell.build', { id: buildId })}
            </div>
        </div>
    )
}

function App() {
    return (
        <Router>
            <AuthProvider>
                <PreferencesProvider>
                    <AppContent/>
                </PreferencesProvider>
            </AuthProvider>
        </Router>
    )
}

export default App
