import { readFileSync, readdirSync } from 'node:fs'

interface Package {
  name?: string
  version?: string
  license?: string
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

const SERVER_ONLY_DEPS = new Set(['firebase-admin'])

const scope = `THIRD-PARTY NOTICES

These notices cover the client production dependency graph, including fonts and
transitive packages. Some entries may be type-only or omitted from the final
bundle. Server-only runtime packages and development-only tools are excluded.
The licenses below apply to the respective components, not to the game, its
artwork, music or sound effects.`

function notice(dir: string, name: string, locked: Package): string {
  const installed: Package = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'))
  const { version, license } = locked
  if (!version || installed.name !== name || installed.version !== version) {
    throw new Error(`Installed package does not match package-lock.json: ${dir}`)
  }
  if (!license?.trim() || installed.license !== license) {
    throw new Error(`Missing or inconsistent license metadata: ${name}@${version}`)
  }

  const files = readdirSync(dir).filter(file => /^(licen[cs]e|copying|ofl|notice)(\.(md|txt))?$/i.test(file)).sort()
  if (!files.some(file => !/^notice/i.test(file))) {
    throw new Error(`Missing license file: ${name}@${version}`)
  }
  const texts = files.map(file => {
    const text = readFileSync(`${dir}/${file}`, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    if (!text.trim() || text.includes('\uFFFD')) throw new Error(`Empty or invalid text: ${dir}/${file}`)
    return text.trimEnd()
  })
  return [`----- ${name}@${version} (${license}) -----`, ...texts].join('\n\n')
}

/** Called from the project root before the offline file list is generated. */
export function thirdPartyNotices(): string {
  const lock: { lockfileVersion: number; packages: Record<string, Package> } =
    JSON.parse(readFileSync('package-lock.json', 'utf8'))
  const root = lock.packages['']
  if (lock.lockfileVersion !== 3 || !root?.dependencies || !Object.keys(root.dependencies).length) {
    throw new Error('Expected package-lock.json v3 with production dependencies')
  }

  // Follow edges, not a devDependency blacklist: Pixi also requires @xmldom/xmldom.
  const notices = new Map<string, string>()
  function visit(prefix: string, pkg: Package): void {
    const deps = { ...pkg.dependencies, ...pkg.optionalDependencies, ...pkg.peerDependencies }
    for (const name of Object.keys(deps).sort()) {
      if (!prefix && SERVER_ONLY_DEPS.has(name)) continue
      if (!/^(?:@[\w.-]+\/)?[\w-][\w.-]*$/.test(name)) throw new Error(`Invalid package name: ${name}`)
      // Resolve nested installs first, then walk up to hoisted packages.
      let parent = prefix
      let dir = `${parent}node_modules/${name}`
      while (!lock.packages[dir] && parent) {
        parent = parent.slice(0, parent.lastIndexOf('node_modules/'))
        dir = `${parent}node_modules/${name}`
      }
      const entry = lock.packages[dir]
      if (!entry) throw new Error(`Missing dependency in package-lock.json: ${prefix || 'root'} -> ${name}`)
      if (notices.has(dir)) continue
      notices.set(dir, notice(dir, name, entry))
      visit(`${dir}/`, entry)
    }
  }
  visit('', root)
  return [scope, ...Array.from(notices.values()).sort()].join('\n\n') + '\n'
}
