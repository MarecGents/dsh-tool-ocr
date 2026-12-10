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

/** The dictionaries the mounted page registers with the locale service. */
let dictionaries

/** Load the browser half with the module loader and services it expects. */
async function mount() {
  let factory
  globalThis.window = { __ModuleLoader__: { load: spec => { factory = spec.factory } } }
  await import(`../client/index.js?mount=${Math.random()}`)
  assert.ok(factory, 'the artifact registers a factory')

  let component
  const ctx = {
    locale: { bind: () => key => key, register: (ns, dictionary) => { dictionaries = dictionary; return () => {} } },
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
  assert.deepEqual(types, ['div', 'div'])
  // [credential section, output section]
  const credential = page.children[0]
  assert.deepEqual(credential.children.map(child => child.type), ['div', 'div', 'div'])
  const credentialMenu = credential.children[1].children[0]
  assert.equal(credentialMenu.type.name, 'SelectMenu', 'the credential source is a dropdown')
  const menu = credentialMenu.type(credentialMenu.props)
  assert.equal(menu.type, 'Menu')
  assert.deepEqual(menu.props.items.map(item => item.id), ['auto', 'account', 'api-key'])
  // A label key that the option objects and the readers disagree about renders
  // an empty menu and an empty trigger, so both are asserted here.
  assert.deepEqual(menu.props.items.map(item => item.label), ['billingAuto', 'billingAccount', 'billingApiKey'])
  assert.equal(menu.props.anchor.children[0].children[0], 'billingAuto', 'the trigger shows a label')
  assert.equal(menu.props.anchor.props.style.height, '34px', 'the trigger matches the built-in selector')
  const credentialPanel = credential.children[2]
  assert.equal(credentialPanel.props.style.borderRadius, 'var(--dsw-radius-md)')
  assert.deepEqual(credentialPanel.children.map(child => child.type), ['SettingsValueField', 'SettingsValueField'])
  const outputPanel = page.children[1].children[1]
  assert.deepEqual(outputPanel.children.map(child => child.type), ['div', 'SettingsValueField', 'SettingsValueField'])
  const purposeElement = outputPanel.children[0].children[1]
  const purposeMenu = purposeElement.type(purposeElement.props)
  assert.equal(purposeMenu.props.anchor.children[0].children[0], 'purposeText', 'the purpose trigger shows a label')
  assert.deepEqual(purposeMenu.props.items.map(item => item.id), ['text_recognition', 'rich_layout_recognition'])
})

test('every DSH language carries the same page copy', async () => {
  await mount()
  // The page follows the Host's language setting, so a language the locale
  // service lacks would silently fall back to English.
  const locales = Object.keys(dictionaries).sort()
  assert.deepEqual(locales, ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh'])
  const reference = Object.keys(dictionaries.en).sort()
  for (const locale of locales) {
    assert.deepEqual(Object.keys(dictionaries[locale]).sort(), reference, `${locale} has the full key set`)
    for (const [key, value] of Object.entries(dictionaries[locale])) {
      assert.equal(typeof value, 'string', `${locale}.${key} is text`)
      assert.ok(value.length > 0, `${locale}.${key} is not empty`)
    }
  }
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
