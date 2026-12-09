/** Web tools that each Agent sees only while its model route can use them. @module dsh-tool-ocr/readiness */

import { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'

/**
 * Register one tool that each Agent sees only while the route of its next step
 * is ready. The check asks about the provider `agent.model.current()` names and
 * runs when the Agent is created, which awaits it; when its Session records a
 * model selection, a request on another route, or a preset change; when a
 * credential or the set of DeepSeek routes changes; and for Agents that exist
 * when the plugin loads. A step that starts while a check runs uses the previous
 * answer, and a newer check for the same Agent discards an older one's answer. A
 * rejected check hides the tool from that Agent and logs one warning per
 * provider until a check for that provider succeeds.
 * @param ctx - plugin context owning the registration and its listeners.
 * @param tool - tool definition.
 * @param ready - whether the OCR endpoint can authenticate for the route; `provider` is undefined when the Agent has no route.
 * @returns the registry holding the tool; `get(tool.name, agent)` reports whether that Agent currently has it.
 */
export function addWhenRouteReady(ctx, tool, ready) {
  const registry = new AgentToolRegistry()
  ctx.effect(() => registry.register(tool), `tool-ocr.${tool.name}`)
  ctx.tools.include(registry)
  let closed = false
  ctx.effect(() => () => { closed = true }, `tool-ocr.${tool.name}.checks`)
  // The latest check for each Agent, keyed by identity so a newer check supersedes it.
  const checks = new WeakMap()
  // Providers whose failed check was already reported; a successful check re-arms the warning.
  const failing = new Set()
  // An answer that settles after unload is dropped silently.
  const report = (level, message, error) => {
    if (!closed) ctx.logger[level](`${message}: %o`, error)
  }
  const check = async (agent) => {
    const latest = { provider: agent.model.current()?.provider }
    checks.set(agent, latest)
    let available = false
    try {
      available = await ready(latest.provider)
      failing.delete(latest.provider)
    } catch (error) {
      if (!failing.has(latest.provider)) {
        failing.add(latest.provider)
        report('warn', `tool-ocr: cannot check whether ${tool.name} is available on provider ${JSON.stringify(latest.provider)} (Session ${agent.id}); Agents on that provider do not see it until a later check succeeds. Check that provider's DeepSeek credential and settings`, error)
      }
    }
    if (!closed && checks.get(agent) === latest) registry.set(agent, available ? [tool.name] : [])
  }
  const checkInBackground = (agent) => {
    check(agent).catch((error) => { report('error', `tool-ocr: cannot update ${tool.name} for Session ${agent.id}`, error) })
  }
  const checkAll = () => {
    for (const agent of ctx.agents.list()) checkInBackground(agent)
  }
  ctx.on('agent/created', async ({ agent }) => { await check(agent) })
  ctx.on('session/event', (session, event) => {
    if (event.type !== 'model/selection' && event.type !== 'request/header' && event.type !== 'agent-preset/selected') return
    const agent = ctx.agents.get(session.id)
    if (agent === undefined) return
    // A recorded selection or request changes the route only when it names another provider.
    if (event.type !== 'agent-preset/selected' && checks.get(agent)?.provider === agent.model.current()?.provider) return
    checkInBackground(agent)
  })
  ctx.on('credentials/reference-updated', checkAll)
  ctx.on('credentials/record-updated', checkAll)
  checkAll()
  return registry
}
