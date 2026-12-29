import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  UserRoleEnum, USER_ROLES, EDITABLE_USER_ROLES, USER_ROLE_META, getUserRoleLabel,
  PERMISSION_KEYS, PERMISSION_MODULES, PERMISSION_LABELS, USER_PERMISSION_LABELS,
  LEGACY_PERMISSION_MAP, DEFAULT_ROLE_PERMISSIONS, DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_COLLECTOR_PERMISSIONS, normalizePermissionOverrides,
  resolveRoleTemplatePermissions, resolveUserPermissions, hasPermission,
  hasAnyPermission, hasAllPermissions, countActivePermissions,
  diffPermissionsFromTemplate, applyPermissionDependencies, sanitizeRolePermissionTemplates,
  type PermissionKey, type UserRole, type GranularPermissions,
} from './permissions.ts';
import * as shared from './index.ts';
import * as smartLending from './smart-lending.ts';

const office: PermissionKey[] = [
  'scope.allPortfolios', 'dashboard.view', 'clients.view', 'clients.create', 'clients.edit',
  'loans.view', 'loans.create', 'loans.edit', 'payments.view', 'payments.create', 'payments.edit',
  'collections.view', 'collections.manage', 'requests.view', 'requests.create',
  'payroll.view', 'payroll.operate', 'cash.view', 'cash.createMovement', 'portfolios.view',
  'documents.view', 'documents.upload', 'reports.viewOperational', 'reports.export',
];
const collector: PermissionKey[] = [
  'dashboard.view', 'clients.view', 'clients.create', 'loans.view', 'payments.view',
  'payments.create', 'collections.view', 'collections.manage', 'requests.view', 'requests.create',
  'portfolios.view', 'documents.view', 'documents.upload', 'reports.viewOperational',
];

function assertExactPermissions(permissions: GranularPermissions, expected: readonly PermissionKey[]) {
  assert.deepEqual(Object.keys(permissions).sort(), [...PERMISSION_KEYS].sort());
  for (const key of PERMISSION_KEYS) assert.equal(permissions[key], expected.includes(key), key);
}

describe('RBAC roles and permission catalog', () => {
  it('exports all four roles, Spanish labels and the three editable roles', () => {
    assert.deepEqual(USER_ROLES, ['ADMIN', 'SECRETARIA', 'SECRETARIO', 'COLLECTOR']);
    assert.deepEqual(Object.values(UserRoleEnum), USER_ROLES);
    assert.deepEqual(EDITABLE_USER_ROLES, ['SECRETARIA', 'SECRETARIO', 'COLLECTOR']);
    const labels = ['Administrador', 'Secretaria', 'Secretario', 'Cobrador'];
    USER_ROLES.forEach((role, index) => {
      assert.equal(USER_ROLE_META[role].role, role);
      assert.equal(getUserRoleLabel(role), labels[index]);
      assert.ok(USER_ROLE_META[role].description);
      assert.ok(USER_ROLE_META[role].shortLabel);
    });
    assert.equal(getUserRoleLabel(' secretaria '), 'Secretaria');
    for (const role of [undefined, null, '', 'UNKNOWN', 'toString']) {
      assert.equal(getUserRoleLabel(role), 'Cobrador');
    }
  });

  it('contains exactly 51 unique keys, once each across 15 renderable modules', () => {
    assert.equal(PERMISSION_KEYS.length, 51);
    assert.equal(new Set(PERMISSION_KEYS).size, 51);
    assert.equal(PERMISSION_MODULES.length, 15);
    assert.equal(new Set(PERMISSION_MODULES.map(({ id }) => id)).size, 15);
    const definitions = PERMISSION_MODULES.flatMap(({ permissions }) => permissions);
    assert.deepEqual(definitions.map(({ key }) => key).sort(), [...PERMISSION_KEYS].sort());
    for (const module of PERMISSION_MODULES) {
      assert.ok(module.label && module.description);
      for (const definition of module.permissions) {
        assert.equal(PERMISSION_LABELS[definition.key], definition.label);
        assert.ok(definition.label && definition.description);
        assert.ok(['view', 'create', 'edit', 'delete', 'special'].includes(definition.actionKind));
        for (const required of definition.requires ?? []) {
          assert.ok(module.permissions.some(({ key, actionKind }) => key === required && actionKind === 'view'));
        }
      }
    }
    assert.equal(Object.keys(PERMISSION_LABELS).length, 51);
    assert.equal(Object.keys(USER_PERMISSION_LABELS).length, 7);
  });

  const expected: Record<UserRole, readonly PermissionKey[]> = {
    ADMIN: PERMISSION_KEYS, SECRETARIA: office, SECRETARIO: office, COLLECTOR: collector,
  };
  for (const role of USER_ROLES) {
    it(`has the exact approved defaults for ${role}`, () => {
      assertExactPermissions(DEFAULT_ROLE_PERMISSIONS[role], expected[role]);
      assertExactPermissions(resolveRoleTemplatePermissions(role), expected[role]);
      const resolved = resolveUserPermissions(role);
      assert.equal(Object.keys(resolved).length, 58);
      for (const key of PERMISSION_KEYS) assert.equal(resolved[key], expected[role].includes(key), key);
      for (const [legacy, canonical] of Object.entries(LEGACY_PERMISSION_MAP)) {
        assert.equal(resolved[legacy as keyof typeof LEGACY_PERMISSION_MAP], resolved[canonical]);
      }
      assert.deepEqual(countActivePermissions(resolved), { active: expected[role].length, total: 51 });
    });
  }

  it('preserves public import paths and full compatibility defaults', () => {
    assert.equal(shared.UserRoleEnum, UserRoleEnum);
    assert.equal(shared.resolveUserPermissions, resolveUserPermissions);
    assert.equal(smartLending.resolveUserPermissions, resolveUserPermissions);
    assert.equal(smartLending.DEFAULT_ADMIN_PERMISSIONS, DEFAULT_ADMIN_PERMISSIONS);
    assert.deepEqual(DEFAULT_ADMIN_PERMISSIONS, resolveUserPermissions('ADMIN'));
    assert.deepEqual(DEFAULT_COLLECTOR_PERMISSIONS, resolveUserPermissions('COLLECTOR'));
    assert.equal(Object.keys(DEFAULT_ADMIN_PERMISSIONS).length, 58);
    assert.equal(Object.keys(DEFAULT_COLLECTOR_PERMISSIONS).length, 58);
  });
});

