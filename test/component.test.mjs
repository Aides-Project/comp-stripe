import {test} from 'node:test'
import assert from 'node:assert/strict'
import manifest from '../component/component.json' with {type: 'json'}
import connector from '../component/connectors/stripe.json' with {type: 'json'}
import cases from './fixtures/contracts.json' with {type: 'json'}

const keys = obj => Object.keys(obj).sort()
const list = ['resource', 'from', 'to', 'currency', 'state', 'page']
const detail = ['resource', 'id', 'page']
const allowed = {payments: list, charges: detail, invoices: list, allocations: detail,
  subscriptions: list, overdue: ['resource', 'from', 'to', 'currency']}
const fixture = (operation, status = 'ok', caller = 'view') =>
  cases.find(r => r.operation === operation && r.expect === 'accept' &&
    r.caller === caller && r.output?.status === status).output

test('one official host route, selected account and no storage', () => {
  assert.equal(manifest.id, 'stripe')
  assert.equal(manifest.minAidesVersion, '0.8.6')
  assert.deepEqual(manifest.connectors.map(c => [c.id, c.entry]), [['stripe', 'connectors/stripe.json']])
  assert.deepEqual(keys(connector), ['connections', 'operations', 'resources'])
  assert.deepEqual(connector.connections, [{id: 'stripe', origin: 'https://api.stripe.com'}])
  assert.deepEqual(connector.resources, [{id: 'account', type: 'resource'}])
  assert.deepEqual(connector.operations.map(op => op.id).sort(), keys(allowed))
})

for (const op of connector.operations) {
  const rows = cases.filter(row => row.operation === op.id)
  test(op.id + ' is display-only with bounded inputs and callers', () => {
    assert.equal(op.connection, 'stripe')
    assert.deepEqual(op.resources, ['account'])
    assert.deepEqual(op.execution, {adapter: 'host', version: 1, capability: 'service',
      action: 'read', profile: {id: 'stripe'}})
    assert.deepEqual(op.effects, ['read', 'outbound'])
    assert.deepEqual(op.availability, op.id === 'overdue' ? ['view', 'widget'] : ['view'])
    assert.deepEqual(keys(op.input.properties), [...allowed[op.id]].sort())
    assert.equal(op.input.properties.resource.format, 'resource')
    assert.deepEqual(op.input.required, allowed[op.id] === detail ? ['resource', 'id'] : ['resource'])
    const denied = rows.filter(r => r.expect === 'deny')
    for (const caller of ['agent', 'script', 'automation', ...(op.id === 'overdue' ? [] : ['widget'])]) {
      assert.ok(denied.some(r => r.caller === caller))
    }
    for (const key of ['url', 'method', 'livemode']) assert.ok(denied.some(r => key in r.input))
  })

  test(op.id + ' rejects live or private results and preserves failure states', () => {
    const header = op.output.properties
    const item = header.items.items
    for (const shape of [op.input, op.output, item]) assert.equal(shape.additionalProperties, false)
    assert.deepEqual(header.source.enum, ['stripe'])
    assert.deepEqual(header.environment.enum, ['sandbox'])
    assert.deepEqual(header.unit.enum, ['minor'])
    for (const field of ['source', 'environment', 'unit', 'fetched', 'status', 'items']) {
      assert.ok(op.output.required.includes(field))
    }
    for (const field of ['customer', 'email', 'address', 'payment_method', 'metadata', 'description', 'secret']) {
      assert.ok(!(field in header || field in item.properties))
    }
    assert.ok(rows.some(r => r.expect === 'deny' && r.output?.environment === 'live'))
    for (const shape of [header, item.properties]) {
      for (const field of ['amount', 'paid', 'remaining', 'received', 'refunded', 'captured', 'allocated', 'invoicePaid', 'tax']) {
        if (!shape[field]) continue
        assert.equal(shape[field].type, 'integer')
        if (field === 'tax') {
          // Signed credits use v1's safe integer domain, without a nonnegative bound.
          assert.deepEqual(shape.tax, {type: 'integer'})
          const taxes = rows.filter(r => r.output?.items?.[0]?.tax < 0)
          assert.equal(taxes.length, 3)
          for (const r of taxes) {
            assert.equal(r.expect === 'accept', Number.isSafeInteger(r.output.items[0].tax))
          }
        } else {
          assert.equal(shape[field].minimum, 0)
          assert.equal(shape[field].maximum, Number.MAX_SAFE_INTEGER)
        }
      }
    }
    for (const caller of op.availability) {
      for (const status of ['ok', 'empty', 'offline', 'unavailable', 'rateLimited', 'forbidden', 'partial']) {
        const result = fixture(op.id, status, caller)
        if (status === 'rateLimited') assert.ok(result.retryAfter >= 5)
        if (status !== 'ok' && status !== 'partial') assert.deepEqual(result.items, [])
      }
    }
  })
}

