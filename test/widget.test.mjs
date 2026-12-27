import { test } from 'node:test'
import assert from 'node:assert/strict'
import widget from '../component/widgets/overdue.json' with { type: 'json' }
import stripe from '../component/connectors/stripe.json' with { type: 'json' }
import english from '../component/locales/en.json' with { type: 'json' }
import chinese from '../component/locales/zh-Hans.json' with { type: 'json' }
import cases from './fixtures/contracts.json' with { type: 'json' }

const [source] = widget.dataSources
const summary = stripe.operations.find(op => op.id === source.operation)
const allowed = cases.filter(c => c.caller === 'widget' && c.expect === 'accept')

test('Stripe card has one bound, read-only summary and no actions, chat or timer', () => {
  assert.equal(widget.presentationVersion, 4)
  assert.equal(widget.target, 'stripe')
  assert.deepEqual(Object.keys(widget).sort(), [
    'accessibility', 'configuration', 'dataSources', 'emptyState', 'errorState',
    'layout', 'presentationVersion', 'size', 'target', 'title', 'widgetPresentation'
  ])
  assert.deepEqual(widget.dataSources, [{
    id: 'overdue', operation: 'overdue', name: '@l10n:tile.check',
    input: { resource: '$state.resource' }
  }])
  assert.deepEqual(stripe.operations.filter(op => op.availability.includes('widget')), [summary])
  assert.equal(summary.connection, 'stripe')
  assert.deepEqual(summary.resources, ['account'])
  assert.deepEqual(summary.effects, ['read', 'outbound'])
  assert.deepEqual(summary.execution, {
    adapter: 'host', version: 1, capability: 'service', action: 'read', profile: { id: 'stripe' }
  })
})

test('Static previews keep the sandbox count first and separate minor-unit balances by currency', () => {
  assert.equal(widget.size, 'medium')
  const { version, variants, sample } = widget.widgetPresentation
  assert.equal(version, 1)
  assert.deepEqual(variants, { small: { maxRows: 1 }, medium: { maxRows: 3 }, large: { maxRows: 6 } })
  const { from, to, items } = allowed.find(row => row.output.status === 'ok').output
  const total = items.reduce((sum, item) => sum + item.count, 0)
  for (const copy of [english, chinese]) {
    const zh = copy === chinese
    const expected = [[zh ? '沙箱近 30 天（UTC）' : 'Sandbox 30d UTC',
      zh ? '逾期 ' + total + ' 笔' : total + ' overdue', from + ' – ' + to + ' UTC']]
    for (const { currency, remaining, count } of items) {
      expected.push([currency + (zh ? ' 最小货币单位' : ' minor units'), String(remaining),
        zh ? '逾期 ' + count + ' 笔' : 'Overdue ' + count])
    }
    const localized = sample.rows.map(row => [row.title, row.value, row.detail].map(ref => {
      assert.match(ref, /^@l10n:widget[.]overdue[.]sample[.]/)
      return copy[ref.slice('@l10n:'.length)]
    }))
    assert.deepEqual(localized, expected)
  }
})

test('Only the selected sandbox resource reaches the request, with no saved filter or account default', () => {
  assert.deepEqual(widget.configuration, {
    type: 'object', additionalProperties: false, required: ['resource'],
    properties: { resource: {
      ...summary.input.properties.resource, title: '@l10n:tile.account', description: '@l10n:tile.accountHint'
    } }
  })
  const account = widget.configuration.properties.resource
  assert.equal(account.format, 'resource')
  assert.equal(Object.hasOwn(account, 'default'), false)
  for (const row of allowed) {
    assert.equal(row.operation, summary.id)
    assert.deepEqual(Object.keys(row.input), ['resource'])
    assert.match(row.input.resource, /^acct_[a-zA-Z0-9]{1,128}$/)
  }
})

test('Only the dedicated native renderer may show financial results', () => {
  // A generic layout cannot enforce foreground-only, manual reads and
  // exact account checks. Keep it free of bindings and service fields.
  assert.deepEqual(widget.layout, [
    { type: 'text', text: '@l10n:tile.coverage' },
    { type: 'text', text: '@l10n:tile.upgrade' }
  ])
  assert.equal(widget.title, '@l10n:widget.overdue.name')
  assert.equal(widget.accessibility, '@l10n:tile.access')
  assert.equal(widget.emptyState, '@l10n:tile.empty')
  assert.equal(widget.errorState, '@l10n:tile.error')
})

test('The widget contract separates a partial scan from a complete empty period', () => {
  const statuses = new Set(allowed.map(row => row.output.status))
  assert.deepEqual(statuses, new Set(['ok', 'empty', 'partial', 'rateLimited', 'forbidden', 'offline', 'unavailable']))
  for (const { output } of allowed) {
    assert.equal(output.environment, 'sandbox')
    assert.equal(output.unit, 'minor')
    assert.equal(output.source, 'stripe')
    assert.equal(output.fetched.slice(0, 10), output.to)
    assert.equal(Date.parse(output.to) - Date.parse(output.from), 29 * 86_400_000)
    if (output.status === 'rateLimited') assert.ok(output.retryAfter >= 5)
    if (!['ok', 'partial'].includes(output.status)) assert.deepEqual(output.items, [])
  }
  assert.ok(allowed.some(({ output }) => output.status === 'partial' && !output.items.length))
  const ok = allowed.find(({ output }) => output.status === 'ok').output
  assert.deepEqual(ok.items.map(item => [item.currency, item.count, item.remaining]),
    [['JPY', 1, 2000], ['USD', 2, 7500]])
})

test('Account, invoice and provider references cannot enter the aggregate', () => {
  const shape = summary.output
  assert.equal(shape.additionalProperties, false)
  assert.deepEqual(Object.keys(shape.properties).sort(), [
    'environment', 'fetched', 'from', 'items', 'retryAfter', 'source', 'status', 'to', 'unit'
  ])
  const item = shape.properties.items.items
  assert.equal(item.additionalProperties, false)
  assert.deepEqual(Object.keys(item.properties).sort(), ['count', 'currency', 'partialCount', 'remaining'])
  const denied = cases.filter(row => row.caller === 'widget' && row.operation === summary.id && row.expect === 'deny')
  for (const name of ['id', 'invoice', 'payment', 'resource', 'link']) {
    assert.ok(denied.some(({ output }) => output?.items?.some(entry => Object.hasOwn(entry, name))), name)
  }
})
