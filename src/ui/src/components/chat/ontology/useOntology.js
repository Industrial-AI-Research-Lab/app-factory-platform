import {useEffect, useState} from 'react'
import {loadOntology} from './ontologyArtifact.js'
export default function useOntology(projectId, reference, attempt = 0) {
  const key = JSON.stringify([projectId, reference, attempt])
  const [state, setState] = useState({key, status: 'loading'})
  useEffect(() => {
    const [scopedProjectId, scopedReference] = JSON.parse(key)
    const controller = new AbortController()
    setState({key, status: 'loading'})
    loadOntology({projectId: scopedProjectId, reference: scopedReference, signal: controller.signal})
      .then(document => { if (!controller.signal.aborted) setState({key, status: 'ready', document}) })
      .catch(error => { if (!controller.signal.aborted) setState({key, status: 'error', error: error.message}) })
    return () => controller.abort()
  }, [key])
  return state.key === key ? state : {key, status: 'loading'}
}
