// Explicit integration test for an unsigned local ZIP and a disposable debug workspace.
// No live connection credentials, browser flow, models, platform requests or existing user profile.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const { AIDES_COMPONENT_CLI: cli, AIDES_DEBUG_SERVER: server } = process.env
const zip = process.argv[2]
assert(zip && isAbsolute(cli) && isAbsolute(server))
const { manageRequest, checkInstallation, planWidgetPlacement, checkWidgetPlacement } =
  await import(new URL('./lib/isolated.mts', pathToFileURL(cli)))
const run = (...args) => JSON.parse(execFileSync(process.execPath, [cli, ...args]))
assert.equal(run('verify', zip, zip + '.sha256').ok, true)
const { manifest, hostRequirements } = run('inspect', zip)
assert.equal(manifest.id, 'stripe')
assert.deepEqual(hostRequirements, { service: 1, ecosystemServices: 2, serviceGroups: 1, widgetPresentation: 1 })

const listener = createServer().listen(0, '127.0.0.1')
await once(listener, 'listening')
const port = listener.address().port
listener.close()
await once(listener, 'close')
const home = realpathSync(mkdtempSync(join(tmpdir(), 'stripe-check-')))
const data = join(home, 'workspace')
const env = {
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: home, TMPDIR: home,
  AIDES_DATA_DIR: data, AIDES_TEST_COMPONENT_ROOT: data, AIDES_MODEL_CACHE_DIR: join(home, 'models'),
  AIDES_HOST: '127.0.0.1', AIDES_PORT: String(port)
}
const child = spawn(server, ['serve'], { cwd: home, env, stdio: 'ignore' })
const stopped = once(child, 'exit').catch(() => {})
const interrupt = () => child.kill('SIGTERM')
process.once('SIGINT', interrupt)
process.once('SIGTERM', interrupt)
let token
async function call(route, body, denied = false) {
  const reply = await fetch('http://127.0.0.1:' + port + '/api/v1/' + route, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  })
  const context = [route, body?.action, reply.status].join(' ')
  if (denied) {
    assert.ok([400, 403, 409, 422].includes(reply.status), context)
    return reply.status
  }
  assert.ok(reply.ok, context)
  return reply.json()
}

