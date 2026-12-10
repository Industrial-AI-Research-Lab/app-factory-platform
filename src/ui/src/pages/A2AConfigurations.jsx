import { useState, useEffect } from 'react';
import { maskBrand, maskBrandJson } from '../utils/brand';
import { apiFetch, getStoredAccessToken, readApiError } from '../utils_api';
import { paletteCss as palette } from '../theme/palette';
import { Button } from '../components/ui';
import usePreselectEntity from '../hooks/usePreselectEntity';
import { EMPTY_AUTH, buildAuthPayload, isMaskedSecret } from './a2aAuthForm';
import { describeApiError } from './a2aErrorMessages';
import { useTranslation } from '../localization/useTranslation'
import { useLocaleFormat } from '../localization/useLocaleFormat'

const AUTH_LABELS = {
  none: 'adminUi.none',
  bearer: 'adminUi.bearerToken',
  api_key: 'adminUi.apiKey',
  oauth2: 'adminUi.oauth2AutoRefreshedToken',
};

function authLabel(t, type) {
  const value = type || 'none';
  return Object.hasOwn(AUTH_LABELS, value) ? t(AUTH_LABELS[value]) : maskBrand(value);
}

// Optional initial* props exist only so tests can seed a modal/table open
// without simulating clicks or the mount-time fetchServers() call — every
// real caller renders <A2AConfigurations /> with no props, so every default
// below reproduces the exact prior always-empty/closed initial state.
const A2AConfigurations = ({
  initialServers = [],
  initialModalVisible = false,
  initialModalError = null,
  initialDiscoveredInfo = null,
  initialSkillsModalVisible = false,
  initialSelectedServerSkills = null,
  initialExtensionsModalVisible = false,
  initialSelectedServerExtensions = null,
  initialTestModalVisible = false,
  initialTestingServer = null,
} = {}) => {
  const t = useTranslation();
  const { formatDate, formatNumber } = useLocaleFormat();
  const [servers, setServers] = useState(initialServers);
  const [loading, setLoading] = useState(false);
  // Deep link from the Events-tab cog (?agent=<a2a id>): scroll to and highlight it.
  const [, highlightedA2A] = usePreselectEntity('agent', !loading && servers.length > 0);
  const [modalVisible, setModalVisible] = useState(initialModalVisible);
  const [editingServer, setEditingServer] = useState(null);
  const [modalError, setModalError] = useState(initialModalError);
  const [validatingId, setValidatingId] = useState(null);
  const [skillsModalVisible, setSkillsModalVisible] = useState(initialSkillsModalVisible);
  const [selectedServerSkills, setSelectedServerSkills] = useState(initialSelectedServerSkills);
  const [extensionsModalVisible, setExtensionsModalVisible] = useState(initialExtensionsModalVisible);
  const [selectedServerExtensions, setSelectedServerExtensions] = useState(initialSelectedServerExtensions);
  const [testModalVisible, setTestModalVisible] = useState(initialTestModalVisible);
  const [testingServer, setTestingServer] = useState(initialTestingServer);
  const [testMessage, setTestMessage] = useState('');
  const [testResponse, setTestResponse] = useState('');
  const [testLoading, setTestLoading] = useState(false);
  const [taskDetailsModalVisible, setTaskDetailsModalVisible] = useState(false);
  const [taskDetails, setTaskDetails] = useState(null);
  const [taskId, setTaskId] = useState('');
  const [refreshingId, setRefreshingId] = useState(null);
  const [discovering, setDiscovering] = useState(false);
  const [autoFilled, setAutoFilled] = useState(() => new Set());
  const [discoveredInfo, setDiscoveredInfo] = useState(initialDiscoveredInfo);
  const [formData, setFormData] = useState({
    name: '',
    endpoint_url: '',
    agent_card_url: '',
    rpc_endpoint: '/a2a',
    auth: { ...EMPTY_AUTH },
    request_timeout_seconds: 60,
    enabled: true,
    long_running: false,
    poll_interval_seconds: 15
  });

  useEffect(() => {
    fetchServers();
  }, []);

  const fetchServers = async () => {
    setLoading(true);
    try {
      const response = await apiFetch('/configurations/a2a/');
      if (!response.ok) {
        throw await readApiError(response, '');
      }
      const data = await response.json();
      setServers(data);
    } catch (error) {
      alert(describeApiError(t, 'adminUi.failedToFetchA2aServers', error));
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = () => {
    setEditingServer(null);
    setModalError(null);
    setAutoFilled(new Set());
    setDiscoveredInfo(null);
    setFormData({
      name: '',
      endpoint_url: '',
      agent_card_url: '',
      rpc_endpoint: '/a2a',
      auth: { ...EMPTY_AUTH },
      request_timeout_seconds: 60,
      enabled: true,
      long_running: false,
      poll_interval_seconds: 15
    });
    setModalVisible(true);
  };

  const handleEdit = (server) => {
    setEditingServer(server);
    setModalError(null);
    setAutoFilled(new Set());
    setDiscoveredInfo(null);
    const a = server.auth || {};
    setFormData({
      name: server.name,
      endpoint_url: server.endpoint_url,
      agent_card_url: server.agent_card_url || '',
      rpc_endpoint: server.rpc_endpoint || '/a2a',
      auth: { ...EMPTY_AUTH, ...a },
      request_timeout_seconds: server.request_timeout_seconds,
      enabled: server.enabled,
      long_running: server.long_running || false,
      poll_interval_seconds: server.poll_interval_seconds || 15
    });
    setModalVisible(true);
  };

  const handleDelete = async (serverId) => {
    if (!confirm(t('adminUi.deleteThisServer'))) return;
    try {
      const response = await apiFetch(`/configurations/a2a/${serverId}`, {
        method: 'DELETE'
      });
      if (!response.ok) {
        throw await readApiError(response, '');
      }
      fetchServers();
    } catch (error) {
      alert(describeApiError(t, 'adminUi.failedToDelete', error));
    }
  };

  const handleValidate = async (serverId) => {
    setValidatingId(serverId);
    try {
      const response = await apiFetch(`/configurations/a2a/${serverId}/validate`, {
        method: 'POST'
      });
      if (!response.ok) {
        throw await readApiError(response, '');
      }
      const data = await response.json();
      alert(t('adminUi.validatedSkillsFound', { skills_count: formatNumber(data.skills_count ?? 0) }));
      fetchServers();
    } catch (error) {
      alert(describeApiError(t, 'adminUi.validationFailed', error));
    } finally {
      setValidatingId(null);
    }
  };

  const handleRefreshCache = async (serverId) => {
    setRefreshingId(serverId);
    try {
      const response = await apiFetch(`/configurations/a2a/${serverId}/refresh-cache`, {
        method: 'POST'
      });
      if (!response.ok) {
        throw await readApiError(response, '');
      }
      const data = await response.json();
      alert(t('adminUi.cacheRefreshedSkillsFound', { skills_count: formatNumber(data.skills_count ?? 0) }));
      fetchServers();
    } catch (error) {
      alert(describeApiError(t, 'adminUi.failedToRefreshCache', error));
    } finally {
      setRefreshingId(null);
    }
  };

  const handleShowSkills = (server) => {
    setSelectedServerSkills({
      name: server.name,
      skills: server.cached_agent_card_summary?.skills || [],
      defaultInputModes: server.cached_agent_card_summary?.defaultInputModes || [],
      defaultOutputModes: server.cached_agent_card_summary?.defaultOutputModes || []
    });
    setSkillsModalVisible(true);
  };

  const handleShowExtensions = (server) => {
    // Capabilities (incl. extensions[]) ride along in the cached summary, so the
    // list response already has everything — no extra fetch of the full card.
    // Guard the type: the card is fetched from an external agent and a malformed
    // one could send a non-array here, which would crash the modal's .map.
    const exts = server.cached_agent_card_summary?.capabilities?.extensions;
    setSelectedServerExtensions({
      name: server.name,
      extensions: Array.isArray(exts) ? exts : []
    });
    setExtensionsModalVisible(true);
  };

  const handleTestServer = (server) => {
    setTestingServer(server);
    setTestMessage('');
    setTestResponse('');
    setTestModalVisible(true);
  };

  const handleSendTestMessage = async () => {
    if (!testMessage.trim()) {
      alert(t('adminUi.pleaseEnterAMessage'));
      return;
    }

    setTestLoading(true);
    setTestResponse('');

    try {
      const token = getStoredAccessToken();
      const response = await fetch(`/api/configurations/a2a/${testingServer._id}/send-message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { 'Authorization': `Bearer ${token}` }),
        },
        body: JSON.stringify({
          message: testMessage,
          context_id: `test_${Date.now()}`
        })
      });

      if (!response.ok) {
        throw await readApiError(response, '');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let result = '';

      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.trim()) {
            try {
              const data = JSON.parse(line);
              result += JSON.stringify(data, null, 2) + '\n\n';
              setTestResponse(result);
            } catch (e) {
              result += line + '\n';
              setTestResponse(result);
            }
          }
        }
      }
    } catch (error) {
      setTestResponse(describeApiError(t, 'errors.requestFailed', error));
    } finally {
      setTestLoading(false);
    }
  };

  const handleGetTask = async (serverId) => {
    const inputTaskId = prompt(t('adminUi.a2aEnterTaskId'));
    if (!inputTaskId) return;

    try {
      const response = await apiFetch(`/configurations/a2a/${serverId}/tasks/${inputTaskId}`);
      if (!response.ok) {
        throw await readApiError(response, '');
      }
      const data = await response.json();
      setTaskDetails(data);
      setTaskId(inputTaskId);
      setTaskDetailsModalVisible(true);
    } catch (error) {
      alert(describeApiError(t, 'adminUi.failedToGetTask', error));
    }
  };

  const handleCancelTask = async (serverId) => {
    const inputTaskId = prompt(t('adminUi.a2aEnterTaskIdToCancel'));
    if (!inputTaskId) return;

    if (!confirm(t('adminUi.cancelTask', { inputTaskId }))) return;

    try {
      const response = await apiFetch(`/configurations/a2a/${serverId}/tasks/${inputTaskId}/cancel`, {
        method: 'POST'
      });
      if (!response.ok) {
        throw await readApiError(response, '');
      }
      const data = await response.json();
      alert(t('adminUi.taskCancelledStatus', { value1: data.status?.state || t('adminUi.a2aTaskUnknown') }));
    } catch (error) {
      alert(describeApiError(t, 'adminUi.failedToCancelTask', error));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setModalError(null);
    try {
      let submitData = {
        name: formData.name,
        endpoint_url: formData.endpoint_url,
        auth: buildAuthPayload(formData.auth),
        request_timeout_seconds: formData.request_timeout_seconds,
        enabled: formData.enabled,
        rpc_endpoint: formData.rpc_endpoint || '/a2a',
        long_running: formData.long_running,
        poll_interval_seconds: formData.poll_interval_seconds
      };

      if (formData.agent_card_url && formData.agent_card_url.trim() !== '') {
        submitData.agent_card_url = formData.agent_card_url;
      }

      const response = await apiFetch(
        editingServer ? `/configurations/a2a/${editingServer._id}` : '/configurations/a2a/',
        {
          method: editingServer ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(submitData)
        }
      );
      if (!response.ok) {
        throw await readApiError(response, '');
      }
      setModalVisible(false);
      fetchServers();
    } catch (error) {
      setModalError(describeApiError(t, editingServer ? 'adminUi.a2aUpdateFailed' : 'adminUi.a2aCreateFailed', error));
    }
  };

  // Probe the endpoint, validate its agent card, and auto-fill fields from it
  // (without saving). Resolves the card against the origin, so it works even if
  // the endpoint still has a path — the suggested endpoint then corrects it.
  const handleDiscover = async () => {
    if (!formData.endpoint_url || formData.endpoint_url.trim() === '') {
      setModalError(t('adminUi.a2aEndpointRequired'));
      return;
    }
    setDiscovering(true);
    setModalError(null);
    try {
      const body = {
        endpoint_url: formData.endpoint_url,
        auth: buildAuthPayload(formData.auth, { dropMaskedSecrets: true }),
        request_timeout_seconds: formData.request_timeout_seconds,
      };
      if (formData.agent_card_url && formData.agent_card_url.trim() !== '') {
        body.agent_card_url = formData.agent_card_url;
      }

      const response = await apiFetch('/configurations/a2a/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        throw await readApiError(response, '');
      }

      const data = await response.json();
      const s = data.suggested || {};
      const filled = new Set();
      setFormData(prev => {
        const next = { ...prev };
        if (s.endpoint_url) { next.endpoint_url = s.endpoint_url; filled.add('endpoint_url'); }
        if (s.rpc_endpoint) { next.rpc_endpoint = s.rpc_endpoint; filled.add('rpc_endpoint'); }
        if (s.agent_card_url) { next.agent_card_url = s.agent_card_url; filled.add('agent_card_url'); }
        // Fill the name from the card when it's empty or was itself auto-filled
        // (re-Discover refreshes it); preserve a name the user actually typed.
        if (s.name && (!prev.name.trim() || autoFilled.has('name'))) {
          next.name = s.name;
          filled.add('name');
        }
        return next;
      });
      setAutoFilled(filled);

      const cs = data.agent_card_summary || {};
      setDiscoveredInfo({
        name: cs.name,
        version: cs.version,
        protocolVersion: data.protocol_version,
        preferredTransport: data.preferred_transport,
        skills: cs.skills || [],
        defaultInputModes: cs.defaultInputModes || [],
        defaultOutputModes: cs.defaultOutputModes || [],
        discoveredCardUrl: data.discovered_card_url,
      });
    } catch (error) {
      setModalError(describeApiError(t, 'adminUi.a2aDiscoveryFailed', error));
    } finally {
      setDiscovering(false);
    }
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    // Editing a field drops its "auto-filled" badge — the value is now the user's.
    setAutoFilled(prev => {
      if (!prev.has(name)) return prev;
      const next = new Set(prev);
      next.delete(name);
      return next;
    });
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };
  const handleAuthChange = (field, value) => {
    setFormData(prev => ({
      ...prev,
      auth: { ...prev.auth, [field]: value }
    }));
  };

  const styles = {
    header: {
      display: 'flex',
      justifyContent: 'space-between',
      marginBottom: '20px'
    },
    infoBox: {
      marginBottom: '20px',
      padding: '10px',
      background: palette.paper,
      borderRadius: '4px',
      border: `1px solid ${palette.hairline}`
    },
    table: {
      width: '100%',
      borderCollapse: 'collapse',
      backgroundColor: palette.paper,
      border: `1px solid ${palette.hairline}`
    },
    th: {
      padding: '12px 8px',
      backgroundColor: palette['mist-soft'],
      color: palette.ash,
      borderBottom: `1px solid ${palette.hairline}`,
      textAlign: 'left',
      fontWeight: '600'
    },
    td: {
      padding: '12px 8px',
      borderBottom: `1px solid ${palette.hairline}`,
      color: palette.ink
    },
    modalOverlay: {
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 1000
    },
    modalContent: {
      background: palette.paper,
      margin: '50px auto',
      width: 'min(500px, calc(100% - 2rem))',
      padding: '20px',
      maxHeight: 'calc(100dvh - 100px)',
      overflow: 'auto',
      borderRadius: '8px',
      border: `1px solid ${palette.hairline}`
    },
    modalHeader: {
      display: 'flex',
      justifyContent: 'space-between',
      marginBottom: '20px',
      color: palette.ink
    },
    formGroup: {
      marginBottom: '15px'
    },
    label: {
      display: 'block',
      marginBottom: '5px',
      color: palette.ash,
      fontSize: '14px'
    },
    input: {
      width: '100%',
      padding: '8px',
      backgroundColor: palette.paper,
      border: `1px solid ${palette['control-line']}`,
      borderRadius: '4px',
      color: palette.ink,
      fontSize: '14px'
    },
    select: {
      width: '100%',
      padding: '8px',
      backgroundColor: palette.paper,
      border: `1px solid ${palette['control-line']}`,
      borderRadius: '4px',
      color: palette.ink,
      fontSize: '14px'
    },
    textarea: {
      width: '100%',
      padding: '8px',
      backgroundColor: palette.paper,
      border: `1px solid ${palette['control-line']}`,
      borderRadius: '4px',
      color: palette.ink,
      fontSize: '14px',
      fontFamily: 'monospace'
    },
    pre: {
      background: palette['code-ground'],
      padding: '10px',
      borderRadius: '4px',
      overflow: 'auto',
      maxHeight: '300px',
      color: palette['code-fg'],
      border: `1px solid ${palette.hairline}`
    },
    skillTag: {
      display: 'inline-block',
      margin: '2px 5px',
      padding: '2px 6px',
      background: palette.mist,
      borderRadius: '3px',
      fontSize: '12px',
      color: palette.graphite
    },
    skillItem: {
      marginBottom: '15px',
      borderBottom: `1px solid ${palette.hairline}`,
      paddingBottom: '10px'
    },
    buttonGroup: {
      display: 'flex',
      gap: '5px',
      flexWrap: 'wrap'
    },
    checkbox: {
      marginRight: '8px'
    },
    closeButton: {
      fontSize: '20px',
      background: 'none',
      border: 'none',
      color: palette.ash,
      cursor: 'pointer'
    }
  };

  // Label that grows a small badge when the field was filled by Discover.
  const fieldLabel = (text, field) => (
    <label style={styles.label}>
      {text}
      {autoFilled.has(field) && (
        <span style={{
          marginLeft: '8px', fontSize: '12px', color: palette.success,
          background: palette['success-soft'], border: `1px solid ${palette['success-line']}`,
          borderRadius: '4px', padding: '1px 6px', verticalAlign: 'middle'
        }}>
          {t('adminUi.fromAgentCard')}
        </span>
      )}
    </label>
  );

  const credentialInput = (label, secretField) => {
    const storedAuth = editingServer?.auth;
    const replacesEnvReference = storedAuth?.type === formData.auth.type
      && storedAuth[`${secretField}_env`] && !storedAuth[secretField];
    const masked = isMaskedSecret(formData.auth[secretField]);
    const inputId = `a2a-${secretField}`;

    return (
      <div style={styles.formGroup}>
        <label htmlFor={inputId} style={styles.label}>{label} *</label>
        <input
          id={inputId}
          type="password"
          value={formData.auth[secretField] || ''}
          onChange={(e) => handleAuthChange(secretField, e.target.value)}
          required
          placeholder={masked ? t('adminUi.leaveMaskedValueToKeepCurrent') : t('adminUi.pasteTheSecret')}
          autoComplete="new-password"
          style={styles.input}
          aria-describedby={`${inputId}-help`}
        />
        <div id={`${inputId}-help`} style={{ color: palette.ash, fontSize: '12px', marginTop: '4px' }}>
          {replacesEnvReference
            ? t('adminUi.a2AConfigurations.replaceLegacyCredential')
            : masked
              ? t('adminUi.a2AConfigurations.maskedCredentialDiscover')
              : t('adminUi.storedInTheBackendDatabaseAndMasked')}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">

      <main style={{ padding: '20px' }}>
      <div style={styles.header} className="flex-wrap items-center gap-2">
        <h2 style={{ color: palette.ink }}>{t('adminUi.a2aServerRegistry')}</h2>
        <Button size="sm" onClick={handleCreate}>{t('adminUi.addA2aServer')}</Button>
      </div>

      <div style={styles.infoBox}>
        <p style={{ color: palette.ash }}>{t('adminUi.iRegisterExternalA2aAgentsOnceAnd')}</p>
      </div>

      {loading && <div style={{ color: palette.ash }}>{t('adminUi.loading')}</div>}

      {!loading && (
        <div className="overflow-x-auto rounded-lg">
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>{t('adminUi.status')}</th>
              <th style={styles.th}>{t('adminUi.a2AConfigurations.name')}</th>
              <th style={styles.th}>{t('adminUi.endpoint')}</th>
              <th style={styles.th}>{t('adminUi.rpcPath')}</th>
              <th style={styles.th}>{t('adminUi.auth')}</th>
              <th style={styles.th}>{t('adminUi.skills')}</th>
              <th style={styles.th}>{t('adminUi.extensions')}</th>
              <th style={styles.th}>{t('adminUi.lastValidated')}</th>
              <th style={styles.th}>{t('adminUi.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {servers.map(server => {
              const extsRaw = server.cached_agent_card_summary?.capabilities?.extensions;
              const extensions = Array.isArray(extsRaw) ? extsRaw : [];
              const requiredExtCount = extensions.filter(e => e?.required).length;
              return (
              <tr
                key={server._id}
                data-preselect={server.id || server._id || undefined}
                style={highlightedA2A && (server.id === highlightedA2A || server._id === highlightedA2A) ? { outline: `2px solid ${palette.ink}`, outlineOffset: '-2px' } : undefined}
              >
                <td style={styles.td}>{server.enabled ? t('adminUi.active') : t('adminUi.disabled')}</td>
                <td style={styles.td}>{maskBrand(server.name)}</td>
                <td style={styles.td}>{maskBrand(server.endpoint_url)}</td>
                <td style={styles.td}>{maskBrand(server.rpc_endpoint) || '/a2a'}</td>
                <td style={styles.td}>{authLabel(t, server.auth?.type)}</td>
                <td style={styles.td}>
                  {t('adminUi.skillCount', { count: server.cached_agent_card_summary?.skills?.length || 0 })}
                  {(server.cached_agent_card_summary?.skills?.length || 0) > 0 && (
                    <Button size="sm" variant="secondary" className="ml-1" onClick={() => handleShowSkills(server)}>{t('adminUi.view')}</Button>
                  )}
                </td>
                <td style={styles.td}>
                  {extensions.length === 0 ? (
                    <span style={{ color: palette.ash }}>—</span>
                  ) : (
                    <>
                      {extensions.length}
                      {requiredExtCount > 0 && (
                        <span style={{ color: palette.warning, marginLeft: '4px' }} title={t('adminUi.required', { requiredExtCount })}>
                          ({requiredExtCount} {t('adminUi.requiredAbbreviation')}
                        </span>
                      )}
                      <Button size="sm" variant="secondary" className="ml-1" onClick={() => handleShowExtensions(server)}>{t('adminUi.view')}</Button>
                    </>
                  )}
                </td>
                <td style={styles.td}>
                  {server.last_validated_at ? formatDate(server.last_validated_at) : t('adminUi.never')}
                </td>
                <td style={styles.td}>
                  <div style={styles.buttonGroup}>
                    <Button size="sm" variant="secondary" onClick={() => handleValidate(server._id)} disabled={validatingId === server._id}>
                      {validatingId === server._id ? '...' : t('adminUi.validate')}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => handleRefreshCache(server._id)} disabled={refreshingId === server._id}>
                      {refreshingId === server._id ? '...' : t('adminUi.refresh')}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => handleTestServer(server)}>{t('adminUi.test')}</Button>
                    <Button size="sm" variant="secondary" onClick={() => handleGetTask(server._id)}>{t('adminUi.getTask')}</Button>
                    <Button size="sm" variant="secondary" onClick={() => handleCancelTask(server._id)}>{t('adminUi.cancel')}</Button>
                    <Button size="sm" variant="secondary" onClick={() => handleEdit(server)}>{t('adminUi.edit')}</Button>
                    <Button size="sm" variant="danger" onClick={() => handleDelete(server._id)}>{t('adminUi.delete')}</Button>
                  </div>
                </td>
              </tr>
            );})}
          </tbody>
        </table>
        </div>
      )}

      {/* Modal Form */}
      {modalVisible && (
        <div className="bg-scrim/20" style={styles.modalOverlay}>
          <div className="shadow-2xl" style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, color: palette.ink }}>{editingServer ? t('adminUi.edit') : t('adminUi.add')} {t('adminUi.a2aServer')}</h3>
              <button onClick={() => setModalVisible(false)} style={styles.closeButton}>×</button>
            </div>

            {modalError && (
              <div style={{
                background: palette['danger-soft'],
                border: `1px solid ${palette['danger-line']}`,
                color: palette.danger,
                padding: '10px 12px',
                borderRadius: '6px',
                marginBottom: '16px',
                fontSize: '13px',
                wordBreak: 'break-word'
              }}>
                <strong style={{ color: palette.danger }}>{t('adminUi.couldNotSave')}</strong>
                <div style={{ marginTop: '4px' }}>{maskBrand(modalError)}</div>
              </div>
            )}

            <form onSubmit={handleSubmit}>
              <div style={styles.formGroup}>
                {fieldLabel('Endpoint URL *', 'endpoint_url')}
                <div className="flex flex-wrap gap-2">
                  <input
                    type="url"
                    name="endpoint_url"
                    value={formData.endpoint_url}
                    onChange={handleInputChange}
                    required
                    placeholder={t('adminUi.httpHostPortOriginOnlyNoPath')}
                    style={styles.input}
                    className="min-w-[min(12rem,100%)] flex-1"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleDiscover}
                    disabled={discovering}
                  >
                    {discovering ? t('adminUi.discovering') : t('adminUi.discover')}
                  </Button>
                </div>
                <div style={{ color: palette.ash, fontSize: '12px', marginTop: '4px' }}>
                  {t('adminUi.baseOriginOfTheAgentEG')} <code>http://10.0.1.99:80</code>{t('adminUi.noPathTheCardIsReadFrom')} <code>{'{origin}/.well-known/agent-card.json'}</code>{t('adminUi.click')} <strong>{t('adminUi.a2AConfigurations.discover')}</strong> {t('adminUi.toFetchItAndAutoFillThe')}
                </div>
              </div>

              {discoveredInfo && (
                <div style={{
                  background: palette['success-soft'], border: `1px solid ${palette['success-line']}`,
                  borderRadius: '6px', padding: '10px 12px', marginBottom: '15px',
                  fontSize: '13px'
                }}>
                  <strong style={{ color: palette.success }}>{t('adminUi.agentCardDiscovered')}</strong>
                  <div style={{
                    marginTop: '6px', display: 'grid',
                    gridTemplateColumns: 'auto 1fr', gap: '3px 12px', color: palette.ash
                  }}>
                    <span>{t('adminUi.a2AConfigurations.name')}</span><span style={{ color: palette.ink }}>{maskBrand(discoveredInfo.name)}</span>
                    <span>{t('adminUi.version')}</span><span style={{ color: palette.ink }}>{maskBrand(discoveredInfo.version)}</span>
                    <span>{t('adminUi.protocol')}</span>
                    <span style={{ color: palette.ink }}>
                      A2A {maskBrand(discoveredInfo.protocolVersion) || '—'}
                      {discoveredInfo.preferredTransport ? ` · ${maskBrand(discoveredInfo.preferredTransport)}` : ''}
                    </span>
                    <span>{t('adminUi.skills')}</span>
                    <span style={{ color: palette.ink }}>
                      {discoveredInfo.skills.length}
                      {discoveredInfo.skills.length > 0
                        ? ` (${maskBrand(discoveredInfo.skills.map(s => s.name || s.id).join(', '))})`
                        : ''}
                    </span>
                    {discoveredInfo.defaultOutputModes.length > 0 && (
                      <>
                        <span>{t('adminUi.outputModes')}</span>
                        <span style={{ color: palette.ink }}>{maskBrand(discoveredInfo.defaultOutputModes.join(', '))}</span>
                      </>
                    )}
                  </div>
                  <div style={{ marginTop: '6px', fontSize: '12px', color: palette.ash, wordBreak: 'break-all' }}>
                    {t('adminUi.from')} {maskBrand(discoveredInfo.discoveredCardUrl)}
                  </div>
                </div>
              )}

              <div style={styles.formGroup}>
                {fieldLabel('Name *', 'name')}
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleInputChange}
                  required
                  placeholder={t('adminUi.autoFilledFromTheAgentCardEdit')}
                  style={styles.input}
                />
              </div>

              <div style={styles.formGroup}>
                {fieldLabel('Agent Card URL (Optional)', 'agent_card_url')}
                <input
                  type="url"
                  name="agent_card_url"
                  value={formData.agent_card_url}
                  onChange={handleInputChange}
                  placeholder={t('adminUi.customPathToAgentCard')}
                  style={styles.input}
                />
                <div style={{ color: palette.ash, fontSize: '12px', marginTop: '4px' }}>
                  {t('adminUi.ifEmptyTheCardIsFetchedFrom')} <code>{'{Endpoint URL}/.well-known/agent-card.json'}</code> {t('adminUi.whenYouSave')}
                </div>
              </div>

              <div style={styles.formGroup}>
                  {fieldLabel('RPC Endpoint Path', 'rpc_endpoint')}
                  <input
                    type="text"
                    name="rpc_endpoint"
                    value={formData.rpc_endpoint}
                    onChange={handleInputChange}
                    placeholder="/a2a"
                    style={styles.input}
                  />
                  <div style={{ color: palette.ash, fontSize: '12px', marginTop: '4px' }}>
                    {t('adminUi.pathAppendedToTheEndpointUrlFor')} <code>/a2a</code>{t('adminUi.discoverFillsThisFromTheCardS')} <code>url</code>.
                  </div>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>{t('adminUi.authenticationType')}</label>
                <select
                  value={formData.auth.type}
                  onChange={(e) => handleAuthChange('type', e.target.value)}
                  style={styles.select}
                >
                  <option value="none">{t('adminUi.a2AConfigurations.none')}</option>
                  <option value="bearer">{t('adminUi.bearerToken')}</option>
                  <option value="api_key">{t('adminUi.apiKey')}</option>
                  <option value="oauth2">{t('adminUi.oauth2AutoRefreshedToken')}</option>
                </select>
                <div style={{ color: palette.ash, fontSize: '12px', marginTop: '4px' }}>
                  {t('adminUi.use')} <strong>{t('adminUi.a2AConfigurations.none')}</strong> {t('adminUi.unlessTheAgentRequiresATokenMost')} <strong>OAuth2</strong> {t('adminUi.forAgentsBehindKeycloakAuth0OktaShort')}
                </div>
              </div>

              {(formData.auth.type === 'bearer' || formData.auth.type === 'api_key') && (
                <>
                  {credentialInput(formData.auth.type === 'bearer' ? t('adminUi.bearerToken') : t('adminUi.apiKey'), 'token')}

                  {formData.auth.type === 'api_key' && (
                    <div style={styles.formGroup}>
                      <label style={styles.label}>{t('adminUi.headerName')}</label>
                      <input
                        type="text"
                        value={formData.auth.header_name || ''}
                        onChange={(e) => handleAuthChange('header_name', e.target.value)}
                        placeholder="X-API-Key"
                        style={styles.input}
                      />
                      <div style={{ color: palette.ash, fontSize: '12px', marginTop: '4px' }}>
                        {t('adminUi.httpHeaderTheApiKeyIsSent')} <code>X-API-Key</code>).
                      </div>
                    </div>
                  )}
                </>
              )}

              {formData.auth.type === 'oauth2' && (
                <>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>{t('adminUi.grantType')}</label>
                    <select
                      value={formData.auth.grant_type || 'client_credentials'}
                      onChange={(e) => handleAuthChange('grant_type', e.target.value)}
                      style={styles.select}
                    >
                      <option value="client_credentials">{t('adminUi.clientCredentialsServiceAccount')}</option>
                      <option value="refresh_token">{t('adminUi.refreshTokenOfflineToken')}</option>
                    </select>
                    <div style={{ color: palette.ash, fontSize: '12px', marginTop: '4px' }}>
                      <strong>{t('adminUi.clientCredentials')}</strong> {t('adminUi.forAConfidentialMachineToMachineClient')}
                      <strong> {t('adminUi.refreshToken')}</strong> {t('adminUi.whenYouOnlyHaveAPreviouslyIssued')}
                    </div>
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.label}>{t('adminUi.tokenUrl')}</label>
                    <input
                      type="url"
                      value={formData.auth.token_url || ''}
                      onChange={(e) => handleAuthChange('token_url', e.target.value)}
                      required
                      placeholder="https://keycloak/realms/IDU/protocol/openid-connect/token"
                      style={styles.input}
                    />
                    <div style={{ color: palette.ash, fontSize: '12px', marginTop: '4px' }}>
                      {t('adminUi.theOauth2TokenEndpointTheBackendCalls')}
                    </div>
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.label}>{t('adminUi.clientId')}</label>
                    <input
                      type="text"
                      value={formData.auth.client_id || ''}
                      onChange={(e) => handleAuthChange('client_id', e.target.value)}
                      required
                      placeholder={t('adminUi.eGIduAuthHelper')}
                      style={styles.input}
                    />
                  </div>

                  {formData.auth.grant_type === 'refresh_token'
                    ? credentialInput(t('adminUi.refreshToken'), 'refresh_token')
                    : credentialInput(t('adminUi.clientSecret'), 'client_secret')}

                  <div style={styles.formGroup}>
                    <label style={styles.label}>{t('adminUi.scope')}</label>
                    <input
                      type="text"
                      value={formData.auth.scope || ''}
                      onChange={(e) => handleAuthChange('scope', e.target.value)}
                      placeholder={t('adminUi.openidProfileOfflineAccess')}
                      style={styles.input}
                    />
                    <div style={{ color: palette.ash, fontSize: '12px', marginTop: '4px' }}>
                      {t('adminUi.oauthScopesExample')} <code>{t('adminUi.offlineAccess')}</code> {t('adminUi.oauthOfflineAccess')}
                    </div>
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.label}>{t('adminUi.extraHeaderName')}</label>
                    <input
                      type="text"
                      value={formData.auth.header_name || ''}
                      onChange={(e) => handleAuthChange('header_name', e.target.value)}
                      placeholder={t('adminUi.eGXLitellmApiKey')}
                      style={styles.input}
                    />
                    <div style={{ color: palette.ash, fontSize: '12px', marginTop: '4px' }}>
                      {t('adminUi.optionalSentOnEveryRequestNextTo')}
                    </div>
                  </div>

                  {formData.auth.header_name && credentialInput(t('adminUi.extraHeaderValue'), 'token')}
                </>
              )}

              <div style={styles.formGroup}>
                <label style={styles.label}>{t('adminUi.requestTimeoutSeconds')}</label>
                <input
                  type="number"
                  name="request_timeout_seconds"
                  value={formData.request_timeout_seconds}
                  onChange={handleInputChange}
                  min={1}
                  max={300}
                  style={styles.input}
                />
              </div>

              <div style={styles.formGroup}>
                <label style={{ color: palette.ash, fontSize: '14px' }}>
                  <input
                    type="checkbox"
                    name="long_running"
                    checked={formData.long_running}
                    onChange={handleInputChange}
                    style={styles.checkbox}
                  />
                  {t('adminUi.longRunningSubmitOnceThenPollFor')}
                </label>
              </div>

              {formData.long_running && (
                <div style={styles.formGroup}>
                  <label style={styles.label}>{t('adminUi.pollIntervalSeconds')}</label>
                  <input
                    type="number"
                    name="poll_interval_seconds"
                    value={formData.poll_interval_seconds}
                    onChange={handleInputChange}
                    min={1}
                    max={3600}
                    style={styles.input}
                  />
                </div>
                          )}

              <div style={styles.formGroup}>
                <label style={{ color: palette.ash, fontSize: '14px' }}>
                  <input
                    type="checkbox"
                    name="enabled"
                    checked={formData.enabled}
                    onChange={handleInputChange}
                    style={styles.checkbox}
                  />
                  {t('adminUi.enabled')}
                </label>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setModalVisible(false)}>{t('adminUi.cancel')}</Button>
                <Button type="submit">{editingServer ? t('adminUi.update') : t('adminUi.create')}</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Skills Modal */}
      {skillsModalVisible && selectedServerSkills && (
        <div className="bg-scrim/20" style={styles.modalOverlay}>
          <div className="shadow-2xl" style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, color: palette.ink }}>{t('adminUi.skillsFor')} {maskBrand(selectedServerSkills.name)}</h3>
              <button onClick={() => setSkillsModalVisible(false)} style={styles.closeButton}>×</button>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <strong style={{ color: palette.ash }}>{t('adminUi.inputModes')}</strong>
              <div>
                {selectedServerSkills.defaultInputModes.length === 0 ? (
                  <span style={{ color: palette.ash }}>{t('adminUi.a2AConfigurations.none')}</span>
                ) : (
                  selectedServerSkills.defaultInputModes.map(mode => (
                    <span key={mode} style={styles.skillTag}>{maskBrand(mode)}</span>
                  ))
                )}
              </div>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <strong style={{ color: palette.ash }}>{t('adminUi.a2AConfigurations.outputModes')}</strong>
              <div>
                {selectedServerSkills.defaultOutputModes.length === 0 ? (
                  <span style={{ color: palette.ash }}>{t('adminUi.a2AConfigurations.none')}</span>
                ) : (
                  selectedServerSkills.defaultOutputModes.map(mode => (
                    <span key={mode} style={styles.skillTag}>{maskBrand(mode)}</span>
                  ))
                )}
              </div>
            </div>

            <h4 style={{ color: palette.ink }}>{t('adminUi.availableSkills')}</h4>
            {selectedServerSkills.skills.length === 0 ? (
              <p style={{ color: palette.ash }}>{t('adminUi.noSkillsAvailable')}</p>
            ) : (
              selectedServerSkills.skills.map((skill, idx) => (
                <div key={idx} style={styles.skillItem}>
                  <strong style={{ color: palette.ink }}>{maskBrand(skill.name)}</strong>
                  <div style={{ color: palette.ash, fontSize: '12px' }}>{t('adminUi.id')} {maskBrand(skill.id)}</div>
                  {skill.description && <div style={{ color: palette.ash, fontSize: '12px' }}>{maskBrand(skill.description)}</div>}
                  {skill.tags && skill.tags.length > 0 && (
                    <div style={{ marginTop: '5px' }}>
                      {skill.tags.map(tag => <span key={tag} style={styles.skillTag}>{maskBrand(tag)}</span>)}
                    </div>
                  )}
                  {/* Array.isArray, not just .length: the card is unvalidated external
                      input, so a non-conformant agent can send examples/modes as a bare
                      string — .map on which would crash the modal. */}
                  {Array.isArray(skill.examples) && skill.examples.length > 0 && (
                    <div style={{ marginTop: '6px' }}>
                      <span style={{ color: palette.ash, fontSize: '12px' }}>{t('adminUi.examplePrompts')}</span>
                      <ul style={{ margin: '4px 0 0', paddingLeft: '18px', color: palette.ash, fontSize: '12px' }}>
                        {skill.examples.map((ex, i) => <li key={i}>{maskBrand(ex)}</li>)}
                      </ul>
                    </div>
                  )}
                  {/* Per-skill modes override the agent defaults shown above — only shown when the skill sets them. */}
                  {Array.isArray(skill.inputModes) && skill.inputModes.length > 0 && (
                    <div style={{ marginTop: '6px', fontSize: '12px', color: palette.ash }}>
                      {t('adminUi.input')} {skill.inputModes.map(m => <span key={m} style={styles.skillTag}>{maskBrand(m)}</span>)}
                    </div>
                  )}
                  {Array.isArray(skill.outputModes) && skill.outputModes.length > 0 && (
                    <div style={{ marginTop: '4px', fontSize: '12px', color: palette.ash }}>
                      {t('adminUi.output')} {skill.outputModes.map(m => <span key={m} style={styles.skillTag}>{maskBrand(m)}</span>)}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Extensions Modal */}
      {extensionsModalVisible && selectedServerExtensions && (
        <div className="bg-scrim/20" style={styles.modalOverlay}>
          <div className="shadow-2xl" style={{ ...styles.modalContent, width: 'min(600px, calc(100% - 2rem))' }}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, color: palette.ink }}>{t('adminUi.extensionsFor')} {maskBrand(selectedServerExtensions.name)}</h3>
              <button onClick={() => setExtensionsModalVisible(false)} style={styles.closeButton}>×</button>
            </div>

            <div style={styles.infoBox}>
              <p style={{ color: palette.ash, margin: 0, fontSize: '13px' }}>
                {t('adminUi.protocolExtensionsTheAgentSCardAdvertises')} <strong>{t('adminUi.a2AConfigurations.required')}</strong> {t('adminUi.extensionWithAParameterSchemaIsAuto')}
              </p>
            </div>

            {selectedServerExtensions.extensions.length === 0 ? (
              <p style={{ color: palette.ash }}>{t('adminUi.noExtensionsDeclared')}</p>
            ) : (
              selectedServerExtensions.extensions.map((ext, idx) => {
                const props = ext?.params?.properties;
                const propNames = props && typeof props === 'object' ? Object.keys(props) : [];
                const requiredProps = Array.isArray(ext?.params?.required) ? ext.params.required : [];
                return (
                  <div key={idx} style={styles.skillItem}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <code style={{ color: palette.ink, fontSize: '13px', wordBreak: 'break-all' }}>{maskBrand(ext?.uri) || t('adminUi.noUri')}</code>
                      <span style={{
                        fontSize: '12px', padding: '1px 6px', borderRadius: '4px',
                        ...(ext?.required
                          ? { color: palette.warning, background: palette['warning-soft'], border: `1px solid ${palette['warning-line']}` }
                          : { color: palette.ash, background: palette.mist, border: `1px solid ${palette.hairline}` })
                      }}>
                        {ext?.required ? t('adminUi.requiredBadge') : t('adminUi.optional')}
                      </span>
                    </div>
                    {ext?.description && (
                      <div style={{ color: palette.ash, fontSize: '12px', marginTop: '4px' }}>{maskBrand(ext.description)}</div>
                    )}
                    {propNames.length > 0 && (
                      <div style={{ marginTop: '6px' }}>
                        <span style={{ color: palette.ash, fontSize: '12px', marginRight: '4px' }}>{t('adminUi.parameters')}</span>
                        {propNames.map(p => (
                          <span key={p} style={styles.skillTag}>
                            {maskBrand(p)}{requiredProps.includes(p) ? ' *' : ''}
                          </span>
                        ))}
                      </div>
                    )}
                    {ext?.params && (
                      <details style={{ marginTop: '6px', cursor: 'pointer' }}>
                        <summary style={{ color: palette.info, fontSize: '12px' }}>{t('adminUi.parameterSchemaJson')}</summary>
                        <pre style={{ ...styles.pre, marginTop: '6px' }}>{maskBrandJson(ext.params)}</pre>
                      </details>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Test Modal */}
      {testModalVisible && testingServer && (
        <div className="bg-scrim/20" style={styles.modalOverlay}>
          <div className="shadow-2xl" style={{ ...styles.modalContent, width: 'min(600px, calc(100% - 2rem))' }}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, color: palette.ink }}>{t('adminUi.testServer')} {maskBrand(testingServer.name)}</h3>
              <button onClick={() => setTestModalVisible(false)} style={styles.closeButton}>×</button>
            </div>

            <div>
              <label style={styles.label}>{t('adminUi.message')}</label>
              <textarea
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                rows={3}
                style={styles.textarea}
                placeholder={t('adminUi.enterYourMessageHere')}
              />
            </div>

            <div style={{ marginTop: '10px' }}>
              <Button size="sm" onClick={handleSendTestMessage} disabled={testLoading}>
                {testLoading ? t('adminUi.sending') : t('adminUi.sendMessage')}
              </Button>
            </div>

            {testResponse && (
              <div style={{ marginTop: '20px' }}>
                <label style={styles.label}>{t('adminUi.response')}</label>
                <pre style={styles.pre}>
                  {maskBrand(testResponse)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Task Details Modal */}
      {taskDetailsModalVisible && taskDetails && (
        <div className="bg-scrim/20" style={styles.modalOverlay}>
          <div className="shadow-2xl" style={{ ...styles.modalContent, width: 'min(600px, calc(100% - 2rem))' }}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, color: palette.ink }}>{t('adminUi.taskDetails')} {taskId}</h3>
              <button onClick={() => setTaskDetailsModalVisible(false)} style={styles.closeButton}>×</button>
            </div>

            <pre style={styles.pre}>
              {maskBrandJson(taskDetails)}
            </pre>
          </div>
        </div>
      )}
      </main>
    </div>
  );
};

export default A2AConfigurations;
