import { animateReaper, loadReaper } from './reaper'
import { animateThrone, loadThrone } from './splitThrone'
import { loadSarcophagus } from './sarcophagus'
import { loadGrasp, loadPortal } from './undeadPortals'

export async function loadUndead() {
  const [source, core, mirror, prism, shield, grasp] = await Promise.all([
    loadReaper(), loadThrone(), loadPortal('hand'), loadPortal('bat'), loadSarcophagus(), loadGrasp(),
  ])
  return { source, core, mirror, prism, shield, grasp, animateReaper, animateThrone }
}
