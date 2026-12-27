import {test} from 'node:test'
import assert from 'node:assert/strict'
import page from '../component/views/stripe.json' with {type: 'json'}
import connector from '../component/connectors/stripe.json' with {type: 'json'}
import fixtures from './fixtures/contracts.json' with {type: 'json'}

const walk = nodes => nodes.flatMap(node => [node, ...walk(node.children ?? [])])
const controls = walk(page.layout)
const field = id => controls.find(node => node.id === id)
const operation = id => connector.operations.find(op => op.id === id)
const output = (id, status = 'ok') => fixtures.find(x => x.operation === id &&
  x.caller === 'view' && x.expect === 'accept' && x.output?.status === status).output
const result = id => page.layout.find(x => x.type === 'result' && x.action === id)
const keys = obj => Object.keys(obj).sort()
const project = (id, response = output(id)) => {
  const node = result(id)
  return response[node.itemsKey].map(row => Object.fromEntries(
    node.fields.filter(k => Object.hasOwn(row, k)).map(k => [k, row[k]])))
}
const params = (id, draft = {}, resource = 'acct_Test42') => {
  const action = page.actions.find(a => a.id === id)
  const state = {...page.state, ...draft, resource}
  return Object.fromEntries(Object.entries(action.input).map(([key, value]) => {
    assert.ok(value.startsWith('$state.'))
    const field = value.slice(7)
    assert.ok(Object.hasOwn(state, field))
    return [key, state[field]]
  }))
}

test('only the host supplies the sandbox and every read is explicit', () => {
  assert.equal(page.presentationVersion, 4)
  assert.deepEqual(page.configuration.required, ['resource'])
  assert.equal(page.configuration.properties.resource.format, 'resource')
  assert.equal(page.configuration.additionalProperties, false)
  assert.equal(page.state.resource, '')
  assert.equal(field('resource').type, 'binding')
  assert.equal(controls.filter(x => x.id === 'resource').length, 1)
  for (const key of ['chat', 'refresh', 'dataSources', 'navigation']) assert.ok(!(key in page))
  assert.ok(!controls.some(x => x.source || x.reference || x.documents || x.target))
  assert.doesNotMatch(JSON.stringify(page), /https?:|acct_|rk_test_|\$row\.|\$result\./)
  for (const {id, operation: op, input} of page.actions) {
    assert.equal(id, op)
    assert.equal(operation(id).execution.action, 'read')
    assert.deepEqual(keys(input), keys(operation(id).input.properties))
    assert.equal(params(id, {}, 'acct_Second').resource, 'acct_Second')
    assert.equal(controls.filter(x => x.type === 'button' && x.action === id).length, 1)
    assert.equal(controls.filter(x => x.type === 'result' && x.action === id).length, 1)
    const node = result(id)
    assert.equal(node.itemsKey, 'items')
    assert.deepEqual([...node.fields].sort(), keys(operation(id).output.properties.items.items.properties))
    assert.deepEqual(keys(node.columns), [...node.fields].sort())
    assert.equal(node.fields.includes('link'), id !== 'overdue')
    assert.deepEqual(project(id), output(id).items)
    for (const status of ['empty', 'offline', 'unavailable', 'forbidden', 'rateLimited']) {
      assert.deepEqual(project(id, output(id, status)), [])
    }
  }
})

test('Widget filters select overdue invoices within the same UTC window', () => {
  const blank = {resource:'acct_Test42', from:'', to:'', currency:''}
  assert.deepEqual(params('overdue'), blank)
  assert.deepEqual(params('invoices'), {...blank, state:'overdue', page:'1'})
  const draft = {from:'2025-01-01', to:'2025-01-15', currency:'JPY', invoiceState:'partialOverdue', page:'2'}
  const window = {resource:blank.resource, from:draft.from, to:draft.to, currency:'JPY'}
  assert.deepEqual(params('invoices', draft), {...window, state:'partialOverdue', page:'2'})
  assert.deepEqual(params('overdue', draft), window)
  assert.deepEqual(project('overdue').map(x => x.currency), ['JPY', 'USD'])
  const [overdue, automatic] = project('invoices')
  assert.ok(overdue.partialOverdue && overdue.overdue && overdue.paid > 0)
  assert.equal(overdue.remaining, project('overdue')[0].remaining)
  assert.equal(automatic.overdue, false)
  assert.equal(automatic.collection, 'charge_automatically')
  assert.equal(automatic.due, undefined)
})

test('independent status menus use the exact provider filters and isolate pagination', () => {
  for (const [id, menu] of [['payments','paymentState'], ['invoices','invoiceState'], ['subscriptions','subscriptionState']]) {
    const picker = field(menu)
    assert.equal(picker.type,'picker')
    assert.equal(picker.required,true)
    assert.deepEqual(picker.options, operation(id).input.properties.state.enum.filter(Boolean))
    assert.equal(picker.optionLabels.length, picker.options.length)
    for (const state of picker.options) {
      const draft = {paymentState:'processing', subscriptionState:'paused', invoiceState:'automatic',
        [menu]:state, page:'40', currency:'usd', from:'2024-02-29', to:'2024-03-01'}
      assert.deepEqual(params(id, draft), {resource:'acct_Test42', from:draft.from, to:draft.to,
        currency:'usd', state, page:'40'})
    }
  }
  assert.equal(project('subscriptions')[0].cancelAtPeriodEnd, false)
})