describe('legacy migration and strict override normalization', () => {
  it('migrates all seven legacy keys and synchronizes canonical inputs back to aliases', () => {
    assert.deepEqual(LEGACY_PERMISSION_MAP, {
      canVoidPayments: 'payments.void', canEditLoanConditions: 'loans.editConditions',
      canWaiveLateFees: 'payments.waiveLateFees', canManageInvestors: 'investors.manage',
      canCloseCash: 'cash.closeSession', canExportReports: 'reports.export',
      canWriteOffLoans: 'loans.writeOff',
    });
    for (const [legacy, canonical] of Object.entries(LEGACY_PERMISSION_MAP)) {
      for (const value of [true, false]) {
        assert.deepEqual(normalizePermissionOverrides({ [legacy]: value }), { [canonical]: value });
        const migrated = resolveUserPermissions('COLLECTOR', { [legacy]: value });
        assert.equal(migrated[canonical], value);
        assert.equal(migrated[legacy as keyof typeof LEGACY_PERMISSION_MAP], value);
        const canonicalInput = resolveUserPermissions('SECRETARIA', { [canonical]: value });
        assert.equal(canonicalInput[canonical], value);
        assert.equal(canonicalInput[legacy as keyof typeof LEGACY_PERMISSION_MAP], value);
        assert.equal(typeof USER_PERMISSION_LABELS[legacy as keyof typeof LEGACY_PERMISSION_MAP], 'string');
      }
    }
  });

  it('gives canonical booleans precedence over legacy keys regardless of insertion order', () => {
    for (const [legacy, canonical] of Object.entries(LEGACY_PERMISSION_MAP)) {
      for (const value of [true, false]) {
        for (const raw of [
          { [canonical]: value, [legacy]: !value },
          { [legacy]: !value, [canonical]: value },
        ]) {
          assert.deepEqual(normalizePermissionOverrides(raw), { [canonical]: value });
          const result = resolveUserPermissions('COLLECTOR', raw);
          assert.equal(result[legacy as keyof typeof LEGACY_PERMISSION_MAP], value);
          assert.equal(result[canonical], value);
        }
      }
    }
  });

  it('ignores malformed, unknown and inherited inputs without coercion or mutation', () => {
    for (const raw of [null, undefined, [], true, false, 42, 'true', '[{}]']) {
      assert.deepEqual(normalizePermissionOverrides(raw), {});
      assert.deepEqual(resolveUserPermissions('COLLECTOR', raw), DEFAULT_COLLECTOR_PERMISSIONS);
    }
    const raw = Object.freeze({ 'clients.edit': true, 'payments.void': 'true', canCloseCash: 1, unknown: true });
    assert.deepEqual(normalizePermissionOverrides(raw), { 'clients.edit': true });
    const inherited = Object.create({ 'clients.delete': true, canVoidPayments: true });
    inherited['clients.edit'] = false;
    assert.deepEqual(normalizePermissionOverrides(inherited), { 'clients.edit': false });
    assert.deepEqual(normalizePermissionOverrides(JSON.parse('{"__proto__":true,"constructor":true}')), {});
    assert.deepEqual(normalizePermissionOverrides({ canVoidPayments: true, 'payments.void': null }), { 'payments.void': true });
    for (const role of [null, undefined, 'unknown', '__proto__']) {
      assert.deepEqual(resolveUserPermissions(role), DEFAULT_COLLECTOR_PERMISSIONS);
    }
  });
});

