/**
 * Renders the browser half against fake React and primitives, so a mistake like
 * reading an unprojected field fails here instead of blanking the real page.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'

const React = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState: initial => [initial, () => {}],
  useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
}

class SettingsFormModel {
  shell() {
    return { available: true, writable: true, dirty: false, invalid: false, saving: false, failed: false }
  }

  field(name) { return { text: name === 'billing' ? 'auto' : '', overridden: false, invalid: false } }

  actions() { return { edit() {}, resetField() {}, discard() {} } }

  save() { return Promise.resolve(true) }

  bind(project) { return { getSnapshot: project, subscribe: () => () => {} } }

  dispose() {}
}

const primitives = {
  SettingsForm: 'SettingsForm',
  SettingsValueField: 'SettingsValueField',
  Menu: 'Menu',
  IconChevronDownOutlineRegular: 'IconChevronDownOutlineRegular',
  SettingsFormModel,
  settingsTextField: name => ({ field: name }),
  settingsNumberField: name => ({ field: name }),
}

/** Load the browser half with the module loader and services it expects. */
async function mount() {
  let factory
  globalThis.window = { __ModuleLoader__: { load: spec => { factory = spec.factory } } }
  await import(`../client/index.js?mount=${Math.random()}`)
  assert.ok(factory, 'the artifact registers a factory')

  let component
  const ctx = {
    locale: { bind: () => key => key, register: () => () => {} },
    configForms: { get: () => ({}), whileServed: (names, register) => register() },
    effect: fn => fn(),
    slots: {
      inject: (name, register) => register(),
      register: (registration, node) => { component = node; return () => {} },
    },
  }
  factory(name => {
    if (name === 'react') return React
    if (name === '@deepseek-ai/dsh-client-ui-primitives') return primitives
    throw new Error(`unexpected import: ${name}`)
  }).apply(ctx)
  assert.ok(component, 'the bundle config entry registers a component')
  return component
}

test('the configuration section renders without throwing', async () => {
  const component = await mount()
  const page = component({ view: 'page', form: undefined })
  assert.ok(page, 'the page renders an element')
  assert.equal(page.type, 'SettingsForm')
  const types = page.children.map(child => child.type)
  assert.deepEqual(types, [
    'h3', 'div', 'SettingsValueField', 'SettingsValueField',
    'h3', 'SettingsValueField', 'SettingsValueField', 'SettingsValueField',
  ])
  const billing = page.children[1]
  const menuElement = billing.children[1]
  assert.equal(menuElement.type.name, 'BillingMenu', 'the credential source is a dropdown')
  const menu = menuElement.type(menuElement.props)
  assert.equal(menu.type, 'Menu')
  assert.deepEqual(menu.props.items.map(item => item.id), ['auto', 'account', 'api-key'])
})

test('the section stays blank only while the namespace is not served', async () => {
  const component = await mount()
  // The unavailable line is the frame's own job; an unserved namespace renders nothing.
  const shell = SettingsFormModel.prototype.shell
  SettingsFormModel.prototype.shell = function shellUnavailable() {
    return { ...shell.call(this), available: false }
  }
  try {
    assert.equal(component({ view: 'page' }), null)
  } finally {
    SettingsFormModel.prototype.shell = shell
  }
})
