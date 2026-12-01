/**
 * Converts legacy v1 grid rows into the v2 row models consumed by Vue grids.
 * The importer calls this after parsing the uploaded JSON and continues its
 * normal replace/append/prepend processing with the returned rows.
 *
 * @typedef {'port-forward'|'nat'|'bypass'|'filter'|'qos'|'upnp'|'shield'|'static-route'} LegacyGridType
 */

const V2_RULE_CLASS = 'com.untangle.uvm.generic.RuleGeneric'
const V2_ACTION_CLASS = 'com.untangle.uvm.generic.RuleActionGeneric'
const V2_CONDITION_CLASS = 'com.untangle.uvm.generic.RuleConditionGeneric'
const V2_STATIC_ROUTE_CLASS = 'com.untangle.uvm.network.generic.StaticRouteGeneric'
const JAVA_COLLECTION_CLASSES = new Set(['java.util.LinkedList', 'java.util.ArrayList'])

/**
 * Replaces Jabsorb Java collection objects with their list arrays throughout
 * the imported JSON tree. Uses an explicit work stack and tracks visited
 * objects, so deeply nested or cyclic values cannot cause unbounded recursion.
 * Values without collection wrappers are returned unchanged.
 *
 * @param {*} root Value from the uploaded JSON.
 * @returns {*} The value with LinkedList/ArrayList wrappers normalized.
 */
function normalizeJavaCollections(root) {
  if (root === null || typeof root !== 'object') return root

  const normalizedValues = new WeakMap()
  const scheduled = new WeakSet([root])
  const stack = [{ value: root, visited: false }]

  while (stack.length) {
    const { value, visited } = stack.pop()
    if (!visited) {
      stack.push({ value, visited: true })

      let children
      if (JAVA_COLLECTION_CLASSES.has(value.javaClass) && Array.isArray(value.list)) {
        children = [value.list]
      } else if (Array.isArray(value)) {
        children = value
      } else {
        children = Object.keys(value).map(key => value[key])
      }

      children.forEach(child => {
        if (child !== null && typeof child === 'object' && !scheduled.has(child)) {
          scheduled.add(child)
          stack.push({ value: child, visited: false })
        }
      })
      continue
    }

    if (JAVA_COLLECTION_CLASSES.has(value.javaClass) && Array.isArray(value.list)) {
      normalizedValues.set(value, normalizedValues.get(value.list) || value.list)
      continue
    }

    if (Array.isArray(value)) {
      const normalizedItems = value.map(item => {
        if (item === null || typeof item !== 'object') return item
        return normalizedValues.get(item) || item
      })
      normalizedValues.set(
        value,
        normalizedItems.some((item, index) => item !== value[index]) ? normalizedItems : value,
      )
      continue
    }

    let normalizedObject
    Object.keys(value).forEach(key => {
      const child = value[key]
      const normalizedValue = child !== null && typeof child === 'object' ? normalizedValues.get(child) || child : child
      if (normalizedValue !== child) {
        if (!normalizedObject) normalizedObject = { ...value }
        Object.defineProperty(normalizedObject, key, {
          value: normalizedValue,
          enumerable: true,
          configurable: true,
          writable: true,
        })
      }
    })
    normalizedValues.set(value, normalizedObject || value)
  }

  return normalizedValues.get(root) || root
}

// Legacy Java POJO names identify which v1-to-v2 field mapping applies.
const LEGACY_CLASS_TYPES = {
  'com.untangle.uvm.network.PortForwardRule': 'port-forward',
  'com.untangle.uvm.network.NatRule': 'nat',
  'com.untangle.uvm.network.BypassRule': 'bypass',
  'com.untangle.uvm.network.FilterRule': 'filter',
  'com.untangle.uvm.network.QosRule': 'qos',
  'com.untangle.uvm.network.UpnpRule': 'upnp',
  'com.untangle.app.shield.ShieldRule': 'shield',
  'com.untangle.uvm.network.StaticRoute': 'static-route',
}

// Grid IDs provide a fallback when an older export omits javaClass metadata.
const GRID_TYPES = {
  'port-forward': 'port-forward',
  'port-forward-rules': 'port-forward',
  nat: 'nat',
  'nat-rules': 'nat',
  bypass: 'bypass',
  'bypass-rules': 'bypass',
  filter: 'filter',
  'filter-rules': 'filter',
  access: 'filter',
  'access-rules': 'filter',
  qos: 'qos',
  'qos-rules': 'qos',
  shield: 'shield',
  'shield-rules': 'shield',
  'static-routes': 'static-route',
}