test('JPY invoice credits two paid allocations only and keeps charges separate', () => {
  const {items: [invoice, automatic]} = fixture('invoices')
  const split = fixture('allocations')
  assert.equal(invoice.currency, 'JPY')
  assert.equal(invoice.tax, 100)
  assert.equal(invoice.partialOverdue, true)
  assert.equal(automatic.collection, 'charge_automatically')
  assert.equal(automatic.overdue, false)
  assert.ok(split.items.every(row => row.invoice === invoice.id && row.currency === invoice.currency))
  const paid = split.items.filter(row => row.state === 'paid')
  assert.equal(paid.length, 2)
  assert.equal(paid.reduce((total, row) => total + row.paid, 0), split.allocated)
  assert.equal(split.allocated, invoice.paid)
  assert.equal(split.matched, true)
  assert.equal(invoice.remaining, 2000)
  for (const status of ['partial', 'forbidden']) {
    const result = fixture('allocations', status)
    assert.ok(!('allocated' in result || 'matched' in result))
  }
  const {items: [payment]} = fixture('payments')
  const {items: [success, failure]} = fixture('charges')
  assert.equal(failure.payment, payment.id)
  assert.equal(failure.captured, 0)
  assert.equal(success.payment, payment.id)
  assert.equal(success.captured, payment.received)
  assert.equal(success.refunded, 250)
})

test('the widget receives only distinct currency aggregates without identifiers', () => {
  const fields = ['count', 'currency', 'partialCount', 'remaining']
  const op = connector.operations.find(o => o.id === 'overdue')
  assert.deepEqual(keys(op.output.properties.items.items.properties), fields)
  const {items} = fixture('overdue', 'ok', 'widget')
  assert.deepEqual(items.map(r => r.currency), ['JPY', 'USD'])
  for (const row of items) assert.deepEqual(keys(row), fields)
  assert.equal(items[0].remaining, fixture('invoices').items[0].remaining)
  assert.equal(items[0].partialCount, 1)
})

test('complete invoice scans distinguish an empty match from a discrepancy and missing data', () => {
  const complete = cases.filter(r => r.operation === 'allocations' && r.expect === 'accept' &&
    ['ok', 'empty'].includes(r.output?.status))
  assert.ok(complete.some(({output}) => output.matched === false))
  assert.ok(complete.some(({output}) => output.matched && !output.items.length))
  for (const {output} of complete) {
    const applied = output.items.filter(r => r.state === 'paid').reduce((sum, row) => sum + row.paid, 0)
    assert.equal(output.allocated, applied)
    assert.equal(output.matched, output.invoicePaid === applied)
  }
})

test('the guided filter can continue a full page without changing currency or UTC dates', () => {
  const {input, output} = cases.find(r => r.operation === 'invoices' && r.expect === 'accept' &&
    r.output?.next && r.input.state === 'partialOverdue')
  assert.equal(output.items.length, 10)
  assert.equal(new Set(output.items.map(row => row.id)).size, 10)
  assert.equal(output.next, String(Number(input.page) + 1))
  assert.equal(output.from, input.from)
  assert.equal(output.to, input.to)
  for (const row of output.items) {
    assert.equal(row.currency, input.currency)
    assert.ok(row.partialOverdue && row.paid > 0 && row.remaining > 0)
    assert.equal(row.collection, 'send_invoice')
    assert.ok(row.due < output.fetched)
    const day = row.created.slice(0, 10)
    assert.ok(day >= input.from && day <= input.to)
  }
})