describe('role templates and user override precedence', () => {
  it('resolves defaults, then role template, then user overrides including aliases', () => {
    const templates = {
      SECRETARIA: { 'clients.edit': false, 'loans.delete': true, canCloseCash: true, 'reports.export': false },
      COLLECTOR: { 'clients.create': false },
    };
    const template = resolveRoleTemplatePermissions('SECRETARIA', templates);
    assert.equal(template['clients.edit'], false);
    assert.equal(template['loans.delete'], true);
    assert.equal(template['cash.closeSession'], true);
    assert.equal(template['reports.export'], false);
    assert.equal(template['payroll.operate'], true);
    const result = resolveUserPermissions(' secretaria ', {
      'clients.edit': true, 'loans.delete': false, canCloseCash: false, canExportReports: true,
    }, templates);
    assert.equal(result['clients.edit'], true);
    assert.equal(result['loans.delete'], false);
    assert.equal(result['cash.closeSession'], false);
    assert.equal(result.canCloseCash, false);
    assert.equal(result['reports.export'], true);
    assert.equal(result.canExportReports, true);
    assert.equal(result['payroll.operate'], true);
    assert.equal(resolveRoleTemplatePermissions('COLLECTOR', templates)['clients.create'], false);
    assert.deepEqual(resolveRoleTemplatePermissions('SECRETARIO', templates), DEFAULT_ROLE_PERMISSIONS.SECRETARIO);
  });

  it('sanitizes into full independent editable role templates and strips unknown input', () => {
    for (const raw of [null, [], 0, 'templates', undefined]) {
      const result = sanitizeRolePermissionTemplates(raw);
      assert.deepEqual(Object.keys(result), EDITABLE_USER_ROLES);
      for (const role of EDITABLE_USER_ROLES) assert.deepEqual(result[role], DEFAULT_ROLE_PERMISSIONS[role]);
    }
    const result = sanitizeRolePermissionTemplates({
      ADMIN: { 'clients.view': false }, SECRETARIA: { 'clients.delete': true, unknown: true },
      SECRETARIO: [], COLLECTOR: { canVoidPayments: true, 'payments.void': false }, UNKNOWN: {},
    });
    assert.deepEqual(Object.keys(result), EDITABLE_USER_ROLES);
    assert.equal(result.SECRETARIA['clients.delete'], true);
    assert.equal(Object.keys(result.SECRETARIA).length, 51);
    assert.equal(result.COLLECTOR['payments.void'], false);
    assert.deepEqual(result.SECRETARIO, DEFAULT_ROLE_PERMISSIONS.SECRETARIO);
    result.SECRETARIA['clients.view'] = false;
    assert.equal(DEFAULT_ROLE_PERMISSIONS.SECRETARIA['clients.view'], true);
    assert.equal(result.SECRETARIO['clients.view'], true);
    const inherited = Object.create({ COLLECTOR: { 'clients.delete': true } });
    assert.deepEqual(sanitizeRolePermissionTemplates(inherited).COLLECTOR, DEFAULT_ROLE_PERMISSIONS.COLLECTOR);
  });

  it('keeps ADMIN immutable under templates, user overrides and returned object mutation', () => {
    const denied = Object.fromEntries(PERMISSION_KEYS.map((key) => [key, false]));
    const overrides = { ...denied, ...Object.fromEntries(Object.keys(LEGACY_PERMISSION_MAP).map((key) => [key, false])) };
    assert.deepEqual(resolveUserPermissions(' admin ', overrides, { ADMIN: denied }), DEFAULT_ADMIN_PERMISSIONS);
    assert.deepEqual(resolveRoleTemplatePermissions('ADMIN', { ADMIN: denied }), DEFAULT_ROLE_PERMISSIONS.ADMIN);
    assert.deepEqual(diffPermissionsFromTemplate('ADMIN', overrides), { isCustomized: false, customizedKeys: [], overrides: {} });
    assert.ok(Object.isFrozen(DEFAULT_ADMIN_PERMISSIONS));
    assert.ok(Object.isFrozen(DEFAULT_ROLE_PERMISSIONS.ADMIN));
    const resolved = resolveUserPermissions('ADMIN');
    resolved['clients.view'] = false;
    assert.equal(resolveUserPermissions('ADMIN')['clients.view'], true);
    const template = resolveRoleTemplatePermissions('ADMIN');
    template['clients.view'] = false;
    assert.equal(DEFAULT_ROLE_PERMISSIONS.ADMIN['clients.view'], true);
  });
});