/**
 * Converts non-null values to strings while preserving null values.
 * Generic rule IDs and condition values are strings in the v2 API.
 *
 * @param {*} value Value from a v1 row.
 * @returns {string|null} String value, or null when the input is nullish.
 */
function stringOrNull(value) {
  return value == null ? null : String(value)
}

/**
 * Gets condition rows after normalizeJavaCollections has converted any Java
 * collection wrapper to its array.
 *
 * @param {Object} rule Legacy rule row.
 * @returns {Array<Object>} Condition rows, or an empty array when absent.
 * @throws {TypeError} If conditions are not an array after normalization.
 */
function getConditionRows(rule) {
  const conditions = rule.conditions ?? rule.matchers ?? []
  if (!Array.isArray(conditions)) throw new TypeError('Legacy rule conditions must be an array.')
  return conditions
}

/**
 * Converts one v1 condition to the RuleConditionGeneric field names.
 *
 * @param {Object} condition Legacy rule condition.
 * @returns {Object} A v2 condition with op, type, and value fields.
 */
function toGenericCondition(condition) {
  return {
    op: condition.invert === true ? '!=' : '==',
    javaClass: V2_CONDITION_CLASS,
    type: condition.conditionType ?? condition.type ?? null,
    value: stringOrNull(condition.value),
  }
}

/**
 * Builds the complete serializable RuleActionGeneric shape. Fields unused by
 * an action type retain the defaults exposed by the backend POJO.
 *
 * @param {string} type RuleActionGeneric action enum value.
 * @param {Object} [fields={}] Action-specific values to apply to the defaults.
 * @returns {Object} A v2 generic action row.
 */
function genericAction(type, fields = {}) {
  return {
    dnat_address: null,
    javaClass: V2_ACTION_CLASS,
    dnat_port: null,
    priority: 0,
    snat_address: null,
    type,
    ...fields,
  }
}

/**
 * Maps the action fields of a supported v1 rule class to its v2 action enum
 * and payload (for example, blocked to ACCEPT/REJECT or auto to SNAT type).
 *
 * @param {LegacyGridType} type Legacy grid/rule type.
 * @param {Object} rule Legacy rule row.
 * @returns {Object} A RuleActionGeneric-compatible action.
 * @throws {Error} If the requested rule type has no action mapping.
 */
function convertAction(type, rule) {
  switch (type) {
    case 'port-forward':
      return genericAction('DNAT', {
        dnat_address: rule.newDestination || null,
        dnat_port: stringOrNull(rule.newPort),
      })
    case 'nat':
      return genericAction(rule.auto === true ? 'MASQUERADE' : 'SNAT', {
        snat_address: rule.newSource || null,
      })
    case 'bypass':
      return genericAction(rule.bypass === true ? 'BYPASS' : 'PROCESS')
    case 'filter':
      return genericAction(rule.blocked === true ? 'REJECT' : 'ACCEPT')
    case 'qos':
      return genericAction('SET_PRIORITY', {
        priority: rule.priority == null ? 0 : Number(rule.priority),
      })
    case 'upnp':
      return genericAction(rule.allow === true ? 'ACCEPT' : 'REJECT')
    case 'shield':
      return genericAction(rule.action === 'PASS' ? 'PASS' : 'SCAN')
    default:
      throw new Error(`Unsupported legacy rule type: ${type}`)
  }
}

/**
 * Converts the common legacy rule properties, action, and conditions into a
 * RuleGeneric row. Filter and Access rules also carry readOnlyRule/ipv6Enabled.
 *
 * @param {Object} rule Legacy rule row.
 * @param {LegacyGridType} type Legacy grid/rule type.
 * @returns {Object} A RuleGeneric-compatible row.
 */
function convertRule(rule, type) {
  return {
    readOnlyRule: type === 'filter' ? rule.readOnly ?? null : null,
    javaClass: V2_RULE_CLASS,
    action: convertAction(type, rule),
    description: rule.description ?? null,
    ipv6Enabled: type === 'filter' ? (rule.ipv6Enabled == null ? true : rule.ipv6Enabled === true) : false,
    conditions: getConditionRows(rule).map(toGenericCondition),
    ruleId: stringOrNull(rule.ruleId),
    enabled: rule.enabled === true,
  }
}

/**
 * Converts a StaticRoute row to StaticRouteGeneric. The v2 network field is
 * CIDR text; the backend defaults a missing legacy prefix to 24 and omits a
 * full-host prefix from the resulting string.
 *
 * @param {Object} route Legacy static route row.
 * @returns {Object} A StaticRouteGeneric-compatible row.
 * @throws {Error} If the legacy row has no network or an invalid prefix.
 */
