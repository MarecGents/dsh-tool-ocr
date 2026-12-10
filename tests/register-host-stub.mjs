/** Registers the Host-package resolve hook before the suite loads a module. */
import { register } from 'node:module'

register('./host-stub.mjs', import.meta.url)