describe('permission checks, dependencies and customization', () => {
  it('checks canonical and legacy permissions, missing values, ADMIN and any/all semantics', () => {
    for (const permissions of [null, undefined, {}]) {
      assert.equal(hasPermission(permissions, 'clients.view'), false);
      assert.equal(hasPermission(permissions, 'clients.view', 'ADMIN'), true);
      assert.equal(hasAnyPermission(permissions, ['clients.view']), false);
      assert.equal(hasAllPermissions(permissions, ['clients.view']), false);
      assert.equal(hasAnyPermission(permissions, []), false);
      assert.equal(hasAllPermissions(permissions, []), true);
      assert.deepEqual(countActivePermissions(permissions), { active: 0, total: 51 });
    }
    assert.equal(hasPermission({ canVoidPayments: true }, 'payments.void'), true);
    assert.equal(hasPermission({ canVoidPayments: true, 'payments.void': false }, 'payments.void'), false);
    assert.equal(hasPermission({ 'clients.view': false }, 'clients.view', ' admin '), true);
    assert.equal(hasAnyPermission(DEFAULT_COLLECTOR_PERMISSIONS, ['clients.delete', 'clients.view']), true);
    assert.equal(hasAllPermissions(DEFAULT_COLLECTOR_PERMISSIONS, ['clients.delete', 'clients.view']), false);
    assert.equal(hasAllPermissions(DEFAULT_ADMIN_PERMISSIONS, PERMISSION_KEYS), true);
    assert.deepEqual(countActivePermissions({ canVoidPayments: true, 'payments.void': true }), { active: 1, total: 51 });
    assert.deepEqual(countActivePermissions({ canVoidPayments: true, 'payments.void': false }), { active: 0, total: 51 });
  });

  it('enables required views and disables dependent edit, delete and special actions in every module', () => {
    const empty = Object.fromEntries(PERMISSION_KEYS.map((key) => [key, false])) as GranularPermissions;
    for (const module of PERMISSION_MODULES) {
      for (const definition of module.permissions) {
        if (!definition.requires?.length) continue;
        const enabled = applyPermissionDependencies(empty, definition.key, true);
        assert.equal(enabled[definition.key], true);
        for (const required of definition.requires) {
          assert.equal(enabled[required], true);
          const disabled = applyPermissionDependencies({ ...DEFAULT_ROLE_PERMISSIONS.ADMIN }, required, false);
          assert.equal(disabled[required], false);
          for (const dependent of module.permissions.filter((item) => item.requires?.includes(required))) {
            assert.equal(disabled[dependent.key], false, dependent.key);
          }
          assert.equal(disabled['scope.allPortfolios'], true);
        }
        assert.equal(empty[definition.key], false);
      }
    }
    const current = { ...DEFAULT_ROLE_PERMISSIONS.ADMIN };
    const disabled = applyPermissionDependencies(current, 'clients.edit', false);
    assert.equal(disabled['clients.view'], true);
    assert.equal(disabled['clients.delete'], true);
    assert.equal(current['clients.edit'], true);
    const enabled = applyPermissionDependencies(empty, 'clients.edit', true);
    assert.equal(enabled['clients.view'], true);
    assert.equal(enabled['clients.delete'], false);
    assert.equal(enabled['loans.view'], false);
  });

  it('reports only meaningful differences from the effective role template', () => {
    assert.deepEqual(diffPermissionsFromTemplate('COLLECTOR', null), { isCustomized: false, customizedKeys: [], overrides: {} });
    assert.equal(diffPermissionsFromTemplate('SECRETARIA', DEFAULT_ROLE_PERMISSIONS.SECRETARIA).isCustomized, false);
    const templates = { COLLECTOR: { 'cash.closeSession': true, 'clients.create': false } };
    assert.equal(diffPermissionsFromTemplate('COLLECTOR', { canCloseCash: true, 'clients.create': false }, templates).isCustomized, false);
    assert.deepEqual(diffPermissionsFromTemplate('COLLECTOR', {
      canCloseCash: false, 'clients.edit': true, 'clients.view': true, unknown: true,
    }, templates), {
      isCustomized: true, customizedKeys: ['clients.edit', 'cash.closeSession'],
      overrides: { 'clients.edit': true, 'cash.closeSession': false },
    });
    const resolved = resolveUserPermissions('COLLECTOR', { canVoidPayments: true }, templates);
    const diff = diffPermissionsFromTemplate('COLLECTOR', resolved, templates);
    assert.deepEqual(diff.overrides, { 'payments.void': true });
    assert.deepEqual(resolveUserPermissions('COLLECTOR', diff.overrides, templates), resolved);
  });
});