function convertStaticRoute(route) {
  if (route.network == null) {
    throw new Error(`Legacy static route ${route.ruleId ?? '(no ruleId)'} has no network address.`)
  }

  const network = String(route.network)
  const prefix = route.prefix == null ? 24 : Number(route.prefix)
  const isIpv6 = network.includes(':')
  const maxPrefix = isIpv6 ? 128 : 32
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > maxPrefix) {
    throw new Error(`Invalid static route prefix: ${route.prefix}`)
  }

  return {
    javaClass: V2_STATIC_ROUTE_CLASS,
    description: route.description ?? null,
    nextHop: route.nextHop ?? null,
    network: prefix === maxPrefix ? network : `${network}/${prefix}`,
    ruleId: route.ruleId == null ? null : Number(route.ruleId),
  }
}

/**
 * Determines whether all rows already have a recognized v2 row shape.
 * Explicit legacy javaClass metadata takes precedence over field-shape checks,
 * because a v1 static route can omit its null prefix property.
 *
 * @param {Array<Object>} rows Grid rows.
 * @returns {boolean} True when conversion should be skipped.
 */
function hasV2Shape(rows) {
  if (rows.every(row => row?.javaClass === V2_RULE_CLASS)) return true
  if (rows.every(row => row?.javaClass === V2_STATIC_ROUTE_CLASS)) return true

  // Legacy rows have explicit javaClass names. Do not infer a v2 shape from
  // their properties (for example, a v1 route can have a null/omitted prefix).
  if (rows.some(row => row?.javaClass && LEGACY_CLASS_TYPES[row.javaClass])) return false
  if (rows.some(row => row?.javaClass)) return false

  return rows.every(row => {
    const action = row?.action
    if (
      action !== null &&
      typeof action === 'object' &&
      !Array.isArray(action) &&
      action.javaClass === V2_ACTION_CLASS &&
      typeof action.type === 'string' &&
      Array.isArray(row.conditions)
    ) {
      return true
    }
    return row?.nextHop !== undefined && row?.prefix === undefined && row?.network !== undefined
  })
}

/**
 * Converts old grid row objects to their v2 representation when necessary.
 * Already-v2 rows and v1 row types whose backend POJOs did not change are
 * returned without transformation. The caller must continue its normal import
 * processing with the returned array in every case.
 *
 * @param {Array<Object>} rows Parsed grid export JSON.
 * @param {string} gridId UGrid id, used to infer the type when class metadata is absent.
 * @returns {Array<Object>} Rows suitable for the current Vue grid/settings API.
 * @throws {Error} If rows mix rule types or have malformed legacy rule data.
 */
export function convertLegacyGridRows(rows, gridId) {
  if (!Array.isArray(rows)) throw new Error('Grid import must be a JSON array.')
  if (rows.includes(null)) throw new Error('Grid import rows cannot contain null.')

  // Current v2 files contain native arrays and should pass through exactly as
  // uploaded. Jabsorb collection wrappers are normalized only for non-v2 rows.
  if (!rows.length || hasV2Shape(rows)) return rows

  // Normalize nested Java collection wrappers even for unchanged legacy rows,
  // such as DhcpRelay.options, before type detection and pass-through.
  const normalizedRows = normalizeJavaCollections(rows)
  if (!normalizedRows.length || hasV2Shape(normalizedRows)) return normalizedRows

  const classTypes = normalizedRows.map(row => row?.javaClass && LEGACY_CLASS_TYPES[row.javaClass]).filter(Boolean)
  const types = [...new Set(classTypes)]

  if (types.length > 1) {
    throw new Error('Import file contains rows from multiple legacy grid types.')
  }

  const type = types[0] || GRID_TYPES[gridId]
  if (!type) return normalizedRows

  // Unknown classes include unchanged v1 row POJOs. Keep those compatible
  // grids on their existing import path, but reject mixed old/new rule files.
  const hasUnknownClass = normalizedRows.some(row => row?.javaClass && !LEGACY_CLASS_TYPES[row.javaClass])
  if (!types.length && hasUnknownClass) return normalizedRows
  if (types.length && hasUnknownClass) {
    throw new Error('Import file mixes legacy and v2 or unsupported grid rows.')
  }

  return normalizedRows.map(row => {
    const rowType = row?.javaClass ? LEGACY_CLASS_TYPES[row.javaClass] : type
    if (rowType && rowType !== type) {
      throw new Error(`Mixed grid row types: expected ${type}, received ${rowType}.`)
    }
    return type === 'static-route' ? convertStaticRoute(row) : convertRule(row, type)
  })
}