try {
  for (let i = 0; ; i++) {
    assert(i < 100 && child.pid && child.exitCode === null && child.signalCode === null)
    if (await call('health').then(v => v.status === 'ok', () => false)) break
    await delay(100)
  }
  const helper = (...args) => execFileSync(server, args, { env, cwd:home, encoding:'utf8' }).trim()
  const host = await call('pair', { name:'Local test', code:helper('invite') })
  const peer = await call('pair', { name:'Paired test', code:helper('invite') })
  assert(host.token && peer.token && host.deviceID !== peer.deviceID)
  token = host.token
  const area = randomUUID().toUpperCase()
  await call('areas', { name: 'Synthetic reconciliation', icon: 'book', id: area })
  const api = (action, fields, denied) =>
    call('components/manage', manageRequest(action, fields, hostRequirements), denied)
  const catalog = () => api('catalog', { area, localeCapability: 3 })
  const change = async (action, fields, denied) => api(action, { revision: (await catalog()).revision, ...fields }, denied)
  const { workspaceID } = await catalog()
  const registration = await call('device-files', { action:'register', workspace:workspaceID,
    localProof: helper('desktop-proof', workspaceID, host.deviceID),
    profile: { id:host.deviceID, alias:'Local test', enabled:true, version:1, lastSeen:new Date().toISOString() } })
  assert.equal(registration.board.host, host.deviceID)
  const initial = await catalog()
  assert.equal(initial.installations.length, 0)
  const install = manageRequest('install', { revision: initial.revision, zip: readFileSync(zip).toString('base64') }, hostRequirements)
  const legacy = structuredClone(install)
  delete legacy.hostCapabilities.serviceGroups
  const incompatible = await call('components/manage', legacy, true)
  assert.equal((await catalog()).installations.length, 0)
  const { installation, generation } = await call('components/manage', install)
  checkInstallation(await catalog(), hostRequirements, installation, generation)
  const membership = { area, installation, generation, workspaceID }
  await change('join', membership)
  const [installed] = (await catalog()).installations
  const entry = manifest.id
  const read = path => JSON.parse(readFileSync(new URL('../component/' + path, import.meta.url)))
  // Gallery data is available without an account or any page grants.
  const { size, widgetPresentation } = read(manifest.widgets[0].entry)
  assert.deepEqual(installed.widgetTemplates, { overdue: { size, widgetPresentation } })
  for (const lang of ['en', 'zh-Hans']) {
    const messages = read('locales/' + lang + '.json')
    for (const row of widgetPresentation.sample.rows) {
      for (const ref of Object.values(row)) {
        const key = ref.slice('@l10n:'.length)
        assert.equal(installed.locales[lang][key], messages[key])
      }
    }
  }
  const olderCatalog = structuredClone(manageRequest('catalog', { area, localeCapability: 3 }, hostRequirements))
  delete olderCatalog.hostCapabilities.widgetPresentation
  const [older] = (await call('components/manage', olderCatalog)).installations
  assert.equal(older.widgetTemplates, undefined)
  assert.deepEqual(older.hostRequirements, { service: 1, ecosystemServices: 2, serviceGroups: 1 })
  for (const dictionary of Object.values(older.locales)) {
    assert.ok(!Object.keys(dictionary).some(key => key.startsWith('widget.overdue.sample.')))
  }
  const source = read(manifest.connectors[0].entry)
  const ops = source.operations.map(op => op.id).sort()
  const purposes = installed.connectors[entry].purposeUses
  assert.deepEqual(Object.keys(purposes).sort(), ops)
  for (const allowed of Object.values(purposes)) assert.deepEqual(allowed, ['display'])
  const scopes = ['allocations.read', 'charges.read', 'invoices.read', 'payments.read', 'subscriptions.read']
  for (const principal of [peer, host]) {
    token = principal.token
    const auth = await api('oauthProfiles', { workspaceID, installation, entry })
    assert.deepEqual(auth.manualScopes, scopes)
  }

  const subject = 'acct_Test42'
  const synth = () => 'rk_test_' + randomUUID()
  const account = { workspaceID, installation, entry, name: 'Synthetic sandbox', declaration: entry,
    method: 'token', subject, origin: source.connections[0].origin, scopes: ['invoices.read'] }
  for (const prefix of ['sk_test_', 'rk_live_', 'pk_test_']) {
    assert.equal(await change('connect', { ...account, secret: prefix + randomUUID() }, true), 400)
  }
  for (const fields of [{ scopes: ['payments.write'] }, { scopes: ['allocations.read'] },
    { scopes: ['allocations.read', 'payments.read'] }, { subject: 'unbound' }, { origin: 'https://example.invalid' }]) {
    await change('connect', { ...account, secret: synth(), ...fields }, true)
  }
  const { connection } = await change('connect', { ...account, secret: synth() })
  assert(connection)
  // A display name is not an account key, even in the same installation.
  const other = await change('connect', { ...account, subject: 'acct_Second', secret: synth(), scopes: ['payments.read'] })
  assert.notEqual(other.connection, connection)
  const accounts = await catalog()
  const visible = id => accounts.connections.find(item => item.id === id)
  assert.equal(visible(connection).name, account.name)
  assert.equal(visible(other.connection).name, account.name)
  assert.deepEqual(visible(connection).serviceOperations, ['invoices', 'overdue'])
  assert.deepEqual(visible(other.connection).serviceOperations, ['payments'])
  assert.ok(!JSON.stringify(accounts).includes('rk_test_'))
  const base = { area, installation, enabled: true }
  const invoice = { ...base, entry, kind: 'connector', resources: [subject], connection,
    operations: ['invoices', 'overdue'], dataPurposes: ['display'] }
  for (const bad of [{ operations: ['allocations'] }, { operations: ['refund'] }, { operations: ['payments'] },
    { connection: other.connection, resources: ['acct_Second'] }, { resources: [] }, { connection: randomUUID().toUpperCase() }]) {
    await change('bind', { binding: { ...invoice, ...bad } }, true)
  }
  assert.equal((await catalog()).bindings.length, 0)
  await change('bind', { binding: invoice })
  const [bound] = (await catalog()).bindings
  assert.equal(bound.connection, connection)
  assert.deepEqual([...bound.operations].sort(), invoice.operations)
  await change('remove', { binding: bound.id })
  await change('disconnect', { workspaceID, connection })
  const unaffected = (await catalog()).connections.find(item => item.id === other.connection)
  assert.deepEqual(unaffected.serviceOperations, ['payments'])
  await change('disconnect', { workspaceID, connection: other.connection })
  console.log('Same-name accounts retained separate permissions before and after disconnect.')

  // No invocation while a synthetic account is connected. Tests never contact Stripe.
  const connected = await change('connect', { ...account, secret: synth(), scopes })
  await change('bind', { binding: { ...invoice, operations: ops, connection: connected.connection } })
  const [connector] = (await catalog()).bindings
  assert.equal(connector.connection, connected.connection)
  assert.deepEqual([...connector.operations].sort(), ops)
  assert.deepEqual(installed.languages, ['en', 'zh-Hans'])
  const locales = Object.fromEntries(installed.languages.map(lang => [lang, read('locales/' + lang + '.json')]))
  for (const [lang, copy] of Object.entries(locales)) {
    for (const kind of ['connector', 'view', 'skill', 'widget']) {
      const key = kind + '.' + manifest[kind + 's'][0].id + '.name'
      assert.equal(installed.locales[lang][key], copy[key])
    }
    assert.equal(installed.locales[lang]['connector.stripe.resourceHint'], copy['connector.stripe.resourceHint'])
  }
  const pages = []
  for (const kind of ['view', 'widget']) {
    const surface = manifest[kind + 's'][0]
    const grant = { ...base, kind, entry: surface.id, connector: connector.id }
    await change('bind', { binding: grant }, true)
    await change('bind', { binding: { ...grant, configuration: { resource: subject } } })
    const snapshot = await catalog()
    const row = snapshot.bindings.find(b => b.kind === kind)
    assert.equal(row.connector, connector.id)
    assert.equal(row.configuration.resource, subject)
    const scope = { area, binding: row.id, version: row.version, presentationVersion: 4 }
    if (kind === 'widget') {
      const placement = planWidgetPlacement(snapshot, row, randomUUID().toUpperCase())
      if (placement) {
        for (const principal of [peer, host]) {
          token = principal.token
          assert.equal(await api('page', scope, true), 403)
        }
        const receipt = await api('widgetLayout', placement)
        checkWidgetPlacement(await catalog(), placement, receipt)
        console.log('Both clients were denied the hidden Widget before verified dashboard placement.')
      }
    }
    for (const principal of [peer, host]) {
      token = principal.token
      const { page } = await api('page', scope)
      const expected = read(surface.entry)
      if (kind === 'widget') delete expected.widgetPresentation
      assert.deepEqual(page, expected)
      const live = await catalog()
      const [active] = live.installations
      const linked = live.connections.find(c => c.id === connected.connection)
      assert(live.accountAccess[linked.id])
      assert.deepEqual(linked.serviceOperations, ops)
      assert.equal(linked.method, 'token')
      assert.equal(linked.origin, source.connections[0].origin)
      assert.equal(linked.installation, installation)
      assert.equal(linked.declaration, entry)
      assert.equal(row.connectorVersion, connector.version)
      assert.deepEqual(connector.resources, [subject])
      const refs = [...JSON.stringify(page).matchAll(/@l10n:([a-zA-Z0-9_.-]+)/g)]
      for (const [lang, copy] of Object.entries(locales)) {
        for (const [,key] of refs) assert.equal(active.locales[lang][key], copy[key], lang + ' ' + key)
      }
    }
    pages.push({ ...scope, operation: 'overdue', input: { resource: subject }, source: 'overdue',
      readOnly: kind === 'widget', timeZone: 'UTC', locale: 'zh-Hans' })
  }
  console.log('Both clients loaded the verified View, Widget and localized labels. Missing resources refused.')
  console.log('Both paired clients saw five read scopes. Eight invalid registrations and six invalid bindings denied.')
  await change('disconnect', { workspaceID, connection: connected.connection })
  for (const principal of [peer, host]) {
    token = principal.token
    for (const request of pages) {
      await api('invoke', { ...request, requestID: randomUUID().toUpperCase() }, true)
    }
  }
  for (const page of pages) {
    await change('remove', { binding: page.binding })
    assert.equal(await api('page', { area, binding: page.binding, version: page.version, presentationVersion: 4 }, true), 403)
  }
  await change('remove', { binding: connector.id })
  await change('bind', { binding: { ...base, kind: 'skill', entry } })
  assert.deepEqual((await catalog()).bindings.map(row => row.kind), ['skill'])
  console.log('Revoked reads denied on both clients, removed pages inaccessible, Skill independent of Stripe access.')
  await change('leave', membership)
  await change('uninstall', { installation })
  const final = await catalog()
  assert.equal(final.installations.length, 0)
  assert.equal(final.bindings.length, 0)
  console.log({ id: manifest.id, incompatible, uninstalled: true })
} finally {
  if (child.exitCode === null && child.signalCode === null && child.pid) {
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
    await stopped
    clearTimeout(timer)
  }
  rmSync(home, { recursive: true, force: true })
}
