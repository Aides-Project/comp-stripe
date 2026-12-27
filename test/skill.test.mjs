import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import {test} from 'node:test'
import {isDeepStrictEqual} from 'node:util'
import manifest from '../component/component.json' with {type: 'json'}
import connector from '../component/connectors/stripe.json' with {type: 'json'}
import cases from './fixtures/contracts.json' with {type: 'json'}

const path = file => new URL('../component/' + file, import.meta.url)
const read = file => readFileSync(path(file), 'utf8')
const entry = 'skills/stripe/SKILL.md'
const guide = read(entry)
const [en, zh] = guide.split('\n## 简体中文\n')

test('the bilingual guide can be used without binding any connector', () => {
  assert.equal(manifest.skills.length, 1)
  const [skill] = manifest.skills
  assert.equal(skill.id, 'stripe')
  assert.equal(skill.entry, entry)
  assert.deepEqual(skill.requires ?? [], [])
  assert.deepEqual(skill.optionalRequires ?? [], [])
  assert.deepEqual(readdirSync(path('skills/stripe')), ['SKILL.md'])
  assert.match(guide, /^---\nname: stripe\ndescription: [^\n]+\n---\n\n## English\n/)
  assert.deepEqual(skill.examples, [en, zh].map(section => section.match(/^> (.+)$/m)[1]))
  assert.doesNotMatch(guide, /https?:\/\/|connector:|\$(?:state|data)\.|\]\(|\b(?:acct|pi|in|rk|sk)_[a-z0-9]/i)
})

for (const [lang, section, rules] of [
  ['en', en, ['Never call tools or connectors', 'Never request keys', 'local or cloud models',
    'Decline live access, charges, refunds', 'automatic collection', 'integer minor units',
    'only paid allocations', 'Never assume zero', 'On denial or revocation, stop']],
  ['zh-Hans', zh, ['禁止调用工具或连接器', '禁止索取密钥', '本地或云端模型',
    '拒绝访问生产账户、扣款、退款', '自动扣款', '最小货币单位', '已付的分摊',
    '不能当作零', '拒绝或撤权后停止']]
]) {
  test(lang + ' guides the user through the actual controls in order, including the partial filter', () => {
    const labels = JSON.parse(read('locales/' + lang + '.json'))
    const name = labels['skill.stripe.name']
    if (lang === 'en') assert.equal(name, manifest.skills[0].name)
    else assert.match(name, /\p{Script=Han}/u)
    const page = JSON.parse(read(manifest.views.find(v => v.id === 'stripe').entry))
    const controls = page.layout.flatMap(group => group.children ?? [])
    const field = id => {
      const control = controls.find(c => c.id === id)
      assert.ok(control?.title, 'Missing Stripe field ' + id)
      return control
    }
    const button = id => {
      const control = controls.find(c => c.type === 'button' && c.action === id)
      assert.ok(control?.title, 'Missing Stripe action ' + id)
      return control.title
    }
    const filter = field('invoiceState')
    const index = filter.options.indexOf('partialOverdue')
    assert.notEqual(index, -1)
    const order = [field('from').title, field('to').title, field('currency').title,
      filter.title, filter.optionLabels[index], field('page').title, button('invoices'),
      field('invoice').title, field('allocationPage').title, button('allocations')]
    assert.deepEqual([...section.matchAll(/\*\*(.+?)\*\*/g)].map(match => match[1]),
      ['Stripe', ...order.map(key => labels[key.replace(/^@l10n:/, '')])])
    for (const rule of ['UTC', '30', '366', 'Stripe Invoice Payments', ...rules]) {
      assert.ok(section.includes(rule), rule)
    }
  })
}

for (const operation of ['invoices', 'allocations']) {
  test(operation + ' is native-only even when other callers present the same valid data', () => {
    const op = connector.operations.find(o => o.id === operation)
    assert.deepEqual(op.availability, ['view'])
    assert.equal(op.execution.action, 'read')
    if (operation === 'invoices') assert.ok(op.input.properties.state.enum.includes('partialOverdue'))
    const rows = cases.filter(r => r.connector === 'stripe' && r.operation === operation)
    const accepted = rows.find(r => r.caller === 'view' && r.expect === 'accept' && r.output?.status === 'ok')
    assert.equal(accepted.output.environment, 'sandbox')
    for (const caller of ['agent', 'automation', 'widget', 'script']) {
      assert.ok(rows.some(r => r.caller === caller && r.expect === 'deny' &&
        isDeepStrictEqual(r.input, accepted.input) && isDeepStrictEqual(r.output, accepted.output)), caller)
    }
    assert.ok(!rows.some(r => r.caller !== 'view' && r.expect === 'accept'))
  })
}