test('display preserves integer units, UTC dates and signed or missing taxes', () => {
  for (const {id} of page.actions) {
    for (const [name, spec] of Object.entries(result(id).columns)) {
      if (['remaining','paid','amount','received','captured','refunded','tax'].includes(name)) {
        assert.equal(spec.format, 'decimal')
        assert.equal(spec.scale, 0)
        assert.equal(spec.currency, undefined)
      }
      if (['due','created'].includes(name)) {
        assert.equal(spec.format, 'dateTime')
        assert.equal(spec.timeZone, 'UTC')
      }
    }
  }
  const invoice = output('invoices')
  const credited = fixtures.find(x => x.expect === 'accept' && x.output?.items?.[0]?.tax === Number.MIN_SAFE_INTEGER)
  assert.equal(project('invoices', credited.output)[0].tax, Number.MIN_SAFE_INTEGER)
  const missing = structuredClone(invoice)
  delete missing.items[0].tax
  assert.ok(!('tax' in project('invoices', missing)[0]))
})

test('independent detail reads use explicit object IDs and separate pages', () => {
  assert.deepEqual(page.actions.map(a => a.id).sort(), connector.operations.map(op => op.id).sort())
  const draft = {invoice:'in_A', payment:'pi_A', page:'7', chargePage:'4', allocationPage:'2',
    currency:'USD', from:'2025-01-01', to:'2025-01-30', invoiceState:'automatic'}
  for (const [id, object, paging] of [['allocations','invoice','allocationPage'], ['charges','payment','chargePage']]) {
    assert.equal(page.state[object], '')
    assert.equal(field(object).required, true)
    assert.equal(field(object).action, id)
    assert.equal(field(paging).type, 'input')
    assert.equal(params(id).page, '1')
    assert.deepEqual(params(id, draft), {resource:'acct_Test42', id:draft[object], page:draft[paging]})
    assert.equal(params(id, {...draft, [object]:'', [paging]:'1'}).id, '')
  }
})

test('two paid allocations reconcile a JPY invoice without treating unknowns as zero', () => {
  const [invoice] = project('invoices')
  const detail = project('allocations')
  assert.ok(detail.every(x => x.invoice === invoice.id && x.currency === 'JPY'))
  const applied = detail.filter(x => x.state === 'paid').map(x => x.paid)
  assert.deepEqual(applied, [600,400])
  assert.equal(applied.reduce((a,b) => a+b), invoice.paid)
  assert.equal(invoice.remaining, 2000)
  assert.ok(detail.filter(x => x.state !== 'paid').every(x => !('paid' in x)))
  for (const status of ['partial','forbidden']) {
    const response = output('allocations',status)
    assert.ok(!('allocated' in response || 'matched' in response))
  }
})

test('failed retries and refunds stay distinct from gross receipts and settlement', () => {
  const [payment] = project('payments')
  const [success, failure] = project('charges')
  assert.equal(failure.payment, payment.id)
  assert.equal(failure.state, 'failed')
  assert.equal(failure.captured, 0)
  assert.equal(success.state, 'succeeded')
  assert.equal(success.captured, payment.received)
  assert.equal(success.refunded, 250)
  for (const {id} of page.actions) assert.ok(!result(id).fields.some(k => /net|revenue|payout|settlement/i.test(k)))
})

test('originals are projected only for reviewed rows with their sandbox parent', () => {
  const target = {payments:['payments','id'], charges:['payments','payment'], invoices:['invoices','id'],
    allocations:['invoices','invoice'], subscriptions:['subscriptions','id']}
  for (const [id,[route,key]] of Object.entries(target)) {
    for (const row of project(id)) {
      assert.equal(row.link, 'https://dashboard.stripe.com/acct_Test42/test/' + route + '/' + row[key])
    }
  }
  assert.deepEqual(result('overdue').fields, ['currency','count','remaining','partialCount'])
})

test('the sandbox selector uses the same resource bounds as each approved read', () => {
  const {title, description, ...shape} = page.configuration.properties.resource
  for (const op of connector.operations) assert.deepEqual(shape, op.input.properties.resource)
})

test('English and Simplified Chinese cover all controls, recovery text and original columns', async () => {
  const {readFileSync} = await import('node:fs')
  const read = path => JSON.parse(readFileSync(new URL('../component/' + path, import.meta.url)))
  const manifest = read('component.json')
  const entry = manifest.views.find(x => x.id === 'stripe')
  assert.deepEqual(entry.requires, ['connector:stripe'])
  assert.deepEqual(read(entry.entry), page)
  const english = read('locales/en.json')
  const chinese = read('locales/zh-Hans.json')
  assert.equal(english['view.stripe.name'], entry.name)
  for (const [, key] of JSON.stringify(page).matchAll(/@l10n:([a-zA-Z0-9_.-]+)/g)) {
    assert.match(english[key], /[A-Za-z]/, key)
    assert.match(chinese[key], /\p{Script=Han}/u, key)
  }
  for (const node of controls) {
    for (const key of ['title','text','accessibility']) {
      if (node[key]) assert.match(node[key], /^@l10n:/)
    }
    for (const label of node.optionLabels ?? []) assert.match(label, /^@l10n:/)
    for (const col of Object.values(node.columns ?? {})) assert.match(col.label, /^@l10n:/)
  }
  for (const dictionary of [english, chinese]) {
    assert.match(dictionary['page.dates'], /UTC/)
    assert.match(dictionary['page.units'], /USD 100.*JPY 100/)
    assert.match(dictionary['page.allocationHint'], /unknown|无法判断/)
    assert.match(dictionary['page.support'], /offline|离线/)
    assert.match(dictionary['page.support'], /rate limit|限流/)
    assert.notEqual(dictionary['page.empty'], dictionary['page.error'])
  }
})
